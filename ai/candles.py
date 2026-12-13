"""逐根 K 棒型態辨識，並用全市場歷史「學」每種型態之後的真實表現。
規則要跟 ai/ai.js 裡的 candleTags() 一樣。"""
import math


def tags(R, i):
    """R: [[md,o,h,l,c,v],...]，回傳第 i 根的型態代碼"""
    if i < 1:
        return []
    md, o, h, l, c, v = R[i][:6]
    po, ph, pl, pc = R[i - 1][1], R[i - 1][2], R[i - 1][3], R[i - 1][4]
    rng = max(h - l, 1e-9)
    body = abs(c - o)
    up_sh, lo_sh = h - max(o, c), min(o, c) - l
    bodies = [abs(R[j][4] - R[j][1]) for j in range(max(0, i - 10), i)]
    ab = sum(bodies) / len(bodies) if bodies else body
    vols = [R[j][5] for j in range(max(0, i - 20), i)]
    av = sum(vols) / len(vols) if vols else v
    r5 = c / R[max(0, i - 5)][4] - 1
    out = []
    if body / rng <= 0.1:
        out.append("doji")
    elif c > o and body / rng >= 0.6 and body >= 1.2 * ab:
        out.append("bigUp")
    elif c < o and body / rng >= 0.6 and body >= 1.2 * ab:
        out.append("bigDn")
    if lo_sh >= 2 * max(body, rng * 0.05) and up_sh <= max(body, rng * 0.1):
        out.append("hammer" if r5 < 0 else "hangman")
    if up_sh >= 2 * max(body, rng * 0.05) and lo_sh <= max(body, rng * 0.1):
        out.append("shoot" if r5 > 0 else "invHammer")
    if pc < po and c > o and c >= po and o <= pc:
        out.append("bullEng")
    if pc > po and c < o and c <= po and o >= pc:
        out.append("bearEng")
    pb = abs(pc - po)
    if pb > 1.2 * ab and body < pb * 0.5 and max(o, c) <= max(po, pc) and min(o, c) >= min(po, pc):
        out.append("haramiUp" if pc < po else "haramiDn")
    if l > ph:
        out.append("gapUp")
    if h < pl:
        out.append("gapDn")
    if av and v >= 2 * av:
        out.append("volBurst")
    if av and v <= 0.5 * av:
        out.append("volDry")
    if i >= 20:
        m20 = sum(R[j][4] for j in range(i - 19, i + 1)) / 20
        m20p = sum(R[j][4] for j in range(i - 20, i)) / 20
        if pc < m20p and c > m20:
            out.append("upMA20")
        if pc > m20p and c < m20:
            out.append("dnMA20")
        hh = max(R[j][2] for j in range(i - 20, i))
        ll = min(R[j][3] for j in range(i - 20, i))
        if c > hh:
            out.append("hi20")
        if c < ll:
            out.append("lo20")
    if i >= 2:
        a, b = R[i - 2], R[i - 1]
        ab_, bb = abs(a[4] - a[1]), abs(b[4] - b[1])
        if a[4] < a[1] and ab_ > 1.2 * ab and bb < 0.4 * ab_ and c > o and c > (a[1] + a[4]) / 2:
            out.append("mornStar")
        if a[4] > a[1] and ab_ > 1.2 * ab and bb < 0.4 * ab_ and c < o and c < (a[1] + a[4]) / 2:
            out.append("eveStar")
        if all(R[j][4] > R[j][1] and abs(R[j][4] - R[j][1]) / max(R[j][2] - R[j][3], 1e-9) >= 0.5 for j in (i - 2, i - 1, i)) and a[4] < b[4] < c:
            out.append("3white")
        if all(R[j][4] < R[j][1] and abs(R[j][4] - R[j][1]) / max(R[j][2] - R[j][3], 1e-9) >= 0.5 for j in (i - 2, i - 1, i)) and a[4] > b[4] > c:
            out.append("3black")
    return out


def learn(K, ix_by_md):
    """全市場每根 K 棒的型態 → 之後 1、3、5 天的真實漲跌（原始 + 扣掉大盤）"""
    acc = {}
    for code, R in K.items():
        n = len(R)
        for i in range(1, n - 1):
            tg = tags(R, i)
            if not tg:
                continue
            c = R[i][4]
            ixc = ix_by_md.get(R[i][0])
            for h in (1, 3, 5):
                if i + h >= n:
                    continue
                r = math.log(R[i + h][4] / c)
                ixh = ix_by_md.get(R[i + h][0])
                x = r - math.log(ixh / ixc) if ixc and ixh else None
                for t in tg:
                    a = acc.setdefault(t, {1: [], 3: [], 5: []})
                    a[h].append((r, x))
    out = {}
    for t, a in acc.items():
        row = {}
        for h, L in a.items():
            if len(L) < 30:
                continue
            xs = [z[1] for z in L if z[1] is not None]
            row[h] = [len(L), round(sum(1 for z in L if z[0] > 0) / len(L), 3), round((math.exp(sum(z[0] for z in L) / len(L)) - 1) * 100, 2),
                      round(sum(1 for z in xs if z > 0) / len(xs), 3) if xs else None, round((math.exp(sum(xs) / len(xs)) - 1) * 100, 2) if xs else None]
        if row:
            out[t] = row
    return out
