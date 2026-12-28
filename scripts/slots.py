"""GitHub raw 會把同一個網址快取 5 分鐘（加 ?t= 沒有用）。所以每次推送時，把同樣內容放到 s0～s17 共 18 個資料夾，
網頁每 20 秒換下一個資料夾讀，每個網址 6 分鐘才會再被讀到一次，快取早就過期 → 永遠拿到最新的。內容一樣，git 只存一份。"""
import os, shutil

N = 18


def spread(out, files, git):
    fs = [f for f in files if os.path.exists(os.path.join(out, f))]
    for i in range(N):
        d = os.path.join(out, f"s{i}")
        os.makedirs(d, exist_ok=True)
        for f in fs:
            shutil.copyfile(os.path.join(out, f), os.path.join(d, f))
    git("add", *[f"s{i}" for i in range(N)])
