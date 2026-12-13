"""到價提醒：盤中每一輪檢查「自選股的 AI 價位」和「使用者自己設的提醒價」，價格穿過就推播到手機（ntfy）。

價位來源：view 分支的 view.json（AI 分析師每次分析後會更新）
  - userWatch：使用者的自選股（台股、美股）
  - stocks[代號].support / resistance：台股支撐、壓力
  - us[代號].plan：美股買點區、停損、目標
  - alerts：使用者自己設的提醒 [{m:"tw"|"us", c, p, dir:"above"|"below", note}]
只在「價格從一邊穿到另一邊」時推一次（同一個提醒一天最多一次），程式重啟也不會重複轟炸。
"""
import json, time, urllib.request
from datetime import datetime, timedelta, timezone

URL = "https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/view/view.json"
_C = {"t": 0, "v": {}, "i": {}}
IURL = "https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/indie.json"
SURL = "https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/surge.json"
LAST = {}   # key -> 上一輪價格在線的哪一邊（True=上方）
SENT = set()


def _view():
    if time.time() - _C["t"] > 600:
        try:
            req = urllib.request.Request(URL + "?t=" + str(int(time.time())), headers={"User-Agent": "Mozilla/5.0"})
            _C["v"] = json.loads(urllib.request.urlopen(req, timeout=20).read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("  ! alerts view", e)
        try:
            req = urllib.request.Request(IURL + "?t=" + str(int(time.time())), headers={"User-Agent": "Mozilla/5.0"})
            _C["i"] = json.loads(urllib.request.urlopen(req, timeout=30).read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("  ! alerts indie", e)
        try:
            req = urllib.request.Request(SURL + "?t=" + str(int(time.time())), headers={"User-Agent": "Mozilla/5.0"})
            _C["s"] = json.loads(urllib.request.urlopen(req, timeout=20).read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("  ! alerts surge", e)
        _C["t"] = time.time()
    return _C["v"] or {}


def rules(market):
    V = _view()
    W = (V.get("userWatch") or {}).get(market) or []
    out = []
    if market == "tw":
        for c in W:
            s = (V.get("stocks") or {}).get(c) or ((_C.get("i") or {}).get("stocks") or {}).get(c)
            if not s:
                continue
            if s.get("support"):
                out.append((c, float(s["support"]), "below", f"跌破 AI 支撐 {s['support']}", s.get("risk") or ""))
            if s.get("resistance"):
                out.append((c, float(s["resistance"]), "above", f"突破 AI 壓力 {s['resistance']}", s.get("view") or ""))
    else:
        for c in W:
            s = (V.get("us") or {}).get(c) or ((_C.get("i") or {}).get("us") or {}).get(c)
            if not s:
                continue
            p = s.get("plan") or {}
            b = p.get("buy") or []
            if b:
                out.append((c, float(b[-1]), "below", f"進入 AI 買點區 ${b[0]}～${b[-1]}", f"停損 ${p.get('stop')}、目標 ${p.get('t1')}｜{p.get('when') or ''}"))
            if p.get("stop"):
                out.append((c, float(p["stop"]), "below", f"跌破 AI 停損 ${p['stop']}", "有部位的話照計畫出場"))
            if p.get("t1"):
                out.append((c, float(p["t1"]), "above", f"到達 AI 目標一 ${p['t1']}", f"目標二 ${p.get('t2')}"))
    if market == "tw":
        # 爆發候選：收盤後模型挑的前 15 檔，盤中站上「昨收 +3%」才算真的發動
        bt = (_C.get("s") or {}).get("bt") or {}
        for x in ((_C.get("s") or {}).get("top") or [])[:15]:
            out.append((x["c"], float(x["trig"]), "above", f"🚀 爆發候選發動（{x.get('kind', '')}型，模型分數 {round(x['p'] * 100)}）",
                        f"回測：這組 3 天漲 8%+ 約 {round((bt.get('up8_top') or 0) * 100)}%，但跌 7%+ 也有 {round((bt.get('crash_top') or 0) * 100)}%，一定要設停損（例如跌回昨收）"))
    for a in V.get("alerts") or []:
        if a.get("m") == market and a.get("c") and a.get("p"):
            d = "above" if a.get("dir") == "above" else "below"
            out.append((a["c"], float(a["p"]), d, ("漲到" if d == "above" else "跌到") + f" 你設的提醒價 {a['p']}", a.get("note") or ""))
    return out


def check(market, prices, names, push, topic, site):
    """prices: {代號: 現價}。push(topic, title, body, tags=, click=)"""
    if not topic:
        return
    day = datetime.now(timezone(timedelta(hours=8))).strftime("%Y%m%d")
    n = 0
    for c, lv, d, title, sub in rules(market):
        p = prices.get(c)
        if not p:
            continue
        key = f"{day}|{market}|{c}|{lv}|{d}"
        above = p >= lv
        prev = LAST.get(key)
        LAST[key] = above
        if prev is None or key in SENT:
            continue
        hit = (d == "above" and not prev and above) or (d == "below" and prev and not above)
        if hit and n < 8:
            SENT.add(key)
            n += 1
            nm = names.get(c) or c
            unit = "$" if market == "us" else ""
            try:
                push(topic, f"🔔 {nm} {c} {title}", f"現價 {unit}{p}\n{sub}\n條件提醒，不是買賣指令。", tags="bell", click=site)
            except Exception as e:  # noqa: BLE001
                print("  ! alert push", e)
