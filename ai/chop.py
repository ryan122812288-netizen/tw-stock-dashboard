"""熱門震盪股：成交量大、盤中「一下上去一下下來」來回很多次的股票（適合來回當沖的候選）。

用 ipath 的 5 分 K 資料庫（最近約 50 個交易日、每檔每天一條 5 分 K 路徑）算每檔股票：
  - 每天的振幅（最高到最低）
  - 每天的「來回段數」：漲或跌超過門檻（至少要大於來回成本）才算一段，數一天有幾段
  - 收盤離開盤多遠 ÷ 振幅（越小代表越是在區間裡來回，不是單邊）
再加上成交金額（熱門程度），挑出「又熱門、又會來回」的股票。
誠實回測：過去 20 天的來回段數，對「隔天」的來回段數有多少預測力（逐日的等級相關）。
用法：python ai/chop.py <lib_dir> <repo_root> <out.json>
"""
import json, os, sys
from datetime import datetime, timezone, timedelta
import numpy as np

TW = timezone(timedelta(hours=8))
COST = {"us": 0.15, "tw": 0.35}       # 一買一賣的大約成本（%）：美股手續費；台股當沖手續費＋減半證交稅
MIN_LEG = {"us": 0.5, "tw": 0.8}      # 一段至少要這麼大（%），扣掉成本還有得賺
LEV = {"SQQQ", "TQQQ", "SOXL", "SOXS", "UVXY", "SPXU", "SPXL", "UPRO", "SDS", "SSO", "QLD", "QID", "TNA", "TZA", "LABU", "LABD",
       "FAS", "FAZ", "NVDL", "NVDD", "TSLL", "TSLQ", "TSLZ", "MSTU", "MSTX", "CONL", "BITX", "UDOW", "SDOW", "YINN", "YANG", "TECL", "TECS"}


def legs(path, hi, lo, thr):
    """之字形：從開盤開始，價格反向走超過 thr% 才算換一段。回傳段數和每段大小。"""
    pts = [0.0] + [float(x) for x in path]   # 只用 5 分 K 收盤價（同一根裡高低誰先誰後不知道，用了會多算）
    ext, d, out, start = 0.0, 0, [], 0.0
    for v in pts:
        if d == 0:
            if v >= thr:
                d, ext, start = 1, v, 0.0
            elif v <= -thr:
                d, ext, start = -1, v, 0.0
            continue
        if d == 1:
            if v > ext:
                ext = v
            elif ext - v >= thr:
                out.append(ext - start)
                start, ext, d = ext, v, -1
        else:
            if v < ext:
                ext = v
            elif v - ext >= thr:
                out.append(start - ext)
                start, ext, d = ext, v, 1
    if d != 0:
        out.append(abs(ext - start))
    return out


def legs2(path, thr):
    """之字形（含每段花了幾根 5 分 K、方向）。回傳 [(幅度%, 根數, 方向)]，最後一段收盤時還沒走完也算。"""
    pts = [0.0] + [float(x) for x in path]
    ext, d, out, start, i0, ie = 0.0, 0, [], 0.0, 0, 0
    for i, v in enumerate(pts):
        if d == 0:
            if v >= thr or v <= -thr:
                d, ext, start, i0, ie = (1 if v > 0 else -1), v, 0.0, 0, i
            continue
        if (d == 1 and v > ext) or (d == -1 and v < ext):
            ext, ie = v, i
        elif abs(ext - v) >= thr:
            out.append((abs(ext - start), ie - i0, d))
            start, i0, ext, ie, d = ext, ie, v, i, -d
    if d != 0:
        out.append((abs(ext - start), ie - i0, d))
    return out


QS = [10, 20, 30, 40, 50, 60, 70, 80, 90]


def swing_stats(days, market):
    """days: [(path%, rng%)]（舊→新）。用固定門檻（平常振幅的 22%）切段，回傳段幅分位數、每段多久。"""
    rng = float(np.median([r for _, r in days]))
    thr = max(MIN_LEG[market], 0.22 * rng)
    L = [x for p, _ in days for x in legs2(p, thr)]
    sz = [x[0] for x in L if x[0] >= thr]
    if len(sz) < 8:
        return None
    return {"q": [round(float(np.percentile(sz, k)), 2) for k in QS], "dur": float(np.median([x[1] for x in L if x[0] >= thr])),
            "thr": round(thr, 2), "rng": round(rng, 2), "n": round(len(sz) / len(days), 1)}, thr


def surv(q, x):
    """段幅超過 x% 的機率（用分位數線性內插）"""
    if x <= q[0]:
        return 1 - 0.1 * x / max(q[0], 1e-9)
    for k in range(1, 9):
        if x <= q[k]:
            return 1 - (k + (x - q[k - 1]) / max(q[k] - q[k - 1], 1e-9)) / 10
    return max(0.0, 0.1 * (1 - (x - q[8]) / max(q[8], 1e-9)))


def day_stats(Z, HI, LO, atr, market):
    p, h, l = Z * atr * 100, HI * atr * 100, LO * atr * 100
    rng = float(np.nanmax(h) - np.nanmin(l))
    thr = max(MIN_LEG[market], 0.22 * rng)
    L = legs(p, h, l, thr)
    big = [x for x in L if x >= MIN_LEG[market]]
    return {"rng": rng, "n": len(big), "leg": float(np.median(big)) if big else 0.0, "eff": abs(float(p[-1])) / rng if rng > 0 else 1.0,
            "sum": float(sum(big))}


def turnover(market, root):
    """近 20 天平均成交金額（美股：美元；台股：台幣）、名稱、最新價、20 日高低"""
    out = {}
    if market == "us":
        K = json.load(open(os.path.join(root, "data", "us_k.json")))
        for c, (n, rows) in K.items():
            r = rows[-20:]
            if len(r) < 5:
                continue
            out[c] = {"n": n, "tv": float(np.mean([x[4] * x[5] for x in r])), "p": r[-1][4], "hi": max(x[2] for x in r), "lo": min(x[3] for x in r)}
    else:
        K = None
        for f in (os.path.join(root, "data", "ai", "kall.json"), "/tmp/kall.json"):
            if os.path.exists(f):
                K = json.load(open(f))
                break
        if K is None:  # 全部台股的日 K（ai 分支）
            import urllib.request
            K = json.loads(urllib.request.urlopen("https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ai/kall.json", timeout=60).read())
        for c, v_ in K.items():
            n, rr = v_[0], v_[1]
            r = (rr or [])[-20:]
            if len(r) < 5:
                continue
            out[c] = {"n": n or c, "tv": float(np.mean([x[4] * x[5] * 1000 for x in r])), "p": r[-1][4], "hi": max(x[2] for x in r), "lo": min(x[3] for x in r)}
    return out


def run(market, lib_dir, root):
    z = np.load(os.path.join(lib_dir, f"lib_{market}.npz"))
    Z, HI, LO, sym, date, atr = z["Z"], z["HI"], z["LO"], z["sym"], z["date"], z["atr"]
    TV = turnover(market, root)
    per, PATH = {}, {}
    for i in range(len(sym)):
        s = str(sym[i])
        per.setdefault(s, []).append((str(date[i]), day_stats(Z[i], HI[i], LO[i], float(atr[i]), market)))
        PATH.setdefault(s, []).append((str(date[i]), Z[i] * float(atr[i]) * 100, float((np.nanmax(HI[i]) - np.nanmin(LO[i])) * float(atr[i]) * 100)))
    # 回測：過去 20 天平均段數 → 隔天段數（每天跨股票的等級相關，取平均）
    days = sorted({str(d) for d in date})
    ics, ics_rng = [], []
    for k, d in enumerate(days[25:], 25):
        a, b, c_, e = [], [], [], []
        for s, L in per.items():
            hist = [x for dd, x in L if dd < d][-20:]
            nxt = [x for dd, x in L if dd == d]
            if len(hist) >= 10 and nxt:
                a.append(np.mean([x["n"] * x["leg"] for x in hist]))
                b.append(nxt[0]["n"] * nxt[0]["leg"])
                c_.append(np.mean([x["n"] for x in hist]))
                e.append(nxt[0]["n"])
        if len(a) >= 30:
            rk = lambda v: np.argsort(np.argsort(v))
            ics.append(np.corrcoef(rk(a), rk(b))[0, 1])
            ics_rng.append(np.corrcoef(rk(c_), rk(e))[0, 1])
    # 每檔股票的「來回節奏」：段幅分位數、每段多久（給網頁盤中即時判斷「這段大概走到哪、什麼時候轉」）
    ST = {}
    for s, P in PATH.items():
        r = swing_stats([(p, g) for _, p, g in P[-20:]], market) if len(P) >= 8 else None
        if r:
            ST[s] = r[0]
    # 誠實回測（樣本外）：用前 20 天的分位數，看隔天的段
    c50, cov, ext_hit, ext_pred, nleg = 0, 0, 0, 0.0, 0
    for s, P in PATH.items():
        for k in range(max(20, len(P) - 25), len(P)):
            r = swing_stats([(p, g) for _, p, g in P[k - 20:k]], market)
            if not r:
                continue
            st, thr = r
            q = st["q"]
            for sz, _, _ in legs2(P[k][1], thr):
                if sz < thr:
                    continue
                nleg += 1
                c50 += sz > q[4]
                cov += q[2] <= sz <= q[6]
                if sz >= q[4]:   # 已經走到平常的一半段幅 → 還會再多走半段的機率
                    ext_pred += surv(q, q[4] + 0.5 * q[4]) / max(surv(q, q[4]), 1e-9)
                    ext_hit += sz >= 1.5 * q[4]
    rows = []
    for s, LL in per.items():
        L = [x for _, x in LL][-20:]
        if len(L) < 8 or s not in TV:
            continue
        if market == "us" and (s in LEV or s.startswith("^")):
            continue
        if market == "tw" and s.startswith("00"):
            continue
        n = float(np.median([x["n"] for x in L]))
        leg = float(np.median([x["leg"] for x in L if x["leg"] > 0] or [0]))
        rng = float(np.median([x["rng"] for x in L]))
        eff = float(np.median([x["eff"] for x in L]))
        cap = float(np.mean([x["sum"] for x in L]))           # 一天「來回加起來」平均有幾 %
        good = float(np.mean([x["n"] >= 3 for x in L]))        # 有 3 段以上來回的日子比例
        T = TV[s]
        rows.append({"c": s, "n": T["n"], "tv": T["tv"], "p": T["p"], "hi": T["hi"], "lo": T["lo"], "legs": round(n, 1), "leg": round(leg, 2),
                     "rng": round(rng, 2), "eff": round(eff, 2), "cap": round(cap - n * COST[market], 2), "good": round(good, 2), "days": len(L),
                     "last": LL[-1][0]})
    if not rows:
        return {"s": [], "bt": {}}
    tvs = sorted((r["tv"] for r in rows), reverse=True)
    hot_cut = tvs[min(len(tvs) - 1, 250 if market == "us" else 200)]   # 成交金額前 250（美）／前 200（台）都算熱門
    hot = [r for r in rows if r["tv"] >= hot_cut]
    for r in hot:
        r["score"] = round(r["cap"] * (1 - 0.5 * r["eff"]) * (0.5 + r["good"]), 3)
        r["hot"] = tvs.index(r["tv"]) + 1
    hot.sort(key=lambda r: -r["score"])
    reach = c50 if c50 else 0
    BTS = {"legs": nleg, "over_med": round(c50 / nleg, 3) if nleg else None, "in_mid": round(cov / nleg, 3) if nleg else None,
           "ext_real": round(ext_hit / reach, 3) if reach else None, "ext_pred": round(ext_pred / reach, 3) if reach else None}
    return {"s": hot[:80], "nhot": len(hot), "hot_cut": hot_cut, "st": ST, "swbt": BTS,
            "bt": {"ic_cap": round(float(np.mean(ics)), 3) if ics else None, "ic_legs": round(float(np.mean(ics_rng)), 3) if ics_rng else None,
                   "days": len(ics), "min_leg": MIN_LEG[market], "cost": COST[market]}}


def main():
    lib_dir, root, out = sys.argv[1], sys.argv[2], sys.argv[3]
    R = {"t": datetime.now(TW).strftime("%Y-%m-%d %H:%M")}
    for m in ("tw", "us"):
        try:
            R[m] = run(m, lib_dir, root)
            print(m, len(R[m]["s"]), R[m]["bt"])
        except Exception as e:  # noqa: BLE001
            print(m, "fail", e)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(R, fh, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
