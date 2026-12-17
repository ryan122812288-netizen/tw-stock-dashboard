"""當天走勢模型（當沖用）：從「開盤那一刻」看今天會怎麼走。

用每檔股票的日 K 學：知道昨天以前的 K 線、量能，加上今天開盤跳空多少，
  - 收盤比開盤高的機率（pUp）
  - 開盤到收盤的平均漲跌（oc）
  - 開盤後最高大概再漲多少（up，中位數）、最低大概再跌多少（dn，中位數）
逐段往前滾動訓練、只用當時看得到的資料回測，結果照實寫進輸出。
開盤前不知道跳空多少，所以每檔都先算好「跳空 -5%～+5%」各種情況的答案，網頁拿實際開盤（或美股盤前價）去對照。

用法：python3 daytrade.py <repo> <輸出 daytrade.json>
"""
import glob, json, os, sys, time
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor

repo, dst = sys.argv[1], sys.argv[2]
t0 = time.time()
GRID = [-5, -4, -3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3, 4, 5]
COST = {"tw": 0.35, "us": 0.2}  # 來回成本 %（台股：手續費打折＋當沖證交稅 0.15%；美股複委託約 0.1%×2）


def panel(series, min_len=10):  # 新上市股（10 天以上）也算
    days = sorted({r[0] for v in series.values() for r in v[1]})
    di = {d: i for i, d in enumerate(days)}
    codes = [c for c, v in series.items() if len(v[1]) >= min_len]
    T, N = len(days), len(codes)
    P = {k: np.full((T, N), np.nan) for k in "OHLCV"}
    for j, c in enumerate(codes):
        for d, o, h, l, cl, vo in series[c][1]:
            i = di[d]
            P["O"][i, j], P["H"][i, j], P["L"][i, j], P["C"][i, j], P["V"][i, j] = o, h, l, cl, vo
    names = {c: series[c][0] for c in codes}
    return days, codes, names, P


def sh(a, k):
    out = np.full_like(a, np.nan)
    out[k:] = a[:-k]
    return out


def roll(a, w, f):
    out = np.full_like(a, np.nan)
    for i in range(w - 1, len(a)):
        out[i] = f(a[i - w + 1:i + 1], axis=0)
    return out


def feats(P, bench=None):
    O, H, L, C, V = P["O"], P["H"], P["L"], P["C"], P["V"]
    with np.errstate(all="ignore"):
        r1 = C / sh(C, 1) - 1
        tr = np.maximum(H - L, np.maximum(abs(H - sh(C, 1)), abs(L - sh(C, 1)))) / C
        F = {
            "r1": r1, "r3": C / sh(C, 3) - 1, "r5": C / sh(C, 5) - 1, "r20": C / sh(C, 20) - 1,
            "atr": roll(tr, 14, np.nanmean), "rng1": (H - L) / C,
            "pos": (C - L) / (H - L + 1e-9), "body": (C - O) / (H - L + 1e-9),
            "upsh": (H - np.maximum(O, C)) / (H - L + 1e-9), "gap0": O / sh(C, 1) - 1,
            "ma5": C / roll(C, 5, np.nanmean) - 1, "ma20": C / roll(C, 20, np.nanmean) - 1,
            "vr": V / roll(V, 20, np.nanmean), "vr5": roll(V, 5, np.nanmean) / roll(V, 20, np.nanmean),
            "hi20": C / roll(H, 20, np.nanmax) - 1, "lo20": C / roll(L, 20, np.nanmin) - 1,
            # 過去 20 天「開盤到收盤」的習性：這檔是開高走低型還是開低走高型
            "oc20": roll(C / O - 1, 20, np.nanmean), "up20": roll(H / O - 1, 20, np.nanmean), "dn20": roll(L / O - 1, 20, np.nanmean),
        }
        if bench is not None:
            F["mkt1"] = np.repeat(bench[:, None], C.shape[1], 1)
    return F


def build(P, F):
    O, H, L, C = P["O"], P["H"], P["L"], P["C"]
    FN = list(F) + ["gap"]
    with np.errstate(all="ignore"):
        gap = sh(O, -1) if False else np.vstack([O[1:] / C[:-1] - 1, np.full((1, C.shape[1]), np.nan)])
        oc = np.vstack([C[1:] / O[1:] - 1, np.full((1, C.shape[1]), np.nan)])
        up = np.vstack([H[1:] / O[1:] - 1, np.full((1, C.shape[1]), np.nan)])
        dn = np.vstack([L[1:] / O[1:] - 1, np.full((1, C.shape[1]), np.nan)])
    X = np.stack([F[k] for k in F] + [gap], -1)
    return FN, X, gap, oc, up, dn


def fit_models(Xs, oc, up, dn):
    kw = dict(max_iter=150, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200)
    m_p = HistGradientBoostingClassifier(**kw).fit(Xs, (oc > 0).astype(int))
    m_oc = HistGradientBoostingRegressor(loss="absolute_error", **kw).fit(Xs, oc)
    m_up = HistGradientBoostingRegressor(loss="quantile", quantile=0.5, **kw).fit(Xs, up)
    m_dn = HistGradientBoostingRegressor(loss="quantile", quantile=0.5, **kw).fit(Xs, dn)
    # 「波動大的日子」（5 天大約 1 天）：最高的 80 分位、最低的 20 分位
    m_u8 = HistGradientBoostingRegressor(loss="quantile", quantile=0.8, **kw).fit(Xs, up)
    m_d2 = HistGradientBoostingRegressor(loss="quantile", quantile=0.2, **kw).fit(Xs, dn)
    return m_p, m_oc, m_up, m_dn, m_u8, m_d2


def run(series, market, bench=None, liq=None, top_filter=None, max_rows=200000):
    days, codes, names, P = panel(series)
    F = feats(P, bench)
    FN, X, gap, oc, up, dn = build(P, F)
    T, N = gap.shape
    ok = np.isfinite(X).all(-1) & np.isfinite(oc) & np.isfinite(up) & np.isfinite(dn)
    ok &= (np.abs(gap) < 0.11) & (np.abs(oc) < 0.25)
    if liq is not None:
        ok &= liq
    cost = COST[market] / 100
    # ---- 回測：每 10 天重新訓練一次，測最近 60 天 ----
    test_days = [t for t in range(T - 2, 40, -1) if ok[t].sum() > 30][:60][::-1]
    res, CAL = [], []
    for k in range(0, len(test_days), 10):
        blk = test_days[k:k + 10]
        tr = [s for s in range(25, blk[0]) if ok[s].sum() > 30][-150:]
        if len(tr) < 40:
            continue
        Xs = np.concatenate([X[s][ok[s]] for s in tr])
        if len(Xs) > max_rows:
            idx = np.random.default_rng(0).choice(len(Xs), max_rows, replace=False)
        else:
            idx = slice(None)
        ys = [np.concatenate([a[s][ok[s]] for s in tr]) for a in (oc, up, dn)]
        m_p, m_oc, m_up, m_dn, m_u8, m_d2 = fit_models(Xs[idx], *(y[idx] for y in ys))
        for t in blk:
            mk = ok[t] if top_filter is None else ok[t] & top_filter
            if mk.sum() < 20:
                continue
            Xt = X[t][mk]
            p = m_p.predict_proba(Xt)[:, 1]; e = m_oc.predict(Xt); u = m_up.predict(Xt); d = m_dn.predict(Xt)
            u8 = m_u8.predict(Xt); d2 = m_d2.predict(Xt)
            o_, u_, d_ = oc[t][mk], up[t][mk], dn[t][mk]
            # 方案：開盤買，目標＝預測最高的 7 成，停損＝預測最低的 1.2 倍；同一天兩個都碰到，保守算成先停損
            tgt = np.maximum(u * 0.7, 0.004); stp = np.minimum(d * 1.2, -0.004)
            hitS = d_ <= stp; hitT = u_ >= tgt
            plan = np.where(hitS, stp, np.where(hitT, tgt, o_)) - cost
            score = e + 0.3 * (tgt * p + stp * (1 - p))
            o = np.argsort(-score)[:10]
            CAL.append((u, d, u8, d2, u_, d_))
            res.append(dict(
                dir_acc=float(((p > 0.5) == (o_ > 0)).mean()), base=float(max((o_ > 0).mean(), 1 - (o_ > 0).mean())),
                top_win=float((plan[o] > 0).mean()), top_ret=float(plan[o].mean()),
                top_moc=float((o_[o] - cost).mean()), all_moc=float((o_ - cost).mean()), all_plan=float(plan.mean()),
                up_err=float(np.median(np.abs(u - u_))), dn_err=float(np.median(np.abs(d - d_))),
                cover=float(((d_ >= d * 1.6) & (u_ <= u * 1.6)).mean()),
                ic=float(np.corrcoef(np.argsort(np.argsort(e)), np.argsort(np.argsort(o_)))[0, 1]),
                ls=float(o_[np.argsort(-e)[:max(5, len(e) // 10)]].mean() - o_[np.argsort(e)[:max(5, len(e) // 10)]].mean()),
                rng_ic=float(np.corrcoef(u - d, u_ - d_)[0, 1]),
                up50=float((u_ >= u).mean()), dn50=float((d_ <= d).mean()), up80=float((u_ >= u8).mean()), dn80=float((d_ <= d2).mean())))
    R = {k: round(float(np.mean([r[k] for r in res])), 4) for k in res[0]} if res else {}
    # 校正：回測裡看「實際超過預測」的比例，把預測放大或縮小，讓一般的日子剛好 50%、波動大的日子剛好 20%
    KCAL = {"u": 1.0, "d": 1.0, "u8": 1.0, "d2": 1.0}
    if CAL:
        cu, cd, cu8, cd2, au, ad = (np.concatenate([c[i] for c in CAL]) for i in range(6))
        grid = np.linspace(0.7, 1.6, 91)
        pick = lambda pred, act, want, upside: float(grid[np.argmin([abs(((act >= pred * k) if upside else (act <= pred * k)).mean() - want) for k in grid])])
        KCAL = {"u": pick(cu, au, 0.5, True), "d": pick(cd, ad, 0.5, False), "u8": pick(cu8, au, 0.2, True), "d2": pick(cd2, ad, 0.2, False)}
    R["cal"] = KCAL
    R["n"] = len(res)
    for k in ("top_ret", "top_moc", "all_moc", "all_plan", "up_err", "dn_err", "ls"):
        if k in R:
            R[k] = round(R[k] * 100, 2)
    # ---- 用全部資料訓練，算最新一天「各種跳空」的答案 ----
    tr = [s for s in range(25, T - 1) if ok[s].sum() > 30][-150:]
    Xs = np.concatenate([X[s][ok[s]] for s in tr])
    idx = np.random.default_rng(1).choice(len(Xs), min(max_rows, len(Xs)), replace=False)
    ys = [np.concatenate([a[s][ok[s]] for s in tr])[idx] for a in (oc, up, dn)]
    m_p, m_oc, m_up, m_dn, m_u8, m_d2 = fit_models(Xs[idx], *ys)
    last = T - 1
    base = np.stack([F[k][last] for k in F], -1)
    good = np.isfinite(base).all(-1)
    # 新上市股（例如 ANT 只有十幾天）：長天期特徵（例如 20 日漲幅）算不出來，模型可以處理缺值，只要有 10 天以上資料、缺的特徵不超過 2 個就照算
    nd = np.isfinite(P["C"][max(0, last - 19):last + 1]).sum(0)
    good |= np.isfinite(P["C"][last]) & (nd >= 10) & (np.isfinite(base).sum(-1) >= base.shape[-1] - 2)
    if top_filter is not None:
        good &= top_filter
    out = {}
    jj = np.where(good)[0]
    G = np.array(GRID) / 100
    Xg = np.concatenate([np.column_stack([base[jj], np.full(len(jj), g)]) for g in G])
    pp = m_p.predict_proba(Xg)[:, 1].reshape(len(G), -1)
    ee = m_oc.predict(Xg).reshape(len(G), -1)
    uu = m_up.predict(Xg).reshape(len(G), -1)
    dd = m_dn.predict(Xg).reshape(len(G), -1)
    u8 = m_u8.predict(Xg).reshape(len(G), -1)
    d2 = m_d2.predict(Xg).reshape(len(G), -1)
    uu, dd, u8, d2 = uu * KCAL["u"], dd * KCAL["d"], u8 * KCAL["u8"], d2 * KCAL["d2"]
    for n, j in enumerate(jj):
        out[codes[j]] = [names[codes[j]], float(P["C"][last, j]),
                         [round(float(x) * 100) for x in pp[:, n]], [round(float(x) * 100, 2) for x in ee[:, n]],
                         [round(float(x) * 100, 2) for x in uu[:, n]], [round(float(x) * 100, 2) for x in dd[:, n]],
                         [round(float(x) * 100, 2) for x in u8[:, n]], [round(float(x) * 100, 2) for x in d2[:, n]]]
    return {"asof": days[last], "bt": R, "cost": COST[market], "s": out}


result = {"built": time.strftime("%Y-%m-%d %H:%M"), "grid": GRID}
# ---- 美股 ----
try:
    K = json.load(open(os.path.join(repo, "data", "us_k.json")))
    K = {c: v for c, v in K.items() if not c.startswith("^")}
    spy = K.get("SPY")
    bench = None
    if spy:
        dd = {r[0]: r[4] for r in spy[1]}
        days = sorted({r[0] for v in K.values() for r in v[1]})
        cl = np.array([dd.get(d, np.nan) for d in days])
        bench = np.concatenate([[np.nan], cl[1:] / cl[:-1] - 1])
    # 槓桿 ETF 也保留：很多人拿來當沖，但會特別標示
    result["us"] = run(K, "us", bench)
    print("us", result["us"]["asof"], result["us"]["bt"], f"{time.time() - t0:.0f}s")
except Exception as e:  # noqa: BLE001
    print("us 失敗", e)
# ---- 台股 ----
try:
    fs = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-200:]
    S = {}
    for f in fs:
        d = os.path.basename(f)[:8]
        for c, r in json.load(open(f)).items():
            if c.startswith("00") or len(c) != 4:
                continue
            s = S.setdefault(c, [r[5], []])
            s[0] = r[5]
            s[1].append([d, r[0], r[1], r[2], r[3], r[4]])
    days, codes, names, P = panel(S)
    amt = {}
    for f in fs[-20:]:
        for c, r in json.load(open(f)).items():
            if len(r) > 6 and r[6]:
                amt.setdefault(c, []).append(r[6])
    liq1 = np.array([np.mean(amt.get(c, [0])) >= 1.0 for c in codes])  # 近 20 日平均成交值 1 億以上才當沖
    liq = np.repeat(liq1[None, :], len(days), 0)
    try:
        TH = json.load(open(os.path.join(repo, "data", "taiex_hist.json")))
        cl = np.array([float((TH.get(d) or [np.nan])[0]) if isinstance(TH.get(d), list) else float(TH.get(d) or np.nan) for d in days])
        bench = np.concatenate([[np.nan], cl[1:] / cl[:-1] - 1])
    except Exception:  # noqa: BLE001
        bench = None
    result["tw"] = run(S, "tw", bench, liq=liq, top_filter=liq1, max_rows=150000)
    print("tw", result["tw"]["asof"], result["tw"]["bt"], len(result["tw"]["s"]), f"{time.time() - t0:.0f}s")
except Exception as e:  # noqa: BLE001
    import traceback; traceback.print_exc()
with open(dst, "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
print("daytrade ok", f"{time.time() - t0:.0f}s", os.path.getsize(dst) // 1024, "KB")
