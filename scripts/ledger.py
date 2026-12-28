"""🧠 預測帳本：每天收盤後把每個模型的預測存起來，到期後自動對答案，長期累積真實成績，再用成績調整「綜合結論」的權重。
存在 ledger 分支：
  pred.json   還沒到期的預測 {市場:{日期:{模型:{代號:分數}}}}
  days.json   每天每個模型的成績（永久累積）{市場:{模型:{日期:[IC, 命中率, 前10%-後10%報酬差%, 檔數, 前20名平均超額%]}}}
  sum.json    給網頁看的總結＋目前權重
  arch/YYYY-MM.json  所有原始預測（以後可以拿來重新訓練、檢查）
只用預測當下已經公開的資料；分數寫進去之後不會再改（同一天重跑只補缺的模型）。
用法：python scripts/ledger.py tw|us <ledger 資料夾> [push]
"""
import glob, json, os, statistics as st, subprocess, sys, time
from datetime import datetime
import news_watch as N

ROOT = os.path.abspath(N.ROOT)
# 模型 → (天數, 說明, 回測 IC 當作起始信心)
MODELS = {
    "ind5": (5, "獨立分析師（規則綜合）", 0.012), "alp5": (5, "10 年方向模型", None), "kpt5": (5, "K 線相似型態", 0.008), "rnk5": (5, "量化排名（5 天）", 0.0),
    "alp10": (10, "10 年方向模型（10 天）", None), "gap1": (1, "隔日開高排名", 0.05), "jmp5": (5, "大變動預警（大漲機率）", None), "rng1": (1, "今天高低點範圍", None),
    "th20": (20, "投資理論綜合（1 個月）", None), "th60": (60, "投資理論綜合（3 個月）", None),
}
VOTE = ("ind5", "alp5", "kpt5")                  # 綜合結論用的三個
DEFAULT = {"tw": {"ind5": .45, "alp5": .35, "kpt5": .20}, "us": {"ind5": .70, "alp5": 0.0, "kpt5": .30}}
PRIOR_DAYS = 40                                  # 回測的信心相當於幾個「有效天數」


def ranks(v):
    o = sorted(range(len(v)), key=lambda i: v[i])
    r = [0.0] * len(v)
    i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and v[o[j + 1]] == v[o[i]]:
            j += 1
        for k in range(i, j + 1):
            r[o[k]] = (i + j) / 2
        i = j + 1
    return r


def ic(a, b):
    a, b = ranks(a), ranks(b)
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    x = sum((p - ma) * (q - mb) for p, q in zip(a, b))
    d = (sum((p - ma) ** 2 for p in a) * sum((q - mb) ** 2 for q in b)) ** .5
    return x / d if d else 0.0


def prices(m):
    """{代號: [[日期 YYYY-MM-DD, 開, 高, 低, 收, 成交值]]}"""
    P = {}
    if m == "tw":
        for f in sorted(glob.glob(os.path.join(ROOT, "data", "kcache", "*.json")))[-95:]:
            d = os.path.basename(f)[:8]
            d = f"{d[:4]}-{d[4:6]}-{d[6:]}"
            for c, r in N.jload(f, {}).items():
                if len(c) == 4 and c.isdigit() and not c.startswith("00") and r[3]:
                    P.setdefault(c, []).append([d, r[0] or r[3], r[1] or r[3], r[2] or r[3], r[3], (r[6] if len(r) > 6 else 0) or 0])
    else:
        for c, v in N.jload(os.path.join(ROOT, "data", "us_k.json"), {}).items():
            if not c.startswith("^") and "倍" not in (v[0] or ""):
                P[c] = [[r[0], r[1], r[2], r[3], r[4], r[4] * r[5] / 1e8] for r in v[1][-95:]]
    return P


def lerp(G, a, g):
    g = max(G[0], min(G[-1], g))
    for i in range(len(G) - 1):
        if g <= G[i + 1]:
            return a[i] + (a[i + 1] - a[i]) * (g - G[i]) / (G[i + 1] - G[i])
    return a[-1]


def snapshot(m, src):
    """src(name) → dict；回傳 (資料日, {模型:{代號:分數}})。每個模型都要是同一個資料日才收。"""
    ind, dt = src("indie") or {}, src("daytrade") or {}
    D = (dt.get(m) or {}).get("asof") or ""
    day = D if "-" in D else f"{D[:4]}-{D[4:6]}-{D[6:]}"
    if len(day) != 10:
        return None, {}
    O = {}
    S = ind.get("stocks" if m == "tw" else "us") or {}
    okind = (ind.get("asof") == day) if m == "tw" else True
    if okind:
        O["ind5"] = {c: x["score"] for c, x in S.items() if x.get("score") is not None}
    al = (src("alpha") or {}).get(m) or {}
    if al.get("asof") == day:
        O["alp5"] = {c: v["5"][0] for c, v in al["s"].items() if v.get("5")}
        O["alp10"] = {c: v["10"][0] for c, v in al["s"].items() if v.get("10")}
    jp = (src("jump") or {}).get(m) or {}
    if jp.get("asof") == day:
        O["jmp5"] = {c: v[5] for c, v in jp["s"].items()}
    th = (src("theory") or {}).get(m) or {}
    if th.get("asof") == day:
        for i, k in enumerate(("th20", "th60")):
            O[k] = {c: v["l"][i] for c, v in th["s"].items() if v["l"][i] is not None}
    if m == "tw":
        rk = src("rank") or {}
        if str(rk.get("to")) == day.replace("-", ""):
            O["gap1"] = {c: v[0] for c, v in rk["s"].items()}
            O["rnk5"] = {c: v[4] for c, v in rk["s"].items()}
        ka = src("kall") or {}
        md = day[5:].replace("-", "/")
        O["kpt5"] = {c: e[2]["x"]["pUp"][4] for c, e in ka.items() if e and len(e) > 2 and e[2] and e[2].get("x") and e[1] and e[1][-1][0] == md}
    else:
        ov = (src("overnight") or {}).get("us") or {}
        if ov.get("asof") == day:
            O["gap1"] = {x["c"]: x["po"] for x in ov.get("s") or []}
    G = dt.get("grid")
    if G:
        O["rng1"] = {c: [round(z, 2) for g in (-2, 0, 2) for z in (lerp(G, v[4], g), lerp(G, v[5], g))] for c, v in dt[m]["s"].items()}
    return day, {k: {c: (round(x, 4) if not isinstance(x, list) else x) for c, x in v.items() if len(c) != 6 and not c.startswith("00")} for k, v in O.items() if len(v) >= 40}


def score(m, day, mod, pred, P):
    h = MODELS[mod][0]
    a, b, ev = [], [], []
    rows = []
    for c, s in pred.items():
        R = P.get(c)
        if not R:
            continue
        ix = next((i for i in range(len(R) - 1, -1, -1) if R[i][0] == day), None)
        if ix is None or ix + h >= len(R):
            continue
        avg = sum(r[5] for r in R[max(0, ix - 4):ix + 1]) / min(5, ix + 1)
        if avg < (0.5 if m == "tw" else 0.5):
            continue
        rows.append((c, s, R, ix))
    if len(rows) < 40:
        return None
    if mod == "rng1":      # 高低點：實際最高（最低）超過預估中間值的比例，理想是 50%
        u = d = 0
        for c, s, R, i in rows:
            o, g = R[i + 1][1], (R[i + 1][1] / R[i][4] - 1) * 100
            G = [-2, 0, 2]
            u += (R[i + 1][2] / o - 1) * 100 > lerp(G, s[0::2], g)
            d += (R[i + 1][3] / o - 1) * 100 < lerp(G, s[1::2], g)
        n = len(rows)
        return [None, round(1 - abs(u / n - .5) - abs(d / n - .5), 4), round(u / n * 100, 1), n, round(d / n * 100, 1)]
    if mod == "jmp5":      # 排前 20 的，5 天內真的出現單日大漲的比例，對照全部
        lim = .07 if m == "tw" else .08
        y = [max(R[k][4] / R[k - 1][4] - 1 for k in range(i + 1, i + 6)) >= lim for c, s, R, i in rows]
        o = sorted(range(len(rows)), key=lambda i: -rows[i][1])[:20]
        return [None, round(sum(y[i] for i in o) / 20, 4), round(sum(y) / len(y) * 100, 1), len(rows), None]
    s = [r[1] for r in rows]
    y = [(R[i + 1][1] if mod == "gap1" else R[i + h][4]) / R[i][4] - 1 for _, _, R, i in rows]
    ms, my = st.median(s), st.median(y)
    mean = sum(max(-.3, min(.3, z)) for z in y) / len(y)
    o = sorted(range(len(s)), key=lambda i: s[i])
    k = max(5, len(o) // 10)
    top, bot = o[-k:], o[:k]
    return [round(ic(s, y), 4), round(sum((a_ > ms) == (b_ > my) for a_, b_ in zip(s, y)) / len(s), 4),
            round((sum(y[i] for i in top) - sum(y[i] for i in bot)) / k * 100, 2), len(s), round((sum(y[i] for i in o[-20:]) / 20 - mean) * 100, 2)]


def weights(m, days, prior):
    """每個模型的「信心 IC」＝（回測 IC × 40 天 ＋ 上線後實際 IC 的總和）÷（40 ＋ 有效天數）；每檔預測抱 5 天會重疊，所以有效天數打 4 折。
    信心愈高權重愈大；負的歸零。單一模型最多 65%，避免全部押在一個模型上。"""
    post = {}
    for k in VOTE:
        v = [x[0] for x in (days.get(k) or {}).values() if x and x[0] is not None][-250:]
        ne = len(v) * .4
        post[k] = (prior[k] * PRIOR_DAYS + (sum(v) / len(v) * ne if v else 0)) / (PRIOR_DAYS + ne)
    pos = {k: max(0.0, x) for k, x in post.items()}
    t = sum(pos.values())
    if t < 1e-6:
        return dict(DEFAULT[m]), post
    w = {k: x / t for k, x in pos.items()}
    w = {k: .7 * w[k] + .3 * DEFAULT[m][k] for k in w}     # 保留 30% 原本的設定，變動不會太突然
    for _ in range(3):
        over = {k: x for k, x in w.items() if x > .65}
        if not over:
            break
        for k in over:
            ex = w[k] - .65
            w[k] = .65
            rest = sum(x for j, x in w.items() if j != k) or 1
            for j in w:
                if j != k:
                    w[j] += ex * w[j] / rest
    return {k: round(x, 3) for k, x in w.items()}, {k: round(x, 4) for k, x in post.items()}


def update(m, L, src, alpha=None):
    P = prices(m)
    day, O = snapshot(m, src)
    pr = L["pred"].setdefault(m, {})
    if day and O:
        cur = pr.setdefault(day, {})
        new = {k: v for k, v in O.items() if k not in cur}
        cur.update(new)
        if new:
            L.setdefault("arch", {}).setdefault(day[:7], {}).setdefault(m, {}).setdefault(day, {}).update(new)
        N.log("ledger", m, day, "新存", {k: len(v) for k, v in new.items()})
    dd = L["days"].setdefault(m, {})
    n = 0
    for d in sorted(pr):
        for mod, v in list(pr[d].items()):
            r = score(m, d, mod, v, P)
            if r:
                dd.setdefault(mod, {})[d] = r
                del pr[d][mod]
                n += 1
        if not pr[d]:
            del pr[d]
    for d in sorted(pr)[:-90]:      # 太久都對不到答案的（下市、資料缺）丟掉
        del pr[d]
    N.log("ledger", m, "對答案", n)


def summary(L, alpha):
    out = {"t": datetime.now(N.TW).strftime("%Y-%m-%d %H:%M"), "m": {}}
    for m in ("tw", "us"):
        days = L["days"].get(m) or {}
        b = (((alpha or {}).get(m) or {}).get("bt") or {})
        ai = (b.get("5") or {})
        prior = {k: MODELS[k][2] or 0 for k in VOTE}
        prior["alp5"] = max(0.0, ai.get("ic") or 0) if (ai.get("ic_t") or 0) >= 2 else 0.0
        if m == "us":
            prior["kpt5"] = .008
        w, post = weights(m, days, prior)
        T = {}
        for k, (h, nm, _) in MODELS.items():
            v = sorted((days.get(k) or {}).items())
            if not v:
                pend = sum(k in x for x in (L["pred"].get(m) or {}).values())
                if pend:
                    T[k] = {"n": nm, "h": h, "days": 0, "pend": pend}
                continue
            x = [z[1] for z in v]
            av = lambda i, y=x: round(sum(z[i] for z in y if z[i] is not None) / max(1, sum(z[i] is not None for z in y)), 4) if any(z[i] is not None for z in y) else None
            T[k] = {"n": nm, "h": h, "days": len(v), "from": v[0][0], "to": v[-1][0], "ic": av(0), "hit": av(1), "sp": av(2), "top": av(4), "ic20": av(0, x[-20:]), "hit20": av(1, x[-20:]),
                    "pos": round(sum((z[0] or 0) > 0 for z in x) / len(x), 2) if x[0][0] is not None else None, "pend": sum(k in y for y in (L["pred"].get(m) or {}).values()),
                    "cur": [[d, z[0] if z[0] is not None else z[1]] for d, z in v[-40:]]}
        out["m"][m] = {"w": w, "post": post, "prior": {k: round(x, 4) for k, x in prior.items()}, "T": T}
    return out


def load(d):
    return {"pred": N.jload(os.path.join(d, "pred.json"), {}), "days": N.jload(os.path.join(d, "days.json"), {})}


def save(d, L, S):
    os.makedirs(os.path.join(d, "arch"), exist_ok=True)
    w = lambda p, o: json.dump(o, open(os.path.join(d, p), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    w("pred.json", L["pred"]); w("days.json", L["days"]); w("sum.json", S)
    for mo, v in (L.get("arch") or {}).items():
        p = f"arch/{mo}.json"
        o = N.jload(os.path.join(d, p), {})
        for m, x in v.items():
            for dy, y in x.items():
                o.setdefault(m, {}).setdefault(dy, {}).update(y)
        w(p, o)


def push(d):
    if not N.TOKEN:
        return
    subprocess.run(["rm", "-rf", os.path.join(d, ".git")])
    g = lambda *a: subprocess.run(["git", "-C", d, *a], capture_output=True, text=True)
    g("init", "-q", "-b", "ledger"); g("add", ".")
    g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "預測帳本")
    r = g("push", "-q", "-f", f"https://x-access-token:{N.TOKEN}@github.com/{N.REPO}.git", "ledger:ledger")
    N.log("push ledger", "ok" if r.returncode == 0 else r.stderr.replace(N.TOKEN, "***")[-200:])


if __name__ == "__main__":
    ms, d = sys.argv[1].split(","), sys.argv[2]
    C = {}

    def src(n):
        if n not in C:
            C[n] = N.jget(N.RAW + f"alpha/{n}.json?t=%d" % time.time(), {}) if n in ("alpha", "jump", "theory") else N.jget(N.RAW + "ai/kall.json?t=%d" % time.time(), {}) if n == "kall" else N.jload(os.path.join(ROOT, "data", n + ".json"), {})
        return C[n]
    L = load(d)
    if not L["days"] and os.path.exists(os.path.join(d, "days.json")):
        sys.exit("帳本讀不到，先停，不要蓋掉")
    for m in ms:
        update(m, L, src)
    save(d, L, summary(L, src("alpha")))
    if len(sys.argv) > 3 and sys.argv[3] == "push":
        push(d)
