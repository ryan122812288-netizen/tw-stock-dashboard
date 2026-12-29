"""🔬 模型實驗室：把每個改進點子做成樣本外預測，存起來比較。挑選只看 2023～2024，驗證看 2025～2026。
用法：ALPHA_FLOW=… python ai/alpha_lab.py <histdir> <out.npz> tw|us"""
import json, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A, alpha_plus as P2
import lightgbm as lgb
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import Ridge
log = A.log
hd, dst, mk = sys.argv[1:4]
O, H, L, C, V, ok, names = A.load(os.path.join(hd, f"hist_{mk}.npz"), *((10, 3e7) if mk == "tw" else (5, 2e7)))
fn, X, Y = A.feats(O, H, L, C, V)
okn = ok.to_numpy() & np.isfinite(X[:, :, :6]).all(-1)
fd = os.environ.get("ALPHA_FLOW") if mk == "tw" else None
if fd:
    f2, X2 = A.flow_feats(fd, C, V); X = np.concatenate([X, X2], -1); fn = fn + f2; del X2
ind = json.load(open("data/data.json")).get("ind") if mk == "tw" else None
f3, X3 = P2.feats2(O, H, L, C, V, ind, fd)
nb = X.shape[2]; X = np.concatenate([X, X3], -1); fn = fn + f3; del X3
log("特徵", nb, "+", len(f3), X.shape)
days = C.index; T = len(days); h = 5
fr, ex = Y[h]
r1 = C.pct_change(fill_method=None).clip(-.5, 1)
sd = r1.rolling(60, min_periods=40).std().to_numpy(np.float32)
y1 = A.rankrows(ex, okn); y2 = A.rankrows(ex / (sd + .005), okn)
ex10 = Y[10][1]; y10 = A.rankrows(ex10, okn)
g = np.array([(ind or {}).get(str(c)) or "無" for c in C.columns])
exn = ex.copy()
for u in set(g):
    j = np.where(g == u)[0]
    if u != "無" and len(j) >= 6:
        z = np.where(okn[:, j], ex[:, j], np.nan); exn[:, j] = ex[:, j] - .7 * np.nan_to_num(np.nanmean(z, 1, keepdims=True))
y3 = A.rankrows(exn, okn)
test0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=1461)).to_datetime64()))
B = list(range(nb)); ALL = list(range(X.shape[2]))
def L_(seed, **k):
    p = dict(n_estimators=400, learning_rate=.03, num_leaves=31, min_child_samples=800, colsample_bytree=.35, subsample=.6, subsample_freq=1, reg_lambda=5, random_state=seed, n_jobs=-1, verbose=-1); p.update(k); return lgb.LGBMRegressor(**p)
VAR = {   # 名稱: (特徵, 目標, 模型, 樣本權重)
    "base": (B, y1, "base", 0), "base+": (ALL, y1, "base", 0), "lgb": (B, y1, "lgb", 0), "lgb+": (ALL, y1, "lgb", 0), "lgb+vol": (ALL, y2, "lgb", 0), "lgb+ind": (ALL, y3, "lgb", 0),
    "lgb+10": (ALL, y10, "lgb", 0), "lgb+rec": (ALL, y1, "lgb", 1), "et+": (ALL, y1, "et", 0), "ridge+": (ALL, y1, "ridge", 0), "lgbdeep+": (ALL, y1, "deep", 0)}
if mk == "us":
    for k in ("lgb+ind", "base+", "lgbdeep+"): VAR.pop(k)
PR = {k: np.full(ex.shape, np.nan, np.float32) for k in VAR}
imp = np.zeros(X.shape[2])
def rows(y, end, cap, seed, hh):
    tt, jj = [], []
    for t in range(A.F0, end - hh, 2):
        j = np.where(okn[t] & np.isfinite(y[t]))[0]; tt.append(np.full(len(j), t)); jj.append(j)
    tt, jj = np.concatenate(tt), np.concatenate(jj)
    if len(tt) > cap:
        i = np.sort(np.random.default_rng(seed).choice(len(tt), cap, replace=False)); tt, jj = tt[i], jj[i]
    return tt, jj
for b0 in range(test0, T - h, 63):
    te = [(t, np.where(okn[t])[0]) for t in range(b0, min(b0 + 63, T))]
    Xt = np.concatenate([X[t, j] for t, j in te]); med = None
    for k, (fs, y, m, rw) in VAR.items():
        hh = 10 if y is y10 else h
        tt, jj = rows(y, b0, 450000 if m not in ("et",) else 160000, 0, hh)
        Xa, ya = X[tt, jj], y[tt, jj]
        if m == "base":
            q = A.Model().fit(Xa[:, fs], ya).predict(Xt[:, fs])
        elif m in ("lgb", "deep"):
            w = .5 ** ((b0 - tt) / 500) if rw else None
            q = 0
            for s in (1, 2):
                mm = L_(s, **({"num_leaves": 127, "min_child_samples": 300, "colsample_bytree": .2, "n_estimators": 300} if m == "deep" else {})).fit(Xa[:, fs], ya, sample_weight=w); q = q + mm.predict(Xt[:, fs])
            if k == "lgb+": imp += mm.booster_.feature_importance("gain") / mm.booster_.feature_importance("gain").sum()
        else:
            if med is None: med = np.nan_to_num(np.nanmedian(Xa, 0), nan=.5)
            f = lambda a: np.where(np.isfinite(a), a, med)
            q = (ExtraTreesRegressor(200, min_samples_leaf=150, max_features=.3, n_jobs=-1, random_state=1) if m == "et" else Ridge(alpha=300)).fit(f(Xa), ya).predict(f(Xt))
        i = 0
        for t, j in te:
            PR[k][t, j] = pd.Series(q[i:i + len(j)]).rank(pct=True).to_numpy(); i += len(j)
    log(mk, days[b0].date(), "完成")
np.savez_compressed(dst, days=days.strftime("%Y%m%d").to_numpy(str)[test0:], codes=C.columns.to_numpy(str), ok=okn[test0:], ex=ex[test0:], fr=fr[test0:], ox=A.OPEN[h][test0:], ex10=ex10[test0:], names=np.array(list(PR)), P=np.stack([PR[k][test0:] for k in PR]).astype(np.float16), imp=imp, fn=np.array(fn))
IC = lambda p, a, b: np.nanmean([A.spearman(p[t][j], ex[t][j]) for t in range(a, b, 1) if (j := np.where(okn[t] & np.isfinite(p[t]) & np.isfinite(ex[t]))[0]).size > 30])
cut = int(np.searchsorted(days.values, np.datetime64("2025-01-01")))
for k in PR: log("IC", mk, k, "挑選段", round(IC(PR[k], test0, cut), 4), "驗證段", round(IC(PR[k], cut, T - h), 4))
log("重要", [(fn[i], round(imp[i] / imp.sum(), 3)) for i in np.argsort(-imp)[:40]])
