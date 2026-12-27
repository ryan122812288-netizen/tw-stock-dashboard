"""獨立分析師：不用 Claude，在 GitHub 伺服器上把「每一檔」台股（約 2,000 檔）和美股（約 220 檔）照固定規則逐檔分析。

每檔綜合七個面向打分（-1 偏空 ～ +1 偏多），再寫出看法、理由、支撐壓力、未來 10 個交易日每天的預測價：
  1. 趨勢：均線排列、站上或跌破 20／60 日線、20 日線方向
  2. 動能：KD 交叉、RSI 區間、MACD 柱體變化
  3. K 棒：最近 3 根的型態，用全市場歷史學到的「出現後 5 天贏大盤比例」
  4. 籌碼：外資、投信 5 日與 20 日買賣超（相對成交量），融資增減，千張大戶變化
  5. 基本面：月營收年增、月增、是否創新高，本益比
  6. 消息：最近 5 天個股新聞利多／利空則數、公司重大訊息關鍵字
  7. 量化模型：全市場排名模型（回測有效的才加重）、相似型態模型
支撐壓力：近 60 日成交量最密集的價位、20／60 日高低點、均線，取離現價最近的。
預測路徑：相似型態模型的中位數 ＋ 七面向分數 × 這檔的波動，形狀取自歷史上最像的一段真實走勢，再用支撐壓力修正。
用法：python3 analyst.py <repo> <build 輸出目錄（d.json、kall.json）> <輸出 indie.json>
"""
import json, math, os, sys, time
from datetime import date, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import candles

repo, outdir, dst = sys.argv[1:4]
L = lambda p: json.load(open(p, encoding="utf-8"))
def LL(p, d):
    try:
        return L(p)
    except Exception:  # noqa: BLE001
        return d
D = LL(os.path.join(repo, "data", "data.json"), {})
E = LL(os.path.join(repo, "data", "events.json"), {})
A = LL(os.path.join(outdir, "d.json"), {})
KA = LL(os.path.join(outdir, "kall.json"), {})
U = LL(os.path.join(repo, "data", "us.json"), {})
UN = (LL(os.path.join(repo, "data", "us_news.json"), {}) or {}).get("s") or {}  # 美股個股英文新聞（scripts/us_news.py）
try:  # 美股基本面快篩（ipath 分支 us_fund.json）
    import urllib.request as _ur
    UF = (json.loads(_ur.urlopen("https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ipath/us_fund.json", timeout=20).read()).get("s")) or {}
except Exception:  # noqa: BLE001
    UF = {}
UK = LL(os.path.join(repo, "data", "us_k.json"), {})
CP = A.get("cp") or {}
RK = A.get("rk") or {}
RKS, RKE = RK.get("s") or {}, RK.get("eval") or {}
NAMES = {"doji": "十字線", "bigUp": "長紅", "bigDn": "長黑", "hammer": "錘子線", "hangman": "吊人線", "shoot": "射擊之星", "invHammer": "倒錘",
         "bullEng": "多頭吞噬", "bearEng": "空頭吞噬", "haramiUp": "多頭母子", "haramiDn": "空頭母子", "gapUp": "跳空上漲", "gapDn": "跳空下跌",
         "volBurst": "爆量", "volDry": "量縮", "upMA20": "站上20日線", "dnMA20": "跌破20日線", "hi20": "創20日新高", "lo20": "創20日新低",
         "mornStar": "晨星", "eveStar": "夜星", "3white": "紅三兵", "3black": "黑三兵"}
POSK = ("營收創", "創新高", "得標", "接單", "訂單", "調升", "上修", "增資", "庫藏股", "買回", "合作", "獲利成長", "轉盈", "股利")
NEGK = ("下修", "虧損", "減資", "處分", "違約", "停工", "罰", "訴訟", "跌停", "衰退", "裁員", "重編", "警示", "注意股")
clamp = lambda x, a=-1.0, b=1.0: max(a, min(b, x))
r2 = lambda x: None if x is None else round(x, 2)


def sma(a, n, i=None):
    i = len(a) - 1 if i is None else i
    return sum(a[i - n + 1:i + 1]) / n if i >= n - 1 else None


def ema(a, n):
    k, e, out = 2 / (n + 1), None, []
    for x in a:
        e = x if e is None else x * k + e * (1 - k)
        out.append(e)
    return out


def tw_days(last_md, n):
    """從最後一個資料日（MM/DD）之後，排 n 個週一到週五。"""
    t = date.today()
    m, d = int(last_md[:2]), int(last_md[3:5])
    y = t.year if m <= t.month + 1 else t.year - 1
    cur = date(y, m, d)
    out = []
    while len(out) < n:
        cur += timedelta(days=1)
        if cur.weekday() < 5:
            out.append(f"{cur.month:02d}/{cur.day:02d}")
    return out


def tech(R):
    c = [r[4] for r in R]; h = [r[2] for r in R]; l = [r[3] for r in R]; v = [r[5] for r in R]
    n = len(c); p = c[-1]
    K = Dd = 50.0; Kp = Dp = 50.0
    for i in range(8, n):
        hh, ll = max(h[i - 8:i + 1]), min(l[i - 8:i + 1])
        rsv = 50 if hh == ll else (c[i] - ll) / (hh - ll) * 100
        Kp, Dp = K, Dd
        K = K * 2 / 3 + rsv / 3
        Dd = Dd * 2 / 3 + K / 3
    g = [max(c[i] - c[i - 1], 0) for i in range(max(1, n - 14), n)]
    lo = [max(c[i - 1] - c[i], 0) for i in range(max(1, n - 14), n)]
    rsi = 100 - 100 / (1 + (sum(g) / 14) / ((sum(lo) / 14) or 1e-9))
    dif = [a - b for a, b in zip(ema(c, 12), ema(c, 26))]
    sig = ema(dif, 9)
    hist = [a - b for a, b in zip(dif, sig)]
    vol = (sum(math.log(c[i] / c[i - 1]) ** 2 for i in range(max(1, n - 20), n)) / min(20, n - 1)) ** .5
    return dict(p=p, m5=sma(c, 5), m20=sma(c, 20), m60=sma(c, 60) if n >= 60 else None, m20p=sma(c, 20, n - 6) if n >= 26 else None,
                K=K, D=Dd, Kp=Kp, Dp=Dp, rsi=rsi, hist=hist[-1], histp=hist[-2] if n > 1 else hist[-1], vol=vol,
                r5=c[-1] / c[-6] - 1 if n > 6 else 0, r20=c[-1] / c[-21] - 1 if n > 21 else 0,
                hi20=max(h[-20:]), lo20=min(l[-20:]), hi60=max(h[-60:]), lo60=min(l[-60:]), vavg=sum(v[-20:]) / min(20, n), vr=v[-1] / ((sum(v[-21:-1]) / 20) or 1))


def levels(R, T):
    """支撐：現價下方最近的重要價位；壓力：上方最近的。"""
    p = T["p"]
    vp = {}
    for r in R[-60:]:
        step = 10 ** (math.floor(math.log10(r[4])) - 2) * 5
        k = round(round(r[4] / step) * step, 4)
        vp[k] = vp.get(k, 0) + r[5]
    dense = [k for k, _ in sorted(vp.items(), key=lambda t: -t[1])[:6]]
    cands = dense + [T["lo20"], T["hi20"], T["lo60"], T["hi60"], T["m20"], T["m60"] or 0, T["m5"]]
    below = sorted([x for x in cands if x and x < p * 0.995 and x > p * 0.8], reverse=True)
    above = sorted([x for x in cands if x and x > p * 1.005 and x < p * 1.25])
    sup = below[0] if below else T["lo20"]
    res = above[0] if above else T["hi20"]
    return sup, res


def news_score(code, name):
    items = (E.get("news") or {}).get(code) or []
    pos = sum(1 for n in items[:12] if n[1] == "利多")
    neg = sum(1 for n in items[:12] if n[1] == "利空")
    mi = (E.get("mi") or {}).get(code) or []
    for x in mi[:6]:
        t = str(x[2])
        pos += sum(k in t for k in POSK)
        neg += sum(k in t for k in NEGK)
    top = [n[2] for n in items[:12] if n[1] in ("利多", "利空")][:2] + [str(x[2]) for x in mi[:2]]
    return clamp((pos - neg) / 3), pos, neg, top[:3]


def candle_score(R):
    s, names = 0.0, []
    for i in range(len(R) - 3, len(R)):
        w = 1.0 if i == len(R) - 1 else 0.6
        for t in candles.tags(R, i):
            st = (CP.get(t) or {}).get("5")
            if st and st[3] is not None and st[0] >= 200:
                s += (st[3] - 0.5) * 4 * w
            if i == len(R) - 1:
                names.append(NAMES.get(t, t))
    return clamp(s), names


def build_path(base, T, an, S, sup, res, days, quant_x5=None):
    vol = max(T["vol"], 0.006)
    q50 = (an or {}).get("q50")
    rp = (an or {}).get("rp")
    drift = (q50[9] / 100 * 0.5 if q50 and len(q50) >= 10 else 0) + S * vol * math.sqrt(10) * 0.7
    if quant_x5 is not None:
        drift += quant_x5 / 100 * 0.5
    drift = clamp(drift, -0.25, 0.25)
    out = []
    end = rp[9] / 100 if rp and len(rp) >= 10 else 0
    for i in range(10):
        shape = ((rp[i] / 100 - end * (i + 1) / 10) * 0.6) if rp and len(rp) >= 10 else (0.35 * vol * (1 if i % 3 == 1 else -1 if i % 3 == 2 else 0))
        x = base * (1 + drift * (i + 1) / 10 + shape)
        if S > 0.1 and x < sup * 0.99:
            x = sup * (0.99 + 0.005 * (i % 2))
        if S < -0.1 and x > res * 1.01:
            x = res * (1.01 - 0.005 * (i % 2))
        x = min(max(x, base * 0.8), base * 1.2)
        out.append({"d": days[i], "c": round(x, 2 if x < 100 else 1)})
    return out


def label(S):
    return "偏多" if S > 0.35 else "略偏多" if S > 0.12 else "偏空" if S < -0.35 else "略偏空" if S < -0.12 else "盤整"


def analyze_tw(code):
    ent = KA.get(code)
    if not ent or len(ent[1]) < 30:
        return None
    name, R, an = ent[0], ent[1], ent[2] or {}
    T = tech(R)
    p = T["p"]
    F, why = {}, []
    # 1 趨勢
    tr = 0.0
    tr += 0.35 if p > T["m20"] else -0.35
    if T["m60"]:
        tr += 0.25 if p > T["m60"] else -0.25
    if T["m20p"]:
        tr += 0.2 if T["m20"] > T["m20p"] else -0.2
    tr += 0.2 if T["m5"] > T["m20"] else -0.2
    F["趨勢"] = clamp(tr)
    txt_tr = f"收盤 {p:g}，{'站上' if p > T['m20'] else '跌破'} 20 日線（{(T['m20'] or 0):.4g}）" + (f"、{'站上' if p > T['m60'] else '跌破'} 60 日線（{T['m60']:.4g}）" if T["m60"] else "") + f"，20 日線{'往上' if T['m20p'] and T['m20'] > T['m20p'] else '往下'}"
    # 2 動能
    mo = 0.0
    if T["Kp"] < T["Dp"] and T["K"] > T["D"]:
        mo += 0.5; why.append(f"KD 黃金交叉（K {T['K']:.0f}）")
    if T["Kp"] > T["Dp"] and T["K"] < T["D"]:
        mo -= 0.5; why.append(f"KD 死亡交叉（K {T['K']:.0f}）")
    if T["rsi"] > 80:
        mo -= 0.4; why.append(f"RSI {T['rsi']:.0f} 過熱")
    elif T["rsi"] < 25:
        mo += 0.3; why.append(f"RSI {T['rsi']:.0f} 超賣，容易反彈")
    elif 50 <= T["rsi"] <= 70:
        mo += 0.2
    mo += 0.3 if T["hist"] > T["histp"] else -0.3
    F["動能"] = clamp(mo)
    # 3 K 棒
    cs, cn = candle_score(R)
    F["K棒"] = cs
    # 4 籌碼
    ch = 0.0
    inst = (D.get("instAll") or {}).get(code)
    txt_ch = ""
    if inst:
        f5, f20, t5, t20 = inst[0] or 0, inst[1] or 0, inst[2] or 0, inst[3] or 0
        base_v = max(T["vavg"], 1)
        ch += clamp((f5 + t5 * 1.5) / (base_v * 2)) * 0.6 + clamp((f20 + t20 * 1.5) / (base_v * 8)) * 0.4
        txt_ch = f"外資 5 日 {f5:+,} 張、20 日 {f20:+,} 張；投信 5 日 {t5:+,} 張"
    mg = ((D.get("margin") or {}).get("s") or {}).get(code)
    if mg and mg[0]:
        if mg[1] > mg[0] * 0.03 and T["r5"] < 0:
            ch -= 0.2; why.append("股價跌、融資卻增加，散戶接刀")
        if mg[2] and mg[2] / mg[0] > 0.3:
            ch += 0.15; why.append(f"券資比 {mg[2] / mg[0] * 100:.0f}% 偏高，有軋空可能")
    big = ((D.get("big") or {}).get("s") or {}).get(code)
    if big and big[1] is not None and abs(big[1]) >= 0.5:
        ch += 0.25 if big[1] > 0 else -0.25
        why.append(f"千張大戶一週{'增' if big[1] > 0 else '減'}持 {abs(big[1]):.1f} 個百分點")
    F["籌碼"] = clamp(ch)
    # 5 基本面
    fu, txt_fu = 0.0, ""
    rv = (D.get("rev") or {}).get(code)
    if rv and rv[3] is not None and rv[1] is not None:
        fu += clamp(rv[3] / 40) * 0.6 + (0.2 if (rv[2] or 0) > 0 else -0.1) + (0.3 if rv[5] else 0)
        txt_fu = f"{rv[0][-2:]} 月營收 {rv[1]:g} 億，年增 {rv[3]:+.1f}%、月增 {(rv[2] or 0):+.1f}%" + ("，創近一年新高" if rv[5] else "")
    val = (D.get("valAll") or {}).get(code)
    if val and val[1]:
        if val[1] < 10:
            fu += 0.15
        elif val[1] > 40:
            fu -= 0.15
        txt_fu += f"；本益比 {val[1]:g} 倍" + (f"、殖利率 {val[0]:g}%" if val[0] else "")
    F["基本面"] = clamp(fu)
    # 6 消息
    ns, npos, nneg, ntop = news_score(code, name)
    F["消息"] = ns
    # 7 量化
    q = 0.0
    rk = RKS.get(code)
    if rk:
        w5 = 1.0 if (RKE.get("x5") or {}).get("ok") else 0.4
        if rk[4] is not None:
            q += (rk[4] - 0.5) * 2 * w5 * 0.6
        wg = 1.0 if (RKE.get("gapn") or {}).get("ok") else 0.4
        if rk[0] is not None:
            q += (rk[0] - 0.5) * 2 * wg * 0.4
    p5 = ((an.get("p") or {}).get("pUp") or [None] * 5)[4]
    if p5 is not None:
        q += (p5 - 0.5) * 0.6
    F["量化"] = clamp(q)
    W = {"趨勢": .24, "動能": .14, "K棒": .14, "籌碼": .16, "基本面": .1, "消息": .1, "量化": .12}
    S = sum(F[k] * W[k] for k in W)
    agree = sum(1 for k in ("趨勢", "籌碼", "量化", "K棒") if F[k] * S > 0.05)
    conf = 1 if abs(S) < 0.1 else 2 if abs(S) < 0.3 or agree < 3 else 3 if agree < 4 else 4
    sup, res = levels(R, T)
    days = tw_days(R[-1][0], 10)
    path = build_path(p, T, an.get("p") and {"q50": (an.get("p") or {}).get("q50"), "rp": an.get("rp")}, S, sup, res, days, rk[5] if rk and (RKE.get("x5") or {}).get("ok") else None)
    end = path[-1]["c"]
    v = label(S)
    if cn:
        why.insert(0, f"{R[-1][0]} K 棒：{'、'.join(cn)}")
    if rk and rk[0] is not None and (RKE.get("gapn") or {}).get("ok") and (rk[0] >= 0.85 or rk[0] <= 0.15):
        why.append(f"量化模型隔日開高排名{'贏過' if rk[0] >= 0.5 else '只贏過'} {rk[0] * 100:.0f}%（回測有效）")
    if npos or nneg:
        why.append(f"近期消息利多 {npos}、利空 {nneg}" + (f"（{ntop[0][:28]}）" if ntop else ""))
    strong = sorted(F.items(), key=lambda t: -abs(t[1]))[:2]
    summary = (f"{txt_tr}。" + (f"{txt_ch}。" if txt_ch else "") + (f"{txt_fu}。" if txt_fu else "") +
               f"七個面向綜合分數 {S:+.2f}（{v}），影響最大的是{'、'.join(f'{k}（{x:+.1f}）' for k, x in strong)}。"
               f"支撐約 {sup:.4g}、壓力約 {res:.4g}，10 個交易日後預估約 {end:g}（{(end / p - 1) * 100:+.1f}%）。")
    risk = f"收盤跌破 {sup:.4g} 代表支撐失守，看法要轉弱" if S >= 0 else f"帶量站上 {res:.4g} 代表止跌轉強，看法要修正"
    return {"name": name, "view": v, "conf": conf, "score": round(S, 3), "summary": summary,
            "factors": {"K線": txt_tr + (f"；最新 K 棒 {'、'.join(cn)}" if cn else ""), "基本面": txt_fu or "沒有營收資料", "籌碼": txt_ch or "沒有法人資料",
                        "消息": f"利多 {npos}、利空 {nneg}" + (f"：{ntop[0][:40]}" if ntop else "") if (npos or nneg or ntop) else "近期沒有重大消息"},
            "scores": {k: round(x, 2) for k, x in F.items()}, "reasons": why[:5], "support": r2(sup), "resistance": r2(res), "risk": risk,
            "path": path, "base": p, "src": "indie"}


def analyze_us(code):
    rows = ((U.get("stocks") or {}).get(code) or {}).get("r") or (U.get("ohlc") or {}).get(code) or (UK.get(code) or [None, None])[1]
    if not rows or len(rows) < 15:  # 新上市（例如 Anthropic ANT）資料少也分析，長期指標算不出來的會略過
        return None
    R = [[str(r[0])[5:].replace("-", "/"), r[1], r[2], r[3], r[4], r[5]] for r in rows]
    name = ((U.get("all") or {}).get(code) or {}).get("n") or (UK.get(code) or [code])[0]
    T = tech(R)
    cl_ = [r[4] for r in R]
    for k_ in ("m5", "m20", "lo20", "hi20", "lo60", "hi60"):  # 新上市股資料不足時用現有的資料代替
        if T.get(k_) is None:
            T[k_] = (min(r[3] for r in R) if k_.startswith("lo") else max(r[2] for r in R) if k_.startswith("hi") else sum(cl_[-int(k_[1:]):]) / len(cl_[-int(k_[1:]):]))
    p = T["p"]
    F, why = {}, []
    tr = (0.35 if p > T["m20"] else -0.35) + ((0.25 if p > T["m60"] else -0.25) if T["m60"] else 0) + ((0.2 if T["m20"] > T["m20p"] else -0.2) if T["m20p"] else 0) + (0.2 if T["m5"] > T["m20"] else -0.2)
    F["趨勢"] = clamp(tr)
    mo = (0.5 if T["Kp"] < T["Dp"] and T["K"] > T["D"] else -0.5 if T["Kp"] > T["Dp"] and T["K"] < T["D"] else 0) + (-0.4 if T["rsi"] > 80 else 0.3 if T["rsi"] < 25 else 0.2 if 50 <= T["rsi"] <= 70 else 0) + (0.3 if T["hist"] > T["histp"] else -0.3)
    F["動能"] = clamp(mo)
    cs, cn = candle_score(R)
    F["K棒"] = cs
    spy = ((U.get("stocks") or {}).get("SPY") or {}).get("r") or []
    nn_ = min(21, len(rows), len(spy))
    rs = (rows[-1][4] / rows[-nn_][4] - spy[-1][4] / spy[-nn_][4]) if nn_ > 5 else 0
    F["相對強弱"] = clamp(rs / 0.1)
    items = [n for n in (U.get("news") or []) if code in n[2] or (len(str(name)) >= 2 and str(name)[:4] in n[2])][:10]
    pos, neg = sum(1 for n in items if n[1] == "利多"), sum(1 for n in items if n[1] == "利空")
    en = UN.get(code) or []
    pos += sum(1 for n in en if n[2] > 0)
    neg += sum(1 for n in en if n[2] < 0)
    ntop = [n[0] for n in en if n[2] != 0][:2] or [n[0] for n in en][:1]
    F["消息"] = clamp((pos - neg) / 3)
    fd = UF.get(code) or {}
    fs = 0.0
    if fd.get("g") == "bad":
        fs = -0.6
    elif fd.get("g") == "ok":
        fs = 0.2 + (0.3 if (fd.get("rev_g") or 0) >= 20 else 0.1 if (fd.get("rev_g") or 0) >= 5 else -0.2 if (fd.get("rev_g") or 0) < 0 else 0)
    F["基本面"] = clamp(fs)
    S = F["趨勢"] * .27 + F["動能"] * .17 + F["K棒"] * .13 + F["相對強弱"] * .2 + F["消息"] * .13 + F["基本面"] * .1
    agree = sum(1 for k in ("趨勢", "相對強弱", "K棒") if F[k] * S > 0.05)
    conf = 1 if abs(S) < 0.1 else 2 if abs(S) < 0.3 or agree < 2 else 3
    sup, res = levels(R, T)
    atr = sum(max(R[i][2], R[i - 1][4]) - min(R[i][3], R[i - 1][4]) for i in range(len(R) - 14, len(R))) / 14
    buy = [round(max(sup, p - 0.8 * atr), 2), round(min(p, max(sup, p - 0.8 * atr) + 0.5 * atr), 2)]
    stop = round(min(sup, buy[0]) - 0.6 * atr, 2)
    t1 = round(max(res, buy[1] + 1.5 * (buy[1] - stop)), 2)
    t2 = round(t1 + 1.0 * atr, 2)
    style = "短線波段" if S > 0.15 else "等待" if S < -0.1 else "當沖"
    earn = (U.get("earn") or {}).get(code)
    note = f"財報 {earn[0]}（{earn[1]}），財報前後跳空風險高" if earn else ""
    when = "回測買點區不破、開盤 30 分鐘後站穩開盤價再看" if S > 0 else "等站回 20 日線或出現帶量止跌紅 K 再看"
    days = tw_days(R[-1][0], 10)
    an = None
    path = build_path(p, T, an, S, sup, res, days)
    v = label(S)
    if cn:
        why.append(f"{R[-1][0]} K 棒：{'、'.join(cn)}")
    why.append(f"近 20 天比 SPY {'強' if rs > 0 else '弱'} {abs(rs) * 100:.1f}%")
    if pos or neg:
        why.append(f"近期消息利多 {pos}、利空 {neg}" + (f"（{ntop[0][:60]}）" if ntop else ""))
    if fd.get("why"):
        why.append(f"基本面：{fd['why']}")
    summary = (f"收盤 ${p:g}，{'站上' if p > T['m20'] else '跌破'} 20 日線（${T['m20']:.4g}），RSI {T['rsi']:.0f}，近 20 天比 SPY {'強' if rs > 0 else '弱'} {abs(rs) * 100:.1f}%。"
               f"綜合分數 {S:+.2f}（{v}）。支撐約 ${sup:.4g}、壓力約 ${res:.4g}，平均一天波動約 ${atr:.2f}。")
    return {"name": name, "view": v, "conf": conf, "score": round(S, 3), "summary": summary,
            "factors": {"K線": f"{'站上' if p > T['m20'] else '跌破'} 20 日線" + (f"；最新 K 棒 {'、'.join(cn)}" if cn else ""), "籌碼": f"近 20 天相對 SPY {rs * 100:+.1f}%、今日量比 {T['vr']:.1f}",
                        "消息": (f"利多 {pos}、利空 {neg}" + (f"：{ntop[0][:80]}" if ntop else "")) if (pos or neg or ntop) else "近期沒有重大消息",
                        "基本面": fd.get("why") or "沒有資料"},
            "news": [[n[0], n[1], n[2]] for n in en[:5]],
            "scores": {k: round(x, 2) for k, x in F.items()}, "reasons": why[:6], "risk": f"跌破停損 ${stop} 就照計畫出場",
            "plan": {"buy": buy, "stop": stop, "t1": t1, "t2": t2, "when": when, "style": style, "note": note},
            "path": path, "base": p, "src": "indie"}


t0 = time.time()
out = {"built": time.strftime("%Y-%m-%d %H:%M"), "asof": A.get("asof"), "stocks": {}, "us": {}}
for c in KA:
    try:
        x = analyze_tw(c)
        if x:
            out["stocks"][c] = x
    except Exception as e:  # noqa: BLE001
        print("! tw", c, e)
us_codes = set((U.get("stocks") or {}).keys()) | set((U.get("ohlc") or {}).keys()) | set(UK.keys())
for c in sorted(us_codes):
    try:
        x = analyze_us(c)
        if x:
            out["us"][c] = x
    except Exception as e:  # noqa: BLE001
        print("! us", c, e)
# ---- 穩定化：分數跟「前一個交易日」的分數平滑（60% 新、40% 舊），看法要明顯超過門檻才換（遲滯），預測線也跟前一天的重疊日子平滑。
# 參考 TradingView 技術評等的做法（一個 -1～+1 的綜合分數＋中性帶），再加上「前一天」的記憶，避免每次更新都翻來翻去。
BANDS = {"偏多": (0.35, 9), "略偏多": (0.12, 0.35), "盤整": (-0.12, 0.12), "略偏空": (-0.35, -0.12), "偏空": (-9, -0.35)}
try:
    PREV = json.load(open(dst, encoding="utf-8"))
except Exception:  # noqa: BLE001
    PREV = {}
nchg = nkeep = 0
for mk in ("stocks", "us"):
    for c, x in out[mk].items():
        try:
            key = (x.get("path") or [{}])[0].get("d") or ""
            px_ = (PREV.get(mk) or {}).get(c) or {}
            hist = [h for h in (px_.get("hist") or []) if h[0] != key]
            sr = float(x["score"])
            last = hist[-1] if hist else None
            ss = 0.6 * sr + 0.4 * float(last[1]) if last else sr
            v_new = label(ss)
            if last and v_new != last[2] and last[2] in BANDS:
                lo, hi = BANDS[last[2]]
                if lo - 0.05 <= ss <= hi + 0.05:   # 還沒明顯離開原本的區間 → 維持原看法
                    v_new = last[2]
                    nkeep += 1
            if last and v_new != last[2]:
                nchg += 1
                ps = px_.get("scores") or {}
                dif = sorted(((k, v - ps.get(k, 0)) for k, v in (x.get("scores") or {}).items()), key=lambda t: -abs(t[1]))
                x["chg"] = f"看法從「{last[2]}」變成「{v_new}」，主要是{dif[0][0]}{'轉好' if dif[0][1] > 0 else '轉差'}（{dif[0][1]:+.1f}）" if dif and abs(dif[0][1]) >= 0.05 else f"看法從「{last[2]}」變成「{v_new}」（多個面向一起小幅變化）" if dif else f"看法從「{last[2]}」變成「{v_new}」"
            x["summary"] = (x.get("summary") or "").replace(f"{sr:+.2f}（{x['view']}）", f"{ss:+.2f}（{v_new}）")
            x["score_raw"], x["score"], x["view"] = round(sr, 3), round(ss, 3), v_new
            if last:
                x["prev"] = {"d": last[0], "view": last[2], "score": round(float(last[1]), 3)}
            x["hist"] = (hist + [[key, round(ss, 3), v_new]])[-8:]
            pp = {q["d"]: q["c"] for q in (px_.get("path") or [])}
            if pp and x.get("path"):
                for q in x["path"]:
                    if q["d"] in pp:
                        q["c"] = round(0.6 * q["c"] + 0.4 * pp[q["d"]], 2 if q["c"] < 100 else 1)
        except Exception as e:  # noqa: BLE001
            print("! smooth", mk, c, e)
print("穩定化：看法改變", nchg, "檔；因為還沒明顯離開原區間而維持", nkeep, "檔")
with open(dst, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
vs = [x["view"] for x in out["stocks"].values()]
print("indie tw", len(out["stocks"]), "us", len(out["us"]), {k: vs.count(k) for k in set(vs)}, "size", os.path.getsize(dst), f"{time.time() - t0:.0f}s")
