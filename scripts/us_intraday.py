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
FEE = 0.0016  # 國泰複委託網路單 0.08% 一買一賣（美元交割，不含換匯）
MAX_RUN = 5 * 3600 + 40 * 60
REPO, TOKEN = os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_TOKEN")
OUT = os.path.join(os.path.dirname(__file__), "..", ".live-us")
SECT = ["XLK", "SMH", "XLC", "XLY", "XLF", "XLV", "XLI", "XLE", "XLP", "XLB", "XLU", "XLRE", "^DJI", "^RUT", "^TNX", "^N225", "^KS11"]   # 只抓價格：類股、其他指數
IDX = ["SPY", "^GSPC", "^IXIC", "^SOX", "^VIX", "NQ=F", "ES=F", "TSM", "UMC", "ASX"]
NAMES = {"^GSPC": "標普 500", "^IXIC": "那斯達克", "^SOX": "費城半導體", "^VIX": "恐慌指數", "NQ=F": "那斯達克期貨", "ES=F": "標普期貨",
         "TSM": "台積電 ADR", "UMC": "聯電 ADR", "ASX": "日月光 ADR"}
HIST = []
PUSHED = {"sum": [], "drop": []}
LASTQ = {}


def et_now():
    return datetime.now(ET)


def quote(sym):
    r = U.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1d&interval=5m&includePrePost=true", pause=0.12, tries=2)
    try:
        R = r["chart"]["result"][0]
        m = R["meta"]
        ts = R.get("timestamp") or []
        q = R["indicators"]["quote"][0]
        reg = (m.get("currentTradingPeriod") or {}).get("regular") or {}
        rs, re_ = reg.get("start"), reg.get("end")
        rix = [i for i, t in enumerate(ts) if rs and re_ and rs <= t < re_] if rs else list(range(len(ts)))
        g = lambda k, ii: [q[k][i] for i in ii if (q.get(k) or [None] * len(ts))[i] is not None]
        p = m.get("regularMarketPrice")
        y = m.get("chartPreviousClose") or m.get("previousClose")
        if not p or not y:
            return None
        hi, lo, vol, op = g("high", rix), g("low", rix), sum(g("volume", rix)), g("open", rix)
        allc = [(ts[i], c) for i, c in enumerate(q.get("close") or []) if c is not None]
        xp = xt = None
        if allc and re_ and (allc[-1][0] >= re_ or allc[-1][0] < (rs or 0)):
            xt, xp = allc[-1]
        rb = []
        if rs:
            for i in rix:
                h_, l_, c_ = (q.get("high") or [None] * len(ts))[i], (q.get("low") or [None] * len(ts))[i], (q.get("close") or [None] * len(ts))[i]
                if c_ is not None and h_ is not None and l_ is not None:
                    o_ = (q.get("open") or [None] * len(ts))[i]
                    rb.append([int((ts[i] - rs) // 300), round(h_, 4), round(l_, 4), round(c_, 4), round(o_ if o_ is not None else c_, 4)])
        return {"p": round(p, 2), "y": round(y, 2), "o": round(op[0], 2) if op else round(p, 2), "h": round(max(hi + [p]), 2), "l": round(min(lo + [p]), 2),
                "v": vol, "xp": round(xp, 2) if xp else None, "xt": xt, "rb": rb}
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
    sw, lt, jump, drop, hot, dt = [], [], [], [], [], []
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
        # 當沖推薦：流動性很大、平常波動夠、今天站上開盤價往上走（複委託只能先買後賣）
        if (a.get("dv") or 0) >= 800 and (a.get("atr") or 0) >= 2 and 0.5 <= ch <= 8 and p > o and pos >= 55 and h > l:
            ok = (a.get("dv") or 0) >= 1500 and (a.get("atr") or 0) >= 2.5 and 1 <= ch <= 6 and pos >= 70 and (vr or 0) >= 1.3
            e = round(max(min(o, p), l + 0.6 * (h - l)), 2)
            e = min(e, p)
            sl = round(min(e - 0.01, max(l, e - max(0.01 * e, 0.35 * (h - l)))), 2)
            risk = e - sl
            tg = round(max(h, e + 1.5 * risk, e * (1 + 3 * FEE)), 2)
            net = (tg / e - 1 - FEE) * 100
            sc = ch * 3 + min(vr or 0, 5) * 5 + (pos - 55) / 4 + min(a.get("atr") or 0, 6) * 3 + math.log10(max(a.get("dv") or 1, 1)) * 4 + max(0, row.get("mo") or 0) * 4 + (12 if ok else 0)
            why = [f"站上開盤價 ${o}", f"量比 {vr:.1f} 倍" if vr else "量比未知", f"在今天區間 {round(pos)}% 位置", f"平常一天波動 {a.get('atr')}%"]
            dt.append({**row, "s": round(sc), "ok": ok and net >= 3 * FEE * 100, "e": e, "sl": sl, "tg": tg, "net": round(net, 2),
                       "why": "、".join(why)})
        # 長期分批：長期趨勢向上的好公司今天跌下來
        if ch <= -1.5 and a.get("a200") and (a.get("dv") or 0) >= 300:
            ok = ch <= -3 and (a.get("rsi") or 50) <= 45
            sc = -ch * 5 + (10 if ok else 0) + max(0, 50 - (a.get("rsi") or 50)) / 2
            lt.append({**row, "s": round(sc), "ok": ok, "e": round(p, 2), "sl": round(p - 3 * atr, 2), "tg": None,
                       "why": f"長期還在 200 日線上，今天跌 {ch:.1f}%；分 3–5 次買，不要一次買滿"})
    for L, top in ((sw, 60), (lt, 40), (dt, 70)):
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
    phase = "夜盤" if m < 240 else "盤前" if m < 570 else "盤中" if m < 960 else "盤後" if m < 1200 else "夜盤"
    ext = []
    if phase in ("盤前", "盤後"):
        for c, a in A.items():
            q = Q.get(c)
            if not q or not q.get("xp") or (a.get("dv") or 0) < 300:
                continue
            xch = (q["xp"] / q["p"] - 1) * 100
            if abs(xch) >= 2:
                ext.append({"c": c, "n": a.get("n") or c, "p": q["p"], "xp": q["xp"], "xch": round(xch, 2), "dv": a.get("dv"), "a200": a.get("a200")})
        ext.sort(key=lambda x: -abs(x["xch"]))
    return {"phase": phase, "et": t.strftime("%m/%d %H:%M"), "frac": round(fr, 2), "n": len(hot), "ix": ix, "qmo": qmo,
            "sw": sw[:20], "lt": lt[:15], "dt": dt[:20], "ndt": sum(1 for x in dt if x["ok"]), "jump": jump, "drop": drop, "hot": hot[:20],
            "nsw": sum(1 for x in sw if x["ok"]), "nlt": sum(1 for x in lt if x["ok"]), "ext": ext[:20]}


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
        good = [x for x in I["sw"] if x["st"] >= 3][:2]
        dg = [x for x in I.get("dt") or [] if x["st"] >= 3][:3]
        if good or dg:
            PUSHED["sum"].append("open")
            lines = ["【當沖】"] + [f"{i + 1}. {x['n']} {x['c']} ${x['p']}（{x['ch']:+.2f}%）{'★' * x['st']}\n   拉回 ${x['e']}、停損 ${x['sl']}、目標 ${x['tg']}（扣手續費淨 {x['net']:+.2f}%）" for i, x in enumerate(dg)] if dg else []
            if good:
                lines += ["【波段】"] + [f"{i + 1}. {x['n']} {x['c']} ${x['p']}（{x['ch']:+.2f}%）{'★' * x['st']}\n   拉回 ${x['e']}、停損 ${x['sl']}、目標 ${x['tg']}" for i, x in enumerate(good)]
            X.push(topic, "美股開盤 30 分鐘：當沖＋波段", "\n".join(lines) + "\n複委託只能先買後賣；收盤前一定要賣掉。條件篩選，不是買進指令。", tags="us", click=site)
    # 美股當沖：收盤前 20 分鐘提醒出場
    if 940 <= m <= 950 and "dtexit" not in PUSHED["sum"] and PUSHED["sum"].count("open"):
        PUSHED["sum"].append("dtexit")
        X.push(topic, "美股收盤前 20 分鐘", "有美股當沖部位的話，現在開始準備出場，不要留到收盤後。", tags="alarm_clock", click=site)
    # 盤前異動（美東 08:00–09:20）、盤後異動（16:15–17:30，多半是財報）
    for key, lo, hi, title in (("pre", 480, 560, "美股盤前異動"), ("post", 975, 1050, "美股盤後異動（多半是財報）")):
        if lo <= m <= hi and key not in PUSHED["sum"]:
            ex = I.get("ext") or []
            up = [x for x in ex if x["xch"] > 0][:3]
            dn = [x for x in ex if x["xch"] < 0][:3]
            if up or dn:
                PUSHED["sum"].append(key)
                body = "\n".join([f"▲ {x['n']} {x['c']} ${x['xp']}（{x['xch']:+.1f}%）" for x in up] + [f"▼ {x['n']} {x['c']} ${x['xp']}（{x['xch']:+.1f}%）" for x in dn])
                X.push(topic, title, body + "\n盤前盤後成交量少、價差大，開盤後常會變；想做的等正常盤開盤 15–30 分鐘方向確定再說。", tags="chart_with_upwards_trend", click=site)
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
    if os.path.exists(os.path.join(OUT, "us_ip.json")):
        git("add", "us_ip.json")
    if os.path.exists(os.path.join(OUT, "us_sig_hist.json")):
        git("add", "us_sig_hist.json")
    try:
        import slots
        slots.spread(OUT, ["us_live.json", "us_ip.json"], git)
    except Exception as e:  # noqa: BLE001
        print("slots", e)
    git("commit", "-q", *([] if first else ["--amend"]), "-m", "us live")
    r = git("push", "-q", "-f", "origin", "live-us")
    print("push", "ok" if r.returncode == 0 else r.stderr[-200:])


def restore_ip():
    """接班時把分支上的 us_ip.json 拿回來（盤前／盤後新的一班不會重算，不拿回來推的時候就會不見）"""
    try:
        j = U.get(f"https://raw.githubusercontent.com/{REPO}/live-us/us_ip.json", tries=1)
        if j and j.get("s"):
            os.makedirs(OUT, exist_ok=True)
            with open(os.path.join(OUT, "us_ip.json"), "w", encoding="utf-8") as fh:
                json.dump(j, fh, ensure_ascii=False, separators=(",", ":"))
            print("us_ip restored", j.get("t"))
    except Exception as e:  # noqa: BLE001
        print("us_ip restore fail", e)


def restore_pushed(t):
    try:
        j = U.get(f"https://raw.githubusercontent.com/{REPO}/live-us/us_live.json", tries=1)
        if j and j.get("day") == t.strftime("%Y-%m-%d") and j.get("pushed"):
            PUSHED.update(j["pushed"])
            print("restored pushed", PUSHED)
    except Exception:  # noqa: BLE001
        pass


def relay():
    """快到 GitHub 6 小時上限前，叫下一班接手（GITHUB_TOKEN 可以觸發 workflow_dispatch）。"""
    if not (REPO and TOKEN):
        return
    import urllib.request
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}/actions/workflows/us_intraday.yml/dispatches", method="POST",
                                 data=json.dumps({"ref": "main"}).encode(),
                                 headers={"Authorization": "Bearer " + TOKEN, "Accept": "application/vnd.github+json"})
    try:
        urllib.request.urlopen(req, timeout=30)
        print("relay ok")
    except Exception as e:  # noqa: BLE001
        print("relay fail", e)


def active(t):
    m = t.hour * 60 + t.minute
    # 美股幾乎 24 小時：週日 20:00 夜盤開始 → 週五 20:05 盤後結束，中間一直跑（夜盤 20:00–04:00、盤前、正常盤、盤後）
    wd = t.weekday()
    if wd <= 3:
        return True
    if wd == 4:
        return m <= 1205
    if wd == 6:
        return m >= 1195
    return False


def save_hist(SIG):
    """把今天的訊號存進歷史（保留最近 60 個交易日）"""
    H = getattr(SIG, "hist", None)
    if H is None:
        return
    if SIG.day and SIG.list:
        j = SIG.to_json()
        H["days"][SIG.day] = {"list": j["list"], "today": j["today"], "skip": j.get("skip")}
    for d in sorted(H["days"])[:-60]:
        H["days"].pop(d, None)
    H["t"] = datetime.now(TW).strftime("%Y-%m-%d %H:%M")
    with open(os.path.join(OUT, "us_sig_hist.json"), "w", encoding="utf-8") as fh:
        json.dump(H, fh, ensure_ascii=False, separators=(",", ":"))


def ip_all(Q, t):
    """全部美股：今天的 5 分 K＋到收盤的相似型態預測，寫成 us_ip.json（跟 us_live.json 一起推）"""
    import numpy as np
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ai"))
    import ipath as IPm
    m = (t.hour * 60 + t.minute) - 570
    if t.weekday() >= 5 or not 5 <= m <= 390 + 240:
        return
    if not getattr(ip_all, "bt", None):
        j = U.get(f"https://raw.githubusercontent.com/{REPO}/ipath/ipath_bt.json", tries=1) or {}
        ip_all.bt, ip_all.built = (j.get("us") or {}).get("bt") or {}, j.get("built")
    today = t.strftime("%Y-%m-%d")
    out = {}
    for c, q in Q.items():
        rb = q.get("rb") or []
        if c[0] == "^" or "=" in c or c in SECT or len(rb) < 2:
            continue
        bars = np.full((IPm.NB["us"], 5), np.nan)
        for b in rb:
            if 0 <= b[0] < IPm.NB["us"]:
                bars[b[0]] = [b[4], b[1], b[2], b[3], 0]
        f = IPm.live_forecast("us", bars, q.get("y"), sym=c, today=today)
        if f:
            f["y"] = q.get("y")
            out[c] = f
    if not out:   # 什麼都沒算到就不要把原本的蓋成空的
        print("ip all 0, keep previous")
        return
    obj = {"t": t.strftime("%Y-%m-%d %H:%M") + " 美東", "day": today, "built": ip_all.built, "bt": ip_all.bt, "s": out}
    with open(os.path.join(OUT, "us_ip.json"), "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
    print("ip all", len(out))


def main():
    once = len(sys.argv) > 1 and sys.argv[1] == "once"
    US = U.load(os.path.join(U.DATA, "us.json"), {})
    A = US.get("all") or {}
    syms = list(dict.fromkeys(IDX + list(A.keys()) + SECT))
    print("universe", len(syms))
    setup_branch()
    restore_ip()
    start, first = time.time(), True
    restore_pushed(et_now())
    SIG = None
    try:  # 即時當沖訊號（開盤 30 分鐘區間突破）
        import us_signals, numpy as np
        sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ai"))
        import ipath as IPm
        lib = IPm.load_lib("us")
        rank = {}
        if lib is not None:
            last = {}
            for sname, a_ in zip(lib["sym"].tolist(), lib["atr"].tolist()):
                last[sname] = a_
            vals = sorted(last.values())
            rank = {k: (sum(1 for x in vals if x <= v) / len(vals)) for k, v in last.items()}
        fund = (U.get(f"https://raw.githubusercontent.com/{REPO}/ipath/us_fund.json", tries=1) or {}).get("s") or {}
        SIG = us_signals.Signals(rank, fund, last if lib is not None else {})
        try:
            j = U.get(f"https://raw.githubusercontent.com/{REPO}/live-us/us_live.json", tries=1)
            SIG.restore((j or {}).get("sig"), et_now().strftime("%Y-%m-%d"))
            # 當沖歷史：讀回之前存的，再把「上一個交易日」的訊號補進去
            H = U.get(f"https://raw.githubusercontent.com/{REPO}/live-us/us_sig_hist.json", tries=1) or {}
            H = H if isinstance(H, dict) and isinstance(H.get("days"), dict) else {"days": {}}
            old = (j or {}).get("sig") or {}
            if old.get("day") and old.get("list") is not None and old["day"] != et_now().strftime("%Y-%m-%d"):
                H["days"][old["day"]] = {"list": old["list"], "today": old.get("today"), "skip": old.get("skip")}
            SIG.hist = H
            save_hist(SIG)
        except Exception:  # noqa: BLE001
            pass
        print("signals ready", len(rank))
    except Exception as e:  # noqa: BLE001
        print("signals fail", e)
    try:  # 盤中 K 線預測（背景）：自選股＋當沖候選＋漲跌最大的
        import ip_live
        def movers():
            r = sorted(((abs(v["p"] / v["y"] - 1), c) for c, v in LASTQ.items() if v.get("y") and c not in IDX), reverse=True)
            return [c for _, c in r[:15]]
        pass  # 美股盤中 K 線預測改在主迴圈裡對全部股票算（下面 ip_all）
    except Exception as e:  # noqa: BLE001
        print("ip start fail", e)
    NW = None
    try:  # 消息雷達：背景更新，跟報價互不影響
        import news_watch
        NW = news_watch.Driver()
    except Exception as e:  # noqa: BLE001
        print("news driver fail", e)
    IL = None
    try:  # 盤中每 20 分鐘用即時價重跑獨立分析師（美股、台股）
        import indie_live
        IL = indie_live.Driver()
    except Exception as e:  # noqa: BLE001
        print("indie driver fail", e)
    while True:
        t0 = time.time()
        t = et_now()
        if NW and not once:
            try:
                NW.tick()
            except Exception as e:  # noqa: BLE001
                print("news tick", e)
        if IL and not once:
            try:
                IL.tick()
            except Exception as e:  # noqa: BLE001
                print("indie tick", e)
        try:
            Q = {}
            from concurrent.futures import ThreadPoolExecutor
            with ThreadPoolExecutor(8) as ex:  # 約 600 檔，同時抓 8 檔，1 分鐘內抓完
                for s, q in zip(syms, ex.map(quote, syms)):
                    if q:
                        Q[s] = q
            if Q:
                LASTQ.clear()
                LASTQ.update(Q)
                I = compute(A, Q, t)
                allq = {c: [v["p"], round((v["p"] / v["y"] - 1) * 100, 2), v["o"], v["h"], v["l"], v["v"], v.get("xp")] for c, v in Q.items() if v.get("y")}
                obj = {"t": datetime.now(TW).strftime("%Y-%m-%d %H:%M:%S"), "et": t.strftime("%Y-%m-%d %H:%M"), "day": t.strftime("%Y-%m-%d"),
                       "intra": I, "q": allq, "pushed": PUSHED}
                try:
                    ip_all(Q, t)
                except Exception as e:  # noqa: BLE001
                    print("ip error", e)
                if SIG is not None:
                    try:
                        spy = Q.get("SPY") or Q.get("^GSPC") or {}  # SPY 不在清單時用標普 500 指數
                        spy_ok = bool(spy.get("p") and spy.get("o") and spy["p"] > spy["o"])
                        newsig = SIG.update(Q, {c: (A.get(c) or {}).get("n") or c for c in Q}, t.strftime("%Y-%m-%d"), spy_ok, mkt=(Q.get("^GSPC") or Q.get("SPY") or {}).get("rb"))
                        obj["sig"] = SIG.to_json()
                        save_hist(SIG)
                        obj["sig"]["spy_ok"] = SIG.mkt_ok if SIG.mkt_ok is not None else spy_ok
                        topic = (U.CFG or {}).get("ntfy")
                        good = sorted([x for x in newsig if x.get("q", 1) >= 2], key=lambda x: -x.get("q", 1))
                        for x in good[:3]:
                            if topic and len(SIG.list) <= 15:
                                X.push(topic, f"⚡ 美股當沖{'★' * x.get('q', 1)}：{x['c']} 突破後拉回守住，買點出現",
                                       f"{x['n']} {x['c']} 現在約 ${x['e']}（比大盤強 {x.get('rs', 0):+.1f}%）\n支撐 ${x['sl']}（5 分 K 收盤跌破就賣）｜緊停損 ${x.get('sl2', x['sl'])}（跌回突破價就賣）\n目標 ${x['tg']}；大盤跌回開盤價或 90 分鐘沒漲也賣\n"
                                       "回測這套規則扣成本後平均小賠，請用小部位、一定照停損。不是買賣指令。", tags="zap",
                                       click="https://ryan122812288-netizen.github.io/tw-stock-dashboard/#us")
                    except Exception as e:  # noqa: BLE001
                        print("signals error", e)
                HIST.append((time.time(), {c: (v["p"], v["v"]) for c, v in Q.items()}, {s: Q[s]["p"] for s in IDX if Q.get(s)}))
                del HIST[:-3]
                publish(obj, first)
                first = False
                alerts(I, t)
                try:
                    import price_alerts as PA
                    if 570 <= t.hour * 60 + t.minute <= 960:
                        PA.check("us", {c: v["p"] for c, v in Q.items() if v.get("p")}, {c: (A.get(c) or {}).get("n") or c for c in Q},
                                 X.push, (U.CFG or {}).get("ntfy"), "https://ryan122812288-netizen.github.io/tw-stock-dashboard/#us")
                except Exception as e:  # noqa: BLE001
                    print("price alerts error", e)
                print(obj["t"], "ET", I["et"], I["phase"], "quotes", len(Q), "dt", I.get("ndt"), "sw", I["nsw"], "ext", len(I.get("ext") or []), "qmo", I["qmo"])
        except Exception as e:  # noqa: BLE001
            print("error", e)
        t = et_now()
        if once or not active(t):
            break
        if time.time() - start > MAX_RUN:
            relay()
            break
        m = t.hour * 60 + t.minute
        iv = 60 if 570 <= m < 960 else 120 if 240 <= m < 1200 else 240  # 正常盤每 1 分鐘、盤前盤後每 2 分鐘、夜盤每 4 分鐘
        time.sleep(max(10, iv - (time.time() - t0)))


if __name__ == "__main__":
    main()
