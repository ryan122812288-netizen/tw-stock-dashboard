"""美股個股新聞（Google 新聞英文版，最近 3 天）：每檔抓幾則標題，用關鍵字判斷利多／利空，給獨立分析師的「消息」面向用。
用法：python scripts/us_news.py <repo> <輸出 us_news.json>"""
import json, os, re, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

POS = ["beat", "beats", "surge", "soar", "jump", "rally", "record", "upgrade", "raises guidance", "raised guidance", "raises outlook", "strong demand",
       "buyback", "partnership", "wins", "approval", "approved", "outperform", "price target raised", "raises price target", "all-time high", "expands",
       "deal with", "contract", "profit rises", "revenue rises", "tops estimates", "above estimates", "bullish", "breakout", "rebound", "gains", "target raised", "targets raised", "highest", "record high", "beats estimates"]
NEG = ["miss", "misses", "plunge", "tumble", "slump", "sink", "downgrade", "cut guidance", "cuts guidance", "lowers guidance", "lawsuit", "probe",
       "investigation", "recall", "layoff", "layoffs", "fraud", "sec charges", "warning", "warns", "below estimates", "falls short", "selloff", "sell-off",
       "bearish", "export ban", "export controls", "antitrust", "fine", "short seller", "price target cut", "cuts price target", "drops", "slides", "loses", "target cut", "targets cut", "concerns", "scrutiny", "lowest", "plummet", "crash"]


def score(t):
    s = t.lower()
    p = sum(1 for w in POS if w in s)
    n = sum(1 for w in NEG if w in s)
    return 1 if p > n else -1 if n > p else 0


def fetch(q):
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q + " when:3d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
    for i in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=15) as r:
                root = ET.fromstring(r.read())
            out = []
            for it in root.iter("item"):
                t = (it.findtext("title") or "").strip()
                d = (it.findtext("pubDate") or "")[5:16]
                if t:
                    out.append([re.sub(r"\s+-\s+[^-]+$", "", t)[:160], d, score(t)])
            return out[:8]
        except Exception:  # noqa: BLE001
            time.sleep(1.5)
    return []


def main(repo, dst):
    us = json.load(open(os.path.join(repo, "data", "us.json"))).get("all") or {}
    res = {}
    for s, v in us.items():
        if s.startswith("^") or "倍" in (v.get("n") or ""):
            continue
        items = fetch(f"{s} stock")
        if items:
            res[s] = items
        time.sleep(0.3)
    out = {"built": time.strftime("%Y-%m-%d %H:%M"), "s": res}
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("us_news", len(res), sum(len(x) for x in res.values()))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
