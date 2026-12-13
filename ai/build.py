#!/usr/bin/env python3
"""把 tw-stock-dashboard 的資料整理成 AI 分析師頁面用的 d.json。
用法：python3 build.py <repo 目錄> <live.json 路徑或空字串> <us_live.json 路徑或空字串> <輸出目錄>
"""
import json, os, sys, math, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kmodel
import candles
from datetime import datetime, timedelta, timezone

TW = timezone(timedelta(hours=8))
repo, live_p, uslive_p, out = sys.argv[1:5]
DATA = os.path.join(repo, "data")
L = lambda p: json.load(open(p, encoding="utf-8"))
D = L(os.path.join(DATA, "data.json"))


def r2(x, n=2):
    return None if x is None else round(x, n)


# ---------- 個股 K 線：優先用 data/kcache（全部上市櫃約 75 天），沒有才用盤後快取 ----------
names = dict(D.get("names") or {})
for x in D.get("heat") or []:
    names.setdefault(x[0], x[1])
ind = {x[0]: x[4] for x in D.get("heat") or []}
kc_dir = os.path.join(DATA, "kcache")
kdays = sorted(f[:8] for f in os.listdir(kc_dir) if f.endswith(".json")) if os.path.isdir(kc_dir) else []
amt_last = {}
# 只用最近一段「連續」交易日，而且最多 200 天（日期用 MM/DD，超過一年會撞日期）
try:
    _TH = sorted(L(os.path.join(DATA, "taiex_hist.json")))
    _pos = {d: i for i, d in enumerate(_TH)}
    _k = len(kdays) - 1
    while _k > 0 and kdays[_k - 1] in _pos and kdays[_k] in _pos and _pos[kdays[_k]] - _pos[kdays[_k - 1]] == 1:
        _k -= 1
    kdays = kdays[_k:][-200:]
except Exception as e:  # noqa: BLE001
    print("! kdays", e)
    kdays = kdays[-75:]
if len(kdays) >= 30:
    days = kdays
    C = {d: L(os.path.join(kc_dir, d + ".json")) for d in days}
    last = days[-1]
    KALL = {}
    for d in days:
        for c, v in C[d].items():
            if not v[3]:
                continue
            KALL.setdefault(c, []).append([d[4:6] + "/" + d[6:], v[0], v[1], v[2], v[3], v[4]])
            names.setdefault(c, v[5])
    for c, v in C[last].items():
        amt_last[c] = v[6] if len(v) > 6 else 0
    KALL = {c: r for c, r in KALL.items() if len(r) >= 20 and (c[:2] != "00" or c in ("0050", "00632R", "00631L", "006208", "0056")) and len(c) <= 6}
    print("kcache days", len(days), "stocks", len(KALL))
else:
    bt_dir = os.path.join(DATA, "bt")
    days = sorted(f[:8] for f in os.listdir(bt_dir) if f.endswith(".json"))
    C = {d: L(os.path.join(bt_dir, d + ".json")) for d in days}
    last = days[-1]
    KALL = {}
    for c in C[last]:
        rows = [[d[4:6] + "/" + d[6:], C[d][c][0], C[d][c][1], C[d][c][2], C[d][c][3], round((C[d][c][4] or 0) / 1000)] for d in days if c in C[d] and C[d][c][3]]
        if len(rows) >= 20:
            KALL[c] = rows
    for c, v in C[last].items():
        amt_last[c] = (v[5] or 0) / 1e8
for c, s in (D.get("stocks") or {}).items():  # 自選股有比較長的 K 線
    if len(s.get("r") or []) > len(KALL.get(c, [])):
        KALL[c] = [list(x) for x in s["r"]]
    names.setdefault(c, s.get("n", c))
top = sorted(KALL, key=lambda c: -(amt_last.get(c) or 0))[:600]
keep = set(top) | set((D.get("stocks") or {}).keys()) | {"0050", "00632R", "00631L"}
K = {c: KALL[c] for c in keep if c in KALL}

# ---------- K 線相似型態模型（用盤後資料，不含今天盤中） ----------
_H = L(os.path.join(DATA, "taiex_hist.json"))
_md_days = [d[4:6] + "/" + d[6:] for d in days]
try:
    AN, ANV = kmodel.stocks({c: r for c, r in KALL.items() if len(r) >= 30}, _md_days, {d[4:6] + "/" + d[6:]: _H[d] for d in days if d in _H})
except Exception as e:  # noqa: BLE001
    print("! analog", e)
    AN, ANV = {}, {}
try:
    _hk = sorted(_H)
    ANIX = kmodel.index([_H[k] for k in _hk], _hk)
except Exception as e:  # noqa: BLE001
    print("! analog ix", e)
    ANIX = None
_ixmd = {d[4:6] + "/" + d[6:]: _H[d] for d in days if d in _H}
try:
    CP = candles.learn(KALL, _ixmd)
except Exception as e:  # noqa: BLE001
    print("! candles", e)
    CP = {}
live = None
if live_p and os.path.exists(live_p):
    live = L(live_p)
now = datetime.now(TW)
today = now.strftime("%Y%m%d")
live_note = ""
if live and live.get("t", "")[:10].replace("-", "") == today and today > last:
    md = today[4:6] + "/" + today[6:]
    q = dict(live.get("q") or {})
    for c, a in (live.get("qa") or {}).items():
        if a and a[0]:
            q.setdefault(c, {"p": a[0], "y": a[1], "o": a[2], "h": a[3], "l": a[4], "v": a[5]})
    n = 0
    for c, v in q.items():
        if c in KALL and v.get("p"):
            p = v["p"]
            KALL[c].append([md, v.get("o") or p, max(v.get("h") or p, p), min(v.get("l") or p, p), p, v.get("v") or 0])
            n += 1
    live_note = f"含今天盤中即時 {live['t'][11:16]}（{n} 檔）"

# ---------- 大盤 ----------
H = L(os.path.join(DATA, "taiex_hist.json"))
hk = sorted(H)
ix_rows = [[k, H[k]] for k in hk[-260:]]
ix_vol = {md: v for md, _, v in D.get("index") or []}
if live and live_note and (live.get("ix") or {}).get("p"):
    ix_rows.append([today, live["ix"]["p"]])
cl = [x[1] for x in ix_rows]


def ma(a, n):
    return sum(a[-n:]) / n if len(a) >= n else None


rets = [(H[hk[i]] / H[hk[i - 1]] - 1) * 100 for i in range(1, len(hk))]
sd20 = statistics.pstdev([(cl[i] / cl[i - 1] - 1) * 100 for i in range(len(cl) - 20, len(cl))])
m20, m20p = ma(cl, 20), sum(cl[-21:-1]) / 20
trend = "up" if cl[-1] > m20 and m20 >= m20p else "dn" if cl[-1] < m20 and m20 < m20p else "mx"

# 星期幾效應（近 3 年），以及「在往下的 20 日線之下」時的表現
wd = {i: [] for i in range(5)}
wd_dn = {i: [] for i in range(5)}
for i in range(21, len(hk)):
    dt = datetime.strptime(hk[i], "%Y%m%d")
    r = (H[hk[i]] / H[hk[i - 1]] - 1) * 100
    if abs(r) > 11:
        continue
    wd[dt.weekday()].append(r)
    seg = [H[k] for k in hk[i - 21:i]]
    m, mp = sum(seg[-20:]) / 20, sum(seg[:20]) / 20
    if seg[-1] < m and m < mp:
        wd_dn[dt.weekday()].append(r)
st = lambda a: [len(a), r2(sum(1 for x in a if x > 0) / len(a), 3), r2(sum(a) / len(a), 3)] if a else [0, None, None]

# 週報酬：上週漲跌 → 本週
wk = {}
for k in hk:
    y, w, _ = datetime.strptime(k, "%Y%m%d").isocalendar()
    wk[(y, w)] = H[k]
wks = sorted(wk)
wret = [(wk[wks[i]] / wk[wks[i - 1]] - 1) * 100 for i in range(1, len(wks))]
cond = [wret[i + 1] for i in range(len(wret) - 1) if wret[i] <= -3]

# 本週交易日
hol = set()
mon = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
if now.weekday() >= 5:
    mon += timedelta(days=7)
week = []
for i in range(5):
    d = mon + timedelta(days=i)
    week.append(d.strftime("%Y%m%d"))
cal = D.get("cal") or []
plan = []
base = cl[-1]
inv = D.get("inv") or {}
usx = D.get("usx") or {}
sox = (usx.get("series") or {}).get("^SOX") or []
gspc = (usx.get("series") or {}).get("^GSPC") or []
nq = (usx.get("series") or {}).get("NQ=F") or []
tsm = (usx.get("series") or {}).get("TSM") or []
chg = lambda s: r2((s[-1][1] / s[-2][1] - 1) * 100) if len(s) >= 2 else None
for i, d in enumerate(week):
    md = d[4:6] + "/" + d[6:]
    ev = [c for c in cal if str(c[0]).startswith(md)]
    w = datetime.strptime(d, "%Y%m%d").weekday()
    plan.append({"d": d, "md": md, "wd": "一二三四五"[w], "all": st(wd[w]), "dn": st(wd_dn[w]),
                 "ev": [[e[0], e[1], e[2]] for e in ev], "past": d <= last})

ixstate = {
    "close": r2(cl[-1]), "date": ix_rows[-1][0], "chg": r2((cl[-1] / cl[-2] - 1) * 100),
    "ma5": r2(ma(cl, 5)), "ma10": r2(ma(cl, 10)), "ma20": r2(m20), "ma60": r2(ma(cl, 60)), "ma120": r2(ma(cl, 120)), "ma240": r2(ma(cl, 240)),
    "hi20": r2(max(cl[-20:])), "lo20": r2(min(cl[-20:])), "hi60": r2(max(cl[-60:])), "lo60": r2(min(cl[-60:])),
    "hi240": r2(max(cl[-240:])), "lo240": r2(min(cl[-240:])),
    "sd20": r2(sd20, 3), "trend": trend, "r5": r2((cl[-1] / cl[-6] - 1) * 100), "r20": r2((cl[-1] / cl[-21] - 1) * 100),
    "vol": ix_vol,
}

out_d = {
    "built": now.strftime("%Y-%m-%d %H:%M"), "asof": D.get("asof"), "updated": D.get("updated"), "live": live_note,
    "names": {c: names.get(c, c) for c in K}, "ind": {c: ind[c] for c in K if c in ind},
    "k": K, "ix": ix_rows, "ixs": ixstate,
    "week": {"days": plan, "wk_after_drop3": st(cond), "last_week": r2(wret[-1]) if wret else None,
             "this_week_so_far": None},
    "us": {"asof": usx.get("asof"), "sox": chg(sox), "gspc": chg(gspc), "nq": chg(nq), "tsm": chg(tsm),
           "view": usx.get("view"), "beta": usx.get("beta"), "corr": usx.get("corr"), "adrPrem": usx.get("adrPrem"),
           "series": {k: v[-25:] for k, v in (usx.get("series") or {}).items() if k in ("^SOX", "^GSPC", "^IXIC", "^VIX", "TSM", "NVDA", "NQ=F", "^TNX")}},
    "inv": inv, "usbm": (D.get("usb") or {}).get("m"), "usb": (D.get("usb") or {}).get("s"),
    "fc": D.get("fc"), "regime": D.get("regime"), "regimeAI": D.get("regimeAI"), "cal": cal,
    "news": [[n[0], n[1], n[2], n[4]] for n in (D.get("news") or [])[:30]],
    "fut": D.get("fut"), "pc": (D.get("pc") or [])[-10:], "adv": D.get("adv"), "sect": D.get("sect"),
    "top": D.get("top"), "mkt": (D.get("mkt") or [])[-10:], "margin": (D.get("margin") or {}).get("mkt"),
    "picks": {k: (D.get("picks") or {}).get(k, [])[:12] for k in ("ov", "dt", "lt")},
    "screen": {k: (D.get("screen") or {}).get(k, [])[:20] for k in ("top", "bot")},
    "inst": D.get("instAll"), "val": D.get("valAll"), "analysis": (D.get("analysis") or {}).get("stocks"),
    "risk": {k: v for k, v in (D.get("risk") or {}).items() if k == "punish"},
    "an": {c: AN[c] for c in K if c in AN}, "anVal": ANV, "anIx": ANIX, "cp": CP, "nAll": len(KALL),
}
try:
    RK = L(os.path.join(DATA, "rank.json"))
    out_d["rk"] = {k: RK.get(k) for k in ("built", "days", "from", "to", "eval", "cols", "s", "topGap", "top5")}
except Exception as e:  # noqa: BLE001
    print("! rank.json", e)
if live and live_note:
    I = live.get("intra") or {}
    out_d["intra"] = {k: (I.get(k) or [])[:10] for k in ("rd", "ro", "jump", "lu", "ld")}
if uslive_p and os.path.exists(uslive_p):
    U = L(uslive_p)
    q = U.get("q") or {}
    out_d["uslive"] = {"t": U.get("t"), "et": U.get("et"), "q": {k: q[k][:2] for k in ("^SOX", "^GSPC", "^IXIC", "NQ=F", "ES=F", "TSM", "NVDA") if k in q}}
os.makedirs(out, exist_ok=True)
with open(os.path.join(out, "kall.json"), "w", encoding="utf-8") as f:
    json.dump({c: [names.get(c, c), KALL[c][-75:], AN.get(c)] for c in KALL}, f, ensure_ascii=False, separators=(",", ":"))
with open(os.path.join(out, "d.json"), "w", encoding="utf-8") as f:
    json.dump(out_d, f, ensure_ascii=False, separators=(",", ":"))
print("stocks", len(K), "size", os.path.getsize(os.path.join(out, "d.json")), live_note)
