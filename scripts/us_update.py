#!/usr/bin/env python3
"""美股儀表板資料：指數、類股、自選股 K 線、評分排行、短線／當沖／長期條件選股、新聞。

用法：python scripts/us_update.py
資料寫到 data/us.json。只用 Python 標準函式庫。
"""
import json, math, os, re, sys, time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update as U  # noqa: E402

CFG = U.CFG
UNIVERSE = CFG.get("us_universe") or (
    "AAPL MSFT NVDA AMZN GOOGL META AVGO TSLA BRK-B JPM LLY V UNH XOM MA COST HD PG JNJ WMT NFLX ABBV BAC CRM ORCL CVX KO "
    "MRK AMD PEP TMO ADBE CSCO LIN ACN MCD ABT WFC DHR TXN QCOM INTU AMGN IBM GE CAT PM NOW ISRG AMAT UNP SPGI GS MS BKNG "
    "HON LOW RTX BLK PFE T VZ NEE SBUX MU LRCX ADI KLAC PANW SNPS CDNS MRVL ASML TSM ARM SMCI DELL ANET PLTR UBER ABNB "
    "SHOP COIN MSTR INTC DIS NKE BA PYPL CMG DE ADP MDLZ GILD REGN VRTX ZS CRWD DDOG SNOW NET MELI ANT SPCX "
    # 擴充：常見熱門股與 ETF，讓自選股可以加更多
    "TMUS CMCSA NFLX SPOT EA TTWO RBLX ROKU SNAP PINS TTD HOOD SOFI AFRM UPST XYZ RIVN LCID NIO XPEV LI BABA PDD JD BIDU SE CPNG "
    "DKNG ZM DOCU TWLO MDB TEAM WDAY HUBS PATH AI IONQ RGTI QBTS SOUN RKLB ASTS LUNR ACHR JOBY OKLO SMR CEG VST GEV ETN VRT CLS "
    "COHR LITE CIEN ON NXPI MCHP STX WDC HPE NTAP TER MPWR GFS UMC ASX AMKR NVO AZN MRNA DXCM CVS CI SCHW C USB AXP COF KKR BX "
    "LMT NOC GD AVAV KTOS OXY SLB COP EOG FCX NEM AA NUE F GM TM RACE HLT MAR CCL RCL DAL UAL LULU "
    "GLD SLV TLT SMH SOXX IWM DIA ARKK TQQQ SQQQ SOXL TSLL NVDL").split()


def big_universe():
    """美股股票池擴大：標普 500 ＋ 那斯達克 100（從維基百科成分股表抓，存 data/us_universe.json，7 天更新一次），再加上上面的熱門清單"""
    import re as _re
    path = os.path.join(U.DATA, "us_universe.json")
    try:
        j = json.load(open(path))
        if time.time() - j.get("ts", 0) < 7 * 86400 and len(j.get("syms", [])) > 400 and j.get("v") == 3:
            return j["syms"]
    except Exception:  # noqa: BLE001
        pass
    syms = []
    csv_ = U.get("https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv", as_json=False, tries=2) or ""
    for line in csv_.splitlines()[1:]:
        t = line.split(",")[0].strip().upper().replace(".", "-")
        if _re.fullmatch(r"[A-Z][A-Z\-]{0,5}", t):
            syms.append(t)
    print("  S&P 500 清單", len(syms))
    for url in ("https://en.wikipedia.org/wiki/Nasdaq-100",):
        html = U.get(url, as_json=False, tries=2) or ""
        m = _re.search(r'<table[^>]*id="constituents".*?</table>', html, _re.S)
        if not m:
            continue
        for row in _re.findall(r"<tr>(.*?)</tr>", m.group(0), _re.S):
            cells = _re.findall(r"<td[^>]*>(.*?)</td>", row, _re.S)
            for cell in cells[:2]:
                t = _re.sub(r"<[^>]+>", "", cell).strip().upper().replace(".", "-")
                if _re.fullmatch(r"[A-Z][A-Z\-]{0,5}", t):
                    syms.append(t)
                    break
    # 再加上全美股市值 100 億美元以上的公司（含 ADR，例如 NOK、TSM、BABA；從 Nasdaq 股票篩選器抓）
    try:
        import urllib.request as _ur
        req = _ur.Request("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=3000&offset=0&marketcap=mega|large",
                          headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
                                   "Accept": "application/json, text/plain, */*"})
        rows = []
        for _try in range(3):
            try:
                d_ = json.loads(_ur.urlopen(req, timeout=90).read()).get("data") or {}
                rows = d_.get("rows") or (d_.get("table") or {}).get("rows") or []
                if rows:
                    break
            except Exception as e2:  # noqa: BLE001
                print("  ! Nasdaq 篩選器重試", _try + 1, e2)
                time.sleep(5)
        n0 = len(syms)
        for r in rows:
            t = (r.get("symbol") or "").strip().upper().replace("/", "-").replace(".", "-")
            try:
                mc = float(str(r.get("marketCap") or "0").replace(",", "") or 0)
            except ValueError:
                mc = 0
            if mc >= 1e10 and _re.fullmatch(r"[A-Z][A-Z\-]{0,5}", t) and not t.endswith(("-W", "-WS", "-U", "-R")):
                syms.append(t)
        print("  Nasdaq 篩選器（市值 ≥ 100 億美元）", len(rows), "筆，新增", len(set(syms)) - len(set(syms[:n0])))
    except Exception as e:  # noqa: BLE001
        print("  ! Nasdaq 篩選器", e)
    # 常見 ADR／熱門股（篩選器抓不到時的保底）
    syms += ["NOK", "ERIC", "TSM", "ASML", "BABA", "PDD", "JD", "BIDU", "NIO", "XPEV", "LI", "SONY", "TM", "HMC", "SAP", "NVO", "AZN", "SHEL", "BP",
             "UL", "HSBC", "RY", "TD", "SHOP", "SPOT", "INFY", "PBR", "VALE", "MUFG", "SMFG", "ARM", "SE", "MELI", "NU", "GRAB", "CPNG", "TCOM",
             "BEKE", "UMC", "ASX", "LOGI", "STLA", "RIO", "BHP", "TTE", "GSK", "SNY", "DEO", "BUD", "NTES", "TME", "FUTU", "TIGR", "BILI", "IQ"]
    ok_screen = len(set(syms)) > 900
    syms = sorted(set(syms))
    if len(syms) > 400:
        with open(path, "w") as fh:
            json.dump({"ts": time.time() if ok_screen else time.time() - 6.9 * 86400, "syms": syms, "v": 3 if ok_screen else 1}, fh)
        return syms
    try:
        return json.load(open(path)).get("syms", [])
    except Exception:  # noqa: BLE001
        return []


try:
    UNIVERSE = list(dict.fromkeys(UNIVERSE + big_universe()))
except Exception as _e:  # noqa: BLE001
    print("  ! big universe", _e)

WATCH = CFG.get("us_watch", ["NVDA", "AAPL", "MSFT", "TSM", "AMD", "AVGO", "MU", "GOOGL", "META", "AMZN", "TSLA", "SPY", "QQQ"])
INDEX = [["^GSPC", "標普 500"], ["^IXIC", "那斯達克"], ["^DJI", "道瓊工業"], ["^SOX", "費城半導體"], ["^RUT", "羅素 2000"],
         ["^VIX", "VIX 恐慌指數"], ["^TNX", "美債 10 年殖利率"], ["DX-Y.NYB", "美元指數"], ["GC=F", "黃金"], ["CL=F", "原油"], ["BTC-USD", "比特幣"]]
SECTORS = [["XLK", "科技"], ["SMH", "半導體"], ["XLC", "通訊服務"], ["XLY", "非必需消費"], ["XLF", "金融"], ["XLV", "醫療保健"],
           ["XLI", "工業"], ["XLE", "能源"], ["XLP", "必需消費"], ["XLB", "原物料"], ["XLU", "公用事業"], ["XLRE", "房地產"]]
NAMES = {"AAPL": "蘋果", "MSFT": "微軟", "NVDA": "輝達", "AMZN": "亞馬遜", "GOOGL": "Alphabet", "META": "Meta", "AVGO": "博通", "TSLA": "特斯拉",
         "BRK-B": "波克夏", "JPM": "摩根大通", "LLY": "禮來", "V": "Visa", "UNH": "聯合健康", "XOM": "埃克森美孚", "MA": "萬事達", "COST": "好市多",
         "HD": "家得寶", "PG": "寶僑", "JNJ": "嬌生", "WMT": "沃爾瑪", "NFLX": "Netflix", "ABBV": "艾伯維", "BAC": "美國銀行", "CRM": "Salesforce",
         "ORCL": "甲骨文", "CVX": "雪佛龍", "KO": "可口可樂", "MRK": "默克", "AMD": "超微", "PEP": "百事", "ADBE": "Adobe", "CSCO": "思科",
         "MCD": "麥當勞", "QCOM": "高通", "INTC": "英特爾", "MU": "美光", "TSM": "台積電 ADR", "ASML": "艾司摩爾", "ARM": "安謀", "PLTR": "Palantir",
         "UBER": "Uber", "COIN": "Coinbase", "DIS": "迪士尼", "NKE": "Nike", "BA": "波音", "PYPL": "PayPal", "AMAT": "應用材料", "LRCX": "科林研發",
         "KLAC": "科磊", "SMCI": "美超微", "DELL": "戴爾", "ANET": "Arista", "IBM": "IBM", "GS": "高盛", "MS": "摩根士丹利", "PFE": "輝瑞",
         "SBUX": "星巴克", "TXN": "德州儀器", "MRVL": "邁威爾", "PANW": "Palo Alto", "CRWD": "CrowdStrike", "MSTR": "Strategy", "ANT": "Anthropic",
         "SPCX": "SpaceX", "TMUS": "T-Mobile", "CMCSA": "康卡斯特", "SPOT": "Spotify", "EA": "藝電", "TTWO": "Take-Two", "RBLX": "Roblox", "ROKU": "Roku",
         "SNAP": "Snap", "PINS": "Pinterest", "TTD": "The Trade Desk", "HOOD": "Robinhood", "SOFI": "SoFi", "AFRM": "Affirm", "UPST": "Upstart", "XYZ": "Block",
         "RIVN": "Rivian", "LCID": "Lucid", "NIO": "蔚來", "XPEV": "小鵬", "LI": "理想汽車", "BABA": "阿里巴巴", "PDD": "拼多多", "JD": "京東", "BIDU": "百度",
         "SE": "Sea", "CPNG": "Coupang", "DKNG": "DraftKings", "ZM": "Zoom", "DOCU": "DocuSign", "TWLO": "Twilio", "MDB": "MongoDB", "TEAM": "Atlassian",
         "WDAY": "Workday", "HUBS": "HubSpot", "PATH": "UiPath", "AI": "C3.ai", "IONQ": "IonQ", "RGTI": "Rigetti", "QBTS": "D-Wave", "SOUN": "SoundHound",
         "RKLB": "Rocket Lab", "ASTS": "AST SpaceMobile", "LUNR": "Intuitive Machines", "ACHR": "Archer", "JOBY": "Joby", "OKLO": "Oklo", "SMR": "NuScale",
         "CEG": "Constellation", "VST": "Vistra", "GEV": "GE Vernova", "ETN": "伊頓", "VRT": "Vertiv", "CLS": "Celestica", "COHR": "Coherent", "LITE": "Lumentum",
         "CIEN": "Ciena", "ON": "安森美", "NXPI": "恩智浦", "MCHP": "微芯", "STX": "希捷", "WDC": "威騰", "HPE": "慧與", "NTAP": "NetApp", "TER": "泰瑞達",
         "MPWR": "芯源", "GFS": "格芯", "UMC": "聯電 ADR", "ASX": "日月光 ADR", "AMKR": "艾克爾", "NVO": "諾和諾德", "AZN": "阿斯特捷利康", "MRNA": "莫德納",
         "DXCM": "德康", "CVS": "CVS", "CI": "信諾", "SCHW": "嘉信", "C": "花旗", "USB": "美國合眾銀行", "AXP": "美國運通", "COF": "第一資本", "KKR": "KKR",
         "BX": "黑石", "LMT": "洛克希德馬丁", "NOC": "諾斯洛普", "GD": "通用動力", "AVAV": "AeroVironment", "KTOS": "Kratos", "OXY": "西方石油", "SLB": "斯倫貝謝",
         "COP": "康菲", "EOG": "EOG", "FCX": "自由港", "NEM": "紐蒙特", "AA": "美國鋁業", "NUE": "紐柯鋼", "F": "福特", "GM": "通用汽車", "TM": "豐田",
         "RACE": "法拉利", "HLT": "希爾頓", "MAR": "萬豪", "CCL": "嘉年華", "RCL": "皇家加勒比", "DAL": "達美航空", "UAL": "聯合航空", "LULU": "Lululemon",
         "GLD": "黃金 ETF", "SLV": "白銀 ETF", "TLT": "20 年美債 ETF", "SMH": "半導體 ETF", "SOXX": "費半 ETF", "IWM": "羅素 2000 ETF", "DIA": "道瓊 ETF",
         "ARKK": "方舟創新 ETF", "TQQQ": "3 倍做多那斯達克", "SQQQ": "3 倍做空那斯達克", "SOXL": "3 倍做多半導體", "TSLL": "2 倍做多特斯拉", "NVDL": "2 倍做多輝達",
         "INTC": "英特爾", "CRWD": "CrowdStrike", "ZS": "Zscaler", "DDOG": "Datadog", "MELI": "MercadoLibre", "VRTX": "福泰製藥", "GILD": "吉利德", "REGN": "再生元",
         "NOK": "諾基亞", "TSM": "台積電 ADR", "SPY": "標普 500 ETF", "QQQ": "那斯達克 100 ETF", "SHOP": "Shopify", "ABNB": "Airbnb", "SNOW": "Snowflake", "NET": "Cloudflare"}
TW_LINK = {"NVDA": "台積電、鴻海、廣達、緯創、緯穎", "AMD": "台積電、日月光、緯創", "AVGO": "台積電、ASIC 設計服務", "MU": "南亞科、華邦電",
           "AAPL": "鴻海、大立光、台積電、和碩", "TSM": "台積電", "MSFT": "廣達、緯穎（雲端伺服器）", "GOOGL": "廣達、緯穎、台積電（TPU）",
           "META": "廣達、緯穎", "AMZN": "緯穎、廣達", "TSLA": "和大、貿聯、台達電", "ASML": "台積電（設備）", "ARM": "台積電、聯發科",
           "QCOM": "台積電、日月光", "SMCI": "緯創、英業達", "DELL": "緯創、仁寶", "ANET": "智邦"}


def chart(sym, rng="1y", div=False):
    q = f"range={rng}&interval=1d" + ("&events=div" if div else "")
    r = U.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?{q}", pause=0.25)
    try:
        R = r["chart"]["result"][0]
        off = R["meta"].get("gmtoffset", 0)
        qd = R["indicators"]["quote"][0]
        rows = []
        M = R["meta"]
        ts_ = R["timestamp"]
        for i, t in enumerate(ts_):
            c = qd["close"][i]
            closed = bool(M.get("regularMarketTime")) and datetime.fromtimestamp(M["regularMarketTime"] + off, timezone.utc).hour >= 16
            if c is None and i == len(ts_) - 1 and M.get("regularMarketPrice") and closed:
                # Yahoo 常常最後一根日 K 的收盤是空的，用 meta 的最新價補（不然整天的資料會停在前一天）
                c = M["regularMarketPrice"]
                for k_, mk in (("high", "regularMarketDayHigh"), ("low", "regularMarketDayLow"), ("volume", "regularMarketVolume")):
                    if qd[k_][i] is None and M.get(mk) is not None:
                        qd[k_][i] = M[mk]
            if c is None:
                continue
            d = datetime.fromtimestamp(t + off, timezone.utc).strftime("%Y-%m-%d")
            rr = lambda k: round(qd[k][i], 4) if qd[k][i] is not None else c
            rows.append([d, rr("open"), rr("high"), rr("low"), round(c, 4), int(qd["volume"][i] or 0)])
        rmt = M.get("regularMarketTime")
        if rmt and M.get("regularMarketPrice") and rows:
            d_ = datetime.fromtimestamp(rmt + off, timezone.utc).strftime("%Y-%m-%d")
            if d_ > rows[-1][0] and datetime.fromtimestamp(rmt + off, timezone.utc).hour >= 16:  # 收盤後才補，盤中不補半天的 K 棒
                p_ = M["regularMarketPrice"]
                rows.append([d_, round(M.get("regularMarketOpen") or p_, 4), round(M.get("regularMarketDayHigh") or p_, 4),
                             round(M.get("regularMarketDayLow") or p_, 4), round(p_, 4), int(M.get("regularMarketVolume") or 0)])
        divs = sum(v["amount"] for v in (R.get("events", {}).get("dividends", {}) or {}).values()
                   if v.get("date", 0) > time.time() - 365 * 86400) if div else 0
        return {"rows": rows, "div": divs, "name": R["meta"].get("shortName") or sym}
    except Exception:  # noqa: BLE001
        return None


def earnings(universe, days=30):
    """美股財報日（Nasdaq 財報日曆，未來 30 天）：{代號: [日期, 盤前/盤後]}"""
    from datetime import date, timedelta as TD
    want, out = set(universe), {}
    d0 = date.today()
    for i in range(days):
        d = d0 + TD(days=i)
        if d.weekday() >= 5:
            continue
        try:
            req = urllib.request.Request(f"https://api.nasdaq.com/api/calendar/earnings?date={d.isoformat()}",
                                         headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
            r = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
            for x in ((r.get("data") or {}).get("rows") or []):
                sym = str(x.get("symbol") or "").upper().replace(".", "-")
                if sym in want and sym not in out:
                    t = str(x.get("time") or "")
                    out[sym] = [d.isoformat(), "盤前" if "pre" in t else "盤後" if "after" in t else "時間未定"]
        except Exception as e:  # noqa: BLE001
            print("  ! earnings", d, e)
        time.sleep(0.3)
    return out


def sma(a, n):
    return sum(a[-n:]) / n if len(a) >= n else None


def rsi(c, n=14):
    if len(c) <= n:
        return None
    g = l = 0.0
    for i in range(1, n + 1):
        x = c[i] - c[i - 1]; g += max(x, 0); l += max(-x, 0)
    g /= n; l /= n
    for i in range(n + 1, len(c)):
        x = c[i] - c[i - 1]; g = (g * (n - 1) + max(x, 0)) / n; l = (l * (n - 1) + max(-x, 0)) / n
    return 100 - 100 / (1 + g / l) if l else 100


def atr_pct(rows, n=14):
    tr = []
    for i in range(1, len(rows)):
        h, l, pc = rows[i][2], rows[i][3], rows[i - 1][4]
        tr.append(max(h - l, abs(h - pc), abs(l - pc)))
    return sum(tr[-n:]) / n / rows[-1][4] * 100 if len(tr) >= n else None


def metrics(sym, d):
    r = d["rows"]
    if len(r) < 10:  # 新上市（例如 Anthropic ANT）資料少也要能查，算不出來的欄位留空
        return None
    c = [x[4] for x in r]; v = [x[5] for x in r]
    p = c[-1]; pr = lambda k: (p / c[-1 - k] - 1) * 100 if len(c) > k else None
    rd = lambda v, n=1: round(v, n) if v is not None else None
    dv20 = sum(a * b for a, b in zip(c[-20:], v[-20:])) / len(c[-20:])
    w = min(20, len(c) - 1)
    up = sum(v[-i] for i in range(1, w + 1) if c[-i] > c[-i - 1]); dn = sum(v[-i] for i in range(1, w + 1) if c[-i] < c[-i - 1])
    hi52, lo52 = max(x[2] for x in r), min(x[3] for x in r)
    ma20, ma50, ma200 = sma(c, 20), sma(c, 50), sma(c, 200)
    return {"c": sym, "n": NAMES.get(sym, d["name"]), "p": round(p, 2), "ch": rd(pr(1), 2), "r5": rd(pr(5)), "r20": rd(pr(20)),
            "r60": rd(pr(60)), "r120": rd(pr(120)),
            "ma20": ma20, "ma50": ma50, "ma200": ma200, "rsi": round(rsi(c) or 50, 1), "atr": round(atr_pct(r) or 0, 2),
            "vr": round(v[-1] / (sum(v[-21:-1]) / len(v[-21:-1])), 2) if sum(v[-21:-1]) else 0, "dv": round(dv20 / 1e6), "ud": round(up / dn, 2) if dn else 3,
            "hi52": hi52, "lo52": lo52, "dh": round((p / hi52 - 1) * 100, 1), "y": round(d["div"] / p * 100, 2) if d["div"] else 0,
            "nh": round((r[-1][2] - p) / p * 100, 2), "a200": bool(ma200 and p > ma200), "a20": bool(ma20 and p > ma20), "gx": bool(ma50 and ma200 and ma50 > ma200),
            "sp": [round(x, 2) for x in c[-30:]]}


def score(U_):
    def rank(k, rev=False):
        a = sorted([x for x in U_ if x.get(k) is not None], key=lambda x: x[k], reverse=rev)
        for i, x in enumerate(a):
            x["p_" + k] = i / (len(a) - 1) * 100 if len(a) > 1 else 50
    for k in ("r5", "r20", "r60", "r120", "ud", "y", "ch"):
        rank(k)
    rank("atr", rev=True)
    for x in U_:
        g = lambda k: x.get("p_" + k, 50)
        x["sT"] = round(g("r20") * .35 + g("r60") * .35 + g("r120") * .3 + (8 if x["a200"] else -8))
        x["sT"] = max(0, min(100, x["sT"]))
        x["sI"] = round(g("ud"))
        x["sV"] = round(g("atr") * .6 + g("y") * .4)
        x["sM"] = round(g("ch") * .5 + g("r5") * .5)
        x["sc"] = round(x["sT"] * .4 + x["sI"] * .2 + x["sV"] * .2 + x["sM"] * .2)
    U_.sort(key=lambda x: -x["sc"])


def slim(x):
    keep = ("c", "n", "p", "ch", "r5", "r20", "r60", "r120", "rsi", "atr", "vr", "dv", "ud", "dh", "y", "nh", "a200", "a20", "gx", "sp", "sc", "sT", "sI", "sV", "sM")
    return {k: x.get(k) for k in keep}


def picks(U_):
    sw = [x for x in U_ if 2 <= x["ch"] and x["nh"] <= 1.5 and x["vr"] >= 1.3 and x["dv"] >= 200 and x["ma20"] and x["p"] > x["ma20"]]
    for x in sw:
        x["s"] = round(x["ch"] * 4 + min(x["vr"], 4) * 6 - x["nh"] * 5 + (6 if x["a200"] else 0))
    sw.sort(key=lambda x: -x["s"])
    dt = [x for x in U_ if x["dv"] >= 1000 and x["atr"] >= 3]
    for x in dt:
        x["s2"] = round(x["atr"] * 10 + math.log10(x["dv"]) * 5)
    dt.sort(key=lambda x: -x["s2"])
    lt = [x for x in U_ if x["a200"] and x["gx"] and (x["r120"] or 0) > 0 and x["atr"] < 3.5 and (x["y"] >= 1 or (x["r120"] or 0) >= 10)]
    for x in lt:
        x["s3"] = x["sc"]
    lt.sort(key=lambda x: -x["s3"])
    def out(a, k):
        return [{**slim(x), k: x[k]} for x in a[:15]]
    return {"nsw": len(sw), "ndt": len(dt), "nlt": len(lt), "sw": out(sw, "s"), "dt": out(dt, "s2"), "lt": out(lt, "s3")}


def auto_text(m):
    trend = "多頭排列" if m["ma20"] and m["ma50"] and m["p"] > m["ma20"] > m["ma50"] else "空頭排列" if m["ma20"] and m["ma50"] and m["p"] < m["ma20"] < m["ma50"] else "盤整"
    view = "偏多" if m["sc"] >= 65 else "中性偏多" if m["sc"] >= 50 else "中性偏空" if m["sc"] >= 35 else "偏空"
    return {"view": view, "sum": f"收盤 {m['p']:,} 美元，{'站上' if m['a200'] else '低於'} 200 日線，短期均線{trend}，RSI {m['rsi']:.0f}，距 52 週高點 {m['dh']:+.1f}%。近 20 日上漲日成交量是下跌日的 {m['ud']} 倍。", "auto": True}


NEWS_Q = ["美股 盤勢", "那斯達克 輝達", "聯準會 利率 美股", "美股 財報", "費半 晶片股"]


RAW = {}


def main():
    out = {"updated": U.now_tw().strftime("%Y-%m-%d %H:%M")}
    print("indices…")
    out["index"] = []
    for sym, nm in INDEX:
        d = chart(sym, "6mo")
        if d and len(d["rows"]) > 2:
            c = [x[4] for x in d["rows"]]
            if sym == "^GSPC":
                out["asof"] = d["rows"][-1][0]
            out["index"].append({"c": sym, "n": nm, "p": c[-1], "ch": round((c[-1] / c[-2] - 1) * 100, 2),
                                 "r20": round((c[-1] / c[-21] - 1) * 100, 1) if len(c) > 21 else None,
                                 "dh": round((c[-1] / max(c) - 1) * 100, 1), "rows": [[x[0], x[4]] for x in d["rows"]]})
    if not out["index"]:
        raise RuntimeError("Yahoo 沒有回應")
    spx = next((x for x in out["index"] if x["c"] == "^GSPC"), None)
    print("sectors…")
    out["sectors"] = []
    for sym, nm in SECTORS:
        d = chart(sym, "3mo")
        if d and len(d["rows"]) > 21:
            c = [x[4] for x in d["rows"]]
            out["sectors"].append([sym, nm, round((c[-1] / c[-2] - 1) * 100, 2), round((c[-1] / c[-6] - 1) * 100, 2), round((c[-1] / c[-21] - 1) * 100, 2)])
    print("watchlist…")
    out["stocks"] = {}
    full = {}
    for s in WATCH:
        d = chart(s, "1y", div=True)
        if d and d["rows"]:
            full[s] = d
            out["stocks"][s] = {"n": NAMES.get(s, d["name"]), "r": d["rows"][-130:], "y": d["div"], "tw": TW_LINK.get(s, "")}
    print("universe…")
    Ulist = []
    global RAW
    RAW = {}
    from concurrent.futures import ThreadPoolExecutor
    todo = sorted(set(UNIVERSE + [w for w in WATCH if w not in ("SPY", "QQQ")]))
    with ThreadPoolExecutor(6) as ex:  # 股票變多（約 600 檔），同時抓 6 檔
        got = dict(zip(todo, ex.map(lambda s: full.get(s) or chart(s, "1y", div=True), todo)))
    for s in todo:
        d = got.get(s)
        if d:
            RAW[s] = d
        m = metrics(s, d) if d else None
        if m:
            Ulist.append(m)
    score(Ulist)
    out["screen"] = {"n": len(Ulist), "top": [slim(x) for x in Ulist[:30]], "bot": [slim(x) for x in Ulist[-10:]],
                     "w": {x["c"]: [x["sc"], x["sT"], x["sI"], x["sV"], x["sM"], i + 1] for i, x in enumerate(Ulist)}}
    out["all"] = {x["c"]: slim(x) for x in Ulist}
    out["picks"] = picks(Ulist)
    need = {x["c"] for x in Ulist[:30] + Ulist[-10:]}
    for k in ("sw", "dt", "lt"):
        need |= {x["c"] for x in out["picks"][k]}
    out["ohlc"] = {}
    for s_ in need:
        if s_ in out["stocks"]:
            continue
        d = full.get(s_) or RAW.get(s_)
        if d:
            out["ohlc"][s_] = [[x[0], round(x[1], 2), round(x[2], 2), round(x[3], 2), round(x[4], 2), x[5]] for x in d["rows"][-130:]]
    allk = {}
    for s_, d in RAW.items():
        if d and d.get("rows"):
            allk[s_] = [NAMES.get(s_, d.get("name") or s_), [[x[0], round(x[1], 2), round(x[2], 2), round(x[3], 2), round(x[4], 2), x[5]] for x in d["rows"][-130:]]]
    U.save(os.path.join(U.DATA, "us_k.json"), allk)
    try:
        out["earn"] = earnings(list(RAW.keys()))
        print("earnings", len(out["earn"]))
    except Exception as e:  # noqa: BLE001
        print("  ! earnings", e)
        out["earn"] = {}
    out["analysis"] = {x["c"]: auto_text(x) for x in Ulist if x["c"] in WATCH}
    out.setdefault("asof", "")
    print("news…")
    seen, news = set(), []
    for q in CFG.get("us_news_queries", NEWS_Q):
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q + " when:3d", "hl": "zh-TW", "gl": "TW", "ceid": "TW:zh-Hant"})
        body = U.get(url, as_json=False, pause=0.4)
        if not body:
            continue
        try:
            root = U.ET.fromstring(body)
        except U.ET.ParseError:
            continue
        for it in root.iter("item"):
            title = re.sub(r"\s+-\s+[^-]+$", "", (it.findtext("title") or "").strip())
            link = (it.findtext("link") or "").strip()
            if not title or title[:24] in seen or not link.startswith("https://"):
                continue
            seen.add(title[:24])
            try:
                dt = datetime.strptime((it.findtext("pubDate") or "")[:25], "%a, %d %b %Y %H:%M:%S").replace(tzinfo=timezone.utc).astimezone(U.TW)
            except ValueError:
                dt = U.now_tw()
            p = sum(k in title for k in U.POS); n = sum(k in title for k in U.NEG)
            news.append([dt.strftime("%m/%d %H:%M"), "利多" if p > n else "利空" if n > p else "中性", title, "", (it.findtext("source") or "Google 新聞").strip(), link, "us", dt.timestamp()])
    news.sort(key=lambda x: -x[7])
    out["news"] = [x[:7] for x in news[:40]]
    keep = U.load(os.path.join(U.DATA, "claude_us.json"), {})
    if keep.get("asof") == out["asof"]:
        out["analysis"].update(keep.get("stocks", {}))
        out["market"] = keep.get("market")
        out["news"] = keep.get("news", []) + out["news"]
    U.save(os.path.join(U.DATA, "us.json"), out)
    print("us dashboard ok", out["asof"], len(Ulist), "stocks")


if __name__ == "__main__":
    main()
