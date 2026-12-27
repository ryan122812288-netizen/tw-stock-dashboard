"""📈 5／10 天方向模型（用約 10 年日 K 練、嚴格的樣本外回測）

兩個部分：
  A. 個股「比大盤強還是弱」（橫斷面）：每天把 40 多個特徵轉成全市場排名，預測未來 5、10 天超額報酬的排名。
     特徵：動能（1、3、6、12 個月、跳過最近一個月的 12 個月動能）、短期反轉（1、5 天）、均線乖離與斜率、RSI、
     波動度、ATR、最大單日漲跌、量能變化、成交值規模、20／60／250 天位置、離一年高點、上漲天數比例、beta、
     相對大盤強弱、K 棒實體與上下影線、跳空，加上大盤狀態（大盤 20／60 天漲跌、波動、多少股票站上月線）。
     模型：梯度提升樹 70% ＋ 線性 30%。
  B. 大盤「5、10 天後會漲還是跌」：指數自己的動能、均線、波動、回檔深度、VIX、費半（台股另外看美股、匯率）。

回測方法（不偷看答案）：滾動訓練，只用「預測日之前、而且再空出 h 天」的資料，每季重練一次，
測最近 4 年每一天；報告每年的成績，看是不是穩定。最後用全部資料練一次，算今天的分數。
個股的「比大盤強機率」「上漲機率」是用回測期間實際的比例校正出來的，不是模型自己說的。
注意：股票名單是「現在還在、現在成交量大」的股票，回測有倖存者偏差，絕對報酬會偏好看；比較強弱（IC）影響較小。

用法：python ai/alpha.py <histdir> <out.json> [tw,us]
"""
import json, os, sys, time
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.linear_model import Ridge

T0 = time.time()
HS = (5, 10)
TEST_YEARS = float(os.environ.get("ALPHA_TEST_YEARS", 4))
RETRAIN = int(os.environ.get("ALPHA_RETRAIN", 63))
MIN0 = int(os.environ.get("ALPHA_MIN0", 500))
F0 = int(os.environ.get("ALPHA_F0", 250))


def log(*a):
    print(*a, f"[{time.time() - T0:.0f}s]", flush=True)


def load(path, min_px, min_dv):
    z = np.load(path, allow_pickle=False)
    days, codes, names, A = z["days"], z["codes"], z["names"], z["A"]
    idx = pd.to_datetime(days.astype(str))
    O, H, L, C, V = (pd.DataFrame(A[i], index=idx, columns=codes) for i in range(5))
    C = C.ffill(limit=5)
    O, H, L = (X.fillna(C) for X in (O, H, L))
    V = V.fillna(0)
    dv = (C * V).rolling(20, min_periods=15).mean()
    ok = (dv >= min_dv) & (C >= min_px) & C.notna()
    return O, H, L, C, V, ok, dict(zip(codes, names))


def feats(O, H, L, C, V):
    r1 = C.pct_change(fill_method=None).clip(-0.5, 1.0)
    mret = r1.where(r1.abs() < 0.3).mean(1)                     # 等權大盤
    mc = (1 + mret.fillna(0)).cumprod()
    F = {}
    for k in (1, 3, 5, 10, 20, 60, 120, 250):
        F[f"r{k}"] = C / C.shift(k) - 1
    F["mom12_1"] = C.shift(21) / C.shift(250) - 1
    F["mom6_1"] = C.shift(21) / C.shift(126) - 1
    for n in (5, 10, 20, 60, 120):
        ma = C.rolling(n, min_periods=int(n * .8)).mean()
        F[f"ma{n}"] = C / ma - 1
        if n in (20, 60, 120):
            F[f"sl{n}"] = ma / ma.shift(10) - 1
    d = C.diff()
    up = d.clip(lower=0).ewm(alpha=1 / 14, min_periods=14).mean()
    dn = (-d).clip(lower=0).ewm(alpha=1 / 14, min_periods=14).mean()
    F["rsi"] = up / (up + dn + 1e-12)
    pc = C.shift(1)
    tr = np.maximum(H - L, np.maximum((H - pc).abs(), (L - pc).abs())) / C
    F["atr"] = tr.rolling(14, min_periods=10).mean()
    F["vol20"] = r1.rolling(20, min_periods=15).std()
    F["vol60"] = r1.rolling(60, min_periods=40).std()
    F["vol250"] = r1.rolling(250, min_periods=150).std()
    F["vratio"] = F["vol20"] / F["vol60"]
    F["maxr"] = r1.rolling(20, min_periods=15).max()
    F["minr"] = r1.rolling(20, min_periods=15).min()
    F["skew"] = r1.rolling(60, min_periods=40).skew()
    vm20 = V.rolling(20, min_periods=15).mean()
    F["vr1"] = V / (vm20 + 1)
    F["vr5"] = V.rolling(5).mean() / (V.rolling(60, min_periods=40).mean() + 1)
    F["size"] = np.log1p((C * V).rolling(20, min_periods=15).mean())
    F["turn_chg"] = np.log1p(vm20) - np.log1p(V.rolling(120, min_periods=80).mean())
    for n in (20, 60, 250):
        lo = L.rolling(n, min_periods=int(n * .6)).min()
        hi = H.rolling(n, min_periods=int(n * .6)).max()
        F[f"pos{n}"] = (C - lo) / (hi - lo + 1e-9)
    F["hi250"] = C / H.rolling(250, min_periods=150).max() - 1
    F["updays"] = (r1 > 0).astype(float).rolling(20, min_periods=15).mean()
    rng = (H - L).where(H > L)
    F["body5"] = ((C - O) / rng).rolling(5, min_periods=3).mean()
    F["uw5"] = ((H - np.maximum(O, C)) / rng).rolling(5, min_periods=3).mean()
    F["lw5"] = ((np.minimum(O, C) - L) / rng).rolling(5, min_periods=3).mean()
    F["gap"] = O / pc - 1
    F["clv"] = (C - L) / rng
    mv = mret.rolling(60, min_periods=40).var()
    cov = r1.rolling(60, min_periods=40).cov(mret)
    F["beta"] = cov.div(mv, axis=0)
    F["ivol"] = (r1 - F["beta"].mul(mret, axis=0)).rolling(60, min_periods=40).std()
    for k in (20, 60):
        F[f"rs{k}"] = F[f"r{k}"].sub(mc / mc.shift(k) - 1, axis=0)
    names = list(F)
    T, N = C.shape
    X = np.empty((T, N, len(names) + 4), np.float32)
    for i, k in enumerate(names):
        X[:, :, i] = F[k].rank(axis=1, pct=True).to_numpy(np.float32)
    M = {"m_r20": mc / mc.shift(20) - 1, "m_r60": mc / mc.shift(60) - 1, "m_vol": mret.rolling(20).std(),
         "m_breadth": (F["ma20"] > 0).mean(1)}
    nb = len(names)
    for i, (k, v) in enumerate(M.items()):
        X[:, :, nb + i] = v.to_numpy(np.float32)[:, None]
    names += list(M)
    del F
    Y = {}
    for h in HS:
        fr = C.shift(-h) / C - 1
        fm = mc.shift(-h) / mc - 1
        Y[h] = (fr.to_numpy(np.float32), fr.sub(fm, axis=0).to_numpy(np.float32))
    return names, X, Y


def rankrows(a, ok):
    return pd.DataFrame(np.where(ok, a, np.nan)).rank(axis=1, pct=True).to_numpy(np.float32)


def train_rows(X, y, ok, ts, cap=450000, seed=0):
    tt, jj = [], []
    for t in ts:
        j = np.where(ok[t] & np.isfinite(y[t]))[0]
        tt.append(np.full(len(j), t)); jj.append(j)
    tt, jj = np.concatenate(tt), np.concatenate(jj)
    if len(tt) > cap:
        i = np.random.default_rng(seed).choice(len(tt), cap, replace=False)
        tt, jj = tt[i], jj[i]
    return X[tt, jj], y[tt, jj]


class Model:
    def fit(self, Xtr, ytr):
        self.keep = np.array([np.isfinite(c).sum() > 100 and np.nanstd(c) > 0 for c in Xtr.T])
        Xtr = Xtr[:, self.keep]
        self.g = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=1000,
                                               l2_regularization=1.0, random_state=0).fit(Xtr, ytr)
        self.med = np.nanmedian(Xtr, 0)
        self.r = Ridge(alpha=50.0).fit(np.where(np.isfinite(Xtr), Xtr, self.med), ytr)
        return self

    def predict(self, X):
        X = X[:, self.keep]
        return 0.7 * self.g.predict(X) + 0.3 * self.r.predict(np.where(np.isfinite(X), X, self.med))


def spearman(a, b):
    return float(np.corrcoef(pd.Series(a).rank(), pd.Series(b).rank())[0, 1])


def evaluate(days, X, Y, ok, names):
    T = len(days)
    test0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=int(TEST_YEARS * 365.25))).to_datetime64()))
    test0 = max(test0, MIN0)
    res, cal, fac = {}, {}, {}
    for h in HS:
        fr, ex = Y[h]
        yr = rankrows(ex, ok)
        P = np.full(fr.shape, np.nan, np.float32)
        for b0 in range(test0, T - h, RETRAIN):
            Xtr, ytr = train_rows(X, yr, ok, range(F0, b0 - h, 2))   # 每隔一天取樣；空出 h 天，不偷看
            m = Model().fit(Xtr, ytr)
            for t in range(b0, min(b0 + RETRAIN, T - h)):
                j = np.where(ok[t])[0]
                if len(j) > 30:
                    P[t, j] = m.predict(X[t, j])
            log(f"  h{h} 重練 {days[b0].date()} 訓練 {len(ytr)} 筆")
        rows, cnt = [], np.zeros((10, 3))
        for t in range(test0, T - h):
            j = np.where(ok[t] & np.isfinite(P[t]) & np.isfinite(ex[t]))[0]
            if len(j) < 30:
                continue
            p, e, f = P[t, j], ex[t, j], fr[t, j]
            q1, q9 = np.quantile(p, [0.1, 0.9])
            rows.append({"y": days[t].year, "ic": spearman(p, e),
                         "hit": np.mean((p > np.median(p)) == (e > np.median(e))),
                         "spread": e[p >= q9].mean() - e[p <= q1].mean(),
                         "top_up": np.mean(f[p >= q9] > 0), "bot_up": np.mean(f[p <= q1] > 0), "all_up": np.mean(f > 0),
                         "top_ex": e[p >= q9].mean()})
            pr = pd.Series(p).rank(pct=True).to_numpy()
            b = np.minimum((pr * 10).astype(int), 9)
            np.add.at(cnt, b, np.stack([np.ones(len(j)), e > np.median(e), f > 0], 1))   # 比大盤強＝贏過當天一半的股票
        R = pd.DataFrame(rows)
        nov = R.iloc[::h]                                        # 不重疊的日子算 t 值
        res[str(h)] = {
            "ic": round(R.ic.mean(), 4), "ic_pos": round((R.ic > 0).mean(), 3),
            "ic_t": round(nov.ic.mean() / (nov.ic.std() / np.sqrt(len(nov))), 2),
            "hit": round(R.hit.mean(), 4), "spread": round(R.spread.mean() * 100, 2),
            "top_up": round(R.top_up.mean(), 3), "bot_up": round(R.bot_up.mean(), 3), "all_up": round(R.all_up.mean(), 3),
            "top_ex": round(R.top_ex.mean() * 100, 2), "days": len(R),
            "from": str(days[test0].date()), "to": str(days[T - h - 1].date()),
            "years": {str(y): {"ic": round(g.ic.mean(), 3), "spread": round(g.spread.mean() * 100, 2), "hit": round(g.hit.mean(), 3)}
                      for y, g in R.groupby("y")},
        }
        cal[str(h)] = [[round(c[1] / max(c[0], 1), 3), round(c[2] / max(c[0], 1), 3)] for c in cnt]
        log("  回測", h, json.dumps({k: v for k, v in res[str(h)].items() if k != "years"}, default=float), json.dumps(res[str(h)]["years"], default=float), cal[str(h)])
        fi = {}
        for k, nm in enumerate(names):
            if nm.startswith("m_"):
                continue
            ics = []
            for t in range(test0, T - h, h):
                j = np.where(ok[t] & np.isfinite(X[t, :, k]) & np.isfinite(ex[t]))[0]
                if len(j) > 30:
                    ics.append(spearman(X[t, j, k], ex[t, j]))
            ics = np.array(ics)
            fi[nm] = [round(float(ics.mean()), 3), round(float(ics.mean() / (ics.std() / np.sqrt(len(ics)) + 1e-9)), 1)]
        fac[str(h)] = dict(sorted(fi.items(), key=lambda kv: -abs(kv[1][0]))[:12])
    return res, cal, fac


def final_scores(days, X, Y, ok, codes, cal):
    T, last = len(days), len(days) - 1
    j = np.where(ok[last])[0]
    out = {}
    for h in HS:
        fr, ex = Y[h]
        Xtr, ytr = train_rows(X, rankrows(ex, ok), ok, range(F0, T - h, 2))
        pr = pd.Series(Model().fit(Xtr, ytr).predict(X[last, j])).rank(pct=True).to_numpy()
        for c, p in zip(codes[j], pr):
            b = min(int(p * 10), 9)
            out.setdefault(str(c), {})[str(h)] = [round(float(p), 3), cal[str(h)][b][0], cal[str(h)][b][1]]
    return out, str(days[last].date())


def ser(idx, k):
    s = pd.Series({pd.Timestamp(str(r[0])): r[1] for r in idx[k]}).sort_index()
    return s[~s.index.duplicated()].astype(float)


def index_model(idx, main, extra):
    c = ser(idx, main)
    r1 = c.pct_change(fill_method=None)
    F = pd.DataFrame(index=c.index)
    for k in (1, 5, 10, 20, 60, 120, 250):
        F[f"r{k}"] = c / c.shift(k) - 1
    for n in (10, 20, 60, 200):
        F[f"ma{n}"] = c / c.rolling(n).mean() - 1
    F["vol20"] = r1.rolling(20).std()
    F["vol60"] = r1.rolling(60).std()
    F["vr"] = F.vol20 / F.vol60
    F["dd250"] = c / c.rolling(250).max() - 1
    F["up20"] = (r1 > 0).rolling(20).mean()
    d = c.diff()
    up = d.clip(lower=0).ewm(alpha=1 / 14).mean(); dn = (-d).clip(lower=0).ewm(alpha=1 / 14).mean()
    F["rsi"] = up / (up + dn)
    for e in extra:
        if e not in idx:
            continue
        x = ser(idx, e).reindex(c.index, method="ffill")
        if e == "^VIX":
            F["vix"] = x; F["vix_chg"] = x / x.rolling(20).mean() - 1
        else:
            nm = e.strip("^=").lower()
            F[f"{nm}_r5"] = x / x.shift(5) - 1
            F[f"{nm}_r20"] = x / x.shift(20) - 1
    F = F.dropna(subset=["r250"])
    cc = c.reindex(F.index)
    out = {}
    mk = lambda: HistGradientBoostingClassifier(max_iter=150, learning_rate=0.04, max_leaf_nodes=8, min_samples_leaf=80,
                                                l2_regularization=1.0, random_state=0)
    for h in HS:
        y = cc.shift(-h) / cc - 1
        yb = (y > 0).astype(int)
        n = len(F)
        start = int(n * 0.45)
        P = pd.Series(np.nan, index=F.index)
        for b0 in range(start, n - h, 126):
            m = mk().fit(F.iloc[:b0 - h], yb.iloc[:b0 - h])
            e = min(b0 + 126, n - h)
            P.iloc[b0:e] = m.predict_proba(F.iloc[b0:e])[:, 1]
        ok = P.notna() & y.notna()
        p, yy = P[ok], yb[ok]
        base = yb.iloc[:start].mean()
        brier = ((p - yy) ** 2).mean(); brier0 = ((base - yy) ** 2).mean()
        hi, lo = p >= p.quantile(0.8), p <= p.quantile(0.2)
        recent = p.index >= p.index[-1] - pd.DateOffset(years=4)
        pnow = float(mk().fit(F.iloc[:n - h], yb.iloc[:n - h]).predict_proba(F.iloc[[-1]])[:, 1][0])
        q = pd.qcut(p, 5, duplicates="drop")
        calib = [[round(float(iv.left), 3), round(float(iv.right), 3), round(float(yy[q == iv].mean()), 3)] for iv in q.cat.categories]
        pcal = calib[0][2] if pnow <= calib[0][1] else calib[-1][2] if pnow > calib[-1][0] else next(x[2] for x in calib if x[0] < pnow <= x[1])
        out[str(h)] = {"acc": round(float(((p > 0.5) == yy).mean()), 3), "always_up": round(float(yy.mean()), 3),
                       "brier": round(float(brier), 4), "brier_base": round(float(brier0), 4), "skill": round(float(1 - brier / brier0), 3),
                       "hi_up": round(float(yy[hi].mean()), 3), "lo_up": round(float(yy[lo].mean()), 3),
                       "acc_4y": round(float(((p[recent] > 0.5) == yy[recent]).mean()), 3), "always_up_4y": round(float(yy[recent].mean()), 3),
                       "from": str(p.index[0].date()), "n": int(ok.sum()), "p_raw": round(pnow, 3), "p": round(float(pcal), 3), "calib": calib}
        log("  大盤", main, h, json.dumps({k: v for k, v in out[str(h)].items() if k != "calib"}), calib)
    out["asof"] = str(F.index[-1].date())
    return out


def run_market(path, mk, idx):
    O, H, L, C, V, ok, names = load(path, *((10, 3e7) if mk == "tw" else (5, 2e7)))
    log(mk, "資料", C.shape, str(C.index[0].date()), "→", str(C.index[-1].date()), "可交易平均", int(ok.sum(1).tail(250).mean()))
    fn, X, Y = feats(O, H, L, C, V)
    okn = ok.to_numpy() & np.isfinite(X[:, :, :6]).all(-1)
    days = C.index
    log(mk, "特徵", X.shape)
    try:
        mi = index_model(idx, "^TWII" if mk == "tw" else "^GSPC", ["^GSPC", "^SOX", "^VIX", "TWD=X"] if mk == "tw" else ["^IXIC", "^SOX", "^VIX"])
    except Exception as e:  # noqa: BLE001
        log("大盤模型失敗", e); mi = {}
    res, cal, fac = evaluate(days, X, Y, okn, fn)
    S, asof = final_scores(days, X, Y, okn, C.columns.to_numpy(), cal)
    for c in S:
        S[c]["n"] = str(names.get(c, c))
    return {"asof": asof, "n": len(S), "bt": res, "cal": cal, "factors": fac, "mkt": mi, "s": S}


if __name__ == "__main__":
    hd, dst = sys.argv[1], sys.argv[2]
    only = sys.argv[3] if len(sys.argv) > 3 else "tw,us"
    idx = json.load(open(os.path.join(hd, "idx.json")))
    R = {}
    if os.path.exists(dst):
        try:
            R = json.load(open(dst))
        except Exception:  # noqa: BLE001
            R = {}
    R.update({"built": time.strftime("%Y-%m-%d %H:%M"),
              "method": f"walk-forward, retrain every {RETRAIN} days, purge=h, last {TEST_YEARS:g} years out-of-sample"})
    for mk in only.split(","):
        p = os.path.join(hd, f"hist_{mk}.npz")
        if os.path.exists(p):
            try:
                R[mk] = run_market(p, mk, idx)
            except Exception as e:  # noqa: BLE001
                import traceback; traceback.print_exc()
                log(mk, "失敗", e)
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(R, fh, ensure_ascii=False, separators=(",", ":"), default=float)
    log("done")
