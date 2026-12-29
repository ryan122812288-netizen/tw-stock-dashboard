"""第二代特徵與模型零件（alpha.py 用；ai/alpha_lab.py 用來逐一考試）。
新特徵：產業強弱與落後補漲、最像的同伴今天先動、隔夜 vs 盤中報酬、扣掉大盤的動能、去年同月份、流動性、價量相關、離高低點幾天、下跌波動、籌碼跟產業比。
全部只用當天收盤以前的資料，每天轉成全市場排名。"""
import json, os
import numpy as np
import pandas as pd


def peers(C, days, step=126, look=250, k=12):
    """每半年用過去 250 天的（扣大盤）報酬找最像的 12 檔；只用那天以前的資料"""
    r = C.pct_change(fill_method=None).clip(-.2, .2)
    r = r.sub(r.mean(axis=1), axis=0).to_numpy(np.float32)
    T, N = r.shape
    out = {}
    for t in range(look, T, step):
        R = r[t - look:t]
        good = np.isfinite(R).mean(0) > .85
        Z = np.where(np.isfinite(R), R, 0)
        Z = (Z - Z.mean(0)) / (Z.std(0) + 1e-9)
        cc = Z.T @ Z / look
        cc[:, ~good] = -9; np.fill_diagonal(cc, -9)
        ix = np.argpartition(-cc, k, axis=1)[:, :k]
        w = np.clip(np.take_along_axis(cc, ix, 1), 0, None)
        out[t] = (ix, w * good[:, None])
    return out


def pmean(x, P, T, step=126):
    """同伴加權平均"""
    x = np.where(np.isfinite(x), x, 0).astype(np.float32)
    o = np.full(x.shape, np.nan, np.float32)
    ks = sorted(P)
    for a, t in enumerate(ks):
        e = ks[a + 1] if a + 1 < len(ks) else T
        ix, w = P[t]
        s = w.sum(1)
        v = (x[t:e][:, ix] * w[None]).sum(2) / (s + 1e-9)
        v[:, s <= 0] = np.nan
        o[t:e] = v
    return o


def feats2(O, H, L, C, V, ind=None, fd=None):
    r1 = C.pct_change(fill_method=None).clip(-.5, 1)
    m = r1.where(r1.abs() < .3).mean(axis=1)
    F = {}
    on, intra = (O / C.shift(1) - 1).clip(-.3, .3), (C / O - 1).clip(-.3, .3)
    for k in (5, 20, 60):
        F[f"on{k}"] = on.rolling(k, min_periods=int(k * .7)).sum()
        F[f"id{k}"] = intra.rolling(k, min_periods=int(k * .7)).sum()
    F["on_id"] = F["on20"] - F["id20"]
    mv = m.rolling(120, min_periods=80).var()
    be = r1.rolling(120, min_periods=80).cov(m).div(mv, axis=0)
    e = r1 - be.mul(m, axis=0)
    for k in (20, 60, 230):
        F[f"rm{k}"] = e.shift(1 if k < 100 else 21).rolling(k, min_periods=int(k * .7)).mean() / (e.rolling(k, min_periods=int(k * .7)).std() + 1e-9)
    F["seas"] = sum((C.shift(252 * y - 21) / C.shift(252 * y) - 1).fillna(0) for y in (1, 2, 3)).where(C.shift(252).notna())
    dv = C * V
    F["illiq"] = (r1.abs() / (dv + 1)).rolling(20, min_periods=15).mean()
    lv = np.log1p(V)
    F["pvc20"] = r1.rolling(20, min_periods=15).corr(lv.diff())
    F["pvl20"] = C.rolling(20, min_periods=15).corr(lv)
    F["dvol"] = r1.clip(upper=0).rolling(60, min_periods=40).std() / (r1.rolling(60, min_periods=40).std() + 1e-9)
    F["vstd"] = lv.rolling(60, min_periods=40).std()
    h = H.to_numpy(np.float32); l = L.to_numpy(np.float32)
    T, N = h.shape
    since = lambda a, f: np.stack([np.full(N, np.nan) if t < 120 else 119 - f(np.where(np.isfinite(a[t - 119:t + 1]), a[t - 119:t + 1], -9e9 if f is np.argmax else 9e9), 0) for t in range(T)]).astype(np.float32)
    F["dhi"], F["dlo"] = (pd.DataFrame(since(a, f), index=C.index, columns=C.columns) for a, f in ((h, np.argmax), (l, np.argmin)))
    big = (r1.abs() > 2.5 * r1.rolling(60, min_periods=40).std().shift(1))
    F["shock"] = (r1.where(big, 0)).rolling(20, min_periods=15).sum()                  # 最近 20 天突然大動的方向（消息還沒反應完）
    F["shockv"] = (e.where(V > 2 * V.rolling(20, min_periods=15).mean().shift(1), 0)).rolling(20, min_periods=15).sum()   # 爆量日的報酬
    # 同伴（報酬最像的 12 檔）
    P = peers(C, C.index)
    for k in (1, 5, 20):
        x = (C / C.shift(k) - 1).to_numpy(np.float32)
        p = pmean(x, P, T)
        F[f"pr{k}"] = pd.DataFrame(p, index=C.index, columns=C.columns)
        F[f"lag{k}"] = pd.DataFrame(p - x, index=C.index, columns=C.columns)            # 同伴漲、自己還沒漲
    # 產業
    if ind:
        g = np.array([ind.get(str(c)) or "無" for c in C.columns])
        def gm(x):
            o = pd.DataFrame(np.nan, index=x.index, columns=x.columns, dtype=np.float32)
            for u in set(g):
                j = np.where(g == u)[0]
                if u != "無" and len(j) >= 4:
                    o.iloc[:, j] = np.repeat(x.iloc[:, j].mean(axis=1).to_numpy(np.float32)[:, None], len(j), 1)
            return o
        for k in (5, 20, 60):
            x = C / C.shift(k) - 1
            q = gm(x.clip(-.6, 1.5)); F[f"in{k}"] = q; F[f"xi{k}"] = x - q
        F["invol"] = gm((V.rolling(5).mean() / (V.rolling(60, min_periods=40).mean() + 1)).clip(0, 5))
    if fd:
        import glob
        def grid(i):
            o = pd.DataFrame(np.nan, index=C.index, columns=C.columns, dtype=np.float32)
            for f in sorted(glob.glob(os.path.join(fd, "flow_*.npz"))):
                z = np.load(f); d = pd.DataFrame(z["N"][i], index=pd.to_datetime(z["days"].astype(str)), columns=z["codes"].astype(str)).reindex(columns=C.columns)
                d = d.loc[d.index.isin(C.index)]; o.loc[d.index] = d.to_numpy(np.float32)
            hv = o.notna().sum(1) > 200
            return o.where(o.notna(), 0).where(hv, np.nan, axis=0)
        fo, tr = grid(0), grid(1); vol = V / 1000
        sh = {}
        for nm, x in (("fo", fo), ("tr", tr)):
            for k in (5, 20):
                s = x.rolling(k, min_periods=int(k * .7)).sum() / (vol.rolling(k, min_periods=int(k * .7)).sum() + 1)
                sh[nm, k] = s
                F[f"p_{nm}{k}"] = pd.DataFrame(pmean(s.to_numpy(np.float32), P, T), index=C.index, columns=C.columns).where(s.notna())
                if ind:
                    F[f"i_{nm}{k}"] = gm(s)
            F[f"cum{nm}"] = x.rolling(120, min_periods=80).sum() / (vol.rolling(120, min_periods=80).sum() + 1)
            F[f"str{nm}"] = np.sign(x).rolling(20, min_periods=14).sum()
        F["both"] = (np.sign(fo.rolling(5, min_periods=4).sum()) + np.sign(tr.rolling(5, min_periods=4).sum()))   # 外資投信同買
        F["ftcorr"] = r1.rolling(40, min_periods=30).corr(fo / (vol + 1))                                          # 股價跟外資多同步
    names = list(F)
    return names, np.stack([F[k].rank(axis=1, pct=True).to_numpy(np.float32) for k in names], -1)
