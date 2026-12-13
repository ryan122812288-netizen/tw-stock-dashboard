"""爆發候選：用全市場日 K 學「接下來 3 天累計漲 8% 以上」的機率。
回測（只用當時已知資料）：模型前 20 檔 3 天內暴漲機率約 42%（全體約 12%），但暴跌機率也約 37%——它抓的是「快要大動」，不是保證往上。
所以網站和推播的用法是：收盤後列候選，盤中真的帶量往上發動才提醒。
用法：python3 surge.py <repo> <輸出 surge.json>
"""
import json, os, sys, glob, numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
repo, dst = sys.argv[1], sys.argv[2]
fs=sorted(glob.glob(os.path.join(repo,"data","kcache","*.json")));days=[os.path.basename(f)[:8] for f in fs]
TH=sorted(json.load(open(os.path.join(repo,"data","taiex_hist.json"))));pos={d:i for i,d in enumerate(TH)}
segs,cur=[],[]
for f,d in zip(fs,days):
    if cur and not (pos.get(d,0)-pos.get(cur[-1][1],-9)==1): segs.append(cur);cur=[]
    cur.append((f,d))
segs.append(cur);segs=[g for g in segs if len(g)>=40]
PAD=30;F_,D_,pm=[],[],[]
for i,g in enumerate(segs):
    if i: F_+=[None]*PAD;D_+=[""]*PAD;pm+=[True]*PAD
    F_+=[x[0] for x in g];D_+=[x[1] for x in g];pm+=[False]*len(g)
pm=np.array(pm);raw=[json.load(open(f)) if f else {} for f in F_]
codes=sorted(set().union(*[set(r) for r in raw]));ci={c:i for i,c in enumerate(codes)};T,N=len(raw),len(codes)
O,H,L,C,V,A=(np.full((T,N),np.nan) for _ in range(6))
for t,r in enumerate(raw):
    for c,x in r.items():
        j=ci[c];O[t,j],H[t,j],L[t,j],C[t,j],V[t,j]=x[0],x[1],x[2],x[3],x[4];A[t,j]=x[6] if len(x)>6 and x[6] is not None else np.nan
def roll(x,n,f):
    o=np.full_like(x,np.nan)
    for t in range(n-1,len(x)):
        with np.errstate(all="ignore"): o[t]=f(x[t-n+1:t+1],axis=0)
    return o
with np.errstate(all="ignore"):
    pc=np.vstack([np.full((1,N),np.nan),C[:-1]]);r1=C/pc-1
    F={}
    for k in (1,3,5,10,20): F[f"r{k}"]=np.vstack([np.full((k,N),np.nan),C[k:]/C[:-k]-1])
    ma20=roll(C,20,np.nanmean);sd20=roll(C,20,np.nanstd)
    F["bbw"]=sd20/ma20; F["bbw_rel"]=F["bbw"]/roll(F["bbw"],40,np.nanmean)
    F["ma20d"]=C/ma20-1; F["ma5d"]=C/roll(C,5,np.nanmean)-1
    v20=roll(V,20,np.nanmean);F["vr1"]=V/(v20+1e-9);F["vr5"]=roll(V,5,np.nanmean)/(v20+1e-9);F["vdry"]=roll(V,5,np.nanmean)/(roll(V,40,np.nanmean)+1e-9)
    F["amt"]=np.log(roll(A,20,np.nanmean)+1e-3);F["price"]=np.log(C)
    F["hi60"]=C/roll(H,60,np.nanmax)-1;F["hi20"]=C/roll(H,20,np.nanmax)-1;F["lo20"]=C/roll(L,20,np.nanmin)-1
    F["rng5"]=(roll(H,5,np.nanmax)-roll(L,5,np.nanmin))/C
    rng=H-L+1e-9;F["body"]=(C-O)/rng;F["ush"]=(H-np.maximum(O,C))/rng;F["lsh"]=(np.minimum(O,C)-L)/rng;F["closehi"]=C/H-1
    F["gap"]=O/pc-1
    F["upstreak"]=roll((r1>0).astype(float),5,np.nansum)
    F["surge20"]=roll((r1>=0.07).astype(float),20,np.nansum)
    F["vol20"]=roll(np.log(C/pc),20,np.nanstd)
    # label: any day in next 3 with close/prevclose >= 7%
    fut=np.stack([np.vstack([r1[k:],np.full((k,N),np.nan)]) for k in (1,2,3)],0)
    Y=(np.nanmax(fut,0)>=0.07).astype(float);Y[np.isnan(fut).all(0)]=np.nan
bad_f=np.array([pm[max(0,t-45):t+1].any() for t in range(T)]);bad_y=np.array([pm[t:min(T,t+4)].any() for t in range(T)])
for k in F: F[k][bad_f]=np.nan
Y[bad_y]=np.nan
FN=list(F);X=np.stack([F[k] for k in FN],-1)
liq=F["amt"]>np.log(0.1)
valid=lambda t:liq[t]&np.isfinite(X[t]).all(1)&np.isfinite(Y[t])

import time
t0 = time.time()
with np.errstate(all="ignore"):
    R3 = np.vstack([C[3:] / C[:-3] - 1, np.full((3, N), np.nan)])
    futd = np.nanmin(fut, 0)
    Ydn = (futd <= -0.07).astype(float)
    Yd = (R3 >= 0.08).astype(float)
last = T - 1
tr = [s for s in range(45, last - 3) if valid(s).sum() > 300][-150:]
# 回測：最近 40 個測試日、每 2 天一次
stats = []
for t in [s for s in range(70, last - 3) if valid(s).sum() > 300][-40:][::2]:
    trr = [s for s in range(45, t - 3) if valid(s).sum() > 300][-150:]
    if len(trr) < 20:
        continue
    Xtr = np.concatenate([X[s][valid(s) & np.isfinite(R3[s])] for s in trr]); ytr = np.concatenate([Yd[s][valid(s) & np.isfinite(R3[s])] for s in trr])
    m = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200, class_weight="balanced")
    m.fit(Xtr, ytr)
    mk = valid(t) & np.isfinite(R3[t])
    if mk.sum() < 100:
        continue
    p = m.predict_proba(X[t][mk])[:, 1]; o = np.argsort(-p)[:20]
    stats.append((Y[t][mk][o].mean(), Y[t][mk].mean(), Yd[t][mk][o].mean(), Yd[t][mk].mean(), (R3[t][mk][o] > 0).mean(), Ydn[t][mk][o].mean(), Ydn[t][mk].mean(), R3[t][mk][o].mean(), R3[t][mk].mean()))
S = np.array(stats) if stats else np.zeros((1, 9))
Xtr = np.concatenate([X[s][valid(s) & np.isfinite(R3[s])] for s in tr]); ytr = np.concatenate([Yd[s][valid(s) & np.isfinite(R3[s])] for s in tr])
m = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200, class_weight="balanced")
m.fit(Xtr, ytr)
mk = liq[last] & np.isfinite(X[last]).all(1) & np.array([not c.startswith("00") for c in codes])
idx = np.where(mk)[0]
p = m.predict_proba(X[last][mk])[:, 1]
order = np.argsort(-p)
names = {}
for r in raw[::-1]:
    for c, x in r.items():
        if c not in names and len(x) > 5:
            names[c] = x[5]
top = []
for k in order[:40]:
    j = idx[k]; c = codes[j]
    top.append({"c": c, "n": names.get(c, c), "p": round(float(p[k]), 3), "close": float(C[last, j]), "hi20": float(np.nanmax(H[last - 19:last + 1, j])),
                "vr": round(float(F["vr1"][last, j]), 2), "r5": round(float(F["r5"][last, j]) * 100, 1), "bbw": round(float(F["bbw_rel"][last, j]), 2),
                "surged20": int(F["surge20"][last, j]), "kind": ("反彈" if F["r5"][last, j] < -0.12 else "突破" if C[last, j] >= 0.97 * np.nanmax(H[last - 19:last + 1, j]) else "蓄勢"), "trig": round(float(C[last, j]) * 1.03, 2)})
out = {"built": time.strftime("%Y-%m-%d %H:%M"), "asof": D_[last], "bt": {"n": len(stats), "surge_top": round(float(S[:, 0].mean()), 3), "surge_all": round(float(S[:, 1].mean()), 3),
       "up8_top": round(float(S[:, 2].mean()), 3), "up8_all": round(float(S[:, 3].mean()), 3), "upratio": round(float(S[:, 4].mean()), 3),
       "crash_top": round(float(S[:, 5].mean()), 3), "crash_all": round(float(S[:, 6].mean()), 3), "ret_top": round(float(S[:, 7].mean()) * 100, 2), "ret_all": round(float(S[:, 8].mean()) * 100, 2)},
       "p": {codes[idx[k]]: round(float(p[k]), 3) for k in order[:400]}, "top": top}
with open(dst, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("surge ok", out["bt"], len(top), f"{time.time() - t0:.0f}s")
