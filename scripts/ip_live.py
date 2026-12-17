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
        self.own = {}  # 自己用即時報價累積的 5 分 K：{代號: {slot: [o,h,l,c]}}（Yahoo 台股 5 分 K 會延遲約 20 分鐘）
        self.own_day = None
        try:  # 接班時先把分支上今天已經算好的拿回來，避免收盤後新的一班用空資料蓋掉
            old = _get(RAW + ("live/tw_ip.json" if market == "tw" else "live-us/us_ip.json"))
            if old and old.get("s"):
                os.makedirs(out_dir, exist_ok=True)
                with open(os.path.join(out_dir, f"{market}_ip.json"), "w", encoding="utf-8") as fh:
                    json.dump(old, fh, ensure_ascii=False, separators=(",", ":"))
        except Exception as e:  # noqa: BLE001
            print("  ! ip restore", e)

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

    def sample(self):
        now = datetime.now(IP.TZ[self.m])
        day = now.strftime("%Y-%m-%d")
        if self.own_day != day:
            self.own, self.own_day = {}, day
        oh, om = IP.OPEN[self.m]
        k = ((now.hour * 60 + now.minute) - (oh * 60 + om)) // 5
        if not 0 <= k < IP.NB[self.m]:
            return
        for c, v in (self.live_px() or {}).items():
            p = v[0] if v else None
            if not p:
                continue
            d = self.own.setdefault(c, {})
            if not d and len(v) > 2 and v[2]:
                d[0] = [v[2], max(v[2], p), min(v[2], p), p]  # 用開盤價補第一根
            b = d.get(k)
            if b is None:
                prev = d[max(d)][3] if d else p
                d[k] = [prev, max(prev, p), min(prev, p), p]
            else:
                b[1], b[2], b[3] = max(b[1], p), min(b[2], p), p

    def own_bars(self, c):
        d = self.own.get(c)
        if not d:
            return None
        bars = np.full((IP.NB[self.m], 5), np.nan)
        last = None
        for k in range(max(d) + 1):
            if k in d:
                last = d[k]
                bars[k] = d[k] + [0]
            elif last is not None:
                bars[k] = [last[3]] * 4 + [0]
        return bars

    def sample_loop(self):
        while True:
            try:
                self.sample()
            except Exception as e:  # noqa: BLE001
                print("  ! ip sample", e)
            time.sleep(30)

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
            v = px.get(c) or (None, None)
            p, ex = v[0], v[1]
            ob = self.own_bars(c)
            if self.m == "tw":
                # 台股：Yahoo 5 分 K 延遲又常被限流，直接用自己每 30 秒累積的即時 5 分 K
                days, prev = None, None
            else:
                days, prev = IP.fetch(self.ysym(c, ex), self.m, rng="1d")
            yb = days.get(today) if days else None
            if yb is None and ob is None:
                continue
            if yb is None:
                bars = ob
            else:
                bars = yb.copy()
                if ob is not None:  # Yahoo 還沒到的時段用自己累積的補上
                    for k in range(len(bars)):
                        if not np.isfinite(bars[k, 3]) and np.isfinite(ob[k, 3]):
                            bars[k] = ob[k]
                bars = self.merge_live(bars, p, now)
            if not prev:
                try:
                    prev = (self.live_px().get(c) or [None, None, None, None])[3]
                except Exception:  # noqa: BLE001
                    prev = None
            try:
                f = IP.live_forecast(self.m, bars, prev, sym=c, today=today)
            except Exception as e:  # noqa: BLE001
                print("  ! ip", c, e)
                f = None
            if f:
                f["y"] = prev
                out[c] = f
            if self.m != "tw":
                time.sleep(0.05)
        obj = {"t": now.strftime("%Y-%m-%d %H:%M"), "day": today, "built": self.built, "bt": self.bt, "s": out}
        fp = os.path.join(self.out, f"{self.m}_ip.json")
        if not out and os.path.exists(fp):  # 這一輪什麼都沒算到（例如收盤後才接班）：保留原本的，不要蓋成空的
            try:
                old = json.load(open(fp, encoding="utf-8"))
                if old.get("s"):
                    print(f"ip {self.m} 0 symbols, keep previous", old.get("t"))
                    self.ready = True
                    return
            except Exception:  # noqa: BLE001
                pass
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
        threading.Thread(target=self.sample_loop, daemon=True).start()
