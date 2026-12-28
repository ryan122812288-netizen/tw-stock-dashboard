"""盤中重新分析：把即時價接在日 K 後面，讓「獨立分析師」盤中每 20 分鐘重算一次，不用等收盤。
成交量用「今天到現在的量 ÷ 這個時間通常完成的比例」換算成全天，避免早盤量還沒出來就被當成量縮。
每次都跟「上一個收盤的正式分析」平滑，所以盤中重跑不會愈跑愈飄。結果放在 live-ai 分支的 tw.json／us.json。
用法：python scripts/indie_live.py tw|us [push]
"""
import json, os, shutil, subprocess, sys, tempfile, time
from datetime import datetime
import news_watch as N

ROOT = os.path.abspath(N.ROOT)
# 台股一天成交量大約完成幾成（開盤後分鐘數 → 比例，概略值）
CURVE = [(0, .02), (15, .13), (30, .21), (60, .34), (120, .53), (180, .68), (240, .83), (265, .92), (270, 1)]


def frac_tw(m):
    if m >= 270:
        return 1.0
    for (a, x), (b, y) in zip(CURVE, CURVE[1:]):
        if a <= m <= b:
            return x + (y - x) * (m - a) / (b - a)
    return .02


def run(m, push):
    t0 = time.time()
    W = tempfile.mkdtemp()
    dat, aio = os.path.join(W, "repo", "data"), os.path.join(W, "ai")
    os.makedirs(dat); os.makedirs(aio)
    src = lambda f: os.path.join(ROOT, "data", f)
    for f in ("data.json", "events.json", "us_news.json"):
        if os.path.exists(src(f)):
            shutil.copy(src(f), os.path.join(dat, f))
    dst = os.path.join(W, "indie.json")
    base = N.jload(src("indie.json"), {})
    keep = "stocks" if m == "tw" else "us"
    json.dump({"built": base.get("built"), keep: base.get(keep) or {}}, open(dst, "w"))
    n = 0
    if m == "us":
        L = N.jget(N.RAW + "live-us/us_live.json?t=%d" % t0, {}) or {}
        day, fr = L.get("day"), max(.03, (L.get("intra") or {}).get("frac") or 1)
        if (L.get("intra") or {}).get("phase") not in ("盤中", "盤後"):
            return N.log("indie_live 美股不在盤中")
        Q = L.get("q") or {}
        U, K = N.jload(src("us.json"), {}), N.jload(src("us_k.json"), {})

        def add(c, R):
            q = Q.get(c)
            if q and q[0] and q[2] and R and str(R[-1][0]) < day:
                R.append([day, q[2], q[3], q[4], q[0], int((q[5] or 0) / fr)])
                return 1
            return 0
        for c, v in K.items():
            n += add(c, v[1])
        for c, v in (U.get("stocks") or {}).items():
            add(c, v.get("r"))
        for c, R in (U.get("ohlc") or {}).items():
            add(c, R)
        json.dump(U, open(os.path.join(dat, "us.json"), "w")); json.dump(K, open(os.path.join(dat, "us_k.json"), "w"))
        json.dump({}, open(os.path.join(aio, "kall.json"), "w")); json.dump({}, open(os.path.join(aio, "d.json"), "w"))
        stamp = L.get("t")
    else:
        L = N.jget(N.RAW + "live/live.json?t=%d" % t0, {}) or {}
        now = datetime.now(N.TW)
        day = (L.get("t") or "")[:10]
        if day != now.strftime("%Y-%m-%d") or (L.get("t") or "")[11:16] < "09:05":
            return N.log("indie_live 台股還沒有今天的報價")
        hh, mm = int(L["t"][11:13]), int(L["t"][14:16])
        fr = frac_tw((hh - 9) * 60 + mm)
        md = day[5:].replace("-", "/")
        AI = N.jget(N.RAW + "ai/d.json?t=%d" % (t0 // 600), None)
        KA = N.jget(N.RAW + "ai/kall.json?t=%d" % (t0 // 600), None)
        if not AI or not KA:
            return N.log("indie_live 抓不到日 K 資料包")
        Q = {c: (v.get("p"), v.get("o"), v.get("h"), v.get("l"), v.get("v")) for c, v in (L.get("q") or {}).items() if v}
        for c, v in (L.get("qa") or {}).items():
            if v and c not in Q:
                Q[c] = (v[0], v[2], v[3], v[4], v[5])
        K2, same = {}, 0
        for c, (p, o, h, l, v) in Q.items():
            e = KA.get(c)
            if not e or not p or not o or len(e[1]) < 30:
                continue
            R = e[1]
            if R[-1][0] == md:      # 收盤資料已經進來了，不用再接
                return N.log("indie_live 台股收盤資料已更新，不重跑")
            same += p == R[-1][4]
            R.append([md, o, h, l, p, int((v or 0) / fr)])
            K2[c] = e
            n += 1
        if n and same / n > .7:
            return N.log("indie_live 台股今天休市")
        json.dump(AI, open(os.path.join(aio, "d.json"), "w")); json.dump(K2, open(os.path.join(aio, "kall.json"), "w"))
        for f in ("us.json", "us_k.json"):
            json.dump({}, open(os.path.join(dat, f), "w"))
        stamp = L.get("t")
    if n < 50:
        return N.log("indie_live 報價太少", n)
    r = subprocess.run([sys.executable, os.path.join(ROOT, "ai", "analyst.py"), os.path.join(W, "repo"), aio, dst], capture_output=True, text=True, timeout=600, cwd=ROOT)
    if r.returncode:
        return N.log("indie_live 失敗", r.stderr[-400:])
    J = json.load(open(dst))
    S = J.get(keep) or {}
    for x in S.values():
        x["summary"] = "盤中" + x["summary"][2:] if (x.get("summary") or "").startswith("收盤") else x.get("summary")
    o = {"t": (stamp or "")[:16], "day": day, "s": S}
    out = "/tmp/live_ai"
    os.makedirs(out, exist_ok=True)
    other = "us" if m == "tw" else "tw"
    if push:
        old = N.jget(N.RAW + f"live-ai/{other}.json?t=%d" % t0, None)
        if old:
            json.dump(old, open(os.path.join(out, other + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(o, open(os.path.join(out, m + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
    shutil.rmtree(W, ignore_errors=True)
    N.log("indie_live", m, len(S), "檔", stamp, f"{time.time() - t0:.0f}s")
    if push and N.TOKEN:
        subprocess.run(["rm", "-rf", os.path.join(out, ".git")])
        g = lambda *a: subprocess.run(["git", "-C", out, *a], capture_output=True, text=True)
        g("init", "-q", "-b", "live-ai"); g("add", ".")
        g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "盤中分析")
        p = g("push", "-q", "-f", f"https://x-access-token:{N.TOKEN}@github.com/{N.REPO}.git", "live-ai:live-ai")
        N.log("push live-ai", "ok" if p.returncode == 0 else p.stderr.replace(N.TOKEN, "***")[-200:])


class Driver:
    """us_intraday.py 每圈呼叫一次：美股、台股盤中各每 20 分鐘重算"""
    def __init__(self):
        self.p, self.last = None, {"tw": 0, "us": 0}

    def tick(self):
        if self.p is not None and self.p.poll() is None:
            return
        e, w = datetime.now(N.NY), datetime.now(N.TW)
        em, wm = e.hour * 60 + e.minute, w.hour * 60 + w.minute
        for m, on in (("us", e.weekday() < 5 and 578 <= em <= 985), ("tw", w.weekday() < 5 and 550 <= wm <= 835)):
            if on and time.time() - self.last[m] >= 1200:
                self.last[m] = time.time()
                self.p = subprocess.Popen([sys.executable, "-u", os.path.abspath(__file__), m, "push"])
                return


if __name__ == "__main__":
    run(sys.argv[1], len(sys.argv) > 2 and sys.argv[2] == "push")
