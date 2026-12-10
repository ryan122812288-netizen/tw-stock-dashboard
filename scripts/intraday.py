#!/usr/bin/env python3
"""盤中即時清單：從開盤一路跑到收盤，每 90 秒抓一次約 250 檔股票的公開報價，
算出盤中隔日沖候選、當沖熱門、漲停、跌停，寫成 live.json 推到 live 分支（不觸發網站重建）。

用法：python scripts/intraday.py            # 一直跑到 13:36
      python scripts/intraday.py once       # 只跑一次（測試用）
"""
import json, math, os, subprocess, sys, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update as U  # noqa: E402

OUT = os.environ.get("LIVE_DIR", "/tmp/livebranch")
REPO = os.environ.get("GITHUB_REPOSITORY", "")
TOKEN = os.environ.get("GITHUB_TOKEN", "")
INTERVAL = int(os.environ.get("LIVE_INTERVAL", "90"))


def universe(D):
    codes = []
    for r in D.get("heat") or []:
        codes.append(r[0])
    codes += D.get("watch") or []
    codes += U.CFG.get("watch", [])
    for k in ("ov", "dt", "lt"):
        codes += [x["c"] for x in (D.get("picks") or {}).get(k, [])]
    codes += [a[0] for a in (D.get("regime") or {}).get("avoid", [])]
    codes += [x["c"] for x in (D.get("screen") or {}).get("top", [])]
    return list(dict.fromkeys(c for c in codes if c))[:300]


def quotes(codes):
    out = {}
    for i in range(0, len(codes), 45):
        part = codes[i:i + 45]
        ex = "|".join(f"tse_{c}.tw" for c in part)
        if i == 0:
            ex = "tse_t00.tw|" + ex
        r = U.get("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?" + urllib.parse.urlencode({"ex_ch": ex, "json": "1", "delay": "0"}), pause=0.4, tries=2)
        for x in (r or {}).get("msgArray", []) or []:
            z = U.num(x.get("z"))
            if z is None:
                z = U.num((x.get("b") or "").split("_")[0]) or U.num((x.get("a") or "").split("_")[0])
            sv = lambda k: sum(U.num(v) or 0 for v in (x.get(k) or "").split("_") if v)
            bv, av = sv("g"), sv("f")
            out[x.get("c")] = {"bv": bv, "av": av, "n": x.get("n"), "p": z, "y": U.num(x.get("y")), "o": U.num(x.get("o")), "h": U.num(x.get("h")),
                               "l": U.num(x.get("l")), "v": U.num(x.get("v")), "u": U.num(x.get("u")), "w": U.num(x.get("w")), "tm": x.get("t")}
    return out


def frac_now():
    t = U.now_tw()
    m = t.hour * 60 + t.minute - 9 * 60
    if m < 0 or m > 275:  # 盤前或收盤後：報價是前一個完整交易日
        return 1.0
    return max(0.03, min(1.0, m / 270))


def compute(D, Q):
    prev_amt = {r[0]: r[3] * 1e8 for r in D.get("heat") or []}
    risk = D.get("risk") or {}
    bad = set((risk.get("punish") or {}).keys()) | set(risk.get("near") or [])
    ia = D.get("instAll") or {}
    fr = frac_now()
    ov, dt, lu, ld, hot = [], [], [], [], []
    for c, q in Q.items():
        if c == "t00" or not q.get("p") or not q.get("y") or not q.get("h") or not q.get("l"):
            continue
        p, y, h, l = q["p"], q["y"], q["h"], q["l"]
        ch = (p / y - 1) * 100
        amt = (q.get("v") or 0) * 1000 * p
        pa = prev_amt.get(c)
        vr = amt / (pa * fr) if pa else None
        amp = (h - l) / y * 100
        nh = (h - p) / p * 100
        pos = (p - l) / (h - l) * 100 if h > l else 50
        f = ia.get(c) or [0, 0, 0, 0, 0, 0, 0]
        imb = round(q["bv"] / q["av"], 2) if q.get("av") else None
        row = {"c": c, "n": q.get("n") or (D.get("names") or {}).get(c, c), "p": p, "ch": round(ch, 2), "amt": round(amt / 1e8, 1), "imb": imb, "l": l,
               "vr": round(vr, 2) if vr else None, "amp": round(amp, 2), "nh": round(nh, 2), "pos": round(pos), "f5": f[0], "t5": f[2], "bad": c in bad}
        if q.get("u") and p >= q["u"]:
            lu.append(row)
        elif q.get("w") and p <= q["w"]:
            ld.append(row)
        hot.append(row)
        if c in bad:
            continue
        if 2.5 <= ch < 9.5 and nh <= 1.5 and (vr or 0) >= 1.3 and amt >= 3e8:
            ov.append({**row, "s": round(ch * 4 + min(vr, 5) * 6 - nh * 5 + (5 if f[0] > 0 else 0) + (5 if f[2] > 0 else 0))})
        if amt >= 3e8 and amp >= 2.5 and p >= 20:
            dt.append({**row, "s": round(amp * 10 + math.log10(max(amt, 1e8) / 1e8) * 10)})
    ov.sort(key=lambda x: -x["s"]); dt.sort(key=lambda x: -x["s"]); hot.sort(key=lambda x: -x["amt"])
    lu.sort(key=lambda x: -x["amt"]); ld.sort(key=lambda x: -x["amt"])
    t = U.now_tw()
    m = t.hour * 60 + t.minute
    phase = "收盤" if m < 540 or m > 815 else "早盤" if m < 630 else "盤中" if m < 750 else "尾盤"
    return {"ov": ov[:20], "dt": dt[:20], "lu": lu[:20], "ld": ld[:20], "hot": hot[:20], "nov": len(ov), "ndt": len(dt), "nlu": len(lu), "nld": len(ld),
            "phase": phase, "n": len(Q), "frac": round(fr, 2)}


PUSHED = {"ov": [], "am": []}
MAXP = {"ov": 3, "am": 3}


def alerts(D, I):
    """很甜的盤口才推：尾盤隔日沖、早盤強勢攻擊。每檔每天最多一次，每種最多 3 則。"""
    import extra_data as X
    topic = U.CFG.get("ntfy")
    if not topic:
        return
    t = U.now_tw()
    m = t.hour * 60 + t.minute
    site = U.CFG.get("site") or None
    pro = (D.get("pro") or {}).get("s") or {}
    def extra(c):
        p = pro.get(c) or []
        bits = []
        if len(p) > 4 and p[4]:
            bits.append(f"RS {p[4]}")
        if p and p[0] is not None:
            bits.append(f"昨日當沖比 {p[0]:.0f}%")
        return ("、" + "、".join(bits)) if bits else ""
    if 760 <= m <= 805:  # 12:40–13:25 尾盤隔日沖
        for x in I["ov"]:
            if len(PUSHED["ov"]) >= MAXP["ov"]:
                break
            if x["c"] in PUSHED["ov"] or x["s"] < 55 or (x["vr"] or 0) < 2 or x["nh"] > 0.8 or (x.get("imb") or 0) < 1.3:
                continue
            PUSHED["ov"].append(x["c"])
            X.push(topic, f"尾盤隔日沖機會：{x['n']} {x['c']}",
                   f"{x['p']}（{x['ch']:+.2f}%）量比 {x['vr']:.1f} 倍、離最高 {x['nh']:.1f}%、委買/委賣 {x['imb']:.1f} 倍{extra(x['c'])}\n"
                   f"參考停損：今天最低 {x['l']}；隔天開高先走。\n條件篩選，不是買進指令，請自己判斷。", tags="moneybag", click=site)
    if 550 <= m <= 630:  # 09:10–10:30 早盤強勢
        for x in sorted(I["hot"], key=lambda r: -(r.get("vr") or 0)):
            if len(PUSHED["am"]) >= MAXP["am"]:
                break
            if x["c"] in PUSHED["am"] or x.get("bad") or not (3 <= x["ch"] <= 8) or (x["vr"] or 0) < 3 or x["pos"] < 85 or x["amt"] < 5 or (x.get("imb") or 0) < 1.5:
                continue
            PUSHED["am"].append(x["c"])
            X.push(topic, f"早盤強勢攻擊：{x['n']} {x['c']}",
                   f"{x['p']}（{x['ch']:+.2f}%）量比 {x['vr']:.1f} 倍、在今天高檔（位置 {x['pos']}%）、委買/委賣 {x['imb']:.1f} 倍{extra(x['c'])}\n"
                   f"當沖參考停損：今天最低 {x['l']} 或跌破開盤價。\n條件篩選，不是買進指令，請自己判斷。", tags="rocket", click=site)


def git(*a, cwd=OUT):
    return subprocess.run(["git", *a], cwd=cwd, check=False, capture_output=True, text=True)


def setup_branch():
    os.makedirs(OUT, exist_ok=True)
    if not os.path.isdir(os.path.join(OUT, ".git")):
        git("init", "-q")
        git("checkout", "-q", "-b", "live")
        git("config", "user.name", "stock-bot")
        git("config", "user.email", "stock-bot@users.noreply.github.com")
        if REPO and TOKEN:
            git("remote", "add", "origin", f"https://x-access-token:{TOKEN}@github.com/{REPO}.git")


def publish(obj, first):
    U.save(os.path.join(OUT, "live.json"), obj)
    if not (REPO and TOKEN):
        print("（沒有 GITHUB_TOKEN，只寫本機）")
        return
    git("add", "live.json")
    if first:
        git("commit", "-q", "-m", "live")
    else:
        git("commit", "-q", "--amend", "-m", "live")
    r = git("push", "-q", "-f", "origin", "live")
    print("push", "ok" if r.returncode == 0 else r.stderr[-200:])


def main():
    once = len(sys.argv) > 1 and sys.argv[1] == "once"
    D = U.load(os.path.join(U.DATA, "data.json"), {})
    codes = universe(D)
    print("universe", len(codes))
    setup_branch()
    first = True
    while True:
        t0 = time.time()
        try:
            Q = quotes(codes)
            if Q:
                ix = Q.get("t00") or {}
                obj = {"t": U.now_tw().strftime("%Y-%m-%d %H:%M:%S"), "q": {c: v for c, v in Q.items()}, "ix": ix, "intra": compute(D, Q)}
                publish(obj, first)
                try:
                    alerts(D, obj["intra"])
                except Exception as e:  # noqa: BLE001
                    print("  ! alerts", e, file=sys.stderr)
                first = False
                print(obj["t"], "quotes", len(Q), "ov", obj["intra"]["nov"], "dt", obj["intra"]["ndt"])
        except Exception as e:  # noqa: BLE001
            print("  ! loop error", e, file=sys.stderr)
        t = U.now_tw()
        mm = t.hour * 60 + t.minute
        if once or mm > 13 * 60 + 36 or mm < 8 * 60 + 30 or t.weekday() >= 5:
            break
        time.sleep(max(10, INTERVAL - (time.time() - t0)))


if __name__ == "__main__":
    main()
