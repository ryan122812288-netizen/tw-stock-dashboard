"""K 線相似型態預測（類比法 / k 近鄰）。
做法：把每檔股票「最近 20 天的 K 線形狀 + 量能 + 波動」變成一組數字，
去全市場過去的所有 20 天片段裡找最像的 K 個，看它們之後 1～10 天實際怎麼走，
用這些真實結果的分佈當作預測（上漲機率、中間路徑、25%～75% 區間）。
同時用「只拿當時已知的資料」做滾動回測，算出模型過去的命中率。
"""
import math
import numpy as np

W, HZ = 20, 10


def _feat(c, v, t):
    seg = c[t - W + 1:t + 1]
    r = np.diff(np.log(seg))
    sd = r.std() + 1e-4
    path = np.log(seg / seg[-1]) / (sd * math.sqrt(W))
    vv = v[t - W + 1:t + 1]
    vr = math.log((vv[-5:].mean() + 1) / (vv.mean() + 1))
    return np.concatenate([path, [2.0 * vr, 2.0 * math.log(sd / 0.02)]])


def _summ(F, w):
    """F: (k, HZ) 對數報酬；w: 權重 → 機率、中位數與四分位路徑（%）"""
    w = w / w.sum()
    out = {"pUp": [], "q25": [], "q50": [], "q75": [], "mean": []}
    for h in range(HZ):
        x = F[:, h]
        o = np.argsort(x)
        cw = np.cumsum(w[o])
        q = lambda p: float(x[o][min(len(x) - 1, np.searchsorted(cw, p))])
        out["pUp"].append(round(float((w * (x > 0)).sum()), 3))
        for k, p in (("q25", .25), ("q50", .5), ("q75", .75)):
            out[k].append(round((math.exp(q(p)) - 1) * 100, 2))
        out["mean"].append(round((math.exp(float((w * x).sum())) - 1) * 100, 2))
    return out


def stocks(K, days, ix_by_date, k=80):
    """K: {code: [[MM/DD,o,h,l,c,v],...]}，days: 共用日期（MM/DD，舊→新）"""
    idx = {d: i for i, d in enumerate(days)}
    n = len(days)
    C, V = {}, {}
    for code, rows in K.items():
        c = np.full(n, np.nan)
        v = np.full(n, np.nan)
        for r in rows:
            i = idx.get(r[0])
            if i is not None and r[4]:
                c[i], v[i] = r[4], r[5] or 0
        if np.isnan(c[-1]) or np.isnan(c[-W:]).any():
            continue
        C[code], V[code] = c, v
    ixc = np.array([ix_by_date.get(d, np.nan) for d in days], dtype=float)
    # 片段庫
    feats, outs, exc, meta = [], [], [], []
    for code, c in C.items():
        v = V[code]
        for t in range(W - 1, n - 1):
            if np.isnan(c[t - W + 1:t + 1]).any():
                continue
            f = _feat(c, v, t)
            fw = np.full(HZ, np.nan)
            ex = np.full(HZ, np.nan)
            for h in range(1, HZ + 1):
                if t + h < n and not np.isnan(c[t + h]):
                    fw[h - 1] = math.log(c[t + h] / c[t])
                    if not np.isnan(ixc[t + h]) and not np.isnan(ixc[t]):
                        ex[h - 1] = fw[h - 1] - math.log(ixc[t + h] / ixc[t])
            feats.append(f)
            outs.append(fw)
            exc.append(ex)
            meta.append((code, t))
    feats = np.array(feats)
    outs = np.array(outs)
    exc = np.array(exc)
    tt = np.array([m[1] for m in meta])
    full = ~np.isnan(outs).any(axis=1)
    mu, sd = feats.mean(0), feats.std(0) + 1e-6
    Z = (feats - mu) / sd

    def knn(z, mask):
        cand = np.where(mask)[0]
        d = np.sqrt(((Z[cand] - z) ** 2).sum(1))
        o = np.argsort(d)[:k]
        return cand[o], d[o]

    res = {}
    for code, c in C.items():
        t = n - 1
        z = (_feat(c, V[code], t) - mu) / sd
        sel, d = knn(z, full)
        w = 1 / (d + 0.5)
        s = _summ(outs[sel], w)
        e = _summ(exc[sel], w)
        ex3 = [[meta[i][0], days[meta[i][1]], round((math.exp(outs[i][4]) - 1) * 100, 1), round((math.exp(outs[i][9]) - 1) * 100, 1)] for i in sel[:4]]
        # 「最像的歷史走勢」：前 10 個最像的片段裡，挑整條路徑最接近群體中位數的那一段（真實的走法，有起有落）
        top = sel[:10]
        med = np.median(outs[top], axis=0)
        j = top[int(np.argmin(((outs[top] - med) ** 2).sum(1)))]
        rp = [round((math.exp(x) - 1) * 100, 2) for x in outs[j]]
        res[code] = {"p": s, "x": {"pUp": e["pUp"], "q25": e["q25"], "q50": e["q50"], "q75": e["q75"]}, "sim": round(float(d.mean()), 2), "ex": ex3,
                     "rp": rp, "rs": [meta[j][0], days[meta[j][1]]]}
    # 滾動回測：每個測試日只用「當時已經知道結果」的片段
    hit5 = tot5 = base5 = 0
    hitx = totx = posx = 0
    tests = list(range(max(W + 15, n - 1 - HZ - 14), n - HZ))
    vcodes = sorted(C)[::max(1, len(C) // 300)]
    for tq in tests:
        mask = full & (tt + HZ <= tq)
        if mask.sum() < 500:
            continue
        for code in vcodes:
            c = C[code]
            if np.isnan(c[tq]) or np.isnan(c[tq - W + 1:tq + 1]).any() or np.isnan(c[tq + 5]):
                continue
            z = (_feat(c, V[code], tq) - mu) / sd
            sel, d = knn(z, mask)
            w = 1 / (d + 0.5)
            p5 = float((w * (outs[sel][:, 4] > 0)).sum() / w.sum())
            real = c[tq + 5] > c[tq]
            tot5 += 1
            hit5 += int((p5 > 0.5) == real)
            base5 += int(not real)
            if not np.isnan(ixc[tq + 5]):
                px = float((w * (exc[sel][:, 4] > 0)).sum() / w.sum())
                rx = math.log(c[tq + 5] / c[tq]) - math.log(ixc[tq + 5] / ixc[tq]) > 0
                totx += 1
                hitx += int((px > 0.5) == rx)
                posx += int(rx)
    val = {"n": tot5, "hit5": round(hit5 / tot5, 3) if tot5 else None, "alwaysDown5": round(base5 / tot5, 3) if tot5 else None,
           "nx": totx, "hitX5": round(hitx / totx, 3) if totx else None, "baseX5": round(max(posx, totx - posx) / totx, 3) if totx else None, "lib": int(full.sum()), "days": len(tests)}
    return res, val


def index(closes, dates, k=40):
    c = np.array(closes, dtype=float)
    n = len(c)
    v = np.ones(n)
    feats, outs, ts = [], [], []
    for t in range(W - 1, n - HZ):
        feats.append(_feat(c, v, t))
        outs.append([math.log(c[t + h] / c[t]) for h in range(1, HZ + 1)])
        ts.append(t)
    feats, outs, ts = np.array(feats), np.array(outs), np.array(ts)
    mu, sd = feats.mean(0), feats.std(0) + 1e-6
    Z = (feats - mu) / sd
    z = (_feat(c, v, n - 1) - mu) / sd
    d = np.sqrt(((Z - z) ** 2).sum(1))
    o = np.argsort(d)[:k]
    w = 1 / (d[o] + 0.5)
    s = _summ(outs[o], w)
    ex = [[dates[ts[i]], round((math.exp(outs[i][0]) - 1) * 100, 2), round((math.exp(outs[i][4]) - 1) * 100, 2)] for i in o[:6]]
    hit1 = hit5 = tot = 0
    up1 = up5 = 0
    for j in range(len(ts)):
        tq = ts[j]
        if tq < n - HZ - 250:
            continue
        mask = ts + HZ <= tq
        if mask.sum() < 200:
            continue
        cand = np.where(mask)[0]
        dd = np.sqrt(((Z[cand] - Z[j]) ** 2).sum(1))
        oo = cand[np.argsort(dd)[:k]]
        ww = 1 / (np.sort(dd)[:k] + 0.5)
        p1 = (ww * (outs[oo][:, 0] > 0)).sum() / ww.sum()
        p5 = (ww * (outs[oo][:, 4] > 0)).sum() / ww.sum()
        tot += 1
        hit1 += int((p1 > .5) == (outs[j][0] > 0))
        hit5 += int((p5 > .5) == (outs[j][4] > 0))
        up1 += int(outs[j][0] > 0)
        up5 += int(outs[j][4] > 0)
    val = {"n": tot, "hit1": round(hit1 / tot, 3) if tot else None, "hit5": round(hit5 / tot, 3) if tot else None,
           "base1": round(max(up1, tot - up1) / tot, 3) if tot else None, "base5": round(max(up5, tot - up5) / tot, 3) if tot else None}
    top = o[:10]
    med = np.median(outs[top], axis=0)
    j = top[int(np.argmin(((outs[top] - med) ** 2).sum(1)))]
    return {"p": s, "sim": round(float(d[o].mean()), 2), "ex": ex, "val": val, "rp": [round((math.exp(x) - 1) * 100, 2) for x in outs[j]], "rs": ["TAIEX", dates[ts[j]]]}
