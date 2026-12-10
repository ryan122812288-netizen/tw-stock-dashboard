"""歷史驗證：把每天全部上市股票的開高低收量存起來，算出「什麼樣的條件，隔天實際會怎樣」。

輸出（放進 data.json 的 bt）：
  ov：隔日沖條件 → [樣本數, 隔天開高機率, 平均開盤報酬%, 平均收盤報酬%, 平均盤中最高%, 隔天最高 >= +2% 的機率]
  dt：當沖條件 → [樣本數, 隔天平均振幅%, 振幅 >= 3% 的機率, 開盤後最高平均%, 開盤後最低平均%]
  鍵值由粗到細：先找最細的條件，樣本不夠（< MIN_N）就往粗一層找。
"""
import json, os, statistics

MIN_N = 20
KEEP = 90  # 最多保留幾個交易日


def b_ch(ch):
    return "lu" if ch >= 9.4 else "7" if ch >= 7 else "5" if ch >= 5 else "3" if ch >= 3 else "1" if ch >= 1 else "0" if ch > -1 else "d"


def b_nh(nh):
    return "a" if nh <= 0.5 else "b" if nh <= 1.5 else "c" if nh <= 3 else "e"


def b_vr(vr):
    return "x" if vr is None else "1" if vr < 1.2 else "2" if vr < 2 else "3" if vr < 3 else "4"


def b_mkt(ich):
    return "u" if ich >= 0.5 else "d" if ich <= -0.5 else "f"


def b_amp(a):
    return "1" if a < 3 else "2" if a < 5 else "3" if a < 7 else "4"


def b_amt(a):
    return "s" if a < 3e8 else "m" if a < 10e8 else "l"


def ov_keys(ch, nh, vr, mkt):
    c, n, v = b_ch(ch), b_nh(nh), b_vr(vr)
    return [f"{c}|{n}|{v}|{mkt}", f"{c}|{n}|{v}", f"{c}|{n}", c]


def dt_keys(amp5, amt, ch):
    a, m, c = b_amp(amp5), b_amt(amt), b_ch(ch)
    return [f"{a}|{m}|{c}", f"{a}|{m}", a]


def lookup(table, keys):
    for k in keys:
        v = table.get(k)
        if v and v[0] >= MIN_N:
            return {"k": k, "v": v}
    return None


def load_cache(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return {}


def run(days_md, index_rows, t0, fetch_day_all, md_to_ymd, data_dir, max_new=70, pause=None):
    """days_md：加權指數的交易日（MM/DD）；回傳 bt 表。"""
    bdir = os.path.join(data_dir, "bt")
    os.makedirs(bdir, exist_ok=True)
    ymds = [md_to_ymd(d, t0) for d in days_md][-KEEP:]
    C, new = {}, 0
    for y in ymds:
        f = os.path.join(bdir, y + ".json")
        if os.path.exists(f):
            C[y] = load_cache(f)
    for y in reversed(ymds):  # 先補最近的
        if y in C or new >= max_new:
            continue
        try:
            da = fetch_day_all(y)
        except Exception as e:  # noqa: BLE001
            print("  bt fetch fail", y, e)
            continue
        if not da:
            continue
        C[y] = {c: [o.get("o"), o.get("h"), o.get("l"), o.get("c"), o.get("v"), o.get("a"), o.get("d")]
                for c, o in da.items() if len(c) == 4 and c.isdigit() and o.get("c") and (o.get("a") or 0) >= 1e7}
        with open(os.path.join(bdir, y + ".json"), "w", encoding="utf-8") as fh:
            json.dump(C[y], fh, separators=(",", ":"))
        new += 1
    for fn in os.listdir(bdir):
        if fn.endswith(".json") and fn[:-5] not in ymds:
            os.remove(os.path.join(bdir, fn))
    print("  bt days", len(C), "new", new)

    idx_ch = {}
    for i in range(1, len(index_rows)):
        p0, p1 = index_rows[i - 1][1], index_rows[i][1]
        if p0:
            idx_ch[md_to_ymd(index_rows[i][0], t0)] = (p1 / p0 - 1) * 100
    seq = [y for y in ymds if y in C]
    ov, dt = {}, {}

    def add(tab, keys, vals):
        for k in keys:
            tab.setdefault(k, []).append(vals)

    for i in range(5, len(seq) - 1):
        d, n1 = seq[i], seq[i + 1]
        T, N = C[d], C[n1]
        prevs = [C[seq[i - j]] for j in range(1, 6)]
        mk = b_mkt(idx_ch.get(d, 0))
        for c, x in T.items():
            o, h, l, cl, v, a, dd = x
            y = N.get(c)
            if not y or not cl or not o or not h or not l or not y[0] or not y[3]:
                continue
            pc = cl - (dd or 0)
            if not pc or pc <= 0:
                continue
            ch = (cl / pc - 1) * 100
            vs = [p[c][4] for p in prevs if c in p and p[c][4]]
            vr = v / (sum(vs) / len(vs)) if vs and v else None
            nh = (h / cl - 1) * 100
            gap = (y[0] / cl - 1) * 100
            oc = (y[3] / cl - 1) * 100
            hi = (y[1] / cl - 1) * 100 if y[1] else gap
            amp1 = ((y[1] - y[2]) / cl * 100) if y[1] and y[2] else None
            if a and a >= 1.5e8 and ch >= 1:
                add(ov, ov_keys(ch, nh, vr, mk), (gap, oc, hi))
            amps = [((p[c][1] - p[c][2]) / p[c][3] * 100) for p in prevs if c in p and p[c][1] and p[c][2] and p[c][3]]
            if amps and amp1 is not None and a and a >= 3e8:
                hfo = (y[1] / y[0] - 1) * 100 if y[1] else 0
                lfo = (y[2] / y[0] - 1) * 100 if y[2] else 0
                add(dt, dt_keys(statistics.mean(amps), a, ch), (amp1, hfo, lfo))
    r2 = lambda x: round(x, 2)
    OV = {k: [len(v), r2(sum(1 for g, _, _ in v if g > 0) / len(v)), r2(statistics.mean(g for g, _, _ in v)),
              r2(statistics.mean(o for _, o, _ in v)), r2(statistics.mean(h for _, _, h in v)), r2(sum(1 for _, _, h in v if h >= 2) / len(v))]
          for k, v in ov.items() if len(v) >= 8}
    DT = {k: [len(v), r2(statistics.mean(a for a, _, _ in v)), r2(sum(1 for a, _, _ in v if a >= 3) / len(v)),
              r2(statistics.mean(h for _, h, _ in v)), r2(statistics.mean(lo for _, _, lo in v))]
          for k, v in dt.items() if len(v) >= 8}
    allg = [t for k, v in ov.items() if "|" not in k for t in v]
    summ = {"days": len(seq), "from": seq[0] if seq else None, "to": seq[-1] if seq else None, "nov": len(allg),
            "ovUp": r2(sum(1 for g, _, _ in allg if g > 0) / len(allg)) if allg else None,
            "ovGap": r2(statistics.mean(g for g, _, _ in allg)) if allg else None}
    print("  bt ov keys", len(OV), "dt keys", len(DT), summ)
    try:
        icl = {}
        for row in index_rows:
            icl[md_to_ymd(row[0], t0)] = row[1]
        fc = pattern_stats(C, seq, icl)
    except Exception as e:  # noqa: BLE001
        print("  ! pattern", e)
        fc = None
    return {"ov": OV, "dt": DT, "sum": summ, "fc": fc}


def stars_from(stat, base_up):
    """用歷史勝率給星等：開高機率和平均開盤報酬都好才高。"""
    if not stat:
        return None
    n, up, gap, oc, hi, p2 = stat["v"]
    sc = (up - base_up) * 100 + gap * 8 + (p2 - 0.4) * 30 + min(n, 200) / 40
    return 5 if sc >= 22 else 4 if sc >= 12 else 3 if sc >= 4 else 2 if sc >= -4 else 1


# ---------------------------------------------------------------- 型態機率：現在的型態，歷史上之後 1/5/10/20 天怎麼走
HZ = (1, 5, 10, 20)
FC_MIN = 40


def _bk(v, cuts, names):
    for c, n in zip(cuts, names):
        if v < c:
            return n
    return names[-1]


def state_key(cl, vo, i):
    """cl、vo：某檔股票依日期排列的收盤、成交量（缺的是 None）；i：今天的位置。"""
    if i < 24:
        return None
    w = cl[i - 24:i + 1]
    if any(x is None or x <= 0 for x in w):
        return None
    ma20 = sum(cl[i - 19:i + 1]) / 20
    ma20p = sum(cl[i - 24:i - 4]) / 20
    r20 = (cl[i] / cl[i - 20] - 1) * 100
    g = l = 0.0
    for j in range(i - 13, i + 1):
        d = cl[j] - cl[j - 1]
        if d > 0:
            g += d
        else:
            l -= d
    rsi = 100 - 100 / (1 + g / l) if l else 100
    ch = (cl[i] / cl[i - 1] - 1) * 100
    vs = [x for x in vo[i - 5:i] if x]
    vr = vo[i] / (sum(vs) / len(vs)) if vs and vo[i] else 1
    r = _bk(r20, (-15, -5, 5, 15), ("A", "B", "C", "D", "E"))          # 近 20 日：大跌/跌/盤/漲/大漲
    m = ("U" if cl[i] > ma20 else "D") + ("u" if ma20 > ma20p else "d")  # 站上/跌破 20 日線、20 日線往上/往下
    s = _bk(rsi, (30, 50, 70), ("1", "2", "3", "4"))                   # RSI：超賣/偏弱/偏強/過熱
    q = _bk(ch, (-3, 3), ("d", "f", "u"))                               # 今天：大跌/普通/大漲
    v = _bk(vr, (1, 2), ("l", "n", "h"))                                # 量：縮/正常/爆量
    return [f"{r}|{m}|{s}|{q}|{v}", f"{r}|{m}|{s}|{q}", f"{r}|{m}|{s}", f"{r}|{m}", r]


def pattern_stats(C, seq, idxc=None):
    idxc = idxc or {}
    days = [d for d in seq if d in C]
    ic = [idxc.get(d) for d in days]
    codes = set()
    for d in days:
        codes.update(C[d].keys())
    acc = {}
    base = {h: [] for h in HZ}
    series = {}
    for c in codes:
        cl = [(C[d].get(c) or [None] * 7)[3] for d in days]
        vo = [(C[d].get(c) or [None] * 7)[4] for d in days]
        series[c] = (cl, vo)
        for i in range(24, len(days) - 1):
            ks = state_key(cl, vo, i)
            if not ks:
                continue
            for h in HZ:
                if i + h >= len(days) or not cl[i + h]:
                    continue
                ret = (cl[i + h] / cl[i] - 1) * 100
                ir = (ic[i + h] / ic[i] - 1) * 100 if ic[i] and ic[i + h] else 0.0
                base[h].append((ret, ret - ir))
                for k in ks:
                    acc.setdefault(k, {}).setdefault(h, []).append((ret, ret - ir))
    big = {1: 3, 5: 5, 10: 7, 20: 10}

    def st(a, h):
        """[次數, 上漲機率, 平均報酬%, 大漲機率, 大跌機率, 跑贏大盤機率, 平均贏大盤%]"""
        n = len(a)
        return [n, round(sum(1 for x, _ in a if x > 0) / n, 3), round(sum(x for x, _ in a) / n, 2),
                round(sum(1 for x, _ in a if x >= big[h]) / n, 3), round(sum(1 for x, _ in a if x <= -big[h]) / n, 3),
                round(sum(1 for _, e in a if e > 0) / n, 3), round(sum(e for _, e in a) / n, 2)]
    T = {k: {h: st(a, h) for h, a in hs.items() if len(a) >= 15} for k, hs in acc.items()}
    B = {h: st(a, h) for h, a in base.items() if a}
    S, rank = {}, []
    for c, (cl, vo) in series.items():
        i = len(days) - 1
        ks = state_key(cl, vo, i)
        if not ks:
            continue
        out = {}
        for h in HZ:
            for lv, k in enumerate(ks):
                v = (T.get(k) or {}).get(h)
                if v and v[0] >= FC_MIN:
                    out[h] = v + [4 - lv]
                    break
        if not out:
            continue
        S[c] = [ks[0]] + [out.get(h) for h in HZ]
        v5, v10 = out.get(5), out.get(10)
        if v5 and v10:
            edge = (v5[5] - 0.5) * 100 + v5[6] * 3 + (v10[5] - 0.5) * 50 + v10[6] * 1.5
            rank.append((edge, c, v5, v10))
    rank.sort(key=lambda x: -x[0])
    pick = lambda L: [[c, round(e, 1), v5, v10] for e, c, v5, v10 in L]
    print("  pattern keys", len(T), "stocks", len(S), "base", B)
    return {"base": B, "s": S, "up": pick([r for r in rank if r[2][5] >= 0.6 and r[2][6] > 0][:25]),
            "dn": pick([r for r in reversed(rank) if r[2][5] <= 0.4 and r[2][6] < 0][:15]), "days": len(days), "from": days[0] if days else None, "to": days[-1] if days else None}
