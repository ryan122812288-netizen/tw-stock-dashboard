/* 📈 今天盤中 K 線＋接下來的預測：讀 live 分支的 tw_ip.json／live-us 分支的 us_ip.json（盤中每 2～3 分鐘更新），
   畫今天的 5 分 K，再接上「過去最像的 80 天之後怎麼走」推出來的中間值和 50% 區間。 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/';
const IP={tw:null,us:null};const PRE={tw:null,us:null};let last=0,preT=0;
const isUS=c=>/^[A-Z^]/.test(c);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pf=v=>(v>=0?'+':'')+v.toFixed(2)+'%';
const px=p=>p==null?'—':(+p).toFixed(p<10?2:p<1000?2:0);
async function loadPre(){if(Date.now()-preT<36e5)return;preT=Date.now();await Promise.all(['tw','us'].map(async m=>{try{const r=await fetch(RAW+'ipath/pre_'+m+'.json?t='+Math.floor(Date.now()/36e5));if(r.ok)PRE[m]=await r.json()}catch(e){}}))}
async function load(force){await loadPre();if(!force&&Date.now()-last<90e3)return;last=Date.now();
  await Promise.all([['tw','live/tw_ip.json'],['us','live-us/us_ip.json']].map(async([m,f])=>{try{const r=await fetch(RAW+f+'?t='+Date.now());if(r.ok)IP[m]=await r.json()}catch(e){}}))}
function get(c){const m=isUS(c)?'us':'tw';const J=IP[m];if(!J||!J.s||!J.s[c])return null;return{m,J,f:J.s[c]}}
const todayOf=m=>{const t=new Date(t0Of(m)*1000);return t.toISOString().slice(0,10)};
const isDST=()=>{try{return /EDT/.test(new Date().toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}))}catch(e){return false}};
/* 圖上的時間一律用台灣時間：美股開盤＝台灣 22:30（夏令 21:30） */
function t0Of(m){const d=new Date(Date.now()+8*36e5);let y=d.getUTCFullYear(),mo=d.getUTCMonth(),da=d.getUTCDate();
  if(m==='us'){const hh=isDST()?21:22;if(d.getUTCHours()<12){const p=new Date(Date.UTC(y,mo,da)-864e5);y=p.getUTCFullYear();mo=p.getUTCMonth();da=p.getUTCDate()}return Date.UTC(y,mo,da,hh,30)/1000}
  return Date.UTC(y,mo,da,9,0)/1000}
const hm=(m,k)=>{const t=new Date((t0Of(m)+k*300)*1000);return `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2,'0')}`};
function blocks(prices,startIdx,startPrice,blk){const out=[];let prev=startPrice;for(let i=0;i<prices.length;i+=blk){const seg=prices.slice(i,i+blk);if(!seg.length)break;const c=seg[seg.length-1];out.push({i:startIdx+i,open:prev,close:c,high:Math.max(prev,...seg),low:Math.min(prev,...seg)});prev=c}return out}
function timing(m,c){const P=PRE[m]&&PRE[m].s&&PRE[m].s[c];if(!P||!P.tb)return '';const hi=P.tb.slice().sort((a,b)=>b[1]-a[1])[0],lo=P.tb.slice().sort((a,b)=>b[2]-a[2])[0];
  return `<p style="margin:4px 0;font-size:14px">⏰ <b>這檔的習慣（過去 ${P.n} 天統計）</b>：一天的<b class="up">最高點</b>最常出現在 <b>${esc(hi[0])}</b>（${Math.round(hi[1]*100)}% 的日子）；<b class="dn">最低點</b>最常出現在 <b>${esc(lo[0])}</b>（${Math.round(lo[2]*100)}%）。收紅的日子 ${Math.round(P.up*100)}%。</p>
  <table style="font-size:13px;border-collapse:collapse;margin:2px 0 6px"><tr><th style="text-align:left;padding-right:10px">時段</th><th style="padding-right:10px">最高點出現</th><th>最低點出現</th></tr>${P.tb.map(x=>`<tr><td style="padding-right:10px">${esc(x[0])}</td><td class="up" style="text-align:center">${Math.round(x[1]*100)}%</td><td class="dn" style="text-align:center">${Math.round(x[2]*100)}%</td></tr>`).join('')}</table>`}
function stepTbl(m,c,k0,P,A,B,title,rl){const g=window.DTGET&&DTGET(c);const y=g&&g.y;if(!P||!P.length)return '';const n=P.length,ix=[];for(let i=0;i<n;i+=6)ix.push(i);if(ix[ix.length-1]!==n-1)ix.push(n-1);
  const ref=y||P[0];let prev=null;const sv=ix.map(i=>P[i]),mx=Math.max(...sv),mn=Math.min(...sv);
  const rows=ix.map(i=>{const v=P[i],d=(v/ref-1)*100,ar=prev==null?'':v>prev*1.0005?'<span class="up">↗</span>':v<prev*.9995?'<span class="dn">↘</span>':'→';prev=v;
    const tag=Math.abs(v-mx)<1e-9?' <span class="xt r" style="font-size:11px">高</span>':Math.abs(v-mn)<1e-9?' <span class="xt g" style="font-size:11px">低</span>':'';
    return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${hm(m,k0+i)}${tag}</td><td style="text-align:right"><b>${px(v)}</b> ${ar}</td><td style="text-align:right" class="${d>0?'up':d<0?'dn':''}">${pf(d)}</td><td style="text-align:right;opacity:.8">${A&&B?px(A[i])+'–'+px(B[i]):''}</td></tr>`}).join('');
  return `<details open style="margin:6px 0"><summary style="cursor:pointer;font-weight:700">🕒 ${title}（每 30 分鐘，台灣時間）</summary><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13.5px;margin-top:4px"><thead><tr style="text-align:left;opacity:.75"><th>時間</th><th style="text-align:right">預估價</th><th style="text-align:right">比昨收</th><th style="text-align:right">${rl||'一半機率範圍'}</th></tr></thead><tbody>${rows}</tbody></table></div><p class="s" style="margin:2px 0 0">「高／低」＝預測中最高、最低的時段。「預估價」是很多日子的<b>中間</b>走法，漲跌互相抵銷，所以看起來變化不大；真實的一天會在範圍裡上下晃得多，請看右邊範圍。</p></details>`}
function preHTML(c){const m=isUS(c)?'us':'tw';const P=PRE[m]&&PRE[m].s&&PRE[m].s[c];if(!P)return '';const g=window.DTGET&&DTGET(c);const o=(g&&g.open)||null;if(!o)return '';
  const path=P.m.map(v=>o*(1+v/100));const iMax=path.indexOf(Math.max(...path)),iMin=path.indexOf(Math.min(...path));const end=path[path.length-1];
  return `<div class="fccard ipcard" data-ip="${esc(c)}" data-pre="1" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 ${m==='us'?'今晚':'下一個交易日'}的預測 K 線（開盤前參考）</h4>
  <p style="margin:4px 0;font-size:14px">${g&&g.src?esc(g.src)+'，':''}開盤約 ${px(o)}。依這檔最近 50 天「每個時間點」的中間走法畫出來：<b>相對低點大約在 ${hm(m,iMin)}（約 ${px(path[iMin])}）</b>、<b>相對高點大約在 ${hm(m,iMax)}（約 ${px(path[iMax])}）</b>，收盤中間值約 ${px(end)}（${pf((end/o-1)*100)}）；一半的日子會落在 ${px(o*(1+P.a[P.a.length-1]/100))}–${px(o*(1+P.b[P.b.length-1]/100))}。</p>
  ${P.hx?`<p style="margin:4px 0;font-size:14px">🌊 這檔最近 50 天、從開盤算：<b>一般的日子</b>最高 +${P.hx[0].toFixed(1)}%、最低 ${P.lx[0].toFixed(1)}%；<b>波動大的日子</b>（5 天 1 天）最高 +${P.hx[1].toFixed(1)}%（${px(o*(1+P.hx[1]/100))}）、最低 ${P.lx[1].toFixed(1)}%（${px(o*(1+P.lx[1]/100))}）；<b>最誇張的日子</b>（20 天 1 天）+${P.hx[2].toFixed(1)}% ／ ${P.lx[2].toFixed(1)}%。</p>`:''}
  ${stepTbl(m,c,0,path,(P.c||P.a).map(v=>o*(1+v/100)),(P.d||P.b).map(v=>o*(1+v/100)),'今晚每個時段的預估',P.c?'8 成機率範圍':'一半機率範圍')}${timing(m,c)}<div class="ipc" style="height:260px;margin:6px 0"></div>
  <p class="s" style="margin:0">淡色 K 棒＝每 30 分鐘的預測走法（台灣時間）；虛線＝一半日子會落在的範圍。開盤後會換成今天實際的 5 分 K＋即時預測。</p>
  <p class="s" style="margin:4px 0 0">老實說：這是「這檔平常一天大概怎麼走」的習慣，不是今天的保證；回測顯示盤中漲跌方向猜對的比例跟丟銅板差不多，<b>高點、低點出現在哪個時段的統計比較有參考價值</b>。開盤後請以實際走勢、停損為準。</p></div>`}
function btLine(J,k){const B=J.bt||{};const ks=Object.keys(B).map(Number).sort((a,b)=>a-b);if(!ks.length)return '';let best=ks[0];ks.forEach(x=>{if(Math.abs(x-k)<Math.abs(best-k))best=x});const b=B[String(best)];
  return `回測（開盤 ${b.min} 分鐘時預測收盤，${b.n} 次）：方向猜對 ${Math.round(b.dir*100)}%${b.dir_conf!=null?`，模型很有把握時（收紅機率 ≥65% 或 ≤35%）猜對 ${Math.round(b.dir_conf*100)}%`:''}；跟「只看最近 30 分鐘往哪走」比是 ${Math.round(b.mom*100)}%；收盤落在 50% 區間內 ${Math.round(b.cover50*100)}%（理想是 50%）；剩下時間的最高、最低預測誤差約 ${b.hi_mae}%／${b.lo_mae}%。`}
window.IPHTML=c=>{const g=get(c);if(!g||(g.f&&g.f.done&&preHTML(c)&&g.J.day!==todayOf(isUS(c)?'us':'tw'))){const ph=preHTML(c);if(ph)return ph;return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線＋接下來的預測</h4><p class="s" style="margin:4px 0 0">${isUS(c)?'美股開盤（台灣 22:30）後':'台股開盤（9:00）後'}，自選股、當沖候選和當天漲跌最大的股票，每 2～3 分鐘會畫出今天的 5 分 K 和「接下來到收盤」的預測（美股全部約 220 檔；台股成交值前 300 多檔＋自選股）。這檔現在沒有盤中資料：可能還沒開盤，或是成交量太小不在追蹤範圍（加入自選股就會追蹤）。</p></div>`}
  const {f,J}=g;const now=f.bars[f.bars.length-1][3];
  if(f.done||!f.m)return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線（已收盤）</h4><p style="margin:4px 0;font-size:14px">${esc(J.t)}｜開盤 ${px(f.o)}、收盤 ${px(now)}（${pf((now/f.o-1)*100)}，從開盤算）。下一個交易日開盤後 5 分鐘起，會畫出當天的 5 分 K 和到收盤的預測。</p><div class="ipc" style="height:240px;margin:6px 0"></div></div>`;const end=f.m[f.m.length-1],ea=f.a[f.a.length-1],eb=f.b[f.b.length-1];
  const lean=f.pUp>=.65?['up','收盤偏向比現在高']:f.pUp<=.35?['dn','收盤偏向比現在低']:['','接下來方向不明'];
  return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線＋接下來的預測<span class="xt ${lean[0]==='up'?'g':lean[0]==='dn'?'r':''}" style="margin-left:6px">${lean[1]}</span></h4>
  <p style="margin:4px 0;font-size:14px">${esc(J.t)} 更新｜開盤 ${px(f.o)}、現在 ${px(now)}（${pf((now/f.o-1)*100)}，從開盤算）。找過去 60 天裡「開盤到現在走法最像」的 80 天，看它們之後怎麼走：<b>收盤中間值約 ${px(end)}（比現在 ${pf((end/now-1)*100)}）</b>，一半機率落在 ${px(ea)}–${px(eb)}；剩下時間最高大概到 ${px(f.hi)}、最低大概到 ${px(f.lo)}；收盤比現在高的機率 <b>${Math.round(f.pUp*100)}%</b>。${(()=>{const iMx=f.m.indexOf(Math.max(...f.m)),iMn=f.m.indexOf(Math.min(...f.m));return `預測接下來<b class="up">相對高點約 ${hm(g.m,f.k+iMx)}（${px(f.m[iMx])}）</b>、<b class="dn">相對低點約 ${hm(g.m,f.k+iMn)}（${px(f.m[iMn])}）</b>（台灣時間，參考）。`})()}</p>
  ${stepTbl(g.m,c,f.k,f.m,f.a,f.b,'接下來到收盤每個時段的預估')}${timing(g.m,c)}<div class="ipc" style="height:260px;margin:6px 0"></div>
  <p class="s" style="margin:0">實心 K 棒＝今天實際走法；淡色 K 棒＝接下來每 15 分鐘的預測；<span style="color:#ff7a00">橘線</span>＝預測中間值；細虛線＝50% 區間。</p>
  <p class="s" style="margin:4px 0 0">${btLine(J,f.k)} 只看價格走勢，沒看盤中新聞；不是買賣建議。</p></div>`};
function mk(box){const dark=matchMedia('(prefers-color-scheme: dark)').matches||document.documentElement.dataset.theme==='dark';
  return LightweightCharts.createChart(box,{autoSize:true,layout:{background:{color:'transparent'},textColor:dark?'#ddd':'#333'},grid:{vertLines:{visible:false},horzLines:{color:dark?'#333':'#eee'}},timeScale:{timeVisible:true,secondsVisible:false},rightPriceScale:{borderVisible:false},handleScroll:false,handleScale:false})}
const FADE={upColor:'rgba(220,38,38,.35)',downColor:'rgba(22,163,74,.35)',borderVisible:true,borderUpColor:'rgba(220,38,38,.7)',borderDownColor:'rgba(22,163,74,.7)',wickUpColor:'rgba(220,38,38,.6)',wickDownColor:'rgba(22,163,74,.6)'};
function draw(el){const c=el.dataset.ip;const box=el.querySelector('.ipc');if(!box||!window.LightweightCharts||box.dataset.done)return;const m=isUS(c)?'us':'tw';const t0=t0Of(m);
  if(el.dataset.pre){const P=PRE[m]&&PRE[m].s&&PRE[m].s[c];const g=window.DTGET&&DTGET(c);const o=g&&g.open;if(!P||!o)return;box.dataset.done=1;const ch=mk(box);
    const path=P.m.map(v=>o*(1+v/100));const cs=ch.addCandlestickSeries(FADE);cs.setData(blocks(path,0,o,6).map(b=>({time:t0+b.i*300,open:b.open,high:b.high,low:b.low,close:b.close})));
    [P.a,P.b].forEach(a=>ch.addLineSeries({color:'#ff7a00',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false}).setData(a.map((v,i)=>({time:t0+i*300,value:o*(1+v/100)}))));
    cs.createPriceLine({price:o,color:'#999',lineWidth:1,lineStyle:3,axisLabelVisible:true,title:'開盤'});ch.timeScale().fitContent();return}
  const g=get(c);if(!g)return;box.dataset.done=1;const {f}=g;const ch=mk(box);
  const cs=ch.addCandlestickSeries({upColor:'#dc2626',downColor:'#16a34a',borderVisible:false,wickUpColor:'#dc2626',wickDownColor:'#16a34a'});
  cs.setData(f.bars.map((b,i)=>({time:t0+i*300,open:b[0],high:b[1],low:b[2],close:b[3]})));
  cs.createPriceLine({price:f.o,color:'#999',lineWidth:1,lineStyle:3,axisLabelVisible:true,title:'開盤'});
  const k=f.bars.length,now=f.bars[k-1][3];if(!f.m){ch.timeScale().fitContent();return}
  const fut=ch.addCandlestickSeries(FADE);fut.setData(blocks(f.m,k,now,3).map(b=>({time:t0+b.i*300,open:b.open,high:b.high,low:b.low,close:b.close})));
  const pts=arr=>[{time:t0+(k-1)*300,value:now},...arr.map((v,i)=>({time:t0+(k+i)*300,value:v}))];
  [f.a,f.b].forEach(a=>ch.addLineSeries({color:'#ff7a00',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false}).setData(pts(a)));
  ch.timeScale().fitContent()}
window.IPGET=c=>get(c);window.IPTODAY=m=>todayOf(m);window.IPHM=(m,k)=>hm(m,k);window.IPDRAW=root=>{(root||document).querySelectorAll('.ipcard[data-ip]').forEach(draw)};
async function refresh(){await load(true);document.querySelectorAll('.ipcard[data-ip]').forEach(el=>{const h=window.IPHTML(el.dataset.ip);const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;el.replaceWith(n);draw(n)})}
window.IPLOAD=load;load(true);setInterval(()=>{if(!document.hidden)refresh()},120000);
})();
