"""檢查後台 AI 分析師寫的預測，合併歷史紀錄，輸出 view.json。
用法：python3 view_check.py <AI 寫的 new.json> <舊的 view.json 或空字串> <brief.json> <輸出 view.json>
new.json 格式：
{"market": {"view": "偏多/偏空/盤整", "summary": "...", "path": [{"d": "12/14", "c": 37000}, ...]},
 "stocks": {"2330": {"view": "...", "conf": 1-5, "summary": "...", "reasons": ["..."], "support": 1970, "resistance": 2150,
                     "path": [{"d": "12/14", "c": 2030}, ...10 天], "risk": "..."}}}"""
import json, sys, os
from datetime import datetime, timedelta, timezone

new_p, old_p, brief_p, out_p = sys.argv[1:5]
N = json.load(open(new_p, encoding="utf-8"))
B = json.load(open(brief_p, encoding="utf-8"))
last = {s["代號"]: s["收盤"] for s in B["個股"]}
last["TAIEX"] = B["大盤"]["收盤"]
TW = timezone(timedelta(hours=8))
made = datetime.now(TW).strftime("%Y-%m-%d %H:%M")


def clean_path(path, base):
    out = []
    for p in (path or [])[:15]:
        try:
            d, c = str(p["d"])[:5], float(p["c"])
        except Exception:  # noqa: BLE001
            continue
        if len(d) != 5 or d[2] != "/" or not base or abs(c / base - 1) > 0.45:
            continue
        out.append({"d": d, "c": round(c, 2)})
    return out


def factors(v):
    f = v.get("factors") or {}
    return {k: str(f.get(k, ""))[:160] for k in ("K線", "基本面", "籌碼", "消息", "總經") if f.get(k)}


view = {"made": made, "asof": B.get("asof"), "built": B.get("built"), "stocks": {}}
m = N.get("market") or {}
mp = clean_path(m.get("path"), last["TAIEX"])
view["market"] = {"view": str(m.get("view", ""))[:20], "now": str(m.get("now", ""))[:500], "summary": str(m.get("summary", ""))[:1500], "path": mp, "base": last["TAIEX"], "factors": factors(m)}
bad = 0
for code, v in (N.get("stocks") or {}).items():
    base = last.get(code)
    p = clean_path(v.get("path"), base)
    if not base or len(p) < 3:
        bad += 1
        continue
    view["stocks"][code] = {"view": str(v.get("view", ""))[:20], "conf": max(1, min(5, int(v.get("conf") or 3))), "summary": str(v.get("summary", ""))[:600],
                            "reasons": [str(x)[:160] for x in (v.get("reasons") or [])[:5]], "support": v.get("support"), "resistance": v.get("resistance"),
                            "risk": str(v.get("risk", ""))[:200], "path": p, "base": base, "factors": factors(v)}
# 美股：條件式作戰計畫（觀察買點區、停損、目標），價格要在合理範圍內
def num(x, base, lim=0.4):
    try:
        v = float(x)
    except Exception:  # noqa: BLE001
        return None
    return round(v, 2) if base and abs(v / base - 1) <= lim else None


ulast, unames = {}, {}
for x in B.get("美股個股") or []:
    unames[x["代號"]] = x.get("名稱")
    lq = x.get("盤中即時[價,當日%,開,高,低,量]")
    ulast[x["代號"]] = (lq[0] if lq and lq[0] else x["收盤"])
view["us"] = {}
for code, v in (N.get("us") or {}).items():
    base = ulast.get(code)
    if not base:
        bad += 1
        continue
    pl = v.get("plan") or {}
    buy = [num(b, base) for b in (pl.get("buy") or [])[:2]]
    buy = [b for b in buy if b is not None]
    view["us"][code] = {"name": unames.get(code) or code, "view": str(v.get("view", ""))[:20], "conf": max(1, min(5, int(v.get("conf") or 3))), "summary": str(v.get("summary", ""))[:600],
                        "factors": factors(v), "reasons": [str(x)[:160] for x in (v.get("reasons") or [])[:5]], "risk": str(v.get("risk", ""))[:200],
                        "plan": {"buy": sorted(buy), "stop": num(pl.get("stop"), base), "t1": num(pl.get("t1"), base, 0.6), "t2": num(pl.get("t2"), base, 0.8),
                                 "when": str(pl.get("when", ""))[:120], "style": str(pl.get("style", ""))[:20], "note": str(pl.get("note", ""))[:200]},
                        "path": clean_path(v.get("path"), base), "base": base}
um = N.get("usMarket") or {}
view["usMarket"] = {"view": str(um.get("view", ""))[:20], "now": str(um.get("now", ""))[:500], "summary": str(um.get("summary", ""))[:1200], "factors": factors(um)} if um else None
view["fx"] = B.get("匯率台幣")
# 歷史：保留最近 30 次的預測（每檔只留起點與路徑），用來算命中率
hist = []
if old_p and os.path.exists(old_p):
    try:
        O = json.load(open(old_p, encoding="utf-8"))
        hist = O.get("hist") or []
        if O.get("stocks") or O.get("market"):
            hist.append({"made": O.get("made"), "s": {c: [x["base"], x["path"], x.get("conf")] for c, x in (O.get("stocks") or {}).items()},
                         "m": [O["market"]["base"], O["market"]["path"]] if O.get("market") and O["market"].get("path") else None,
                         "u": {c: [x["base"], x["path"], x.get("conf")] for c, x in (O.get("us") or {}).items() if x.get("path")}})
    except Exception as e:  # noqa: BLE001
        print("! old view", e)
view["hist"] = hist[-30:]
for env, key in (("USER_WATCH", "userWatch"), ("ALERTS", "alerts")):
    try:
        fp = os.environ.get(env)
        if fp and os.path.exists(fp):
            view[key] = json.load(open(fp, encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        print("!", env, e)
try:
    if old_p and os.path.exists(old_p):
        view["quick"] = json.load(open(old_p, encoding="utf-8")).get("quick")
except Exception:  # noqa: BLE001
    pass
with open(out_p, "w", encoding="utf-8") as f:
    json.dump(view, f, ensure_ascii=False, separators=(",", ":"))
print("view stocks", len(view["stocks"]), "us", len(view["us"]), "rejected", bad, "market path", len(mp), "hist", len(view["hist"]))
