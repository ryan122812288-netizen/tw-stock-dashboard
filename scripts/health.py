"""🩺 自動巡邏：每 10 分鐘看一次每份資料「現在該有多新」，過期就自動重跑對應的工作，結果寫到 health 分支的 health.json 給網頁看。
每個工作有冷卻時間和一天次數上限，資料來源真的壞掉時不會一直重跑。"""
import base64, json, os, time, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

REPO = os.environ.get("GITHUB_REPOSITORY") or "ryan122812288-netizen/tw-stock-dashboard"
TOKEN = os.environ.get("GITHUB_TOKEN")
TW, NY = ZoneInfo("Asia/Taipei"), ZoneInfo("America/New_York")
API = f"https://api.github.com/repos/{REPO}"


def req(method, path, body=None, raw=False):
    h = {"Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json"}
    if TOKEN:
        h["Authorization"] = "Bearer " + TOKEN
    r = urllib.request.Request(API + path, method=method, headers=h, data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(r, timeout=60) as f:
        b = f.read()
    return b if raw else json.loads(b or b"{}")


def load(branch, f):
    """用 API 讀（不會拿到 5 分鐘快取）"""
    try:
        return json.loads(req("GET", f"/contents/{f}?ref={branch}", raw=True))
    except Exception:  # noqa: BLE001
        return None


def tms(s, tz=TW):
    try:
        return datetime.strptime(s[:16], "%Y-%m-%d %H:%M").replace(tzinfo=tz)
    except Exception:  # noqa: BLE001
        return None


def check(now=None):
    """回傳 [(名稱, 狀態 ok/bad/idle, 說明, 要重跑的工作或 None)]"""
    w = now or datetime.now(TW)
    e = w.astimezone(NY)
    wm, em = w.hour * 60 + w.minute, e.hour * 60 + e.minute
    twd, usd = w.weekday() < 5, e.weekday() < 5
    out = []
    age = lambda t: (w - t).total_seconds() / 60 if t else 1e9
    hm = lambda t: t.astimezone(TW).strftime("%m/%d %H:%M") if t else "沒有資料"

    def add(n, t, limit, active, job, extra_bad=None):
        bad = active and (age(t) > limit or bool(extra_bad))
        out.append((n, "bad" if bad else "ok" if active else "idle", hm(t) + (f"，{extra_bad}" if bad and extra_bad else ""), job if bad else None))
    J = load("live-us", "us_live.json")
    us_on = (e.weekday() <= 3) or (e.weekday() == 4 and em <= 1200) or (e.weekday() == 6 and em >= 1215)
    add("美股報價", tms((J or {}).get("t") or ""), 15, us_on, ("us_intraday.yml", None))
    J = load("live-us", "us_ip.json")
    n = len((J or {}).get("s") or {})
    add("美股盤中走勢", tms((J or {}).get("t") or "", NY), 20, usd and 600 <= em <= 955, ("us_intraday.yml", None), f"只有 {n} 檔" if n < 300 else None)
    J = load("live", "live.json")
    lt = tms((J or {}).get("t") or "")
    add("台股報價", lt, 10, twd and 550 <= wm <= 805, ("intraday.yml", None))
    J = load("live", "tw_ip.json")
    add("台股盤中走勢", tms((J or {}).get("t") or ""), 25, twd and 575 <= wm <= 805, ("intraday.yml", None))
    J = load("news", "news.json")
    add("新聞", tms((J or {}).get("t") or ""), 75, us_on, ("news.yml", {"mode": "fast"}))
    J = load("flash", "flash.json")
    add("突發快訊", tms((J or {}).get("t") or ""), 20, True, None)
    J = load("live-ai", "us.json")
    add("分析師（美股盤中）", tms((J or {}).get("t") or ""), 60, usd and 660 <= em <= 955, None)
    J = load("main", "data/data.json") or {}
    asof = (J.get("asof") or "")[:10]
    today = w.strftime("%Y-%m-%d")
    traded = lt is not None and lt.strftime("%Y-%m-%d") == today      # 今天有開盤（休市日不會誤報）
    out.append(("台股收盤資料", "bad" if twd and traded and wm >= 1140 and asof < today else "ok", asof, ("update.yml", {"mode": "full"}) if twd and traded and wm >= 1140 and asof < today else None))
    U = load("main", "data/us.json") or {}
    uas = (U.get("asof") or "")[:10]
    A = load("alpha", "alpha.json") or {}
    for m, base, late, nm in (("tw", asof, wm >= 1260, "10 年模型（台股）"), ("us", uas, 540 <= wm <= 1200, "10 年模型（美股）")):
        a = ((A.get(m) or {}).get("asof") or "")[:10]
        bad = late and a < base
        out.append((nm, "bad" if bad else "ok", a, ("alpha.yml", {"markets": m}) if bad else None))
    M = load("ovm", "meta.json") or {}
    oa = M.get("asof") or ""
    late = (wm >= 1290 or wm < 750) and twd
    want = asof.replace("-", "")
    out.append(("尾盤隔日沖模型", "bad" if late and oa < want else "ok", oa, ("ovpro.yml", None) if late and oa < want else None))
    L = load("ledger", "sum.json")
    t = tms((L or {}).get("t") or "")
    add("預測帳本", t, 80 * 60, True, ("ledger.yml", {"markets": "tw,us"}))
    return out


def publish(rows, acts):
    """用 git 資料 API 寫 health 分支（單一檔案）"""
    body = {"t": datetime.now(TW).strftime("%Y-%m-%d %H:%M"), "ok": sum(r[1] == "ok" for r in rows), "bad": sum(r[1] == "bad" for r in rows),
            "rows": [[r[0], r[1], r[2]] for r in rows], "acts": acts[-12:]}
    blob = req("POST", "/git/blobs", {"content": base64.b64encode(json.dumps(body, ensure_ascii=False).encode()).decode(), "encoding": "base64"})["sha"]
    tree = req("POST", "/git/trees", {"tree": [{"path": "health.json", "mode": "100644", "type": "blob", "sha": blob}]})["sha"]
    c = req("POST", "/git/commits", {"message": "巡邏", "tree": tree, "parents": []})["sha"]
    try:
        req("PATCH", "/git/refs/heads/health", {"sha": c, "force": True})
    except Exception:  # noqa: BLE001
        req("POST", "/git/refs", {"ref": "refs/heads/health", "sha": c})


def loop(dispatch, seconds):
    t0 = time.time()
    old = load("health", "health.json") or {}
    acts = old.get("acts") or []      # [時間, 哪個過期, 重跑什麼]
    seen = {}
    while time.time() - t0 < seconds:
        try:
            rows = check()
            now = datetime.now(TW)
            for n, stt, info, job in rows:
                seen[n] = seen.get(n, 0) + 1 if stt == "bad" else 0
                if not job or seen[n] < 2:      # 連續兩次都過期才動手（避開接班空檔）
                    continue
                mine = [a for a in acts if a[2] == job[0]]
                recent = [a for a in mine if (now - tms(a[0])) < timedelta(minutes=90)]
                day = [a for a in mine if (now - tms(a[0])) < timedelta(hours=24)]
                if recent or len(day) >= 4:
                    continue
                if dispatch(job[0], job[1]):
                    acts.append([now.strftime("%Y-%m-%d %H:%M"), n, job[0]])
                    print("巡邏：", n, info, "→ 重跑", job[0], flush=True)
            publish(rows, acts)
        except Exception as e:  # noqa: BLE001
            print("巡邏失敗", e, flush=True)
        time.sleep(600)


if __name__ == "__main__":
    for r in check():
        print(r)
