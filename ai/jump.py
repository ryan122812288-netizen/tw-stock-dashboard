"""⚡ 大變動預警：突然單日大漲（美股 +8%、台股 +7% 以上，收盤算）能不能提前看出來？
用約 10 年日 K（ai/alpha_hist.py 下載的），每年重練、只用當時以前的資料，測最近 4 年：
  A. 前一天收盤就預測：隔天大漲／大跌的機率、5 天內出現一次的機率（模型只看 K 線、量能、波動、同類股、大盤）
  B. 已知「明天會大動」時，方向（漲還是跌）猜不猜得到
  C. 開盤才看：開盤跳空多少，最後收在大漲的比例，以及開盤買到收盤還剩多少
輸出 jump.json：回測成績、每檔現在的機率（用回測實際比例校正）、知名股票過去每次大漲「前一天」模型給的排名。
用法：python ai/jump.py <histdir> <out.json> [tw,us]
"""
import json, os, sys, time
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import roc_auc_score
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A

T0 = time.time()
THR = {"us": 0.08, "tw": 0.07}
CASES = {"us": ["NVDA", "AMD", "TSLA", "MU", "PLTR", "META", "AVGO", "INTC"], "tw": ["2330", "2454", "2303", "3017", "2408", "4927", "9933", "6782"]}


def log(*a):
    print(*a, f"[{time.time() - T0:.0f}s]", flush=True)


def build(path, mk, idx):
    O, H, L, C, V, ok, names = A.load(path, *((10, 3e7) if mk == "tw" else (5, 2e7)))
    r = C.pct_change(fill_method=None)
    r = r.where(r.abs() < 0.6)
    thr = THR[mk]
    mret = r.where(r.abs() < 0.3).mean(axis=1)
    F = {}
    pc = C.shift(1)
    tr = np.maximum(H - L, np.maximum((H - pc).abs(), (L - pc).abs())) / C
    for n in (5, 20, 60):
        F[f"vol{n}"] = r.rolling(n, min_periods=int(n * .7)).std()
    F["vol250"] = r.rolling(250, min_periods=120).std()
    F["atr5"] = tr.rolling(5, min_periods=3).mean(); F["atr20"] = tr.rolling(20, min_periods=14).mean()
    F["squeeze"] = F["vol5"] / F["vol60"]; F["vratio"] = F["vol20"] / F["vol250"]
    for n in (1, 3, 5, 10, 20, 60, 120):
        F[f"r{n}"] = C / C.shift(n) - 1
    F["vr1"] = V / (V.rolling(20, min_periods=14).mean() + 1); F["vr5"] = V.rolling(5).mean() / (V.rolling(60, min_periods=40).mean() + 1)
    F["size"] = np.log1p((C * V).rolling(20, min_periods=14).mean())
    for n in (20, 60, 250):
        hi, lo = H.rolling(n, min_periods=int(n * .6)).max(), L.rolling(n, min_periods=int(n * .6)).min()
        F[f"pos{n}"] = (C - lo) / (hi - lo + 1e-9)
    F["hi250"] = C / H.rolling(250, min_periods=150).max() - 1
    F["clv"] = (C - L) / (H - L).where(H > L)
    F["gap"] = O / pc - 1
    big = (r.abs() >= thr).astype(float)
    F["nup60"] = (r >= thr).astype(float).rolling(60, min_periods=40).sum(); F["ndn60"] = (r <= -thr).astype(float).rolling(60, min_periods=40).sum()
    F["nbig250"] = big.rolling(250, min_periods=120).sum()
    F["maxr20"] = r.rolling(20, min_periods=14).max(); F["minr20"] = r.rolling(20, min_periods=14).min()
    # 距離上一次「財報型」大跳空幾天（約 63 個交易日一輪，讓模型自己學財報季節奏）
    ev = ((O / pc - 1).abs() > 3 * F["vol60"].shift(1)) & (V > 1.8 * V.rolling(20, min_periods=14).mean().shift(1))
    n = np.arange(len(C))[:, None] * np.ones((1, C.shape[1]))
    last = pd.DataFrame(np.where(ev, n, np.nan), index=C.index, columns=C.columns).ffill()
    F["since_ev"] = (n - last).clip(upper=130)
    # 同類股：過去 120 天走勢最像的 10 檔，今天和 5 天的表現（看會不會「補漲」）
    rz = r.fillna(0).to_numpy(np.float32); ex = rz - np.nan_to_num(mret.to_numpy())[:, None].astype(np.float32)
    p1 = np.full(ex.shape, np.nan, np.float32); p5 = p1.copy(); pbig = p1.copy()
    r5 = np.nan_to_num(F["r5"].to_numpy(np.float32)); bg = np.nan_to_num(big.to_numpy(np.float32))
    for t0 in range(125, len(C), 21):
        w = ex[t0 - 120:t0]; w = (w - w.mean(0)) / (w.std(0) + 1e-6); cc = w.T @ w / 120; np.fill_diagonal(cc, -9)
        nb = np.argsort(-cc, 1)[:, :10]
        for t in range(t0, min(t0 + 21, len(C))):
            p1[t] = rz[t][nb].mean(1); p5[t] = r5[t][nb].mean(1); pbig[t] = bg[t][nb].mean(1)
    df = lambda a: pd.DataFrame(a, index=C.index, columns=C.columns)
    F["peer1"], F["peer5"], F["peerbig"] = df(p1), df(p5), df(pbig)
    F["lag1"] = F["peer1"] - r; F["lag5"] = F["peer5"] - F["r5"]
    M = {"m1": mret, "m5": mret.rolling(5).sum(), "m20": mret.rolling(20).sum(), "mvol": mret.rolling(20).std(), "mbig": big.where(ok).mean(axis=1)}
    for k in ("^VIX", "^SOX", "^GSPC"):
        if k in idx:
            s = A.ser(idx, k)
            if k == "^VIX":
                M["vix"] = s.reindex(C.index, method="ffill"); M["vixc"] = (s / s.shift(5) - 1).reindex(C.index, method="ffill")
            else:
                x = s.pct_change(fill_method=None)
                # 台股：同一個日期的美股是在台股收盤「之後」才收，開盤前看得到，另外放 night 版
                M[k + "_n"] = x.reindex(C.index, method="ffill") if mk == "us" else x.reindex(C.index)
    night = [k for k in M if k.endswith("_n")]
    names_f = list(F)
    X = np.stack([F[k].to_numpy(np.float32) for k in names_f] + [np.repeat(M[k].to_numpy(np.float32)[:, None], C.shape[1], 1) for k in M], -1)
    names_f += list(M)
    f1 = r.shift(-1)
    S = pd.concat([(r.shift(-i) >= thr).astype(float) for i in range(1, 6)]).groupby(level=0).max()
    D = pd.concat([(r.shift(-i) <= -thr).astype(float) for i in range(1, 6)]).groupby(level=0).max()
    valid1 = f1.notna().to_numpy(); valid5 = r.shift(-5).notna().to_numpy()
    y = {"up1": np.where(valid1, f1 >= thr, np.nan), "dn1": np.where(valid1, f1 <= -thr, np.nan), "up5": np.where(valid5, S.to_numpy(), np.nan), "dn5": np.where(valid5, D.to_numpy(), np.nan)}
    okn = ok.to_numpy() & np.isfinite(F["vol60"].to_numpy())
    if mk == "tw":   # 漲停／跌停鎖住的隔天常常續動，但前一天根本買不到（賣不掉），不能算進成績
        okn &= ~((r.to_numpy() >= 0.092) & (C >= H * 0.999).to_numpy()) & ~((r.to_numpy() <= -0.092) & (C <= L * 1.001).to_numpy())
    return dict(C=C, O=O, r=r, ok=okn, X=X, fn=names_f, y=y, f1=f1.to_numpy(), f5=(C.shift(-5) / C - 1).to_numpy(), names=names, night=night, thr=thr)


def clf(leaf=300):
    return HistGradientBoostingClassifier(max_iter=220, learning_rate=0.05, max_leaf_nodes=24, min_samples_leaf=leaf, l2_regularization=2.0, random_state=0)


def rows(ok, y, a, b, cap=700000):
    m = ok[a:b] & np.isfinite(y[a:b])
    t, j = np.where(m); t = t + a
    if len(t) > cap:
        i = np.random.default_rng(0).choice(len(t), cap, replace=False); t, j = t[i], j[i]
    return t, j


def walk(B, key, use, test0, h):
    ok, X, y = B["ok"], B["X"][:, :, use], B["y"][key]
    P = np.full(y.shape, np.nan, np.float32)
    T = len(y)
    for b0 in range(test0, T, 126):
        t, j = rows(ok, y, 250, b0 - h)
        m = clf().fit(X[t, j], y[t, j])
        for q in range(b0, min(b0 + 126, T)):
            jj = np.where(ok[q])[0]
            if len(jj):
                P[q, jj] = m.predict_proba(X[q, jj])[:, 1]
    return P


def run(path, mk, idx):
    B = build(path, mk, idx)
    C, ok, y, thr = B["C"], B["ok"], B["y"], B["thr"]
    days, codes = C.index, list(C.columns)
    T = len(C)
    test0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=1461)).to_datetime64()))
    base_f = [i for i, k in enumerate(B["fn"]) if not (mk == "tw" and k in B["night"])]
    log(mk, C.shape, "特徵", len(B["fn"]), "測試從", days[test0].date())
    P = {k: walk(B, k, base_f, test0, 1 if k.endswith("1") else 5) for k in ("up1", "dn1", "up5", "dn5")}
    out = {"thr": thr, "asof": str(days[-1].date()), "from": str(days[test0].date()), "bt": {}}
    cal = {}
    for k in P:
        m = ok & np.isfinite(P[k]) & np.isfinite(y[k]); m[:test0] = False
        p, yy = P[k][m], y[k][m]
        opp = y[("dn" if k[:2] == "up" else "up") + k[2]]
        R = {"base": yy.mean(), "auc": roc_auc_score(yy, p), "n": int(yy.sum())}
        top, topo, cap10, tot, ret, reta = [], [], 0, 0, [], []
        fw = B["f1"] if k[2] == "1" else B["f5"]
        for t in range(test0, T):
            j = np.where(m[t])[0]
            if len(j) < 60:
                continue
            o = j[np.argsort(-P[k][t, j])]
            top.append(y[k][t, o[:20]].mean()); topo.append(np.nanmean(opp[t, o[:20]]))
            ret.append(np.nanmean(fw[t, o[:20]])); reta.append(np.nanmean(fw[t, j]))
            cap10 += y[k][t, o[:len(j) // 10]].sum(); tot += y[k][t, j].sum()
        R.update(top20=np.mean(top), top20_opp=np.mean(topo), cap10=cap10 / max(tot, 1), ret20=np.mean(ret) * 100, ret_all=np.mean(reta) * 100)
        yrs = {}
        for yv in sorted(set(days[test0:].year)):
            q = np.zeros_like(m); q[(days.year == yv)] = True; q &= m
            if y[k][q].sum() > 20:
                yrs[str(yv)] = round(float(roc_auc_score(y[k][q], P[k][q])), 3)
        R["years"] = yrs
        out["bt"][k] = {a: (round(float(b), 4) if isinstance(b, (float, np.floating)) else b) for a, b in R.items()}
        # 校正：依預測值切 20 段，用實際比例
        e = np.unique(np.quantile(p, np.r_[np.linspace(0, .95, 20), .975, .99, 1]))
        b = np.clip(np.searchsorted(e, p, side="right") - 1, 0, len(e) - 2)
        fr = np.array([yy[b == i].mean() for i in range(len(e) - 1)])
        cal[k] = (e, np.maximum.accumulate(fr))
        log(mk, k, json.dumps(out["bt"][k]))
    # B 方向：只拿「隔天真的大動」的樣本，練漲跌
    big = np.where((y["up1"] == 1) | (y["dn1"] == 1), y["up1"], np.nan)
    PD = np.full(big.shape, np.nan)
    for b0 in range(test0, T, 126):
        t, j = rows(ok, big, 250, b0 - 1)
        mdl = clf(80).fit(B["X"][t, j][:, base_f], big[t, j])
        t, j = rows(ok, big, b0, min(b0 + 126, T))
        if len(t):
            PD[t, j] = mdl.predict_proba(B["X"][t, j][:, base_f])[:, 1]
    m = np.isfinite(PD) & np.isfinite(big)
    day_auc = [roc_auc_score(big[t][m[t]], PD[t][m[t]]) for t in range(test0, T) if m[t].sum() >= 8 and 0 < big[t][m[t]].mean() < 1]
    out["dir"] = {"auc": round(float(roc_auc_score(big[m], PD[m])), 3), "auc_day": round(float(np.mean(day_auc)), 3), "hit": round(float(np.mean((PD[m] > .5) == (big[m] == 1))), 3), "up": round(float(big[m].mean()), 3), "n": int(m.sum())}
    log(mk, "方向", out["dir"])
    # 台股：加上前一晚美股（開盤前就知道）
    if mk == "tw":
        PN = walk(B, "up1", list(range(len(B["fn"]))), test0, 1)
        m = ok & np.isfinite(PN) & np.isfinite(y["up1"]); m[:test0] = False
        t20 = [y["up1"][t, j[np.argsort(-PN[t, j])[:20]]].mean() for t in range(test0, T) for j in [np.where(m[t])[0]] if len(j) > 60]
        out["night"] = {"auc": round(float(roc_auc_score(y["up1"][m], PN[m])), 4), "top20": round(float(np.mean(t20)), 4)}
        log(mk, "加美股夜盤", out["night"])
    # C 開盤跳空：最後收大漲的比例、開盤買到收盤
    gap = (B["O"].shift(-1) / C - 1).to_numpy(); oc = (C.shift(-1) / B["O"].shift(-1) - 1).to_numpy()
    out["gap"] = []
    for lo, hi in ((-.01, .01), (.02, .03), (.03, .05), (.05, .08), (.08, .3)):
        q = ok & (gap >= lo) & (gap < hi) & np.isfinite(B["f1"]); q[:test0] = False
        if q.sum() > 100:
            out["gap"].append({"lo": lo, "hi": hi, "n": int(q.sum()), "p": round(float(y["up1"][q].mean()), 3), "oc": round(float(oc[q].mean() * 100), 2), "win": round(float((oc[q] > 0).mean()), 3)})
    u = ok & (y["up1"] == 1); u[:test0] = False
    out["gapshare"] = round(float((gap[u] / B["f1"][u]).clip(-1, 2).mean()), 3)   # 大漲日的漲幅有多少在開盤那一下就發生了
    log(mk, "跳空", out["gap"], "開盤已反映", out["gapshare"])
    # 案例：每次大漲的前一天，模型給的全市場排名（大漲機率）和漲跌機率比
    cs, r2 = {}, lambda x: round(float(x), 1)
    pc = lambda k, t, j: r2(np.interp(P[k][t, j], cal[k][0][:-1], cal[k][1]) * 100)
    for j in np.where(ok[-20:].any(0))[0]:
        L_ = []
        for t in np.where(y["up1"][:, j] == 1)[0][-4:]:
            if t >= test0 and np.isfinite(P["up1"][t, j]):
                q = P["up1"][t][np.isfinite(P["up1"][t])]
                L_.append([str(days[t + 1].date()), r2(B["f1"][t, j] * 100), r2((q > P["up1"][t, j]).mean() * 100), pc("up1", t, j), pc("dn1", t, j)])
        if L_:
            cs[codes[j]] = L_
    out["cases"] = cs
    for c in CASES[mk]:
        log(mk, c, cs.get(c))
    # 最新一天（最後一次重練的模型已經用到最近的資料）
    S = {}
    for j in np.where(ok[-1])[0]:
        S[codes[j]] = [str(B["names"].get(codes[j], codes[j]))] + [round(float(np.interp(P[k][-1, j], cal[k][0][:-1], cal[k][1]) * 100), 1) for k in ("up1", "dn1", "up5", "dn5")] + [round(float(P["up5"][-1, j]), 4)]
    out["s"] = S
    return out


if __name__ == "__main__":
    hd, dst = sys.argv[1], sys.argv[2]
    idx = json.load(open(os.path.join(hd, "idx.json")))
    try:   # 只重算一個市場時，另一個保留上一版
        R = json.load(open(dst))
    except Exception:  # noqa: BLE001
        R = {}
    R["built"] = time.strftime("%Y-%m-%d %H:%M")
    for mk in (sys.argv[3] if len(sys.argv) > 3 else "us,tw").split(","):
        try:
            R[mk] = run(os.path.join(hd, f"hist_{mk}.npz"), mk, idx)
        except Exception:  # noqa: BLE001
            import traceback; traceback.print_exc()
    json.dump(R, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), default=float)
    log("done")
