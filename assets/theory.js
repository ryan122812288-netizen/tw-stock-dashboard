/* 📚 投資理論會診＋理論成績單（ai/theory.py 每天算）＋ 📊 交易量檢查（盤中用即時量估全天）。
   每種理論先用 10 年資料考試：有用的才拿來做「1–3 個月」長期看法，沒用的照樣列出來，但標明沒通過。 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/alpha/theory.json';
let D=null,FU=null;const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const pull=()=>fetch(RAW+'?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>{if(j)D=j}).catch(()=>{});
const mk=c=>/^[A-Z^]/.test(c)?'us':'tw';const pc=(v,d=0)=>v==null||!isFinite(v)?'—':(v*100).toFixed(d)+'%';const pf=(v,d=1)=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(d)+'%';const sg=v=>v>0?'up':v<0?'dn':'';
window.THEORY=()=>D;
/* 一個理論在某市場考得怎樣：20 天、60 天取比較好的那個；資料不到 5 年的不下結論 */
function grade(m,k){const b=((D[m]||{}).bt||{})[k];if(!b)return{g:'na',t:'沒有歷史資料可考',h:null};const L=Object.entries(b);const yrs=Math.max(...L.map(([,x])=>x.yrs));if(yrs<6){const z=L.slice().sort((a,b)=>b[1].t-a[1].t)[0];return{g:'few',t:`🕒 資料才 ${yrs-1} 年多，還在補${z[1].g==='good'&&z[1].top>z[1].bot?'（目前看起來有用）':''}`,h:z[0],b:z[1]}};
  const g=L.filter(([,x])=>x.g==='good'&&x.top>x.bot).sort((a,b)=>b[1].t-a[1].t)[0];if(g)return{g:'good',t:'✅ 有用',h:g[0],b:g[1]};const i=L.find(([,x])=>x.g==='inv');if(i)return{g:'inv',t:'🔄 相反才對',h:i[0],b:i[1]};const lv=L.find(([,x])=>x.g==='good'&&x.top<=x.bot);if(lv)return{g:'weak',t:k==='lowv'?'⚠️ 比較穩，但平均沒有賺比較多':'⚠️ 比較常小贏，但平均沒有賺比較多',h:lv[0],b:lv[1]};const w=L.filter(([,x])=>x.g==='weak'&&x.ic>0)[0];if(w)return{g:'weak',t:'⚠️ 有一點點，不夠可靠',h:w[0],b:w[1]};const z=L.sort((a,b)=>Math.abs(b[1].ic)-Math.abs(a[1].ic))[0];return{g:'none',t:'❌ 沒用',h:z[0],b:z[1]}}
const view=s=>s>=.34?['偏多','up']:s<=-.34?['偏空','dn']:['中性',''];
/* 把數字翻成白話 */
function why(k,v,m){const [s,a,b]=v;const p=(x,d=0)=>x==null?'—':(x*100).toFixed(d)+'%';const top=x=>x==null?'—':x>=.5?'前 '+Math.max(1,Math.round((1-x)*100))+'%':'後 '+Math.max(1,Math.round(x*100))+'%';const rk=top((s+1)/2);
  switch(k){case'dow':return `近一個月高點${a>0?'墊高':a<0?'降低':'持平'}、低點${b>0?'墊高':b<0?'降低':'持平'}`;
  case'gran':return `股價在 60 日線${a>=0?'上':'下'}方 ${p(Math.abs(a),1)}，均線${b>0.002?'往上':b<-0.002?'往下':'走平'}`;
  case'stage':return s>0?'第 2 階段（上升）：站在往上的 150 日線之上':s<0?'第 4 階段（下跌）：在往下的 150 日線之下':a>=0?'第 1 或第 3 階段（打底或做頭）：150 日線還沒確定往上':'第 1 或第 3 階段：跌破 150 日線，但均線還沒往下';
  case'mine':return `8 個條件符合 ${a} 個`;case'mom':return `過去 12 個月（不算最近 1 個月）${pf(a*100,0)}，排全市場${rk}`;case'hi52':return `離一年高點 ${p(a,0)}，排全市場${rk}`;
  case'lowv':return `平常一天波動 ${p(a,1)}，${s>=.34?'算穩的':s<=-.34?'算很震盪的':'普通'}（穩定度排${rk}）`;case'turtle':return s>0?`最近一次訊號是突破 55 日新高`:s<0?`最近一次訊號是跌破 20 日低點`:'沒有訊號';
  case'rev':return `RSI ${Math.round(b)}，${s>=.34?'跌多了':s<=-.34?'漲多了':'沒有過熱或超跌'}`;case'wyck':return `近 50 天上漲日的量是下跌日的 ${a==null?'—':a.toFixed(2)} 倍（${a>1.2?'像有人在吸籌':a<.83?'像有人在出貨':'差不多'}）`;
  case'value':return `本益比便宜程度排${top(a)}、股價淨值比排${top(b)}`;case'grow':return `近 3 個月營收年增率排全市場${top(a)}`;case'cans':return `成長、接近新高、動能、投信買超加起來排${rk}`;case'buff':return `股東權益報酬率約 ${p(a)}、本益比 ${b==null?'—':b.toFixed(0)} 倍，綜合排${rk}`;case'green':return `本益比 ${b==null?'—':b.toFixed(0)} 倍、股東權益報酬率約 ${p(a)}，綜合排${rk}`;case'lynch':return `營收年增 ${p(a)}、本益比 ${b==null?'—':b.toFixed(0)} 倍，成長划算程度排${rk}`;case'neff':return `營收年增 ${p(a)}、殖利率 ${b==null?'—':b.toFixed(1)}%，排${rk}`;case'divy':return `殖利率 ${a==null?'—':a.toFixed(1)}%，排${rk}`;case'guru':return `${a||0} 位大師持有，押的比重加起來 ${b==null?0:b.toFixed(0)}%`;case'gnew':return s>=.34?'上一季大師買的比賣的多':s<=-.34?'上一季大師賣的比買的多':'上一季沒有明顯買賣';case'inst':return `近 20 天外資買超力道排${top(a)}、投信排${top(b)}`}return ''}
const btTxt=(m,k,G)=>G.b&&G.g!=='few'?`分數最高的 1/5，${G.h==='60'?'3 個月':'1 個月'}後平均${G.b.top>=0?'贏':'輸'}大盤 ${Math.abs(G.b.top).toFixed(1)}%、最低的 1/5 ${G.b.bot>=0?'贏':'輸'} ${Math.abs(G.b.bot).toFixed(1)}%；${G.b.yrs} 年裡 ${Math.round(G.b.pos*G.b.yrs)} 年方向對`:'';
/* 長期看法：綜合考試有過（t≥2、7 成以上的年份對）才下結論 */
function comb(m,h){const C=((D||{})[m]||{}).comb;const x=C&&C[h];return x&&x.t>=2&&x.pos>=.7&&x.ic>.02?x:null}
const qi=r=>Math.min(4,Math.floor(r*5));const QL=[['偏弱','dn'],['略弱','dn'],['普通',''],['略強','up'],['偏強','up']];
window.THLONG=c=>{const m=mk(c);const s=D&&D[m]&&D[m].s[c];if(!s||!comb(m,'60')||s.l[1]==null)return null;return QL[qi(s.l[1])]};
window.THROW=c=>{if(!D)return '';const m=mk(c);const s=D[m]&&D[m].s[c];if(!s)return '';const K=Object.keys(s.t);const cnt=L=>{let u=0,d=0;L.forEach(k=>{const x=s.t[k][0];if(x>=.34)u++;else if(x<=-.34)d++});return[u,d,L.length]};
  const C=comb(m,'60');if(C&&s.l[1]!=null){const i=qi(s.l[1]),g=K.filter(k=>grade(m,k).g==='good'),[u,d,n]=cnt(g);const q=C.q5[i],all=C.q5.reduce((a,x)=>a+x[0],0)/5;
    return `<b class="${QL[i][1]}" style="font-size:17px">${QL[i][0]}</b>：考試通過的 ${n} 種理論，${u} 種看多、${d} 種看空；全部理論依成績加權後，排在全市場${s.l[1]>=.5?'前 '+Math.max(1,Math.round((1-s.l[1])*100)):'後 '+Math.max(1,Math.round(s.l[1]*100))}%。過去排在這一級的，3 個月後贏過大盤的有 <b>${pc(q[0])}</b>（全部平均 ${pc(all)}），平均${q[1]>=0?'贏':'輸'}大盤 ${Math.abs(q[1]).toFixed(1)}%。<span class="s">下面 📚 有每一種理論的看法。</span>`}
  const [u,d,n]=cnt(K);return `${n} 種理論裡 <b class="up">${u} 種看多</b>、<b class="dn">${d} 種看空</b>。<span class="s">但這些理論用 10 年資料考試，在${m==='us'?'美股':'這裡'}都沒有通過，所以只當參考、不下結論。</span>`};

/* ---- 📊 交易量 ---- */
const CV=[[0,.02],[15,.13],[30,.21],[60,.34],[120,.53],[180,.68],[240,.83],[265,.92],[270,1]];
const fr=m=>{if(m>=270)return 1;for(let i=0;i<CV.length-1;i++){const[a,x]=CV[i],[b,y]=CV[i+1];if(m>=a&&m<=b)return x+(y-x)*(m-a)/(b-a)}return .02};
function series(c){let r;try{r=window.AIROWS&&AIROWS(c)}catch(e){}if(!r||r.length<26)return null;r=r.filter(x=>x[4]>0);let est=0,early=0;const L=r.slice();const m=mk(c);
  if(m==='us'){const S=window.USLIVE,q=S&&S.q&&S.q[c],I=S&&S.intra||{};if(q&&q[0]&&q[5]&&S.day){const f=I.phase==='盤中'?Math.max(.03,I.frac||1):1;if(I.phase!=='盤前'){const z=[S.day,q[2]||q[0],q[3]||q[0],q[4]||q[0],q[0],q[5]/f];const last=String(L[L.length-1][0]);const same=last===S.day||last===S.day.slice(5)||last===S.day.slice(5).replace('-','/');if(same)L[L.length-1]=z;else if(I.phase==='盤中'||I.phase==='盤後')L.push(z);if(I.phase==='盤中'){est=1;early=f<.12}}}}
  else{const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(q&&q.p&&q.v){const t=(q.t||(window.TWLIVE||{}).t||'').slice(-8);const h=String(((window.TWLIVE.q||{})[c]||{}).tm||(window.TWLIVE.t||'').slice(11,16)).split(':');const mi=(+h[0]-9)*60+ +h[1];const f=fr(mi);const md=TWLIVE.t.slice(5,10).replace('-','/');const z=[md,q.o||q.p,q.h||q.p,q.l||q.p,q.p,q.v/f];if(L[L.length-1][0]===md)L[L.length-1]=z;else L.push(z);if(f<1){est=1;early=mi<20}}}
  return{L,est,early}}
function rvOf(L){const n=L.length;const a=L.slice(n-21,n-1).reduce((s,x)=>s+(x[5]||0),0)/20;return a>0?{rv:(L[n-1][5]||0)/a,a}:null}
/* 今天整個市場的量（中位數），分得出「大家都量縮」還是「只有這檔」 */
let MV={};function mktVol(m){const k=Math.floor(Date.now()/3e5);if(MV[m]&&MV[m].k===k)return MV[m].v;const S=D&&D[m]&&Object.keys(D[m].s);if(!S)return null;const st=Math.max(1,Math.floor(S.length/150));const a=[];for(let i=0;i<S.length;i+=st){const s=series(S[i]);const x=s&&rvOf(s.L);if(x&&x.rv>0)a.push(x.rv)}a.sort((x,y)=>x-y);const v=a.length>30?a[a.length>>1]:null;if(v!=null)MV[m]={k,v};return v}
const KN={shr:'量縮',nor:'量正常',inc:'量增',bst:'爆量'};const DN={up:'上漲',dn:'下跌',fl:'平盤附近'};
window.VOLCHK=c=>{if(/^\^/.test(c))return null;const m=mk(c),s=series(c);if(!s)return null;const L=s.L,n=L.length,x=rvOf(L);if(!x)return null;const u=m==='us';const ch=(L[n-1][4]/L[n-2][4]-1)*100;const rv=x.rv;
  if(!(rv>0))return null;
  const k=rv<.7?'shr':rv<1.5?'nor':rv<2.5?'inc':'bst',d=ch>=2?'up':ch<=-2?'dn':'fl';
  const v5=L.slice(n-5).reduce((a,z)=>a+(z[5]||0),0)/5/(L.slice(n-25,n-5).reduce((a,z)=>a+(z[5]||0),0)/20||1),r5=(L[n-1][4]/L[n-6][4]-1)*100;
  const mv=mktVol(m);const lock=!u&&Math.abs(ch)>=9.3;const V=D&&D[m]&&D[m].vol||{};const base=(h=>{let a=0,b=0;['up','dn','fl'].forEach(i=>Object.keys(KN).forEach(j=>{const z=V[i+'_'+j];if(z){a+=z.n*z[h][0];b+=z.n}}));return b?a/b:null})('5');
  const o=[];let flag=0,short='';const amt=x.a*(u?L[n-1][4]:L[n-1][4]*1000)/1e8;
  o.push(`${s.est?'照現在的速度，全天量大約是':'最新一天的量是'}平常（前 20 天平均）的 <b>${rv.toFixed(rv<10?1:0)} 倍</b>：<b>${KN[k]}</b>${k==='nor'?'，在正常範圍':''}${s.early?'（剛開盤，估得不準）':''}。`);
  if(mv!=null&&mv<.7&&k==='shr')o.push(`整個市場都量縮（一般股票只有平常的 ${mv.toFixed(1)} 倍，${rv<mv*.6?'但這檔縮得更多':'不是這檔自己的問題'}）。`);else if(mv!=null&&mv>=1.5&&rv>1.2)o.push(`今天整個市場量都放大（一般股票 ${mv.toFixed(1)} 倍）。`);
  if(lock)o.push(`${ch>0?'漲':'跌'}停鎖住時買賣不到，量少是正常的，不能當量縮看。`);
  else if(d==='up'&&k==='shr'){flag=1;short='量縮上漲，追價的人少';o.push('⚠️ <b>量縮上漲</b>：漲了但跟進買的人少，先不要太相信，等補量再看。')}
  else if(d==='up'&&k==='bst'){flag=1;short=`爆量上漲（${rv.toFixed(1)} 倍）`;o.push('爆量上漲：很多人買，但也可能是短線最熱的時候，看隔天能不能守住今天的低點。')}
  else if(d==='up'&&k==='inc')o.push('✅ 價漲量增，是比較健康的上漲。');
  else if(d==='dn'&&(k==='inc'||k==='bst')){flag=1;short=`下跌放量（${rv.toFixed(1)} 倍）`;o.push('⚠️ 下跌還放量，代表有人急著賣。')}
  else if(d==='dn'&&k==='shr')o.push('量縮下跌：賣壓不算重。');
  if(!lock&&r5>=5&&v5<.8){if(!flag){flag=1;short='這 5 天漲了但量變少'}o.push(`這 5 天漲 ${r5.toFixed(1)}%，但量只有之前的 ${v5.toFixed(1)} 倍，漲勢缺人跟。`)}
  const z=!lock&&V[d+'_'+k];if(z&&d!=='fl'&&base)o.push(`<span class="s">過去 10 年「${KN[k]}${DN[d]}」${z.n.toLocaleString()} 次，5 天後贏過大盤的有 ${pc(z['5'][0],1)}（平常 ${pc(base,1)}），差別${Math.abs(z['5'][0]-base)<.015?'很小':'不大'}，所以量只當提醒，不能單獨決定。</span>`);
  if(amt<(u?.2:.5)){flag=1;short=short||'成交太少';o.push(`⚠️ 平常一天只成交約 ${u?'$'+(amt*100).toFixed(0)+' 百萬':amt.toFixed(1)+' 億'}，量太少，容易買賣不到好價錢，技術分析也比較不準。`)}
  return{html:o.join(''),flag,short,rv,k,d}};

/* ---- 個股頁：理論會診 ---- */
const st=document.createElement('style');st.textContent=`.thB{margin:12px 0;padding:10px 14px;border:2px solid #7c3aed;border-radius:12px}.thR{padding:7px 0;border-bottom:1px solid var(--soft,#ddd);font-size:14.5px;line-height:1.5}.thR .v{display:inline-block;border:1.5px solid currentColor;border-radius:5px;padding:0 7px;font-weight:700;font-size:13px;margin-left:6px}.thB summary{cursor:pointer;font-weight:700;padding:6px 0}`;document.head.appendChild(st);
function card(c){const m=mk(c),s=D&&D[m]&&D[m].s[c];if(!s)return '';const O={good:0,weak:1,few:2,inv:3,none:4,na:5};const K=Object.keys(s.t).map(k=>({k,G:grade(m,k)})).sort((a,b)=>O[a.G.g]-O[b.G.g]);
  const line=({k,G})=>{const v=view(s.t[k][0]*(1));return `<div class="thR"><b>${esc(D.names[k][0])}</b><span class="v ${v[1]}">${v[0]}</span> <span class="s">${G.t}</span><div>${why(k,s.t[k],m)}</div></div>`};
  const a=K.filter(x=>x.G.g==='good'),b=K.filter(x=>x.G.g!=='good');
  return `<div class="thB" data-c="${esc(c)}"><b style="font-size:17px">📚 投資理論會診</b> <span class="s">${esc(D[m].asof)} 收盤資料，看的是 1–3 個月，不是明天</span>
  ${a.length?`<div class="s" style="margin-top:4px">這 ${a.length} 種在${m==='us'?'美股':'台股'} 10 年考試有通過，長期看法只聽它們多一點：</div>${a.map(line).join('')}<details><summary>另外 ${b.length} 種（考試沒通過或資料還不夠）</summary>${b.map(line).join('')}</details>`:`<div class="s" style="margin-top:4px">⚠️ 這些理論在美股 10 年考試都沒通過，照樣列給你看，但不要只靠它們。</div>${b.map(line).join('')}${fund(c)}`}</div>`}
/* 美股公司體質：只有現在的數字，沒辦法拿歷史考試 */
function fund(c){const f=FU&&FU[c];if(!f||!f.why||f.cls!=='stocks')return '';const v=f.ni4<0?['虧錢','dn']:f.rev_g>=15?['賺錢、成長快','up']:f.rev_g<0?['賺錢但營收衰退','dn']:['賺錢、成長普通',''];return `<div class="thR"><b>🏢 公司體質</b><span class="v ${v[1]}">${v[0]}</span> <span class="s">只有最近的財報，沒有歷史可以考試</span><div>${esc(f.why)}</div></div>`}
function apply(){const b=document.querySelector('.qv-wrap.on .qv-body');if(!b||!D)return;const h=b.querySelector('.qv-head h3 .mute,h3 .mute');const c=h&&h.textContent.trim();if(!c)return;const V=b.querySelector('.verdict');if(!V)return;const o=b.querySelector('.thB');const x=card(c);if(!x){if(o)o.remove();return}if(o&&o._h===x&&o.dataset.c===c)return;const t=document.createElement('div');t.innerHTML=x;const n=t.firstElementChild;n._h=x;if(o){const d=o.querySelector('details'),e=n.querySelector('details');if(d&&e&&o.dataset.c===c)e.open=d.open;o.replaceWith(n)}else V.after(n)}
let tm=null;new MutationObserver(()=>{clearTimeout(tm);tm=setTimeout(apply,600)}).observe(document.body,{childList:true,subtree:true});

/* ---- 首頁區塊：理論成績單 ---- */
function sec(m){const M=D&&D[m];if(!M)return '';const u=m==='us';const O={good:0,weak:1,few:2,inv:3,none:4,na:5};const K=Object.keys(D.names).filter(k=>M.bt[k]).map(k=>({k,G:grade(m,k)})).sort((a,b)=>O[a.G.g]-O[b.G.g]||(b.G.b?b.G.b.ic:0)-(a.G.b?a.G.b.ic:0));const g=K.filter(x=>x.G.g==='good');const C=comb(m,'60');
  const nm=(c,s)=>`<button class="nm-btn" data-oq="${esc(c)}" style="font-weight:800">${esc(String(s.n).replace(/,? (Inc|Corp|Company).*$/,''))} <span style="opacity:.65">${esc(c)}</span></button>`;
  const L=C?Object.entries(M.s).filter(([,s])=>s.l[1]!=null).sort((a,b)=>b[1].l[1]-a[1].l[1]):[];const li=([c,s])=>{const w=g.map(x=>[x.k,s.t[x.k]]).filter(x=>x[1]);const up=w.filter(x=>x[1][0]>=.34).map(x=>D.names[x[0]][0].split('（')[0]),dn=w.filter(x=>x[1][0]<=-.34).map(x=>D.names[x[0]][0].split('（')[0]);const v=window.VOLCHK&&VOLCHK(c);return `<div class="thR">${nm(c,s)}<div class="s">${up.length?'看多：'+up.join('、'):''}${up.length&&dn.length?'；':''}${dn.length?'看空：'+dn.join('、'):''}${v&&v.flag?'　📊 '+esc(v.short):''}</div></div>`};
  const W=M.vol||{};const vr=(k,t)=>{const z=W[k];return z?`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td style="padding:4px 0">${t}</td><td style="text-align:right">${pc(z['5'][0],1)}</td><td style="text-align:right" class="${sg(z['5'][1])}">${pf(z['5'][1],2)}</td><td style="text-align:right" class="${sg(z['20'][1])}">${pf(z['20'][1],2)}</td></tr>`:''};
  return `<section class="band sep nwS" id="${m}Theory" data-jump="📚 投資理論" style="border-color:#7c3aed"><h2 style="margin:0">📚 投資理論大考試：哪些真的有用（${u?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0">把 ${K.length} 種常見理論寫成固定規則，用約 10 年資料、${M.n} 檔股票考試，${u?'':'也包含巴菲特、彼得林區等大師的選股公式，'}看 1 個月和 3 個月後有沒有贏過大盤。資料到 ${esc(M.asof)}。</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14.5px;line-height:1.65">${C?`<b>${K.length} 種裡有 ${g.length} 種通過</b>：${g.map(x=>esc(D.names[x.k][0].split('（')[0])).join('、')}。<br>把全部理論依成績加權合起來，準的多聽、不準的少聽（每一年只用那年以前的成績決定權重）：排最前面 1/5 的股票，3 個月後贏過大盤的有 <b>${pc(C.q5[4][0])}</b>、平均${C.q5[4][1]>=0?'贏':'輸'} ${Math.abs(C.q5[4][1]).toFixed(1)}%；最後 1/5 只有 <b>${pc(C.q5[0][0])}</b>、平均${C.q5[0][1]>=0?'贏':'輸'} ${Math.abs(C.q5[0][1]).toFixed(1)}%。${C.yrs} 年裡 ${Math.round(C.pos*C.yrs)} 年方向是對的。<br><span class="s">贏過大盤的比例不到一半是正常的：少數飆股會把平均拉高，大部分股票本來就輸平均。所以它比較會「避開差的」，不是保證挑中飆股。</span>`:`<b>${K.length} 種全部沒有通過。</b>${u?'美股太多人在研究，這些公開的理論早就被用光了，照著做跟丟硬幣差不多。':''}所以美股不給長期強弱結論，要看的是公司賺不賺錢、消息和風險控制。`}</div>
  ${K.map(({k,G})=>`<div class="thR"><b>${esc(D.names[k][0])}</b> <b>${G.t}</b><div class="s">看什麼：${esc(D.names[k][1])}。${btTxt(m,k,G)}</div></div>`).join('')}
  ${C?`<details open style="margin-top:8px"><summary style="cursor:pointer;font-weight:700">👀 3 個月看法最強的 12 檔</summary>${L.slice(0,12).map(li).join('')}</details><details style="margin-top:8px"><summary style="cursor:pointer;font-weight:700">⚠️ 3 個月看法最弱的 12 檔</summary>${L.slice(-12).reverse().map(li).join('')}</details>`:''}
  ${masters(M,nm)}
  <h3 style="margin:14px 0 4px;font-size:16px">📊 量縮上漲真的比較不準嗎？</h3>
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="opacity:.75"><th style="text-align:left">情況</th><th style="text-align:right">5 天後贏大盤的比例</th><th style="text-align:right">5 天平均</th><th style="text-align:right">20 天平均</th></tr></thead><tbody>${vr('up5_shr','5 天漲超過 5%，量變少')}${vr('up5_nor','5 天漲超過 5%，量正常')}${vr('up5_inc','5 天漲超過 5%，量放大')}${vr('up_shr','單日漲 2% 以上，量縮')}${vr('up_inc','單日漲 2% 以上，量增')}${vr('dn_inc','單日跌 2% 以上，量增')}${vr('dn_shr','單日跌 2% 以上，量縮')}${vr('brk_shr','創 60 日新高，量少')}${vr('brk_inc','創 60 日新高，量大')}</tbody></table></div>
  <p class="s" style="margin:6px 0 0">報酬都是「比大盤多或少」。${volSay(W,u)}</p>
  <p class="s" style="margin:6px 0 0">⚠️ 考試用的是「現在還在、而且成交量大」的股票，已經下市或沒落的不在裡面，所以成績會比真實情況好看一些；也還沒扣手續費和稅。不是買賣建議。</p></section>`}
/* 同時符合好幾位大師選股公式的台股（抱長期的研究名單） */
function masters(M,nm){const K=[['buff','巴菲特'],['green','葛林布雷特'],['lynch','彼得林區'],['neff','聶夫']].filter(([k])=>M.bt[k]);if(K.length<3)return '';
  const L=Object.entries(M.s).map(([c,s])=>({c,s,h:K.filter(([k])=>s.t[k]&&s.t[k][0]>=.34),v:K.reduce((a,[k])=>a+((s.t[k]||[0])[0]||0),0)})).filter(x=>x.h.length===K.length&&!(x.s.l[1]!=null&&x.s.l[1]<.4)&&!(x.s.t.stage&&x.s.t.stage[0]<0)).sort((a,b)=>b.v-a.v).slice(0,12);if(!L.length)return '';
  return `<details open style="margin-top:8px"><summary style="cursor:pointer;font-weight:700">🧙 同時符合 ${K.length} 位大師選股公式的台股</summary><p class="s" style="margin:4px 0">便宜、會賺錢、有成長三個都要，而且不在長期下跌裡。適合拿來研究要不要抱長期。${(()=>{const g=K.filter(([k])=>grade('tw',k).g==='good').map(x=>x[1]);return g.length?`單獨考試時，${g.join('、')}的公式有通過，`+(g.length<K.length?`${K.filter(x=>!g.includes(x[1])).map(x=>x[1]).join('、')}的沒有；`:'')+'四個一起符合沒有另外考過，先當研究名單。':'先當研究名單。'})()}⚠️ 本益比很低有時是因為景氣在最高點，要看獲利能不能維持。</p>${L.map(({c,s})=>{const b=s.t.buff,l=s.t.lynch;return `<div class="thR">${nm(c,s)}<div class="s">股東權益報酬率約 ${pc(b[1])}、本益比 ${(+b[2]).toFixed(0)} 倍、近 3 個月營收年增 ${pc(l[1])}</div></div>`}).join('')}</details>`}
function volSay(W,u){const a=W.up5_shr,b=W.up5_inc;if(!a||!b)return '';const d=b['5'][1]-a['5'][1];return d>.1?`你的感覺是對的：漲的時候量變少，後面表現比量放大的差（5 天差 ${d.toFixed(2)}%），但差距很小，所以只當提醒。`:`在${u?'美股':'台股'}看不出「量縮上漲比較差」，差距只有 ${d.toFixed(2)}%，所以只當提醒。`}
function mount(){if(!D)return;[['us','usView'],['tw','twView']].forEach(([m,v])=>{const V=document.getElementById(v);if(!V)return;if((location.hash==='#us')!==(m==='us')&&document.getElementById(m+'Theory'))return;let h='';try{h=sec(m)}catch(e){console.warn('theory',e)}if(!h)return;const o=document.getElementById(m+'Theory');if(o&&o._h===h)return;const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;if(o){const p=[...o.querySelectorAll('details')].map(d=>d.open);[...n.querySelectorAll('details')].forEach((d,i)=>{if(p[i]!=null)d.open=p[i]});o.replaceWith(n)}else V.appendChild(n)})}
fetch(RAW.replace('alpha/theory.json','ipath/us_fund.json')+'?t='+Math.floor(Date.now()/36e5)).then(r=>r.ok?r.json():null).then(j=>{FU=j&&j.s;apply()}).catch(()=>{});
pull().then(()=>{mount();apply()});[6000,14000].forEach(t=>setTimeout(mount,t));setInterval(()=>pull().then(mount),30*6e4);setInterval(()=>{if(!document.hidden&&!document.querySelector('.qv-wrap.on'))mount()},3e5);window.addEventListener('hashchange',()=>setTimeout(mount,900));
})();
