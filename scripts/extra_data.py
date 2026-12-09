"""新增的資料與分析：處置/注意股、融資融券、選擇權 P/C、月營收、千張大戶、除權息、
熱力圖、推薦成績單、玩法雷達（市場環境研判）、手機推播。

全部只用標準函式庫。每個函式失敗都不影響主程式（主程式用 safe() 包起來）。
"""
import csv, io, json, math, os, re, statistics, sys, urllib.parse, urllib.request
from datetime import datetime, timedelta

TWSE = "https://www.twse.com.tw"
CODE4 = re.compile(r"[1-9]\d{3}")


def _h():
    import update as U  # noqa: WPS433
    return U


def roc_ymd(s):
    """115/12/09、115.12.09、115年12月09日 → 20261209"""
    m = re.findall(r"\d+", s or "")
    if len(m) < 3:
        return None
    y = int(m[0]) + (1911 if int(m[0]) < 1911 else 0)
    return f"{y}{int(m[1]):02d}{int(m[2]):02d}"


# ---------------------------------------------------------------- 處置、注意
def fetch_risk(trade_days_ymd):
    """trade_days_ymd：最近幾個交易日（YYYYMMDD，舊到新）。"""
    U = _h()
    today = trade_days_ymd[-1]
    out = {"punish": {}, "notice": {}, "near": [], "asof": today}
    p = U.get(f"{TWSE}/rwd/zh/announcement/punish?response=json")
    for x in (p or {}).get("data", []) or []:
        c = str(x[2]).strip()
        if not CODE4.fullmatch(c):
            continue
        per = str(x[6])
        end = roc_ymd(per.split("～")[-1]) if "～" in per else None
        if end and end < today:
            continue
        meas = "每 20 分鐘撮合" if "二十分鐘" in str(x[8]) else "每 5 分鐘撮合" if "五分鐘" in str(x[8]) else "每 2 分鐘撮合（人工管制）"
        out["punish"][c] = [str(x[3]).strip(), per.replace("115/", "").replace("116/", ""), str(x[7]).strip(), meas]
    cnt = {}
    for k, d in enumerate(trade_days_ymd[-5:]):
        n = U.get(f"{TWSE}/rwd/zh/announcement/notice?querytype=1&startDate={d}&endDate={d}&response=json")
        for x in (n or {}).get("data", []) or []:
            c = str(x[1]).strip()
            if not CODE4.fullmatch(c):
                continue
            e = cnt.setdefault(c, {"n": str(x[2]).strip(), "days": [], "why": ""})
            e["days"].append(k)
            e["why"] = re.sub(r"﹝.*?﹞|。$", "", str(x[4]))[:60]
    last3 = {2, 3, 4}
    for c, e in cnt.items():
        out["notice"][c] = [e["n"], len(e["days"]), e["why"], 4 in e["days"]]
        if c not in out["punish"] and len(set(e["days"]) & last3) >= 2:
            out["near"].append(c)
    out["nPunish"] = len(out["punish"])
    out["nNoticeToday"] = sum(1 for v in out["notice"].values() if v[3])
    return out


# ---------------------------------------------------------------- 融資融券
def fetch_margin(d):
    U = _h()
    r = U.get(f"{TWSE}/rwd/zh/marginTrading/MI_MARGN?date={d}&selectType=ALL&response=json")
    if not r or r.get("stat") != "OK" or not r.get("tables"):
        return None
    mk, st = {}, {}
    for t in r["tables"]:
        title = t.get("title") or ""
        if "信用交易統計" in title:
            for x in t.get("data", []):
                if x[0].startswith("融資金額"):
                    mk["fin"] = [round(U.num(x[4]) / 1e5, 1), round(U.num(x[5]) / 1e5, 1)]  # 仟元 → 億元
                elif x[0].startswith("融資"):
                    mk["finLots"] = [U.num(x[4]), U.num(x[5])]
                elif x[0].startswith("融券"):
                    mk["short"] = [U.num(x[4]), U.num(x[5])]
        elif "彙總" in title:
            for x in t.get("data", []):
                c = str(x[0]).strip()
                if not CODE4.fullmatch(c):
                    continue
                f0, f1, s0, s1 = (U.num(x[i]) or 0 for i in (5, 6, 11, 12))
                st[c] = [int(f1), int(f1 - f0), int(s1), int(s1 - s0), str(x[15]).strip()]
    if not mk:
        return None
    return {"date": d, "mkt": mk, "s": st}


# ---------------------------------------------------------------- 選擇權 P/C
def fetch_pc():
    U = _h()
    r = U.get("https://openapi.taifex.com.tw/v1/PutCallRatio")
    rows = []
    if isinstance(r, list) and r:
        for x in r:
            ks = list(x.keys())
            def pick(*want):
                for k in ks:
                    kl = k.lower()
                    if all(w in kl for w in want):
                        return x[k]
                return None
            d = pick("date")
            vr = pick("volume", "ratio") or pick("交易量", "比率") or pick("成交量", "比率")
            oi = pick("open", "ratio") or pick("interest", "ratio") or pick("oi", "ratio") or pick("未平倉", "比率")
            if d and vr is not None:
                rows.append([re.sub(r"\D", "", str(d))[-8:], U.num(vr), U.num(oi)])
    if not rows:  # 備援：期交所網頁
        body = U.get("https://www.taifex.com.tw/cht/3/pcRatio", as_json=False)
        if body:
            for m in re.finditer(r"(\d{4}/\d{1,2}/\d{1,2})</td>(.*?)</tr>", body, re.S):
                tds = [U.num(t) for t in re.findall(r"<td[^>]*>(.*?)</td>", m.group(2), re.S)]
                if len(tds) >= 6:
                    y, mo, da = m.group(1).split("/")
                    rows.append([f"{y}{int(mo):02d}{int(da):02d}", tds[2], tds[5]])
    rows = sorted({r[0]: r for r in rows if r[1] is not None}.values())
    return rows[-30:] or None


# ---------------------------------------------------------------- 月營收
def fetch_revenue():
    U = _h()
    r = U.get("https://openapi.twse.com.tw/v1/opendata/t187ap05_L")
    if not isinstance(r, list):
        return None, {}
    out, ind = {}, {}
    for x in r:
        c = str(x.get("公司代號", "")).strip()
        if not CODE4.fullmatch(c):
            continue
        ind[c] = str(x.get("產業別", "")).strip()
        rev = U.num(x.get("營業收入-當月營收"))
        out[c] = [str(x.get("資料年月", "")), round(rev / 1e5, 2) if rev else None,  # 千元 → 億元
                  U.num(x.get("營業收入-上月比較增減(%)")), U.num(x.get("營業收入-去年同月增減(%)")),
                  U.num(x.get("累計營業收入-前期比較增減(%)"))]
    return out, ind


def rev_history(hist_path, rev):
    """每月存一份營收，用來判斷「創近 12 個月新高」。"""
    U = _h()
    H = U.load(hist_path, {})
    for c, v in (rev or {}).items():
        if v[1] is None:
            continue
        H.setdefault(c, {})[v[0]] = v[1]
    for c in H:
        ks = sorted(H[c])[-13:]
        H[c] = {k: H[c][k] for k in ks}
    U.save(hist_path, H)
    hi = {}
    for c, v in (rev or {}).items():
        series = H.get(c, {})
        past = [series[k] for k in sorted(series) if k != v[0]][-11:]
        if v[1] and len(past) >= 6:
            hi[c] = v[1] >= max(past)
    return hi


# ---------------------------------------------------------------- 千張大戶（集保股權分散表，每週）
def fetch_tdcc(hist_path):
    U = _h()
    body = U.get("https://opendata.tdcc.com.tw/getOD.ashx?id=1-5", as_json=False, pause=0.3)
    if not body or "證券代號" not in body[:200]:
        return None
    week, cur = None, {}
    for row in csv.reader(io.StringIO(body.lstrip("﻿"))):
        if len(row) < 6 or not row[0].isdigit():
            continue
        week = row[0]
        c = row[1].strip()
        if not CODE4.fullmatch(c):
            continue
        lv = int(row[2])
        e = cur.setdefault(c, [0.0, 0])
        if lv == 15:
            e[0] = float(row[5])
        elif lv == 17:
            e[1] = int(row[3])
    if not cur:
        return None
    H = U.load(hist_path, {})
    H[week] = cur
    for k in sorted(H)[:-12]:
        del H[k]
    U.save(hist_path, H)
    ws = sorted(H)
    prev = H[ws[-2]] if len(ws) >= 2 else {}
    out = {}
    for c, (pct, holders) in cur.items():
        p = prev.get(c)
        out[c] = [pct, round(pct - p[0], 2) if p else None, round((holders / p[1] - 1) * 100, 2) if p and p[1] else None]
    return {"week": week, "s": out, "weeks": len(ws)}


# ---------------------------------------------------------------- 除權息預告
def fetch_exright():
    U = _h()
    r = U.get(f"{TWSE}/rwd/zh/exRight/TWT48U?response=json")
    out = []
    for x in (r or {}).get("data", []) or []:
        d = roc_ymd(x[0])
        c = str(x[1]).strip()
        cash = U.num(re.sub(r"<[^>]+>", "", str(x[7])))
        out.append([d, c, str(x[2]).strip(), str(x[3]).strip(), cash])
    out.sort()
    return out


# ---------------------------------------------------------------- 熱力圖、收盤價表
def heat_and_close(day_all, ind):
    rows = []
    close = {}
    for c, o in day_all.items():
        if not o.get("c"):
            continue
        close[c] = o["c"]
        if not CODE4.fullmatch(c) or not o.get("a"):
            continue
        prev = o["c"] - o["d"]
        rows.append([c, o["n"], round(o["d"] / prev * 100, 2) if prev else 0, round(o["a"] / 1e8, 2), ind.get(c, "其他")])
    rows.sort(key=lambda x: -x[3])
    return rows[:180], close


# ---------------------------------------------------------------- 推薦成績單
def track_record(hist_path, day_ymd, trade_days_ymd, DAYS, picks):
    """記錄每天的隔日沖/當沖/長期清單，下一個交易日用實際價格算結果。"""
    U = _h()
    H = U.load(hist_path, {"days": {}, "res": {"ov": [], "dt": [], "lt": []}})
    D0 = DAYS[0]
    days = sorted(H["days"])
    idx = {d: i for i, d in enumerate(trade_days_ymd)}
    for d in days:
        e = H["days"][d]
        if d >= day_ymd or d not in idx:
            continue
        gap = idx[day_ymd] - idx[d] if day_ymd in idx else None
        if gap == 1 and not e.get("done1"):
            for kind in ("ov", "dt"):
                for c, p in e.get(kind, []):
                    o = D0.get(c)
                    if not o or not o.get("o") or not p:
                        continue
                    prev = o["c"] - o["d"]
                    H["res"][kind].append([d, c, round((o["o"] / p - 1) * 100, 2), round((o["c"] / p - 1) * 100, 2),
                                           round((o["h"] / p - 1) * 100, 2), round(((o["h"] - o["l"]) / prev * 100) if prev else 0, 2)])
            e["done1"] = True
        if gap == 20 and not e.get("done20"):
            for c, p in e.get("lt", []):
                o = D0.get(c)
                if o and o.get("c") and p:
                    H["res"]["lt"].append([d, c, round((o["c"] / p - 1) * 100, 2)])
            e["done20"] = True
    if picks:
        H["days"][day_ymd] = {**H["days"].get(day_ymd, {}),
                              "ov": [[x["c"], x["p"]] for x in picks.get("ov", [])[:10]],
                              "dt": [[x["c"], x["p"]] for x in picks.get("dt", [])[:10]],
                              "lt": [[x["c"], x["p"]] for x in picks.get("lt", [])[:10]]}
    for k in sorted(H["days"])[:-40]:
        del H["days"][k]
    for k in H["res"]:
        H["res"][k] = H["res"][k][-400:]
    U.save(hist_path, H)
    return summarize_track(H)


def summarize_track(H):
    S = {}
    ov = H["res"]["ov"]
    if ov:
        last = ov[-150:]
        S["ov"] = {"n": len(last), "days": len({x[0] for x in last}),
                   "winOpen": round(sum(x[2] > 0 for x in last) / len(last) * 100),
                   "avgOpen": round(statistics.mean(x[2] for x in last), 2),
                   "avgClose": round(statistics.mean(x[3] for x in last), 2),
                   "avgHigh": round(statistics.mean(x[4] for x in last), 2),
                   "recent": last[-10:]}
        byday = {}
        for x in last:
            byday.setdefault(x[0], []).append(x[2])
        S["ov"]["daily"] = [[d, round(statistics.mean(v), 2), len(v)] for d, v in sorted(byday.items())][-15:]
    dt = H["res"]["dt"]
    if dt:
        last = dt[-150:]
        S["dt"] = {"n": len(last), "avgAmp": round(statistics.mean(x[5] for x in last), 2),
                   "ampOver3": round(sum(x[5] >= 3 for x in last) / len(last) * 100)}
    lt = H["res"]["lt"]
    if lt:
        last = lt[-150:]
        S["lt"] = {"n": len(last), "win": round(sum(x[2] > 0 for x in last) / len(last) * 100),
                   "avg": round(statistics.mean(x[2] for x in last), 2)}
    S["since"] = min(H["days"]) if H["days"] else None
    return S


# ---------------------------------------------------------------- 玩法雷達
def pct_rank(series, v):
    a = [x for x in series if x is not None]
    if len(a) < 5 or v is None:
        return None
    return round(sum(x <= v for x in a) / len(a) * 100)


def next_trade_day(d):
    d = d + timedelta(days=1)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def regime(D, hist_path, cfg):
    """依各種市場數據判斷四種玩法目前的環境。門檻用「跟自己歷史比」的百分位，不寫死。"""
    U = _h()
    H = U.load(hist_path, {})
    ix = D["index"]
    cl = [x[1] for x in ix]
    amt = [x[2] for x in ix]
    bad = set(cfg.get("bad_days", ["11/24"]))
    rets = [math.log(cl[i] / cl[i - 1]) for i in range(1, len(cl)) if cl[i - 1] and ix[i][0] not in bad and ix[i - 1][0] not in bad]
    vol20 = statistics.pstdev(rets[-20:]) * math.sqrt(252) * 100 if len(rets) >= 20 else None
    vols = [statistics.pstdev(rets[i - 20:i]) * math.sqrt(252) * 100 for i in range(20, len(rets) + 1)]
    sma = lambda a, n: sum(a[-n:]) / n if len(a) >= n else None
    p, m5, m20, m60 = cl[-1], sma(cl, 5), sma(cl, 20), sma(cl, 60)
    m20prev = sum(cl[-25:-5]) / 20 if len(cl) >= 25 else m20
    hi = max(cl)
    ch1 = (cl[-1] / cl[-2] - 1) * 100
    amt_ratio = amt[-1] / (sum(amt[-21:-1]) / 20) if len(amt) > 21 else 1
    mkt = D.get("mkt") or []
    f5 = sum(x[1] for x in mkt[-5:]); f20 = sum(x[1] for x in mkt)
    fstreak = 0
    for x in reversed(mkt):
        s = (x[1] > 0) - (x[1] < 0)
        if fstreak == 0:
            fstreak = s
        elif s and (s > 0) == (fstreak > 0):
            fstreak += s
        else:
            break
    adv = dict(D.get("adv") or [])
    up = U.num(str(adv.get("上漲(漲停)", "0")).split("(")[0]) or 0
    dn = U.num(str(adv.get("下跌(跌停)", "0")).split("(")[0]) or 0
    breadth = up / (up + dn) * 100 if up + dn else None
    mg = (D.get("margin") or {}).get("mkt", {})
    fin = mg.get("fin")
    fin_chg = (fin[1] - fin[0]) if fin else None
    pc = D.get("pc") or []
    pc_oi = pc[-1][2] if pc else None
    risk = D.get("risk") or {}
    n_pun = risk.get("nPunish")
    usx = D.get("usx") or {}
    sox = (usx.get("series") or {}).get("^SOX")
    sox1 = (sox[-1][1] / sox[-2][1] - 1) * 100 if sox and len(sox) > 1 else None
    vix = (usx.get("series") or {}).get("^VIX")
    vixv = vix[-1][1] if vix else None

    # 歷史快照（每天一筆），之後百分位會越來越準
    snap = {"vol20": vol20, "amt": amt[-1], "fin": fin[1] if fin else None, "finChg": fin_chg, "pcoi": pc_oi,
            "pun": n_pun, "breadth": breadth, "f5": f5}
    H.setdefault("snap", {})[D["asof"]] = snap
    for k in sorted(H["snap"])[:-260]:
        del H["snap"][k]
    hs = list(H["snap"].values())
    col = lambda k: [s.get(k) for s in hs]
    vol_pct = pct_rank(vols + col("vol20"), vol20)
    amt_pct = pct_rank(amt, amt[-1])
    pun_pct = pct_rank(col("pun"), n_pun)
    finchg_pct = pct_rank(col("finChg"), fin_chg)

    # 重大事件：下一個交易日開盤前有沒有大事
    today = datetime.strptime(D["asof"], "%Y-%m-%d")
    nxt = next_trade_day(today)
    ev_tonight, ev_soon = [], []
    for e in cfg.get("events", []):
        try:
            ed = datetime.strptime(e["d"], "%Y-%m-%d")
        except (KeyError, ValueError):
            continue
        if today < ed <= nxt or (e.get("night") and ed == nxt):
            ev_tonight.append(e)
        elif nxt < ed <= nxt + timedelta(days=7):
            ev_soon.append(e)
    ev_w = max([e.get("w", 1) for e in ev_tonight] or [0])
    month = today.month
    season = (cfg.get("seasonality") or {}).get(str(month))

    track = D.get("track") or {}
    ov_t = track.get("ov") or {}

    def clamp(v):
        return max(0, min(100, round(v)))

    R = {}
    trend_up = p > m20 and m20 >= m20prev
    trend_dn = p < m20 and m20 < m20prev
    # 隔日沖
    s, why = 50, []
    if trend_up:
        s += 12; why.append(f"指數在 20 日線（{m20:,.0f}）之上且 20 日線往上，強勢股隔天比較容易延續")
    elif trend_dn:
        s -= 12; why.append(f"指數在 20 日線（{m20:,.0f}）之下且 20 日線往下，強勢股隔天常開高走低")
    if f5 > 0:
        s += 8; why.append(f"外資近 5 日買超約 {f5:,.0f} 億元")
    elif f5 < 0:
        s -= 8; why.append(f"外資近 5 日賣超約 {abs(f5):,.0f} 億元")
    if breadth is not None:
        s += (breadth - 50) * 0.3
        why.append(f"今天上漲家數占 {breadth:.0f}%")
    if ev_w:
        s -= 6 * ev_w; why.append("今晚到明早有重大事件：" + "、".join(e["t"] for e in ev_tonight) + "，留倉過夜跳空風險變大")
    if sox1 is not None and abs(sox1) >= 2:
        why.append(f"費半前一晚 {sox1:+.1f}%，美股波動大")
    if ov_t.get("n", 0) >= 20:
        adj = (ov_t["winOpen"] - 50) * 0.3
        s += adj
        why.append(f"系統過去 {ov_t['days']} 天的隔日沖清單，隔天開高的比例 {ov_t['winOpen']}%、平均開盤 {ov_t['avgOpen']:+.2f}%")
    if pun_pct is not None and pun_pct >= 80:
        s -= 5; why.append(f"處置股數量 {n_pun} 檔，在近期偏高（投機過熱）")
    R["ov"] = {"s": clamp(s), "why": why}
    # 當沖
    s, why = 50, []
    if vol_pct is not None:
        s += (vol_pct - 50) * 0.35
        why.append(f"大盤 20 日波動度約 {vol20:.0f}%（年化），在近期排第 {vol_pct} 百分位；波動越大當沖機會越多，但也越容易被洗")
    if amt_pct is not None:
        s += (amt_pct - 50) * 0.25
        why.append(f"今天成交值 {amt[-1]:,} 億元，是 20 日平均的 {amt_ratio:.2f} 倍")
    if not trend_up and not trend_dn:
        s += 6; why.append("指數在 20 日線附近來回，偏區間震盪，適合短進短出")
    if n_pun is not None:
        why.append(f"目前處置股 {n_pun} 檔：處置股改成分盤撮合，不適合當沖")
    R["dt"] = {"s": clamp(s), "why": why}
    # 波段
    s, why = 50, []
    if m5 and m20 and m60:
        if m5 > m20 > m60:
            s += 15; why.append("5、20、60 日均線多頭排列")
        elif m5 < m20 < m60:
            s -= 15; why.append("5、20、60 日均線空頭排列")
        else:
            why.append("均線糾結，方向還不明確")
    s += max(-12, min(12, f20 / 100))
    why.append(f"外資近 20 日{'買超' if f20 >= 0 else '賣超'}約 {abs(f20):,.0f} 億元")
    if finchg_pct is not None and finchg_pct >= 85 and fin_chg and fin_chg > 0:
        s -= 6; why.append(f"融資今天增加 {fin_chg:,.1f} 億元，散戶追價偏熱")
    elif fin_chg is not None:
        why.append(f"融資餘額 {fin[1]:,.0f} 億元（今天 {fin_chg:+,.1f} 億）")
    if ev_soon:
        why.append("未來一週事件：" + "、".join(e["t"] for e in ev_soon))
    R["sw"] = {"s": clamp(s), "why": why}
    # 長期
    s, why = 55, []
    dd = (p / hi - 1) * 100
    if dd <= -8:
        s += 10; why.append(f"指數距三個月高點 {dd:.1f}%，拉回後分批的價位比追高好")
    elif dd >= -2:
        s -= 5; why.append(f"指數接近三個月高點（{dd:+.1f}%），一次買足容易買在高點，適合分批")
    else:
        why.append(f"指數距三個月高點 {dd:.1f}%")
    if trend_dn and f20 < 0:
        s -= 8; why.append("目前還是下跌趨勢、外資也在賣，就算要長期布局也要拉長時間、分更多次，不要一次買足")
    elif trend_up and f20 > 0:
        s += 4; why.append("趨勢向上且外資買超，長期持有的順風")
    if season:
        s += (season.get("up", 50) - 50) * 0.15
        why.append(season.get("t", ""))
    if vixv:
        why.append(f"美股恐慌指數 VIX {vixv:.1f}" + ("，偏高時通常是分批的機會但波動也大" if vixv >= 22 else ""))
    R["lt"] = {"s": clamp(s), "why": why}

    lab = lambda v: "適合" if v >= 62 else "中性" if v >= 45 else "先觀望"
    for k in R:
        R[k]["l"] = lab(R[k]["s"])
    if R["lt"]["l"] == "適合":
        R["lt"]["l"] = "可以分批"
        R[k]["why"] = [w for w in R[k]["why"] if w][:5]

    # 先不要碰
    avoid = []
    for c, v in (risk.get("punish") or {}).items():
        avoid.append([c, v[0], f"處置中（{v[1]}，{v[3]}）"])
    for c in risk.get("near", []):
        v = risk["notice"].get(c)
        if v:
            avoid.append([c, v[0], f"近 3 天被列注意 {v[1]} 次，可能快被處置"])
    ms = (D.get("margin") or {}).get("s", {})
    ia = D.get("instAll") or {}
    for c, m in ms.items():
        f = ia.get(c)
        base = m[0] - m[1]
        if base >= 2000 and m[1] / base >= 0.08 and f and f[0] < 0:
            avoid.append([c, (D.get("names") or {}).get(c, c), f"融資一天增加 {m[1]:,} 張（+{m[1] / base * 100:.0f}%），但外資近 5 日賣超"])
    seen, uniq = set(), []
    for a in avoid:
        if a[0] in seen:
            continue
        seen.add(a[0]); uniq.append(a)
    R["avoid"] = uniq[:20]
    R["facts"] = {"p": p, "m20": round(m20), "m60": round(m60) if m60 else None, "vol20": round(vol20, 1) if vol20 else None, "volPct": vol_pct,
                  "amt": amt[-1], "amtRatio": round(amt_ratio, 2), "f5": round(f5), "f20": round(f20), "fstreak": fstreak,
                  "breadth": round(breadth) if breadth is not None else None, "fin": fin, "finChg": fin_chg, "pcoi": pc_oi,
                  "nPunish": n_pun, "sox1": round(sox1, 2) if sox1 is not None else None, "vix": vixv, "ch1": round(ch1, 2)}
    R["events"] = [[e["d"], e["t"]] for e in ev_tonight + ev_soon]
    R["asof"] = D["asof"]
    H.setdefault("log", {})[D["asof"]] = {k: R[k]["s"] for k in ("ov", "dt", "sw", "lt")}
    for k in sorted(H["log"])[:-260]:
        del H["log"][k]
    U.save(hist_path, H)
    return R


# ---------------------------------------------------------------- 手機推播（ntfy）
def push(topic, title, body, tags="chart_with_upwards_trend", click=None):
    if not topic:
        return
    try:
        import base64
        hdr = {"Title": "=?UTF-8?B?" + base64.b64encode(title.encode("utf-8")).decode() + "?=",
               "Tags": tags, "Priority": "default"}
        if click:
            hdr["Click"] = click
        req = urllib.request.Request("https://ntfy.sh/" + urllib.parse.quote(topic), data=body.encode("utf-8"), headers=hdr, method="POST")
        urllib.request.urlopen(req, timeout=20).read()
        print("push ok")
    except Exception as e:  # noqa: BLE001
        print("  ! push failed", e, file=sys.stderr)
