"""融資融券＋借券賣出歷史（上市＋上櫃，每天）。資料當晚 9 點後才公布，模型一律晚一天才用。
存在 chips 分支：chip_<年>.npz（days, codes, N[8, 天, 檔]）：融資餘額、融資買進、融資賣出、融券餘額、融資限額、資券互抵、借券賣出餘額、當日借券賣出（都是張）。
用法：python -u ai/chip_hist.py <資料夾> [最多跑幾分鐘]"""
import glob, json, os, subprocess, sys, time
from datetime import datetime
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flow_hist as F
START, K = "20200102", 8


def rows(url, d, gap):
    try:
        j = json.loads(F.get(url, gap))
        if str(j.get("date")) != d:
            return []
        t = [x for x in (j.get("tables") or [j]) if len(x.get("data") or []) > 100]
        return t[-1]["data"] if t else []
    except Exception:  # noqa: BLE001
        return []


def day(d):
    s = f"{d[:4]}/{d[4:6]}/{d[6:]}"
    M = {}
    a = rows(f"https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date={d}&selectType=ALL&response=json", d, 3)
    b = rows(f"https://www.tpex.org.tw/www/zh-tw/margin/balance?date={s}&response=json", d, 1.5)
    if len(a) < 500 or len(b) < 300:
        return None
    for x, ix in [(x, (6, 2, 3, 12, 7, 14)) for x in a] + [(x, (6, 3, 4, 14, 9, 18)) for x in b]:
        c = str(x[0]).strip()
        if F.is_code(c):
            M[c] = [F.num(x[i]) for i in ix] + [np.nan, np.nan]
    for x in rows(f"https://www.twse.com.tw/rwd/zh/marginTrading/TWT93U?date={d}&response=json", d, 3) + rows(f"https://www.tpex.org.tw/www/zh-tw/margin/sbl?date={s}&response=json", d, 1.5):
        c = str(x[0]).strip()
        if F.is_code(c):
            M.setdefault(c, [np.nan] * K)[6:8] = [F.num(x[12]) / 1e3, F.num(x[9]) / 1e3]
    return M


def main():
    d, mins = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 200
    os.makedirs(d, exist_ok=True)
    t0 = time.time(); Y = {}; dirty = set()
    for f in glob.glob(os.path.join(d, "chip_*.npz")):
        z = np.load(f); cs = z["codes"].tolist(); N = z["N"]
        Y[f[-8:-4]] = {str(x): {c: N[:, i, j].tolist() for j, c in enumerate(cs) if not np.isnan(N[:, i, j]).all()} for i, x in enumerate(z["days"].tolist())}

    def save():
        for y in dirty:
            D = Y[y]; days = sorted(D); codes = sorted({c for v in D.values() for c in v}); ix = {c: i for i, c in enumerate(codes)}
            N = np.full((K, len(days), len(codes)), np.nan, np.float32)
            for i, x in enumerate(days):
                for c, v in D[x].items():
                    N[:, i, ix[c]] = v
            np.savez_compressed(os.path.join(d, f"chip_{y}.npz"), days=np.array(days), codes=np.array(codes), N=np.round(N, 1))
        dirty.clear()
        if not F.TOKEN:
            return
        subprocess.run(["rm", "-rf", os.path.join(d, ".git")])
        g = lambda *a: subprocess.run(["git", "-C", d, *a], capture_output=True, text=True)
        g("init", "-q", "-b", "chips"); g("add", "."); g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "融資融券借券歷史")
        r = g("push", "-q", "-f", f"https://x-access-token:{F.TOKEN}@github.com/{F.REPO}.git", "chips:chips")
        print("push", "ok" if r.returncode == 0 else r.stderr.replace(F.TOKEN, "***")[-200:], flush=True)
        subprocess.run(["rm", "-rf", os.path.join(d, ".git")])

    now = datetime.now(F.TWT); today = now.strftime("%Y%m%d")
    todo = [x for x in reversed(F.trading_days()) if x >= START and x not in Y.get(x[:4], {}) and not (x == today and now.hour < 21)]
    print("待補", len(todo), flush=True)
    last, bad, got = time.time(), 0, 0
    for i, x in enumerate(todo):
        if time.time() - t0 > mins * 60:
            print("時間到"); break
        v = day(x)
        if v:
            Y.setdefault(x[:4], {})[x] = v; dirty.add(x[:4]); got += 1; bad = 0
        else:
            bad += 1; print("  沒抓到", x, flush=True)
            if bad >= 10:
                print("連續失敗，先停"); break
            time.sleep(10)
        if time.time() - last > 1200:
            last = time.time(); save(); print(f"  進度 {i + 1}/{len(todo)} 到 {x} {time.time() - t0:.0f}s", flush=True)
    if dirty:
        save()
    print("完成", got, {k: len(v) for k, v in sorted(Y.items())}, flush=True)


if __name__ == "__main__":
    main()
