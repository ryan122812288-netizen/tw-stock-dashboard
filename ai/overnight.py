"""🌙 隔日沖模型：今天收盤前買、明天賣，挑「明天比較可能漲」的股票（台股、美股）。

每檔每天用收盤時就知道的資料算特徵（近 1/3/5/10/20 天漲跌、收在當天高低的哪裡、上下影線、量比、離 20 日高點、
均線乖離、RSI、今天跳空、大盤、相對大盤強弱），學三件事：
  open：明天開盤比今天收盤漲多少（開盤就賣）
  touch：明天盤中最高會不會碰到 +目標%（美股 +1.5%、台股 +2%）
  close：明天收盤比今天收盤漲多少
誠實回測：滾動訓練（只用過去資料）、測最近 60 個交易日，每天挑前 10 名，扣掉成本，算平均報酬、勝率，跟「全部股票平均」比。
用法：python ai/overnight.py <repo> <out.json>
"""
import glob, json, os, sys, time
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor

repo, dst = sys.argv[1], sys.argv[2]
t0 = time.time()
COST = {"us": 0.20, "tw": 0.45}      # 一買一賣大約成本（%）：美股複委託手續費；台股手續費＋證交稅 0.3%
TGT = {"us": 1.5, "tw": 2.0}


def panel(series, min_len=40):
    days = sorted({r[0] for _, rows in series.values() for r in rows})
    di = {d: i for i, d in enumerate(days)}
    codes = [c for c, (_, rows) in series.items() if len(rows) >= min_len]
    T, N = len(days), len(codes)
    A = {k: np.full((T, N), np.nan) for k in "OHLCV"}
    for j, c in enumerate(codes):
        for r in series[c][1]:
            i = di[r[0]]
            for k, v in zip("OHLCV", r[1:6]):
                A[k][i, j] = v
    return days, codes, {c: series[c][0] for c in codes}, A


def sh(a, k):
    o = np.full_like(a, np.nan)
    if k > 0:
        o[k:] = a[:-k]
    else:
        o[:k] = a[-k:]
    return o


def roll(a, w, f):
    o = np.full_like(a, np.nan)
    for i in range(w - 1, len(a)):
        o[i] = f(a[i - w + 1:i + 1], axis=0)
    return o


def feats(A, bench):
    O, H, L, C, V = (A[k] for k in "OHLCV")
    pc = sh(C, 1)
    F = {}
    for k in (1, 3, 5, 10, 20):
        F[f"r{k}"] = C / sh(C, k) - 1
    rng = np.maximum(H - L, 1e-9)
    F["pos"] = (C - L) / rng
    F["body"] = (C - O) / O
    F["uw"] = (H - np.maximum(O, C)) / C
    F["lw"] = (np.minimum(O, C) - L) / C
    tr = np.maximum(H - L, np.maximum(np.abs(H - pc), np.abs(L - pc)))
    F["atr"] = roll(tr / C, 14, np.nanmean)
    F["vr"] = V / roll(V, 20, np.nanmean)
    F["d20h"] = C / roll(H, 20, np.nanmax) - 1
    F["m5"] = C / roll(C, 5, np.nanmean) - 1
    F["m20"] = C / roll(C, 20, np.nanmean) - 1
    d = C - pc
    up = roll(np.where(d > 0, d, 0), 14, np.nanmean)
    dn = roll(np.where(d < 0, -d, 0), 14, np.nanmean)
    F["rsi"] = up / np.maximum(up + dn, 1e-9)
    F["gap"] = O / pc - 1
    F["rng1"] = rng / C
    if bench is not None:
        b = bench[:, None]
        F["mkt"] = np.repeat(b, C.shape[1], 1)
        F["rs5"] = F["r5"] - np.repeat(np.array([np.nanprod(1 + bench[max(0, i - 4):i + 1]) - 1 for i in range(len(bench))])[:, None], C.shape[1], 1)
    X = np.stack([F[k] for k in F], -1)
    y_open = sh(O, -1) / C - 1
    y_hi = sh(H, -1) / C - 1
    y_close = sh(C, -1) / C - 1
    return list(F), X, y_open, y_hi, y_close


def run(series, market, bench=None, liq=None):
    days, codes, names, A = panel(series)
    FN, X, yo, yh, yc = feats(A, bench)
    T, N = yo.shape
    tg = TGT[market] / 100
    ok = np.isfinite(X).all(-1) & np.isfinite(yo) & np.isfinite(yh) & np.isfinite(yc) & (np.abs(yo) < 0.15)
    r1 = X[..., FN.index("r1")]
    if market == "tw":  # 漲停、跌停鎖住的買不到／賣不掉，回測和推薦都排除（不然會高估）
        lim = (np.abs(r1) >= 0.095)
        ok &= ~lim
    if liq is not None:
        ok &= liq
    kw = dict(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=150)
    cost = COST[market] / 100
    test = [t for t in range(T - 2, 40, -1) if ok[t].sum() > 30][:60][::-1]
    R = []
    for k in range(0, len(test), 10):
        blk = test[k:k + 10]
        tr = [s for s in range(25, blk[0]) if ok[s].sum() > 30]
        if len(tr) < 30:
            continue
        Xs = np.concatenate([X[s][ok[s]] for s in tr])
        Yo = np.concatenate([yo[s][ok[s]] for s in tr])
        Yh = np.concatenate([yh[s][ok[s]] for s in tr])
        mo = HistGradientBoostingRegressor(loss="absolute_error", **kw).fit(Xs, Yo)
        mt = HistGradientBoostingClassifier(**kw).fit(Xs, (Yh >= tg).astype(int))
        for t in blk:
            m = ok[t]
            if m.sum() < 20:
                continue
            po = mo.predict(X[t][m]); pt = mt.predict_proba(X[t][m])[:, 1]
            a_o, a_h, a_c = yo[t][m], yh[t][m], yc[t][m]
            sc = po + 0.01 * pt
            top = np.argsort(-sc)[:10]
            plan = np.where(a_h >= tg, tg, a_c)  # 明天碰到目標就賣在目標，沒碰到就收盤賣
            R.append(dict(top_open=float(a_o[top].mean() - cost), all_open=float(a_o.mean() - cost),
                          top_open_win=float((a_o[top] - cost > 0).mean()), all_open_win=float((a_o - cost > 0).mean()),
                          top_plan=float(plan[top].mean() - cost), all_plan=float(plan.mean() - cost),
                          top_plan_win=float((plan[top] - cost > 0).mean()),
                          top_touch=float((a_h[top] >= tg).mean()), all_touch=float((a_h >= tg).mean()),
                          pred_touch=float(pt[top].mean()),
                          ic=float(np.corrcoef(np.argsort(np.argsort(po)), np.argsort(np.argsort(a_o)))[0, 1])))
    BT = {k: round(float(np.mean([r[k] for r in R])), 4) for k in R[0]} if R else {}
    for k in ("top_open", "all_open", "top_plan", "all_plan"):
        if k in BT:
            BT[k] = round(BT[k] * 100, 2)
    BT["days"] = len(R)
    if R:
        icv = np.array([r["ic"] for r in R])
        BT["ic_t"] = round(float(icv.mean() / (icv.std(ddof=1) / np.sqrt(len(icv)) + 1e-9)), 2)
        dv = np.array([r["top_open"] - r["all_open"] for r in R])
        BT["edge_t"] = round(float(dv.mean() / (dv.std(ddof=1) / np.sqrt(len(dv)) + 1e-9)), 2)
    # 用全部資料訓練，對最新一天出答案
    tr = [s for s in range(25, T - 1) if ok[s].sum() > 30]
    Xs = np.concatenate([X[s][ok[s]] for s in tr])
    mo = HistGradientBoostingRegressor(loss="absolute_error", **kw).fit(Xs, np.concatenate([yo[s][ok[s]] for s in tr]))
    mc = HistGradientBoostingRegressor(loss="absolute_error", **kw).fit(Xs, np.concatenate([yc[s][ok[s]] for s in tr]))
    mt = HistGradientBoostingClassifier(**kw).fit(Xs, (np.concatenate([yh[s][ok[s]] for s in tr]) >= tg).astype(int))
    last = T - 1
    good = np.isfinite(X[last]).all(-1) & np.isfinite(A["C"][last])
    if market == "tw":
        good &= np.abs(X[last][:, FN.index("r1")]) < 0.095
    if liq is not None:
        good &= liq[last]
    jj = np.where(good)[0]
    po, pc_, pt = mo.predict(X[last][jj]), mc.predict(X[last][jj]), mt.predict_proba(X[last][jj])[:, 1]
    sc = po + 0.01 * pt
    o = np.argsort(-sc)
    fi = {k: i for i, k in enumerate(FN)}
    out = []
    for n in o[:40]:
        j = jj[n]
        x = X[last][j]
        why = []
        if x[fi["pos"]] >= 0.8: why.append("收在當天高點附近")
        if x[fi["vr"]] >= 1.5: why.append(f"量是平常的 {x[fi['vr']]:.1f} 倍")
        if x[fi["r1"]] >= 0.03: why.append(f"今天 +{x[fi['r1']]*100:.1f}%")
        if x[fi["r1"]] <= -0.03: why.append(f"今天 {x[fi['r1']]*100:.1f}%（跌深）")
        if x[fi["d20h"]] >= -0.02: why.append("接近 20 日新高")
        if x[fi["rsi"]] >= 0.75: why.append("RSI 偏熱")
        if x[fi["lw"]] >= 0.02: why.append("長下影線")
        out.append({"c": codes[j], "n": names[codes[j]], "p": round(float(A["C"][last, j]), 4), "po": round(float(po[n]) * 100, 2),
                    "pc": round(float(pc_[n]) * 100, 2), "pt": round(float(pt[n]), 3), "r1": round(float(x[fi["r1"]]) * 100, 2),
                    "atr": round(float(x[fi["atr"]]) * 100, 2), "why": why})
    return {"asof": days[last], "bt": BT, "cost": COST[market], "tgt": TGT[market], "s": out, "n": int(len(jj))}


result = {"built": time.strftime("%Y-%m-%d %H:%M")}
try:
    K = json.load(open(os.path.join(repo, "data", "us_k.json")))
    lev = set()
    try:
        F = json.load(open(os.path.join(repo, "data", "us_fund.json"))).get("s", {})
        lev = {c for c, v in F.items() if v.get("g") == "lev"}
    except Exception:  # noqa: BLE001
        pass
    K = {c: v for c, v in K.items() if not c.startswith("^") and c not in lev and "倍" not in (v[0] or "")}
    spy = K.get("SPY")
    days = sorted({r[0] for v in K.values() for r in v[1]})
    dd = {r[0]: r[4] for r in spy[1]} if spy else {}
    cl = np.array([dd.get(d, np.nan) for d in days])
    bench = np.concatenate([[np.nan], cl[1:] / cl[:-1] - 1]) if spy else None
    result["us"] = run(K, "us", bench)
    print("us", result["us"]["asof"], result["us"]["bt"], f"{time.time() - t0:.0f}s")
except Exception as e:  # noqa: BLE001
    import traceback; traceback.print_exc()
try:
    fs = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-250:]
    S, amt = {}, {}
    for f in fs:
        d = os.path.basename(f)[:8]
        for c, r in json.load(open(f)).items():
            if c.startswith("00") or len(c) != 4:
                continue
            s = S.setdefault(c, [r[5], []])
            s[0] = r[5]
            s[1].append([d, r[0], r[1], r[2], r[3], r[4]])
            if len(r) > 6 and r[6]:
                amt.setdefault(c, {})[d] = r[6]
    days, codes, _, _ = panel(S)
    # 流動性：近 20 天平均成交值 2 億以上才算（隔日沖要好買好賣）
    AM = np.full((len(days), len(codes)), np.nan)
    di = {d: i for i, d in enumerate(days)}
    for j, c in enumerate(codes):
        for d, v in amt.get(c, {}).items():
            if d in di:
                AM[di[d], j] = v
    liq = roll(AM, 20, np.nanmean) >= 2.0
    TH = json.load(open(os.path.join(repo, "data", "taiex_hist.json")))
    clb = np.array([float(TH[d][0]) if isinstance(TH.get(d), list) else float(TH.get(d) or np.nan) for d in days])
    bench = np.concatenate([[np.nan], clb[1:] / clb[:-1] - 1])
    result["tw"] = run(S, "tw", bench, liq=liq)
    print("tw", result["tw"]["asof"], result["tw"]["bt"], f"{time.time() - t0:.0f}s")
except Exception as e:  # noqa: BLE001
    import traceback; traceback.print_exc()
with open(dst, "w", encoding="utf-8") as fh:
    json.dump(result, fh, ensure_ascii=False, separators=(",", ":"))
print("overnight ok", f"{time.time() - t0:.0f}s")
