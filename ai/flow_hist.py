"""台股籌碼與基本面歷史：三大法人每日買賣超（上市＋上櫃）、月營收、本益比／殖利率／淨值比（上市，每週一次）。
第一次會從最新的日子往回補到 START（約 2 小時，每 3 秒抓一次，不衝撞證交所），之後每天只補新的。
存在 flow 分支：flow_<年>.npz（days, codes, N[3, 天, 檔]：外資、投信、自營，單位張）、val_<年>.npz（N[3]：本益比、殖利率、淨值比）、rev.json。
用法：python -u ai/flow_hist.py <資料夾> [最多跑幾分鐘]
"""
import glob, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
import numpy as np

START = "20180102"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}
REPO, TOKEN = os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_TOKEN")
TWT = timezone(timedelta(hours=8))
LAST = {}
FAIL, SKIP = {}, {}      # 某網站連續失敗 3 次就先跳過 10 分鐘
DEAD = time.time() + (float(sys.argv[2]) if len(sys.argv) > 2 else 200) * 60 + 90      # 超過時間上限後不再連線


def get(url, gap=3.0, tries=3):
    host = urllib.parse.urlparse(url).netloc
    if time.time() < SKIP.get(host, 0):
        return b""
    for k in range(tries):
        if time.time() > DEAD:
            return b""
        w = LAST.get(host, 0) + gap - time.time()
        if w > 0:
            time.sleep(w)
        LAST[host] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                b, t1 = b"", time.time()          # 對方有時一點一點慢慢給，會卡住整個工作：最多等 60 秒
                while True:
                    c = r.read1(1 << 16)
                    if not c:
                        FAIL[host] = 0
                        return b
                    b += c
                    if time.time() - t1 > 60:
                        raise TimeoutError(url)
        except Exception:  # noqa: BLE001
            time.sleep(8 * (k + 1))
    FAIL[host] = FAIL.get(host, 0) + 1
    if FAIL[host] >= 3:
        SKIP[host], FAIL[host] = time.time() + 600, 0
        print("  連不上，先跳過 10 分鐘", host, flush=True)
    return b""


def num(x):
    try:
        return float(str(x).replace(",", "").strip())
    except ValueError:
        return np.nan


def is_code(c):
    return len(c) == 4 and c.isdigit() and not c.startswith("00")


def trading_days():
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/%5ETWII?period1=1514764800&period2={int(time.time())}&interval=1d", 0.5))
    r = j["chart"]["result"][0]
    off = r["meta"]["gmtoffset"]
    ds = sorted({time.strftime("%Y%m%d", time.gmtime(t + off)) for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c})
    # Yahoo 指數偶爾缺最近一兩天，用網站自己的日 K 日期補
    k = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "kcache", "*.json")
    ds = sorted(set(ds) | {os.path.basename(f)[:8] for f in glob.glob(k)})
    now = datetime.now(TWT)
    if now.hour < 17:   # 今天的法人資料下午才公布
        ds = [d for d in ds if d < now.strftime("%Y%m%d")]
    return [d for d in ds if d >= START]


def inst(d):
    """{代號: (外資, 投信, 自營)} 單位張"""
    out = {}
    try:
        j = json.loads(get(f"https://www.twse.com.tw/rwd/zh/fund/T86?date={d}&selectType=ALLBUT0999&response=json"))
        for x in j.get("data") or []:
            c = x[0].strip()
            if is_code(c):
                out[c] = (num(x[4]) / 1e3, num(x[10]) / 1e3, num(x[11]) / 1e3)
    except Exception:  # noqa: BLE001
        pass
    n1 = len(out)
    try:
        j = json.loads(get(f"https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date={d[:4]}/{d[4:6]}/{d[6:]}&response=json", 1.5))
        if str(j.get("date")) == d:
            for x in j["tables"][0]["data"]:
                c = x[0].strip()
                if is_code(c) and len(x) >= 24:
                    out[c] = (num(x[4]) / 1e3, num(x[13]) / 1e3, num(x[22]) / 1e3)
    except Exception:  # noqa: BLE001
        pass
    return out if n1 > 300 and len(out) > n1 else {}


def val(d):
    out = {}
    try:
        j = json.loads(get(f"https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?date={d}&selectType=ALL&response=json"))
        F = j["fields"]
        ip, iy, ib = F.index("本益比"), F.index("殖利率(%)"), F.index("股價淨值比")
        for x in j.get("data") or []:
            if is_code(x[0].strip()):
                out[x[0].strip()] = (num(x[ip]), num(x[iy]), num(x[ib]))
    except Exception:  # noqa: BLE001
        pass
    return out


def revenue(y, m):
    """{代號: [當月營收（千元）, 去年同月]}"""
    out = {}
    for k in ("sii", "otc"):
        b = get(f"https://mopsov.twse.com.tw/nas/t21/{k}/t21sc03_{y - 1911}_{m}_0.html", 2).decode("cp950", "replace")
        for r in re.findall(r"<tr align=right>(.*?)</tr>", b, re.S | re.I):
            t = [re.sub(r"<[^>]+>|&nbsp;", "", z).strip() for z in re.findall(r"<td[^>]*>(.*?)</td>", r, re.S | re.I)]
            if len(t) >= 7 and is_code(t[0]):
                a, b_ = num(t[2]), num(t[4])
                if a == a:
                    out[t[0]] = [int(a), int(b_) if b_ == b_ else None]
    return out


class Store:
    def __init__(self, d, kind):
        self.d, self.kind, self.Y, self.dirty = d, kind, {}, set()
        for f in glob.glob(os.path.join(d, f"{kind}_*.npz")):
            z = np.load(f)
            cs = z["codes"].tolist()
            self.Y[os.path.basename(f)[len(kind) + 1:-4]] = {str(dd): {c: tuple(z["N"][:, i, j]) for j, c in enumerate(cs) if not np.isnan(z["N"][:, i, j]).all()} for i, dd in enumerate(z["days"].tolist())}

    def has(self, d):
        return d in self.Y.get(d[:4], {})

    def put(self, d, v):
        self.Y.setdefault(d[:4], {})[d] = v
        self.dirty.add(d[:4])

    def save(self):
        for y in self.dirty:
            D = self.Y[y]
            days = sorted(D)
            codes = sorted({c for v in D.values() for c in v})
            ix = {c: i for i, c in enumerate(codes)}
            N = np.full((3, len(days), len(codes)), np.nan, np.float32)
            for i, d in enumerate(days):
                for c, v in D[d].items():
                    N[:, i, ix[c]] = v
            np.savez_compressed(os.path.join(self.d, f"{self.kind}_{y}.npz"), days=np.array(days), codes=np.array(codes), N=np.round(N, 2))
        self.dirty.clear()


def push(d):
    if not TOKEN:
        return
    subprocess.run(["rm", "-rf", os.path.join(d, ".git")])
    g = lambda *a: subprocess.run(["git", "-C", d, *a], capture_output=True, text=True)
    g("init", "-q", "-b", "flow"); g("add", ".")
    g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "籌碼與營收歷史")
    r = g("push", "-q", "-f", f"https://x-access-token:{TOKEN}@github.com/{REPO}.git", "flow:flow")
    print("push flow", "ok" if r.returncode == 0 else r.stderr.replace(TOKEN, "***")[-200:], flush=True)
    subprocess.run(["rm", "-rf", os.path.join(d, ".git")])


def main():
    d, mins = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 200
    os.makedirs(d, exist_ok=True)
    t0 = time.time()
    F, V = Store(d, "flow"), Store(d, "val")
    rp = os.path.join(d, "rev.json")
    R = json.load(open(rp)) if os.path.exists(rp) else {}
    # 月營收：每月 10 日前公布；最近兩個月每次重抓（陸續公布、更正）
    now = datetime.now(TWT)
    y, m = now.year, now.month
    n = 0
    for k in range(1, 110):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        if y < 2017:
            break
        key = f"{y}{m:02d}"
        if key in R and len(R[key]) > 900 and k > 2:
            continue
        x = revenue(y, m)
        if len(x) > 50:
            R[key] = x
            n += 1
    json.dump(R, open(rp, "w"), separators=(",", ":"))
    print("營收月份", len(R), "這次抓", n, f"{time.time() - t0:.0f}s", flush=True)
    days = trading_days()
    todo = [x for x in reversed(days) if not F.has(x)]
    print("交易日", len(days), "待補", len(todo), flush=True)
    last, bad, got = time.time(), 0, 0
    for i, x in enumerate(todo):
        if time.time() - t0 > mins * 60:
            print("時間到，下次再補", flush=True)
            break
        v = inst(x)
        if v:
            F.put(x, v); got += 1; bad = 0
        else:
            bad += 1
            print("  沒抓到", x, flush=True)
            if bad >= 8:
                print("連續失敗，先停"); break
            time.sleep(20)
        if date(int(x[:4]), int(x[4:6]), int(x[6:])).weekday() == 2 or x == days[-1]:
            if not V.has(x):
                w = val(x)
                if len(w) > 300:
                    V.put(x, w)
        if time.time() - last > 1500:
            last = time.time()
            F.save(); V.save(); push(d)
            print(f"  進度 {i + 1}/{len(todo)} 到 {x} {time.time() - t0:.0f}s", flush=True)
    F.save(); V.save(); push(d)
    print("完成", got, "天", {k: len(v) for k, v in sorted(F.Y.items())}, {k: len(v) for k, v in sorted(V.Y.items())}, f"{time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
