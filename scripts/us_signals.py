"""美股即時當沖訊號（開盤 30 分鐘區間突破）：
  - 只看「平常波動大」的股票（ATR 前 1/3，波動小的扣掉手續費沒得賺），而且基本面不能太差（虧損、市值太小、本益比離譜的排除，槓桿 ETF 也排除）。
  - 標普 500 ETF（SPY）現價要在今天開盤價之上（大盤往下時不追多）。
  - 開盤後 30 分鐘（美東 10:00）以後、到 12:30 前，5 分 K 收盤第一次站上「開盤 30 分鐘最高點」就發訊號：
      買進價＝那根 K 收盤，停損＝開盤 30 分鐘最低點，目標＝買進價＋2 倍風險；沒碰到就收盤前賣。
  - 每一筆訊號整天追蹤：碰目標、碰停損、還在場內（現在賺賠多少），收盤後結算，當作模擬成績。
回測（最近約 53 天、5 分 K）寫在 BT，網頁照實顯示。"""
import math

OR_BARS = 6          # 開盤 30 分鐘 = 6 根 5 分 K
LAST_ENTRY = 36      # 12:30 以後不再發新訊號
R_MULT = 2.0
COST = 0.0016
BT = {"days": 53, "n": 1138, "win": 0.47, "avg": -0.07, "note": "最近約 53 個交易日、約 220 檔美股的 5 分 K 回測；同一套規則（不挑股票）平均每筆 −0.17%，加上「波動大＋大盤在開盤價之上」兩個條件後改善到 −0.07%，扣掉來回手續費 0.16% 仍然小賠。"}


def ema(a):
    return a


class Signals:
    def __init__(self, atr_rank=None, fund=None):
        self.day = None
        self.list = []
        self.seen = set()
        self.atr_rank = atr_rank or {}  # 代號 → ATR 百分位（0~1）
        self.fund = fund or {}  # 代號 → {g: ok/bad/etf/lev, why}

    def restore(self, j, day):
        if j and j.get("day") == day and j.get("list") is not None:
            self.day = day
            self.list = j["list"]
            self.seen = {x["c"] for x in self.list}

    def update(self, Q, names, day, spy_ok):
        """Q：{代號: {"p":現價, "rb":[[slot,h,l,c],...]}}；回傳這次新出現的訊號（推播用）"""
        if self.day != day:
            self.day, self.list, self.seen = day, [], set()
        new = []
        for c, q in Q.items():
            rb = q.get("rb") or []
            if len(rb) <= OR_BARS:
                continue
            p = q.get("p")
            orb = [b for b in rb if b[0] < OR_BARS]
            if len(orb) < OR_BARS - 1:
                continue
            orh = max(b[1] for b in orb)
            orl = min(b[2] for b in orb)
            # 追蹤已發出的訊號
            for s in self.list:
                if s["c"] != c or s["st"] != "持有":
                    continue
                for b in rb:
                    if b[0] <= s["k"]:
                        continue
                    if b[2] <= s["sl"]:
                        s.update(st="停損", x=s["sl"], xk=b[0])
                        break
                    if b[1] >= s["tg"]:
                        s.update(st="達標", x=s["tg"], xk=b[0])
                        break
                if s["st"] == "持有":
                    s["now"] = p
                    if rb[-1][0] >= 77:
                        s.update(st="收盤出場", x=rb[-1][3], xk=rb[-1][0])
                if s.get("x"):
                    s["ret"] = round((s["x"] / s["e"] - 1 - COST) * 100, 2)
                elif p:
                    s["ret"] = round((p / s["e"] - 1 - COST) * 100, 2)
            if c in self.seen or self.atr_rank.get(c, 0) < 0.66 or not spy_ok or (self.fund.get(c) or {}).get("g") in ("bad", "lev"):
                continue
            for b in rb:
                k = b[0]
                if k < OR_BARS or k >= LAST_ENTRY:
                    continue
                if b[3] > orh:
                    e = b[3]
                    risk = e - orl
                    if risk <= 0 or risk / e > 0.06:
                        break
                    # 只在剛觸發時發（最新兩根內），太久以前的就不追
                    if k < rb[-1][0] - 1:
                        self.seen.add(c)
                        break
                    s = {"c": c, "n": names.get(c, c), "k": k, "e": round(e, 2), "sl": round(orl, 2), "tg": round(e + R_MULT * risk, 2),
                         "orh": round(orh, 2), "st": "持有", "now": p, "ret": round(((p or e) / e - 1 - COST) * 100, 2),
                         "risk": round(risk / e * 100, 2), "fund": (self.fund.get(c) or {}).get("why")}
                    self.list.append(s)
                    self.seen.add(c)
                    new.append(s)
                    break
        return new

    def to_json(self):
        done = [s for s in self.list if s["st"] != "持有"]
        allr = [s.get("ret", 0) for s in self.list]
        return {"day": self.day, "list": self.list, "bt": BT, "rule": __doc__.split("\n回測")[0],
                "today": {"n": len(self.list), "done": len(done), "win": sum(1 for s in done if s.get("ret", 0) > 0),
                          "sum": round(sum(allr), 2)}}


def slot_of(ts, rs):
    return int((ts - rs) // 300)
