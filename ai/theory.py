"""📚 投資理論會診＋理論成績單：把常見的投資理論各寫成一條固定規則，用約 10 年日 K 考試，看在台股、美股到底有沒有用。
  道氏理論、葛蘭碧均線法則、溫斯坦四階段、米奈爾維尼趨勢樣板、動能（12-1 月）、52 週高點、低波動、海龜（唐奇安通道）、
  逆勢（布林＋RSI）、威科夫量價（吸籌／出貨）、價值（葛拉漢：本益比、淨值比、殖利率）、成長（費雪：營收年增）、CANSLIM（歐尼爾）、法人籌碼。
  後四個只有台股有歷史資料；美股的基本面只有現在的數字，沒辦法回測，網頁另外標示。
考法：每天把全市場依分數排名，看之後 20、60 個交易日「贏大盤多少」。規則都是事先寫死的，沒有拿結果來調參數。
  IC＝排名和實際強弱的相關；t 值用不重疊的日子算；另外看每一年是不是都同方向。
  綜合：每一年只用「那年以前」的成績決定要聽哪些理論、聽多少，測那一年（滾動樣本外）。
量能：把「漲／跌／平 × 量縮／正常／量增／爆量」分組，看之後 5、20 天贏大盤的比例，驗證「量縮上漲不可靠」是不是真的。
輸出 theory.json。用法：python ai/theory.py <histdir> <out.json> [tw,us]（ALPHA_FLOW＝籌碼營收資料夾）
"""
import json, os, sys, time
import numpy as np
import pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alpha as A

T0 = time.time()
HZ = (20, 60)
log = lambda *a: print(*a, f"[{time.time() - T0:.0f}s]", flush=True)
NAMES = {
    "dow": ("道氏理論", "高點、低點是不是一波比一波高"), "gran": ("葛蘭碧均線法則", "股價和 60 日線的位置、均線方向"), "stage": ("溫斯坦四階段", "150 日線判斷：打底、上升、做頭、下跌"),
    "mine": ("米奈爾維尼趨勢樣板", "8 個條件符合幾個"), "mom": ("動能理論", "過去 12 個月（扣掉最近 1 個月）漲得多不多"), "hi52": ("52 週高點", "離一年高點多近"),
    "lowv": ("低波動", "波動小的股票長期比較穩"), "turtle": ("海龜／唐奇安通道", "有沒有突破 55 日高點、跌破 20 日低點"), "rev": ("逆勢（布林＋RSI）", "跌太多會反彈、漲太多會拉回"),
    "wyck": ("威科夫量價", "上漲日的量有沒有比下跌日大（主力吸籌或出貨）"), "value": ("價值投資（葛拉漢）", "本益比、淨值比低，殖利率高"), "grow": ("成長投資（費雪）", "月營收年增率和有沒有加速"),
    "cans": ("CANSLIM（歐尼爾）", "成長＋接近新高＋動能＋法人買"), "inst": ("法人籌碼", "外資、投信最近 20 天買超占成交量多少"),
    "buff": ("巴菲特選股法", "股東權益報酬率高又穩定，價格不要太貴"), "green": ("葛林布雷特神奇公式", "便宜（本益比低）＋會賺錢（股東權益報酬率高）"), "lynch": ("彼得林區 PEG", "成長率相對本益比划不划算"),
    "neff": ("約翰聶夫總報酬法", "（營收成長＋殖利率）÷ 本益比"), "divy": ("高股息", "殖利率高不高"),
    "guru": ("大師持股共識", "25 位有名投資人有幾位持有、押多重（每季公開，約晚 45 天）"), "gnew": ("大師最近買賣", "上一季大師是買進還是賣出"),
}


def rk(df):
    return df.rank(axis=1, pct=True)


def theories(O, H, L, C, V, mk):
    """回傳 {理論: 分數 DataFrame（越大越偏多）}, {理論: 文字用的數值}"""
    r = C.pct_change(fill_method=None).clip(-.5, 1)
    ma = {n: C.rolling(n, min_periods=int(n * .9)).mean() for n in (20, 50, 60, 150, 200)}
    S, X = {}, {}
    h20, l20 = H.rolling(20).max(), L.rolling(20).min()
    up = np.sign((h20 / h20.shift(20) - 1).where(lambda x: x.abs() > .005, 0)); dn = np.sign((l20 / l20.shift(20) - 1).where(lambda x: x.abs() > .005, 0))
    S["dow"] = (up + dn) / 2; X["dow"] = (up, dn)
    sl60 = ma[60] / ma[60].shift(10) - 1
    bias = C / ma[60] - 1; sd = r.rolling(60, min_periods=40).std() * 60 ** .5 / 2
    S["gran"] = .5 * np.sign(bias) + .5 * np.sign(sl60) - .5 * (bias / sd > 2).astype(float) + .5 * (bias / sd < -2).astype(float); X["gran"] = (bias, sl60)
    sl150 = ma[150] / ma[150].shift(20) - 1; ab = C / ma[150] - 1
    S["stage"] = ((ab > 0) & (sl150 > .005)).astype(float) - ((ab < 0) & (sl150 < -.005)).astype(float); S["stage"] = S["stage"].where(ma[150].notna()); X["stage"] = (ab, sl150)
    h250, l250 = H.rolling(250, min_periods=200).max(), L.rolling(250, min_periods=200).min()
    c8 = [C > ma[150], C > ma[200], ma[150] > ma[200], ma[200] > ma[200].shift(20), ma[50] > ma[150], C > ma[50], C >= 1.3 * l250, C >= .75 * h250]
    n8 = sum(x.astype(float) for x in c8).where(ma[200].notna() & h250.notna())
    S["mine"] = n8 / 4 - 1; X["mine"] = (n8, None)
    mom = C.shift(21) / C.shift(250) - 1; S["mom"] = rk(mom) * 2 - 1; X["mom"] = (mom, None)
    dh = C / h250 - 1; S["hi52"] = rk(dh) * 2 - 1; X["hi52"] = (dh, None)
    vol = r.rolling(250, min_periods=200).std(); S["lowv"] = 1 - rk(vol) * 2; X["lowv"] = (vol, None)
    h55, lw20 = H.rolling(55).max().shift(1), L.rolling(20).min().shift(1)
    ev = pd.DataFrame(np.where(C > h55, 1.0, np.where(C < lw20, -1.0, np.nan)), index=C.index, columns=C.columns).ffill(limit=120)
    S["turtle"] = ev; X["turtle"] = (C / h55 - 1, C / lw20 - 1)
    z = (C - ma[20]) / (C.rolling(20).std() + 1e-9)
    d = C.diff(); g = d.clip(lower=0).ewm(alpha=1 / 14, min_periods=14).mean(); l = (-d).clip(lower=0).ewm(alpha=1 / 14, min_periods=14).mean(); rsi = 100 * g / (g + l + 1e-12)
    S["rev"] = -(z.clip(-3, 3) / 3 + (rsi - 50) / 50) / 2; X["rev"] = (z, rsi)
    uv = V.where(r > 0, 0).rolling(50, min_periods=40).sum(); dv = V.where(r < 0, 0).rolling(50, min_periods=40).sum()
    ud = uv / (dv + 1); S["wyck"] = np.log(ud.clip(.2, 5)); X["wyck"] = (ud, None)
    fd = os.environ.get("ALPHA_FLOW")
    if mk == "tw" and fd and os.path.exists(os.path.join(fd, "rev.json")):
        fn, F = A.flow_feats(fd, C, V)          # 已經是每天的全市場排名（0～1），而且只用當時公布過的
        g_ = lambda k: pd.DataFrame(F[:, :, fn.index(k)], index=C.index, columns=C.columns)
        cnt = lambda L_: sum(x.notna().astype(float) for x in L_)
        mean = lambda L_, need: (sum(x.fillna(0) for x in L_) / cnt(L_).where(cnt(L_) >= need))
        S["value"] = mean([g_("ep"), g_("bp"), g_("dy")], 2) * 2 - 1; X["value"] = (g_("ep"), g_("bp"))
        S["grow"] = mean([g_("rv_yoy3"), g_("rv_acc"), g_("rv_3v12")], 2) * 2 - 1; X["grow"] = (g_("rv_yoy3"), None)
        S["inst"] = mean([g_("fo20"), g_("tr20")], 2) * 2 - 1; X["inst"] = (g_("fo20"), g_("tr20"))
        S["cans"] = mean([g_("rv_yoy3"), rk(dh), rk(mom), g_("tr20")], 3) * 2 - 1; X["cans"] = (g_("rv_yoy3"), rk(dh))
        V_ = raw_val(fd, C)
        if V_ is not None:
            pe, dy, pb = V_
            g3 = rev_growth(fd, C)
            roe = (pb / pe.where(pe > 0)).clip(0, 1)              # 股價淨值比 ÷ 本益比 ＝ 近四季股東權益報酬率
            rsd = roe.rolling(250, min_periods=120).std() / (roe.rolling(250, min_periods=120).mean() + .02)
            loss = pe.notna() & ~(pe > 0) | (pb.notna() & pe.isna())
            ep = (1 / pe.where(pe > 0))
            q = lambda x: rk(x)
            S["buff"] = mean([q(roe), q(-rsd), q(ep)], 3) * 2 - 1; X["buff"] = (roe, pe)
            S["green"] = mean([q(roe), q(ep)], 2) * 2 - 1; X["green"] = (roe, pe)
            peg = g3.clip(0, .6) * 100 / pe.where(pe > 0)
            S["lynch"] = q(peg) * 2 - 1; X["lynch"] = (g3, pe)
            S["neff"] = q((g3.clip(-.2, .4) * 100 + dy) / pe.where(pe > 0)) * 2 - 1; X["neff"] = (g3, dy)
            S["divy"] = q(dy) * 2 - 1; X["divy"] = (dy, None)
    gd = os.environ.get("GURU")
    if mk == "us" and gd and os.path.exists(os.path.join(gd, "holdings.json")):
        import gurus
        sg, cnt_, conv_, act_ = gurus.signals(json.load(open(os.path.join(gd, "holdings.json"))), C.index, C.columns)
        live = cnt_.sum(axis=1) > 20
        S["guru"] = (rk(sg["guru"].where(C.notna())) * 2 - 1).where(live, np.nan, axis=0); X["guru"] = (cnt_, conv_)
        S["gnew"] = np.tanh(act_ / 2).where(C.notna()).where(live, np.nan, axis=0); X["gnew"] = (act_, None)
    return S, X


def raw_val(fd, C):
    """本益比、殖利率、股價淨值比原始數字（每週一次，往後沿用最多 10 天）"""
    import glob
    out = [pd.DataFrame(np.nan, index=C.index, columns=C.columns) for _ in range(3)]
    fs = sorted(glob.glob(os.path.join(fd, "val_*.npz")))
    for f in fs:
        z = np.load(f); ix = pd.to_datetime(z["days"].astype(str))
        for i in range(3):
            d = pd.DataFrame(z["N"][i], index=ix, columns=z["codes"].astype(str)).reindex(columns=C.columns); d = d.loc[d.index.isin(C.index)]
            out[i].loc[d.index] = d.to_numpy(float)
    return [x.ffill(limit=10) for x in out] if fs else None


def rev_growth(fd, C):
    """近 3 個月營收年增率平均；次月 11 日起才算知道"""
    rv = json.load(open(os.path.join(fd, "rev.json"))); ms = sorted(rv)
    Y = pd.DataFrame({m: {c: (v[0] / v[1] - 1 if v[1] and v[1] > 0 else np.nan) for c, v in rv[m].items()} for m in ms}).reindex(C.columns).astype(float).T.clip(-1, 5).rolling(3, min_periods=2).mean()
    Y.index = pd.DatetimeIndex([pd.Timestamp(int(m[:4]) + (int(m[4:]) == 12), int(m[4:]) % 12 + 1, 11) for m in ms]); Y = Y[~Y.index.duplicated()]
    return Y.reindex(Y.index.union(C.index)).ffill(limit=50).reindex(C.index)


def rowcorr(a, b, m):
    """每天的等級相關"""
    a, b = pd.DataFrame(np.where(m, a, np.nan)).rank(axis=1).to_numpy(), pd.DataFrame(np.where(m, b, np.nan)).rank(axis=1).to_numpy()
    n = m.sum(1)
    with np.errstate(all="ignore"):
        a = a - np.nanmean(a, 1, keepdims=True); b = b - np.nanmean(b, 1, keepdims=True)
        c = np.nansum(a * b, 1) / np.sqrt(np.nansum(a * a, 1) * np.nansum(b * b, 1))
    c[n < 60] = np.nan
    return c


def grade(ic, t, pos):
    if abs(ic) >= .02 and abs(t) >= 2 and (pos >= .65 if ic > 0 else pos <= .35):
        return "good" if ic > 0 else "inv"
    return "weak" if abs(t) >= 1.3 else "none"


def evaluate(S, C, ok, days, mk):
    r = C.pct_change(fill_method=None)
    mret = r.where(r.abs() < .3).where(ok).mean(axis=1); mc = (1 + mret.fillna(0)).cumprod()
    okn = ok.to_numpy()
    out, IC, EX = {}, {}, {}
    for h in HZ:
        fr = C.shift(-h) / C - 1
        EX[h] = fr.sub(mc.shift(-h) / mc - 1, axis=0).clip(-.8, 2).to_numpy()
    for k, s in S.items():
        a = s.to_numpy(float)
        o = {}
        for h in HZ:
            e = EX[h]; m = okn & np.isfinite(a) & np.isfinite(e)
            c = rowcorr(a, e, m); IC[(k, h)] = c
            ix = np.where(np.isfinite(c))[0]
            if len(ix) < h * 8:
                continue
            nov = c[ix[::h]]; yr = pd.Series(c[ix], index=days[ix]).groupby(days[ix].year).mean()
            q = pd.DataFrame(np.where(m, a, np.nan)).rank(axis=1, pct=True, method="average").to_numpy()
            with np.errstate(all="ignore"):
                top = np.nanmean(np.where(q >= .8, e, np.nan)[ix[::h]]); bot = np.nanmean(np.where(q <= np.maximum(.2, np.nanmin(q, 1, keepdims=True) + 1e-9), e, np.nan)[ix[::h]]); win = np.nanmean(np.where(q >= .8, (e > 0).astype(float), np.nan)[ix[::h]])
                wall = np.nanmean(np.where(m, (e > 0).astype(float), np.nan)[ix[::h]])
            t = float(nov.mean() / (nov.std(ddof=1) / len(nov) ** .5 + 1e-9)); pos = float((yr > 0).mean())
            top, bot, win, wall = (float(v) if np.isfinite(v) else 0.0 for v in (top, bot, win, wall))
            o[str(h)] = {"ic": round(float(np.nanmean(c)), 4), "t": round(t, 2), "pos": round(pos, 2), "yrs": len(yr), "top": round(float(top) * 100, 2), "bot": round(float(bot) * 100, 2), "win": round(float(win), 3), "wall": round(float(wall), 3),
                         "g": grade(float(np.nanmean(c)), t, pos), "from": str(days[ix[0]].date()), "y": {str(y): round(float(v), 3) for y, v in yr.items()}}
        if o:
            out[k] = o
            log(mk, NAMES[k][0], json.dumps({h: {a_: b_ for a_, b_ in v.items() if a_ not in ("y",)} for h, v in o.items()}, ensure_ascii=False))
    # 綜合：每一年只用以前年份的 IC 決定權重
    comb = {}
    Z = {k: (rk(S[k].where(ok)) * 2 - 1).to_numpy(float) for k in out}
    W = {}
    for h in HZ:
        P = np.full(C.shape, np.nan)
        ys = sorted(set(days.year))
        def wt(end):
            w = {}
            L_ = {k: int(np.isfinite(IC[(k, h)][:max(0, end - h)]).sum()) for k in out}
            for k in out:
                c = IC[(k, h)][:max(0, end - h)]; c = c[np.isfinite(c)]
                if len(c) < 250 or len(c) < .6 * max(L_.values()):          # 歷史太短的先不給權重，等資料補齊再加入
                    continue
                n = c[::h]; t = n.mean() / (n.std(ddof=1) / len(n) ** .5 + 1e-9)
                w[k] = float(c.mean() * min(1, abs(t) / 2))        # 不可靠的自動縮小；一直反向的就反著用
            return w
        def mix(w, rows):
            num, den = 0, 0
            for k, x in w.items():
                z = Z[k][rows]; f = np.isfinite(z)
                num = num + np.where(f, z, 0) * x; den = den + f * abs(x)
            with np.errstate(all="ignore"):
                return np.where(den > 0, num / den, np.nan)
        for y in ys:
            rows = np.where(days.year == y)[0]; w = wt(rows[0])
            if len(w) >= 4:
                P[rows] = mix(w, rows)
        m = okn & np.isfinite(P) & np.isfinite(EX[h]); c = rowcorr(P, EX[h], m); ix = np.where(np.isfinite(c))[0]
        W[h] = wt(len(days))
        if len(ix) > h * 8:
            nov = c[ix[::h]]; yr = pd.Series(c[ix], index=days[ix]).groupby(days[ix].year).mean(); q = pd.DataFrame(np.where(m, P, np.nan)).rank(axis=1, pct=True).to_numpy(); e = EX[h]
            sub = ix[::h]
            with np.errstate(all="ignore"):
                b10 = [[round(float(np.nanmean(np.where((q > i / 5) & (q <= (i + 1) / 5), (e > 0).astype(float), np.nan)[sub])), 3), round(float(np.nanmean(np.where((q > i / 5) & (q <= (i + 1) / 5), e, np.nan)[sub]) * 100), 2)] for i in range(5)]
            comb[str(h)] = {"ic": round(float(c[ix].mean()), 4), "t": round(float(nov.mean() / (nov.std(ddof=1) / len(nov) ** .5)), 2), "pos": round(float((yr > 0).mean()), 2), "yrs": len(yr), "q5": b10, "from": str(days[ix[0]].date()), "y": {str(y): round(float(v), 3) for y, v in yr.items()},
                            "w": {k: round(v / (sum(abs(x) for x in W[h].values()) or 1), 3) for k, v in W[h].items()}}
            log(mk, "綜合", h, json.dumps(comb[str(h)], ensure_ascii=False))
    last = {h: None for h in HZ}
    for h in HZ:
        num, den = 0, 0
        for k, x in W[h].items():
            z = Z[k][-1]; f = np.isfinite(z); num = num + np.where(f, z, 0) * x; den = den + f * abs(x)
        with np.errstate(all="ignore"):
            last[h] = pd.Series(np.where((den > 0) & okn[-1], num / den, np.nan)).rank(pct=True).to_numpy()
    return out, comb, last


# ---------------------------------------------------------------- 量價
VS = (("shr", "量縮", 0, .7), ("nor", "正常", .7, 1.5), ("inc", "量增", 1.5, 2.5), ("bst", "爆量", 2.5, 1e9))


def volume_study(C, V, ok, days, mk):
    r = C.pct_change(fill_method=None).clip(-.3, .3)
    rv = (V / V.rolling(20, min_periods=15).mean().shift(1)).to_numpy()
    mret = r.where(ok).mean(axis=1); mc = (1 + mret.fillna(0)).cumprod()
    okn = ok.to_numpy(); rn = r.to_numpy()
    EX = {h: (C.shift(-h) / C - 1).sub(mc.shift(-h) / mc - 1, axis=0).clip(-.6, 1).to_numpy() for h in (1, 5, 20)}
    lim = .02 if mk == "us" else .02
    nolock = np.abs(rn) < .092 if mk == "tw" else np.ones_like(rn, bool)     # 漲跌停鎖住的不算（買不到、量也不正常）
    out = {}
    def st(mask):
        o = {"n": int(mask.sum())}
        for h, e in EX.items():
            m = mask & np.isfinite(e)
            if m.sum() < 300:
                return None
            d = np.nansum(np.where(m, e, 0), 1); c = m.sum(1); dd = np.where(c > 0, d / np.maximum(c, 1), np.nan)      # 每天先平均，避免同一天的股票互相重複計算
            x = dd[np.isfinite(dd)]; nv = x[::h]
            o[str(h)] = [round(float((e[m] > 0).mean()), 3), round(float(e[m].mean() * 100), 2), round(float(nv.mean() / (nv.std(ddof=1) / len(nv) ** .5 + 1e-9)), 1)]
        return o
    base = okn & np.isfinite(rv) & np.isfinite(rn) & nolock
    for dn, dm in (("up", rn >= lim), ("dn", rn <= -lim), ("fl", np.abs(rn) < lim)):
        for k, _, a, b in VS:
            x = st(base & dm & (rv >= a) & (rv < b))
            if x:
                out[f"{dn}_{k}"] = x
    # 五天一起看：這 5 天漲了，但量比前面 20 天少
    r5 = (C / C.shift(5) - 1).to_numpy(); v5 = (V.rolling(5).mean() / V.shift(5).rolling(20, min_periods=15).mean()).to_numpy()
    for nm, m in (("up5_shr", (r5 >= .05) & (v5 < .8)), ("up5_inc", (r5 >= .05) & (v5 >= 1.5)), ("up5_nor", (r5 >= .05) & (v5 >= .8) & (v5 < 1.5)), ("dn5_shr", (r5 <= -.05) & (v5 < .8)), ("dn5_inc", (r5 <= -.05) & (v5 >= 1.5)), ("dn5_nor", (r5 <= -.05) & (v5 >= .8) & (v5 < 1.5))):
        x = st(okn & np.isfinite(v5) & m)
        if x:
            out[nm] = x
    # 突破 60 日新高：帶量 vs 沒量
    h60 = C.rolling(60, min_periods=50).max().shift(1).to_numpy(); c = C.to_numpy()
    for nm, m in (("brk_shr", rv < 1), ("brk_inc", rv >= 1.5)):
        x = st(base & (c > h60) & m)
        if x:
            out[nm] = x
    for k, v in out.items():
        log(mk, "量價", k, v)
    return out


def main():
    hd, dst = sys.argv[1], sys.argv[2]
    R = {}
    try:
        R = json.load(open(dst))
    except Exception:  # noqa: BLE001
        pass
    R["built"] = time.strftime("%Y-%m-%d %H:%M"); R["names"] = NAMES
    for mk in (sys.argv[3] if len(sys.argv) > 3 else "tw,us").split(","):
        O, H, L, C, V, ok, names = A.load(os.path.join(hd, f"hist_{mk}.npz"), *((10, 3e7) if mk == "tw" else (5, 2e7)))
        days = C.index
        log(mk, C.shape)
        S, X = theories(O, H, L, C, V, mk)
        res, comb, last = evaluate(S, C, ok, days, mk)
        vs = volume_study(C, V, ok, days, mk)
        s = {}
        v20 = V.rolling(20, min_periods=15).mean().iloc[-1]; v60p = V.iloc[-60:].rank(pct=True).iloc[-1]; v5 = (V.rolling(5).mean() / V.shift(5).rolling(20, min_periods=15).mean()).iloc[-1]; r5 = (C / C.shift(5) - 1).iloc[-1]
        rv = (V / V.rolling(20, min_periods=15).mean().shift(1)).iloc[-1]
        f = lambda x, n=3: None if x is None or not np.isfinite(x) else round(float(x), n)
        LS = {k: S[k].iloc[-1] for k in S}; LX = {k: [None if q is None else q.iloc[-1] for q in X[k]] for k in X}
        for j, c in enumerate(C.columns):
            if not ok.iloc[-1, j]:
                continue
            s[str(c)] = {"n": str(names.get(c, c)), "t": {k: [f(LS[k].iloc[j], 2)] + [f(q.iloc[j]) if q is not None else None for q in LX[k]] for k in S if np.isfinite(LS[k].iloc[j])},
                         "l": [f(last[20][j], 3), f(last[60][j], 3)], "v": [f(rv.iloc[j], 2), f(v60p.iloc[j], 2), f(v5.iloc[j], 2), f(r5.iloc[j], 3), f(v20.iloc[j], 0)]}
        R[mk] = {"asof": str(days[-1].date()), "n": len(s), "bt": res, "comb": comb, "vol": vs, "s": s}
    json.dump(R, open(dst, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"), default=float)
    log("done", os.path.getsize(dst))


if __name__ == "__main__":
    main()
