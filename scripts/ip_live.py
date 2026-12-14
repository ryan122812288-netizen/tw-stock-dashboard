"""盤中 K 線預測（背景執行緒）：每幾分鐘抓自選股、當沖候選、熱門股今天的 5 分 K，
用 ai/ipath.py 的相似型態資料庫推算今天剩下的走勢，寫成 <market>_ip.json，跟著盤中資料一起推到 live 分支。"""
import json, os, sys, threading, time
from datetime import datetime
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ai"))
import ipath as IP  # noqa: E402

RAW = "https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/"


def _get(url):
    return IP.http_json(url, tries=2)


def watch_list(market):
    v = _get(RAW + "view/view.json") or {}
    return list(((v.get("userWatch") or {}).get(market)) or [])


def daytrade_top(repo, market, n=20):
    try:
        D = json.load(open(os.path.join(repo, "data", "daytrade.json")))
        M = D.get(market) or {}
        G = D["grid"]
        z = G.index(0)
        rows = sorted(((v[4][z] - v[5][z], c) for c, v in (M.get("s") or {}).items()), reverse=True)
        return [c for _, c in rows[:n]]
    except Exception:  # noqa: BLE001
        return []


class IPLive:
    def __init__(self, market, out_dir, repo, live_px, movers, every=150, cap=60):
        """live_px()：{代號: (現價, 交易所)}；movers()：目前漲跌最大的代號清單"""
        self.m, self.out, self.repo, self.live_px, self.movers, self.every, self.cap = market, out_dir, repo, live_px, movers, every, cap
        self.watch = watch_list(market)
        self.dt = daytrade_top(repo, market, n=400)
        bt = _get(RAW + "ipath/ipath_bt.json") or {}
        self.bt = (bt.get(market) or {}).get("bt") or {}
        self.built = bt.get("built")
        self.ready = False

    def syms(self):
        s = list(dict.fromkeys(self.watch + self.dt + list(self.movers() or [])))
        return s[:self.cap]

    def ysym(self, c, ex):
        if self.m == "us":
            return c
        return c + (".TWO" if ex in ("otc", "tpex") else ".TW")

    def merge_live(self, bars, p, now):
        """Yahoo 的 5 分 K 可能慢幾分鐘：用即時價補到現在這一根。"""
        oh, om = IP.OPEN[self.m]
        k = ((now.hour * 60 + now.minute) - (oh * 60 + om)) // 5
        if not 0 <= k < IP.NB[self.m] or not p:
            return bars
        last = int(np.where(np.isfinite(bars[:, 3]))[0].max()) if np.isfinite(bars[:, 3]).any() else -1
        if last < 0:
            return bars
        for j in range(last + 1, k + 1):
            c = bars[j - 1, 3]
            bars[j] = [c, c, c, c, 0]
        bars[k, 3] = p
        bars[k, 1] = max(bars[k, 1], p)
        bars[k, 2] = min(bars[k, 2], p)
        return bars

    def once(self):
        now = datetime.now(IP.TZ[self.m])
        oh, om = IP.OPEN[self.m]
        mins = (now.hour * 60 + now.minute) - (oh * 60 + om)
        if now.weekday() >= 5 or not 5 <= mins <= IP.NB[self.m] * 5 + 150:
            return
        today = now.strftime("%Y-%m-%d")
        px = self.live_px() or {}
        out = {}
        for c in self.syms():
            p, ex = px.get(c, (None, None))
            days, prev = IP.fetch(self.ysym(c, ex), self.m, rng="1d")
            if not days or today not in days:
                continue
            bars = self.merge_live(days[today].copy(), p, now)
            try:
                f = IP.live_forecast(self.m, bars, prev, sym=c, today=today)
            except Exception as e:  # noqa: BLE001
                print("  ! ip", c, e)
                f = None
            if f:
                f["y"] = prev
                out[c] = f
            time.sleep(0.05)
        obj = {"t": now.strftime("%Y-%m-%d %H:%M"), "day": today, "built": self.built, "bt": self.bt, "s": out}
        with open(os.path.join(self.out, f"{self.m}_ip.json"), "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
        self.ready = True
        print(f"ip {self.m}", len(out), "symbols")

    def loop(self):
        while True:
            t0 = time.time()
            try:
                self.once()
            except Exception as e:  # noqa: BLE001
                print("  ! ip loop", e)
            time.sleep(max(20, self.every - (time.time() - t0)))

    def start(self):
        threading.Thread(target=self.loop, daemon=True).start()
