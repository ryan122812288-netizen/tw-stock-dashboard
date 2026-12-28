"""🧙 大師持股：有名投資人每季向美國證管會公開的持股（13F），從 13f.info 取得（robots.txt 允許；每次間隔 1.3 秒、抓過的不再抓）。
  python ai/gurus.py collect <資料夾>            更新 holdings.json（只抓新的申報）
  python ai/gurus.py eval <histdir> <資料夾> <out.json>   回測「公布後才跟單」有沒有用＋整理目前持股
重點：持股是季底的，公布大約晚 45 天，所以一律從「公布日的下一個交易日」才開始算；選擇權（買權賣權）不算；放空和現金看不到。
"""
import json, os, re, sys, time, urllib.request
import numpy as np
import pandas as pd

UA = {"User-Agent": "tw-stock-dashboard ryan122812288-netizen@users.noreply.github.com"}
# CIK: (投資人, 機構, 風格, 算不算進「大師共識」)
G = {
    1067983: ("巴菲特（波克夏）", "好公司、合理價、抱很久", 1), 1336528: ("艾克曼 Ackman", "只押少數幾檔大公司", 1), 1649339: ("貝瑞 Burry（大賣空）", "逆勢、便宜股", 1),
    1536411: ("朱肯米勒 Druckenmiller", "看大趨勢、換股快", 1), 1656456: ("泰珀 Tepper", "危機入市、科技與中國", 1), 1040273: ("勒布 Loeb", "事件型、科技", 1),
    1167483: ("柯爾曼（老虎環球）", "成長科技股", 1), 1061768: ("克拉曼 Klarman", "價值投資、安全邊際", 1), 1709323: ("李彔（喜馬拉雅）", "蒙格推薦的價值投資人", 1),
    1697748: ("伍德 Cathie Wood（ARK）", "破壞式創新", 1), 1029160: ("索羅斯基金", "總體經濟、分散", 1), 1079114: ("艾因霍恩 Einhorn", "價值、放空", 1), 1489933: ("艾因霍恩 Einhorn（新公司）", "價值、放空", 1),
    921669: ("伊坎 Icahn", "買進後逼公司改革", 1), 1135730: ("拉豐（Coatue）", "科技成長股", 1), 1061165: ("Lone Pine", "高品質成長股", 1), 1103804: ("Viking Global", "基本面多空", 1),
    949509: ("霍華馬克斯（橡樹）", "景氣循環、便宜資產", 1), 1112520: ("Akre Capital", "能一直複利的好公司", 1), 1569205: ("史密斯 Terry Smith", "英國巴菲特、高品質", 1),
    1549575: ("帕布萊 Pabrai", "學巴菲特、極度集中", 1), 1647251: ("霍恩（TCI）", "有護城河的大公司", 1), 1541617: ("Altimeter", "科技、AI", 1), 2045724: ("Situational Awareness", "押注 AI 基礎建設", 1),
    1553733: ("格林伯格（Brave Warrior）", "集中價值", 1), 1350694: ("達里歐（橋水）", "分散、總體經濟", 0), 1045810: ("輝達公司自己投資的", "AI 供應鏈", 0), 1166559: ("蓋茲基金會", "長抱", 0),
}
log = lambda *a: print(*a, flush=True)


def get(u):
    for k in range(3):
        try:
            time.sleep(1.3)
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(8 * (k + 1))
    log("  ! 抓不到", u, err)
    return None


def collect(d):
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "holdings.json")
    try:
        H = json.load(open(p))
    except FileNotFoundError:
        H = {}
    new = 0
    for cik in G:
        b = get(f"https://13f.info/manager/{cik:010d}")
        if not b:
            continue
        o = H.setdefault(str(cik), {"f": {}})
        for tr in re.findall(r"<tr.*?</tr>", b, re.S):
            m = re.search(r'data-order="(\d{4}-\d\d-\d\d)">\s*<a href="/13f/(\d+)-', tr)
            dates = re.findall(r'data-order="(\d{4}-\d\d-\d\d)"', tr)
            # 只用原始申報；事後更正、補報的（HR/A）當時還不知道，不拿來回測
            if not m or len(dates) < 2 or "13F-HR/A" in tr or re.search(r"new-holdings|restatement", tr) or m.group(2) in o["f"]:
                continue
            if m.group(1) < "2015-09":
                continue
            j = get(f"https://13f.info/data/13f/{m.group(2)}")
            try:
                rows = json.loads(j)["data"]
            except Exception:  # noqa: BLE001
                continue
            h = {}
            for r in rows:
                if not r[0] or r[8]:
                    continue
                t = r[0].upper().replace(".", "-").replace("/", "-")
                x = h.setdefault(t, [0, 0])
                x[0] += r[4] or 0
                x[1] += r[6] or 0
            tot = sum(x[0] for x in h.values()) or 1
            top = sorted(h.items(), key=lambda z: -z[1][0])[:120]
            o["f"][m.group(2)] = {"q": m.group(1), "d": dates[-1], "n": len(h), "v": tot, "h": {t: [round(x[0] / tot * 100, 3), x[1], round(x[0] / x[1] * 1000, 3) if x[1] else 0] for t, x in top}}
            new += 1
        json.dump(H, open(p, "w"), separators=(",", ":"))
        log(G[cik][0], len(o["f"]))
    log("新抓", new)
    return new


def series(H, cik):
    """依公布日排好，同一季只留最早公布的那份"""
    out = {}
    for f in sorted((H.get(str(cik)) or {"f": {}})["f"].values(), key=lambda f: f["d"]):
        out.setdefault(f["q"], f)
    return [out[q] for q in sorted(out)]


def diff(a, b):
    """前一季 a → 這一季 b 每檔的動作：new／add／cut／out；用隱含股價抓出股票分割，避免把分割當成加碼"""
    A, B, o = (a or {"h": {}})["h"], b["h"], {}
    for t, x in B.items():
        if t not in A:
            o[t] = ("new", None) if a else ("old", None)
            continue
        y = A[t]
        s = x[1] / y[1] if y[1] else 1
        p = x[2] / y[2] if y[2] else 1
        if (s > 1.4 or s < .7) and abs(s * p - 1) < .4 and min(abs(s - k) / k for k in (1.5, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50, .5, .333, .25, .2, .125, .1, .05)) < .06:
            s = 1.0
        o[t] = ("add", s - 1) if s > 1.1 else ("cut", s - 1) if s < .9 else ("keep", s - 1)
    for t, y in A.items():
        if t not in B and y[0] >= .3:
            o[t] = ("out", -1)
    return o


def signals(H, days, cols):
    """每天已經公開的大師訊號（公布日隔天才生效，140 天沒更新就失效）→ {名稱: DataFrame}"""
    key = {str(c).replace(".", "-"): j for j, c in enumerate(cols)}
    T, N = len(days), len(cols)
    cnt, conv, act = np.zeros((T, N)), np.zeros((T, N)), np.zeros((T, N))
    for cik, g in G.items():
        if not g[2]:
            continue
        S = series(H, cik)
        for i, f in enumerate(S):
            a = days.searchsorted(pd.Timestamp(f["d"]), side="right")
            z = days.searchsorted(pd.Timestamp(S[i + 1]["d"]), side="right") if i + 1 < len(S) else T
            z = min(z, a + 97)
            if a >= T:
                continue
            for t, x in f["h"].items():
                j = key.get(t)
                if j is not None and x[0] >= .3:
                    cnt[a:z, j] += 1
                    conv[a:z, j] += min(x[0], 15)
            if i:
                for t, (k, s) in diff(S[i - 1], f).items():
                    j = key.get(t)
                    if j is not None:
                        w = f["h"].get(t, S[i - 1]["h"].get(t))[0]
                        act[a:z, j] += min(w, 5) * {"new": 1, "add": min(1, s or 0), "cut": max(-1, s or 0), "out": -1}.get(k, 0)
    D = lambda a: pd.DataFrame(a, index=days, columns=cols)
    return {"guru": D(cnt + conv / 100), "gnew": D(act)}, D(cnt), D(conv), D(act)


def stat(x, base, bench):
    """x、base、bench：每日報酬 Series。回傳年化、對照、每年勝負、月超額 t 值"""
    x = x.dropna()
    if len(x) < 250:
        return None
    b, s = base.reindex(x.index).fillna(0), bench.reindex(x.index).fillna(0)
    yr = len(x) / 252
    ann = lambda r: float(np.exp(np.log1p(r).sum() / yr) - 1)
    m = lambda r: np.log1p(r).groupby([r.index.year, r.index.month]).sum()
    e, e2 = m(x) - m(b), m(x) - m(s)
    y = np.log1p(x).groupby(x.index.year).sum() - np.log1p(b).groupby(x.index.year).sum()
    y2 = np.log1p(x).groupby(x.index.year).sum() - np.log1p(s).groupby(x.index.year).sum()
    eq = (1 + x).cumprod()
    t = lambda e: round(float(e.mean() / (e.std(ddof=1) / len(e) ** .5 + 1e-9)), 2)
    return {"from": str(x.index[0].date()), "yrs": round(yr, 1), "ann": round(ann(x) * 100, 1), "uni": round(ann(b) * 100, 1), "spy": round(ann(s) * 100, 1), "t": t(e), "ts": t(e2),
            "wy": int((y > 0).sum()), "wys": int((y2 > 0).sum()), "ny": len(y), "dd": round(float((eq / eq.cummax() - 1).min()) * 100, 0)}


def evaluate(hist, d, dst):
    import sys as _s
    _s.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import alpha as A
    H = json.load(open(os.path.join(d, "holdings.json")))
    O, Hi, L, C, V, ok, names = A.load(os.path.join(hist, "hist_us.npz"), 5, 2e7)
    days, cols = C.index, C.columns
    r = C.pct_change(fill_method=None).clip(-.6, 1.5)
    etf = {c for c in cols if "倍" in str(names.get(c, "")) or "ETF" in str(names.get(c, "")) or c in ("SPY", "QQQ", "SMH", "SOXX", "IWM", "DIA", "TLT", "GLD", "SLV")}
    okS = ok.copy()
    okS[[c for c in cols if c in etf]] = False
    base = r.where(okS.shift(1, fill_value=False)).mean(axis=1)
    sp = pd.DataFrame(json.load(open(os.path.join(hist, "idx.json")))["SPY"])          # 含息的標普 500 ETF
    spy = pd.Series(sp[1].to_numpy(float), index=pd.to_datetime(sp[0].astype(str))).pct_change().reindex(days).fillna(0)
    key = {str(c).replace(".", "-"): c for c in cols}
    rn = r.fillna(0).to_numpy()
    ci = {c: j for j, c in enumerate(cols)}
    has = C.notna().to_numpy()
    out = {"built": time.strftime("%Y-%m-%d %H:%M"), "g": [], "s": {}, "p": {}}
    st = {}
    for cik, g in G.items():
        S = series(H, cik)
        if not S:
            continue
        W = np.zeros(C.shape)
        cov = []
        for i, f in enumerate(S):
            a = days.searchsorted(pd.Timestamp(f["d"]), side="right") + 1        # 公布隔天收盤買進，再隔天開始算報酬
            z = days.searchsorted(pd.Timestamp(S[i + 1]["d"]), side="right") + 1 if i + 1 < len(S) else len(days)
            z = min(z, a + 97)
            top = sorted(f["h"].items(), key=lambda z_: -z_[1][0])[:10]
            tw = sum(x[0] for _, x in top) or 1
            w = [(ci[key[t]], x[0]) for t, x in top if t in key and a < len(days) and has[min(a, len(days) - 1) - 1, ci[key[t]]]]
            cov.append(sum(x for _, x in w) / tw)
            if w and sum(x for _, x in w) / tw >= .5:
                s = sum(x for _, x in w)
                for j, x in w:
                    W[a:z, j] = x / s
        on = W.sum(1) > 0
        px = pd.Series((W * rn).sum(1), index=days)[on]
        q = stat(px, base, spy)
        cur, prv = S[-1], S[-2] if len(S) > 1 else None
        D = diff(prv, cur) if prv else {}
        old = (pd.Timestamp(days[-1]) - pd.Timestamp(cur["d"])).days > 150
        W_ = lambda t: cur["h"].get(t, (prv or cur)["h"].get(t, [0]))[0]
        pick = lambda k, n: [[t, round(W_(t), 1), None if D[t][1] is None else round(D[t][1] * 100)] for t in sorted((t for t in D if D[t][0] == k and W_(t) >= .3), key=lambda t: -W_(t))[:n]]
        out["g"].append({"id": cik, "n": g[0], "st": g[1], "u": g[2], "q": cur["q"], "d": cur["d"], "cnt": cur["n"], "v": round(cur["v"] / 1e5, 1), "old": old, "cov": round(float(np.mean(cov)), 2),
                         "top": [[t, round(x[0], 1), D.get(t, ("",))[0]] for t, x in sorted(cur["h"].items(), key=lambda z: -z[1][0])[:10]], "new": pick("new", 6), "add": pick("add", 6), "cut": pick("cut", 6), "out": pick("out", 6), "bt": q})
        log(g[0], len(S), cur["q"], "覆蓋", round(float(np.mean(cov)), 2), q)
        if not old:
            for t, x in cur["h"].items():
                if x[0] >= .1:
                    st.setdefault(t, []).append([cik, round(x[0], 2), D.get(t, ("", None))[0], None if D.get(t, ("", None))[1] is None else round(D[t][1] * 100)])
            for t, (k, _) in D.items():
                if k == "out":
                    st.setdefault(t, []).append([cik, 0, "out", -100])
    # 共識組合
    SG, cnt, conv, act = signals(H, days, cols)
    def port(score, n, sign=1):
        s = (score * sign).where(okS).where(score * sign > 0)
        k = s.rank(axis=1, ascending=False, method="first") <= n
        k = k.iloc[::21].reindex(days).ffill().fillna(False).astype(bool).shift(1, fill_value=False)          # 每月調整一次、隔天才算
        x = r.where(k).mean(axis=1)
        return stat(x[k.sum(1) >= min(5, n)], base, spy)
    for k, nm, a in (("cnt20", "最多大師一起持有的 20 檔", (cnt + conv / 1000, 20)), ("conv20", "大師押最重的 20 檔", (conv, 20)), ("buy20", "大師最近一季買最多的 20 檔", (act, 20)), ("sell20", "大師最近一季賣最多的 20 檔", (act, 20, -1))):
        q = port(*a)
        if q:
            out["p"][k] = {"n": nm, **q}
        log("組合", nm, q)
    # 1 年後：被大師新買進／大幅加碼的股票，跟同一天全部股票比
    ex = {}
    for h in (60, 120, 250):
        f = C.shift(-h) / C - 1
        ex[h] = f.sub(f.where(okS).mean(axis=1), axis=0).clip(-1, 3)
    m1 = (act.diff().fillna(0) > .5) & okS
    m2 = (act.diff().fillna(0) < -.5) & okS
    out["ev"] = {}
    for k, m in (("buy", m1), ("sell", m2)):
        for h, e in ex.items():
            v = e.where(m).stack().dropna()
            if len(v) > 60:
                q = v.groupby([v.index.get_level_values(0).year, v.index.get_level_values(0).quarter]).mean()
                out["ev"][f"{k}{h}"] = [len(v), round(float(v.mean()) * 100, 1), round(float((v > 0).mean()), 3), round(float((e.where(okS).stack() > 0).mean()), 3), round(float(q.mean() / (q.std(ddof=1) / max(1, len(q) / max(1, h / 63)) ** .5 + 1e-9)), 1)]
    log("事件", out["ev"])
    zh = {str(c).replace(".", "-"): str(names.get(c, c)) for c in cols}
    for t, v in st.items():
        if t in key or len(v) >= 2:
            out["s"][t] = sorted(v, key=lambda z: -z[1])[:14]
    out["zh"] = {t: zh[t] for t in out["s"] if t in zh}
    out["asof"] = str(days[-1].date())
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    log("done", os.path.getsize(dst), len(out["s"]))


if __name__ == "__main__":
    if sys.argv[1] == "collect":
        n = collect(sys.argv[2])
        open(os.path.join(sys.argv[2], ".new"), "w").write(str(n))
    else:
        evaluate(*sys.argv[2:5])
