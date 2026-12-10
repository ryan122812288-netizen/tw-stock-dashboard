"""美股盤中即時清單：美東 09:30–16:00 每 2.5 分鐘抓一次報價，算出波段推薦、長期分批、急拉急殺，
寫到 live-us 分支的 us_live.json，並在重要時點用 ntfy 推播。

用法：python scripts/us_intraday.py          # 跑到美東 16:10 或執行快 5 小時 40 分
      python scripts/us_intraday.py once     # 只跑一次（測試用）
"""
import json, math, os, subprocess, sys, time, urllib.parse
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(__file__))
import update as U  # noqa: E402
import extra_data as X  # noqa: E402

ET, TW = ZoneInfo("America/New_York"), ZoneInfo("Asia/Taipei")
INTERVAL = int(os.environ.get("US_INTERVAL", "150"))
MAX_RUN = 5 * 3600 + 40 * 60
REPO, TOKEN = os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_TOKEN")
OUT = os.path.join(os.path.dirname(__file__), "..", ".live-us")
IDX = ["^GSPC", "^IXIC", "^SOX", "^VIX", "NQ=F", "ES=F", "TSM", "UMC", "ASX"]
NAMES = {"^GSPC": "標普 500", "^IXIC": "那斯達克", "^SOX": "費城半導體", "^VIX": "恐慌指數", "NQ=F": "那斯達克期貨", "ES=F": "標普期貨",
         "TSM": "台積電 ADR", "UMC": "聯電 ADR", "ASX": "日月光 ADR"}
HIST = []
PUSHED = {"sum": [], "drop": []}


def et_now():
    return datetime.now(ET)


def quote(sym):
    r = U.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1d&interval=5m", pause=0.15, tries=2)
    try:
        R = r["chart"]["result"][0]
        m = R["meta"]
        q = R["indicators"]["quote"][0]
        cl = [c for c in q.get("close") or [] if c is not None]
        hi = [c for c in q.get("high") or [] if c is not None]
        lo = [c for c in q.get("low") or [] if c is not None]
        vol = sum(v for v in q.get("volume") or [] if v)
        p = m.get("regularMarketPrice") or (cl[-1] if cl else None)
        y = m.get("chartPreviousClose") or m.get("previousClose")
        if not p or not y:
            return None
        op = next((c for c in q.get("open") or [] if c), p)
        return {"p": round(p, 2), "y": round(y, 2), "o": round(op, 2), "h": round(max(hi + [p]), 2), "l": round(min(lo + [p]), 2), "v": vol}
    except Exception:  # noqa: BLE001
        return None


def frac_now(t):
    m = (t.hour * 60 + t.minute) - (9 * 60 + 30)
    return 1.0 if m >= 390 or m < 0 else max(0.05, m / 390)


def tick(p):
    return 0.01


def compute(A, Q, t):
    fr = frac_now(t)
    old = HIST[0][1] if len(HIST) >= 3 else {}
    sw, lt, jump, drop, hot = [], [], [], [], []
    for c, a in A.items():
        q = Q.get(c)
        if not q:
            continue
        p, y, h, l, o = q["p"], q["y"], q["h"], q["l"], q["o"]
        ch = (p / y - 1) * 100
        avg_sh = (a.get("dv") or 0) * 1e6 / max(a.get("p") or p, 0.01)
        vr = q["v"] / (avg_sh * fr) if avg_sh and q["v"] else None
        pos = (p - l) / (h - l) * 100 if h > l else 50
        nh = (h / p - 1) * 100
        atr = (a.get("atr") or 2.5) / 100 * p  # 平常一天波動（金額）
        row = {"c": c, "n": a.get("n") or c, "p": p, "ch": round(ch, 2), "h": h, "l": l, "o": o, "vr": round(vr, 2) if vr else None,
               "pos": round(pos), "nh": round(nh, 2), "atr": a.get("atr"), "rsi": a.get("rsi"), "dh": a.get("dh"), "a200": a.get("a200"),
               "amt": round(p * q["v"] / 1e6)}
        o0 = old.get(c)
        if o0 and o0[0]:
            row["mo"] = round((p / o0[0] - 1) * 100, 2)
        hot.append(row)
        # 波段推薦：強勢、帶量、在高檔、站上 20 日線（用昨天資料判斷）
        if ch >= 1 and pos >= 55 and (a.get("dv") or 0) >= 150:
            ok = ch >= 2 and (vr or 0) >= 1.3 and nh <= 1.5 and bool(a.get("a20")) and pos >= 75
            e = round(max(o, p - 0.5 * atr), 2)
            sl = round(min(e - 0.01, max(l, e - 1.2 * atr)), 2)
            tg = round(e + 2 * (e - sl), 2)
            sc = ch * 4 + min(vr or 0, 4) * 6 - nh * 5 + (6 if a.get("a200") else 0) + (pos - 55) / 5 + (12 if ok else 0)
            why = [f"量比 {vr:.1f} 倍" if vr else "量比未知", f"在今天區間 {round(pos)}% 位置"]
            if a.get("a200"):
                why.append("在 200 日線上（長期趨勢向上）")
            sw.append({**row, "s": round(sc), "ok": ok, "e": e, "sl": sl, "tg": tg, "why": "、".join(why)})
        # 長期分批：長期趨勢向上的好公司今天跌下來
        if ch <= -1.5 and a.get("a200") and (a.get("dv") or 0) >= 300:
            ok = ch <= -3 and (a.get("rsi") or 50) <= 45
            sc = -ch * 5 + (10 if ok else 0) + max(0, 50 - (a.get("rsi") or 50)) / 2
            lt.append({**row, "s": round(sc), "ok": ok, "e": round(p, 2), "sl": round(p - 3 * atr, 2), "tg": None,
                       "why": f"長期還在 200 日線上，今天跌 {ch:.1f}%；分 3–5 次買，不要一次買滿"})
    for L, top in ((sw, 60), (lt, 40)):
        L.sort(key=lambda x: -x["s"])
        for x in L:
            x["st"] = 5 if x["ok"] and x["s"] >= top else 4 if x["ok"] else 3 if x["s"] >= top * .7 else 2 if x["s"] >= top * .45 else 1
        L.sort(key=lambda x: (-x["st"], -x["s"]))
    hot.sort(key=lambda x: -x["amt"])
    jump = sorted([r for r in hot if (r.get("mo") or 0) >= 1.2], key=lambda r: -r["mo"])[:12]
    drop = sorted([r for r in hot if r["ch"] <= -4], key=lambda r: r["ch"])[:12]
    ix = {s: {**Q[s], "ch": round((Q[s]["p"] / Q[s]["y"] - 1) * 100, 2), "n": NAMES.get(s, s)} for s in IDX if Q.get(s)}
    ixo = HIST[0][2] if len(HIST) >= 3 else {}
    qmo = round((Q["^IXIC"]["p"] / ixo["^IXIC"] - 1) * 100, 2) if ixo.get("^IXIC") and Q.get("^IXIC") else None
    m = t.hour * 60 + t.minute
    phase = "盤前" if m < 570 else "盤中" if m < 960 else "收盤"
    return {"phase": phase, "et": t.strftime("%m/%d %H:%M"), "frac": round(fr, 2), "n": len(hot), "ix": ix, "qmo": qmo,
            "sw": sw[:20], "lt": lt[:15], "jump": jump, "drop": drop, "hot": hot[:20],
            "nsw": sum(1 for x in sw if x["ok"]), "nlt": sum(1 for x in lt if x["ok"])}


def tw_impact(I):
    ix = I["ix"]
    sox, tsm = (ix.get("^SOX") or {}).get("ch"), (ix.get("TSM") or {}).get("ch")
    if sox is None:
        return ""
    est = round(sox * 0.35, 2)
    lean = "台股今天容易開高" if sox >= 1 else "台股今天容易開低" if sox <= -1 else "對台股影響不大"
    return f"費半 {sox:+.2f}%、台積電 ADR {tsm:+.2f}% → {lean}（依過去相關性，加權指數約 {est:+.2f}%）" if tsm is not None else f"費半 {sox:+.2f}% → {lean}"


def alerts(I, t):
    topic = (U.CFG or {}).get("ntfy")
    if not topic:
        return
    site = "https://ryan122812288-netizen.github.io/tw-stock-dashboard/#us"
    m = t.hour * 60 + t.minute
    # 開盤 30 分鐘後：波段強勢名單
    if 600 <= m <= 615 and "open" not in PUSHED["sum"]:
        good = [x for x in I["sw"] if x["st"] >= 3][:3]
        if good:
            PUSHED["sum"].append("open")
            lines = [f"{i + 1}. {x['n']} {x['c']} ${x['p']}（{x['ch']:+.2f}%）{'★' * x['st']}\n   拉回 ${x['e']} 附近、停損 ${x['sl']}、目標 ${x['tg']}" for i, x in enumerate(good)]
            X.push(topic, "美股開盤 30 分鐘：波段強勢", "\n".join(lines) + "\n複委託手續費較高，適合波段不適合當沖。\n條件篩選，不是買進指令。", tags="us", click=site)
    # 那斯達克急殺
    qmo = I.get("qmo")
    if qmo is not None and qmo <= -0.8 and 575 <= m <= 955 and len(PUSHED["drop"]) < 2 and (not PUSHED["drop"] or m - PUSHED["drop"][-1] >= 60):
        PUSHED["drop"].append(m)
        X.push(topic, "美股急殺：那斯達克 5 分鐘大跌", f"那斯達克近幾分鐘 {qmo:+.2f}%。手上美股先檢查停損，不要急著攤平。", tags="warning", click=site)
    # 收盤速報（台灣清晨）
    if 960 <= m <= 975 and "close" not in PUSHED["sum"]:
        PUSHED["sum"].append("close")
        ix = I["ix"]
        head = "、".join(f"{v['n']} {v['ch']:+.2f}%" for k, v in ix.items() if k in ("^GSPC", "^IXIC", "^SOX"))
        lt = [x for x in I["lt"] if x["st"] >= 3][:3]
        body = f"{head}\n{tw_impact(I)}"
        if lt:
            body += "\n長期分批觀察（跌深的好公司）：" + "、".join(f"{x['n']} {x['ch']:+.1f}%" for x in lt)
        X.push(topic, "美股收盤速報", body + "\n條件篩選，不是買賣指令。", tags="bell", click=site)


def git(*a):
    return subprocess.run(["git", "-C", OUT, *a], capture_output=True, text=True)


def setup_branch():
    os.makedirs(OUT, exist_ok=True)
    if not os.path.isdir(os.path.join(OUT, ".git")):
        git("init", "-q")
        git("checkout", "-q", "-b", "live-us")
        git("config", "user.name", "stock-bot")
        git("config", "user.email", "stock-bot@users.noreply.github.com")
        if REPO and TOKEN:
            git("remote", "add", "origin", f"https://x-access-token:{TOKEN}@github.com/{REPO}.git")


def publish(obj, first):
    U.save(os.path.join(OUT, "us_live.json"), obj)
    if not (REPO and TOKEN):
        print("（沒有 GITHUB_TOKEN，只寫本機）")
        return
    git("add", "us_live.json")
    git("commit", "-q", *([] if first else ["--amend"]), "-m", "us live")
    r = git("push", "-q", "-f", "origin", "live-us")
    print("push", "ok" if r.returncode == 0 else r.stderr[-200:])


def main():
    once = len(sys.argv) > 1 and sys.argv[1] == "once"
    US = U.load(os.path.join(U.DATA, "us.json"), {})
    A = US.get("all") or {}
    syms = list(dict.fromkeys(IDX + list(A.keys())))
    print("universe", len(syms))
    setup_branch()
    start, first = time.time(), True
    while True:
        t0 = time.time()
        t = et_now()
        try:
            Q = {}
            for s in syms:
                q = quote(s)
                if q:
                    Q[s] = q
            if Q:
                I = compute(A, Q, t)
                obj = {"t": datetime.now(TW).strftime("%Y-%m-%d %H:%M:%S"), "et": t.strftime("%Y-%m-%d %H:%M"), "intra": I}
                HIST.append((time.time(), {c: (v["p"], v["v"]) for c, v in Q.items()}, {s: Q[s]["p"] for s in IDX if Q.get(s)}))
                del HIST[:-3]
                publish(obj, first)
                first = False
                alerts(I, t)
                print(obj["t"], "ET", I["et"], "quotes", len(Q), "sw", I["nsw"], "lt", I["nlt"], "jump", len(I["jump"]), "qmo", I["qmo"])
        except Exception as e:  # noqa: BLE001
            print("error", e)
        t = et_now()
        if once or t.hour * 60 + t.minute > 16 * 60 + 10 or t.weekday() >= 5 or time.time() - start > MAX_RUN:
            break
        time.sleep(max(10, INTERVAL - (time.time() - t0)))


if __name__ == "__main__":
    main()
