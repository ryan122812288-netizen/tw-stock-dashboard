"""抓全部上市＋上櫃股票每天的開高低收量（約 75 個交易日），存在 data/kcache/日期.json。
已經抓過的日期不會重抓，所以第一次比較久（約 2～3 分鐘），之後每天只多抓一天。"""
import json, os, time, urllib.request, ssl

UA = {"User-Agent": "Mozilla/5.0 (compatible; tw-stock-dashboard/1.0)", "Accept-Language": "zh-TW,zh;q=0.9"}


def get(url, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25, context=ssl.create_default_context()) as r:
                b = r.read()
            time.sleep(0.5)
            return json.loads(b.decode("utf-8", "replace"))
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1.5 * (k + 1))
    print("  ! get", url[:90], last)
    return None


def num(x):
    try:
        s = str(x).replace(",", "").strip()
        if s in ("", "--", "---", "X", "除權息", "除息", "除權"):
            return None
        return float(s)
    except Exception:  # noqa: BLE001
        return None


def tse(d):
    r = get(f"https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={d}&type=ALLBUT0999&response=json")
    out = {}
    for t in (r or {}).get("tables", []) or []:
        F = t.get("fields") or []
        if "收盤價" in F and "證券代號" in F:
            ic, inm, iv, iam = (F.index(k) for k in ("證券代號", "證券名稱", "成交股數", "成交金額"))
            io, ih, il, icl = (F.index(k) for k in ("開盤價", "最高價", "最低價", "收盤價"))
            for x in t.get("data") or []:
                c = num(x[icl])
                if not c:
                    continue
                out[x[ic].strip()] = [num(x[io]) or c, num(x[ih]) or c, num(x[il]) or c, c, round((num(x[iv]) or 0) / 1000), x[inm].strip(), round((num(x[iam]) or 0) / 1e8, 2)]
    return out


def otc(d):
    y, m, dd = int(d[:4]), d[4:6], d[6:]
    out = {}
    r = get(f"https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date={y}/{m}/{dd}&type=EW&response=json")
    rows, F = [], []
    for t in (r or {}).get("tables", []) or []:
        if t.get("data"):
            rows, F = t["data"], t.get("fields") or []
            break
    if not rows:
        r = get(f"https://www.tpex.org.tw/web/stock/aftertrading/otc_quotes_no1430/stk_wn1430_result.php?l=zh-tw&d={y - 1911}/{m}/{dd}&se=EW")
        rows = (r or {}).get("aaData") or []
        F = []

    def idx(names, dflt):
        for i, f in enumerate(F):
            if any(n in f for n in names):
                return i
        return dflt
    ic, inm, icl, io, ih, il = idx(["代號"], 0), idx(["名稱"], 1), idx(["收盤"], 2), idx(["開盤"], 4), idx(["最高"], 5), idx(["最低"], 6)
    iv, iam = idx(["成交股數"], 8), idx(["成交金額"], 9)
    for x in rows:
        try:
            code = str(x[ic]).strip()
            if not code[:4].isdigit():
                continue
            c = num(x[icl])
            if not c:
                continue
            out[code] = [num(x[io]) or c, num(x[ih]) or c, num(x[il]) or c, c, round((num(x[iv]) or 0) / 1000), str(x[inm]).strip(), round((num(x[iam]) or 0) / 1e8, 2), 1]
        except Exception:  # noqa: BLE001
            continue
    return out


def run(repo, ndays=250, max_fetch=70):
    data = os.path.join(repo, "data")
    H = json.load(open(os.path.join(data, "taiex_hist.json"), encoding="utf-8"))
    days = sorted(H)[-ndays:]
    kc = os.path.join(data, "kcache")
    os.makedirs(kc, exist_ok=True)
    have = {f[:8] for f in os.listdir(kc) if f.endswith(".json")}
    for f in list(have):
        if f not in days:
            os.remove(os.path.join(kc, f + ".json"))
    n = 0
    for d in reversed(days):  # 從最近的往回補，資料才會連續
        if d in have or n >= max_fetch:
            continue
        a, b = tse(d), otc(d)
        n += 1
        if len(a) < 500:
            print("  ! tse", d, len(a))
            continue
        a.update(b)
        with open(os.path.join(kc, d + ".json"), "w", encoding="utf-8") as fp:
            json.dump(a, fp, ensure_ascii=False, separators=(",", ":"))
        print("  kcache", d, "tse+otc", len(a), "otc", len(b))
    return kc


if __name__ == "__main__":
    import sys
    run(sys.argv[1] if len(sys.argv) > 1 else ".")
