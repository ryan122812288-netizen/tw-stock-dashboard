"""美股基本面快篩（Nasdaq 公開資料）：每檔抓本益比、預估本益比、EPS、市值、殖利率，
判斷「基本面至少不差」：有賺錢（EPS > 0）、市值 20 億美元以上、預估本益比不離譜（< 80）。ETF 另外標示。
用法：python scripts/us_fund.py <repo> <輸出 us_fund.json>"""
import json, os, re, sys, time, urllib.request

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Accept": "application/json"}


def num(s):
    if s is None:
        return None
    s = str(s).replace("$", "").replace(",", "").strip()
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    m = re.match(r"^-?[\d.]+", s)
    if not m:
        return None
    v = float(m.group())
    return -v if neg else v


def get(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            time.sleep(1.5 * (i + 1))
    return None


def one(sym):
    out = {}
    for cls in ("stocks", "etf"):
        j = get(f"https://api.nasdaq.com/api/quote/{sym}/summary?assetclass={cls}")
        d = ((j or {}).get("data") or {}).get("summaryData") or {}
        if d:
            def g(*keys, label=None):
                for k in keys:
                    v = (d.get(k) or {}).get("value")
                    if v not in (None, "", "N/A"):
                        return v
                if label:  # 用欄位的中文以外標題找（Nasdaq 偶爾改欄位代號）
                    for k, v in d.items():
                        lb = str((v or {}).get("label") or "").lower()
                        if all(w in lb for w in label) and (v or {}).get("value") not in (None, "", "N/A"):
                            return v["value"]
                return None
            out = {"cls": cls, "pe": num(g("PERatio", "PeRatio", label=["p/e", "ratio"])),
                   "fpe": num(g("ForwardPE1Yr", "ForwardPe1Yr", label=["forward"])),
                   "eps": num(g("EarningsPerShare", "EPS", label=["earnings per share"])),
                   "mcap": num(g("MarketCap", label=["market cap"])), "y": num(g("Yield", label=["yield"])),
                   "sector": g("Sector"), "ind": g("Industry"), "keys": sorted(d)[:30] if sym in ("NVDA", "AAPL") else None}
            break
    return out


SEC_UA = {"User-Agent": "tw-stock-dashboard research bot (github.com/ryan122812288-netizen/tw-stock-dashboard) admin@ryan122812288-netizen.github.io",
          "Accept": "application/json"}


def sec_get(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=SEC_UA), timeout=40) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    print("  ! sec", url, last)
    return None


def sec_financials(syms):
    """SEC XBRL frames：一次拿全部美國公司的單季淨利、營收 → {代號: {ni: 最近一季淨利, ni4: 最近四季合計, rev_g: 營收年增%}}"""
    tk = sec_get("https://www.sec.gov/files/company_tickers.json") or {}
    cik = {}
    for v in tk.values():
        cik[str(v.get("ticker", "")).upper().replace(".", "-")] = int(v["cik_str"])
    want = {cik[s]: s for s in syms if s in cik}
    from datetime import date
    y, q = date.today().year, (date.today().month - 1) // 3 + 1
    quarters = []
    for _ in range(9):
        q -= 1
        if q == 0:
            y, q = y - 1, 4
        quarters.append(f"CY{y}Q{q}")
    def frame(tag, qq):
        j = sec_get(f"https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/USD/{qq}.json")
        return {d["cik"]: d["val"] for d in (j or {}).get("data") or [] if d.get("cik") in want}
    NI, REV = {}, {}
    for qq in quarters:
        NI[qq] = frame("NetIncomeLoss", qq)
        r = frame("Revenues", qq)
        r2 = frame("RevenueFromContractWithCustomerExcludingAssessedTax", qq)
        for k, v in r2.items():
            r.setdefault(k, v)
        REV[qq] = r
        time.sleep(0.3)
    out = {}
    for c, s in want.items():
        nq = [(qq, NI[qq][c]) for qq in quarters if c in NI[qq]]
        if not nq:
            continue
        o = {"ni": nq[0][1], "ni_q": nq[0][0], "ni4": sum(v for _, v in nq[:4]) if len(nq) >= 4 else None}
        rq = [qq for qq in quarters if c in REV[qq]]
        if rq:
            q0 = rq[0]
            yy, qn = int(q0[2:6]), q0[-1]
            prev = f"CY{yy - 1}Q{qn}"
            if c in REV.get(prev, {}) and REV[prev][c]:
                o["rev_g"] = round((REV[q0][c] / REV[prev][c] - 1) * 100, 1)
        out[s] = o
    return out


def _rows(j, key):
    t = (((j or {}).get("data") or {}).get(key) or {})
    return {str(r.get("value1") or "").strip().lower(): [num(r.get(f"value{i}")) for i in range(2, 6)] for r in t.get("rows") or []}


def nasdaq_fin(sym):
    """Nasdaq 公司財報：最近 4 季淨利合計、最近一個年度營收成長"""
    o = {}
    q = _rows(get(f"https://api.nasdaq.com/api/company/{sym}/financials?frequency=2"), "incomeStatementTable")
    ni = q.get("net income") or q.get("net income applicable to common shareholders")
    if ni and any(v is not None for v in ni):
        vals = [v for v in ni if v is not None]
        o["ni"] = vals[0] * 1000
        if len(vals) >= 4:
            o["ni4"] = sum(vals[:4]) * 1000
    a = _rows(get(f"https://api.nasdaq.com/api/company/{sym}/financials?frequency=1"), "incomeStatementTable")
    rv = a.get("total revenue")
    if rv and rv[0] and rv[1]:
        o["rev_g"] = round((rv[0] / rv[1] - 1) * 100, 1)
    time.sleep(0.2)
    return o


def grade(f, name=""):
    if not f:
        return None, "沒有資料"
    import re as _re
    lev = "倍" in name or bool(_re.search(r"Ultra|2x|3x|Leveraged|Bear |Bull |Short|Inverse|Daily", name or "", _re.I))
    if f.get("cls") == "etf" or "ETF" in name or lev:
        return ("lev" if lev else "etf"), ("槓桿／反向 ETF" if lev else "ETF")
    eps, mc, fpe = f.get("eps"), f.get("mcap"), f.get("fpe")
    why = []
    if eps is not None and eps <= 0:
        why.append("虧損（EPS ≤ 0）")
    ni4, ni = f.get("ni4"), f.get("ni")
    if ni4 is not None and ni4 <= 0:
        why.append(f"最近四季合計虧損 {abs(ni4) / 1e8:,.1f} 億美元")
    # 只有一季資料（多半是外國公司，幣別或期間不一致）不拿來判定虧損
    if mc is not None and mc < 2e9:
        why.append("市值小於 20 億美元")
    if fpe is not None and fpe > 80:
        why.append(f"預估本益比 {fpe:.0f} 倍太高")
    if why:
        return "bad", "、".join(why)
    if eps is None and mc is None and ni is None:
        return None, "沒有資料"
    ok = []
    if ni4 is not None:
        ok.append(f"近四季淨利 {ni4 / 1e8:,.0f} 億美元")
    if f.get("rev_g") is not None:
        ok.append(f"營收年增 {f['rev_g']:+.0f}%")
    if eps is not None:
        ok.append(f"有獲利（EPS {eps:.2f}）")
    if mc:
        ok.append(f"市值 {mc / 1e8:,.0f} 億美元" if mc < 1e12 else f"市值 {mc / 1e12:.2f} 兆美元")
    if f.get("pe"):
        ok.append(f"本益比 {f['pe']:.0f} 倍")
    return "ok", "、".join(ok)


def main(repo, dst):
    us = json.load(open(os.path.join(repo, "data", "us.json"))).get("all") or {}
    res = {}
    try:
        FIN = {}  # SEC 對雲端主機回 403，改用 Nasdaq 公司財報（nasdaq_fin）
        print("sec financials", len(FIN))
    except Exception as e:  # noqa: BLE001
        print("  ! sec financials", e)
        FIN = {}
    for s, v in us.items():
        if s.startswith("^"):
            continue
        f = one(s)
        f.update(FIN.get(s) or nasdaq_fin(s))
        g, why = grade(f, v.get("n") or "")
        res[s] = {**f, "g": g, "why": why}
        time.sleep(0.25)
    n_ok = sum(1 for x in res.values() if x.get("g") == "ok")
    out = {"built": time.strftime("%Y-%m-%d %H:%M"), "n": len(res), "ok": n_ok, "s": res}
    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print("us_fund", len(res), "ok", n_ok, "bad", sum(1 for x in res.values() if x.get("g") == "bad"), "none", sum(1 for x in res.values() if not x.get("g")))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
