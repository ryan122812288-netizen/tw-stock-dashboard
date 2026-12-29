#!/usr/bin/env python3
"""盤中即時清單：從開盤一路跑到收盤，每 90 秒抓一次約 250 檔股票的公開報價，
算出盤中隔日沖候選、當沖熱門、漲停、跌停，寫成 live.json 推到 live 分支（不觸發網站重建）。

用法：python scripts/intraday.py            # 一直跑到 13:36
      python scripts/intraday.py once       # 只跑一次（測試用）
"""
import json, math, os, re, socket, subprocess, sys, threading, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update as U  # noqa: E402

OUT = os.environ.get("LIVE_DIR", "/tmp/livebranch")
REPO = os.environ.get("GITHUB_REPOSITORY", "")
TOKEN = os.environ.get("GITHUB_TOKEN", "")
INTERVAL = int(os.environ.get("LIVE_INTERVAL", "90"))
EXCH = {}   # 代號 → "otc"（上櫃）；沒有就是上市
HIST = []   # 最近幾次的 (時間, {代號: (價, 量)}, 指數) 用來抓急拉、急殺


def tick(p):
    """台股升降單位"""
    return 0.01 if p < 10 else 0.05 if p < 50 else 0.1 if p < 100 else 0.5 if p < 500 else 1 if p < 1000 else 5


def rt(p, up=False):
    t = tick(p)
    v = (math.ceil if up else math.floor)(p / t + 1e-9) * t
    return round(v, 2)


def universe(D):
    codes = []
    for r in D.get("heat") or []:
        codes.append(r[0])
    codes += D.get("watch") or []
    codes += U.CFG.get("watch", [])
    for k in ("ov", "dt", "lt"):
        codes += [x["c"] for x in (D.get("picks") or {}).get(k, [])]
    codes += [a[0] for a in (D.get("regime") or {}).get("avoid", [])]
    codes += [x["c"] for x in (D.get("screen") or {}).get("top", [])]
    tse = list(dict.fromkeys(c for c in codes if c))[:280]
    otc = [r[0] for r in (D.get("otc") or [])[:140] if r[0] not in tse]
    EXCH.update({c: "otc" for c in otc})
    return tse + otc


def extras(D, core):
    """其他全部上市、上櫃股票（給網站「查任何一檔」看即時價）。"""
    have = set(core)
    tse = [c for c in (D.get("close") or {}) if c not in have and re.fullmatch(r"\d{4,6}[A-Z]?", c)]
    otc = []
    try:
        r = U.get("https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes", tries=2)
        for x in r or []:
            if not isinstance(x, dict):
                continue
            c = str(x.get("SecuritiesCompanyCode") or x.get("Code") or "").strip()
            if re.fullmatch(r"\d{4}", c) and c not in have and U.num(x.get("TransactionAmount")):
                otc.append(c)
    except Exception as e:  # noqa: BLE001
        print("  ! otc list", e, file=sys.stderr)
    for c in otc:
        EXCH.setdefault(c, "otc")
    print("extras tse", len(tse), "otc", len(otc))
    return tse + otc


def parse(r):
    out = {}
    for x in (r or {}).get("msgArray", []) or []:
        z = U.num(x.get("z"))
        if z is None:
            z = U.num((x.get("b") or "").split("_")[0]) or U.num((x.get("a") or "").split("_")[0])
        sv = lambda k: sum(U.num(v) or 0 for v in (x.get(k) or "").split("_") if v)
        bv, av = sv("g"), sv("f")
        out[x.get("c")] = {"bv": bv, "av": av, "n": x.get("n"), "p": z, "y": U.num(x.get("y")), "o": U.num(x.get("o")), "h": U.num(x.get("h")),
                           "l": U.num(x.get("l")), "v": U.num(x.get("v")), "u": U.num(x.get("u")), "w": U.num(x.get("w")), "tm": x.get("t"), "x": "otc" if x.get("ex") == "otc" else "tse"}
    return out


# 交易所對 GitHub 主機常常回應很慢（一次 10 秒以上，還會逾時、查不到網址），所以：
#   自選股自己一小批、最優先；其他分批在背景輪流抓；抓不到就保留上一筆，不會整批消失；主迴圈每 PUSH 秒把手上最新的推出去。
PUSH = int(os.environ.get("LIVE_PUSH", "30"))
_dns, _gai = {}, socket.getaddrinfo


def _getaddrinfo(host, *a, **k):      # 網址查詢偶爾失敗時，用上一次查到的結果
    key = (host, a, tuple(sorted(k.items())))
    for i in range(3):
        try:
            _dns[key] = _gai(host, *a, **k)
            return _dns[key]
        except OSError:
            if key in _dns:
                return _dns[key]
            if i == 2:
                raise
            time.sleep(.5)


socket.getaddrinfo = _getaddrinfo


def raw_quotes(part, ix, timeout):
    ex = "|".join(f"{EXCH.get(c, 'tse')}_{c}.tw" for c in part)
    if ix:
        ex = "tse_t00.tw|" + ex
    try:
        req = urllib.request.Request("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?" + urllib.parse.urlencode({"ex_ch": ex, "json": "1", "delay": "0"}), headers=U.UA)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return parse(json.loads(r.read().decode("utf-8", "replace")))
    except Exception:  # noqa: BLE001
        return {}


class Pump:
    """3 條線一起抓（每次之間停一下，不猛打）：1 條專抓自選股，2 條輪流抓其他，每 4 批插 1 批冷門股"""
    def __init__(self, prio, codes, ext):
        self.q, self.ft, self.qa, self.qf, self.n = {}, {}, {}, {}, [0, 0]
        self.prio = prio
        rest = [c for c in codes if c not in prio]
        self.core = [rest[i:i + 45] for i in range(0, len(rest), 45)]
        self.ext = [ext[i:i + 45] for i in range(0, len(ext), 45)]
        self.ci = self.ei = self.k = 0
        self.every = 4
        self.lk = threading.Lock()
        for f in (self.fast, self.slow, self.slow):
            threading.Thread(target=f, daemon=True).start()

    def put(self, r):
        now = time.time()
        self.n[0 if r else 1] += 1
        with self.lk:
            for c, v in r.items():
                if v.get("p"):
                    self.q[c], self.ft[c] = v, now

    def fast(self):
        while True:
            t0 = time.time()
            self.put(raw_quotes(self.prio, True, 14))
            time.sleep(max(3, 15 - (time.time() - t0)))

    def slow(self):
        while True:
            with self.lk:
                self.k += 1
                if self.ext and (self.k % self.every == 0 or not self.core):
                    b, kind = self.ext[self.ei % len(self.ext)], 1
                    self.ei += 1
                else:
                    b, kind = self.core[self.ci % len(self.core)], 0
                    self.ci += 1
            r = raw_quotes(b, False, 18)
            if kind:
                self.n[0 if r else 1] += 1
                for c, v in r.items():
                    if v.get("p"):
                        self.qa[c] = [v["p"], v.get("y"), v.get("o"), v.get("h"), v.get("l"), v.get("v"), v.get("n")]
                        self.qf[c] = time.time()
            else:
                self.put(r)
            time.sleep(1.5)

    def snap(self):
        """開盤後不用開盤前抓的（那是昨天的收盤和成交量）"""
        n = U.now_tw()
        op = time.time() - ((n.hour * 60 + n.minute - 540) * 60 + n.second) if n.hour >= 9 else 0
        with self.lk:
            return {c: v for c, v in self.q.items() if self.ft[c] >= op}, {c: v for c, v in list(self.qa.items()) if self.qf.get(c, 0) >= op}


def frac_now():
    t = U.now_tw()
    m = t.hour * 60 + t.minute - 9 * 60
    if m < 0 or m > 275:  # 盤前或收盤後：報價是前一個完整交易日
        return 1.0
    return max(0.03, min(1.0, m / 270))


def compute(D, Q):
    prev_amt = {r[0]: r[3] * 1e8 for r in D.get("heat") or []}
    prev_amt.update({r[0]: r[4] * 1e8 for r in D.get("otc") or []})
    old = HIST[0][1] if len(HIST) >= 3 else {}
    mins = max(1.0, frac_now() * 270)
    risk = D.get("risk") or {}
    bad = set((risk.get("punish") or {}).keys()) | set(risk.get("near") or [])
    ia = D.get("instAll") or {}
    fr = frac_now()
    ov, dt, lu, ld, hot, rd, ro = [], [], [], [], [], [], []
    for c, q in Q.items():
        if c == "t00" or not q.get("p") or not q.get("y") or not q.get("h") or not q.get("l"):
            continue
        p, y, h, l = q["p"], q["y"], q["h"], q["l"]
        ch = (p / y - 1) * 100
        amt = (q.get("v") or 0) * 1000 * p
        pa = prev_amt.get(c)
        vr = amt / (pa * fr) if pa else None
        amp = (h - l) / y * 100
        nh = (h - p) / p * 100
        pos = (p - l) / (h - l) * 100 if h > l else 50
        f = ia.get(c) or [0, 0, 0, 0, 0, 0, 0]
        imb = round(q["bv"] / q["av"], 2) if q.get("av") else None
        row = {"c": c, "n": q.get("n") or (D.get("names") or {}).get(c, c), "p": p, "ch": round(ch, 2), "amt": round(amt / 1e8, 1), "imb": imb, "l": l,
               "vr": round(vr, 2) if vr else None, "amp": round(amp, 2), "nh": round(nh, 2), "pos": round(pos), "f5": f[0], "t5": f[2], "bad": c in bad,
               "x": q.get("x", "tse"), "o": q.get("o"), "h": h}
        o0 = old.get(c)
        if o0 and o0[0] and q.get("v"):
            row["mo"] = round((p / o0[0] - 1) * 100, 2)             # 約 4~5 分鐘內漲跌
            pace = q["v"] / mins                                     # 今天平均每分鐘成交張數
            row["dv"] = round((q["v"] - o0[1]) / (pace * (len(HIST) * INTERVAL / 60)), 1) if pace else None  # 這段時間的量是平常的幾倍
        if q.get("u") and p >= q["u"]:
            lu.append(row)
        elif q.get("w") and p <= q["w"]:
            ld.append(row)
        hot.append(row)
        if c in bad:
            continue
        if 2.5 <= ch < 9.5 and nh <= 1.5 and (vr or 0) >= 1.3 and amt >= 3e8:
            ov.append({**row, "s": round(ch * 4 + min(vr, 5) * 6 - nh * 5 + (5 if f[0] > 0 else 0) + (5 if f[2] > 0 else 0))})
        if amt >= 3e8 and amp >= 2.5 and p >= 20:
            dt.append({**row, "s": round(amp * 10 + math.log10(max(amt, 1e8) / 1e8) * 10)})
        o = q.get("o") or y
        if c.startswith("00"):  # ETF 不列入推薦
            continue
        floor_amt = 1.5e8 if row["x"] == "otc" else 3e8
        im = imb if imb is not None else 1.0
        # 當沖推薦：一定排出名次；完全符合的 ok=True，其餘是「接近條件」
        locked = bool(q.get("u") and p >= q["u"])
        if 0.5 <= ch <= 9 and not locked and amt >= floor_amt * 0.5 and p >= 10 and h > l and pos >= 45:
            ok = 1.5 <= ch <= 8.5 and p > o and pos >= 65 and amt >= floor_amt and (vr or 0) >= 1.5 and im >= 1.0
            e = rt(max(min(o, p), l + 0.6 * (h - l)))
            e = min(e, p)
            sl = rt(min(e - tick(e), max(l, e - max(0.012 * e, 0.35 * (h - l)))))
            tg = rt(max(h, e + (e - sl)), up=True)
            tg2 = rt(e + 2 * (e - sl), up=True)
            if q.get("u"):
                tg, tg2 = min(tg, q["u"]), min(tg2, q["u"])
            sc = ch * 3 + min(vr or 0, 6) * 5 + (pos - 65) / 5 + min(im, 3) * 5 + math.log10(max(amt, 1e8) / 1e8) * 8 + max(0, row.get("mo") or 0) * 4 + (4 if f[0] > 0 else 0) + (4 if f[2] > 0 else 0) + (5 if p > o else -5) + (12 if ok else 0)
            why = [("站上" if p > o else "還在") + f"開盤價 {o}" + ("" if p > o else "下面"), f"量比 {vr:.1f} 倍" if vr else "量比未知", f"在今天區間 {round(pos)}% 位置"]
            if imb and imb >= 1.3:
                why.append(f"委買是委賣 {imb:.1f} 倍")
            if f[2] > 0:
                why.append("投信近 5 日買超")
            rd.append({**row, "s": round(sc), "ok": ok, "e": e, "sl": sl, "tg": tg, "tg2": tg2, "why": "、".join(why)})
        # 隔日沖推薦：一定排出名次；鎖漲停的也列（隔天常開高，但買不到）
        if 1.5 <= ch and nh <= 3 and pos >= 60 and amt >= floor_amt * 0.5:
            ok = 3 <= ch < 9.5 and nh <= 1.2 and pos >= 80 and (vr or 0) >= 1.5 and amt >= floor_amt and im >= 1.0 and not locked
            sl = rt(max(l, p * 0.97))
            tg = rt(p * 1.03, up=True)
            if q.get("u") and not locked:
                tg = min(tg, q["u"])
            sc = min(ch, 9.5) * 4 + min(vr or 0, 5) * 6 - nh * 5 + min(im, 3) * 6 + (5 if f[0] > 0 else 0) + (5 if f[2] > 0 else 0) + (12 if ok else 0) - (8 if locked else 0)
            why = ["鎖漲停（排隊買不一定買得到）"] if locked else [f"離今天最高 {nh:.1f}%"]
            why.append(f"量比 {vr:.1f} 倍" if vr else "量比未知")
            if imb and imb >= 1.3:
                why.append(f"委買是委賣 {imb:.1f} 倍")
            if f[0] > 0:
                why.append("外資近 5 日買超")
            ro.append({**row, "s": round(sc), "ok": ok, "lu": locked, "e": p, "sl": sl, "tg": tg, "why": "、".join(why)})
    ov.sort(key=lambda x: -x["s"]); dt.sort(key=lambda x: -x["s"]); hot.sort(key=lambda x: -x["amt"])
    rd.sort(key=lambda x: -x["s"]); ro.sort(key=lambda x: -x["s"])
    for L, top in ((rd, 70), (ro, 65)):
        for x in L:
            x["st"] = 5 if x["ok"] and x["s"] >= top else 4 if x["ok"] else 3 if x["s"] >= top * .7 else 2 if x["s"] >= top * .45 else 1
    bt = D.get("bt")
    if bt and bt.get("ov"):
        try:
            import backtest as BT
            ix0 = Q.get("t00") or {}
            mk = BT.b_mkt((ix0["p"] / ix0["y"] - 1) * 100) if ix0.get("p") and ix0.get("y") else "f"
            base_up = (bt.get("sum") or {}).get("ovUp") or 0.5
            for x in ro:
                st = BT.lookup(bt["ov"], BT.ov_keys(x["ch"], x["nh"], x.get("vr"), mk))
                if not st:
                    continue
                x["bt"], x["btl"] = st["v"], st["k"].count("|")
                e = BT.stars_from(st, base_up)
                x["st0"] = x["st"]
                x["st"] = e if st["v"][0] >= 40 else max(1, min(5, round((x["st"] + e) / 2)))
                if x["st"] < 4:
                    x["ok"] = False
            ro.sort(key=lambda x: (-x["st"], -((x.get("bt") or [0, 0, 0])[2]), -x["s"]))
        except Exception as e:  # noqa: BLE001
            print("bt live", e)
    jump = sorted([r for r in hot if not r["c"].startswith("00") and (r.get("mo") or 0) >= 1.5 and (r.get("dv") or 0) >= 2.5 and not r["bad"]], key=lambda r: -r["mo"])
    lu.sort(key=lambda x: -x["amt"]); ld.sort(key=lambda x: -x["amt"])
    t = U.now_tw()
    m = t.hour * 60 + t.minute
    phase = "收盤" if m < 540 or m > 815 else "早盤" if m < 630 else "盤中" if m < 750 else "尾盤"
    ix = Q.get("t00") or {}
    ixo = HIST[0][2] if len(HIST) >= 3 else None
    ixmo = round((ix["p"] / ixo - 1) * 100, 2) if ixo and ix.get("p") else None
    return {"rd": rd[:20], "ro": ro[:20], "jump": jump[:15], "nrd": sum(1 for x in rd if x["ok"]), "nro": sum(1 for x in ro if x["ok"]), "njump": len(jump), "ixmo": ixmo,
            "notc": sum(1 for c in Q if EXCH.get(c) == "otc"),
            "ov": ov[:20], "dt": dt[:20], "lu": lu[:20], "ld": ld[:20], "hot": hot[:20], "nov": len(ov), "ndt": len(dt), "nlu": len(lu), "nld": len(ld),
            "phase": phase, "n": len(Q), "frac": round(fr, 2)}


PUSHED = {"ov": [], "am": [], "jump": [], "ix": [], "sum": []}
MAXP = {"ov": 3, "am": 3, "jump": 4, "ix": 2}


def bt_txt(x):
    b = x.get("bt")
    if not b:
        return ""
    return f"\n   📊 過去 {b[0]} 次類似：隔天開高 {round(b[1] * 100)}%、平均開盤 {b[2]:+.1f}%、盤中最高平均 {b[4]:+.1f}%"


def plan(x, kind):
    if kind == "rd":
        return f"參考：拉回 {x['e']} 附近、停損 {x['sl']}、目標 {x['tg']} / {x['tg2']}"
    return f"參考：收盤前 {x['e']} 附近、停損 {x['sl']}（今天低點或 -3%）、隔天目標 {x['tg']}" + bt_txt(x)


def alerts(D, I):
    """很甜的盤口才推：尾盤隔日沖、早盤強勢攻擊。每檔每天最多一次，每種最多 3 則。"""
    import extra_data as X
    topic = U.CFG.get("ntfy")
    if not topic:
        return
    t = U.now_tw()
    m = t.hour * 60 + t.minute
    site = U.CFG.get("site") or None
    pro = (D.get("pro") or {}).get("s") or {}
    def extra(c):
        p = pro.get(c) or []
        bits = []
        if len(p) > 4 and p[4]:
            bits.append(f"RS {p[4]}")
        if p and p[0] is not None:
            bits.append(f"昨日當沖比 {p[0]:.0f}%")
        return ("、" + "、".join(bits)) if bits else ""
    if 760 <= m <= 805:  # 12:40–13:25 尾盤隔日沖
        for x in I["ov"]:
            if len(PUSHED["ov"]) >= MAXP["ov"]:
                break
            if x["c"] in PUSHED["ov"] or x["s"] < 55 or (x["vr"] or 0) < 2 or x["nh"] > 0.8 or (x.get("imb") or 0) < 1.3:
                continue
            PUSHED["ov"].append(x["c"])
            X.push(topic, f"尾盤隔日沖機會：{x['n']} {x['c']}",
                   f"{x['p']}（{x['ch']:+.2f}%）量比 {x['vr']:.1f} 倍、離最高 {x['nh']:.1f}%、委買/委賣 {x['imb']:.1f} 倍{extra(x['c'])}\n"
                   f"參考停損：今天最低 {x['l']}；隔天開高先走（目標約 {rt(x['p'] * 1.03, True)}）。\n條件篩選，不是買進指令，請自己判斷。", tags="moneybag", click=site)
    # 盤中急拉：約 4~5 分鐘內漲 1.8% 以上、這段的量是平常的 3 倍以上、還沒漲停
    if 545 <= m <= 795:
        for x in I.get("jump") or []:
            if len(PUSHED["jump"]) >= MAXP["jump"]:
                break
            if x["c"] in PUSHED["jump"] or x["c"] in PUSHED["am"] or x["mo"] < 1.8 or (x.get("dv") or 0) < 3 or x["ch"] >= 8 or x["pos"] < 90 or x["amt"] < 2:
                continue
            PUSHED["jump"].append(x["c"])
            X.push(topic, f"盤中急拉：{x['n']} {x['c']}",
                   f"{x['p']}（今天 {x['ch']:+.2f}%，近 5 分鐘 {x['mo']:+.2f}%）這幾分鐘的量是平常的 {x['dv']:.1f} 倍、委買/委賣 {x.get('imb') or 0:.1f} 倍{extra(x['c'])}\n"
                   f"急拉後常回測，追價要小量；跌回 {rt(x['p'] / (1 + x['mo'] / 100))}（拉之前的價）就代表失敗。\n條件篩選，不是買進指令。", tags="zap", click=site)
    # 大盤急殺：約 4~5 分鐘內加權指數跌 0.6% 以上
    ixmo = I.get("ixmo")
    if ixmo is not None and ixmo <= -0.6 and 545 <= m <= 805 and len(PUSHED["ix"]) < MAXP["ix"] and (not PUSHED["ix"] or m - PUSHED["ix"][-1] >= 45):
        PUSHED["ix"].append(m)
        X.push(topic, "大盤急殺，手上當沖部位注意",
               f"加權指數近 5 分鐘 {ixmo:+.2f}%。當沖部位先檢查停損，不要在急殺時攤平。", tags="warning", click=site)
    # 收盤速報：13:31 以後用收盤資料告訴你今天的隔日沖明天怎麼賣
    if 811 <= m <= 818 and "close" not in PUSHED["sum"]:
        good = [x for x in I.get("ro") or [] if x.get("st", 0) >= 3 and not x.get("bad")][:3]
        if good:
            PUSHED["sum"].append("close")
            lines = [f"{i + 1}. {x['n']} {x['c']} 收 {x['p']}（{x['ch']:+.2f}%）{'★' * x.get('st', 0)}{'（鎖漲停）' if x.get('lu') else ''}\n   明天開高 1–3% 先賣一半；沒開高、跌破 {x['l']}（今天低點）就出場" + bt_txt(x) for i, x in enumerate(good)]
            X.push(topic, "收盤速報：今天的隔日沖明天怎麼賣", "\n".join(lines) + "\n網站已換成明天的作戰計畫；傍晚法人資料出來後會再更新。\n條件篩選，不是買賣指令。", tags="bell", click=site)
    # 兩次清單整理：09:20 當沖觀察、12:50 隔日沖候選
    for key, lo, hi, kind, title in (("am-list", 560, 575, "rd", "當沖觀察清單"), ("pm-list", 770, 785, "ro", "隔日沖候選清單")):
        good = [x for x in I.get(kind) or [] if x.get("st", 0) >= 3]
        if lo <= m <= hi and key not in PUSHED["sum"] and good:
            PUSHED["sum"].append(key)
            lines = [f"{i + 1}. {x['n']} {x['c']} {x['p']}（{x['ch']:+.2f}%）{'★' * x.get('st', 0)}{'' if x.get('ok') else '（接近條件）'}\n   {plan(x, kind)}" for i, x in enumerate(good[:3])]
            X.push(topic, f"{title}（{t.strftime('%H:%M')}）", "\n".join(lines) + f"\n完全符合 {I['n' + kind]} 檔，網站上有完整排名。\n條件篩選，不是買進指令。", tags="clipboard", click=site)
    if 550 <= m <= 630:  # 09:10–10:30 早盤強勢
        for x in sorted(I["hot"], key=lambda r: -(r.get("vr") or 0)):
            if len(PUSHED["am"]) >= MAXP["am"]:
                break
            if x["c"] in PUSHED["am"] or x["c"] in PUSHED["jump"] or x["c"].startswith("00") or x.get("bad") or not (3 <= x["ch"] <= 8) or (x["vr"] or 0) < 3 or x["pos"] < 85 or x["amt"] < 5 or (x.get("imb") or 0) < 1.5:
                continue
            PUSHED["am"].append(x["c"])
            X.push(topic, f"早盤強勢攻擊：{x['n']} {x['c']}",
                   f"{x['p']}（{x['ch']:+.2f}%）量比 {x['vr']:.1f} 倍、在今天高檔（位置 {x['pos']}%）、委買/委賣 {x['imb']:.1f} 倍{extra(x['c'])}\n"
                   f"當沖參考停損：今天最低 {x['l']} 或跌破開盤價。\n條件篩選，不是買進指令，請自己判斷。", tags="rocket", click=site)


def git(*a, cwd=OUT):
    return subprocess.run(["git", *a], cwd=cwd, check=False, capture_output=True, text=True)


def setup_branch():
    os.makedirs(OUT, exist_ok=True)
    if not os.path.isdir(os.path.join(OUT, ".git")):
        git("init", "-q")
        git("checkout", "-q", "-b", "live")
        git("config", "user.name", "stock-bot")
        git("config", "user.email", "stock-bot@users.noreply.github.com")
        if REPO and TOKEN:
            git("remote", "add", "origin", f"https://x-access-token:{TOKEN}@github.com/{REPO}.git")


def publish(obj, first):
    U.save(os.path.join(OUT, "live.json"), obj)
    if not (REPO and TOKEN):
        print("（沒有 GITHUB_TOKEN，只寫本機）")
        return
    git("add", "live.json")
    if os.path.exists(os.path.join(OUT, "tw_ip.json")):
        git("add", "tw_ip.json")
    if os.path.exists(os.path.join(OUT, "pre.json")):
        git("add", "pre.json")
    try:
        import slots
        slots.spread(OUT, ["live.json", "tw_ip.json", "pre.json"], git)
    except Exception as e:  # noqa: BLE001
        print("slots", e)
    if first:
        git("commit", "-q", "-m", "live")
    else:
        git("commit", "-q", "--amend", "-m", "live")
    r = git("push", "-q", "-f", "origin", "live")
    print("push", "ok" if r.returncode == 0 else r.stderr[-200:])


def preclose(PM, D):
    """13:06、13:12、13:18 各算一次「尾盤隔日沖」名單（ai/ovpro.py），13:12 那次推播"""
    import shutil
    root, d, done, b = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."), "/tmp/ovm", set(), 0
    while True:
        t = U.now_tw(); m = t.hour * 60 + t.minute
        if m > 808 or t.weekday() >= 5:
            return
        if m >= 765 and not os.path.exists(d + "/meta.json") and b < 5:
            b += 1
            subprocess.run(["git", "clone", "-q", "--depth", "1", "-b", "ovm", f"https://github.com/{REPO}", d], capture_output=True, timeout=120)
        if m >= 765 and "uni" not in done and os.path.exists(d + "/meta.json"):      # 12:45 起把模型要看的 400 多檔都排進輪流抓的名單
            done.add("uni")
            try:
                U_ = [c for c in json.load(open(d + "/meta.json", encoding="utf-8")).get("uni") or []]
                tse = set(D.get("close") or {})
                have = {c for p in [PM.prio] + PM.core for c in p}
                new = [c for c in U_ if c not in have]
                for c in new:
                    if c not in tse:
                        EXCH[c] = "otc"
                ch = [new[i:i + 45] for i in range(0, len(new), 45)]
                with PM.lk:
                    PM.ext, PM.ei, PM.every = ch or PM.ext, 0, 2
                print("尾盤名單：多抓", len(new), "檔")
            except Exception as e:  # noqa: BLE001
                print("  ! 尾盤名單擴充", e, file=sys.stderr)
        for k in (786, 792, 798):
            if k <= m < k + 6 and k not in done and os.path.exists(d + "/meta.json"):
                done.add(k)
                try:
                    shutil.copyfile(os.path.join(OUT, "live.json"), "/tmp/pre_live.json")
                    r = subprocess.run([sys.executable, "-W", "ignore", os.path.join(root, "ai", "ovpro.py"), "live", d, "/tmp/pre_live.json", "/tmp/pre.json"], capture_output=True, text=True, timeout=240)
                    print("尾盤名單", r.stdout[-400:], r.stderr[-300:])
                    if r.returncode == 0:
                        shutil.copyfile("/tmp/pre.json", os.path.join(OUT, "pre.json.tmp")); os.replace(os.path.join(OUT, "pre.json.tmp"), os.path.join(OUT, "pre.json"))
                        if k >= 792 and "push" not in done and U.CFG.get("ntfy"):
                            done.add("push")
                            import extra_data as X
                            j = json.load(open("/tmp/pre.json", encoding="utf-8")); L = (j["bt"].get("lvl") or [])[j["lv"]]
                            X.push(U.CFG["ntfy"], "🌙 尾盤隔日沖名單（13:25 前）", "\n".join(f"{i + 1}. {x['n']} {x['c']}　現價 {x['p']}　今天 {x['r1']:+.1f}%" for i, x in enumerate(j["s"][:5]))
                                   + (f"\n今天這種強度，過去前 5 名扣成本平均 {L[3]:+.2f}%、{L[4]}% 賺錢" if L[3] is not None else "") + "\n做法是明天開盤就賣。遇到突發大跌，一天可能賠 10%，不要重壓。不是買賣建議。", "crescent_moon", U.CFG.get("site"))
                except Exception as e:  # noqa: BLE001
                    print("  ! 尾盤名單", type(e).__name__, str(e)[:200])
        time.sleep(10)


def main():
    once = len(sys.argv) > 1 and sys.argv[1] == "once"
    D = U.load(os.path.join(U.DATA, "data.json"), {})
    codes = universe(D)
    print("universe", len(codes))
    setup_branch()
    first = True
    last_ix = {}
    try:
        ext = extras(D, codes)
    except Exception as e:  # noqa: BLE001
        print("  ! extras", e, file=sys.stderr)
        ext = []
    prio = [c for c in dict.fromkeys((U.CFG.get("fast") or ["2303", "9933", "4927"]) + (D.get("watch") or []) + (U.CFG.get("watch") or [])) if c][:25]
    PM = Pump(prio, codes, ext)
    if not once:
        threading.Thread(target=preclose, args=(PM, D), daemon=True).start()
    cyc, tick_at = 0, 0
    for _ in range(45):      # 等第一輪大致抓到
        if len(PM.q) >= len(codes) * .6:
            break
        time.sleep(1)
    LQ = {}
    try:  # 盤中 K 線預測（背景）：自選股＋當沖候選＋漲跌最大的
        import ip_live
        def movers():
            r = sorted(((abs(v["p"] / v["y"] - 1), c) for c, v in list(LQ.items()) if v.get("p") and v.get("y") and len(c) == 4 and not c.startswith("00")), reverse=True)
            return [c for _, c in r[:15]]
        ip_live.IPLive("tw", OUT, os.path.join(os.path.dirname(__file__), ".."), lambda: {c: (v.get("p"), v.get("x"), v.get("o"), v.get("y")) for c, v in list(LQ.items())}, movers, every=180, cap=560).start()
    except Exception as e:  # noqa: BLE001
        print("  ! ip start", e, file=sys.stderr)
    while True:
        t0 = time.time()
        try:
            Q, QA = PM.snap()
            if Q:
                LQ.update(Q)
                big = time.time() - tick_at >= INTERVAL - 5          # 急拉急殺、提醒照舊每 90 秒看一次
                ix = Q.get("t00") or {}
                if ix.get("p") and ix.get("y"):
                    last_ix = ix
                elif last_ix:
                    ix = dict(last_ix, stale=True)
                cyc += 1
                obj = {"t": U.now_tw().strftime("%Y-%m-%d %H:%M:%S"), "q": {c: v for c, v in Q.items()}, "qa": dict(QA), "ix": ix, "intra": compute(D, Q)}
                if big:
                    tick_at = time.time()
                    HIST.append((time.time(), {c: (v.get("p"), v.get("v") or 0) for c, v in Q.items()}, ix.get("p")))
                    del HIST[:-3]
                publish(obj, first)
                first = False
                if not big:
                    raise StopIteration
                try:
                    alerts(D, obj["intra"])
                except Exception as e:  # noqa: BLE001
                    print("  ! alerts", e, file=sys.stderr)
                try:
                    import price_alerts as PA, extra_data as X
                    px = {c: v.get("p") for c, v in Q.items() if v.get("p")}
                    px.update({c: v[0] for c, v in QA.items() if v and v[0]})
                    nm = {c: v.get("n") for c, v in Q.items()}
                    nm.update({c: v[6] for c, v in QA.items() if v and len(v) > 6})
                    PA.check("tw", px, nm, X.push, U.CFG.get("ntfy"), U.CFG.get("site"))
                except Exception as e:  # noqa: BLE001
                    print("  ! price alerts", e, file=sys.stderr)
                first = False
                I = obj["intra"]
                print(obj["t"], "quotes", len(Q), "qa", len(QA), "otc", I["notc"], "rd", I["nrd"], "ro", I["nro"], "jump", I["njump"], "ixmo", I["ixmo"], "抓成功/失敗", PM.n)
        except StopIteration:
            pass
        except Exception as e:  # noqa: BLE001
            print("  ! loop error", e, file=sys.stderr)
        t = U.now_tw()
        mm = t.hour * 60 + t.minute
        if once or mm > 13 * 60 + 36 or mm < 8 * 60 + 30 or t.weekday() >= 5:
            break
        time.sleep(max(5, PUSH - (time.time() - t0)))


if __name__ == "__main__":
    main()
