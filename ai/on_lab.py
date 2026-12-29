"""🔬 隔日沖／當沖實驗室：10 年日 K、滾動訓練、扣成本。
ov：今天收盤買 → 明天開盤賣（gap）／碰到目標就賣否則收盤賣（plan）
dt：昨天收盤前的資料＋今天開盤跳空 → 開盤買、收盤賣
用法：python ai/on_lab.py <histdir> <out.json> tw|us"""
import json, os, sys
import numpy as np, pandas as pd, lightgbm as lgb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A, alpha_plus as P2
log = A.log
hd, dst, mk = sys.argv[1:4]
O, H, L, C, V, ok, names = A.load(os.path.join(hd, f"hist_{mk}.npz"), *((10, 1e8) if mk == "tw" else (5, 1e8)))
fn, X, _ = A.feats(O, H, L, C, V)
ind = json.load(open("data/data.json")).get("ind") if mk == "tw" else None
f3, X3 = P2.feats2(O, H, L, C, V, ind, None)
days = C.index; T = len(days)
o, h, l, c, v = (x.to_numpy(np.float32) for x in (O, H, L, C, V))
sh = lambda a, k: np.concatenate([np.full((k, a.shape[1]), np.nan, np.float32), a[:-k]]) if k > 0 else np.concatenate([a[-k:], np.full((-k, a.shape[1]), np.nan, np.float32)])
pc = sh(c, 1); r1 = c / pc - 1
mr = np.nanmean(np.where(np.abs(r1) < .3, r1, np.nan), 1)
atr = pd.DataFrame(np.maximum(h - l, np.abs(h - pc)) / c).rolling(14, min_periods=8).mean().to_numpy(np.float32)
ona = (o / pc - 1)
RAW = {"R_r1": r1, "R_gap": ona, "R_clv": (c - l) / (h - l + 1e-6), "R_atr": atr, "R_vr": v / pd.DataFrame(v).rolling(20).mean().to_numpy(np.float32),
       "R_uw": (h - np.maximum(o, c)) / c, "R_lw": (np.minimum(o, c) - l) / c, "R_r5": c / sh(c, 5) - 1, "R_r20": c / sh(c, 20) - 1,
       "R_on20": pd.DataFrame(ona).rolling(20, min_periods=12).mean().to_numpy(np.float32), "R_on60": pd.DataFrame(ona).rolling(60, min_periods=40).mean().to_numpy(np.float32),
       "R_onw": pd.DataFrame((ona > 0).astype(float)).rolling(60, min_periods=40).mean().to_numpy(np.float32),
       "R_hi": c / pd.DataFrame(h).rolling(60, min_periods=30).max().to_numpy(np.float32) - 1,
       "M_r1": np.repeat(mr[:, None], c.shape[1], 1), "M_r3": np.repeat(pd.Series(mr).rolling(3).sum().to_numpy()[:, None], c.shape[1], 1),
       "M_on5": np.repeat(pd.Series(np.nanmean(np.where(np.abs(ona) < .11, ona, np.nan), 1)).rolling(5).mean().to_numpy()[:, None], c.shape[1], 1),
       "M_dow": np.repeat(days.dayofweek.to_numpy()[:, None], c.shape[1], 1),
       "M_gapd": np.repeat((pd.Series(days).shift(-1) - pd.Series(days)).dt.days.fillna(1).to_numpy()[:, None], c.shape[1], 1)}   # 明天是隔幾天（週末、連假）
X = np.concatenate([X, X3, np.stack([a.astype(np.float32) for a in RAW.values()], -1)], -1); fn = fn + f3 + list(RAW); del X3
okn = ok.to_numpy() & np.isfinite(X[:, :, :6]).all(-1) & (v > 0)
lim = .095 if mk == "tw" else 9
no = sh(o, -1); nh = sh(h, -1); nc = sh(c, -1); nl = sh(l, -1); nv = sh(v, -1)
gap = no / c - 1; good = (nv > 0) & (np.abs(gap) < (.105 if mk == "tw" else .5))
tg = .02 if mk == "tw" else .015
plan = np.where(gap >= tg, gap, np.where(nh / c - 1 >= tg, tg, nc / c - 1))
okov = okn & good & (r1 < lim) & (r1 > -lim)
# 當沖：特徵用昨天收盤的，加今天開盤跳空；開盤就漲跌停的不算
gt = gap; dayr = nc / no - 1; dup = nh / no - 1
okdt = okn & good & (np.abs(gap) < (.09 if mk == "tw" else .5))
COST = {"tw": (.0045, .0030), "us": (.0020, .0020)}[mk]
test0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=365 * 6)).to_datetime64()))
def rank(y, m): return A.rankrows(y, m)
def fit(Z, y, **k):
    p = dict(n_estimators=350, learning_rate=.03, num_leaves=31, min_child_samples=600, colsample_bytree=.4, subsample=.6, subsample_freq=1, reg_lambda=5, n_jobs=-1, verbose=-1); p.update(k)
    return (lgb.LGBMClassifier if k.get("objective") == "binary" else lgb.LGBMRegressor)(**p).fit(Z, y)
def go(tag, m, feat, tgt, alt, cost):
    yr = rank(tgt, m); yc = np.clip(tgt, -.05, .05)
    PR = {k: np.full(tgt.shape, np.nan, np.float32) for k in ("rank", "raw", "win")}
    for b0 in range(test0, T - 1, 63):
        tt, jj = A.pick_rows(yr, m, range(A.F0, b0 - 1), cap=500000)
        Z = feat(tt, jj)
        M = {"rank": fit(Z, yr[tt, jj]), "raw": fit(Z, yc[tt, jj]), "win": fit(Z, (tgt[tt, jj] > cost).astype(int), objective="binary")}
        for t in range(b0, min(b0 + 63, T - 1)):
            j = np.where(m[t])[0]
            if len(j) < 30: continue
            z = feat(np.full(len(j), t), j)
            PR["rank"][t, j] = M["rank"].predict(z); PR["raw"][t, j] = M["raw"].predict(z); PR["win"][t, j] = M["win"].predict_proba(z)[:, 1]
        log(tag, days[b0].date())
    imp = M["raw"].booster_.feature_importance("gain"); FNN = fn + ["GAP"]
    log("重要", [(FNN[i], round(float(imp[i] / imp.sum()), 3)) for i in np.argsort(-imp)[:15]])
    rr = lambda a: pd.DataFrame(a).rank(axis=1, pct=True).to_numpy()
    PR["avg"] = (rr(PR["rank"]) + rr(PR["raw"]) + rr(PR["win"])) / 3
    out = {}
    for k, p in PR.items():
        for n in (3, 10, 30):
            D = []
            for t in range(test0, T - 1):
                j = np.where(np.isfinite(p[t]) & m[t] & np.isfinite(tgt[t]))[0]
                if len(j) < 40: continue
                q = j[np.argsort(-p[t, j])[:n]]; w = j[np.argsort(p[t, j])[:n]]
                D.append((days[t].year, tgt[t, q].mean() - cost, (tgt[t, q] > cost).mean(), tgt[t, j].mean() - cost, (tgt[t, j] > cost).mean(), alt[t, q].mean() - cost, np.nanmean(PR["raw"][t, q]), tgt[t, w].mean() - cost, np.median(tgt[t, q]) - cost, np.log10((c[t, q] * v[t, q]).mean())))
            D = pd.DataFrame(D, columns="y net win all allwin alt pred worst med dv".split())
            r = {"days": len(D), **{a: round(float(D[a].mean() * 100), 3) for a in ("net", "win", "all", "allwin", "alt", "worst", "med")}, "t": round(float(D.net.mean() / D.net.std() * len(D) ** .5), 2), "edge_t": round(float((D.net - D["all"]).mean() / (D.net - D["all"]).std() * len(D) ** .5), 2),
                 "yr": {str(y): [round(g.net.mean() * 100, 2), round(g.win.mean() * 100, 1)] for y, g in D.groupby("y")}}
            for th in (cost, cost + .002, cost + .005):   # 只在模型預估扣成本還有賺的日子才做
                g = D[D.pred > th]; r[f"only>{th:.4f}"] = [len(g), round(g.net.mean() * 100, 2), round(g.win.mean() * 100, 1)] if len(g) > 5 else [len(g)]
            out[f"{k}{n}"] = r; log(tag, k, n, json.dumps(r, ensure_ascii=False, default=float))
    return out
R = {}
fx = lambda tt, jj: np.concatenate([X[tt, jj], np.zeros((len(tt), 1), np.float32)], 1)
R["ov"] = go("ov開盤賣", okov, fx, gap, plan, COST[0])
R["pl"] = go("ov碰目標賣", okov, fx, plan, gap, COST[0])
fd = lambda tt, jj: np.concatenate([X[tt, jj], gt[tt, jj][:, None]], 1)
R["dt"] = go("當沖開盤買收盤賣", okdt, fd, dayr, dup, COST[1])
json.dump(R, open(dst, "w"), ensure_ascii=False, default=float)
