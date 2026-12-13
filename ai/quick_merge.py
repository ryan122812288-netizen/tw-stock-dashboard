"""把 AI 盤中快評併進 view.json（只改 quick 這一塊，其他分析不動）。
用法：python3 quick_merge.py <AI 寫的 quick_new.json> <目前 view.json> <輸出 view.json>
quick_new.json：{"tw":{"summary":"…","inv":"反一看法","dt":[{c,n,act,entry:[低,高],stop,target,why,conf}],"ov":[同上]},
                 "us":{"summary":"…","dt":[同上]}}"""
import json, sys, os
from datetime import datetime, timedelta, timezone

new_p, cur_p, out_p = sys.argv[1:4]
N = json.load(open(new_p, encoding="utf-8"))
V = json.load(open(cur_p, encoding="utf-8")) if cur_p and os.path.exists(cur_p) else {}


def f(x):
    try:
        return round(float(x), 2)
    except Exception:  # noqa: BLE001
        return None


def items(arr):
    out = []
    for x in (arr or [])[:12]:
        if not x.get("c"):
            continue
        out.append({"c": str(x["c"])[:10], "n": str(x.get("n", ""))[:20], "act": str(x.get("act", ""))[:8],
                    "entry": [v for v in (f(e) for e in (x.get("entry") or [])[:2]) if v], "stop": f(x.get("stop")), "target": f(x.get("target")), "t2": f(x.get("t2")), "exit": str(x.get("exit", ""))[:60],
                    "why": str(x.get("why", ""))[:160], "conf": max(1, min(5, int(x.get("conf") or 2)))})
    return out


made = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M")
q = V.get("quick") or {}
if N.get("tw"):
    t = N["tw"]
    if t.get("now") and V.get("market") is not None:
        V["market"]["now"] = str(t["now"])[:500]
    q["tw"] = {"made": made, "summary": str(t.get("summary", ""))[:500], "inv": str(t.get("inv", ""))[:200], "dt": items(t.get("dt")), "ov": items(t.get("ov"))}
if N.get("us"):
    u = N["us"]
    q["us"] = {"made": made, "summary": str(u.get("summary", ""))[:500], "dt": items(u.get("dt"))}
    if u.get("now") and V.get("usMarket") is not None:
        V["usMarket"]["now"] = str(u["now"])[:500]
V["quick"] = q
with open(out_p, "w", encoding="utf-8") as fo:
    json.dump(V, fo, ensure_ascii=False, separators=(",", ":"))
print("quick merged", {k: len(v.get("dt", [])) + len(v.get("ov", [])) for k, v in q.items()})
