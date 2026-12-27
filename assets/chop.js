/* 🔥 熱門震盪股：成交量大、盤中「一下上去一下下來」來回很多次的股票（來回當沖候選）。資料：ai/chop.py（每天台股、美股收盤後重算） */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ipath/chop.json';
let CH=null,ld=null;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);
const pf=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(2)+'%';
function load(){return ld||(ld=fetch(RAW+'?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>CH=j).catch(()=>null))}
function live(m,c){try{if(m==='us'){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];if(!q)return null;return{p:q[6]&&!/盤中/.test((USLIVE.intra||{}).phase||'')?q[6]:q[0],ch:q[6]&&!/盤中/.test((USLIVE.intra||{}).phase||'')?(q[6]/q[0]-1)*100:q[1],h:q[3],l:q[4]}}
  const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(!q||!q.p)return null;return{p:q.p,ch:q.y?(q.p/q.y-1)*100:null,h:q.h,l:q.l}}catch(e){return null}}
function money(m,v){return m==='us'?'$'+(v/1e9>=1?f(v/1e9,1)+'B':f(v/1e6,0)+'M'):f(v/1e8,0)+' 億'}
function rows(m){const M=CH&&CH[m];if(!M||!M.s||!M.s.length)return '<p class="s">資料準備中（每天收盤後更新）。</p>';const $$=m==='us'?'$':'';
  const act=c=>{try{return window.TODAYACT&&TODAYACT(c)}catch(e){return null}};
  let L=M.s.slice(0,30).map(r=>({r,a:act(r.c)}));const isLive=L.some(x=>x.a);
  if(isLive){const mx=Math.max(...L.map(x=>x.r.score)),ms=Math.max(1e-9,...L.map(x=>x.a?x.a.sum:0));L.forEach(x=>x.k=0.45*x.r.score/mx+0.55*(x.a?x.a.sum/ms:0));L.sort((a,b)=>b.k-a.k)}
  const prev=window.__chopRank&&window.__chopRank[m]||{};const nowRank={};L.forEach((x,i)=>nowRank[x.r.c]=i);(window.__chopRank=window.__chopRank||{})[m]=nowRank;
  return L.slice(0,20).map(({r,a},i)=>{const mv=prev[r.c]==null?'':prev[r.c]>i?' <span class="up" style="font-size:12px">▲'+(prev[r.c]-i)+'</span>':prev[r.c]<i?' <span class="dn" style="font-size:12px">▼'+(i-prev[r.c])+'</span>':'';const g=window.DTGET&&DTGET(r.c);const L=live(m,r.c);const px=L&&L.p||r.p;
    const band=g?`${$$}${f(g.pL)}–${$$}${f(g.pH)}`:'—';const pos=g&&px?Math.round((px-g.pL)/Math.max(1e-9,g.pH-g.pL)*100):null;
    const where=pos==null?'':pos<=25?'<span class="xt g">靠近今天預估低點</span>':pos>=75?'<span class="xt r">靠近今天預估高點</span>':'<span class="xt">區間中間</span>';
    const type=r.eff<=0.4?'來回型':r.eff<=0.55?'偏來回':'常單邊';
    return `<div style="padding:10px 0;border-bottom:1px solid var(--soft,#ddd)">
      <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b style="min-width:1.6em">${i+1}.</b>${mv}<button class="nm-btn" data-q="${esc(r.c)}" style="font-weight:800;font-size:16px">${esc(r.n)} <span style="opacity:.65">${esc(r.c)}</span></button>
      <span style="font-weight:800">${$$}${f(px)}</span>${L&&L.ch!=null?`<span class="${L.ch>0?'up':L.ch<0?'dn':''}">${pf(L.ch)}</span>`:''}${where}</div>
      ${a?`<div style="margin-top:3px;font-size:14px">⏱ <b>今天到現在</b>：振幅 <b>${f(a.rng,1)}%</b>（平常一天 ${f(r.rng,1)}%）、已經來回 <b>${a.n} 段</b>、來回加起來 ${f(a.sum,1)}%</div>`:''}
      <div class="s" style="margin-top:3px">🔥 成交金額第 ${r.hot} 名（每天約 ${money(m,r.tv)}）｜一天振幅約 <b>${f(r.rng,1)}%</b>｜一天來回約 <b>${f(r.legs,0)} 段</b>、每段約 <b>${f(r.leg,1)}%</b>｜${type}（收盤只走完振幅的 ${Math.round(r.eff*100)}%）｜${Math.round(r.good*100)}% 的日子有 3 段以上來回</div>
      ${(()=>{let w=null;try{w=window.SWING&&SWING(r.c)}catch(e){}return w&&w.short?`<div style="margin-top:3px;font-size:14px;font-weight:700">${w.short}</div>`:''})()}
      <div class="s" style="margin-top:2px">📅 預估當天區間 ${band}${g&&g.src?`（${esc(g.src)}）`:''}｜近 20 天區間（含今天）${$$}${f(Math.min(r.lo,a?a.lo:r.lo))}–${$$}${f(Math.max(r.hi,a?a.hi:r.hi,px))}</div></div>`}).join('')}
function html(m){const M=CH&&CH[m];const B=(M&&M.bt)||{};
  return `<section class="band sep" id="${m==='us'?'u_chop':'chop'}" data-jump="🔥 熱門震盪"><h2>🔥 熱門震盪股：成交量大、盤中一直來回的（${m==='us'?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0 8px">從${m==='us'?'成交金額前 250 大的美股':'成交金額前 200 大的台股'}裡，用最近 20 天每天的 5 分 K 數「一下上去一下下來」的次數（每段至少 ${f(B.min_leg,1)}%，扣掉來回成本約 ${f(B.cost,2)}% 還有得賺）。越前面＝越熱門、振幅越大、越常在區間裡來回。點名字看今天每 30 分鐘的預估走勢。</p>
  <p style="margin:0 0 8px;font-size:14px;font-weight:700">⏱ 即時重排：${new Date().toLocaleTimeString('zh-TW',{hour12:false})}（每 30 秒，盤中依「今天已經來回多少」重新排名，▲▼＝名次變化）｜價格跟著即時報價｜「平常」的統計每天收盤後重算（${CH?esc(CH.t):'—'}）</p>
  <div class="pc mid" style="padding:10px 12px;margin:0 0 10px;font-size:14px;line-height:1.6"><b>來回沖的做法（條件，不是指令）</b>：${m==='us'?'複委託只能先買後賣，所以只做「跌到低點附近、止跌才買，反彈賣」：':'只做「跌到低點附近止跌再買、反彈賣」（不放空，比較單純）：'}
  ① 這一段已經跌到平常的段幅、價格還在低點附近、靠近「今天預估低點」才考慮（回測：等止跌 K 才買沒有比較好）；② 反彈一段（約「每段 %」的一半到七成）或碰到預估高點就賣；③ 跌破前一段低點、或跌破今天預估低點就停損，不凹單；④ 一天最多來回 2～3 次，賠 2 次就停手。</div>
  <div>${rows(m)}</div>
  <p class="s" style="margin:8px 0 0">誠實說明：回測（${B.days||'—'} 個交易日）顯示，「過去 20 天很會來回的股票，隔天也很會來回」這件事相當穩定（等級相關 ${B.ic_cap!=null?f(B.ic_cap,2):'—'}，1 是完全一樣、0 是沒關係）；但<b>「下一段往上還往下」沒辦法預測</b>，每段也不可能都抓到，實際能賺到的通常只有一小部分，還要扣手續費和稅。請小部位、一定照停損。</p></section>`}
function mount(){if(!CH)return;[['tw','#twView #picks'],['us','#usView #u_picks']].forEach(([m,sel])=>{const at=document.querySelector(sel);if(!at)return;const id=m==='us'?'u_chop':'chop';const old=document.getElementById(id);
  const t=document.createElement('div');t.innerHTML=html(m);const n=t.firstElementChild;if(old)old.replaceWith(n);else at.parentNode.insertBefore(n,at)})}
window.CHOP={load,mount};window.CHOPDATA=()=>CH;
load().then(()=>{mount();[3e3,8e3,2e4].forEach(t=>setTimeout(mount,t));setInterval(()=>{if(!document.hidden)mount()},30000)});setInterval(()=>{ld=null;load().then(mount)},30*60000);
document.addEventListener('click',e=>{const b=e.target.closest('#chop [data-q],#u_chop [data-q]');if(!b)return;e.preventDefault();e.stopPropagation();const c=b.dataset.q;
  if(/^[A-Z]/.test(c)&&window.GOUS)GOUS(c);else if(window.TWQ)TWQ(c);else if(window.openQuick)openQuick(c)},true);
})();
/* 🎯 來回節奏：用這檔「平常一段漲／跌多少、走多久」（過去 20 天 5 分 K），配合今天到現在的走法，估這一段大概走到哪、什麼時候轉 */
(function(){
const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);
function S(q,x){if(x<=q[0])return 1-0.1*x/Math.max(q[0],1e-9);for(let k=1;k<9;k++)if(x<=q[k])return 1-(k+(x-q[k-1])/Math.max(q[k]-q[k-1],1e-9))/10;return Math.max(0,0.1*(1-(x-q[8])/Math.max(q[8],1e-9)))}
function condMed(q,d){const s0=S(q,d);if(s0<=0.02)return d;for(let x=d;x<q[8]*2;x+=0.02)if(S(q,x)<=s0/2)return x;return q[8]*1.5}
function zig(pc,thr){const pts=[0,...pc];let ext=0,d=0,start=0,i0=0,ie=0;const legs=[];
  pts.forEach((v,i)=>{if(d===0){if(Math.abs(v)>=thr){d=v>0?1:-1;ext=v;start=0;i0=0;ie=i}return}
    if((d===1&&v>ext)||(d===-1&&v<ext)){ext=v;ie=i}else if(Math.abs(ext-v)>=thr){legs.push([Math.abs(ext-start),ie-i0,d]);start=ext;i0=ie;ext=v;ie=i;d=-d}});
  return{legs,d,start,ext,i0,ie,n:pts.length-1,v:pts[pts.length-1]}}
function mkt(c){return /^[A-Z^]/.test(c)?'us':'tw'}
function kSig(b){if(!b||b.length<2)return '';const [o,h,l,c]=b[b.length-1],[po,ph,pl,pcl]=b[b.length-2];const body=Math.abs(c-o),rng=h-l||1e-9;
  if(c>o&&(Math.min(o,c)-l)>=2*body&&(Math.min(o,c)-l)/rng>.5)return '🟢 最新一根 5 分 K 長下影線（有人在低檔接）';
  if(c>o&&c>ph&&pcl<po)return '🟢 最新一根 5 分 K 紅 K 吃掉前一根黑 K（止跌訊號）';
  if(c<o&&(h-Math.max(o,c))>=2*body&&(h-Math.max(o,c))/rng>.5)return '🔴 最新一根 5 分 K 長上影線（上面有賣壓）';
  if(c<o&&c<pl&&pcl>po)return '🔴 最新一根 5 分 K 黑 K 吃掉前一根紅 K（轉弱訊號）';
  return '⚪ 最新一根 5 分 K 沒有明顯轉折訊號'}
window.SWING=function(c){const m=mkt(c);const CHJ=window.CHOPDATA&&CHOPDATA();const ST=CHJ&&CHJ[m]&&CHJ[m].st&&CHJ[m].st[c];if(!ST)return null;const q=ST.q,med=q[4];
  const g=window.IPGET&&IPGET(c);const $$=m==='us'?'$':'';const P=v=>$$+f(v,v<10?2:v<1000?2:1);
  const base={m,ST,q,med,$$};
  if(!g||!g.f||!g.f.bars||!g.f.bars.length||g.f.done||g.J.day!==(window.IPTODAY?IPTODAY(m):g.J.day)){const dt=window.DTGET&&DTGET(c);const o=dt&&dt.open;
    return Object.assign(base,{live:false,short:'',lines:[`這檔平常一天振幅約 <b>${f(ST.rng,1)}%</b>，一天來回約 <b>${f(ST.n,1)} 段</b>；一段（漲或跌）一般 <b>${f(med,1)}%</b>，中間 4 成的段落在 ${f(q[2],1)}%～${f(q[6],1)}%，一段大約走 <b>${Math.round(ST.dur*5)} 分鐘</b>。`,
      o?`如果開在 ${P(o)} 附近：先跌的話，第一段平常跌到約 <b>${P(o*(1-med/100))}</b>（深一點 ${P(o*(1-q[6]/100))}）；先漲的話，平常漲到約 <b>${P(o*(1+med/100))}</b>。開盤後這裡會換成即時判斷。`:'開盤後這裡會即時判斷「現在這段走到哪、大概什麼時候轉」。']})}
  const {f:F}=g;const B=F.bars.slice(),o=F.o||B[0][0];
  try{const lq=m==='us'?(window.USLIVE&&USLIVE.q&&USLIVE.q[c]):null,tq=m==='tw'&&window.EX&&EX.liveQ?EX.liveQ(c):null;const lp=lq?lq[0]:tq&&tq.p;  // 用最新報價當最後一個點（報價每分鐘更新，5 分 K 每 2～3 分鐘）
    if(lp){const b=B[B.length-1];B[B.length-1]=[b[0],Math.max(b[1],lp),Math.min(b[2],lp),lp]}}catch(e){}
  const now=B[B.length-1][3];const pc=B.map(b=>(b[3]/o-1)*100);const z=zig(pc,ST.thr);
  const hi=Math.max(...B.map(b=>b[1])),lo=Math.min(...B.map(b=>b[2]));const done=(hi-lo)/o*100;const ks=kSig(B);
  const tm=k=>window.IPHM?IPHM(m,k):'';const L=[];let short='';
  const T=window.DTGET&&DTGET(c);L.push(`今天到現在：最高 ${P(hi)}、最低 ${P(lo)}${T?`（今天預估最高 ${P(T.pH)}、最低 ${P(T.pL)}，跟「📅 今天的走勢」同一組）`:''}，已經走了 <b>${f(done,1)}%</b> 振幅（平常一天 ${f(ST.rng,1)}%${done<ST.rng?`，照平常還有約 ${f(ST.rng-done,1)}% 的空間`:'，已經超過平常，接下來波動可能變小'}）；已經來回 ${z.legs.length} 段。`);
  if(z.d===0){L.push(`現在還在開盤價附近小幅晃（還沒走出一段 ${f(ST.thr,1)}% 以上的走勢），方向還沒出來。`);short=`🎯 還在開盤附近整理（一段平常 ${f(med,1)}%）`}
  else{const dn=z.d===-1;const sp=o*(1+z.start/100),ep=o*(1+z.ext/100);const sofar=Math.abs(z.ext-z.start);const bars=z.ie-z.i0,idle=z.n-z.ie;
    const tot=condMed(q,sofar);const more=Math.max(0,tot-sofar);const pMore=S(q,sofar+0.5*med)/Math.max(S(q,sofar),1e-9);
    const tgt=sp*(1+(dn?-tot:tot)/100);const back=Math.abs(z.v-z.ext);
    const left=Math.round((ST.dur-bars)*5);
    L.push(`現在是<b class="${dn?'dn':'up'}">${dn?'下跌段':'上漲段'}</b>：從 ${z.i0===0?'開盤 ':''}${tm(z.i0)} 的 ${P(sp)} ${dn?'跌':'漲'}到 ${tm(z.ie)} 的 ${P(ep)}（${dn?'-':'+'}${f(sofar,1)}%），這段走了約 ${bars*5} 分鐘${idle>0?`；之後 ${idle*5} 分鐘沒有再創新${dn?'低':'高'}`:''}。`);
    L.push(`照這檔平常的段幅，這一段走到 ${f(sofar,1)}% 之後，<b>一半的機會會${dn?'跌':'漲'}到約 ${P(tgt)}</b>（整段 ${f(tot,1)}%，${more>0.05?`還有約 ${f(more,1)}%`:'差不多到了'}）；<b>再多${dn?'跌':'漲'}半段（${f(med/2,1)}%）的機率約 ${Math.round(pMore*100)}%</b>。${left>idle*5?`平常一段走 ${Math.round(ST.dur*5)} 分鐘，大概再 ${left} 分鐘內（約 ${tm(z.ie+Math.round(left/5))} 前）比較可能轉向。`:`照平常（一段約 ${Math.round(ST.dur*5)} 分鐘）時間差不多到了${idle>0?'，而且已經停住一陣子':''}，隨時可能轉向。`}`);
    if(back>=0.4*ST.thr)L.push(`已經從${dn?'低點':'高點'} ${P(ep)} ${dn?'反彈':'拉回'} ${f(back,1)}%：${back>=ST.thr?'已確認轉向':'可能正在轉折，'+(dn?'要反彈超過':'要拉回超過')+` ${f(ST.thr,1)}% 才算確認`}。`);
    if(dn){const bl=Math.min(tgt,ep);L.push(`轉上來之後，下一段反彈一般 <b>${f(med,1)}%</b>（7 成的反彈至少 ${f(q[2],1)}%）：從 ${P(bl)} 算大約反彈到 <b>${P(bl*(1+med/100))}</b>。只做多的話：在低點附近、不追反彈；反彈到一半段（${P(bl*(1+med*.5/100))}～${P(bl*(1+med*.7/100))}）就可以先賣，跌破 ${P(bl*(1-ST.thr*.5/100))} 停損。`);
      short=back>=0.4*ST.thr?`🎯 下跌段 -${f(sofar,1)}% 後已經從低點 ${P(ep)} 彈 ${f(back,1)}%（再彈超過 ${f(ST.thr,1)}% 就確認轉成上漲段）`:`🎯 下跌段 -${f(sofar,1)}%：一半機會跌到 ${P(tgt)}，之後反彈約 ${f(med,1)}%`}
    else{L.push(`漲完之後，回檔一般 <b>${f(med,1)}%</b>：從 ${P(Math.max(tgt,ep))} 算大約拉回到 <b>${P(Math.max(tgt,ep)*(1-med/100))}</b>。手上有的可以在 ${P(tgt)} 附近分批賣；沒有的別追，等回檔到那附近止跌再說。`);
      short=back>=0.4*ST.thr?`🎯 上漲段 +${f(sofar,1)}% 後已經從高點 ${P(ep)} 拉回 ${f(back,1)}%（再拉回超過 ${f(ST.thr,1)}% 就確認轉成下跌段）`:`🎯 上漲段 +${f(sofar,1)}%：一半機會漲到 ${P(tgt)}，之後回檔約 ${f(med,1)}%`}}
  L.push(ks+'（回測：跌深後出現這類止跌或轉弱 K 棒，接下來 30 分鐘並沒有比較會漲或跌，只當參考）');
  let X=null;if(z.d!==0){const dn=z.d===-1;const sp=o*(1+z.start/100),ep=o*(1+z.ext/100);const sofar=Math.abs(z.ext-z.start);const tot=condMed(q,sofar);
    X={d:z.d,sp,ep,now,sofar,tot,tgt:sp*(1+(dn?-tot:tot)/100),pMore:S(q,sofar+0.5*med)/Math.max(S(q,sofar),1e-9),back:Math.abs(z.v-z.ext),idle:z.n-z.ie,bars:z.ie-z.i0}}
  return Object.assign(base,{live:true,short,lines:L,X,now,hi,lo,o,kb:ks.startsWith('🟢')?1:ks.startsWith('🔴')?-1:0,thr:ST.thr,t:tm(z.n)})};
window.TODAYACT=function(c){const m=mkt(c);const CHJ=window.CHOPDATA&&CHOPDATA();const ST=CHJ&&CHJ[m]&&CHJ[m].st&&CHJ[m].st[c];const g=window.IPGET&&IPGET(c);
  if(!ST||!g||!g.f||!g.f.bars||!g.f.bars.length||g.f.done)return null;const B=g.f.bars,o=g.f.o||B[0][0];const z=zig(B.map(b=>(b[3]/o-1)*100),ST.thr);
  const legs=z.legs.map(x=>x[0]);if(z.d!==0)legs.push(Math.abs(z.ext-z.start));const hi=Math.max(...B.map(b=>b[1])),lo=Math.min(...B.map(b=>b[2]));
  return{rng:(hi-lo)/o*100,n:legs.filter(x=>x>=ST.thr).length,sum:legs.filter(x=>x>=ST.thr).reduce((a,b)=>a+b,0),hi,lo,bars:B.length}};
window.SWHTML=function(c){const s=window.SWING&&SWING(c);if(!s)return '';const B=(window.CHOPDATA&&CHOPDATA()[s.m]||{}).swbt||{};
  return `<div style="margin:8px 0;padding:10px 12px;border:2px solid #f59e0b;border-radius:10px"><b style="font-size:16px">🎯 來回節奏：這一段大概走到哪、什麼時候轉</b>${s.live?' <span class="xt">即時</span>':''}
  <ul style="margin:6px 0 0;padding-left:20px;line-height:1.6;font-size:14px">${s.lines.map(x=>`<li>${x}</li>`).join('')}</ul>
  <p class="s" style="margin:6px 0 0">怎麼算的：用這檔過去 20 天每一段（漲或跌超過 ${f(s.ST.thr,1)}% 才算一段）有多大、走多久。樣本外回測（${B.legs?B.legs.toLocaleString():'—'} 段）：段幅超過「平常段幅」的比例 ${B.over_med!=null?Math.round(B.over_med*100):'—'}%（理想 50%）；走到平常段幅後「再多走半段」實際 ${B.ext_real!=null?Math.round(B.ext_real*100):'—'}%、預估 ${B.ext_pred!=null?Math.round(B.ext_pred*100):'—'}%，<b>幅度估得準</b>；「大概幾分鐘轉」只是平均時間，沒有回測過準度；「下一段往上還往下」一樣猜不到，請照停損。</p></div>`};
const wrap=()=>{const o=window.IPHTML;if(!o||o.__sw)return false;const w=c=>{const h=o(c);let s='';try{s=window.SWHTML(c)}catch(e){console.warn('swing',e)}return s?h.replace('</h4>','</h4>'+s):h};w.__sw=1;window.IPHTML=w;return true};
if(!wrap()){const t=setInterval(()=>{if(wrap())clearInterval(t)},500)}
})();
