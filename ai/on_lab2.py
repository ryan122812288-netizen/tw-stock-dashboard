"""找隔日沖模型的破綻：精簡特徵（尾盤算得出來的）、尾盤雜訊、官方開盤價核對、流動性、最慘狀況"""
import glob, json, os, sys
import numpy as np, pandas as pd, lightgbm as lgb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A
log = A.log; hd = sys.argv[1]
O, H, L, C, V, ok, names = A.load(os.path.join(hd, "hist_tw.npz"), 10, 1e8)
days = C.index; T, N = C.shape; codes = np.array([str(c) for c in C.columns])
def sh(a, k): return np.concatenate([np.full((k, a.shape[1]), np.nan, np.float32), a[:-k]]) if k > 0 else np.concatenate([a[-k:], np.full((-k, a.shape[1]), np.nan, np.float32)])
def mk(O, H, L, C, V):
    fn, X, _ = A.feats(O, H, L, C, V)
    o, h, l, c, v = (x.to_numpy(np.float32) for x in (O, H, L, C, V)); pc = sh(c, 1); r1 = c / pc - 1; ona = np.clip(o / pc - 1, -.11, .11); idr = np.clip(c / o - 1, -.2, .2)
    R = lambda a, n, m, f="mean": getattr(pd.DataFrame(a).rolling(n, min_periods=m), f)().to_numpy(np.float32)
    W = {"r1": r1, "gap": ona, "clv": (c - l) / (h - l + 1e-6), "atr": R(np.maximum(h - l, np.abs(h - pc)) / c, 14, 8), "vr": v / R(v, 20, 12), "uw": (h - np.maximum(o, c)) / c, "lw": (np.minimum(o, c) - l) / c,
         "r5": c / sh(c, 5) - 1, "r20": c / sh(c, 20) - 1, "on5": R(ona, 5, 4), "on20": R(ona, 20, 12), "on60": R(ona, 60, 40), "id5": R(idr, 5, 4), "id20": R(idr, 20, 12), "id60": R(idr, 60, 40), "onw": R((ona > 0).astype(float), 60, 40), "ld": R((ona > .004).astype(float), 20, 12), "hi": c / R(h, 60, 30, "max") - 1}
    mr = np.nanmean(np.where(np.abs(r1) < .3, r1, np.nan), 1); mo = np.nanmean(ona, 1)
    ds = pd.Series(C.index); gd = (ds.shift(-1) - ds).dt.days.fillna(1).to_numpy()
    M = {"M1": mr, "M3": pd.Series(mr).rolling(3).sum().to_numpy(), "Mo5": pd.Series(mo).rolling(5).mean().to_numpy(), "dow": C.index.dayofweek.to_numpy(), "gd": gd}
    Xr = np.stack([W[k] for k in W], -1); Xk = np.stack([pd.DataFrame(W[k]).rank(axis=1, pct=True).to_numpy(np.float32) for k in ("on5", "on20", "on60", "id5", "id20", "id60", "onw")], -1)
    return np.concatenate([X, Xr, Xk, np.stack([np.repeat(np.asarray(m, np.float32)[:, None], c.shape[1], 1) for m in M.values()], -1)], -1).astype(np.float32), r1
X, r1 = mk(O, H, L, C, V)
rg = np.random.default_rng(3); e = 1 + rg.normal(0, .004, C.shape)         # 13:10 的價格跟收盤差：標準差 0.4%；量少 8%～18%
C2 = C * e; H2 = np.maximum(H.where(rg.random(C.shape) > .15, H * .997), C2); L2 = np.minimum(L.where(rg.random(C.shape) > .15, L * 1.003), C2); V2 = V * (1 - rg.uniform(.08, .18, C.shape))
def noisy():
    """只有「當天」那根有雜訊，之前都是真的收盤；重算會很慢，所以用近似：整張表換雜訊版後，只取受當天影響的欄位"""
    Z, r = mk(O, H2, L2, C2, V2); return Z, r
XN, rN = noisy()
c, o, h, v = (x.to_numpy(np.float32) for x in (C, O, H, V))
no, nh, nc, nv = sh(o, -1), sh(h, -1), sh(c, -1), sh(v, -1); gap = no / c - 1; COST = .0045
base = ok.to_numpy() & np.isfinite(X[:, :, :6]).all(-1) & (v > 0) & (np.abs(r1) < .095)
okn = base & (nv > 0) & (np.abs(gap) < .105)
y = A.rankrows(gap, okn); test0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=365 * 6)).to_datetime64()))
P = {k: np.full(gap.shape, np.nan, np.float32) for k in ("clean", "noisy", "raw")}
for b0 in range(test0, T - 1, 63):
    tt, jj = A.pick_rows(y, okn, range(A.F0, b0 - 1), cap=600000)
    p = dict(n_estimators=350, learning_rate=.03, num_leaves=31, min_child_samples=600, colsample_bytree=.4, subsample=.6, subsample_freq=1, reg_lambda=5, n_jobs=-1, verbose=-1)
    ms = [lgb.LGBMRegressor(**p, random_state=s).fit(X[tt, jj], y[tt, jj]) for s in (1, 2)]; mr_ = lgb.LGBMRegressor(**p).fit(X[tt, jj], np.clip(gap[tt, jj], -.05, .05))
    for t in range(b0, min(b0 + 63, T - 1)):
        j = np.where(okn[t])[0]
        if len(j) < 40: continue
        P["clean"][t, j] = sum(m.predict(X[t, j]) for m in ms); P["noisy"][t, j] = sum(m.predict(XN[t, j]) for m in ms); P["raw"][t, j] = mr_.predict(X[t, j])
    log(days[b0].date())
# 官方價（交易所）核對
K = {os.path.basename(f)[:8]: json.load(open(f)) for f in sorted(glob.glob("data/kcache/*.json"))}; kd = sorted(K); nx = dict(zip(kd, kd[1:])); ds = days.strftime("%Y%m%d")
dv = c * v
def ev(p, n, m, a=test0, b=T - 1, tag="", off=False, ses=None):
    D = []
    for t in range(a, b):
        j = np.where(np.isfinite(p[t]) & m[t])[0]
        if len(j) < 40: continue
        q = j[np.argsort(-p[t, j])[:n]]
        if off:
            d = ds[t]; z = []
            if d not in nx: continue
            for k in q:
                a1, a2 = K[d].get(codes[k]), K[nx[d]].get(codes[k])
                if a1 and a2 and a2[0]: z.append((a2[0] / a1[3] - 1, gap[t, k]))
            if z: D.append((days[t], np.mean([w[0] for w in z]) - COST, np.mean([w[0] > COST for w in z]), np.mean([w[1] for w in z]) - COST, np.mean([abs(w[0] - w[1]) for w in z])))
        else: D.append((days[t], gap[t, q].mean() - COST, (gap[t, q] > COST).mean(), gap[t, j].mean() - COST, P["raw"][t, q].mean()))
    D = pd.DataFrame(D, columns="d net win all x".split()); r = D.net.to_numpy(); cu = np.cumsum(r); dd = (np.maximum.accumulate(cu) - cu).max()
    log(tag, "天", len(D), "淨%", round(r.mean() * 100, 3), "勝率", round(D.win.mean() * 100, 1), "全體淨/Yahoo", round(D["all"].mean() * 100, 3), "t", round(r.mean() / r.std() * len(r) ** .5, 2), "天賺比例", round((r > 0).mean() * 100, 1), "最慘單日", round(r.min() * 100, 2), "最深連續回檔", round(dd * 100, 1), "x", round(D.x.mean() * 100, 3), {int(k): round(g.net.mean() * 100, 2) for k, g in D.groupby(D.d.dt.year)})
    return D
for nm in ("clean", "noisy", "raw"):
    for n in (1, 3, 5, 10): ev(P[nm], n, okn, tag=f"{nm}{n}")
for th in (3e8, 1e9): ev(P["noisy"], 5, okn & (pd.DataFrame(dv).rolling(20).mean().to_numpy() > th), tag=f"成交值>{th:.0e} 前5")
for n in (3, 5, 10): ev(P["noisy"], n, okn, tag=f"官方價 前{n}（x=跟Yahoo差）", off=True)
D = ev(P["noisy"], 5, okn, tag="noisy5")
for lo, hi in ((-1, .003), (.003, .0045), (.0045, .0065), (.0065, .0095), (.0095, 1)):
    g = D[(D.x > lo) & (D.x <= hi)]; log("模型預估", lo, hi, len(g), "淨", round(g.net.mean() * 100, 2), "勝率", round(g.win.mean() * 100, 1))
import collections
q = collections.Counter(codes[k] for t in range(T - 250, T - 1) for k in (lambda j: j[np.argsort(-P["noisy"][t, j])[:5]])(np.where(okn[t])[0])); log("最近一年最常出現", [(names.get(k), n) for k, n in q.most_common(15)], "不同股票", len(q))
t = T - 2; j = np.where(okn[t])[0]
for k in j[np.argsort(-P["noisy"][t, j])[:10]]: log(ds[t], codes[k], names.get(codes[k]), round(r1[t, k] * 100, 1), "隔天開", round(gap[t, k] * 100, 2))
