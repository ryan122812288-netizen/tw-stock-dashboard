"""盤中 K 線預測：看「今天開盤到現在」的 5 分鐘 K 線，找過去最像的走法，推算今天剩下的時間會怎麼走。

做法（相似型態）：
  1. 建資料庫：抓最近 60 個交易日、每檔股票每天的 5 分鐘 K 線（美股約 220 檔、台股成交值大的約 250 檔），
     每一天存成「從開盤起算的漲跌路徑」，再除以那檔股票平常一天的波動（ATR），讓大型股和小型股可以互相比較。
  2. 盤中預測：拿今天到現在的路徑，跟資料庫裡所有「同一時間點」的路徑比，挑最像的 80 天，
     看它們之後怎麼走，算出今天剩下每 5 分鐘的中間值和 50% 區間。
  3. 回測：最近 8 天每檔股票、每個時間點都用「當天以前」的資料庫預測，跟實際走法比，照實寫進結果。

用法：
  python ai/ipath.py build <輸出資料夾>         # 建資料庫＋回測（每天收盤後跑）
被 scripts/us_intraday.py、scripts/intraday.py 匯入，用 predict() 做盤中預測。
"""
import glob, io, json, math, os, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import numpy as np

NB = {"us": 78, "tw": 54}           # 一天幾根 5 分 K：美股 09:30–16:00、台股 09:00–13:30
TZ = {"us": ZoneInfo("America/New_York"), "tw": ZoneInfo("Asia/Taipei")}
OPEN = {"us": (9, 30), "tw": (9, 0)}
KNN = 80
UA = {"User-Agent": "Mozilla/5.0"}


def http_json(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            time.sleep(1 + i)
    return None


def day_bars(R, market):
    """Yahoo chart 結果 → {日期: (n,5) 陣列 [o,h,l,c,v]}，只留正常盤、對齊到 5 分鐘格子。"""
    ts = R.get("timestamp") or []
    q = R["indicators"]["quote"][0]
    oh, om = OPEN[market]
    out = {}
    for i, t in enumerate(ts):
        o, h, l, c, v = (q.get(k, [None] * len(ts))[i] for k in ("open", "high", "low", "close", "volume"))
        if c is None or o is None:
            continue
        dt = datetime.fromtimestamp(t, TZ[market])
        k = ((dt.hour * 60 + dt.minute) - (oh * 60 + om)) // 5
        if not 0 <= k < NB[market]:
            continue
        d = dt.strftime("%Y-%m-%d")
        a = out.setdefault(d, np.full((NB[market], 5), np.nan))
        a[k] = [o, h or c, l or c, c, v or 0]
    return out


def fetch(sym, market, rng="60d"):
    r = http_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=5m&includePrePost=false")
    try:
        R = r["chart"]["result"][0]
        return day_bars(R, market), R["meta"].get("chartPreviousClose")
    except Exception:  # noqa: BLE001
        return None, None


def ffill(a):
    """缺的 5 分 K（沒成交）用前一根收盤補。"""
    a = a.copy()
    for k in range(len(a)):
        if not np.isfinite(a[k, 3]):
            if k == 0:
                return None
            a[k] = [a[k - 1, 3]] * 4 + [0]
    return a


def build_lib(series, market):
    """series: {sym: {date: bars}} → 資料庫（路徑除以 ATR）"""
    n = NB[market]
    Z, HI, LO, META = [], [], [], []
    for sym, days in series.items():
        ds = sorted(days)
        rngs = []
        prev_c = None
        for d in ds:
            a = days[d]
            ok = np.isfinite(a[:, 3]).sum()
            if ok < n * 0.85:
                prev_c = None
                continue
            a = ffill(a)
            if a is None:
                prev_c = None
                continue
            o = a[0, 0]
            rng = (np.nanmax(a[:, 1]) - np.nanmin(a[:, 2])) / o
            atr = np.mean(rngs[-14:]) if len(rngs) >= 5 else None
            rngs.append(rng)
            if atr and atr > 0.002 and prev_c:
                r = np.log(a[:, 3] / o)
                Z.append(r / atr)
                HI.append(np.log(a[:, 1] / o) / atr)
                LO.append(np.log(a[:, 2] / o) / atr)
                META.append((sym, d, float(atr), float(np.log(o / prev_c) / atr)))
            prev_c = a[-1, 3]
    return {"Z": np.array(Z, dtype=np.float32), "HI": np.array(HI, dtype=np.float32), "LO": np.array(LO, dtype=np.float32),
            "sym": np.array([m[0] for m in META]), "date": np.array([m[1] for m in META]),
            "atr": np.array([m[2] for m in META], dtype=np.float32), "gap": np.array([m[3] for m in META], dtype=np.float32)}


def predict(lib, path_z, gap_z, k, exclude_date=None, exclude_sym=None, knn=KNN):
    """path_z：今天前 k 根的路徑（已除以 ATR）。回傳之後每一根的 25/50/75 分位（ATR 單位，從開盤算），
    還有剩下時間的最高、最低。"""
    Z = lib["Z"]
    mask = np.ones(len(Z), bool)
    if exclude_date is not None:
        mask &= lib["date"] < exclude_date
    if exclude_sym is not None:
        mask &= ~((lib["sym"] == exclude_sym) & (lib["date"] == exclude_date))
    idx = np.where(mask)[0]
    if len(idx) < knn * 2:
        return None
    w = np.linspace(0.4, 1.6, k)  # 越接近現在的 K 棒越重要
    d = (((Z[idx, :k] - path_z[None, :k]) ** 2) * w).sum(1) / w.sum()
    d += 0.5 * (lib["gap"][idx] - gap_z) ** 2
    nn = idx[np.argsort(d)[:knn]]
    now = path_z[k - 1]
    cont = Z[nn, k - 1:] - Z[nn, k - 1:k] + now  # 之後的路徑，接在現在的位置上
    q25, q50, q75 = np.percentile(cont, [25, 50, 75], axis=0)
    rest_hi = np.max(lib["HI"][nn, k:] - Z[nn, k - 1:k], axis=1) + now if k < Z.shape[1] else np.full(len(nn), now)
    rest_lo = np.min(lib["LO"][nn, k:] - Z[nn, k - 1:k], axis=1) + now if k < Z.shape[1] else np.full(len(nn), now)
    up = float((cont[:, -1] > now).mean())
    return {"q25": q25, "q50": q50, "q75": q75, "hi": float(np.median(rest_hi)), "lo": float(np.median(rest_lo)), "pUp": up,
            "dist": float(np.median(d[np.argsort(d)[:knn]]))}


def backtest(lib, market, test_dates):
    n = NB[market]
    ks = [6, 12, 24, 36, 48, 60] if market == "us" else [6, 12, 24, 36, 45]
    rows = {k: [] for k in ks}
    for td in test_dates:
        ii = np.where(lib["date"] == td)[0]
        for i in ii:
            for k in ks:
                p = predict(lib, lib["Z"][i], lib["gap"][i], k, exclude_date=td)
                if p is None:
                    continue
                now = lib["Z"][i, k - 1]
                act = lib["Z"][i, -1] - now
                pred = p["q50"][-1] - now
                act_hi = lib["HI"][i, k:].max() - now
                act_lo = lib["LO"][i, k:].min() - now
                mom = now - lib["Z"][i, max(0, k - 7)]  # 最近 30 分鐘的方向
                rows[k].append((pred, act, p["q25"][-1] - now, p["q75"][-1] - now, p["pUp"], act_hi, act_lo, p["hi"] - now, p["lo"] - now, mom,
                                float(lib["atr"][i])))
    out = {}
    for k, R in rows.items():
        if len(R) < 50:
            continue
        A = np.array(R)
        pred, act, q25, q75, pu, ahi, alo, phi, plo, mom, atr = A.T
        big = np.abs(pu - 0.5) >= 0.15
        out[str(k)] = {
            "n": len(A), "min": k * 5,
            "dir": round(float(((pred > 0) == (act > 0)).mean()), 3),
            "dir_conf": round(float(((pu[big] > 0.5) == (act[big] > 0)).mean()), 3) if big.sum() > 30 else None,
            "n_conf": int(big.sum()),
            "base": round(float(max((act > 0).mean(), 1 - (act > 0).mean())), 3),
            "mom": round(float(((mom > 0) == (act > 0)).mean()), 3),
            "ic": round(float(np.corrcoef(pred, act)[0, 1]), 3),
            "cover50": round(float(((act >= q25) & (act <= q75)).mean()), 3),
            "hi_ic": round(float(np.corrcoef(phi, ahi)[0, 1]), 3), "lo_ic": round(float(np.corrcoef(plo, alo)[0, 1]), 3),
            # 換成 %：平均誤差（中間值 vs 實際收盤）、什麼都不猜（假設不動）的誤差
            "mae": round(float(np.mean(np.abs(pred - act) * atr)) * 100, 2), "mae0": round(float(np.mean(np.abs(act) * atr)) * 100, 2),
            "hi_mae": round(float(np.mean(np.abs(phi - ahi) * atr)) * 100, 2), "lo_mae": round(float(np.mean(np.abs(plo - alo) * atr)) * 100, 2),
        }
    return out


BUCKETS = {"us": [("開盤 30 分鐘（22:30–23:00）", 0, 6), ("上午（23:00–01:00）", 6, 30), ("午盤（01:00–03:00）", 30, 54), ("尾盤最後 2 小時（03:00–05:00）", 54, 78)],
           "tw": [("開盤 30 分鐘（9:00–9:30）", 0, 6), ("早盤（9:30–11:00）", 6, 24), ("午盤（11:00–12:30）", 24, 42), ("尾盤（12:30–13:30）", 42, 54)]}


def pre_forecast(lib, market):
    """開盤前：每檔用「自己最近 50 天」每個時間點的中間值，畫整天的參考走法（% 從開盤算），
    再統計這檔過去 60 天「最高點、最低點最常出現在哪個時段」。"""
    out = {}
    syms = sorted(set(lib["sym"].tolist()))
    n = NB[market]
    for s in syms:
        ii = np.where(lib["sym"] == s)[0]
        if len(ii) < 10:
            continue
        atr = float(lib["atr"][ii[-1]])
        Zs = lib["Z"][ii[-50:]]  # 這檔自己最近 50 天的走法（除以 ATR）
        q25, q50, q75 = np.percentile(Zs, [25, 50, 75], axis=0)
        p = {"q25": q25, "q50": q50, "q75": q75}
        pct = lambda z: [round(float((math.exp(v * atr) - 1) * 100), 2) for v in z]
        hk = np.argmax(lib["HI"][ii], axis=1)
        lk = np.argmin(lib["LO"][ii], axis=1)
        bt = []
        for name, a, b in BUCKETS[market]:
            bt.append([name, round(float(((hk >= a) & (hk < b)).mean()), 2), round(float(((lk >= a) & (lk < b)).mean()), 2)])
        oc = np.exp((lib["Z"][ii, -1]) * lib["atr"][ii]) - 1
        q10, q90 = np.percentile(Zs, [10, 90], axis=0)
        dh = (np.exp(np.max(lib["HI"][ii[-50:]], axis=1) * lib["atr"][ii[-50:]]) - 1) * 100   # 每天從開盤算的最高（%）
        dl = (np.exp(np.min(lib["LO"][ii[-50:]], axis=1) * lib["atr"][ii[-50:]]) - 1) * 100
        out[s] = {"m": pct(p["q50"]), "a": pct(p["q25"]), "b": pct(p["q75"]), "c": pct(q10), "d": pct(q90), "atr": round(atr * 100, 2), "tb": bt,
                  "hx": [round(float(np.percentile(dh, k)), 2) for k in (50, 80, 95)], "lx": [round(float(np.percentile(dl, k)), 2) for k in (50, 20, 5)],
                  "up": round(float((oc > 0).mean()), 2), "n": int(len(ii))}
    return out


def universe(repo):
    us = json.load(open(os.path.join(repo, "data", "us.json"))).get("all") or {}
    us_syms = [s for s in us if not s.startswith("^")]
    for s in ("SPY", "QQQ"):
        if s not in us_syms:
            us_syms.append(s)
    fs = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-20:]
    amt = {}
    for f in fs:
        for c, r in json.load(open(f)).items():
            if len(c) == 4 and not c.startswith("00") and len(r) > 6 and r[6]:
                amt[c] = amt.get(c, 0) + r[6]
    tw = [c for c, _ in sorted(amt.items(), key=lambda x: -x[1])[:500]]  # 成交值前 500 大（幾乎涵蓋所有能當沖的台股）
    try:
        cfg = json.load(open(os.path.join(repo, "config.json")))
        for c in cfg.get("watch") or []:
            if c not in tw:
                tw.append(c)
    except Exception:  # noqa: BLE001
        pass
    for c in ("0050", "0056", "00878", "00631L", "00632R"):
        tw.append(c)
    return us_syms, tw


def tw_symbol_map(repo):
    """上市用 .TW、上櫃用 .TWO：看 data.json 裡的市場別，沒有就兩個都試。"""
    m = {}
    try:
        D = json.load(open(os.path.join(repo, "data", "data.json")))
        for c, s in (D.get("stocks") or {}).items():
            if isinstance(s, dict) and s.get("m") in ("otc", "tpex", "上櫃"):
                m[c] = c + ".TWO"
    except Exception:  # noqa: BLE001
        pass
    return m


def main_build(repo, outdir):
    t0 = time.time()
    os.makedirs(outdir, exist_ok=True)
    us_syms, tw_codes = universe(repo)
    res = {"built": datetime.now(TZ["tw"]).strftime("%Y-%m-%d %H:%M")}
    tmap = tw_symbol_map(repo)
    for market, syms in (("us", us_syms), ("tw", tw_codes)):
        series = {}
        for s in syms:
            ysym = s if market == "us" else tmap.get(s, s + ".TW")
            days, _ = fetch(ysym, market)
            if (not days) and market == "tw":
                ysym = s + ".TWO"
                days, _ = fetch(ysym, market)
            if days:
                series[s] = days
            time.sleep(0.08)
        lib = build_lib(series, market)
        np.savez_compressed(os.path.join(outdir, f"lib_{market}.npz"), **lib)
        dates = sorted(set(lib["date"].tolist()))
        bt = backtest(lib, market, dates[-8:]) if len(dates) > 20 else {}
        try:
            with open(os.path.join(outdir, f"pre_{market}.json"), "w", encoding="utf-8") as fh:
                json.dump({"built": res["built"], "s": pre_forecast(lib, market)}, fh, ensure_ascii=False, separators=(",", ":"))
        except Exception as e:  # noqa: BLE001
            print("pre forecast fail", market, e)
        res[market] = {"syms": len(series), "samples": int(len(lib["Z"])), "days": len(dates), "from": dates[0] if dates else None,
                       "to": dates[-1] if dates else None, "bt": bt}
        print(market, res[market]["syms"], res[market]["samples"], json.dumps(bt, ensure_ascii=False), f"{time.time() - t0:.0f}s", flush=True)
    with open(os.path.join(outdir, "ipath_bt.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    return res


# ---------- 盤中使用 ----------
_LIB, _LIB_NEXT = {}, {}


def load_lib(market, url_base="https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ipath/"):
    if _LIB.get(market) is not None:
        return _LIB[market]
    if time.time() < _LIB_NEXT.get(market, 0):   # 剛失敗過，等 3 分鐘再試（不能失敗一次就整班都沒有）
        return None
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url_base + f"lib_{market}.npz", headers=UA), timeout=150) as r:
                z = np.load(io.BytesIO(r.read()))
                _LIB[market] = {k: z[k] for k in z.files}
                return _LIB[market]
        except Exception as e:  # noqa: BLE001
            print("ipath lib load failed", market, i, e, flush=True)
            time.sleep(4 * (i + 1))
    _LIB_NEXT[market] = time.time() + 180
    return None


def live_forecast(market, bars, prev_close, sym=None, today=None):
    """bars：今天到現在的 5 分 K（n,5），prev_close：昨收。回傳給網頁用的預測（價格）。"""
    lib = load_lib(market)
    if lib is None or bars is None:
        return None
    k = int(np.isfinite(bars[:, 3]).sum())
    if k < 2:
        return None
    b = ffill(bars[:k])
    if b is None:
        return None
    o = b[0, 0]
    ii = np.where(lib["sym"] == sym)[0] if sym else []
    atr = float(lib["atr"][ii[-1]]) if len(ii) else float(np.median(lib["atr"]))
    pz = np.log(b[:, 3] / o) / atr
    gz = float(np.log(o / prev_close) / atr) if prev_close else 0.0
    dg = 2 if o >= 1 else 4
    if k >= NB[market]:  # 已經收盤：只回今天實際的 K 線
        return {"k": k, "o": round(float(o), dg), "done": True, "bars": [[round(float(x), dg) for x in r[:4]] for r in b]}
    p = predict(lib, pz, gz, k, exclude_date=today)
    if p is None:
        return None
    toP = lambda z: [round(float(o * math.exp(v * atr)), dg) for v in z]
    return {"k": k, "o": round(float(o), dg), "m": toP(p["q50"][1:]), "a": toP(p["q25"][1:]), "b": toP(p["q75"][1:]),
            "hi": toP([p["hi"]])[0], "lo": toP([p["lo"]])[0], "pUp": round(p["pUp"], 2),
            "bars": [[round(float(x), dg) for x in r[:4]] for r in b]}


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "build":
        main_build(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), sys.argv[2])
