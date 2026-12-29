"""⚡ 突發快訊：每分鐘看期貨和指數有沒有突然急漲急跌，並輪流追蹤有影響力的人剛剛說了什麼。
寫到 flash 分支的 flash.json（s0～s17），重大的用 ntfy 推播。由 scheduler.py 帶著 24 小時跑。
- 急動：15 分鐘漲跌超過「平常 15 分鐘波動」的 4 倍，而且超過最低門檻。
- 名人：Google 新聞標題，用「短時間內有幾家不同媒體報同一件事」判斷重不重要；只看得到新聞標題，不是第一手發文，通常會慢幾分鐘。
- 同時附上過去 60 天類似急動之後怎麼走（用資料算，不是猜）。
用法：python scripts/flash.py once|loop
"""
import json, os, re, statistics as st, subprocess, sys, time, urllib.parse
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import news_watch as NW

OUT = "/tmp/flash_out"
log = lambda *a: print(datetime.now(NW.TW).strftime("%H:%M:%S"), "flash", *a, flush=True)
# 代號: (名稱, 15 分鐘最低門檻 %, 會不會推播)
MK = {"NQ=F": ("那斯達克期貨", .7, 1), "ES=F": ("標普 500 期貨", .5, 1), "^SOX": ("費城半導體", 1.0, 1), "TW": ("台股加權", .6, 1), "^VIX": ("恐慌指數 VIX", 8, 0), "CL=F": ("原油", 1.8, 1),
      "GC=F": ("黃金", 1.0, 0), "BTC-USD": ("比特幣", 2.0, 0), "TWD=X": ("美元兌台幣", .4, 0), "^TNX": ("美國 10 年期利率", 2.0, 0)}
MKQ = "(tariff OR chips OR Fed OR rates OR stocks OR market OR economy OR China OR Taiwan OR Iran OR oil)"
# 名字, 身分, 等級（1＝每 3 分鐘看, 2＝約 15 分鐘）, 英文搜尋, 中文搜尋, 標題一定要有
PE = [
    ("川普", "美國總統", 1, f"Trump {MKQ}", "川普 (關稅 OR 晶片 OR 台積電 OR 聯準會 OR 股市 OR 伊朗 OR 中國)", r"Trump|川普"),
    ("華許", "聯準會主席", 1, "Fed Warsh (rates OR inflation OR hike OR cut)", "華許 聯準會", r"Warsh|華許|沃什"),
    ("聯準會官員", "決定利率的人", 2, "Fed (Waller OR Williams OR Bowman OR Jefferson) says rates", "聯準會 官員 (升息 OR 降息)", r"Waller|Williams|Bowman|Jefferson|Fed (official|governor|president)|(聯準會|Fed)\s*(官員|理事|副主席)"),
    ("貝森特", "美國財政部長", 1, "Bessent (Treasury OR tariff OR China OR market)", "貝森特", r"Bessent|貝森特|貝桑"),
    ("盧特尼克", "美國商務部長（管晶片出口、關稅）", 1, "Lutnick (chips OR tariff OR Nvidia OR export)", "盧特尼克", r"Lutnick|盧特尼克"),
    ("黃仁勳", "輝達執行長", 1, "Jensen Huang Nvidia", "黃仁勳", r"Jensen|Huang|黃仁勳"),
    ("馬斯克", "特斯拉、SpaceX 執行長", 1, "Elon Musk (Tesla OR SpaceX OR xAI OR stock)", "馬斯克 (特斯拉 OR SpaceX OR 股價)", r"Musk|馬斯克"),
    ("蘇姿丰", "超微執行長", 2, "Lisa Su AMD", "蘇姿丰", r"Lisa Su|蘇姿丰"),
    ("奧特曼", "OpenAI 執行長", 2, "Sam Altman OpenAI", "奧特曼 OpenAI", r"Altman|奧特曼|奧爾特曼|OpenAI"),
    ("魏哲家", "台積電董事長", 1, "TSMC C.C. Wei", "魏哲家 台積電", r"C\.?C\.? Wei|魏哲家"),
    ("巴菲特／波克夏", "最有名的長期投資人", 2, "(Buffett OR Berkshire) (buys OR sells OR stake OR says)", "巴菲特 (買進 OR 賣出 OR 波克夏)", r"Buffett|Berkshire|巴菲特|波克夏"),
    ("貝瑞", "大賣空本尊", 2, "Michael Burry", "貝瑞 大賣空", r"Burry|貝瑞"),
    ("伍德（女股神）", "ARK", 2, "Cathie Wood ARK (buys OR sells)", "女股神 伍德", r"Cathie|Wood|伍德|女股神"),
    ("艾克曼", "潘興廣場", 2, "Bill Ackman Pershing", "艾克曼 潘興", r"Ackman|艾克曼"),
    ("達里歐", "橋水創辦人", 2, "Ray Dalio", "達里歐", r"Dalio|達里歐|達利歐"),
    ("戴蒙", "摩根大通執行長", 2, "Jamie Dimon (economy OR market OR warns)", "戴蒙 摩根大通", r"Dimon|戴蒙"),
    ("習近平／中國官方", "出口、反制、台海", 2, "Xi Jinping (chips OR tariff OR Taiwan OR export OR rare earth)", "中國 商務部 (反制 OR 出口管制 OR 稀土)", r"Xi |Beijing|China|習近平|中國|商務部"),
    ("植田和男", "日本央行總裁（日圓急升會拖累亞股）", 2, "BOJ Ueda (rate OR yen)", "植田和男", r"Ueda|BOJ|植田|日銀|日本央行"),
    ("賴清德／台灣政府", "台灣政策、關稅談判", 2, "Taiwan (tariff OR Lai OR chips) US", "台灣 (關稅談判 OR 國安基金 OR 金管會 OR 央行)", r"Taiwan|Lai|賴清德|國安基金|金管會|央行|關稅|行政院"),
]
# 話題: 規則, 中文, 變好時, 變壞時, 影響股票
TP = [
    (r"tariffs?|關稅|301", "關稅", "調低或豁免 → 出口股、電子股鬆一口氣", "加稅或擴大 → 出口股、蘋果供應鏈有壓力", ["AAPL", "TSLA"], ["2330", "2317", "2382"]),
    (r"chips?\b.*(ban|curb|export|restrict|licen|China)|export (control|curb|ban)|(ban|curb|export|restrict)\w*.*\bchips?\b|晶片.*(管制|禁|出口|許可)|出口管制", "晶片出口管制", "放寬 → 輝達、超微、台積電受惠", "收緊 → 賣中國的營收受影響", ["NVDA", "AMD", "TSM"], ["2330", "3711"]),
    (r"\b(rate hikes?|hike rates|hik(e|es|ing)|rate cuts?|cut rates|inflation|interest rates?|hawkish|dovish)\b|升息|降息|利率|通膨", "利率", "偏向降息 → 科技股、成長股受惠", "偏向升息 → 高本益比股票先跌", ["NVDA", "TSLA", "JPM"], ["2330", "2881"]),
    (r"Taiwan strait|(Taiwan|Taipei).*(blockade|invasion|invade|drill)|(blockade|invasion|invade|drill).*Taiwan|台海|共軍|侵台|攻台|(台灣|對台).*(軍演|封鎖)", "台海局勢", "降溫 → 外資回流", "升高 → 台股、台積電 ADR 先跌", ["TSM", "LMT"], ["2330", "2634"]),
    (r"\b(Iran|Israel|missile|strikes?|ceasefire|Hormuz|war)\b|伊朗|以色列|飛彈|停火|戰爭|荷莫茲", "戰爭／中東", "停火、降溫 → 油價跌、股市鬆口氣", "升高 → 油價漲、股市有壓力", ["XOM", "DAL"], ["6505", "2618"]),
    (r"\b(oil|crude|OPEC)\b|油價|原油", "油價", "油價跌 → 航空、消費受惠", "油價大漲 → 通膨又起", ["XOM", "DAL"], ["6505", "2618"]),
    (r"bubble|overvalued|crash|recession|泡沫|崩盤|衰退|過熱", "泡沫／衰退警告", "", "警告通常影響情緒，很少馬上應驗", ["NVDA", "SPY"], ["2330", "0050"]),
    (r"\bAI\b|data cent(er|re)s?|artificial intelligence|人工智慧|資料中心|算力", "AI 投資", "加碼、需求強 → 晶片、伺服器、散熱受惠", "砍支出、需求疑慮 → AI 供應鏈一起跌", ["NVDA", "AVGO", "MSFT"], ["2330", "2382", "3017"]),
    (r"\b(buys?|bought|stake|sells?|sold|invest(s|ed|ment)?)\b|買進|加碼|減碼|出清|持股|投資", "買賣／投資", "被點名買進 → 短線容易跳一下", "被點名賣出 → 短線有壓力", [], []),
    (r"stocks?|markets?|shares|股市|股價|台股|美股", "股市看法", "", "", ["SPY"], ["0050"]),
]
TP = [(re.compile(a, re.I), *b) for a, *b in TP]
GOOD = re.compile(r"\b(exempt\w*|pause[sd]?|delay\w*|eas(e|es|ed|ing)|cut(s|ting)? (tariffs?|rates?)|rate cuts?|lower(s|ed)? (tariffs?|rates?)|deal|truce|ceasefire|approv\w+|allow\w*|dovish|suspend\w* tariffs?)\b|豁免|暫緩|延後|放寬|降息|達成協議|停火|調降關稅|鬆綁|批准", re.I)
BAD = re.compile(r"\b(threat\w*|impos\w+|hike[sd]?|rais(e|es|ed|ing) (tariffs?|rates?)|ban(s|ned)?|block\w*|restrict\w*|sanction\w*|warn\w*|hawkish|attack\w*|strikes?|escalat\w+|retaliat\w+|crash|probe|blockade|invasion)\b|威脅|加徵|課徵|升息|禁止|制裁|警告|攻擊|開戰|升高|報復|調查|收緊|軍演|封鎖|侵台", re.I)


# ---------------------------------------------------------------- 行情
def bars(sym, rng="5d", itv="5m"):
    j = NW.jget(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval={itv}&includePrePost=false", None)
    try:
        r = j["chart"]["result"][0]
        return [(t, c) for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c], r["meta"]
    except Exception:  # noqa: BLE001
        return [], {}


def moves(B, k=3):
    """每根 5 分 K 往前 k 根的漲跌 %（中間不能有休市）"""
    return [(B[i][0], (B[i][1] / B[i - k][1] - 1) * 100, i) for i in range(k, len(B)) if B[i][0] - B[i - k][0] <= k * 300 + 120]


def lim(s, sd):
    """警報門檻：平常波動的 4 倍，但不低於最低門檻、也不高於它的 1.7 倍（免得波動大的時期都不響）"""
    mn = MK[s][1]
    return min(max(mn, 4 * sd), 1.7 * mn) if sd else 1.4 * mn


def base_rates():
    """過去 60 天：15 分鐘急動之後，1 小時後、當天／隔天同時間怎麼走"""
    out = {}
    for s, y in (("NQ=F", "NQ=F"), ("ES=F", "ES=F"), ("^SOX", "^SOX"), ("TW", "^TWII"), ("CL=F", "CL=F")):
        B, _ = bars(y, "60d")
        M = moves(B)
        if len(M) < 500:
            continue
        sd = st.pstdev([m for _, m, _ in M])
        th = lim(s, sd)
        r, last = {"up": [], "dn": []}, 0
        for t, m, i in M:
            if abs(m) < th or t - last < 7200:
                continue
            last = t
            h = next((x for x in B[i + 10:i + 14] if x[0] - t >= 3300), None)
            d = next((x for x in B[i + 1:i + 400] if x[0] - t >= 86400 - 600), None)
            r["up" if m > 0 else "dn"].append(((h[1] / B[i][1] - 1) * 100 if h and h[0] - t < 5400 else None, (d[1] / B[i][1] - 1) * 100 if d else None))
        o = {"sd": round(sd, 3), "th": round(th, 2)}
        for k, v in r.items():
            f = lambda j: [x[j] for x in v if x[j] is not None]
            a, b = f(0), f(1)
            sg = 1 if k == "up" else -1
            o[k] = {"n": len(v), "h1": round(st.median(a), 2) if a else None, "h1c": round(sum(x * sg > 0 for x in a) / len(a) * 100) if a else None,
                    "d1": round(st.median(b), 2) if b else None, "d1c": round(sum(x * sg > 0 for x in b) / len(b) * 100) if b else None}
        out[s] = o
    log("過去 60 天急動統計", out)
    return out


class Mkt:
    def __init__(self):
        self.sd, self.at, self.tw, self.v = {}, 0, [], {}

    def tw_live(self):
        j = NW.jget(NW.RAW + f"live/s{int(time.time() // 20) % 18}/live.json", None)
        try:
            ix = j["ix"]
            t = int(datetime.strptime(j["t"][:19] if len(j["t"]) > 16 else j["t"] + ":00", "%Y-%m-%d %H:%M:%S").replace(tzinfo=NW.TW).timestamp())
            if (j.get("intra") or {}).get("phase") == "盤中" or time.time() - t < 240:
                if not self.tw or t > self.tw[-1][0]:
                    self.tw.append((t, ix["p"]))
                    self.tw = self.tw[-400:]
            return ix, t
        except Exception:  # noqa: BLE001
            return None, 0

    def read(self):
        now = time.time()
        full = now - self.at > 3600
        for s, (nm, mn, pu) in MK.items():
            if s == "TW":
                ix, t = self.tw_live()
                if not ix or now - t > 900:
                    self.v.pop(s, None) if now - t > 86400 * 4 else None
                    if ix:
                        self.v[s] = {"n": nm, "p": ix["p"], "d": round((ix["p"] / ix["y"] - 1) * 100, 2) if ix.get("y") else None, "t": t, "live": 0}
                    continue
                P = self.tw
                ago = lambda m: next((x[1] for x in reversed(P) if t - x[0] >= m * 60 - 20 and t - x[0] < m * 60 + 400), None)
                a, b = ago(15), ago(60)
                self.v[s] = {"n": nm, "p": ix["p"], "d": round((ix["p"] / ix["y"] - 1) * 100, 2) if ix.get("y") else None, "t": t, "live": 1,
                             "m15": round((ix["p"] / a - 1) * 100, 2) if a else None, "m60": round((ix["p"] / b - 1) * 100, 2) if b else None}
                continue
            B, me = bars(s, "5d" if full or s not in self.sd else "1d")
            if len(B) < 5:
                continue
            if full or s not in self.sd:
                M = moves(B)
                if len(M) > 50:
                    self.sd[s] = st.pstdev([m for _, m, _ in M])
            t, p = B[-1]
            p = me.get("regularMarketPrice") or p
            t = max(t, me.get("regularMarketTime") or 0)
            live = now - t < 1200
            ago = lambda m: next((x[1] for x in reversed(B) if t - x[0] >= m * 60 - 30 and t - x[0] < m * 60 + 420), None)
            a, b = ago(15), ago(60)
            pc = None
            if len(B) > 60 or me.get("previousClose"):
                pc = me.get("previousClose") if "previousClose" in me else None
            pc = pc or (me.get("chartPreviousClose") if len({time.strftime("%j", time.gmtime(x[0])) for x in B}) <= 2 else None) or (self.v.get(s) or {}).get("pc")
            self.v[s] = {"n": nm, "p": round(p, 2 if p < 1e5 else 0), "pc": pc, "d": round((p / pc - 1) * 100, 2) if pc else None, "t": int(t), "live": int(live),
                         "m15": round((p / a - 1) * 100, 2) if a and live else None, "m60": round((p / b - 1) * 100, 2) if b and live else None}
        if full:
            self.at = now
        return self.v

    def shocks(self, BR):
        o = []
        for s, v in self.v.items():
            if not v.get("live") or v.get("m15") is None or time.time() - v["t"] > 600:
                continue
            sd = self.sd.get(s) or (BR.get(s) or {}).get("sd")
            th = lim(s, sd)
            v["x"] = round(abs(v["m15"]) / sd, 1) if sd else None
            if abs(v["m15"]) >= th:
                o.append((s, v))
        return o


# ---------------------------------------------------------------- 名人
def toks(t):
    en = {w.lower() for w in re.findall(r"[A-Za-z]{4,}", t)}
    zh = re.sub(r"[^\u4e00-\u9fff]", "", t)
    return en | {zh[i:i + 2] for i in range(len(zh) - 1)}


def cluster(items):
    """同一件事的標題合成一組；回傳每組 [最早時間, 最新時間, 代表標題, 來源數, 連結, 來源]"""
    G = []
    for ts, t, src, link in sorted(items):
        k = toks(t)
        for g in G:
            if len(k & g["k"]) / max(4, min(len(k), len(g["k"]))) >= .5:
                g["s"].add(src); g["b"] = ts
                if NW.GOODSRC.search(src) and not NW.GOODSRC.search(g["src"]):
                    g.update(t=t, link=link, src=src)
                break
        else:
            G.append({"k": k, "a": ts, "b": ts, "t": t, "s": {src}, "link": link, "src": src})
    return G


def topic(t):
    for r, zh, up, dn, us, tw in TP:
        if r.search(t):
            g, b = bool(GOOD.search(t)), bool(BAD.search(t))
            if re.search(r"逼|呼籲|要求|卻|但|為何|\?|？|\b(calls? for|urges?|wants?|but|could|may|might|why)\b", t, re.I):
                g = b = False
            return {"k": zh, "up": up, "dn": dn, "us": us, "tw": tw, "s": 1 if g and not b else -1 if b and not g else 0}
    return None


def person(p, hours):
    nm, role, lv, en, zh, must = p
    now, rg, L = time.time(), re.compile(must), []
    w = f" when:{hours}h" if hours < 24 else " when:1d"
    for q, z in ((en, False), (zh, True)):
        G = cluster([x for x in NW.gnews(q + w, z) if rg.search(x[1]) and now - x[0] < hours * 3600 + 600])
        for g in G:
            tp = topic(g["t"])
            if not tp:
                continue
            n = len(g["s"])
            sc = min(n, 12) + (2 if tp["k"] not in ("股市看法", "買賣／投資") else 0) + (1.5 if NW.GOODSRC.search(g["src"]) else 0) + (1 if tp["s"] else 0) - (now - g["a"]) / 3600 * .35
            L.append({"p": nm, "r": role, "lv": lv, "a": g["a"], "b": g["b"], "t": g["t"], "n": n, "src": g["src"], "l": g["link"], "tp": tp, "z": int(z), "sc": round(sc, 1)})
    L.sort(key=lambda x: -x["sc"])
    out, seen = [], []
    for x in L:
        k = toks(x["t"])
        if any(len(k & s) / max(4, min(len(k), len(s))) >= .45 for s in seen):
            continue
        seen.append(k); out.append(x)
    return out[:5]


class Flash:
    def __init__(self):
        j = NW.jget(NW.RAW + "flash/flash.json?t=%d" % time.time(), {}) or {}
        self.al = [a for a in j.get("al") or [] if time.time() - a["t"] < 3 * 86400]
        self.pp = {k: v for k, v in (j.get("pp") or {}).items() if k in {p[0] for p in PE}}
        self.sent = [t for t in j.get("sent") or [] if time.time() - t < 86400]
        self.BR, self.brt = j.get("br") or {}, j.get("brt") or 0
        self.mk, self.i1, self.i2, self.k, self.last = Mkt(), 0, 0, 0, 0

    def dedupe(self):
        """同一則新聞只掛在標題裡最先提到的那個人"""
        rg = {p[0]: re.compile(p[5]) for p in PE}
        pos = lambda k, t: (m.start() if (m := rg[k].search(t)) else 9999)
        own = {}
        for k, v in self.pp.items():
            for x in v:
                q = pos(k, x["t"])
                if x["t"] not in own or q < own[x["t"]][0]:
                    own[x["t"]] = (q, k)
        self.pp = {k: [x for x in v if own[x["t"]][1] == k and pos(k, x["t"]) < 9999] for k, v in self.pp.items()}

    def push(self, title, body, big=False):
        """推播節制：一天最多 8 則、間隔 30 分鐘；台灣半夜 1～7 點只推特別大的"""
        now = time.time()
        h = datetime.now(NW.TW).hour
        self.sent = [t for t in self.sent if now - t < 86400]
        if len(self.sent) >= 8 or (self.sent and now - self.sent[-1] < 1800 and not big) or (1 <= h < 7 and not big):
            return False
        try:
            import extra_data as X, update as U
            tp = (U.CFG or {}).get("ntfy")
            if tp and not os.environ.get("FLASH_NOPUSH"):
                X.push(tp, title, body, "rotating_light", U.CFG.get("site"))
            self.sent.append(now)
            return True
        except Exception as e:  # noqa: BLE001
            log("推播失敗", e)
            return False

    def near(self, sec=5400):
        """最近一段時間最多媒體報的名人／重大消息"""
        now = time.time()
        L = [x for v in self.pp.values() for x in v if now - x["b"] < sec and x["n"] >= 2]
        return sorted(L, key=lambda x: -(x["n"] + (3 if x["lv"] == 1 else 0) - (now - x["b"]) / 1800))[:3]

    def why(self, up):
        """急動當下馬上去找原因"""
        q = "stocks (jump OR surge OR rally OR soar)" if up else "stocks (plunge OR tumble OR selloff OR slide)"
        G = cluster([x for q_, z in ((q, False), ("美股 (急漲 OR 大漲)" if up else "美股 (急跌 OR 重挫 OR 跳水)", True)) for x in NW.gnews(q_ + " when:2h", z) if time.time() - x[0] < 7200])
        G.sort(key=lambda g: -(len(g["s"]) + (2 if NW.GOODSRC.search(g["src"]) else 0) + (1.5 if NW.WHY.search(g["t"]) else 0)))
        return [[int(g["b"]), g["t"], g["src"], g["link"]] for g in G[:3]]

    def tick(self):
        now = time.time()
        if now - self.brt > 86400 or (self.BR.get("TW") or {}).get("th", 0) > 1.1:
            b = base_rates()
            if b:
                self.BR, self.brt = b, now
        V = self.mk.read()
        S = self.mk.shocks(self.BR)
        # 名人：等級 1 每輪看 2 位、等級 2 每輪看 1 位；市場正在急動時一次看完等級 1
        P1, P2 = [p for p in PE if p[2] == 1], [p for p in PE if p[2] == 2]
        if S:
            todo = P1
        else:
            todo = [P1[self.i1 % len(P1)], P1[(self.i1 + 1) % len(P1)], P2[self.i2 % len(P2)]]
            self.i1 += 2; self.i2 += 1
        for p in todo:
            L = person(p, 24)
            if L:
                self.pp[p[0]] = L
        self.pp = {k: [x for x in v if now - x["b"] < 86400 * 1.5] for k, v in self.pp.items()}
        self.dedupe()
        # 名人警報
        for k, v in self.pp.items():
            for x in v:
                fresh = now - x["a"] < 3 * 3600
                if x["lv"] != 1 or not fresh or x["n"] < 6 or x["tp"]["k"] in ("股市看法", "買賣／投資"):
                    continue
                tk = toks(x["t"])
                if any(a["k"] == "p" and (a["p"] == k and a["tp"]["k"] == x["tp"]["k"] and now - a["t"] < 6 * 3600 or len(tk & toks(a["h"])) >= .4 * max(4, len(tk))) for a in self.al):
                    continue
                mv = [v_ for s, v_ in V.items() if s in ("NQ=F", "ES=F", "TW") and v_.get("m15") is not None and v_.get("x") and v_["x"] >= 2]
                a = {"k": "p", "t": int(now), "p": k, "r": x["r"], "h": x["t"], "src": x["src"], "l": x["l"], "n": x["n"], "tp": x["tp"], "mv": [[m["n"], m["m15"]] for m in mv]}
                self.al.insert(0, a)
                if mv or x["n"] >= 12:
                    a["pu"] = self.push(f"🗣️ {k}：{x['tp']['k']}", f"{x['t']}\n（{x['n']} 家媒體報導）" + ("\n市場已經在動：" + "、".join(f"{m['n']} 15 分鐘 {m['m15']:+.2f}%" for m in mv) if mv else "") + ("\n" + (x["tp"]["up"] if x["tp"]["s"] > 0 else x["tp"]["dn"] if x["tp"]["s"] < 0 else "")) + "\n先看市場反應，不要只看標題就追。")
                log("名人", k, x["n"], x["t"][:60])
        # 急動警報（同一個市場同方向 60 分鐘內只報一次；標普和那斯達克一起動只報一則）
        S.sort(key=lambda z: -(z[1].get("x") or 0))
        done = set()
        for s, v in S:
            up = v["m15"] > 0
            grp = "US" if s in ("NQ=F", "ES=F", "^SOX") else s
            if (grp, up) in done or any(a["k"] == "m" and a["g"] == grp and a["up"] == up and now - a["t"] < 3600 for a in self.al):
                continue
            done.add((grp, up))
            b = (self.BR.get(s) or {}).get("up" if up else "dn") or {}
            W = self.why(up) if grp in ("US", "TW") else []
            N = self.near()
            a = {"k": "m", "t": int(now), "g": grp, "s": s, "n": v["n"], "up": up, "m": v["m15"], "d": v.get("d"), "x": v.get("x"), "b": b, "w": W, "pp": [[x["p"], x["t"], x["src"], x["l"], int(x["b"])] for x in N]}
            self.al.insert(0, a)
            if MK[s][2] and not (s == "TW" and not up):      # 台股急跌 intraday.py 本來就會推
                r = W[0][1] if W else N[0]["p"] + "：" + N[0]["t"] if N else "還沒看到明確的新聞"
                tail = f"\n過去 60 天類似情況 {b['n']} 次，1 小時後繼續{'漲' if up else '跌'}的有 {b['h1c']}%" if b.get("n", 0) >= 8 and b.get("h1c") is not None else ""
                a["pu"] = self.push(f"⚡ {v['n']} 15 分鐘急{'漲' if up else '跌'} {abs(v['m15']):.2f}%", f"可能原因：{r}{tail}\n剛急動時最容易追在最高或殺在最低，先等 15～30 分鐘。", big=(v.get("x") or 0) >= 8)
            log("急動", v["n"], v["m15"], v.get("x"))
        self.al = sorted([a for a in self.al if now - a["t"] < 3 * 86400], key=lambda a: -a["t"])[:40]
        self.write(V)

    def write(self, V):
        import slots
        os.makedirs(OUT, exist_ok=True)
        o = {"t": datetime.now(NW.TW).strftime("%Y-%m-%d %H:%M:%S"), "mk": {s: {k: v for k, v in x.items() if k != "pc"} for s, x in V.items()}, "al": self.al, "pp": self.pp, "who": [[p[0], p[1], p[2]] for p in PE], "br": self.BR, "brt": self.brt, "sent": self.sent}
        json.dump(o, open(os.path.join(OUT, "flash.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        if not NW.TOKEN:
            return
        subprocess.run(["rm", "-rf", os.path.join(OUT, ".git")])
        g = lambda *a: subprocess.run(["git", "-C", OUT, *a], capture_output=True, text=True)
        g("init", "-q", "-b", "flash"); g("add", "flash.json"); slots.spread(OUT, ["flash.json"], g)
        g("-c", "user.name=stock-bot", "-c", "user.email=stock-bot@users.noreply.github.com", "commit", "-qm", "突發快訊")
        r = g("push", "-q", "-f", f"https://x-access-token:{NW.TOKEN}@github.com/{NW.REPO}.git", "flash:flash")
        if r.returncode:
            log("push", r.stderr.replace(NW.TOKEN, "***")[-160:])


def loop(seconds=20000):
    t0, F = time.time(), None
    while time.time() - t0 < seconds:
        t = time.time()
        try:
            F = F or Flash()
            F.tick()
        except Exception as e:  # noqa: BLE001
            log("錯誤", type(e).__name__, str(e)[:160])
        time.sleep(max(10, 60 - (time.time() - t)))


if __name__ == "__main__":
    if sys.argv[1:] == ["once"]:
        F = Flash(); F.tick(); time.sleep(5); F.tick(); F.tick(); F.tick(); F.tick()
    else:
        loop()
