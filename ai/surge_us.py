"""美股爆發候選：用 data/us_k.json（約 220 檔的日 K）學「接下來 3 個交易日累計漲 6% 以上」的機率。
回測只用當時已知的資料（逐日往前滾動訓練），結果誠實寫進輸出，網站照實顯示。
用法：python3 surge_us.py <repo> <輸出 surge_us.json>
"""
import json, os, sys, time
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier

repo, dst = sys.argv[1], sys.argv[2]
t0 = time.time()
K = json.load(open(os.path.join(repo, "data", "us_k.json")))
try:
    earn = json.load(open(os.path.join(repo, "data", "us.json"))).get("earn") or {}
except Exception:  # noqa: BLE001
    earn = {}
days = sorted({r[0] for v in K.values() for r in v[1]})
di = {d: i for i, d in enumerate(days)}
codes = [c for c, v in K.items() if len(v[1]) >= 60 and "倍" not in v[0]]  # 槓桿 ETF 只是波動放大，不算
T, N = len(days), len(codes)
O, H, L, C, V = (np.full((T, N), np.nan) for _ in range(5))
for j, c in enumerate(codes):
    for d, o, h, l, cl, vo in K[c][1]:
        i = di[d]; O[i, j], H[i, j], L[i, j], C[i, j], V[i, j] = o, h, l, cl, vo


def sh(a, k):
    out = np.full_like(a, np.nan)
    out[k:] = a[:-k]
    return out


def roll(a, w, f):
    out = np.full_like(a, np.nan)
    for i in range(w - 1, len(a)):
        out[i] = f(a[i - w + 1:i + 1], axis=0)
    return out


with np.errstate(all="ignore"):
    spy = codes.index("SPY") if "SPY" in codes else None
    r1 = C / sh(C, 1) - 1
    F = {
        "r1": r1, "r3": C / sh(C, 3) - 1, "r5": C / sh(C, 5) - 1, "r20": C / sh(C, 20) - 1,
        "ma20": C / roll(C, 20, np.nanmean) - 1, "ma50": C / roll(C, 50, np.nanmean) - 1,
        "vol20": roll(r1, 20, np.nanstd), "vol5": roll(r1, 5, np.nanstd),
        "vr1": V / roll(V, 20, np.nanmean), "vr5": roll(V, 5, np.nanmean) / roll(V, 20, np.nanmean),
        "hi20": C / roll(H, 20, np.nanmax) - 1, "hi60": C / roll(H, 60, np.nanmax) - 1,
        "lo20": C / roll(L, 20, np.nanmin) - 1,
        "range5": (roll(H, 5, np.nanmax) - roll(L, 5, np.nanmin)) / C,
        "body": (C - O) / (H - L + 1e-9), "upsh": (H - np.maximum(O, C)) / (H - L + 1e-9),
        "gap": O / sh(C, 1) - 1,
        "big20": roll((np.abs(r1) >= 0.05).astype(float), 20, np.nansum),
    }
    if spy is not None:
        F["rs5"] = F["r5"] - F["r5"][:, [spy]]
        F["rs20"] = F["r20"] - F["r20"][:, [spy]]
    E = np.zeros((T, N))  # 未來 5 個交易日內有財報
    for j, c in enumerate(codes):
        d = earn.get(c)
        if isinstance(d, dict):
            d = d.get("date")
        if isinstance(d, str) and d[:10] in di:
            k = di[d[:10]]
            E[max(0, k - 5):k + 1, j] = 1
    F["earn5"] = E
    FN = list(F)
    X = np.stack([F[k] for k in FN], -1)
    R3 = np.vstack([C[3:] / C[:-3] - 1, np.full((3, N), np.nan)])
    MN = np.vstack([np.stack([L[i + 1:i + 4].min(0) for i in range(T - 3)]) / C[:-3] - 1, np.full((3, N), np.nan)])
    Y = (R3 >= 0.06).astype(float)
    DN = (MN <= -0.06).astype(float)


def ok(t):
    return np.isfinite(X[t]).all(1)


def fit(ts):
    Xs = np.concatenate([X[s][ok(s) & np.isfinite(R3[s])] for s in ts])
    ys = np.concatenate([Y[s][ok(s) & np.isfinite(R3[s])] for s in ts])
    m = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.05, max_leaf_nodes=12, min_samples_leaf=150, class_weight="balanced")
    return m.fit(Xs, ys)


start = 60
stats = []
for t in range(start + 40, T - 3, 3):
    tr = [s for s in range(start, t - 3) if ok(s).sum() > 50]
    if len(tr) < 30:
        continue
    m = fit(tr)
    mk = ok(t) & np.isfinite(R3[t])
    if mk.sum() < 50:
        continue
    p = m.predict_proba(X[t][mk])[:, 1]
    o = np.argsort(-p)[:10]
    y, r, d = Y[t][mk], R3[t][mk], DN[t][mk]
    stats.append((y[o].mean(), y.mean(), d[o].mean(), d.mean(), r[o].mean(), r.mean(), (r[o] > 0).mean()))
S = np.array(stats) if stats else np.zeros((1, 7))
last = T - 1
m = fit([s for s in range(start, last - 3) if ok(s).sum() > 50])
mk = ok(last)
idx = np.where(mk)[0]
p = m.predict_proba(X[last][mk])[:, 1]
order = np.argsort(-p)
top = []
for k in order[:25]:
    j = idx[k]; c = codes[j]
    r5 = F["r5"][last, j]
    kind = "反彈" if r5 < -0.08 else "突破" if F["hi20"][last, j] > -0.02 else "蓄勢"
    top.append({"c": c, "n": K[c][0], "p": round(float(p[k]), 3), "close": round(float(C[last, j]), 2),
                "r5": round(float(r5) * 100, 1), "vr": round(float(F["vr1"][last, j]), 2), "kind": kind,
                "earn": bool(E[last, j]), "trig": round(float(C[last, j]) * 1.02, 2),
                "stop": round(float(min(C[last, j] * 0.96, np.nanmin(L[last - 2:last + 1, j]))), 2)})
out = {"built": time.strftime("%Y-%m-%d %H:%M"), "asof": days[last],
       "bt": {"n": len(stats), "up6_top": round(float(S[:, 0].mean()), 3), "up6_all": round(float(S[:, 1].mean()), 3),
              "crash_top": round(float(S[:, 2].mean()), 3), "crash_all": round(float(S[:, 3].mean()), 3),
              "ret_top": round(float(S[:, 4].mean()) * 100, 2), "ret_all": round(float(S[:, 5].mean()) * 100, 2),
              "upratio": round(float(S[:, 6].mean()), 3)},
       "p": {codes[idx[k]]: round(float(p[k]), 3) for k in order}, "top": top}
with open(dst, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("surge_us ok", out["asof"], out["bt"], f"{time.time() - t0:.0f}s")
