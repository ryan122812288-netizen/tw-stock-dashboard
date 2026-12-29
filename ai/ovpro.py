"""🌙 尾盤隔日沖模型：今天 13:25 前買、明天開盤賣（台股）。
train <histdir> <dir>：10 年日 K 練模型（學「隔天開盤跳空」的全市場排名），6 年滾動樣本外回測（扣 0.45% 成本），
    把模型、最近 330 天日 K 存到 <dir>（推到 ovm 分支），並用真實的尾盤名單對答案（log.json）。
live <dir> <live.json> <out.json>：把盤中即時報價接成「今天」這根 K 線，立刻算出名單（約 20 秒）。
只用當天看得到的價量，不用收盤後才公布的法人資料。"""
import json, os, sys, time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd, lightgbm as lgb
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A
COST, MINDV, KEEP = .0045, 1e8, 330
TW = ZoneInfo("Asia/Taipei")
log = A.log


def sh(a, k):
    n = np.full((abs(k), a.shape[1]), np.nan, np.float32)
    return np.concatenate([n, a[:-k]]) if k > 0 else np.concatenate([a[-k:], n])


def feat(O, H, L, C, V, gd_last=1):
    """回傳 (T, N, 特徵)、當天漲跌。gd＝離下一個交易日幾天（週末、連假前比較不一樣）"""
    _, X, _ = A.feats(O, H, L, C, V)
    o, h, l, c, v = (x.to_numpy(np.float32) for x in (O, H, L, C, V))
    pc = sh(c, 1); r1 = c / pc - 1; ona = np.clip(o / pc - 1, -.11, .11); idr = np.clip(c / o - 1, -.2, .2)
    R = lambda a, n, m, f="mean": getattr(pd.DataFrame(a).rolling(n, min_periods=m), f)().to_numpy(np.float32)
    W = {"r1": r1, "gap": ona, "clv": (c - l) / (h - l + 1e-6), "atr": R(np.maximum(h - l, np.abs(h - pc)) / c, 14, 8), "vr": v / R(v, 20, 12),
         "uw": (h - np.maximum(o, c)) / c, "lw": (np.minimum(o, c) - l) / c, "r5": c / sh(c, 5) - 1, "r20": c / sh(c, 20) - 1,
         "on5": R(ona, 5, 4), "on20": R(ona, 20, 12), "on60": R(ona, 60, 40), "id5": R(idr, 5, 4), "id20": R(idr, 20, 12), "id60": R(idr, 60, 40),
         "onw": R((ona > 0).astype(float), 60, 40), "ld": R((ona > .004).astype(float), 20, 12), "hi": c / R(h, 60, 30, "max") - 1}
    mr = np.nanmean(np.where(np.abs(r1) < .3, r1, np.nan), 1); mo = np.nanmean(ona, 1)
    ds = pd.Series(C.index); gd = (ds.shift(-1) - ds).dt.days.fillna(gd_last).to_numpy()
    M = [mr, pd.Series(mr).rolling(3).sum().to_numpy(), pd.Series(mo).rolling(5).mean().to_numpy(), C.index.dayofweek.to_numpy(), gd]
    Xk = np.stack([pd.DataFrame(W[k]).rank(axis=1, pct=True).to_numpy(np.float32) for k in ("on5", "on20", "on60", "id5", "id20", "id60", "onw")], -1)
    X = np.concatenate([X, np.stack(list(W.values()), -1), Xk, np.stack([np.repeat(np.asarray(m, np.float32)[:, None], c.shape[1], 1) for m in M], -1)], -1).astype(np.float32)
    return X, W, r1


def params(s):
    return dict(n_estimators=350, learning_rate=.03, num_leaves=31, min_child_samples=600, colsample_bytree=.4, subsample=.6, subsample_freq=1, reg_lambda=5, n_jobs=-1, verbose=-1, random_state=s)


def fit(X, y, gap, okn, end, seeds):
    tt, jj = A.pick_rows(y, okn, range(A.F0, end), cap=600000)
    return [lgb.LGBMRegressor(**params(s)).fit(X[tt, jj], y[tt, jj]) for s in seeds], lgb.LGBMRegressor(**params(9)).fit(X[tt, jj], np.clip(gap[tt, jj], -.05, .05))


BK = [-1, .003, .0045, .0065, .0095, 1]


def backtest(X, y, gap, okn, days):
    T = len(days); t0 = int(np.searchsorted(days.values, (days[-1] - pd.Timedelta(days=365 * 6)).to_datetime64()))
    rg = np.random.default_rng(3); D = []
    for b0 in range(t0, T - 1, 63):
        ms, mr = fit(X, y, gap, okn, b0 - 1, (1, 2))
        for t in range(b0, min(b0 + 63, T - 1)):
            j = np.where(okn[t])[0]
            if len(j) < 40:
                continue
            q = j[np.argsort(-sum(m.predict(X[t, j]) for m in ms))]
            D.append((days[t], [float(x) for x in gap[t, q[:10]] - COST], float(gap[t, j].mean() - COST), float((gap[t, j] > COST).mean()), float(mr.predict(X[t, q[:5]]).mean()), float(gap[t, q[-10:]].mean() - COST)))
        log("回測", days[b0].date())
    out = {"from": str(D[0][0].date()), "to": str(D[-1][0].date()), "days": len(D), "cost": COST * 100}
    al = np.array([d[2] for d in D]); out["all"] = [round(al.mean() * 100, 2), round(np.mean([d[3] for d in D]) * 100, 1)]
    out["worst10"] = round(np.mean([d[5] for d in D]) * 100, 2)
    for n in (1, 3, 5, 10):
        r = np.array([np.mean(d[1][:n]) for d in D]); w = np.array([np.mean([x > 0 for x in d[1][:n]]) for d in D]); cu = np.cumsum(r)
        yr = {}
        for y_ in sorted({d[0].year for d in D}):
            i = np.array([d[0].year == y_ for d in D]); yr[str(y_)] = [round(r[i].mean() * 100, 2), round(w[i].mean() * 100, 1), int(i.sum())]
        out[f"top{n}"] = {"net": round(r.mean() * 100, 2), "win": round(w.mean() * 100, 1), "dwin": round((r > 0).mean() * 100, 1), "t": round(r.mean() / r.std() * len(r) ** .5, 1), "min": round(r.min() * 100, 1),
                          "dd": round((np.maximum.accumulate(cu) - cu).max() * 100, 1), "p5": round(np.quantile(r, .05) * 100, 1), "yr": yr}
    pr = np.array([d[4] for d in D]); r5 = np.array([np.mean(d[1][:5]) for d in D]); w5 = np.array([np.mean([x > 0 for x in d[1][:5]]) for d in D])
    out["lvl"] = []
    for a, b in zip(BK, BK[1:]):
        i = (pr > a) & (pr <= b); out["lvl"].append([a, b, int(i.sum()), round(r5[i].mean() * 100, 2) if i.sum() > 9 else None, round(w5[i].mean() * 100, 1) if i.sum() > 9 else None])
    log("成績", json.dumps(out, ensure_ascii=False, default=float))
    return out


def train(hd, d):
    os.makedirs(d, exist_ok=True)
    rd = lambda f, z: json.load(open(os.path.join(d, f), encoding="utf-8")) if os.path.exists(os.path.join(d, f)) else z
    O, H, L, C, V, ok, names = A.load(os.path.join(hd, "hist_tw.npz"), 10, MINDV)
    days = C.index
    X, W, r1 = feat(O, H, L, C, V)
    c, o, v = (x.to_numpy(np.float32) for x in (C, O, V)); no, nv = sh(o, -1), sh(v, -1); gap = no / c - 1
    okn = ok.to_numpy() & np.isfinite(X[:, :, :6]).all(-1) & (v > 0) & (np.abs(r1) < .095) & (nv > 0) & (np.abs(gap) < .105)
    y = A.rankrows(gap, okn); meta = rd("meta.json", {})
    if not meta.get("bt") or time.time() - meta.get("btt", 0) > 6.5 * 86400:
        meta["bt"], meta["btt"] = backtest(X, y, gap, okn, days), int(time.time())
    ms, mr = fit(X, y, gap, okn, len(days) - 1, (1, 2, 3))
    for i, m in enumerate(ms + [mr]):
        m.booster_.save_model(os.path.join(d, f"m{i}.txt"))
    np.savez_compressed(os.path.join(d, "panel.npz"), days=days.strftime("%Y%m%d").to_numpy(str)[-KEEP:], codes=np.array([str(x) for x in C.columns]), A=np.stack([x.to_numpy(np.float32)[-KEEP:] for x in (O, H, L, C, V)]))
    meta.update(asof=days[-1].strftime("%Y%m%d"), names={str(k): str(n) for k, n in names.items()}, uni=[str(x) for x, g in zip(C.columns, ok.iloc[-1].to_numpy()) if g], built=datetime.now(TW).strftime("%Y-%m-%d %H:%M"))
    # 真實成績：把當天尾盤名單收進來，用隔天開盤價對答案（報酬以名單當時價格算）
    LG = rd("log.json", [])
    P = rd("pre.json", None)
    if P and P.get("s") and not any(x["d"] == P["d"] for x in LG):
        LG.append({"d": P["d"], "t": P["t"], "p": [[r["c"], r["n"], r["p"]] for r in P["s"][:5]], "lv": P.get("lv")})
    ds = list(days.strftime("%Y%m%d")); ci = {str(x): i for i, x in enumerate(C.columns)}
    for x in LG:
        if "r" in x or x["d"] not in ds or ds.index(x["d"]) + 1 >= len(ds):
            continue
        t = ds.index(x["d"]); R = []
        for k, _, p in x["p"]:
            j = ci.get(k)
            R.append(round(float(o[t + 1, j] / c[t, j] * (C.iloc[t, j] / p if 0.9 < C.iloc[t, j] / p < 1.1 else 1) - 1 - COST) * 100, 2) if j is not None and np.isfinite(o[t + 1, j]) else None)
        x["r"] = R
        x["all"] = round(float(np.nanmean(np.where(okn[t], gap[t], np.nan)) - COST) * 100, 2)
    LG = LG[-500:]
    g = [v_ for x in LG for v_ in (x.get("r") or [])[:5] if v_ is not None]
    meta["real"] = {"days": sum("r" in x for x in LG), "n": len(g), "net": round(float(np.mean(g)), 2) if g else None, "win": round(float(np.mean([z > 0 for z in g])) * 100, 1) if g else None, "last": [x for x in LG if "r" in x][-10:]}
    json.dump(LG, open(os.path.join(d, "log.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(meta, open(os.path.join(d, "meta.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), default=float)
    log("ovpro 完成", meta["asof"], meta["real"])


# 台股 2027 休市日（證交所公布的開休市日期表）
CLOSED = {"2027" + d for d in "0101 0202 0203 0204 0205 0208 0209 0210 0301 0405 0406 0430 0609 0915 0928 1011 1231".split()}


def next_gap(d):
    n = d + timedelta(days=1)
    while n.weekday() >= 5 or n.strftime("%Y%m%d") in CLOSED:
        n += timedelta(days=1)
    return (n - d).days


def live(d, lf, out):
    meta = json.load(open(os.path.join(d, "meta.json"), encoding="utf-8")); z = np.load(os.path.join(d, "panel.npz"))
    J = json.load(open(lf, encoding="utf-8")); now = datetime.strptime(J["t"][:19], "%Y-%m-%d %H:%M:%S"); td = now.strftime("%Y%m%d")
    codes = [str(x) for x in z["codes"]]; P = z["A"].copy(); dd = [str(x) for x in z["days"]]
    if dd[-1] >= td:      # 測試時：模型已經有今天 → 拿掉
        k = dd.index(td); P = P[:, :k]; dd = dd[:k]
    m = now.hour * 60 + now.minute; vf = 1.0 if m >= 815 else 1 + .13 * max(.6, min(3, (815 - m) / 60))      # 還沒成交的量（含最後一盤）
    bar = np.full((5, len(codes)), np.nan, np.float32); got = 0
    Q = {k: [v.get("p"), v.get("y"), v.get("o"), v.get("h"), v.get("l"), v.get("v")] for k, v in J["q"].items()}
    for k, v in (J.get("qa") or {}).items():
        Q.setdefault(k, v[:6])
    lu = set()
    for i, k in enumerate(codes):
        q = Q.get(k)
        if not q or not all(q[x] for x in (0, 1, 2, 3, 4)) or not q[5]:
            continue
        p, y, o, h, l, v = q; last = P[3, -1, i]
        if last and np.isfinite(last) and abs(y / last - 1) > .0008 and abs(y / last - 1) < .3:      # 除權息：前面的價格一起調整
            P[:4, :, i] *= y / last
        bar[:, i] = (o, h, l, p, v * 1000 * vf); got += 1
        if p / y - 1 > .093 or p / y - 1 < -.093:
            lu.add(k)
    if got < 150:
        raise SystemExit(f"即時報價太少（{got}）")
    P = np.concatenate([P, bar[:, None]], 1); ix = pd.to_datetime(dd + [td])
    O, H, L, C, V = (pd.DataFrame(P[i], index=ix, columns=codes) for i in range(5))
    C2 = C.ffill(limit=5); O, H, L = (x.fillna(C2) for x in (O, H, L)); V = V.fillna(0)
    X, W, r1 = feat(O, H, L, C2, V, next_gap(now)); T = len(ix) - 1
    dv = (C2 * V).rolling(20, min_periods=15).mean().iloc[-1].to_numpy()
    try:
        R = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "data.json"), encoding="utf-8")).get("risk") or {}
    except Exception:  # noqa: BLE001
        R = {}
    bad = set((R.get("punish") or {}))
    g = np.isfinite(bar[3]) & (dv >= MINDV) & (C2.iloc[-1].to_numpy() >= 10) & np.isfinite(X[T, :, :6]).all(-1) & np.array([k not in lu and k not in bad for k in codes])
    j = np.where(g)[0]; B = [lgb.Booster(model_file=os.path.join(d, f"m{i}.txt")) for i in range(4)]
    s = np.mean([b.predict(X[T, j]) for b in B[:3]], 0); raw = B[3].predict(X[T, j]); o_ = np.argsort(-s); S = []
    for n in o_[:30]:
        k = j[n]; w = {a: float(b[T, k]) for a, b in W.items()}; why = []
        if w["on20"] > .003: why.append(f"近 20 天平均開高 {w['on20'] * 100:.1f}%")
        if w["onw"] > .55: why.append(f"近 60 天有 {w['onw'] * 100:.0f}% 的日子開高")
        if w["clv"] > .8: why.append("收在今天高點附近")
        if w["clv"] < .2: why.append("收在今天低點附近")
        if w["vr"] > 1.6: why.append(f"量是平常 {w['vr']:.1f} 倍")
        if w["r5"] < -.07: why.append(f"5 天跌了 {-w['r5'] * 100:.0f}%")
        if w["r20"] > .2: why.append(f"20 天漲了 {w['r20'] * 100:.0f}%")
        S.append({"c": codes[k], "n": meta["names"].get(codes[k], codes[k]), "p": round(float(C2.iloc[-1, k]), 2), "r1": round(w["r1"] * 100, 2), "g": round(float(raw[n]) * 100, 2), "atr": round(w["atr"] * 100, 1), "why": why})
    pm = float(np.mean(raw[o_[:5]])); lv = next((i for i, (a, b) in enumerate(zip(BK, BK[1:])) if a < pm <= b), 0)
    A5 = [{"c": codes[j[n]], "n": meta["names"].get(codes[j[n]], codes[j[n]]), "r1": round(float(r1[T, j[n]]) * 100, 2)} for n in o_[::-1][:8]]
    json.dump({"d": td, "t": J["t"][:19], "asof": dd[-1], "n": int(len(j)), "u": len(meta.get("uni") or []), "s": S, "bad": A5, "pm": round(pm * 100, 2), "lv": lv, "bt": meta["bt"], "real": meta.get("real")}, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), default=float)
    log("尾盤名單", J["t"], "有報價", got, "可選", len(j), "強度", round(pm * 100, 2), [(x["c"], x["n"], x["g"]) for x in S[:5]])


if __name__ == "__main__":
    {"train": train, "live": live}[sys.argv[1]](*sys.argv[2:])
