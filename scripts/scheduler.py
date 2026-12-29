"""排班員：不靠 GitHub cron，自己在時間到時啟動各個更新，跑到快 6 小時上限前再叫出下一班接手。
只用 GITHUB_TOKEN（workflow_dispatch 是 GitHub 允許用 GITHUB_TOKEN 觸發的例外）。"""
import json, os, sys, time, urllib.request, datetime as dt

REPO = os.environ["GITHUB_REPOSITORY"]
TOKEN = os.environ["GITHUB_TOKEN"]
API = "https://api.github.com/repos/" + REPO
TW = dt.timezone(dt.timedelta(hours=8))
from zoneinfo import ZoneInfo
ET = ZoneInfo("America/New_York")
RUN_SECONDS = int(os.environ.get("RUN_SECONDS", str(5 * 3600 + 40 * 60)))

# (名稱, 台灣時間 時, 分, 星期幾(0=一), workflow 檔名, mode, 可補跑分鐘)
TASKS = [
    ("intraday", 8, 50, {0, 1, 2, 3, 4}, "intraday.yml", None, 240),
    ("full",    15, 40, {0, 1, 2, 3, 4}, "update.yml", "full", 90),
    ("full2",   17, 20, {0, 1, 2, 3, 4}, "update.yml", "full", 90),
    ("night",   21, 30, {0, 1, 2, 3, 4}, "update.yml", "night", 120),
    ("us",       6, 15, {1, 2, 3, 4, 5}, "update.yml", "us", 150),
    # GitHub 內建排程常常晚好幾小時或漏跑，改由排班員準時啟動
    ("ipathtw", 14, 10, {0, 1, 2, 3, 4}, "ipath.yml", None, 240),
    ("ledgertw", 19, 40, {0, 1, 2, 3, 4}, "ledger.yml", {"markets": "tw"}, 600),   # 存今天的預測、對前幾天的答案
    ("ledgertw2", 22, 20, {0, 1, 2, 3, 4}, "ledger.yml", {"markets": "tw"}, 300),   # 補缺的模型
    ("flow", 17, 30, {0, 1, 2, 3, 4}, "flow.yml", None, 240),   # 每天補當天的法人買賣超、月營收
    ("chips", 22, 45, {0, 1, 2, 3, 4}, "chips.yml", None, 200),   # 融資融券、借券賣出（晚上 9 點後才公布）
    ("ovpro", 18, 55, {0, 1, 2, 3, 4}, "ovpro.yml", None, 300),   # 尾盤隔日沖模型：每晚用最新資料重練
    ("alphatw", 18, 10, {0, 1, 2, 3, 4}, "alpha.yml", {"markets": "tw"}, 300),
]
# 美股盤中：用美東時間（自動處理夏令時間）；跑不滿一整盤，所以中午再接一班
US_TASKS = [
    ("uspre",   3, 58, {0, 1, 2, 3, 4}, "us_intraday.yml", None, 900),   # 盤前開始，之後程式自己交班到盤後結束
    ("usopen",  9, 22, {0, 1, 2, 3, 4}, "us_intraday.yml", None, 30),    # 備援：開盤前確認有在跑
    ("usnight", 20, 3, {6}, "us_intraday.yml", None, 600),             # 週日晚上夜盤開始，之後一直接班到週五盤後
    ("ipathus", 16, 30, {0, 1, 2, 3, 4}, "ipath.yml", None, 240),
    ("ledgerus", 18, 40, {0, 1, 2, 3, 4}, "ledger.yml", {"markets": "us"}, 600),
    ("alphaus", 17, 20, {0, 1, 2, 3, 4}, "alpha.yml", {"markets": "us"}, 300),
    ("usnightb", 20, 9, {0, 1, 2, 3}, "us_intraday.yml", None, 300),    # 備援：平日盤後接夜盤
]


def log(*a):
    print(datetime_now().strftime("%m-%d %H:%M:%S"), *a, flush=True)


def datetime_now():
    return dt.datetime.now(TW)


def gh(method, path, body=None):
    req = urllib.request.Request(API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + TOKEN,
                                          "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return json.loads(raw) if raw else {}


def already_ran(wf, since):
    """since 之後這個 workflow 已經有人啟動過（cron、手動或別班排班員）就不重跑。"""
    try:
        runs = gh("GET", f"/actions/workflows/{wf}/runs?per_page=10").get("workflow_runs", [])
    except Exception as e:
        log("查詢失敗，照樣啟動", wf, e)
        return False
    for r in runs:
        t = dt.datetime.fromisoformat(r["created_at"].replace("Z", "+00:00"))
        if t >= since or (wf != "update.yml" and r.get("status") in ("in_progress", "queued")):
            return True
    return False


def dispatch(wf, mode=None):
    body = {"ref": "main"}
    if mode:
        body["inputs"] = mode if isinstance(mode, dict) else {"mode": mode}
    for i in range(3):
        try:
            gh("POST", f"/actions/workflows/{wf}/dispatches", body)
            log("已啟動", wf, mode or "")
            return True
        except Exception as e:
            log("啟動失敗", wf, e)
            time.sleep(20)
    return False


def occurrences(now, horizon):
    """從 now 往前（補跑期內）到 horizon 之間所有該跑的時間點。"""
    out = []
    for day in range(-1, 2):
        d = (now + dt.timedelta(days=day)).date()
        for name, h, m, wds, wf, mode, grace in TASKS:
            if d.weekday() not in wds:
                continue
            t = dt.datetime(d.year, d.month, d.day, h, m, tzinfo=TW)
            if t + dt.timedelta(minutes=grace) >= now and t <= horizon:
                out.append((t, name, wf, mode))
        de = (now.astimezone(ET) + dt.timedelta(days=day)).date()
        for name, h, m, wds, wf, mode, grace in US_TASKS:
            if de.weekday() not in wds:
                continue
            t = dt.datetime(de.year, de.month, de.day, h, m, tzinfo=ET).astimezone(TW)
            if t + dt.timedelta(minutes=grace) >= now and t <= horizon:
                out.append((t, name, wf, mode))
    return sorted(out)


def main():
    import threading
    try:   # 自動巡邏：每 10 分鐘檢查每一份資料的時間，過期就自動重跑
        import health
        threading.Thread(target=health.loop, args=(dispatch, RUN_SECONDS), daemon=True).start()
        log("巡邏開始")
    except Exception as e:  # noqa: BLE001
        log("巡邏起不來", e)
    try:   # 突發快訊：每分鐘看期貨急動、輪流追名人發言（24 小時，含週末）
        import flash
        threading.Thread(target=flash.loop, args=(RUN_SECONDS,), daemon=True).start()
        log("突發快訊開始")
    except Exception as e:  # noqa: BLE001
        log("突發快訊起不來", e)
    start = datetime_now()
    deadline = start + dt.timedelta(seconds=RUN_SECONDS)
    log("排班員上班，到", deadline.strftime("%H:%M"), "交班")
    done = set()
    while True:
        now = datetime_now()
        todo = [o for o in occurrences(now, deadline) if (o[0], o[1]) not in done]
        if not todo:
            break
        t, name, wf, mode = todo[0]
        while datetime_now() < t:
            time.sleep(min(60, max(1, (t - datetime_now()).total_seconds())))
        done.add((t, name))
        if already_ran(wf, t - dt.timedelta(minutes=5)):
            log("已經有人跑過，略過", name)
            continue
        dispatch(wf, mode)
    while datetime_now() < deadline:
        time.sleep(60)
    log("交班，叫下一班")
    if not dispatch("scheduler.yml"):
        sys.exit("叫不出下一班")


if __name__ == "__main__":
    main()
