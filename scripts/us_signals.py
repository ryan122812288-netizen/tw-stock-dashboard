"""美股即時當沖訊號（只做多，開盤 30 分鐘區間突破）：
  選股：平常波動大（ATR 前 1/3）、基本面不差（虧損、市值小於 20 億美元、本益比離譜、槓桿 ETF 都排除）。
  進場（看 K 線）：美東 10:00～12:30，5 分 K 收盤站上「開盤 30 分鐘最高點」＝突破；但不追第一根，
      要等之後 30 分鐘內「拉回碰到突破價、守住、收紅 K」才買（回測不破才進場，假突破直接放棄）。
      另外三個條件（回測找出來、前後兩段都有效）：
        ・標普 500 要比今天開盤價高 0.3% 以上（大盤只是持平時，突破常常失敗）
        ・這檔股票從開盤到買點漲幅不超過 3.2%（漲太多的不追）
        ・開盤 30 分鐘的區間不能太窄（至少平常一天波動的 0.43 倍，太窄的突破容易是雜訊）
  出場（哪個先到就照哪個）：
      1. 停損（支撐）：5 分 K 收盤跌破「開盤 30 分鐘區間的中線」→ 賣；盤中碰到區間最低點也直接賣
         另外算一套「緊停損」：一跌回突破價就賣（每筆賠得少，但比較常被洗掉）
      2. 目標：賺到 2 倍風險
      3. 大盤轉弱：標普 500 跌回今天開盤價之下 → 立刻賣
      4. 時間停損：進場 90 分鐘後還沒賺 → 賣
      5. 收盤前賣光
  觀察名單：符合選股條件、還沒突破的股票，列出「突破價」和距離，整段進場時間都留著。
  已發過的訊號整天保留，標「已報過，不要再追買」。"""

OR_BARS = 6          # 開盤 30 分鐘 = 6 根 5 分 K
LAST_ENTRY = 36      # 12:30 以後不再發新訊號
TIME_STOP = 18       # 進場 18 根（90 分鐘）後還沒賺就賣
R_MULT = 2.0
COST = 0.0016
BT = {"days": 52, "n": 90, "win": 0.30, "avg": 0.30, "worst10": -2.2, "win2": 0.23, "avg2": 0.40, "worst10_2": -0.84, "win3": 0.51, "avg3": 0.08,
      "note": "最近約 52 個交易日、約 220 檔美股的 5 分 K 回測（已扣來回手續費 0.16%）。現在的完整規則（突破後拉回守住收紅 K＋大盤至少漲 0.3%＋不追漲超過 3.2%＋開盤區間夠寬）："
              "【緊停損，預設】90 筆、平均每筆 +0.40%、最慘的 1/10 約賠 0.84%；前半段（11 月）+0.22%、後半段（12 月）+0.49%，兩段都是正的。"
              "【標準停損】平均 +0.30%，但 11 月是賠的。"
              "注意：①勝率只有約 23%，大部分是小賠出場、靠少數大賺撐起來，常會連續賠好幾筆；②平均一天不到 2 筆訊號；"
              "③這三個條件是看過這段資料才挑出來的，未來效果可能打折，網站每天記錄真實成績來驗證。"
              "【高勝率：小賺就跑】目標改成只賺平常一天波動的 0.15 倍（約 +0.5%～+0.8%）、停損一樣跌回突破價：勝率約 51%、平均每筆 +0.08%，11 月、12 月都是正的。"
              "也試過勝率 80% 的做法（目標更小、停損放寬），但每筆平均 −0.1%～−0.3%，賺的次數多、賠一次就吃掉好幾次，所以不採用。"}


def grade(x):
    """訊號品質 1～3 星：比大盤強、風險小，才算好訊號（推播只推 2 星以上）"""
    s = 1
    if x.get("rs", 0) >= 0.5:
        s += 1
    if x.get("risk", 9) <= 3 and x.get("rs", 0) >= 1.0:
        s += 1
    return s


def _walk(s, rb, mo, mkt_c, tight, quick=False):
    """回傳 (狀態, 出場價, 出場那根)；還在場內回傳 None"""
    slh = s.get("slh", s["sl"])
    for b in rb:
        k = b[0]
        if k <= s["k"]:
            continue
        if tight:
            if b[2] <= s.get("sl2", s["sl"]):
                return "跌回突破價停損", s.get("sl2", s["sl"]), k
        else:
            if b[2] <= slh:
                return "停損", slh, k
            if b[3] < s["sl"]:
                return "跌破支撐停損", b[3], k
        tg = s.get("tg3", s["tg"]) if quick else s["tg"]
        if b[1] >= tg:
            return ("小賺出場" if quick else "達標"), tg, k
        if mo and k in mkt_c and mkt_c[k] < mo:
            return "大盤轉弱出場", b[3], k
        if k - s["k"] >= TIME_STOP and b[3] <= s["e"]:
            return "90 分鐘沒漲出場", b[3], k
    if rb and rb[-1][0] >= 77:
        return "收盤出場", rb[-1][3], rb[-1][0]
    return None


def candle_note(rb, s):
    """最新幾根 5 分 K 的提醒（不自動賣，只提醒）"""
    if len(rb) < 2:
        return None
    a, b = rb[-2], rb[-1]
    ao, bo = (a[4] if len(a) > 4 else a[3]), (b[4] if len(b) > 4 else b[3])
    rng = b[1] - b[2] or 1e-9
    if b[3] < bo and a[3] > ao and b[3] < ao and bo >= a[3] * 0.999:
        return "⚠ 剛出現吞噬黑 K：上漲力道被吃掉，注意支撐"
    if (b[1] - max(b[3], bo)) / rng > 0.6 and b[1] >= max(x[1] for x in rb[-6:]):
        return "⚠ 剛出現長上影線：高點有賣壓"
    if b[3] > bo and (b[3] - b[2]) / rng > 0.8 and b[3] > a[1]:
        return "✅ 剛出現強紅 K 創新高：多方還強"
    return None


def track(s, rb, p, mo, mkt_c):
    if "sl2" not in s and s.get("orh"):  # 舊格式的訊號補上緊停損
        s["sl2"] = round(s["orh"] * 0.999, 2)
    for tight, quick, st, x, r in ((False, False, "st", "x", "ret"), (True, False, "st2", "x2", "ret2"), (True, True, "st3", "x3", "ret3")):
        if s.get(st, "持有") != "持有":
            continue
        if quick and "tg3" not in s:
            s["tg3"] = round(s["e"] * 1.006, 2)
        res = _walk(s, rb, mo, mkt_c, tight, quick)
        if res:
            s[st], s[x] = res[0], round(res[1], 2)
            s[r] = round((res[1] / s["e"] - 1 - COST) * 100, 2)
        elif p:
            s[r] = round((p / s["e"] - 1 - COST) * 100, 2)
    if s["st"] == "持有":
        s["now"] = p
        s["kn"] = candle_note(rb, s)


class Signals:
    def __init__(self, atr_rank=None, fund=None, atr=None):
        self.day = None
        self.list = []
        self.seen = set()
        self.watch = []
        self.skip = {}
        self.mkt_ok = None
        self.atr_rank = atr_rank or {}
        self.atr = atr or {}  # 代號 → 平常一天的波動（比例）
        self.fund = fund or {}

    def restore(self, j, day):
        if j and j.get("day") == day and j.get("list") is not None:
            self.day = day
            self.list = j["list"]
            self.seen = {x["c"] for x in self.list}

    LEV = {"SQQQ", "TQQQ", "SOXL", "SOXS", "TSLL", "TSLQ", "NVDL", "NVDD", "UVXY", "SVXY", "SPXL", "SPXS", "SPXU", "UPRO", "TNA", "TZA",
           "LABU", "LABD", "QLD", "QID", "SSO", "SDS", "FAS", "FAZ", "TECL", "TECS", "FNGU", "FNGD", "YINN", "YANG", "BITX", "MSTU", "CONL"}

    def eligible(self, c):
        if c in self.LEV:  # 槓桿／反向 ETF 不做
            return False
        return self.atr_rank.get(c, 0) >= 0.66 and (self.fund.get(c) or {}).get("g") not in ("bad", "lev")

    def update(self, Q, names, day, spy_ok, mkt=None):
        """Q：{代號: {"p":現價, "rb":[[slot,h,l,c,o],...]}}；mkt：標普 500 的 rb。回傳新訊號（推播用）"""
        if self.day != day:
            self.day, self.list, self.seen, self.skip = day, [], set(), {}
        mo = mkt[0][4] if mkt else None
        mkt_c = {b[0]: b[3] for b in (mkt or [])}
        new, watch = [], []
        # 現在是第幾根 5 分 K：看標普 500（不能看全部，比特幣、期貨 24 小時交易會讓這個數字錯）
        last_k = max([b[0] for b in (mkt or [])] or [b[0] for q in Q.values() for b in (q.get("rb") or [])][:1] or [0])
        for c, q in Q.items():
            rb = q.get("rb") or []
            p = q.get("p")
            for s in self.list:
                if s["c"] != c:
                    continue
                track(s, rb, p, mo, mkt_c)
            if len(rb) <= OR_BARS or not self.eligible(c) or c in self.seen:
                continue
            orb = [b for b in rb if b[0] < OR_BARS]
            if len(orb) < OR_BARS - 1:
                continue
            orh = max(b[1] for b in orb)
            orl = min(b[2] for b in orb)
            o = rb[0][4] if len(rb[0]) > 4 else rb[0][3]
            fired = False
            armed = None
            for b in rb:
                k = b[0]
                if k < OR_BARS or k >= LAST_ENTRY + 6:
                    continue
                if armed is None:
                    if b[3] > orh and k < LAST_ENTRY:
                        armed = k
                    continue
                if b[3] < orh * 0.997 or k > armed + 6:  # 跌回去＝假突破，或等太久沒拉回
                    self.seen.add(c)
                    fired = True
                    break
                bo = b[4] if len(b) > 4 else b[3]
                if b[2] <= orh * 1.002 and b[3] > orh and b[3] > bo:  # 拉回碰突破價、守住、收紅 K
                    e = b[3]
                    a_ = self.atr.get(c)
                    why = []
                    if mo and k in mkt_c and mkt_c[k] / mo - 1 < 0.003:
                        why.append("大盤漲不到 0.3%")
                    if e / o - 1 > 0.032:
                        why.append("從開盤已漲超過 3.2%，不追")
                    if a_ and (orh - orl) / orh / a_ < 0.43:
                        why.append("開盤區間太窄")
                    if why:
                        self.skip[c] = "、".join(why)
                        self.seen.add(c)
                        fired = True
                        break
                    mid = (orh + orl) / 2
                    risk = e - mid
                    m_ok = (bool(mo) and k in mkt_c and mkt_c[k] > mo) if mkt else spy_ok
                    if risk <= 0 or (e - orl) / e > 0.06 or not m_ok or k < rb[-1][0] - 1:
                        self.seen.add(c)
                        fired = True
                        break
                    rs = ((e / o - 1) - ((mkt_c.get(k, mo) / mo - 1) if mo else 0)) * 100
                    s = {"c": c, "n": names.get(c, c), "k": k, "e": round(e, 2), "sl": round(mid, 2), "slh": round(orl, 2), "sl2": round(orh * 0.999, 2),
                         "tg": round(e + R_MULT * (e - orl), 2), "st2": "持有", "st3": "持有",
                         "tg3": round(e * (1 + 0.15 * (self.atr.get(c) or 0.04)), 2),
                         "orh": round(orh, 2), "st": "持有", "now": p, "ret": round(((p or e) / e - 1 - COST) * 100, 2),
                         "risk": round(risk / e * 100, 2), "risk2": round((e - orh * 0.999) / e * 100, 2), "rs": round(rs, 2), "fund": (self.fund.get(c) or {}).get("why")}
                    s["q"] = grade(s)
                    self.list.append(s)
                    self.seen.add(c)
                    new.append(s)
                    fired = True
                    break
            if not fired and p and last_k < LAST_ENTRY + 6:
                rs = ((p / o - 1) - ((mkt_c.get(last_k, mo) / mo - 1) if mo else 0)) * 100
                watch.append({"c": c, "n": names.get(c, c), "p": p, "orh": round(orh, 2), "orl": round(orl, 2), "armed": armed is not None,
                              "dist": round((orh / p - 1) * 100, 2), "risk": round((orh - orl) / orh * 100, 2), "rs": round(rs, 2),
                              "fund": (self.fund.get(c) or {}).get("why")})
        watch.sort(key=lambda w: (0 if w["armed"] else 1, w["dist"] - 0.3 * w["rs"]))
        self.watch = [w for w in watch if (w["armed"] or w["dist"] > -0.2) and w["risk"] <= 6][:20]
        self.mkt_ok = (bool(mo) and bool(mkt_c) and mkt_c[max(mkt_c)] > mo) if mkt else spy_ok
        return new

    def to_json(self):
        done = [s for s in self.list if s["st"] != "持有"]
        allr = [s.get("ret", 0) for s in self.list]
        allr2 = [s.get("ret2", s.get("ret", 0)) for s in self.list]
        allr3 = [s.get("ret3", s.get("ret2", 0)) for s in self.list]
        return {"day": self.day, "list": self.list, "watch": self.watch, "skip": self.skip, "bt": BT, "rule": __doc__, "mkt_ok": self.mkt_ok,
                "today": {"n": len(self.list), "done": len(done), "win": sum(1 for s in done if s.get("ret", 0) > 0),
                          "sum": round(sum(allr), 2), "avg": round(sum(allr) / len(allr), 2) if allr else 0,
                          "avg2": round(sum(allr2) / len(allr2), 2) if allr2 else 0, "win2": sum(1 for x in allr2 if x > 0),
                          "avg3": round(sum(allr3) / len(allr3), 2) if allr3 else 0, "win3": sum(1 for x in allr3 if x > 0)}}
