"""量化排名模型：用全市場日 K（data/kcache）學「哪些股票接下來比較強」。

三個目標：
  gapn：隔天開盤跳空（隔日沖用）
  x1  ：隔天收盤比大盤強弱
  x5  ：5 天比大盤強弱
做法：每天把 30 個 K 線／量能特徵在全市場排名，用「只用過去資料」的滾動方式訓練（嶺迴歸與梯度提升樹兩種），
在最近的交易日上做回測，算 IC（預測排名和實際排名的相關）、前 10% 與後 10% 的實際報酬。
回測顯著（t ≥ 2）才標記 ok=True，網站和 AI 分析師才會把它當有效訊號；否則只當參考。
用法：python3 rank.py <repo> <輸出 rank.json>
"""
import json, os, sys, glob, time
import numpy as np

repo, dst = sys.argv[1], sys.argv[2]
t0 = time.time()
fs = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))
days = [os.path.basename(f)[:8] for f in fs]
# 把資料切成「連續交易日」的幾段；段與段之間塞 30 天空白，跨缺口的特徵和標籤都會變成缺值，不會算錯
_TH = sorted(json.load(open(os.path.join(repo, "data", "taiex_hist.json"), encoding="utf-8")))
_pos = {d: i for i, d in enumerate(_TH)}
segs, cur = [], []
for f, d in zip(fs, days):
    if cur and not (d in _pos and cur[-1][1] in _pos and _pos[d] - _pos[cur[-1][1]] == 1):
        segs.append(cur)
        cur = []
    cur.append((f, d))
if cur:
    segs.append(cur)
segs = [g for g in segs if len(g) >= 30]
PAD = 30
fs, days, padmask = [], [], []
for i, g in enumerate(segs):
    if i:
        fs += [None] * PAD
        days += [""] * PAD
        padmask += [True] * PAD
    fs += [x[0] for x in g]
    days += [x[1] for x in g]
    padmask += [False] * len(g)
padmask = np.array(padmask)
print("rank: 連續資料段", [(g[0][1], g[-1][1], len(g)) for g in segs])
raw = [json.load(open(f, encoding="utf-8")) if f else {} for f in fs]
codes = sorted(set().union(*[set(r) for r in raw]))
ci = {c: i for i, c in enumerate(codes)}
T, N = len(days), len(codes)
O, H, L, C, V, A = (np.full((T, N), np.nan) for _ in range(6))
names = {}
for t, r in enumerate(raw):
    for c, x in r.items():
        j = ci[c]
        O[t, j], H[t, j], L[t, j], C[t, j], V[t, j] = x[0], x[1], x[2], x[3], x[4]
        A[t, j] = x[6] if len(x) > 6 and x[6] is not None else np.nan
        names[c] = x[5] if len(x) > 5 else c
TH = json.load(open(os.path.join(repo, "data", "taiex_hist.json"), encoding="utf-8"))
ix = np.array([TH.get(d, np.nan) if d else np.nan for d in days], float)
print("rank: days", T, "stocks", N)


def roll(x, n, f):
    out = np.full_like(x, np.nan)
    for t in range(n - 1, len(x)):
        with np.errstate(all="ignore"):
            out[t] = f(x[t - n + 1:t + 1], axis=0)
    return out


with np.errstate(all="ignore"):
    lr = np.vstack([np.full((1, N), np.nan), np.log(C[1:] / C[:-1])])
    mr = np.r_[np.nan, np.log(ix[1:] / ix[:-1])][:, None]
    ret = lambda k: np.vstack([np.full((k, N), np.nan), C[k:] / C[:-k] - 1])
    mret = lambda k: np.r_[np.full(k, np.nan), ix[k:] / ix[:-k] - 1][:, None]
    F = {}
    for k in (1, 3, 5, 10, 20):
        F[f"x{k}"] = ret(k) - mret(k)
    for k in (5, 10, 20):
        F[f"ma{k}"] = C / roll(C, k, np.nanmean) - 1
    hh, ll = roll(H, 20, np.nanmax), roll(L, 20, np.nanmin)
    F["pos20"] = (C - ll) / (hh - ll + 1e-9)
    av = roll(V, 20, np.nanmean)
    F["vr1"] = V / (av + 1e-9)
    F["vr5"] = roll(V, 5, np.nanmean) / (av + 1e-9)
    F["amt"] = np.log(roll(A, 20, np.nanmean) + 1e-3)
    F["vol20"] = roll(lr, 20, np.nanstd)
    rng = H - L + 1e-9
    F["body"] = (C - O) / rng
    F["ush"] = (H - np.maximum(O, C)) / rng
    F["lsh"] = (np.minimum(O, C) - L) / rng
    F["gap"] = np.vstack([np.full((1, N), np.nan), O[1:] / C[:-1] - 1])
    F["close_hi"] = C / H - 1
    F["mx5"] = roll(lr, 5, np.nanmax)
    F["mn5"] = roll(lr, 5, np.nanmin)
    up, dn = np.where(lr > 0, lr, 0), np.where(lr < 0, -lr, 0)
    F["rsi"] = roll(up, 14, np.nanmean) / (roll(up, 14, np.nanmean) + roll(dn, 14, np.nanmean) + 1e-9)
    F["beta"] = roll(lr * mr, 20, np.nanmean) / (np.nanvar(mr) + 1e-9)
    F["amt_chg"] = np.log((A + 1e-3) / (roll(A, 20, np.nanmean) + 1e-3))
    Y = {"gapn": np.vstack([O[1:] / C[:-1] - 1, np.full((1, N), np.nan)])}
    for k in (1, 5):
        Y[f"x{k}"] = np.vstack([C[k:] / C[:-k] - 1, np.full((k, N), np.nan)]) - np.r_[ix[k:] / ix[:-k] - 1, np.full(k, np.nan)][:, None]
bad_f = np.array([padmask[max(0, t - 25):t + 1].any() for t in range(T)])
bad_y = np.array([padmask[t:min(T, t + 6)].any() for t in range(T)])
for k in F:
    F[k][bad_f] = np.nan
for k in Y:
    Y[k][bad_y] = np.nan
FN = list(F)
liq = F["amt"] > np.log(0.3)  # 20 日均成交額 0.3 億以上才算


def xs_rank(x):
    out = np.full_like(x, np.nan)
    for t in range(T):
        m = np.isfinite(x[t])
        n = int(m.sum())
        if n > 10:
            out[t, m] = (np.argsort(np.argsort(x[t, m])) + 0.5) / n - 0.5
    return out


R = np.stack([xs_rank(F[n]) for n in FN], -1)


def spearman(a, b):
    ra, rb = np.argsort(np.argsort(a)), np.argsort(np.argsort(b))
    return float(np.corrcoef(ra, rb)[0, 1])


def models():
    from sklearn.linear_model import Ridge
    from sklearn.ensemble import HistGradientBoostingRegressor
    return {"ridge": lambda: Ridge(alpha=10.0),
            "gbm": lambda: HistGradientBoostingRegressor(max_iter=100, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=300)}


WARM, TRAIN_WIN, TEST_MAX = 21, 160, 120


def dataset(lab, ts):
    y = Y[lab]
    X = R[ts].reshape(-1, len(FN))
    yy = y[ts].reshape(-1)
    m = liq[ts].reshape(-1) & np.isfinite(yy) & np.isfinite(X).all(1)
    yy = yy[m]
    if len(yy):
        lo, hi = np.percentile(yy, [1, 99])
        yy = np.clip(yy, lo, hi)
    return X[m], yy


def evaluate(lab, h, mk):
    y = Y[lab]
    test = [t for t in range(WARM + 15 + h, T) if np.isfinite(y[t]).sum() > 100][-TEST_MAX:]
    ics, top, bot, hit = [], [], [], []
    for t in test[::max(1, h if h > 1 else 1)]:
        tr = list(range(max(WARM, t - h - TRAIN_WIN), t - h))  # 標籤在 t 之前就已知
        if len(tr) < 10:
            continue
        Xtr, ytr = dataset(lab, tr)
        m = liq[t] & np.isfinite(R[t]).all(1) & np.isfinite(y[t])
        if m.sum() < 150 or len(ytr) < 2000:
            continue
        md = mk()
        md.fit(Xtr, ytr)
        p = md.predict(R[t][m])
        a = y[t][m]
        ics.append(spearman(p, a))
        q = np.argsort(p)
        k = max(1, len(p) // 10)
        top.append(a[q[-k:]].mean())
        bot.append(a[q[:k]].mean())
        hit.append(float((a[q[-k:]] > np.median(a)).mean()))
    if len(ics) < 5:
        return None
    ics = np.array(ics)
    tstat = ics.mean() / (ics.std() + 1e-9) * np.sqrt(len(ics))
    return {"n": len(ics), "IC": round(float(ics.mean()), 4), "t": round(float(tstat), 2), "top%": round(float(np.mean(top)) * 100, 3),
            "bottom%": round(float(np.mean(bot)) * 100, 3), "top_beat_median": round(float(np.mean(hit)), 3),
            "ok": bool(tstat >= 2.0 and ics.mean() > 0.02 and np.mean(top) > np.mean(bot))}


out = {"built": time.strftime("%Y-%m-%d %H:%M"), "days": int((~padmask).sum()), "segments": [[g[0][1], g[-1][1], len(g)] for g in segs], "from": segs[0][0][1], "to": days[-1], "features": FN, "eval": {}, "s": {}}
H_ = {"gapn": 1, "x1": 1, "x5": 5}
LAB = {"gapn": "隔天開盤跳空（隔日沖）", "x1": "隔天收盤贏大盤", "x5": "5 天贏大盤"}
preds = {}
try:
    MK = models()
except Exception as e:  # noqa: BLE001
    print("! sklearn missing", e)
    MK = {}
last = T - 1
mlast = liq[last] & np.isfinite(R[last]).all(1)
for lab, h in H_.items():
    best, bres = None, None
    for nm, mk in MK.items():
        r = evaluate(lab, h, mk)
        print(f"  {lab} {nm}", r)
        if r and (bres is None or r["IC"] > bres["IC"]):
            best, bres = nm, r
    if not best:
        continue
    bres["model"], bres["label"] = best, LAB[lab]
    out["eval"][lab] = bres
    tr = list(range(max(WARM, T - 1 - h - TRAIN_WIN), T - h))
    Xtr, ytr = dataset(lab, tr)
    md = MK[best]()
    md.fit(Xtr, ytr)
    p = md.predict(R[last][mlast])
    pr = (np.argsort(np.argsort(p)) + 0.5) / len(p)
    # 預期超額報酬：用訓練期「預測分位 → 實際平均」的對照（十分位），比較貼近真實大小
    ptr = md.predict(Xtr)
    qs = np.quantile(ptr, np.linspace(0, 1, 11))
    bins = np.clip(np.searchsorted(qs, ptr, side="right") - 1, 0, 9)
    mean_by = [float(ytr[bins == b].mean()) if (bins == b).any() else 0.0 for b in range(10)]
    pb = np.clip(np.searchsorted(qs, p, side="right") - 1, 0, 9)
    preds[lab] = (pr, np.array([mean_by[b] for b in pb]))
idx = np.where(mlast)[0]
for k, j in enumerate(idx):
    e = []
    for lab in H_:
        if lab in preds:
            e += [round(float(preds[lab][0][k]), 3), round(float(preds[lab][1][k]) * 100, 2)]
        else:
            e += [None, None]
    out["s"][codes[j]] = e
out["cols"] = ["隔日開高排名(0~1)", "隔日跳空預期%", "隔天贏大盤排名", "隔天超額預期%", "5天贏大盤排名", "5天超額預期%"]
# ETF（00 開頭，尤其「反1」反向 ETF）跟大盤反著走，不放進推薦榜，免得大盤看漲卻推反向
isstk = lambda c: not c.startswith("00")
top_gap = sorted(((v[0], c) for c, v in out["s"].items() if v[0] is not None and isstk(c)), reverse=True)[:20]
_lu = {codes[j] for j in range(N) if np.isfinite(C[last, j]) and np.isfinite(C[last - 1, j]) and C[last, j] / C[last - 1, j] - 1 >= 0.095}
out["topGap"] = [[c, names.get(c, c), out["s"][c][0], out["s"][c][1], c in _lu] for _, c in top_gap]
top5 = sorted(((v[4], c) for c, v in out["s"].items() if v[4] is not None and isstk(c)), reverse=True)[:20]
out["top5"] = [[c, names.get(c, c), out["s"][c][4], out["s"][c][5]] for _, c in top5]
os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
with open(dst, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("rank ok", len(out["s"]), "stocks", {k: (v["model"], v["IC"], v["t"], v["ok"]) for k, v in out["eval"].items()}, f"{time.time() - t0:.0f}s")
