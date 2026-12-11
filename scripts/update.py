#!/usr/bin/env python3
"""台股儀表板資料更新程式。

用法：
  python scripts/update.py full   # 盤後完整更新（證交所、期交所、美股、新聞、評分、自動分析）
  python scripts/update.py live   # 盤中報價（加權指數與自選股，約 5 秒延遲的公開報價）
  python scripts/update.py us     # 只更新美股與新聞

只用 Python 標準函式庫，不需要安裝任何套件。
資料寫到 data/data.json 與 data/live.json，網站會自動讀取。
"""
import json, math, os, re, sys, time, html
import urllib.request, urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

sys.modules.setdefault("update", sys.modules[__name__])
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
TW = timezone(timedelta(hours=8))
UA = {"User-Agent": "Mozilla/5.0 (compatible; tw-stock-dashboard/1.0)", "Accept-Language": "zh-TW,zh;q=0.9"}
os.makedirs(DATA, exist_ok=True)


def now_tw():
    return datetime.now(TW)


def get(url, data=None, tries=3, as_json=True, pause=0.8):
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read().decode("utf-8", "replace")
            time.sleep(pause)
            return json.loads(body) if as_json else body
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2.5 * (k + 1))
    print("  ! failed", url[:100], last, file=sys.stderr)
    return None


def num(s):
    if s is None:
        return None
    s = re.sub(r"<[^>]+>", "", str(s)).replace(",", "").strip()
    try:
        return float(s)
    except ValueError:
        return None


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default


def save(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


CFG = load(os.path.join(ROOT, "config.json"), {})
WATCH = CFG.get("watch", ["2330", "2317", "2454", "2308", "2382", "3231", "2881", "2603", "2412", "0050"])
TWSE = "https://www.twse.com.tw"


def ymd(d):
    return d.strftime("%Y%m%d")


def roc_to_md(s):
    p = s.split("/")
    return p[1] + "/" + p[2]


def md_to_ymd(md, ref):
    """把 MM/DD 轉回 YYYYMMDD（跨年時往前一年）。"""
    m, d = map(int, md.split("/"))
    y = ref.year if m <= ref.month else ref.year - 1
    return f"{y}{m:02d}{d:02d}"


def months_back(n):
    t = now_tw()
    out = []
    y, m = t.year, t.month
    for _ in range(n):
        out.append(f"{y}{m:02d}01")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(out))



# ---------------------------------------------------------------- 大盤隔天統計（反一用）
def inv_stats(index_rows, t0):
    """用近 3 年加權指數日收盤，算「今天大盤這樣 → 隔天大盤」的機率，給反一 / 正二判斷。"""
    path = os.path.join(DATA, "taiex_hist.json")
    H = {}
    try:
        with open(path, encoding="utf-8") as f:
            H = json.load(f)
    except Exception:  # noqa: BLE001
        H = {}
    if len(H) < 500:
        y, m = t0.year, t0.month
        for _ in range(38):
            m -= 1
            if m == 0:
                y, m = y - 1, 12
            r = get(f"{TWSE}/rwd/zh/afterTrading/FMTQIK?date={y}{m:02d}01&response=json", pause=0.6)
            for x in (r or {}).get("data", []) or []:
                try:
                    a = x[0].split("/")
                    H[f"{int(a[0]) + 1911}{int(a[1]):02d}{int(a[2]):02d}"] = num(x[4])
                except Exception:  # noqa: BLE001
                    pass
    for row in index_rows:
        try:
            H[md_to_ymd(row[0], t0)] = row[1]
        except Exception:  # noqa: BLE001
            pass
    H = {k: v for k, v in H.items() if v}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(H, f, separators=(",", ":"))
    ks = sorted(H)
    cl = [H[k] for k in ks]
    if len(cl) < 120:
        return None
    ret = [None] + [(cl[i] / cl[i - 1] - 1) * 100 for i in range(1, len(cl))]

    def bk(r):
        return "A" if r <= -3 else "B" if r <= -1.5 else "C" if r <= -0.5 else "F" if r < 0.5 else "D" if r < 1.5 else "E"

    def tr(i):
        if i < 21:
            return None
        m = sum(cl[i - 19:i + 1]) / 20
        mp = sum(cl[i - 20:i]) / 20
        return "up" if cl[i] > m and m >= mp else "dn" if cl[i] < m and m < mp else "mx"

    T = {}
    for i in range(21, len(cl) - 1):
        if abs(ret[i]) > 11 or abs(ret[i + 1]) > 11:
            continue
        b, t, nx = bk(ret[i]), tr(i), ret[i + 1]
        for k in (b, f"{b}|{t}"):
            T.setdefault(k, []).append(nx)
    r2 = lambda v: round(v, 3)
    out = {k: [len(v), r2(sum(1 for x in v if x < 0) / len(v)), r2(sum(v) / len(v)), r2(max(v)), r2(min(v))] for k, v in T.items() if len(v) >= 8}
    allr = [x for x in ret[1:] if abs(x) <= 11]
    sd = (sum(x * x for x in allr) / len(allr)) ** 0.5
    last = len(cl) - 1
    print("  inv stats days", len(cl), "keys", len(out))
    return {"t": out, "sd": r2(sd), "n": len(cl), "from": ks[0], "to": ks[-1], "pDown": r2(sum(1 for x in allr if x < 0) / len(allr)),
            "today": {"r": r2(ret[last]), "b": bk(ret[last]), "tr": tr(last)}}


# ---------------------------------------------------------------- 證交所
def fetch_index(months):
    rows = []
    for m in months:
        r = get(f"{TWSE}/rwd/zh/afterTrading/FMTQIK?date={m}&response=json")
        for x in (r or {}).get("data", []) or []:
            rows.append([roc_to_md(x[0]), num(x[4]), round(num(x[2]) / 1e8)])
    return rows


def fetch_stock(code, months):
    rows, name = [], ""
    for m in months:
        r = get(f"{TWSE}/rwd/zh/afterTrading/STOCK_DAY?date={m}&stockNo={code}&response=json")
        if not r or not r.get("data"):
            continue
        if not name and r.get("title"):
            mt = re.search(r"\d{4,6}\s+(\S+)", r["title"])
            name = mt.group(1) if mt else ""
        for x in r["data"]:
            o, h, l, c = num(x[3]), num(x[4]), num(x[5]), num(x[6])
            if c is None:
                continue
            rows.append([roc_to_md(x[0]), o, h, l, c, round((num(x[1]) or 0) / 1000)])
    return {"n": name, "r": rows}


def fetch_day_all(d):
    r = get(f"{TWSE}/rwd/zh/afterTrading/MI_INDEX?date={d}&type=ALLBUT0999&response=json")
    out = {}
    for t in (r or {}).get("tables", []) or []:
        F = t.get("fields") or []
        if "收盤價" in F and "證券代號" in F:
            ic, inm, iv, iam, icl = (F.index(k) for k in ("證券代號", "證券名稱", "成交股數", "成交金額", "收盤價"))
            isg, idf = F.index("漲跌(+/-)"), F.index("漲跌價差")
            io, ih, il = F.index("開盤價"), F.index("最高價"), F.index("最低價")
            for x in t["data"]:
                sg = str(x[isg])
                sgn = -1 if "-" in sg else 1
                out[x[ic].strip()] = {"n": x[inm].strip(), "v": num(x[iv]), "a": num(x[iam]), "c": num(x[icl]), "d": sgn * (num(x[idf]) or 0),
                                      "o": num(x[io]), "h": num(x[ih]), "l": num(x[il]), **({"x": True} if "X" in sg.upper() else {})}
    return out


def build(full_prev):
    t0 = now_tw()
    months = months_back(4)
    D = {}
    print("index…")
    D["index"] = fetch_index(months)
    if len(D["index"]) < 30:
        raise RuntimeError("加權指數資料不足，可能被證交所擋住或今天沒有資料")
    days = [x[0] for x in D["index"]]
    last = days[-1]
    last_ymd = md_to_ymd(last, t0)
    D["asof"] = f"{last_ymd[:4]}-{last_ymd[4:6]}-{last_ymd[6:]}"

    print("stocks…")
    D["stocks"] = {}
    for c in WATCH:
        s = fetch_stock(c, months)
        if s["r"]:
            D["stocks"][c] = s

    print("institutional 20d…")
    d20 = days[-20:]
    D["inst"] = {c: [] for c in WATCH}
    D["mkt"] = []
    F, Tt, F1, T1, DL, FS = {}, {}, {}, {}, {}, {}
    for i, d in enumerate(d20):
        ds = md_to_ymd(d, t0)
        r = get(f"{TWSE}/rwd/zh/fund/T86?date={ds}&selectType=ALLBUT0999&response=json")
        if r and r.get("data"):
            mp = {x[0].strip(): x for x in r["data"]}
            for c in WATCH:
                x = mp.get(c)
                if x:
                    D["inst"][c].append([d, round(num(x[4]) / 1000), round(num(x[10]) / 1000), round(num(x[11]) / 1000)])
            for x in r["data"]:
                c = x[0].strip()
                if d == last:
                    F1[c] = num(x[4]) or 0; T1[c] = num(x[10]) or 0
                F.setdefault(c, [0, 0]); Tt.setdefault(c, [0, 0]); DL.setdefault(c, [0, 0])
                f, tv, dv = num(x[4]) or 0, num(x[10]) or 0, num(x[11]) or 0
                F[c][1] += f; Tt[c][1] += tv; DL[c][1] += dv
                if i >= len(d20) - 5:
                    F[c][0] += f; Tt[c][0] += tv; DL[c][0] += dv
                sgn = (f > 0) - (f < 0); prev_s = FS.get(c, 0)
                FS[c] = (prev_s + sgn if sgn and (prev_s > 0) == (sgn > 0) and prev_s else sgn)
            if d == last:
                L = [{"c": x[0].strip(), "n": x[1].strip(), "f": round(num(x[4]) / 1000), "t": round(num(x[10]) / 1000)} for x in r["data"] if not x[0].startswith("00")]
                top = lambda k, s: [[o["c"], o["n"], o[k]] for o in sorted(L, key=lambda o: s * o[k], reverse=True)[:10]]
                D["top"] = {"fb": top("f", 1), "fs": top("f", -1), "tb": top("t", 1), "ts": top("t", -1)}
        b = get(f"{TWSE}/rwd/zh/fund/BFI82U?type=day&dayDate={ds}&response=json")
        if b and b.get("data"):
            def v(prefix):
                x = next((row for row in b["data"] if row[0].startswith(prefix)), None)
                return round(num(x[3]) / 1e8, 1) if x else 0
            D["mkt"].append([d, v("外資及陸資"), v("投信"), round(v("自營商(自行買賣)") + v("自營商(避險)"), 1)])

    print("valuation / sectors / breadth…")
    bw = get(f"{TWSE}/rwd/zh/afterTrading/BWIBBU_d?date={last_ymd}&selectType=ALL&response=json")
    V = {x[0]: [num(x[3]), num(x[5]), num(x[6])] for x in (bw or {}).get("data", []) or []}
    D["pending"] = []
    if not D.get("top"):
        D["top"] = full_prev.get("top")
    if not V:  # 本益比要傍晚才公布：先用前一次的資料，沒有就抓前一個交易日
        V = full_prev.get("valAll") or {}
        if not V and len(days) >= 2:
            bw2 = get(f"{TWSE}/rwd/zh/afterTrading/BWIBBU_d?date={md_to_ymd(days[-2], t0)}&selectType=ALL&response=json")
            V = {x[0]: [num(x[3]), num(x[5]), num(x[6])] for x in (bw2 or {}).get("data", []) or []}
        D["pending"].append("本益比、殖利率")
    if not F1:  # 今天的三大法人還沒公布：用近 5 日的方向代替
        F1 = {c: v[0] for c, v in F.items()}
        T1 = {c: v[0] for c, v in Tt.items()}
        D["pending"].append("今天的三大法人買賣超")
    D["val"] = {c: V[c] for c in WATCH if c in V}
    D["valAll"] = V
    k = lambda v: round(v / 1000)
    D["instAll"] = {c: [k(F[c][0]), k(F[c][1]), k(Tt[c][0]), k(Tt[c][1]), k(DL[c][0]), k(DL[c][1]), FS.get(c, 0)] for c in F}
    mi = get(f"{TWSE}/rwd/zh/afterTrading/MI_INDEX?date={last_ymd}&type=IND&response=json")
    D["sect"] = []
    if mi and mi.get("tables"):
        for x in mi["tables"][0].get("data", []):
            if x[0].endswith("類指數") and not re.search("報酬|兩倍|反向", x[0]):
                D["sect"].append([x[0].replace("類指數", ""), num(x[1]), num(x[4])])
    ms = get(f"{TWSE}/rwd/zh/afterTrading/MI_INDEX?date={last_ymd}&type=MS&response=json")
    D["adv"] = None
    for t in (ms or {}).get("tables", []) or []:
        if "漲跌" in (t.get("title") or ""):
            D["adv"] = [[r[0], r[2]] for r in t["data"]]

    print("screener…")
    PK = {}
    D["screen"] = screener(days, t0, F, Tt, V, F1, T1, PK)
    D["picks"] = PK
    print("backtest…")
    try:
        import backtest as BT
        D["bt"] = BT.run(days, D["index"], t0, fetch_day_all, md_to_ymd, DATA)
    except Exception as e:  # noqa: BLE001
        print("  ! backtest", e)
        D["bt"] = full_prev.get("bt")
    D["fc"] = ((D.get("bt") or {}).pop("fc", None)) or full_prev.get("fc")
    D["usb"] = ((D.get("bt") or {}).pop("usb", None)) or full_prev.get("usb")
    try:
        D["inv"] = inv_stats(D["index"], t0) or full_prev.get("inv")
    except Exception as e:  # noqa: BLE001
        print("  ! inv", e)
        D["inv"] = full_prev.get("inv")
    try:
        apply_bt(PK, D.get("bt"), D["index"])
    except Exception as e:  # noqa: BLE001
        print("  ! apply_bt", e)
    def safe(f, *a):
        try:
            return f(*a)
        except Exception as e:  # noqa: BLE001
            print("  !", f.__name__, "failed:", e, file=sys.stderr)
            return None
    print("sparklines…")
    D["spark"] = safe(fetch_sparks, D, months) or {}
    D["fut"] = safe(fetch_futures) or full_prev.get("fut")
    us = safe(fetch_us, D["index"])
    D["usx"] = us or full_prev.get("usx")
    D["news"] = safe(fetch_news) or full_prev.get("news", [])
    D["cal"] = CFG.get("calendar", [])
    D["analysis"] = safe(auto_analysis, D) or full_prev.get("analysis", {"stocks": {}})
    print("extra: risk / margin / pc / revenue / tdcc / exright / heat / track / regime…")
    import extra_data as X
    tdays = [md_to_ymd(d, t0) for d in days]
    D["risk"] = safe(X.fetch_risk, tdays) or full_prev.get("risk")
    D["margin"] = safe(X.fetch_margin, last_ymd) or full_prev.get("margin")
    D["pc"] = safe(X.fetch_pc) or full_prev.get("pc")
    rv = safe(X.fetch_revenue) or (None, {})
    rev, ind = rv
    if rev:
        hi = safe(X.rev_history, os.path.join(DATA, "rev_hist.json"), rev) or {}
        D["rev"] = {c: v + [bool(hi.get(c))] for c, v in rev.items()}
        D["ind"] = ind
    else:
        D["rev"] = full_prev.get("rev"); D["ind"] = full_prev.get("ind", {})
        ind = D["ind"] or {}
    D["big"] = safe(X.fetch_tdcc, os.path.join(DATA, "tdcc_hist.json")) or full_prev.get("big")
    D["exr"] = (safe(X.fetch_exright) or full_prev.get("exr") or [])[:120]
    D0 = (globals().get("LAST_DAYS") or {}).get(0) or {}
    if D0:
        D["heat"], D["close"] = X.heat_and_close(D0, ind or {})
        D["names"] = {c: o["n"] for c, o in D0.items() if re.fullmatch(r"\d{4,6}[A-Z]?", c)}
        D["track"] = safe(X.track_record, os.path.join(DATA, "picks_hist.json"), last_ymd, tdays, LAST_DAYS, D.get("picks"))
    if D0:
        D["pro"] = safe(X.pro_metrics, LAST_DAYS, last_ymd, D["index"], DATA, D.get("margin")) or full_prev.get("pro")
    D["otc"] = safe(X.fetch_otc) or full_prev.get("otc") or []
    if D.get("names") is not None:
        for r in D["otc"]:
            D["names"].setdefault(r[0], r[1])
    D["sbl"] = safe(X.fetch_sbl, last_ymd) or full_prev.get("sbl")
    if D.get("margin"):
        D["margin"].pop("lim", None)
    D["regime"] = safe(X.regime, D, os.path.join(DATA, "regime_hist.json"), CFG)
    print("events: material / agm / stock news…")
    print("  events", safe(X.build_events, D, DATA, True))
    D["updated"] = now_tw().strftime("%Y-%m-%d %H:%M")
    D["watch"] = WATCH
    return D


def apply_bt(PK, bt, index_rows):
    """把歷史驗證結果貼到每一檔推薦上，星等改成「規則 + 實際勝率」。"""
    if not bt or not PK:
        return
    import backtest as BT
    ich = (index_rows[-1][1] / index_rows[-2][1] - 1) * 100 if len(index_rows) >= 2 else 0
    mk = BT.b_mkt(ich)
    base_up = (bt.get("sum") or {}).get("ovUp") or 0.5
    for x in PK.get("ov") or []:
        st = BT.lookup(bt["ov"], BT.ov_keys(x["ch"], x.get("nh") or 0, x.get("vr"), mk))
        if not st:
            continue
        x["bt"] = st["v"]
        x["btl"] = st["k"].count("|")  # 0 = 只用漲幅比對（最粗），3 = 四個條件都相同（最細）
        e = BT.stars_from(st, base_up)
        x["st0"] = x.get("st")
        x["st"] = e if st["v"][0] >= 40 else max(1, min(5, round(((x.get("st") or 3) + e) / 2)))
        if x["st"] < 4:
            x["ok"] = False
    PK["ov"] = sorted(PK.get("ov") or [], key=lambda x: (-x.get("st", 0), -((x.get("bt") or [0, 0, 0])[2]), -x.get("s", 0)))
    for x in PK.get("dt") or []:
        st = BT.lookup(bt["dt"], BT.dt_keys(x.get("amp") or 0, (x.get("amt") or 0) * 1e8, x["ch"]))
        if st:
            x["bt"] = st["v"]
    PK["btUp"] = base_up


def fix_exright(DAYS, ymd):
    """除權息當天證交所把漲跌標成 X、數字常是 0：改用「前一天收盤 - 現金股利」當參考價重算。"""
    try:
        import extra_data as X
        cash = {x[1]: (x[4] or 0) for x in (X.fetch_exright() or []) if x[0] == ymd}
    except Exception:  # noqa: BLE001
        cash = {}
    n = 0
    for c, o in DAYS[0].items():
        if not o.get("x"):
            continue
        pc = (DAYS[1].get(c) or {}).get("c")
        if not pc or not o.get("c"):
            continue
        ref = pc - cash.get(c, 0)
        o["d"] = round(o["c"] - ref, 2)
        o["ref"] = ref
        n += 1
    if n:
        print("  除權息重算漲跌", n, "檔")


def screener(days, t0, F, Tt, V, F1=None, T1=None, out_picks=None):
    L = len(days) - 1
    pick = lambda back: md_to_ymd(days[L - back], t0)
    DAYS = {b: fetch_day_all(pick(b)) for b in (0, 1, 2, 3, 4, 5, 20, min(60, L))}
    fix_exright(DAYS, pick(0))
    global LAST_DAYS
    LAST_DAYS = DAYS
    D0, D5, D20, D60 = DAYS[0], DAYS[5], DAYS[20], DAYS[min(60, L)]
    if out_picks is not None:
        try:
            out_picks.update(make_picks(DAYS, F, Tt, V, F1 or {}, T1 or {}, pick(0)))
        except Exception as e:  # noqa: BLE001
            print("  ! picks failed:", e, file=sys.stderr)
    U = []
    for c, o in D0.items():
        if not re.fullmatch(r"[1-9]\d{3}", c) or not o["c"] or not o["a"] or o["a"] < 2e8:
            continue
        p5, p20, p60 = (x.get(c, {}).get("c") for x in (D5, D20, D60))
        if not (p5 and p20 and p60):
            continue
        prev = o["c"] - o["d"]
        f, t = F.get(c, [0, 0]), Tt.get(c, [0, 0])
        y, pe, pb = V.get(c, [None, None, None])
        vol = o["v"] or 1
        U.append({"c": c, "n": o["n"], "p": o["c"], "ch": o["d"] / prev * 100 if prev else 0,
                  "r5": (o["c"] / p5 - 1) * 100, "r20": (o["c"] / p20 - 1) * 100, "r60": (o["c"] / p60 - 1) * 100,
                  "f5": f[0], "f20": f[1], "t5": t[0], "t20": t[1], "y": y, "pe": pe,
                  "inst20": (f[1] + t[1]) / (vol * 20), "inst5": (f[0] + t[0]) / (vol * 5), "ipe": -pe if pe and pe > 0 else None})

    def rank(k):
        a = sorted([x for x in U if x.get(k) is not None], key=lambda x: x[k])
        for i, x in enumerate(a):
            x["p_" + k] = i / (len(a) - 1) * 100 if len(a) > 1 else 50
    for k in ("r5", "r20", "r60", "inst20", "inst5", "y", "ipe", "ch"):
        rank(k)
    for x in U:
        g = lambda k: x.get("p_" + k, 50)
        x["sT"] = round(g("r20") * .45 + g("r60") * .35 + g("r5") * .2)
        x["sI"] = round(g("inst20") * .55 + g("inst5") * .45)
        x["sV"] = round(g("ipe") * .6 + g("y") * .4)
        x["sM"] = round(g("ch") * .5 + g("r5") * .5)
        x["sc"] = round(x["sT"] * .35 + x["sI"] * .35 + x["sV"] * .15 + x["sM"] * .15)
    U.sort(key=lambda x: -x["sc"])
    r1 = lambda v: round(v, 1) if v is not None else None
    slim = lambda x: {"c": x["c"], "n": x["n"], "p": x["p"], "ch": r1(x["ch"]), "r5": r1(x["r5"]), "r20": r1(x["r20"]), "r60": r1(x["r60"]),
                      "f5": round(x["f5"] / 1000), "f20": round(x["f20"] / 1000), "t5": round(x["t5"] / 1000), "t20": round(x["t20"] / 1000),
                      "pe": x["pe"], "y": x["y"], "sc": x["sc"], "sT": x["sT"], "sI": x["sI"], "sV": x["sV"], "sM": x["sM"]}
    w = {x["c"]: [x["sc"], x["sT"], x["sI"], x["sV"], x["sM"], i + 1] for i, x in enumerate(U) if x["c"] in WATCH}
    return {"n": len(U), "top": [slim(x) for x in U[:30]], "bot": [slim(x) for x in U[-10:]], "w": w}


def make_picks(DAYS, F, Tt, V, F1, T1, d0):
    """隔日沖、當沖、長期三種條件選股（只是條件篩選，不是買賣建議）。"""
    dt = get(f"{TWSE}/exchangeReport/TWTB4U?response=json&date={d0}&selectType=All")
    DT = {x[0].strip() for t in (dt or {}).get("tables", []) or [] for x in (t.get("data") or [])}
    T0 = DAYS[0]; L60 = max(k for k in DAYS)
    ov, dl, lt = [], [], []
    for c, o in T0.items():
        if not re.fullmatch(r"[1-9]\d{3}", c) or not all(o.get(k) for k in ("c", "h", "l", "o", "v", "a")):
            continue
        prev = o["c"] - o["d"]
        last5 = [DAYS[b].get(c) for b in range(5)]
        if not prev or not all(last5) or any(x.get(k) is None for x in last5 for k in ("c", "h", "l", "v", "a")):
            continue
        vavg = sum(x["v"] or 0 for x in last5[1:]) / 4
        aavg = sum(x["a"] or 0 for x in last5) / 5
        amps = [((x["h"] or 0) - (x["l"] or 0)) / (x["c"] - x["d"]) * 100 if (x["c"] - x["d"]) else 0 for x in last5]
        amp = sum(amps) / 5
        ch = o["d"] / prev * 100
        nh = (o["h"] - o["c"]) / o["c"] * 100
        vr = o["v"] / vavg if vavg else 0
        p5 = (DAYS[5].get(c) or {}).get("c"); p20 = (DAYS[20].get(c) or {}).get("c"); p60 = (DAYS[L60].get(c) or {}).get("c")
        f, t = F.get(c, [0, 0]), Tt.get(c, [0, 0]); f1, t1 = F1.get(c, 0), T1.get(c, 0)
        y, pe, pb = V.get(c, [None, None, None])
        r = lambda a, b: round((a / b - 1) * 100, 1) if b else None
        base = {"c": c, "n": o["n"], "p": o["c"], "ch": round(ch, 2), "amt": round(o["a"] / 1e8, 1), "vr": round(vr, 2), "amp": round(amp, 2),
                "r5": r(o["c"], p5), "r20": r(o["c"], p20), "r60": r(o["c"], p60), "f1": round(f1 / 1000), "t1": round(t1 / 1000),
                "f20": round(f[1] / 1000), "t20": round(t[1] / 1000), "pe": pe, "y": y, "pb": pb, "nh": round(nh, 2), "dt": c in DT, "hi": o["h"], "lo": o["l"]}
        # 隔日沖：一定排出前 15 名；完全符合條件的標 ok，其他標「接近條件」
        if 1 <= ch and nh <= 4 and vr >= 0.9 and o["a"] >= 1.5e8 and o["c"] >= 10:
            ok = 2.5 <= ch < 9.5 and nh <= 2 and vr >= 1.3 and o["a"] >= 3e8 and (f1 > 0 or t1 > 0)
            lu = ch >= 9.5
            sc = round(min(ch, 9.5) * 4 + min(vr, 5) * 6 + (8 if f1 > 0 else 0) + (8 if t1 > 0 else 0) - nh * 5 + (12 if ok else 0) - (6 if lu else 0))
            ov.append({**base, "s": sc, "ok": ok, "lu": lu})
        if aavg >= 5e8 and amp >= 2 and o["c"] >= 15:
            ok = c in DT and aavg >= 10e8 and amp >= 3 and o["c"] >= 20
            dl.append({**base, "s2": round(amp * 10 + math.log10(aavg / 1e8) * 10 + (10 if ok else 0)), "ok": ok})
        if pe and 0 < pe <= 25 and y and y >= 2 and base["r60"] is not None and base["r60"] > -15 and o["a"] >= 0.8e8:
            ok = pe <= 20 and y >= 3 and (f[1] + t[1]) > 0 and base["r60"] > -10 and o["a"] >= 1e8
            lt.append({**base, "s3": round((25 - pe) * 2 + y * 5 + max(min((f[1] + t[1]) / (o["v"] * 20) * 100, 20), -10) + max(min(base["r60"], 30), -15) * .5 + (10 if ok else 0)), "ok": ok})
    ov.sort(key=lambda x: -x["s"]); dl.sort(key=lambda x: -x["s2"]); lt.sort(key=lambda x: -x["s3"])
    def stars(a, k, top):
        for x in a:
            v = x[k]
            x["st"] = 5 if x["ok"] and v >= top else 4 if x["ok"] else 3 if v >= top * .7 else 2 if v >= top * .45 else 1
    stars(ov, "s", 60); stars(dl, "s2", 50); stars(lt, "s3", 55)
    ov.sort(key=lambda x: (-x["st"], -x["s"])); dl.sort(key=lambda x: (-x["st"], -x["s2"])); lt.sort(key=lambda x: (-x["st"], -x["s3"]))
    n = lambda a: sum(1 for x in a if x["ok"])
    return {"nov": n(ov), "ndt": n(dl), "nlt": n(lt), "ov": ov[:15], "dt": dl[:15], "lt": lt[:15]}


def fetch_sparks(D, months):
    """排行與選股清單裡每檔股票的近 30 日收盤，給網頁畫走勢小圖。"""
    codes = []
    for x in (D.get("screen") or {}).get("top", []) + (D.get("screen") or {}).get("bot", []):
        codes.append(x["c"])
    for k in ("ov", "dt", "lt"):
        for x in (D.get("picks") or {}).get(k, []):
            codes.append(x["c"])
    out = {}
    for c in dict.fromkeys(codes):
        if c in D["stocks"]:
            out[c] = [r[4] for r in D["stocks"][c]["r"][-30:]]
            continue
        s = fetch_stock(c, months[-2:])
        if s["r"]:
            out[c] = [r[4] for r in s["r"][-30:]]
    return out


# ---------------------------------------------------------------- 期交所
def fetch_futures():
    body = get("https://www.taifex.com.tw/cht/3/futContractsDate", as_json=False, pause=0.5)
    if not body:
        return None
    text = re.sub(r"<[^>]+>", "|", body)
    text = re.sub(r"\s+", " ", html.unescape(text))
    i = text.find("臺股期貨")
    if i < 0:
        return None
    seg = text[i:i + 3000]
    def row(label):
        j = seg.find(label)
        if j < 0:
            return None
        nums = re.findall(r"-?[\d,]+", seg[j:j + 600])
        nums = [int(n.replace(",", "")) for n in nums if n.replace(",", "").lstrip("-")]
        return nums[:12] if len(nums) >= 12 else None
    f, t, d = row("外資"), row("投信"), row("自營商")
    dm = re.search(r"(\d{4}/\d{2}/\d{2})", text)
    if not f:
        return None
    pick = lambda r: [r[4], r[10]] if r else [0, 0]
    return {"date": dm.group(1)[5:] if dm else "", "f": pick(f), "t": pick(t), "d": pick(d)}


# ---------------------------------------------------------------- 美股
US_SYMS = ["^DJI", "^GSPC", "^IXIC", "^SOX", "^VIX", "^TNX", "TSM", "NVDA", "AMD", "AVGO", "MU", "AAPL", "NQ=F", "ES=F", "^N225", "^KS11", "UMC", "ASX", "CHT"]
US_MAP = {"NVDA": "台積電、鴻海、廣達、緯創、緯穎", "AMD": "台積電、日月光、緯創", "AVGO": "台積電、ASIC 設計服務、網通",
          "MU": "南亞科、華邦電、記憶體模組", "AAPL": "鴻海、大立光、台積電、和碩", "TSM": "台積電本身（ADR，1 單位 = 5 股）"}


def yahoo(sym, rng="3mo"):
    r = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=1d", pause=0.3)
    try:
        R = r["chart"]["result"][0]
        off = R["meta"].get("gmtoffset", 0)
        cl = R["indicators"]["quote"][0]["close"]
        out = [[datetime.fromtimestamp(t + off, timezone.utc).strftime("%m/%d"), round(c, 2)] for t, c in zip(R["timestamp"], cl) if c is not None]
        return out
    except Exception:  # noqa: BLE001
        return None


def lr(series):
    return {series[i][0]: math.log(series[i][1] / series[i - 1][1]) for i in range(1, len(series)) if series[i - 1][1] > 0}


def fetch_us(index_rows=None):
    S = {}
    for s in US_SYMS:
        v = yahoo(s)
        if v:
            S[s] = v
    if "^SOX" not in S:
        return None
    fxs = yahoo("TWD=X", "5d")
    fx = fxs[-1][1] if fxs else None
    out = {"asof": S["^SOX"][-1][0] + "（美東）", "series": S, "fx": fx, "map": US_MAP}
    idx = index_rows or load(os.path.join(DATA, "data.json"), {}).get("index")
    if idx:
        tw = lr([[d, c] for d, c, _ in idx])
        def corr_beta(sym):
            if sym not in S:
                return None, None
            r = lr(S[sym]); keys = sorted(r)
            A, B = [], []
            for d, v in tw.items():
                prev = [k for k in keys if k < d]
                if prev:
                    A.append(r[prev[-1]]); B.append(v)
            if len(A) < 10:
                return None, None
            ma, mb = sum(A) / len(A), sum(B) / len(B)
            cov = sum((a - ma) * (b - mb) for a, b in zip(A, B))
            va, vb = sum((a - ma) ** 2 for a in A), sum((b - mb) ** 2 for b in B)
            return round(cov / math.sqrt(va * vb), 2), round(cov / va, 2)
        c1, b1 = corr_beta("^SOX"); c2, _ = corr_beta("TSM")
        out["corr"] = {"^SOX": c1, "TSM": c2}
        out["beta"] = b1
    out["adrPrem"] = None
    return out


# ---------------------------------------------------------------- 新聞（Google 新聞 RSS）
POS = ["漲", "創高", "買超", "利多", "回補", "反彈", "優於預期", "成長", "上修", "大單", "強勁", "攻", "勁揚"]
NEG = ["跌", "賣超", "重挫", "利空", "崩", "下修", "衰退", "疑慮", "升息", "制裁", "關稅", "失守", "暴跌", "賣壓"]
US_KW = ["美股", "聯準會", "Fed", "輝達", "費半", "那斯達克", "道瓊", "標普", "美債", "ADR", "川普", "博通", "美光", "超微", "關稅"]


def fetch_news():
    queries = CFG.get("news_queries", ["台股 盤勢", "美股 台股", "台積電", "外資 買超", "聯準會 利率"])
    seen, out = set(), []
    for q in queries:
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q + " when:3d", "hl": "zh-TW", "gl": "TW", "ceid": "TW:zh-Hant"})
        body = get(url, as_json=False, pause=0.5)
        if not body:
            continue
        try:
            root = ET.fromstring(body)
        except ET.ParseError:
            continue
        for it in root.iter("item"):
            title = (it.findtext("title") or "").strip()
            link = (it.findtext("link") or "").strip()
            src = (it.findtext("source") or "").strip()
            pub = it.findtext("pubDate") or ""
            base = re.sub(r"\s+-\s+[^-]+$", "", title)
            key = base[:24]
            if not base or key in seen or not link.startswith("https://"):
                continue
            seen.add(key)
            try:
                dt = datetime.strptime(pub[:25], "%a, %d %b %Y %H:%M:%S").replace(tzinfo=timezone.utc).astimezone(TW)
            except ValueError:
                dt = now_tw()
            p = sum(k in base for k in POS); n = sum(k in base for k in NEG)
            tag = "利多" if p > n else "利空" if n > p else "中性"
            cat = "us" if any(k in base for k in US_KW) else "tw"
            out.append([dt.strftime("%m/%d %H:%M"), tag, base, "", src or "Google 新聞", link, cat, dt.timestamp()])
    out.sort(key=lambda x: -x[7])
    return [x[:7] for x in out[:40]]


# ---------------------------------------------------------------- 自動分析（規則式，不是 AI）
def sma(a, n):
    return sum(a[-n:]) / n if len(a) >= n else None


def kd(rows):
    k = d = 50.0
    for i in range(len(rows)):
        w = rows[max(0, i - 8): i + 1]
        hi, lo = max(r[2] for r in w), min(r[3] for r in w)
        rsv = 50 if hi == lo else (rows[i][4] - lo) / (hi - lo) * 100
        k = k * 2 / 3 + rsv / 3; d = d * 2 / 3 + k / 3
    return k, d


def fmtp(v):
    return f"{v:,.0f}" if v >= 1000 else (f"{v:,.1f}" if v >= 100 else f"{v:,.2f}")


def auto_analysis(D):
    A = {"stocks": {}}
    sw = (D.get("screen") or {}).get("w", {})
    for c, s in D["stocks"].items():
        r = s["r"]; cl = [x[4] for x in r]
        if len(cl) < 60:
            continue
        p, m5, m20, m60 = cl[-1], sma(cl, 5), sma(cl, 20), sma(cl, 60)
        hi20, lo20 = max(x[2] for x in r[-20:]), min(x[3] for x in r[-20:])
        k, dd = kd(r)
        I = D["inst"].get(c, [])
        f5 = sum(x[1] for x in I[-5:]); f20 = sum(x[1] for x in I)
        t20 = sum(x[2] for x in I)
        sc = sw.get(c, [None])[0]
        trend = "多頭排列" if m5 > m20 > m60 else "空頭排列" if m5 < m20 < m60 else "均線糾結"
        pos = "站上" if p > m20 else "跌破"
        if sc is not None:
            view = "偏多" if sc >= 65 else "中性偏多" if sc >= 50 else "中性偏空" if sc >= 35 else "偏空"
        else:
            view = "偏多" if trend == "多頭排列" else "偏空" if trend == "空頭排列" else "中性"
        chip = f"外資近 5 日{'買超' if f5 >= 0 else '賣超'} {abs(f5):,} 張、20 日累計{'買超' if f20 >= 0 else '賣超'} {abs(f20):,} 張；投信 20 日{'買超' if t20 >= 0 else '賣超'} {abs(t20):,} 張。"
        kdtxt = "KD 在超賣區" if k < 20 else "KD 在過熱區" if k > 80 else f"KD 約 {k:.0f}"
        A["stocks"][c] = {
            "view": view,
            "sum": f"收盤 {fmtp(p)}，{pos} 20 日線（{fmtp(m20)}），均線{trend}，{kdtxt}。{chip}",
            "bull": f"帶量站上 {fmtp(max(hi20, m20))}，有機會延續反彈。",
            "base": f"在 {fmtp(lo20)} 到 {fmtp(hi20)} 之間整理。",
            "bear": f"跌破 {fmtp(lo20)}（近 20 日低點），可能再往下找支撐。",
            "watch": "外資動向、20 日線與近 20 日高低點",
            "auto": True}
    ix = D["index"]; cl = [x[1] for x in ix]
    m20 = sma(cl, 20); hi = max(cl); p = cl[-1]
    f20 = sum(x[1] for x in D["mkt"]); t20 = sum(x[2] for x in D["mkt"])
    lo20, hi20 = min(cl[-20:]), max(cl[-20:])
    A["market"] = {
        "view": "偏多" if p > m20 and f20 > 0 else "偏空整理" if p < m20 and f20 < 0 else "震盪",
        "sum": f"加權指數收 {p:,.0f}，距三個月高點 {(p / hi - 1) * 100:+.1f}%，{'站上' if p > m20 else '低於'} 20 日線（約 {m20:,.0f}）。今天成交值 {ix[-1][2]:,} 億元，20 日平均約 {sum(x[2] for x in ix[-20:]) / 20:,.0f} 億元。",
        "chips": f"外資近 20 日累計{'買超' if f20 >= 0 else '賣超'}約 {abs(f20):,.0f} 億元，投信{'買超' if t20 >= 0 else '賣超'}約 {abs(t20):,.0f} 億元。",
        "bull": f"外資轉買、指數站回 20 日線並突破 {hi20:,.0f}。",
        "base": f"在 {lo20:,.0f} 到 {hi20:,.0f} 之間整理。",
        "bear": f"跌破 {lo20:,.0f}（近 20 日低點）。",
        "watch": "外資每天的買賣超、20 日線、美股費半",
        "auto": True}
    us_view(D.get("usx"))
    return A


def us_view(us):
    if us and us.get("series", {}).get("^SOX"):
        sox = us["series"]["^SOX"]; c1 = (sox[-1][1] / sox[-2][1] - 1) * 100
        dd = (sox[-1][1] / max(x[1] for x in sox) - 1) * 100
        us["view"] = {"sum": f"費半前一晚 {c1:+.2f}%，距三個月高點 {dd:+.1f}%。",
                      "link": f"近三個月前一晚費半與隔天台股的相關係數約 {us.get('corr', {}).get('^SOX')}，費半跌 1% 隔天台股平均約動 {us.get('beta')}%。",
                      "watch": "聯準會、美國通膨數據、輝達與博通等 AI 晶片股"}
        tsm = us["series"].get("TSM")
        tw = load(os.path.join(DATA, "data.json"), {}).get("stocks", {}).get("2330", {}).get("r")
        if tsm and tw and us.get("fx"):
            us["adrPrem"] = round((tsm[-1][1] * us["fx"] / 5 / tw[-1][4] - 1) * 100, 2)


# ---------------------------------------------------------------- 盤中報價
def live():
    codes = ["tse_t00.tw"] + [f"tse_{c}.tw" for c in WATCH]
    r = get("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?" + urllib.parse.urlencode({"ex_ch": "|".join(codes), "json": "1", "delay": "0"}), pause=0)
    out = {"t": now_tw().strftime("%Y-%m-%d %H:%M:%S"), "q": {}}
    for x in (r or {}).get("msgArray", []) or []:
        c = x.get("c"); z = num(x.get("z")); y = num(x.get("y"))
        if z is None:
            b = (x.get("b") or "").split("_")[0]
            z = num(b)
        out["q"][c] = {"n": x.get("n"), "p": z, "y": y, "o": num(x.get("o")), "h": num(x.get("h")), "l": num(x.get("l")),
                       "v": num(x.get("v")), "tm": x.get("t")}
    if out["q"]:
        save(os.path.join(DATA, "live.json"), out)
        print("live ok", len(out["q"]))
    else:
        print("live: no quotes")


PUSH_STATE = os.path.join(DATA, "push_state.json")
SITE = CFG.get("site", "")


def pushed_once(key):
    st = load(PUSH_STATE, {})
    if st.get(key):
        return True
    st[key] = now_tw().strftime("%H:%M")
    if len(st) > 60:
        st = dict(sorted(st.items())[-60:])
    save(PUSH_STATE, st)
    return False


def push_close(D):
    import extra_data as X
    topic = CFG.get("ntfy")
    R = D.get("regime")
    if not topic or not R or pushed_once("close-" + D["asof"]):
        return
    nm = {"ov": "隔日沖", "dt": "當沖", "sw": "波段", "lt": "長期"}
    lines = ["｜".join(f"{nm[k]} {R[k]['l']}({R[k]['s']})" for k in nm)]
    P = D.get("picks") or {}
    if P.get("ov"):
        lines.append("隔日沖符合：" + "、".join(f"{x['n']}{x['c']}" for x in P["ov"][:4]))
    if R.get("avoid"):
        lines.append("先不要碰：" + "、".join(f"{x[1]}" for x in R["avoid"][:5]))
    if R.get("events"):
        lines.append("事件：" + "、".join(e[1] for e in R["events"][:3]))
    lines.append("只是環境判斷與條件篩選，不是買賣建議")
    X.push(topic, f"台股盤後 {D['asof'][5:]} 玩法雷達", "\n".join(lines), click=SITE or None)


def push_pre(D):
    import extra_data as X
    topic = CFG.get("ntfy")
    us = D.get("usx") or {}
    S = us.get("series") or {}
    if not topic or "^SOX" not in S or pushed_once("pre-" + now_tw().strftime("%Y-%m-%d")):
        return
    if now_tw().weekday() >= 5:
        return
    c = lambda k: (S[k][-1][1] / S[k][-2][1] - 1) * 100 if k in S and len(S[k]) > 1 else None
    parts = []
    for k, n in (("^SOX", "費半"), ("^IXIC", "那斯達克"), ("TSM", "台積電ADR"), ("NVDA", "輝達")):
        v = c(k)
        if v is not None:
            parts.append(f"{n} {v:+.1f}%")
    if us.get("adrPrem") is not None:
        parts.append(f"ADR溢價 {us['adrPrem']:+.1f}%")
    if "^VIX" in S:
        parts.append(f"VIX {S['^VIX'][-1][1]:.1f}")
    body = "、".join(parts)
    R = D.get("regime") or {}
    if R.get("events"):
        body += "\n今天事件：" + "、".join(e[1] for e in R["events"][:3])
    X.push(topic, "台股盤前：美股收盤重點", body, tags="sunrise", click=SITE or None)


def refresh_regime(D):
    import extra_data as X
    try:
        D["regime"] = X.regime(D, os.path.join(DATA, "regime_hist.json"), CFG)
    except Exception as e:  # noqa: BLE001
        print("  ! regime failed:", e, file=sys.stderr)


def attach_claude(D):
    keep = load(os.path.join(DATA, "claude.json"), {})
    if keep.get("regime"):
        D["regimeAI"] = keep["regime"]
    return keep


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    path = os.path.join(DATA, "data.json")
    prev = load(path, {})
    if mode == "live":
        live()
        return
    if mode == "night":  # 晚上補融資融券、處置注意（證交所較晚公布）
        import extra_data as X
        if not prev.get("index"):
            return
        last_ymd = prev["asof"].replace("-", "")
        tdays = [md_to_ymd(d, now_tw()) for d in [x[0] for x in prev["index"]]]
        mg = X.fetch_margin(last_ymd)
        if mg:
            mg.pop("lim", None)
            prev["margin"] = mg
        rk = X.fetch_risk(tdays)
        if rk:
            prev["risk"] = rk
        pc = X.fetch_pc()
        if pc:
            prev["pc"] = pc
        refresh_regime(prev)
        try:
            print("  events", X.build_events(prev, DATA, False))
        except Exception as e:  # noqa: BLE001
            print("  ! events failed", e, file=sys.stderr)
        attach_claude(prev)
        prev["updated"] = now_tw().strftime("%Y-%m-%d %H:%M")
        save(path, prev)
        print("night ok", bool(mg))
        return
    if mode == "us":
        us = fetch_us(prev.get("index"))
        if us:
            prev["usx"] = us
        news = fetch_news()
        if news:
            prev["news"] = news
        try:
            import us_update
            us_update.main()
        except Exception as e:  # noqa: BLE001
            print("  ! us dashboard failed:", e, file=sys.stderr)
        if prev.get("index"):
            if us:
                us_view(prev["usx"])
            refresh_regime(prev)
            attach_claude(prev)
            prev["updated"] = now_tw().strftime("%Y-%m-%d %H:%M")
            save(path, prev)
            push_pre(prev)
        print("us ok")
        return
    D = build(prev)
    # 保留 Claude 寫的分析（如果有，而且資料日期相同）
    keep = attach_claude(D)
    if keep.get("asof") == D["asof"]:
        for k, v in keep.get("stocks", {}).items():
            D["analysis"]["stocks"][k] = v
        if keep.get("market"):
            D["analysis"]["market"] = keep["market"]
        if keep.get("us") and D.get("usx"):
            D["usx"]["view"] = keep["us"]
        if keep.get("news"):
            D["news"] = keep["news"] + D["news"]
    save(path, D)
    print("full ok", D["asof"], len(D["stocks"]), "stocks")
    if now_tw().hour >= 17:
        push_close(D)


if __name__ == "__main__":
    main()
