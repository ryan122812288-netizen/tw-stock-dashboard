"""美股基本面快篩（Nasdaq 公開資料）：每檔抓本益比、預估本益比、EPS、市值、殖利率，
判斷「基本面至少不差」：有賺錢（EPS > 0）、市值 20 億美元以上、預估本益比不離譜（< 80）。ETF 另外標示。
用法：python scripts/us_fund.py <repo> <輸出 us_fund.json>"""
import json, os, re, sys, time, urllib.request

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Accept": "application/json"}


def num(s):
    if s is None:
        return None
    s = str(s).replace("$", "").replace(",", "").strip()
    m = re.match(r"^-?[\d.]+", s)
    return float(m.group()) if m else None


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


def grade(f, name=""):
    if not f:
        return None, "沒有資料"
    if f.get("cls") == "etf" or "ETF" in name or "倍" in name:
        return ("lev" if "倍" in name else "etf"), ("槓桿 ETF" if "倍" in name else "ETF")
    eps, mc, fpe = f.get("eps"), f.get("mcap"), f.get("fpe")
    why = []
    if eps is not None and eps <= 0:
        why.append("虧損（EPS ≤ 0）")
    if mc is not None and mc < 2e9:
        why.append("市值小於 20 億美元")
    if fpe is not None and fpe > 80:
        why.append(f"預估本益比 {fpe:.0f} 倍太高")
    if why:
        return "bad", "、".join(why)
    if eps is None and mc is None:
        return None, "沒有資料"
    ok = []
    if eps is not None:
        ok.append(f"有獲利（EPS {eps:.2f}）")
    if mc:
        ok.append(f"市值 {mc / 1e9:.0f} 億美元" if mc < 1e11 else f"市值 {mc / 1e12:.2f} 兆美元")
    if f.get("pe"):
        ok.append(f"本益比 {f['pe']:.0f} 倍")
    return "ok", "、".join(ok)


def main(repo, dst):
    us = json.load(open(os.path.join(repo, "data", "us.json"))).get("all") or {}
    res = {}
    for s, v in us.items():
        if s.startswith("^"):
            continue
        f = one(s)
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
