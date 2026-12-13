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
        bars.append({"日": R[i][0], "開": R[i][1], "高": R[i][2], "低": R[i][3], "收": R[i][4], "量張": R[i][5],
                     "型態": [{"名": NAMES.get(t, t), "5天後贏大盤機率": (CP.get(t, {}).get("5") or [None] * 4)[3]} for t in tg]})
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
            "最近30根收盤": c[-30:], "最近12根K棒逐根": bars,
            "相似型態": {"5天上漲機率": (p.get("pUp") or [None] * 5)[4], "5天贏大盤機率": (x.get("pUp") or [None] * 5)[4], "10天中位數%": (p.get("q50") or [None] * 10)[9]} if p else None,
            "法人張數": {"外資5日": inst[0], "外資20日": inst[1], "投信5日": inst[2], "投信20日": inst[3]} if inst else None,
            "評價": {"殖利率": val[0], "本益比": val[1], "淨值比": val[2]} if val else None}


picks = D.get("picks") or {}
targets = []
for c in (D.get("watch") or []) + list((D.get("stocks") or {}).keys()):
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
             "行事曆": A.get("cal"), "新聞": (A.get("news") or [])[:20], "本週交易日": [d["md"] for d in (A.get("week") or {}).get("days", []) if not d.get("past")]},
    "個股": [x for x in (stock(c) for c in T) if x],
}
with open(dst, "w", encoding="utf-8") as f:
    json.dump(brief, f, ensure_ascii=False)
print("brief stocks", len(brief["個股"]), "size", os.path.getsize(dst))
