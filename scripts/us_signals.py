"""美股即時當沖訊號（只做多，開盤 30 分鐘區間突破）：
  選股：平常波動大（ATR 前 1/3）、基本面不差（虧損、市值小於 20 億美元、本益比離譜、槓桿 ETF 都排除）。
  進場：美東 10:00～12:30，5 分 K 收盤第一次站上「開盤 30 分鐘最高點」，而且當下標普 500 在今天開盤價之上。
  出場（哪個先到就照哪個）：
      1. 停損：跌破開盤 30 分鐘最低點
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
BT = {"days": 52, "n": 685, "win": 0.30, "avg": 0.12,
      "note": "最近約 52 個交易日、約 220 檔美股的 5 分 K 回測，用上面整套規則（含大盤轉弱出場、90 分鐘時間停損）：685 筆，平均每筆 +0.12%（已扣來回手續費 0.16%），"
              "勝率只有約 30%——大部分是小賠出場，靠少數幾筆大賺撐起來；前半段（11 月）平均 −0.10%、後半段 +0.21%，所以優勢很小、不穩定。"}


def grade(x):
    """訊號品質 1～3 星：比大盤強、風險小，才算好訊號（推播只推 2 星以上）"""
    s = 1
    if x.get("rs", 0) >= 0.5:
        s += 1
    if x.get("risk", 9) <= 3 and x.get("rs", 0) >= 1.0:
        s += 1
    return s


class Signals:
    def __init__(self, atr_rank=None, fund=None):
        self.day = None
        self.list = []
        self.seen = set()
        self.watch = []
        self.mkt_ok = None
        self.atr_rank = atr_rank or {}
        self.fund = fund or {}

    def restore(self, j, day):
        if j and j.get("day") == day and j.get("list") is not None:
            self.day = day
            self.list = j["list"]
            self.seen = {x["c"] for x in self.list}

    def eligible(self, c):
        return self.atr_rank.get(c, 0) >= 0.66 and (self.fund.get(c) or {}).get("g") not in ("bad", "lev")

    def update(self, Q, names, day, spy_ok, mkt=None):
        """Q：{代號: {"p":現價, "rb":[[slot,h,l,c,o],...]}}；mkt：標普 500 的 rb。回傳新訊號（推播用）"""
        if self.day != day:
            self.day, self.list, self.seen = day, [], set()
        mo = mkt[0][4] if mkt else None
        mkt_c = {b[0]: b[3] for b in (mkt or [])}
        new, watch = [], []
        last_k = max([b[0] for q in Q.values() for b in (q.get("rb") or [])] or [0])
        for c, q in Q.items():
            rb = q.get("rb") or []
            p = q.get("p")
            for s in self.list:
                if s["c"] != c or s["st"] != "持有":
                    continue
                for b in rb:
                    k = b[0]
                    if k <= s["k"]:
                        continue
                    if b[2] <= s["sl"]:
                        s.update(st="停損", x=s["sl"], xk=k)
                        break
                    if b[1] >= s["tg"]:
                        s.update(st="達標", x=s["tg"], xk=k)
                        break
                    if mo and k in mkt_c and mkt_c[k] < mo:
                        s.update(st="大盤轉弱出場", x=b[3], xk=k)
                        break
                    if k - s["k"] >= TIME_STOP and b[3] <= s["e"]:
                        s.update(st="90 分鐘沒漲出場", x=b[3], xk=k)
                        break
                if s["st"] == "持有":
                    s["now"] = p
                    if rb and rb[-1][0] >= 77:
                        s.update(st="收盤出場", x=rb[-1][3], xk=rb[-1][0])
                if s.get("x"):
                    s["ret"] = round((s["x"] / s["e"] - 1 - COST) * 100, 2)
                elif p:
                    s["ret"] = round((p / s["e"] - 1 - COST) * 100, 2)
            if len(rb) <= OR_BARS or not self.eligible(c) or c in self.seen:
                continue
            orb = [b for b in rb if b[0] < OR_BARS]
            if len(orb) < OR_BARS - 1:
                continue
            orh = max(b[1] for b in orb)
            orl = min(b[2] for b in orb)
            o = rb[0][4] if len(rb[0]) > 4 else rb[0][3]
            fired = False
            for b in rb:
                k = b[0]
                if k < OR_BARS or k >= LAST_ENTRY:
                    continue
                if b[3] > orh:
                    e = b[3]
                    risk = e - orl
                    m_ok = (bool(mo) and k in mkt_c and mkt_c[k] > mo) if mkt else spy_ok
                    if risk <= 0 or risk / e > 0.06 or not m_ok or k < rb[-1][0] - 1:
                        self.seen.add(c)
                        fired = True
                        break
                    rs = ((e / o - 1) - ((mkt_c.get(k, mo) / mo - 1) if mo else 0)) * 100
                    s = {"c": c, "n": names.get(c, c), "k": k, "e": round(e, 2), "sl": round(orl, 2), "tg": round(e + R_MULT * risk, 2),
                         "orh": round(orh, 2), "st": "持有", "now": p, "ret": round(((p or e) / e - 1 - COST) * 100, 2),
                         "risk": round(risk / e * 100, 2), "rs": round(rs, 2), "fund": (self.fund.get(c) or {}).get("why")}
                    s["q"] = grade(s)
                    self.list.append(s)
                    self.seen.add(c)
                    new.append(s)
                    fired = True
                    break
            if not fired and p and last_k < LAST_ENTRY:
                rs = ((p / o - 1) - ((mkt_c.get(last_k, mo) / mo - 1) if mo else 0)) * 100
                watch.append({"c": c, "n": names.get(c, c), "p": p, "orh": round(orh, 2), "orl": round(orl, 2),
                              "dist": round((orh / p - 1) * 100, 2), "risk": round((orh - orl) / orh * 100, 2), "rs": round(rs, 2),
                              "fund": (self.fund.get(c) or {}).get("why")})
        watch.sort(key=lambda w: (w["dist"] - 0.3 * w["rs"]))
        self.watch = [w for w in watch if w["dist"] > -0.2 and w["risk"] <= 6][:20]
        self.mkt_ok = (bool(mo) and bool(mkt_c) and mkt_c[max(mkt_c)] > mo) if mkt else spy_ok
        return new

    def to_json(self):
        done = [s for s in self.list if s["st"] != "持有"]
        allr = [s.get("ret", 0) for s in self.list]
        return {"day": self.day, "list": self.list, "watch": self.watch, "bt": BT, "rule": __doc__, "mkt_ok": self.mkt_ok,
                "today": {"n": len(self.list), "done": len(done), "win": sum(1 for s in done if s.get("ret", 0) > 0),
                          "sum": round(sum(allr), 2), "avg": round(sum(allr) / len(allr), 2) if allr else 0}}
