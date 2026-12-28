"""📰 消息雷達：本週大事＋可能的影響、每檔股票最近的消息、突然大漲大跌的可能原因。
輸出到 news 分支的 news.json（網頁直接讀）。

  full：全部美股＋成交值大的台股都重抓新聞（約 10 分鐘）
  fast：只抓本週行事曆、大主題、今天突然大漲大跌的股票（約 1–2 分鐘）

資料來源：Google 新聞 RSS（標題＋時間）、ForexFactory 每週經濟行事曆、Yahoo 日 K、網站自己的日 K／即時報價、證交所重大訊息。
「可能原因」＝大漲大跌前後的新聞裡，跟這檔最相關、方向最符合的標題；是時間上對得起來，不是證明因果。
用法：python scripts/news_watch.py full|fast <輸出資料夾> [push]
"""
import glob, json, os, re, statistics as st, subprocess, sys, threading, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "data")
REPO = os.environ.get("GITHUB_REPOSITORY") or "ryan122812288-netizen/tw-stock-dashboard"
TOKEN = os.environ.get("GITHUB_TOKEN")
RAW = f"https://raw.githubusercontent.com/{REPO}/"
NY, TW = ZoneInfo("America/New_York"), ZoneInfo("Asia/Taipei")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36"}
FAILS = [0]


def log(*a):
    print(datetime.now(TW).strftime("%H:%M:%S"), "news", *a, flush=True)


def http(url, tries=2, timeout=20):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            time.sleep(1.5 * (i + 1))
    FAILS[0] += 1
    return None


def jload(path, d):
    try:
        return json.load(open(path, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return d


def jget(url, d):
    try:
        return json.loads(http(url) or "")
    except Exception:  # noqa: BLE001
        return d


# ---------------------------------------------------------------- 新聞標題：分類、方向、過濾
# (正規式, 類型, 方向 +1/-1/0)；前面的優先
KIND = [
    (r"\b(beats?|tops?|tops|exceeds?|crush\w*)\b.*\b(estimate|expectation|earnings|revenue|forecast|consensus)|better.than.expected|earnings beat|財報.*(優於|超出|亮眼|報喜)|(優於|超出|高於)預期", "財報優於預期", 1),
    (r"\b(miss(es|ed)?|falls? short)\b.*\b(estimate|expectation|earnings|revenue|forecast)|worse.than.expected|earnings miss|財報.*(不如|低於|失色)|(不如|低於|遜於)預期", "財報不如預期", -1),
    (r"(raises?|raised|hikes?|lifts?|boosts?)\b.*\b(guidance|outlook|forecast)|上修.*(財測|展望|目標|營收|獲利)|調高.*(財測|展望)", "上修展望", 1),
    (r"(cuts?|lowers?|lowered|slashes|trims|weak|disappoint\w*|soft)\b.*\b(guidance|outlook|forecast)|(guidance|outlook|forecast)\b.*\b(fails?|disappoint\w*|underwhelm\w*|weak)|下修|調降.*(財測|展望)|展望(保守|不佳)", "下修展望", -1),
    (r"\bupgrad\w+|(raises?|raised|hikes?|lifts?|boosts?|hiked)\b.*\b(price targets?|targets?|pt)\b|initiat\w+.*\b(buy|outperform|overweight)|(調高|調升|上調|上修).*(目標價|評等|評級)|升評|目標價.*(上看|喊到)", "分析師看好", 1),
    (r"\bdowngrad\w+|(cuts?|lowers?|lowered|trims?|slashes)\b.*\b(price targets?|targets?|pt)\b|(調降|下調).*(目標價|評等|評級)|降評", "分析師看壞", -1),
    (r"\b(acquir\w+|acquisition|merger|merge|takeover|buyout|tender offer|to buy .* for \$)\b|併購|收購|合併案|入股", "併購／入股", 0),
    (r"export (ban|control|curb|restriction)s?|出口(管制|禁令|限制)|晶片管制|制裁|sanction", "出口管制／制裁", -1),
    (r"\btariffs?\b|關稅", "關稅", -1),
    (r"\b(lawsuit|sued|sues|probe|investigat\w+|antitrust|subpoena|fraud|short.seller|settle\w*|fined)\b|訴訟|(?<!最新)(?<!民意)調查(?!：)|反壟斷|裁罰|起訴|掏空|違約", "官司／調查", -1),
    (r"\bFDA\b.*\bapprov\w+|approv\w+.*\bFDA\b|核准上市|取得藥證|(三期|二期).*(成功|達標)", "新藥／核准", 1),
    (r"\b(trial fail\w*|rejects?|rejected|complete response letter|recall\w*)\b|解盲失敗|召回|未達(標|主要)", "失敗／召回", -1),
    (r"(stock|share|public) offering|convertible (notes|bond)|dilut\w+|現金增資|私募|可轉債|發行新股|\bGDR\b", "籌資（稀釋）", -1),
    (r"buyback|repurchase|special dividend|(raises?|hikes?|boosts?) .*dividend|庫藏股|買回自家|加發股利|股利創", "買回／股利", 1),
    (r"\b(contract|partnership|partners? with|deal with|wins?|order from|supply agreement|selected by)\b|拿下|大單|接單|訂單|合作|打入.*供應鏈|獲選", "訂單／合作", 1),
    (r"\b(joins?|added to|inclusion|removed from)\b.*\b(S&P|Nasdaq|index)|納入.*(成分股|指數)|剔除.*(成分股|指數)", "指數成分調整", 0),
    (r"\b(CEO|CFO|chief executive)\b.*\b(resign\w*|steps? down|depart\w*|leav\w+|named|appoint\w*|replac\w+)|(執行長|董事長|總經理).*(辭|請辭|換人|接任|下台)", "高層異動", 0),
    (r"\blayoffs?\b|job cuts|裁員", "裁員", 0),
    (r"insider|(CEO|CFO|director) (sells?|buys?|sold|bought)|(董事|高層|大股東).*(賣|買|申報轉讓)", "內部人買賣", 0),
    (r"\b(earnings|quarterly results|revenue|profit)\b|財報|營收|獲利|EPS|法說", "財報／營收", 0),
    (r"火災|火警|爆炸|停工|停電|地震.*(停|損)|駭客|資安事件|\b(factory fire|explosion|cyberattack|outage)\b", "意外事故", -1),
    (r"處置|注意股|警示股|暫停交易", "處置／注意股", -1),
    (r"\b(launch\w*|unveil\w*|new (chip|product|model|drug))\b|新品|發表|量產|推出", "新產品", 0),
]
KIND = [(re.compile(a, re.I), b, c) for a, b, c in KIND]
UPW = re.compile(r"\b(surg\w+|soar\w*|jump\w*|rall(y|ies|ied)|climb\w*|gains?|pops?|spik\w+|rises?|rose|up \d|higher|record high|highest since|skyrocket\w*|rockets?)\b|漲停|大漲|飆|勁揚|強攻|創高|攻頂|噴|急拉|上漲|走高|走揚", re.I)
DNW = re.compile(r"\b(plung\w+|tumbl\w+|slump\w*|sinks?|sank|drops?|dropped|falls?|fell|slid\w*|crash\w*|plummet\w*|down \d|lower|sell-?off|retreats?|declin\w+|tank\w*)\b|跌停|大跌|重挫|暴跌|崩|殺|下跌|走低|摔|翻黑|失守|賣壓", re.I)
WHY = re.compile(r"\bwhy\b|here'?s what|what happened|\bafter\b|\bon (news|report|strong|weak)|為何|為什麼|原因|關鍵|主因|受惠|受.*(影響|衝擊|激勵|拖累)|怎麼了", re.I)
JUNK = re.compile(r"class action|shareholder alert|law (firm|offices)|legal investigation|investors who lost|lead plaintiff|deadline alert|price forecast|should you buy|buy, sell,? or hold|price and data|\b\d{3,}\.000 (put|call)|interactive stock chart|stock futures|stock price,? (news|quote|today)|options? chain|HOSE:|"
                  r"price prediction|stock analysis$|dividend settlement|holdings? (in|by)|shares (sold|bought|acquired|purchased) by|(buys|sells|acquires|purchases) .*shares of|position (in|raised|lowered|cut)|"
                  r"爆料同學會|同買日報|同賣日報|買賣超排行|即時行情|股價走勢圖|技術分析圖|討論區|個股概覽|股票代號查詢|moomoo|投資人討論|Stock Quote", re.I)
GOODSRC = re.compile(r"CNBC|Reuters|Bloomberg|WSJ|Wall Street Journal|Barron|MarketWatch|Investor'?s Business|Associated Press|AP News|Financial Times|Yahoo Finance|Nasdaq|Seeking Alpha|"
                     r"經濟日報|工商時報|鉅亨|中央社|自由財經|聯合新聞|MoneyDJ|中時|財訊|科技新報|ETtoday|TVBS|Yahoo股市", re.I)


def classify(t):
    """標題 → (類型, 方向)。方向優先看漲跌字眼，再看類型本身。"""
    kind, k = "", 0
    for r, n, s in KIND:
        if r.search(t):
            kind, k = n, s
            break
    u, d = bool(UPW.search(t)), bool(DNW.search(t))
    pol = 1 if u and not d else -1 if d and not u else k
    if k * pol < 0:   # 類型跟股價方向相反（例如「財報優於預期但大跌」）：類型改成中性的說法
        kind = {"財報優於預期": "財報", "財報不如預期": "財報", "分析師看好": "分析師意見", "分析師看壞": "分析師意見", "上修展望": "財測展望", "下修展望": "財測展望"}.get(kind, kind)
    return kind, pol


def gnews(q, zh):
    p = {"q": q, "hl": "zh-TW", "gl": "TW", "ceid": "TW:zh-Hant"} if zh else {"q": q, "hl": "en-US", "gl": "US", "ceid": "US:en"}
    body = http("https://news.google.com/rss/search?" + urllib.parse.urlencode(p))
    time.sleep(0.25)
    if not body:
        return []
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return []
    out = []
    for it in root.iter("item"):
        src = (it.findtext("source") or "").strip()
        t = (it.findtext("title") or "").strip()
        if src and t.endswith(" - " + src):
            t = t[: -len(src) - 3]
        else:
            t = re.sub(r"\s+-\s+[^-]+$", "", t)
        link = (it.findtext("link") or "").strip()
        try:
            ts = int(parsedate_to_datetime(it.findtext("pubDate")).timestamp())
        except Exception:  # noqa: BLE001
            continue
        if t and link.startswith("https://") and not JUNK.search(t + " " + src):
            out.append((ts, t[:170], src[:30], link))
    return out


GENERIC = {"american", "first", "general", "united", "national", "international", "global", "the", "new", "public", "southern", "western", "north", "northern", "advanced", "applied", "digital",
           "capital", "energy", "target", "block", "gap", "best", "news", "constellation", "universal", "royal", "live", "host", "summit", "texas", "bank", "delta", "consolidated", "liberty", "match",
           "progressive", "quest", "principal", "ball", "ford", "visa", "gen", "waters", "federal", "fox", "ross", "carrier", "trade", "smart", "super", "ameri", "virginia", "take", "electronic", "data", "city"}


def short_en(n):
    n = re.sub(r"^The\s+", "", re.sub(r"\(.*?\)?$", "", n or ""))
    n = re.sub(r"[,.]?\s+(Inc|Corp|Corporation|Company|Co|Ltd|Limited|plc|PLC|N\.?V|S\.?A|Holdings?|Group|Incorporated|LLC|L\.?P|AG|SE|Class|Common|The|Trust|ADR|American Depositary).*$", "", n.strip()).strip(" ,.")
    w = n.split()
    if not w:
        return ""
    return w[0] if len(w[0]) >= 4 and w[0].lower() not in GENERIC else " ".join(w[:2])


def relevant(t, sym, names):
    if sym and re.search(rf"(?<![A-Za-z0-9]){re.escape(sym)}(?![A-Za-z0-9])", t) and (len(sym) >= 3 or re.search(rf"[(:$]\s?{re.escape(sym)}\b", t)):
        return True
    for n in names:
        if not n:
            continue
        if re.search(r"[\u4e00-\u9fff]", n):
            # 兩個字的公司名常是一般詞（例如「全新」），要同時出現代號或股市用語才算
            if n in t and (len(n) >= 3 or (sym and sym in t) or re.search(r"股|漲|跌|營收|外資|投信|法人|目標價|獲利|EPS|財報|訂單", t)):
                return True
        elif re.search(rf"\b{re.escape(n)}\b", t):
            return True
    return False


def pack(items, sym, names, k=6):
    """去重、過濾不相關，挑最重要的幾則：[時間, 類型, 方向, 標題, 來源, 連結]"""
    now, seen, L = time.time(), set(), []
    for ts, t, src, link in items:
        key = re.sub(r"\W", "", t.lower())[:26]
        if key in seen or not relevant(t, sym, names):
            continue
        seen.add(key)
        kind, pol = classify(t)
        age = max(0, now - ts) / 86400
        s = (3 if kind else 0) + (1.5 if WHY.search(t) else 0) + (1 if GOODSRC.search(src) else 0) + (1 if UPW.search(t) or DNW.search(t) else 0) - age * 0.6
        L.append((s, [ts, kind, pol, t, src, link]))
    L.sort(key=lambda x: -x[0])
    return sorted([x[1] for x in L[:k]], key=lambda x: -x[0])


# ---------------------------------------------------------------- 本週大事
# 正規式 → 中文名, 說明, 偏多情況, 偏空情況, 影響的股票, 重要度, 歷史統計
SEMI = {"us": ["NVDA", "AMD", "AVGO", "MU", "TSM"], "tw": ["2330", "2454", "3711"]}
GROW = {"us": ["NVDA", "TSLA", "MSFT", "AMZN", "PLTR"], "tw": ["2330", "2454", "2382"]}
RATE = {"us": ["JPM", "BAC", "DHI", "HD"], "tw": ["2881", "2882", "2330"]}
EV = [
    (r"FOMC Meeting Minutes", "聯準會會議紀錄", "看上次利率會議官員怎麼討論：偏向升息還是降息、擔不擔心通膨。", "比預期溫和（不急著升息、擔心景氣）→ 利率下降，科技股、費半比較容易漲", "比預期強硬（擔心通膨、可能再升息）→ 利率上升，高本益比科技股先跌，台股隔天跟著有壓力", GROW, 3, "min"),
    (r"Federal Funds Rate|FOMC Statement|FOMC Press|FOMC Economic", "聯準會利率決議", "決定美國利率，是影響全球股市最大的定期事件。", "降息或談話溫和 → 股市容易漲", "升息或談話強硬 → 股市容易跌", GROW, 3, "fomc"),
    (r"^(Core )?CPI [my]/[my]|^CPI", "美國消費者物價（CPI）", "通膨數據，決定聯準會接下來升息或降息。", "低於預期 → 利率下降，科技股受惠", "高於預期 → 利率上升，科技股、費半有壓力", GROW, 3, "cpi"),
    (r"Core PCE|PCE Price", "美國 PCE 物價", "聯準會最看重的通膨指標。", "低於預期 → 股市偏多", "高於預期 → 股市偏空", GROW, 3, None),
    (r"^(Core )?PPI", "美國生產者物價（PPI）", "上游通膨，會影響市場對 CPI 的猜測。", "低於預期 → 偏多", "高於預期 → 偏空", GROW, 2, None),
    (r"Non-Farm Employment|^Unemployment Rate|Average Hourly", "美國非農就業", "看就業市場強不強。", "溫和、不太熱也不太冷 → 偏多", "太熱（怕升息）或太冷（怕衰退）→ 偏空", GROW, 3, "nfp"),
    (r"ADP", "小非農（ADP 就業）", "非農前的預告。", "接近預期 → 影響小", "差很多 → 市場先反應", GROW, 2, None),
    (r"Unemployment Claims", "美國初領失業金", "每週一次，看裁員有沒有變多。", "低於預期＝就業還穩", "突然大增 → 擔心景氣", RATE, 1, None),
    (r"JOLTS", "美國職缺數（JOLTS）", "看企業還缺不缺人。", "溫和下降 → 降息機會變大", "大幅升高 → 擔心升息", GROW, 2, None),
    (r"ISM Manufacturing PMI", "美國 ISM 製造業", "50 以上代表製造業擴張。", "高於預期 → 景氣股受惠", "低於 50 又變差 → 擔心景氣", {"us": ["CAT", "GE", "MU"], "tw": ["2330", "2308"]}, 2, None),
    (r"ISM Services PMI", "美國 ISM 服務業", "服務業占美國經濟最大。", "高於預期 → 景氣穩", "低於預期 → 擔心景氣", GROW, 2, None),
    (r"Flash (Manufacturing|Services) PMI|Final (Manufacturing|Services) PMI", "PMI 採購經理人指數", "50 以上代表擴張。", "高於預期 → 偏多", "低於預期 → 偏空", SEMI, 1, None),
    (r"Chicago PMI", "芝加哥採購經理人指數", "ISM 製造業的先行參考。", "高於預期 → 景氣股受惠", "低於 50 → 擔心製造業", {"us": ["CAT", "DE", "GE"], "tw": ["2308"]}, 1, None),
    (r"CB Consumer Confidence|UoM Consumer", "美國消費者信心", "看美國人敢不敢花錢。", "高於預期 → 消費股受惠", "明顯變差 → 消費股有壓力", {"us": ["AMZN", "WMT", "COST", "NKE"], "tw": ["2317"]}, 2, None),
    (r"Retail Sales", "零售銷售", "看民眾消費力道。", "高於預期 → 消費股受惠", "低於預期 → 擔心景氣", {"us": ["AMZN", "WMT", "TGT"], "tw": ["2317"]}, 2, None),
    (r"GDP", "GDP 經濟成長率", "整體經濟成長。", "高於預期 → 景氣穩", "低於預期 → 擔心衰退", GROW, 2, None),
    (r"Crude Oil Inventories", "美國原油庫存", "影響油價。", "庫存大減 → 油價漲，石油股受惠", "庫存大增 → 油價跌，航空股受惠", {"us": ["XOM", "CVX", "DAL"], "tw": ["6505", "2610"]}, 1, None),
    (r"HPI|Home Sales|Building Permits|Housing Starts", "美國房市數據", "看高利率有沒有壓垮房市。", "優於預期 → 建商、家居股受惠", "變差 → 房市股有壓力", {"us": ["DHI", "LEN", "HD"], "tw": []}, 1, None),
    (r"Goods Trade Balance|Trade Balance", "美國貿易收支", "看進出口，也會影響關稅話題。", "逆差縮小 → 影響偏中性", "逆差擴大 → 容易再談關稅", {"us": ["AAPL", "CAT"], "tw": ["2330", "2317"]}, 1, None),
    (r"Fed Chair|FOMC Member|President .* Speaks", "聯準會官員談話", "談話可能透露升降息方向。", "語氣溫和 → 偏多", "語氣強硬 → 偏空", GROW, 2, None),
    (r"Wholesale Inventories|Factory Orders|Durable Goods", "美國庫存／訂單", "看企業拉貨力道。", "訂單強 → 景氣股受惠", "訂單弱 → 擔心景氣", {"us": ["CAT", "GE"], "tw": ["2308"]}, 1, None),
]
CN_EV = [(r"Manufacturing PMI", "中國製造業 PMI", "50 以上代表擴張，影響原物料和中概股。", "高於 50 → 塑化、鋼鐵、航運受惠", "低於 50 又變差 → 原物料股有壓力", {"us": ["BABA", "FCX"], "tw": ["1301", "2002", "2603"]}, 2),
         (r"CPI|PPI|GDP|Retail|Industrial|Trade Balance|Loan Prime", "中國經濟數據", "看中國需求強不強。", "優於預期 → 原物料、中概股受惠", "差 → 原物料股有壓力", {"us": ["BABA", "FCX"], "tw": ["1301", "2002", "2603"]}, 1)]
JP_EV = [(r"BOJ (Policy|Outlook|Press|Gov)|Monetary Policy Statement", "日本央行利率決議／談話", "日圓急升時，借日圓買股票的資金會撤出。", "不升息 → 日圓穩，股市壓力小", "升息或強硬 → 日圓急升，亞股容易跟著跌", {"us": ["NVDA"], "tw": ["2330"]}, 2),
         (r"BOJ Summary of Opinions", "日本央行會議意見摘要", "看日本央行還會不會升息。", "語氣保守 → 影響小", "強烈暗示升息 → 日圓升、亞股有壓力", {"us": [], "tw": ["2330"]}, 1)]

FOMC = ("2023-02-01 2023-03-22 2023-05-03 2023-06-14 2023-07-26 2023-09-20 2023-11-01 2023-12-13 2024-01-31 2024-03-20 2024-05-01 2024-06-12 2024-07-31 2024-09-18 2024-11-07 2024-12-18 "
        "2025-01-29 2025-03-19 2025-05-07 2025-06-18 2025-07-30 2025-09-17 2025-10-29 2025-12-10 2026-01-28 2026-03-18 2026-04-29 2026-06-17 2026-07-29 2026-09-16 2026-10-28").split()
MIN_FIX = {"2023-11-01": "2023-11-21", "2024-11-07": "2024-11-26", "2025-12-10": "2025-12-30"}
CPI = ("2024-01-11 2024-02-13 2024-03-12 2024-04-10 2024-05-15 2024-06-12 2024-07-11 2024-08-14 2024-09-11 2024-10-10 2024-11-13 2024-12-11 2025-01-15 2025-02-12 2025-03-12 2025-04-10 "
       "2025-05-13 2025-06-11 2025-07-15 2025-08-12 2025-09-11 2025-10-24 2025-12-18 2026-01-13 2026-02-13 2026-03-11 2026-04-10 2026-10-14 2026-11-10 2026-12-10").split()
NFP = ("2024-01-05 2024-02-02 2024-03-08 2024-04-05 2024-05-03 2024-06-07 2024-07-05 2024-08-02 2024-09-06 2024-10-04 2024-11-01 2024-12-06 2025-01-10 2025-02-07 2025-03-07 2025-04-04 "
       "2025-05-02 2025-06-06 2025-07-03 2025-08-01 2025-09-05 2025-11-20 2025-12-16 2026-01-09 2026-02-11 2026-03-06 2026-05-08 2026-06-05 2026-07-02 2026-10-02 2026-12-04").split()


def yday(sym, rng="4y"):
    j = jget(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=1d", None)
    try:
        r = j["chart"]["result"][0]
        off = r["meta"].get("gmtoffset", 0)
        return {time.strftime("%Y-%m-%d", time.gmtime(t + off)): c for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c}
    except Exception:  # noqa: BLE001
        return {}


def rets(D):
    k = sorted(D)
    return {b: (D[b] / D[a] - 1) * 100 for a, b in zip(k, k[1:])}


def hist_stats():
    """歷史上這類事件公布那天，標普、費半、隔天台股實際動多少（跟平常日比）"""
    mins = [MIN_FIX.get(d) or (date.fromisoformat(d) + timedelta(days=21)).isoformat() for d in FOMC]
    G, S, T = rets(yday("^GSPC")), rets(yday("^SOX")), rets(yday("^TWII"))
    if len(G) < 300:
        return {}
    tk = sorted(T)
    out = {}
    def avg(x):
        return round(sum(x) / len(x), 2) if x else None
    med = lambda x: round(st.median(x), 2) if x else None   # 用中位數：一兩天的極端行情（例如 2025/4/9 關稅暫緩）不會把平均拉歪
    base = {"g": med([abs(v) for v in G.values()]), "s": med([abs(v) for v in S.values()]), "t": med([abs(v) for v in T.values()])}
    for k, ds in (("fomc", FOMC), ("min", mins), ("cpi", CPI), ("nfp", NFP)):
        g = [G[d] for d in ds if d in G]
        s = [S[d] for d in ds if d in S]
        t = [T[x] for x in (next((z for z in tk if z > d), None) for d in ds if d in G) if x]
        if len(g) >= 8:
            out[k] = {"n": len(g), "g": med([abs(v) for v in g]), "s": med([abs(v) for v in s]), "t": med([abs(v) for v in t]), "up": round(sum(v > 0 for v in g) / len(g) * 100),
                      "sup": round(sum(v > 0 for v in s) / max(1, len(s)) * 100), "gmax": round(max(g), 1), "gmin": round(min(g), 1)}
    out["base"] = base
    return out


def week_events(D, prev):
    raw = jget("https://nfs.faireconomy.media/ff_calendar_thisweek.json", None)
    if not isinstance(raw, list) or not raw:
        return None
    E, seen = [], set()
    for x in raw:
        ctry, title = x.get("country"), x.get("title") or ""
        try:
            t = datetime.fromisoformat(x["date"]).astimezone(TW)
        except Exception:  # noqa: BLE001
            continue
        table = EV if ctry == "USD" else CN_EV if ctry == "CNY" else JP_EV if ctry == "JPY" else None
        if table is None or x.get("impact") == "Holiday":
            continue
        for row in table:
            if re.search(row[0], title):
                nm = row[1]
                key = (nm, t.date())
                val = [title, x.get("forecast") or "", x.get("previous") or ""]
                if key in seen:
                    next(e for e in E if e["n"] == nm and e["d"] == t.strftime("%Y-%m-%d"))["v"].append(val)
                    break
                seen.add(key)
                lv = max(row[6], 3 if x.get("impact") == "High" else 2 if x.get("impact") == "Medium" else 1)
                E.append({"d": t.strftime("%Y-%m-%d"), "t": t.strftime("%H:%M"), "ts": int(t.timestamp()), "n": nm, "w": row[2], "up": row[3], "dn": row[4], "st": row[5], "lv": lv,
                          "v": [val], "h": row[7] if len(row) > 7 else None, "c": ctry})
                break
    # 這週範圍：以行事曆裡的日期為準
    mon = datetime.now(NY).date()
    ds = sorted(datetime.fromisoformat(x["date"]).date() for x in raw if x.get("date"))
    if ds:
        mid = ds[len(ds) // 2]
        mon = mid - timedelta(days=mid.weekday())
    days = [(mon + timedelta(days=i)).isoformat() for i in range(7)]
    for d, mk, nm in CLOSED:
        if d in days:
            E.append({"d": d, "t": "", "ts": int(datetime.fromisoformat(d + "T00:00:00+08:00").timestamp()), "n": nm, "w": "休市前後交易量少，沒有什麼消息股價也可能突然跳動。", "up": "", "dn": "", "st": {}, "lv": 2, "v": [], "c": mk})
    # 台股：除權息（成交值大的）、股東會、結算、月營收
    close = {}
    fs = sorted(glob.glob(os.path.join(DATA, "kcache", "*.json")))
    if fs:
        close = jload(fs[-1], {})
    big = lambda c: (close.get(c) or [0] * 7)[6] or 0 if len(close.get(c) or []) > 6 else 0
    by = {}
    for x in D.get("exr") or []:
        d = f"{x[0][:4]}-{x[0][4:6]}-{x[0][6:]}"
        if d in days and (big(x[1]) >= 1 or x[1] in ("0050", "0056", "00878", "00919")):
            by.setdefault(d, []).append((big(x[1]), x[1], x[2], x[3], x[4]))
    for d, L in by.items():
        L.sort(reverse=True)
        E.append({"d": d, "t": "09:00", "ts": int(datetime.fromisoformat(d + "T09:00:00+08:00").timestamp()), "n": "台股除權息：" + "、".join(f"{x[2]}{f' {x[4]:g} 元' if x[4] else ''}" for x in L[:6]) + (f" 等 {len(L)} 檔" if len(L) > 6 else ""),
                  "w": "除息當天開盤價會先扣掉股利，看起來像下跌但不是利空。", "up": "很快漲回除息前價格（填息）→ 買盤強", "dn": "一直沒漲回來（貼息）→ 買盤弱", "st": {"tw": [x[1] for x in L[:6]]}, "lv": 1, "v": [], "c": "TW"})
    for i in range(7):
        d = mon + timedelta(days=i)
        if d.weekday() == 2 and 15 <= d.day <= 21:
            E.append({"d": d.isoformat(), "t": "13:30", "ts": int(datetime.fromisoformat(d.isoformat() + "T13:30:00+08:00").timestamp()), "n": "台指期結算日", "w": "期貨、選擇權到期，尾盤容易大幅震盪。", "up": "", "dn": "", "st": {"tw": ["2330"]}, "lv": 2, "v": [], "c": "TW"})
        if d.weekday() == 4 and 15 <= d.day <= 21:
            E.append({"d": d.isoformat(), "t": "", "ts": int(datetime.fromisoformat(d.isoformat() + "T21:30:00+08:00").timestamp()), "n": "美股選擇權到期日", "w": "成交量放大，開盤和收盤附近容易震盪。", "up": "", "dn": "", "st": {}, "lv": 1, "v": [], "c": "USD"})
        if d.day == 10:
            E.append({"d": d.isoformat(), "t": "", "ts": int(datetime.fromisoformat(d.isoformat() + "T00:00:00+08:00").timestamp()), "n": "台股上月營收公布截止", "w": "上市櫃公司每月 10 日前要公布上個月營收。", "up": "年增、月增都成長 → 容易被買", "dn": "明顯衰退 → 容易被賣", "st": {"tw": ["2330", "2454", "2317"]}, "lv": 2, "v": [], "c": "TW"})
    E.sort(key=lambda e: (e["d"], e["t"] or "00:00", -e["lv"]))
    return {"from": days[0], "to": days[4], "e": E}


CLOSED = [("2027-01-01", "US", "美股休市（元旦）"), ("2027-01-01", "TW", "台股休市（元旦）"), ("2027-01-18", "US", "美股休市（馬丁路德金恩日）"), ("2027-02-15", "US", "美股休市（總統日）"),
          ("2027-03-26", "US", "美股休市（耶穌受難日）"), ("2027-05-31", "US", "美股休市（陣亡將士紀念日）"), ("2027-07-05", "US", "美股休市（獨立紀念日補假）"), ("2027-09-06", "US", "美股休市（勞動節）"),
          ("2027-11-25", "US", "美股休市（感恩節）"), ("2027-12-24", "US", "美股休市（聖誕節補假）")]

# ---------------------------------------------------------------- 正在發酵的大主題
THEMES = [
    ("晶片出口管制", "晶片 出口管制", r"出口管制|晶片.*(管制|禁令|法案)|管制.*晶片", "放寬或延後 → 輝達、超微和台積電供應鏈鬆一口氣", "變嚴格 → 賣中國的部分營收受影響，中國也可能反制（稀土、材料）", {"us": ["NVDA", "AMD", "AVGO", "MU", "ASML", "AMAT", "LRCX", "TSM"], "tw": ["2330", "3711", "2382", "3231", "2454"]}),
    ("關稅／301 調查", "美國 關稅 台灣", r"關稅|301", "豁免或調低 → 出口股受惠", "擴大到半導體、電子 → 出口股、蘋果供應鏈有壓力", {"us": ["AAPL", "NKE", "CAT", "TSLA"], "tw": ["2330", "2317", "2308", "2382"]}),
    ("聯準會利率", "聯準會 利率", r"聯準會|Fed|升息|降息|殖利率", "降息機會變大 → 科技股、成長股受惠", "可能再升息 → 高本益比股票、費半先跌", {"us": ["NVDA", "TSLA", "PLTR", "JPM"], "tw": ["2330", "2881", "2882"]}),
    ("AI 資本支出", "AI 資本支出 雲端 資料中心", r"AI|人工智慧|資料中心|資本支出|算力", "大廠繼續加碼 → 伺服器、散熱、電源、晶圓代工受惠", "砍支出或被質疑泡沫 → AI 供應鏈一起跌", {"us": ["NVDA", "MSFT", "AMZN", "GOOGL", "META", "ORCL", "VRT"], "tw": ["2330", "2382", "3231", "2308", "3017", "3324"]}),
    ("記憶體漲跌價", "記憶體 DRAM 報價", r"DRAM|記憶體|NAND|HBM", "報價續漲 → 美光、南亞科、華邦電受惠", "報價見頂或轉跌 → 記憶體股反轉很快", {"us": ["MU", "SNDK", "WDC"], "tw": ["2408", "2344", "3260", "8299"]}),
    ("油價／中東", "油價 中東", r"油價|原油|OPEC|中東|伊朗|荷莫茲", "局勢降溫 → 油價跌，航空、消費股受惠", "衝突升高 → 油價漲，通膨又起、股市有壓力", {"us": ["XOM", "CVX", "DAL", "UAL"], "tw": ["6505", "2610", "2618"]}),
    ("台海／兩岸", "台海 共軍 台股", r"台海|共軍|軍演|兩岸|封鎖", "緊張降溫 → 外資回流", "軍演或衝突升高 → 台股、台積電 ADR 先跌，軍工股反而漲", {"us": ["TSM", "LMT"], "tw": ["2330", "2634", "8033"]}),
    ("日圓／日本央行", "日本央行 升息 日圓", r"日圓|日銀|日本央行|BOJ", "不急著升息 → 資金穩定", "升息、日圓急升 → 借日圓買股票的資金撤出，亞股容易急跌", {"us": ["NVDA"], "tw": ["2330"]}),
]


def themes(day_ch):
    def one(T):
        n, q, pat, up, dn, stx = T
        it, seen, L = gnews(q + " when:3d", True), set(), []
        rg, now = re.compile(pat, re.I), time.time()
        for ts, t, src, link in it:
            k = re.sub(r"\W", "", t)[:14]
            if not rg.search(t) or k in seen:
                continue
            seen.add(k)
            L.append((ts, t, src, link))
        d1 = sum(now - x[0] < 86400 for x in L)
        g = sorted(L, key=lambda x: -(x[0] / 86400 + (1.2 if GOODSRC.search(x[2]) else 0) + (0.5 if WHY.search(x[1]) or DNW.search(x[1]) or UPW.search(x[1]) else 0)))[:4]
        g.sort(key=lambda x: -x[0])
        pn = sum(classify(x[1])[1] > 0 for x in L)
        nn = sum(classify(x[1])[1] < 0 for x in L)
        return {"n": n, "c1": d1, "c3": len(L), "full": len(it) >= 95, "pn": pn, "nn": nn, "up": up, "dn": dn, "st": stx, "a": [list(x) for x in g]}
    with ThreadPoolExecutor(3) as ex:
        R = [r for r in ex.map(one, THEMES) if r["c3"]]
    R.sort(key=lambda r: -(r["c1"] * 2 + r["c3"]))
    return R


# ---------------------------------------------------------------- 突然大漲大跌
def load_px():
    """兩個市場的日 K：{m: {code: (名稱, [[日期, 收盤, 成交值億], ...])}}（美股成交值用億美元）"""
    P = {"tw": {}, "us": {}}
    for f in sorted(glob.glob(os.path.join(DATA, "kcache", "*.json"))):
        d = os.path.basename(f)[:8]
        d = f"{d[:4]}-{d[4:6]}-{d[6:]}"
        for c, r in jload(f, {}).items():
            if len(c) == 4 and c.isdigit() and not c.startswith("00"):
                P["tw"].setdefault(c, (r[5], []))[1].append([d, r[3], (r[6] if len(r) > 6 else 0) or 0, r[0]])
    for c, v in jload(os.path.join(DATA, "us_k.json"), {}).items():
        if not c.startswith("^") and "倍" not in (v[0] or ""):
            P["us"][c] = (v[0] or c, [[r[0], r[4], r[4] * r[5] / 1e8, r[1]] for r in v[1]])
    return P


def add_live(P):
    """把今天的即時價接到日 K 後面；回傳 (今天日期, 盤前盤後變動)"""
    ext, asof = {}, {}
    U = jget(RAW + "live-us/us_live.json?t=%d" % time.time(), {}) or {}
    phase = (U.get("intra") or {}).get("phase") or ""
    asof["us"] = U.get("t")
    now = datetime.now(NY)
    for c, q in (U.get("q") or {}).items():
        if c not in P["us"] or not q or not q[0]:
            continue
        R = P["us"][c][1]
        # 正常盤價格屬於哪一天：盤前、夜盤時 q[0] 還是上一個收盤
        if phase in ("盤中", "盤後") and U.get("day") and R and U["day"] > R[-1][0] and date.fromisoformat(U["day"]).weekday() < 5:
            R.append([U["day"], q[0], q[0] * (q[5] or 0) / 1e8, q[2]])
        if phase in ("盤前", "盤後", "夜盤") and len(q) > 6 and q[6]:
            ext[c] = (round((q[6] / q[0] - 1) * 100, 2), phase, q[6])
    if now.weekday() >= 5:
        ext = {}
    L = jget(RAW + "live/live.json?t=%d" % time.time(), {}) or {}
    asof["tw"] = L.get("t")
    d = (L.get("t") or "")[:10]
    if d and (L.get("t") or "")[11:16] >= "09:05":
        Q = {c: (v.get("p"), v.get("v"), v.get("o")) for c, v in (L.get("q") or {}).items() if v}
        Q.update({c: (v[0], v[5], v[2]) for c, v in (L.get("qa") or {}).items() if v and c not in Q})
        # 休市日的報價是上一個收盤（幾乎每檔都沒變），不能當成新的一天
        cmp_ = [abs(p / P["tw"][c][1][-1][1] - 1) < 1e-6 for c, (p, v, o) in Q.items() if c in P["tw"] and p and P["tw"][c][1] and P["tw"][c][1][-1][1]]
        if cmp_ and sum(cmp_) / len(cmp_) > 0.7:
            Q = {}
        for c, (p, v, o) in Q.items():
            if c in P["tw"] and p and P["tw"][c][1] and d > P["tw"][c][1][-1][0]:
                P["tw"][c][1].append([d, p, p * (v or 0) / 1e5, o or p])   # v：張 → 億元
    return ext, asof


def big_moves(P, D):
    """最近 6 個交易日的突然大變動，和回測：大變動之後 5 天通常怎樣"""
    ind = D.get("ind") or {}
    out, bt = {}, {}
    for m in ("tw", "us"):
        days = sorted({r[0] for _, R in P[m].values() for r in R[-12:]})[-6:]
        lim, amt = (6.0, 3.0) if m == "tw" else (5.0, 1.0)
        B = {1: [], -1: []}
        allr = {}
        series = {}
        for c, (n, R) in P[m].items():
            rr = {}
            for a, b in zip(R, R[1:]):
                if a[1] and b[1]:
                    x = (b[1] / a[1] - 1) * 100
                    if abs(x) < 60:
                        rr[b[0]] = x
                        allr.setdefault(b[0], []).append(x)
            series[c] = rr
        mk = {d: sum(v) / len(v) for d, v in allr.items() if len(v) > 50}
        L, G = [], {}
        for c, rr in series.items():
            if ind.get(c) and m == "tw":
                for d in days:
                    if d in rr:
                        G.setdefault((ind[c], d), []).append(rr[d])
        for c, (n, R) in P[m].items():
            rr = series[c]
            k = [r[0] for r in R]
            for i in range(21, len(R)):
                d = k[i]
                x = rr.get(d)
                if x is None or abs(x) < lim:
                    continue
                past = [rr[z] for z in k[i - 20:i] if z in rr]
                if len(past) < 12:
                    continue
                s = st.pstdev(past) or 1
                av = sum(r[2] for r in R[i - 20:i]) / 20
                if av < amt or (abs(x) < 2 * s and abs(x) < (9.3 if m == "tw" else 9)):
                    continue
                if i + 5 < len(R) and R[i][1] and R[i + 5][1]:
                    f = (R[i + 5][1] / R[i][1] - 1) * 100
                    mf = sum(mk.get(z, 0) for z in k[i + 1:i + 6])
                    B[1 if x > 0 else -1].append((f, f - mf))
                if d in days:
                    g = G.get((ind.get(c), d)) or []
                    L.append({"c": c, "n": n, "d": d, "ch": round(x, 1), "z": round(abs(x) / s, 1), "vr": round(R[i][2] / av, 1) if av else None, "amt": round(R[i][2], 1), "p": R[i][1],
                              "gap": round((R[i][3] / R[i - 1][1] - 1) * 100, 1) if R[i][3] and R[i - 1][1] else None, "mk": round(mk.get(d, 0), 1),
                              "ind": [ind[c], round(sum(g) / len(g), 1), len(g)] if len(g) >= 4 and m == "tw" else None,
                              "since": round((R[-1][1] / R[i][1] - 1) * 100, 1) if i < len(R) - 1 else None})
        cap = {d: (26 if d == days[-1] else 14) for d in days} if days else {}
        keep = []
        for d in reversed(days):
            T = sorted([x for x in L if x["d"] == d], key=lambda x: -(abs(x["ch"]) * (1 + min(x["amt"] / (30 if m == "tw" else 20), 3))))
            keep += T[:cap[d]]
        out[m] = keep
        bt[m] = {("up" if k > 0 else "dn"): {"n": len(v), "avg": round(sum(z[0] for z in v) / len(v), 2), "ex": round(sum(z[1] for z in v) / len(v), 2), "cont": round(sum((z[1] > 0) == (k > 0) for z in v) / len(v) * 100)}
                 for k, v in B.items() if len(v) >= 30}
    return out, bt


def reason(x, m, names, mi, zhname):
    """這次大變動前後的新聞，挑最可能的原因（最多 3 則）"""
    d = date.fromisoformat(x["d"])
    a, b = (d - timedelta(days=2)).isoformat(), (d + timedelta(days=2)).isoformat()
    sym, up = x["c"], x["ch"] > 0
    items = []
    if m == "us":
        en = names[0] if names else ""
        items += gnews(f'{en + " " if en else ""}{sym} stock after:{a} before:{b}', False)
        if zhname and re.search(r"[\u4e00-\u9fff]", zhname):
            items += gnews(f'"{zhname}" 股價 after:{a} before:{b}', True)
        close = datetime(d.year, d.month, d.day, 16, 0, tzinfo=NY).timestamp()
        lo = close - 86400 * (3.2 if d.weekday() == 0 else 1.2)
    else:
        items += gnews(f'"{zhname}" after:{a} before:{b}', True)
        close = datetime(d.year, d.month, d.day, 13, 30, tzinfo=TW).timestamp()
        lo = close - 86400 * (3.2 if d.weekday() == 0 else 1.2)
    L, seen = [], set()
    for ts, t, src, link in items:
        k = re.sub(r"\W", "", t.lower())[:26]
        if k in seen or ts < lo or ts > close + 86400 * 1.2 or not relevant(t, sym if m == "us" else x["c"], list(names) + [zhname]):
            continue
        seen.add(k)
        kind, pol = classify(t)
        u, dn = bool(UPW.search(t)), bool(DNW.search(t))
        s = (3 if kind else 0) + (2.5 if WHY.search(t) else 0) + (1.5 if GOODSRC.search(src) else 0)
        s += 2.5 if (u and up and not dn) or (dn and not up and not u) else -4 if (u and not dn and not up) or (dn and not u and up) else 0
        s += 0.8 if pol * (1 if up else -1) > 0 else 0
        L.append((s, [ts, kind, pol, t, src, link]))
    if m == "tw":
        dd = x["d"].replace("-", "")
        pv = [(d - timedelta(days=i)).strftime("%Y%m%d") for i in range(0, 4)]
        for z in mi.get(x["c"]) or []:
            if z[0] in pv[: 4 if d.weekday() == 0 else 2] and not (z[0] == dd and z[1] > "13:30"):
                kind, pol = classify(z[2])
                if re.search(r"異動|召開|更正|股東(常|臨時)會", z[2]) and not kind:
                    continue
                ts = int(datetime.strptime(z[0] + z[1], "%Y%m%d%H:%M").replace(tzinfo=TW).timestamp())
                L.append((4.5 if kind else 1.5, [ts, kind or "公司公告", pol, z[2][:120], "公司公告", f"https://mopsov.twse.com.tw/mops/web/t146sb05?step=1&firstin=Y&co_id={x['c']}"]))
    L.sort(key=lambda z: -z[0])
    good = [z for z in L if z[0] >= 2.5][:3]
    return [z[1] for z in good], (good[0][0] if good else 0)


def tag_reason(x, m):
    """不用新聞也看得出來的：大盤一起動、整個族群一起動"""
    o = []
    if abs(x.get("mk") or 0) >= 1.5 and x["mk"] * x["ch"] > 0:
        o.append(f"當天整個市場平均{'漲' if x['mk'] > 0 else '跌'} {abs(x['mk'])}%")
    g = x.get("ind")
    if g and abs(g[1]) >= 2.5 and g[1] * x["ch"] > 0:
        o.append(f"{g[0]}族群一起{'漲' if g[1] > 0 else '跌'}（{g[2]} 檔平均 {g[1]:+.1f}%）")
    return o


# ---------------------------------------------------------------- 主程式
def en_names(P, old):
    """中文名的美股要查英文公司名，新聞才找得到（查過的存起來）"""
    N = dict(old or {})
    need = []
    for c, (n, _) in P["us"].items():
        if c in N:
            continue
        if re.search(r"[\u4e00-\u9fff]", n or ""):
            need.append(c)
        else:
            N[c] = short_en(n)

    def one(c):
        try:
            m = json.loads(http(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(c)}?range=1d&interval=1d") or "")["chart"]["result"][0]["meta"]
            return c, short_en(m.get("longName") or m.get("shortName") or "")
        except Exception:  # noqa: BLE001
            return c, None
    with ThreadPoolExecutor(4) as ex:
        for c, n in ex.map(one, need):
            if n:
                N[c] = n
    return N


def general():
    """大盤新聞（取代一天只抓一次的那份）：[時間, 利多利空, 標題, "", 來源, 連結, 市場]"""
    out = {}
    for m, qs in (("us", ("美股 when:2d", "那斯達克 費半 when:2d", "輝達 美光 特斯拉 股價 when:2d", "聯準會 when:2d")), ("tw", ("台股 大盤 when:2d", "台積電 when:2d", "外資 買賣超 when:2d", "台股 AI 半導體 when:2d"))):
        seen, L = set(), []
        for q in qs:
            for ts, t, src, link in gnews(q, True):
                k = re.sub(r"\W", "", t)[:14]
                if k in seen or len(t) < 8:
                    continue
                seen.add(k)
                kind, pol = classify(t)
                L.append((ts + (5400 if GOODSRC.search(src) else 0), [datetime.fromtimestamp(ts, TW).strftime("%m/%d %H:%M"), "利多" if pol > 0 else "利空" if pol < 0 else "中性", t, "", src, link, m if m == "us" else ""], ts))
        L.sort(key=lambda x: -x[0])
        out[m] = [x[1] for x in sorted(L[:40], key=lambda x: -x[2])]
    return out


def stock_news(P, N, D, ev):
    S = {"us": {}, "tw": {}}
    amt = lambda R: sum(r[2] for r in R[-5:]) / max(1, len(R[-5:]))

    def us(c):
        n = P["us"][c][0]
        it = gnews(f'{N.get(c) or ""} {c} stock when:7d'.strip(), False)
        if re.search(r"[\u4e00-\u9fff]", n):
            it += gnews(f'"{n}" 股 when:7d', True)
        return c, pack(it, c, [N.get(c), n if re.search(r"[\u4e00-\u9fff]", n) else ""])

    def tw(c):
        n = P["tw"][c][0]
        return c, pack(gnews(f'"{n}" {c} when:7d', True), c, [n])
    with ThreadPoolExecutor(5) as ex:
        for c, L in ex.map(us, list(P["us"])):
            if L:
                S["us"][c] = L
        log("us news", len(S["us"]), "fails", FAILS[0])
        top = sorted(P["tw"], key=lambda c: -amt(P["tw"][c][1]))[:450]
        for c, L in ex.map(tw, top):
            if L:
                S["tw"][c] = L
        log("tw news", len(S["tw"]), "fails", FAILS[0])
    return S


def run(mode, out):
    os.makedirs(out, exist_ok=True)
    old = jget(RAW + "news/news.json?t=%d" % time.time(), {}) or {}
    osn = jget(RAW + "news/stocks.json?t=%d" % time.time(), {}) or {}
    if not osn.get("us"):
        mode = "full"
    D = jload(os.path.join(DATA, "data.json"), {})
    ev = jload(os.path.join(DATA, "events.json"), {})
    P = load_px()
    ext, asof = add_live(P)
    log(mode, "tw", len(P["tw"]), "us", len(P["us"]), "ext", len(ext))
    N = en_names(P, osn.get("en"))
    MV, bt = big_moves(P, D)
    prev = {(m, x["c"], x["d"]): x for m in ("tw", "us") for x in ((old.get("mv") or {}).get(m) or [])}

    def fill(a):
        m, x = a
        o = prev.get((m, x["c"], x["d"]))
        x["w"] = tag_reason(x, m)
        if o and o.get("a") and o.get("s", 0) >= 6 and time.time() - o.get("at", 0) < (3 * 86400 if x["d"] < max(z["d"] for z in MV[m]) else 5400):
            x["a"], x["s"], x["at"] = o["a"], o["s"], o["at"]
            return x
        x["a"], x["s"] = reason(x, m, [N.get(x["c"]) or ""] if m == "us" else [], ev.get("mi") or {}, x["n"])
        x["at"] = int(time.time())
        if not x["a"] and o and o.get("a"):
            x["a"], x["s"] = o["a"], o["s"]
        return x
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(fill, [(m, x) for m in ("us", "tw") for x in MV[m]]))
    log("moves", {m: (len(v), sum(bool(x["a"]) for x in v)) for m, v in MV.items()})
    # 盤前、盤後、夜盤突然變動（流動性大的）
    XT = []
    for c, (xc, ph, xp) in ext.items():
        R = P["us"][c][1]
        av = sum(r[2] for r in R[-20:]) / max(1, len(R[-20:]))
        if abs(xc) >= 3.5 and av >= 1:
            XT.append({"c": c, "n": P["us"][c][0], "d": datetime.now(NY).date().isoformat(), "ch": xc, "ph": ph, "p": xp, "amt": round(av, 1), "mk": 0})
    XT.sort(key=lambda x: -abs(x["ch"]) * (1 + min(x["amt"] / 20, 3)))
    XT = XT[:15]
    for x in XT:
        x["a"], x["s"] = reason(x, "us", [N.get(x["c"]) or ""], {}, x["n"])
    wk = week_events(D, old.get("wk")) or old.get("wk")
    hs = old.get("hs") if mode == "fast" and (old.get("hs") or {}).get("base") else (hist_stats() or old.get("hs"))
    vix = yday("^VIX", "1mo")
    th = themes(None) or old.get("th")
    try:
        gn = general()
    except Exception as e:  # noqa: BLE001
        log("general", e)
        gn = {}
    gn = {m: gn.get(m) or (old.get("gn") or {}).get(m) or [] for m in ("us", "tw")}
    now = datetime.now(TW)
    J = {"gn": gn, "t": now.strftime("%Y-%m-%d %H:%M"), "ts": int(time.time()), "asof": asof, "wk": wk, "hs": hs, "th": th, "mv": MV, "ext": XT, "bt": bt, "vix": round(vix[max(vix)], 2) if vix else (old.get("vix"))}
    if mode == "full":
        S = stock_news(P, N, D, ev)
        # 這次沒抓到的（被限流）保留上一版
        for m in ("us", "tw"):
            for c, L in (osn.get(m) or {}).items():
                if c not in S[m] and L and L[0][0] > time.time() - 7 * 86400:
                    S[m][c] = L
        J["full"] = J["t"]
        osn = {"t": J["t"], "en": N, **S}
    else:
        J["full"] = old.get("full")
        # 大變動的原因也放進個股新聞
        for m in ("us", "tw"):
            for x in MV[m]:
                L = osn.setdefault(m, {}).get(x["c"]) or []
                add = [a for a in x["a"] if a[4] != "公司公告" and a[5] not in {z[5] for z in L}]
                if add:
                    osn[m][x["c"]] = sorted(L + add, key=lambda z: -z[0])[:9]
        osn["en"] = N
    for fn, o in (("news.json", J), ("stocks.json", osn)):
        with open(os.path.join(out, fn), "w", encoding="utf-8") as fh:
            json.dump(o, fh, ensure_ascii=False, separators=(",", ":"))
    log("done", mode, "events", len((wk or {}).get("e") or []), "themes", len(th or []), "ext", len(XT), "http fails", FAILS[0])


def push(out):
    if not TOKEN:
        return log("沒有 TOKEN，不推")
    subprocess.run(["rm", "-rf", os.path.join(out, ".git")])
    g = lambda *a: subprocess.run(["git", "-C", out, *a], capture_output=True, text=True)
    g("init", "-q", "-b", "news")
    g("add", "news.json", "stocks.json")
    g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "消息雷達")
    r = g("push", "-q", "-f", f"https://x-access-token:{TOKEN}@github.com/{REPO}.git", "news:news")
    log("push", "ok" if r.returncode == 0 else r.stderr.replace(TOKEN, "***")[-200:])


class Driver:
    """給 us_intraday.py 用：背景每 15 分鐘跑一次 fast、每 5 小時跑一次 full，不影響報價更新"""
    def __init__(self):
        self.p, self.last, self.start = None, 0, 0

    def tick(self):
        if self.p is not None:
            if self.p.poll() is None:
                if time.time() - self.start > 2400:
                    self.p.kill()
                return
            self.p = None
        if time.time() - self.last < 900:
            return
        self.last = self.start = time.time()
        j = jget(RAW + "news/news.json?t=%d" % time.time(), {}) or {}
        try:
            age = (datetime.now(TW) - datetime.strptime(j["full"], "%Y-%m-%d %H:%M").replace(tzinfo=TW)).total_seconds()
        except Exception:  # noqa: BLE001
            age = 1e9
        # 剛 git pull 最新日 K，才不會用接班時的舊資料
        subprocess.run(["git", "-C", ROOT, "pull", "-q", "--depth=1", "--rebase", "origin", "main"], capture_output=True, timeout=120)
        self.p = subprocess.Popen([sys.executable, "-u", os.path.abspath(__file__), "full" if age > 5 * 3600 else "fast", "/tmp/news_out", "push"])


if __name__ == "__main__":
    md, od = sys.argv[1], sys.argv[2]
    run(md, od)
    if len(sys.argv) > 3 and sys.argv[3] == "push":
        push(od)
