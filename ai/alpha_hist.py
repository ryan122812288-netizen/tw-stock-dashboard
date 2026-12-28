"""下載長期日 K（約 10 年，含除權息調整）給 5／10 天方向模型用。
台股：最近成交值最大的約 900 檔（上市 .TW、上櫃 .TWO）；美股：網站美股名單（約 600 檔）；
指數：加權、櫃買、標普、那斯達克、費半、VIX（盡量長）。
輸出：<out>/hist_tw.npz、hist_us.npz、idx.json
用法：python ai/alpha_hist.py <repo> <outdir> [年數]
"""
import glob, json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}


def chart(sym, rng):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?" + ("period1=0&period2=" + str(int(time.time())) if rng == "max" else f"range={rng}") + "&interval=1d&events=div%7Csplit"
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                j = json.load(r)
            res = j["chart"]["result"][0]
            ts = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            adj = (res["indicators"].get("adjclose") or [{}])[0].get("adjclose") or q["close"]
            off = res.get("meta", {}).get("gmtoffset", 0)
            rows = []
            for i, t in enumerate(ts):
                c, a = q["close"][i], adj[i]
                if c is None or a is None or not c:
                    continue
                f = a / c
                o, h, l = q["open"][i] or c, q["high"][i] or c, q["low"][i] or c
                rows.append([int(time.strftime("%Y%m%d", time.gmtime(t + off))), o * f, h * f, l * f, a, (q["volume"][i] or 0)])
            # 還沒收盤的「今天」只有半天資料，不能當成一根完整日 K
            loc = time.gmtime(time.time() + off)
            end = {28800: 14 * 60, -18000: 16 * 60 + 10, -14400: 16 * 60 + 10}.get(off)
            if rows and end and rows[-1][0] == int(time.strftime("%Y%m%d", loc)) and loc.tm_hour * 60 + loc.tm_min < end:
                rows.pop()
            return rows
        except Exception:  # noqa: BLE001
            time.sleep(1.5 * (k + 1))
    return None


def fetch_all(syms, rng, workers=6):
    out = {}
    with ThreadPoolExecutor(workers) as ex:
        for s, rows in zip(syms, ex.map(lambda s: chart(s, rng), syms)):
            if rows and len(rows) > 60:
                out[s] = rows
    return out


def fix_volume(D, repo):
    """Yahoo 台股最近一兩天（偶爾整天）的成交量常常是 0，會讓所有「量能」都算錯。
    有交易所日資料（kcache，單位張）的日子用交易所的；整個市場都缺的日子用那檔前 20 天平均代替（等於當作量能正常）。"""
    n = {"補整天": 0, "交易所": 0, "補平均": 0}
    # Yahoo 常常隔一兩天才有台股最新的日 K：缺的日子直接用交易所資料接上（最新價不需要除權息調整），不然會拿舊價格當今天算
    for f in sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-10:]:
        d = int(os.path.basename(f)[:8])
        K = json.load(open(f, encoding="utf-8"))
        for c, rows in D.items():
            r = K.get(c)
            if r and r[3] and rows and rows[-1][0] < d:
                q = r[3]
                rows.append([d, r[0] or q, r[1] or q, r[2] or q, q, (r[4] or 0) * 1000])
                n["補整天"] += 1
    for f in sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json"))):
        d = int(os.path.basename(f)[:8])
        K = json.load(open(f, encoding="utf-8"))
        for c, rows in D.items():
            r = K.get(c)
            if r and r[4]:
                for x in reversed(rows[-260:]):
                    if x[0] <= d:
                        if x[0] == d and x[5] < r[4] * 1000 * .5:
                            x[5] = r[4] * 1000
                            n["交易所"] += 1
                        break
    tot, low = {}, {}
    for rows in D.values():
        for i in range(20, len(rows)):
            m = sum(z[5] for z in rows[i - 20:i]) / 20
            tot[rows[i][0]] = tot.get(rows[i][0], 0) + 1
            low[rows[i][0]] = low.get(rows[i][0], 0) + (rows[i][5] < m * .02)
    bad = {d for d in tot if tot[d] >= 50 and low[d] / tot[d] > .5}
    for rows in D.values():
        for i in range(20, len(rows)):
            if rows[i][0] in bad and rows[i][5] < 1000:
                rows[i][5] = sum(z[5] for z in rows[i - 20:i]) / 20
                n["補平均"] += 1
    print("  成交量修正", n, "整天缺的日子", len(bad), sorted(bad)[-5:], flush=True)


def to_npz(path, D, names):
    days = sorted({r[0] for rows in D.values() for r in rows})
    di = {d: i for i, d in enumerate(days)}
    codes = list(D)
    A = np.full((5, len(days), len(codes)), np.nan, dtype=np.float32)
    for j, c in enumerate(codes):
        for r in D[c]:
            A[:, di[r[0]], j] = r[1:6]
    np.savez_compressed(path, days=np.array(days), codes=np.array(codes), names=np.array([names.get(c, c) for c in codes]), A=A)
    print("  saved", path, A.shape, flush=True)


if __name__ == "__main__":
    repo, out = sys.argv[1], sys.argv[2]
    yrs = sys.argv[3] if len(sys.argv) > 3 else "10"
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    # 台股名單：最近 20 天平均成交值最大的 900 檔（不含 ETF）
    fs = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-20:]
    amt, nm, otc = {}, {}, set()
    for f in fs:
        for c, r in json.load(open(f, encoding="utf-8")).items():
            if c.startswith("00") or len(c) != 4 or not c.isdigit():
                continue
            amt[c] = amt.get(c, 0) + (r[6] if len(r) > 6 and r[6] else 0)
            nm[c] = r[5]
            if len(r) > 7 and r[7] == 1:
                otc.add(c)
    tw = sorted(amt, key=lambda c: -amt[c])[:900]
    sym = {c + (".TWO" if c in otc else ".TW"): c for c in tw}
    D = fetch_all(list(sym), f"{yrs}y")
    # 少數上市櫃標記錯的，換另一個字尾再試
    miss = [s for s in sym if s not in D]
    alt = {(s[:-4] + ".TW") if s.endswith(".TWO") else (s[:-3] + ".TWO"): sym[s] for s in miss}
    D2 = fetch_all(list(alt), f"{yrs}y")
    TW = {sym[s]: v for s, v in D.items()}
    TW.update({alt[s]: v for s, v in D2.items()})
    print("tw", len(TW), "/", len(tw), f"{time.time() - t0:.0f}s", flush=True)
    fix_volume(TW, repo)
    to_npz(os.path.join(out, "hist_tw.npz"), TW, nm)
    # 美股
    K = json.load(open(os.path.join(repo, "data", "us_k.json"), encoding="utf-8"))
    us = [c for c in K if not c.startswith("^")]
    US = fetch_all([c.replace(".", "-") for c in us], f"{yrs}y")
    US = {c.replace("-", "."): v for c, v in US.items()}
    print("us", len(US), "/", len(us), f"{time.time() - t0:.0f}s", flush=True)
    to_npz(os.path.join(out, "hist_us.npz"), US, {c: (K[c][0] or c) for c in K})
    # 指數（盡量長，用來練大盤方向）
    IDX = fetch_all(["^TWII", "^TWOII", "^GSPC", "^IXIC", "^SOX", "^VIX", "TWD=X", "SPY"], "max", workers=3)
    json.dump({k: [[r[0], r[4]] + r[1:4] for r in v] for k, v in IDX.items()}, open(os.path.join(out, "idx.json"), "w"), separators=(",", ":"))
    print("idx", {k: len(v) for k, v in IDX.items()}, f"{time.time() - t0:.0f}s", flush=True)
