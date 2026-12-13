"""給後台 AI 分析師的「看盤資料包」：大盤＋約 80 檔重點股票，每檔有最近 30 根 K 線、
指標、逐根型態（附全市場學到的後續表現）、相似型態統計、法人、評價。
用法：python3 brief.py <repo> <build 輸出目錄（含 d.json、kall.json）> <輸出 brief.json>"""
import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import candles

repo, outdir, dst = sys.argv[1:4]
L = lambda p: json.load(open(p, encoding="utf-8"))
D = L(os.path.join(repo, "data", "data.json"))
A = L(os.path.join(outdir, "d.json"))
KA = L(os.path.join(outdir, "kall.json"))
CP = A.get("cp") or {}
NAMES = {
    "doji": "十字線", "bigUp": "長紅", "bigDn": "長黑", "hammer": "錘子線", "hangman": "吊人線", "shoot": "射擊之星", "invHammer": "倒錘",
    "bullEng": "多頭吞噬", "bearEng": "空頭吞噬", "haramiUp": "多頭母子", "haramiDn": "空頭母子", "gapUp": "跳空上漲", "gapDn": "跳空下跌",
    "volBurst": "爆量", "volDry": "量縮", "upMA20": "站上20日線", "dnMA20": "跌破20日線", "hi20": "創20日新高", "lo20": "創20日新低",
    "mornStar": "晨星", "eveStar": "夜星", "3white": "紅三兵", "3black": "黑三兵"}


def sma(a, n):
    return sum(a[-n:]) / n if len(a) >= n else None


def ema(a, n):
    k, e = 2 / (n + 1), None
    out = []
    for x in a:
        e = x if e is None else x * k + e * (1 - k)
        out.append(e)
    return out


def stock(code):
    ent = KA.get(code)
    if not ent:
        return None
    name, R = ent[0], ent[1]
    if len(R) < 25:
        return None
    c = [r[4] for r in R]
    h = [r[2] for r in R]
    l = [r[3] for r in R]
    v = [r[5] for r in R]
    K = Dd = 50.0
    for i in range(8, len(c)):
        hh, ll = max(h[i - 8:i + 1]), min(l[i - 8:i + 1])
        rsv = 50 if hh == ll else (c[i] - ll) / (hh - ll) * 100
        K = K * 2 / 3 + rsv / 3
        Dd = Dd * 2 / 3 + K / 3
    gains = [max(c[i] - c[i - 1], 0) for i in range(1, len(c))][-14:]
    loss = [max(c[i - 1] - c[i], 0) for i in range(1, len(c))][-14:]
    rsi = 100 - 100 / (1 + (sum(gains) / 14) / ((sum(loss) / 14) or 1e-9))
    e12, e26 = ema(c, 12), ema(c, 26)
    dif = [a - b for a, b in zip(e12, e26)]
    sig = ema(dif, 9)
    bars = []
    for i in range(max(1, len(R) - 12), len(R)):
        tg = candles.tags(R, i)
        tx = "、".join(NAMES.get(t, t) + (f"({round(w * 100)}%)" if (w := (CP.get(t, {}).get("5") or [None] * 4)[3]) is not None else "") for t in tg)
        bars.append([R[i][0], R[i][1], R[i][2], R[i][3], R[i][4], R[i][5], tx])
    wk = []
    for j in range(len(R) - 1, -1, -5):
        seg = R[max(0, j - 4):j + 1]
        wk.append([seg[0][0], seg[0][1], max(x[2] for x in seg), min(x[3] for x in seg), seg[-1][4], sum(x[5] for x in seg)])
        if len(wk) >= 12:
            break
    wk.reverse()
    vp = {}
    for r in R[-60:]:
        k = round(r[4], -int(math.floor(math.log10(r[4]))) + 2)
        vp[k] = vp.get(k, 0) + r[5]
    lv = sorted(vp.items(), key=lambda t: -t[1])[:4]
    an = KA[code][2] or {}
    p = an.get("p") or {}
    x = an.get("x") or {}
    inst = (D.get("instAll") or {}).get(code)
    val = (D.get("valAll") or {}).get(code)
    return {"代號": code, "名稱": name, "收盤": c[-1], "近5日%": round((c[-1] / c[-6] - 1) * 100, 2), "近20日%": round((c[-1] / c[-21] - 1) * 100, 2),
            "MA5": round(sma(c, 5), 2), "MA20": round(sma(c, 20), 2), "MA60": round(sma(c, 60), 2) if len(c) >= 60 else None,
            "KD": [round(K, 1), round(Dd, 1)], "RSI14": round(rsi, 1), "MACD柱": round(dif[-1] - sig[-1], 3), "前一日MACD柱": round(dif[-2] - sig[-2], 3),
            "量比20日": round(v[-1] / ((sum(v[-21:-1]) / 20) or 1), 2), "近20日高低": [max(h[-20:]), min(l[-20:])], "近60日高低": [max(h[-60:]), min(l[-60:])],
            "日波動%": round(100 * (sum(math.log(c[i] / c[i - 1]) ** 2 for i in range(len(c) - 20, len(c))) / 20) ** 0.5, 2),
            "週K(每5個交易日一根)近12根[起日,開,高,低,收,量張]": wk, "近60日成交量最密集價位(價,張)": [[k, int(v)] for k, v in sorted(lv)],
            "最近30根收盤": c[-30:], "最近12根K棒逐根[日,開,高,低,收,量張,型態(括號=全市場學到的5天後贏大盤機率)]": bars,
            "相似型態": {"5天上漲機率": (p.get("pUp") or [None] * 5)[4], "5天贏大盤機率": (x.get("pUp") or [None] * 5)[4], "10天中位數%": (p.get("q50") or [None] * 10)[9]} if p else None,
            "法人張數": {"外資5日": inst[0], "外資20日": inst[1], "投信5日": inst[2], "投信20日": inst[3]} if inst else None,
            "評價": {"殖利率": val[0], "本益比": val[1], "淨值比": val[2]} if val else None,
            **fund(code, name), **rkinfo(code)}


RK = A.get("rk") or {}


def rkinfo(code):
    v = (RK.get("s") or {}).get(code)
    if not v:
        return {}
    ev = RK.get("eval") or {}
    tag = lambda k: "（回測有效）" if (ev.get(k) or {}).get("ok") else "（回測未達標，僅參考）"
    return {"量化排名模型": {"隔日開高排名" + tag("gapn"): v[0], "隔日跳空預期%": v[1], "隔天贏大盤排名" + tag("x1"): v[2],
                         "5天贏大盤排名" + tag("x5"): v[4], "5天超額預期%": v[5], "說明": "排名 0~1，越接近 1 越強（全市場流動性足夠的股票裡排第幾）"}}


def fund(code, name):
    """基本面、籌碼、事件、新聞：讓分析師不只看 K 線。"""
    o = {"產業": (D.get("ind") or {}).get(code)}
    rv = (D.get("rev") or {}).get(code)
    if rv:
        o["月營收"] = {"月份(民國)": rv[0], "營收億": rv[1], "月增%": rv[2] and round(rv[2], 1), "年增%": rv[3] and round(rv[3], 1),
                     "累計年增%": rv[4] and round(rv[4], 1), "創近一年新高": rv[5]}
    m = ((D.get("margin") or {}).get("s") or {}).get(code)
    if m:
        o["信用交易"] = {"融資餘額張": m[0], "融資增減": m[1], "融券餘額張": m[2], "融券增減": m[3], "券資比%": round(m[2] / m[0] * 100, 1) if m[0] else None}
    b = ((D.get("sbl") or {}).get("s") or {}).get(code)
    if b:
        o["借券賣出"] = {"餘額": b[0], "增減": b[1]}
    g = ((D.get("big") or {}).get("s") or {}).get(code)
    if g:
        o["千張大戶"] = {"持股%": g[0], "週增減百分點": g[1], "股東人數週變化%": g[2]}
    rk = D.get("risk") or {}
    for k, lab in (("punish", "處置股"), ("notice", "注意股")):
        if code in (rk.get(k) or {}):
            o[lab] = rk[k][code]
    ex = [e for e in (D.get("exr") or []) if e[1] == code]
    if ex:
        o["除權息"] = [{"日": e[0], "類別": e[3], "金額": e[4]} for e in ex]
    short = name.replace("-KY", "").replace("*", "")[:4]
    nw = [n[:3] for n in (D.get("news") or []) if short and short in n[2]]
    if nw:
        o["相關新聞"] = [{"時間": n[0], "情緒": n[1], "標題": n[2]} for n in nw[:5]]
    return o


picks = D.get("picks") or {}
targets = []
_UW0 = {}
try:
    if os.environ.get("USER_WATCH") and os.path.exists(os.environ["USER_WATCH"]):
        _UW0 = L(os.environ["USER_WATCH"])
except Exception:  # noqa: BLE001
    pass
for c in list(_UW0.get("tw") or []) + (D.get("watch") or []) + list((D.get("stocks") or {}).keys()):
    targets.append(c)
for k in ("ov", "dt", "lt"):
    targets += [x["c"] for x in (picks.get(k) or [])[:10]]
targets += [x[0] for x in (D.get("heat") or [])[:45]]
seen, T = set(), []
for c in targets:
    if c in seen or c not in KA:
        continue
    seen.add(c)
    T.append(c)
T = T[:80]
s = A.get("ixs") or {}
brief = {
    "說明": "這是給你（後台 AI 分析師）的看盤資料。資料時間見 built / asof。",
    "built": A.get("built"), "asof": A.get("asof"), "live": A.get("live"),
    "大盤": {"收盤": s.get("close"), "日期": s.get("date"), "漲跌%": s.get("chg"), "均線": {k: s.get(k) for k in ("ma5", "ma10", "ma20", "ma60", "ma240")},
             "趨勢": s.get("trend"), "近20日高低": [s.get("hi20"), s.get("lo20")], "每日波動%": s.get("sd20"), "最近40日收盤": [x[1] for x in (A.get("ix") or [])[-40:]],
             "大盤相似型態": {k: (A.get("anIx") or {}).get("p", {}).get(k) for k in ("pUp", "q50")},
             "前一晚美股": A.get("us"), "美股即時": A.get("uslive"), "外資期貨": A.get("fut"), "法人近10日億": A.get("mkt"), "漲跌家數": A.get("adv"),
             "行事曆": A.get("cal") or D.get("cal"), "類股漲跌": D.get("sect"), "融資融券全市場": (D.get("margin") or {}).get("mkt"),
             "選擇權PC比近10日": (D.get("pc") or [])[-10:], "處置注意家數": {k: (D.get("risk") or {}).get(k) for k in ("nPunish", "nNoticeToday")}, "市場狀態": D.get("regime"), "新聞": [n[:3] + [n[-1]] for n in ((A.get("news") or D.get("news") or [])[:40])], "本週交易日": [d["md"] for d in (A.get("week") or {}).get("days", []) if not d.get("past")],
             "量化排名模型回測": {k: {kk: v.get(kk) for kk in ("label", "model", "n", "IC", "t", "top%", "bottom%", "top_beat_median", "ok")} for k, v in ((A.get("rk") or {}).get("eval") or {}).items()},
             "量化模型資料天數": (A.get("rk") or {}).get("days"),
             "量化隔日開高前20[代號,名稱,排名,預期跳空%]": (A.get("rk") or {}).get("topGap"), "量化5天最強前20": (A.get("rk") or {}).get("top5")},
    "個股": [x for x in (stock(c) for c in T) if x],
}
# ---------- 同產業比較（相對強弱） ----------
IND = D.get("ind") or {}
grp = {}
for c, ent in KA.items():
    R = ent[1]
    if len(R) >= 21 and IND.get(c):
        grp.setdefault(IND[c], []).append(R[-1][4] / R[-21][4] - 1)
indavg = {k: sum(v) / len(v) for k, v in grp.items() if len(v) >= 3}
for x in brief["個股"]:
    a = indavg.get(x.get("產業"))
    if a is not None:
        x["同產業比較"] = {"產業近20日平均%": round(a * 100, 2), "本檔減產業%": round(x["近20日%"] - a * 100, 2)}

# ---------- 季節性（近幾年同期大盤） ----------
try:
    TH = L(os.path.join(repo, "data", "taiex_hist.json"))
    ks = sorted(TH)
    md = str(brief["大盤"].get("日期") or ks[-1]).replace("/", "")[-4:]
    seas = []
    for y in sorted({k[:4] for k in ks})[:-1]:
        yk = [k for k in ks if k[:4] == y]
        st = [k for k in yk if k[4:] >= md]
        if len(st) >= 11:
            seas.append({"年": y, "之後10個交易日%": round((TH[st[10]] / TH[st[0]] - 1) * 100, 2)})
    brief["大盤"]["季節性_過去幾年同期"] = seas
except Exception as e:  # noqa: BLE001
    print("! seas", e)

# ---------- 跨市場與總經 ----------
U = {}
try:
    U = L(os.path.join(repo, "data", "us.json"))
except Exception as e:  # noqa: BLE001
    print("! us.json", e)
UL = {}
for cand in (os.environ.get("USLIVE") or "", os.path.join(repo, "data", "us_live.json")):
    if cand and os.path.exists(cand):
        try:
            UL = L(cand)
            break
        except Exception:  # noqa: BLE001
            pass
IXN = {"^GSPC": "標普500", "^IXIC": "那斯達克", "^DJI": "道瓊", "^SOX": "費城半導體", "^RUT": "羅素2000", "^VIX": "VIX恐慌指數",
       "^TNX": "美國10年債殖利率", "DX-Y.NYB": "美元指數", "GC=F": "黃金", "CL=F": "原油", "BTC-USD": "比特幣"}
brief["跨市場"] = {"說明": "收盤值、當日%、近20日%；即時來自美股盤中資料（可能較新）",
                 "指標": {IXN.get(i["c"], i["c"]): {"值": round(i.get("p") or 0, 2), "當日%": i.get("ch"), "近20日%": i.get("r20")} for i in (U.get("index") or [])},
                 "美股類股ETF(代號,名,當日%,5日%,20日%)": U.get("sectors"),
                 "美股盤中即時": {k: v for k, v in ((UL.get("intra") or {}).get("ix") or {}).items()} if UL else None,
                 "美股盤中時間": UL.get("t"), "美股盤中階段": (UL.get("intra") or {}).get("phase")}

# ---------- 美股個股 ----------
UK = {}
try:
    UK = L(os.path.join(repo, "data", "us_k.json"))
except Exception:  # noqa: BLE001
    pass
UW = {}
try:
    if os.environ.get("USER_WATCH") and os.path.exists(os.environ["USER_WATCH"]):
        UW = L(os.environ["USER_WATCH"])
except Exception:  # noqa: BLE001
    pass


def us_stock(c):
    rows = ((U.get("stocks") or {}).get(c) or {}).get("r") or (U.get("ohlc") or {}).get(c) or (UK.get(c) or [None, None])[1]
    if not rows or len(rows) < 25:
        return None
    nm = ((U.get("stocks") or {}).get(c) or {}).get("n") or ((U.get("all") or {}).get(c) or {}).get("n") or (UK.get(c) or [c])[0]
    cl = [r[4] for r in rows]
    sc = (U.get("all") or {}).get(c) or {}
    lq = (UL.get("q") or {}).get(c)
    intra = None
    for k in ("dt", "sw", "lt", "hot", "drop"):
        for x in (UL.get("intra") or {}).get(k) or []:
            if x.get("c") == c:
                intra = {"清單": k, **{kk: x.get(kk) for kk in ("p", "ch", "o", "h", "l", "vr", "pos", "e", "sl", "tg", "why")}}
                break
        if intra:
            break
    tg = []
    for i in range(len(rows) - 5, len(rows)):
        t = candles.tags(rows, i)
        if t:
            tg.append(rows[i][0][5:].replace("-", "/") + "：" + "、".join(NAMES.get(x, x) for x in t))
    spy = ((U.get("stocks") or {}).get("SPY") or {}).get("r") or []
    qqq = ((U.get("stocks") or {}).get("QQQ") or {}).get("r") or []
    rs = lambda B: round((cl[-1] / cl[-21] - B[-1][4] / B[-21][4]) * 100, 2) if len(B) >= 21 else None
    trs = [max(r[2], p[4]) - min(r[3], p[4]) for p, r in zip(rows[-15:-1], rows[-14:])]
    atr = sum(trs) / len(trs) if trs else None
    gap = round((rows[-1][1] / rows[-2][4] - 1) * 100, 2)
    short = str(nm)[:4]
    nw = [n[:3] for n in (U.get("news") or []) if c in n[2] or (len(short) >= 2 and short in n[2])][:4]
    return {"代號": c, "名稱": nm, "收盤": cl[-1], "日期": rows[-1][0], "近5日%": round((cl[-1] / cl[-6] - 1) * 100, 2), "近20日%": round((cl[-1] / cl[-21] - 1) * 100, 2),
            "MA20": round(sum(cl[-20:]) / 20, 2), "MA50": round(sum(cl[-50:]) / 50, 2) if len(cl) >= 50 else None,
            "日波動%": round(100 * (sum(math.log(cl[i] / cl[i - 1]) ** 2 for i in range(len(cl) - 20, len(cl))) / 20) ** 0.5, 2),
            "RSI": sc.get("rsi"), "ATR%": sc.get("atr"), "距52週高%": sc.get("dh"), "站上200日線": sc.get("a200"), "殖利率%": sc.get("y"),
            "近20日高低": [max(r[2] for r in rows[-20:]), min(r[3] for r in rows[-20:])],
            "最近30根收盤": cl[-30:], "最近12根K棒[日,開,高,低,收,量]": [[r[0][5:], round(r[1], 2), round(r[2], 2), round(r[3], 2), round(r[4], 2), r[5]] for r in rows[-12:]],
            "近5根K線型態": tg, "20日相對強弱_減SPY%": rs(spy), "20日相對強弱_減QQQ%": rs(qqq),
            "ATR14美元": round(atr, 2) if atr else None, "ATR停損參考(現價-1.5ATR)": round(cl[-1] - 1.5 * atr, 2) if atr else None, "最近一根跳空%": gap,
            "近60日高低": [max(r[2] for r in rows[-60:]), min(r[3] for r in rows[-60:])],
            "盤中即時[價,當日%,開,高,低,量]": lq[:6] if lq else None, "盤中策略訊號": intra,
            "下次財報": (U.get("earn") or {}).get(c), "系統看法": ((U.get("analysis") or {}).get(c) or {}).get("sum"), "相關新聞": [{"時間": n[0], "情緒": n[1], "標題": n[2]} for n in nw]}


ut = list(UW.get("us") or []) + list((U.get("stocks") or {}).keys())
for k in ("dt", "sw", "lt"):
    ut += [x["c"] for x in ((U.get("picks") or {}).get(k) or [])[:8]]
for k in ("dt", "sw", "hot"):
    ut += [x["c"] for x in ((UL.get("intra") or {}).get(k) or [])[:8]]
seen, US = set(), []
for c in ut:
    if c in seen:
        continue
    seen.add(c)
    x = us_stock(c)
    if x:
        US.append(x)
brief["美股個股"] = US[:max(30, len(UW.get("us") or []) + 10)]
brief["匯率台幣"] = (D.get("usx") or {}).get("fx")
# ---------- 自我檢討：上次預測 vs 實際（讓分析師從錯誤學習） ----------
PV = os.environ.get("PREV_VIEW") or ""
if PV and os.path.exists(PV):
    try:
        O = L(PV)
        def actual_tw(c):
            ent = KA.get(c)
            return {r[0]: r[4] for r in ent[1]} if ent else {}
        def actual_us(c):
            rows = ((U.get("stocks") or {}).get(c) or {}).get("r") or (U.get("ohlc") or {}).get(c) or []
            return {r[0][5:].replace("-", "/"): r[4] for r in rows}
        rev, n, hit, err, byconf = [], 0, 0, 0.0, {}
        snaps = (O.get("hist") or [])[-6:] + [{"made": O.get("made"), "s": {c: [x["base"], x["path"], x.get("conf")] for c, x in (O.get("stocks") or {}).items()},
                                              "u": {c: [x["base"], x["path"], x.get("conf")] for c, x in (O.get("us") or {}).items() if x.get("path")}}]
        last_by = {}
        for h in snaps:
            for kind, src in (("tw", h.get("s") or {}), ("us", h.get("u") or {})):
                for c, v in src.items():
                    base, path = v[0], v[1]
                    conf = v[2] if len(v) > 2 else None
                    act = actual_tw(c) if kind == "tw" else actual_us(c)
                    done = [(p["d"], p["c"], act[p["d"]]) for p in path if p["d"] in act]
                    if not done:
                        continue
                    for d, pc, ac in done:
                        n += 1
                        ok = (pc - base) * (ac - base) > 0
                        hit += ok
                        err += abs(pc - ac) / ac * 100
                        if conf:
                            b = byconf.setdefault(str(conf), [0, 0])
                            b[0] += 1
                            b[1] += ok
                    d, pc, ac = done[-1]
                    last_by[(kind, c)] = {"市場": kind, "代號": c, "預測時間": h.get("made"), "起點": base, "到": d, "預測": pc, "實際": ac,
                                          "方向對": (pc - base) * (ac - base) > 0, "誤差%": round((pc - ac) / ac * 100, 2)}
        worst = sorted(last_by.values(), key=lambda x: -abs(x["誤差%"]))[:15]
        brief["自我檢討"] = {"說明": "你之前寫的預測和實際走勢比對。請先看哪裡錯得最多、為什麼（漏看了消息？低估了波動？逆勢？），這次修正。",
                          "已驗證點數": n, "方向命中率": round(hit / n, 3) if n else None, "平均誤差%": round(err / n, 2) if n else None,
                          "各信心等級命中率": {k: round(v[1] / v[0], 3) for k, v in byconf.items() if v[0]},
                          "錯最多的幾檔": worst}
    except Exception as e:  # noqa: BLE001
        print("! self review", e)
with open(dst, "w", encoding="utf-8") as f:
    json.dump(brief, f, ensure_ascii=False)
print("brief stocks", len(brief["個股"]), "us", len(brief["美股個股"]), "size", os.path.getsize(dst))
