"""盤中快速分析的資料包：只放當下的當沖、隔日沖、強勢、熱門候選股（台股）與美股盤中訊號，
每檔附最近 10 根日 K 和盤中即時數字。給後台 AI 每小時快速看一次。
用法：python3 quick.py <repo> <live.json 或空字串> <us_live.json 或空字串> <輸出 quick.json>"""
import json, os, sys, glob

repo, lv, uv, dst = sys.argv[1:5]
L = lambda p: json.load(open(p, encoding="utf-8"))
LIVE = L(lv) if lv and os.path.exists(lv) else {}
UL = L(uv) if uv and os.path.exists(uv) else {}
D = L(os.path.join(repo, "data", "data.json"))
try:
    RK = L(os.path.join(repo, "data", "rank.json"))
except Exception:  # noqa: BLE001
    RK = {}
files = sorted(glob.glob(os.path.join(repo, "data", "kcache", "*.json")))[-10:]
KC = [(os.path.basename(f)[4:8], L(f)) for f in files]


def bars(c):
    out = []
    for md, day in KC:
        r = day.get(c)
        if r:
            out.append([md[:2] + "/" + md[2:], r[0], r[1], r[2], r[3], r[4]])
    return out


KEEP = ("p", "ch", "o", "h", "l", "amt", "vr", "amp", "pos", "nh", "f5", "t5", "e", "sl", "tg", "tg2", "why", "st", "bt", "bad", "x")
it = LIVE.get("intra") or {}
lists = {"當沖候選rd": it.get("rd"), "隔日沖候選ro": it.get("ro"), "當沖強勢dt": it.get("dt"), "漲停lu": it.get("lu"), "跌停ld": it.get("ld"), "熱門成交hot": it.get("hot")}
tw, seen = {}, set()
for lab, arr in lists.items():
    tw[lab] = []
    for x in (arr or [])[:15]:
        c = x.get("c")
        e = {k: x.get(k) for k in KEEP if x.get(k) is not None}
        e["c"], e["n"] = c, x.get("n")
        if c not in seen:
            e["近10日K[日,開,高,低,收,量張]"] = bars(c)
            rk = (RK.get("s") or {}).get(c)
            if rk:
                e["量化[隔日開高排名,預期跳空%,隔天贏大盤排名,隔天超額%,5天排名,5天超額%]"] = rk
            inst = (D.get("instAll") or {}).get(c)
            if inst:
                e["外資投信5日20日張"] = inst
            seen.add(c)
        tw[lab].append(e)
ix = (LIVE.get("q") or {}).get("t00") or {}
uit = UL.get("intra") or {}
us = {}
for lab in ("dt", "sw", "hot", "drop"):
    us[lab] = [{k: x.get(k) for k in ("c", "n", "p", "ch", "o", "h", "l", "vr", "pos", "atr", "rsi", "e", "sl", "tg", "why", "a200") if x.get(k) is not None}
               for x in (uit.get(lab) or [])[:12]]
q = {"說明": "盤中快速分析資料。rd=當沖候選、ro=隔日沖候選（bt=歷史回測[次數,隔天上漲率,平均%,...]）、e=系統建議觀察價、sl=停損、tg=目標、pos=在今日區間位置%、vr=量比、f5/t5=外資/投信5日張",
     "台股時間": LIVE.get("t"), "台股階段": it.get("phase"), "盤中進度": it.get("frac"),
     "加權指數": {k: ix.get(k) for k in ("p", "y", "o", "h", "l", "tm")}, "台股": tw,
     "美股時間": UL.get("t"), "美股階段": uit.get("phase"), "美股指數": uit.get("ix"), "美股": us,
     "反一00632R": (LIVE.get("q") or {}).get("00632R") or (LIVE.get("qa") or {}).get("00632R"),
     "量化模型回測(ok=有效)": {k: {kk: v.get(kk) for kk in ("label", "IC", "t", "top%", "bottom%", "ok")} for k, v in (RK.get("eval") or {}).items()},
     "量化隔日開高前20": RK.get("topGap"),
     "行事曆": D.get("cal"), "最新新聞": [n[:3] for n in (D.get("news") or [])[:15]]}
with open(dst, "w", encoding="utf-8") as f:
    json.dump(q, f, ensure_ascii=False)
print("quick tw", sum(len(v) for v in tw.values()), "us", sum(len(v) for v in us.values()), "size", os.path.getsize(dst))
