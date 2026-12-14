/* 📈 今天盤中 K 線＋接下來的預測：讀 live 分支的 tw_ip.json／live-us 分支的 us_ip.json（盤中每 2～3 分鐘更新），
   畫今天的 5 分 K，再接上「過去最像的 80 天之後怎麼走」推出來的中間值和 50% 區間。 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/';
const IP={tw:null,us:null};let last=0;
const isUS=c=>/^[A-Z^]/.test(c);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pf=v=>(v>=0?'+':'')+v.toFixed(2)+'%';
const px=p=>p==null?'—':(+p).toFixed(p<10?2:p<1000?2:0);
async function load(force){if(!force&&Date.now()-last<90e3)return;last=Date.now();
  await Promise.all([['tw','live/tw_ip.json'],['us','live-us/us_ip.json']].map(async([m,f])=>{try{const r=await fetch(RAW+f+'?t='+Date.now());if(r.ok)IP[m]=await r.json()}catch(e){}}))}
function get(c){const m=isUS(c)?'us':'tw';const J=IP[m];if(!J||!J.s||!J.s[c])return null;return{m,J,f:J.s[c]}}
function btLine(J,k){const B=J.bt||{};const ks=Object.keys(B).map(Number).sort((a,b)=>a-b);if(!ks.length)return '';let best=ks[0];ks.forEach(x=>{if(Math.abs(x-k)<Math.abs(best-k))best=x});const b=B[String(best)];
  return `回測（開盤 ${b.min} 分鐘時預測收盤，${b.n} 次）：方向猜對 ${Math.round(b.dir*100)}%${b.dir_conf!=null?`，模型很有把握時（收紅機率 ≥65% 或 ≤35%）猜對 ${Math.round(b.dir_conf*100)}%`:''}；跟「只看最近 30 分鐘往哪走」比是 ${Math.round(b.mom*100)}%；收盤落在 50% 區間內 ${Math.round(b.cover50*100)}%（理想是 50%）；剩下時間的最高、最低預測誤差約 ${b.hi_mae}%／${b.lo_mae}%。`}
window.IPHTML=c=>{const g=get(c);if(!g){return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線＋接下來的預測</h4><p class="s" style="margin:4px 0 0">${isUS(c)?'美股開盤（台灣 22:30）後':'台股開盤（9:00）後'}，自選股、當沖候選和當天漲跌最大的股票，每 2～3 分鐘會畫出今天的 5 分 K 和「接下來到收盤」的預測（美股全部約 220 檔；台股成交值前 300 多檔＋自選股）。這檔現在沒有盤中資料：可能還沒開盤，或是成交量太小不在追蹤範圍（加入自選股就會追蹤）。</p></div>`}
  const {f,J}=g;const now=f.bars[f.bars.length-1][3];
  if(f.done||!f.m)return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線（已收盤）</h4><p style="margin:4px 0;font-size:14px">${esc(J.t)}｜開盤 ${px(f.o)}、收盤 ${px(now)}（${pf((now/f.o-1)*100)}，從開盤算）。下一個交易日開盤後 5 分鐘起，會畫出當天的 5 分 K 和到收盤的預測。</p><div class="ipc" style="height:240px;margin:6px 0"></div></div>`;const end=f.m[f.m.length-1],ea=f.a[f.a.length-1],eb=f.b[f.b.length-1];
  const lean=f.pUp>=.65?['up','收盤偏向比現在高']:f.pUp<=.35?['dn','收盤偏向比現在低']:['','接下來方向不明'];
  return `<div class="fccard ipcard" data-ip="${esc(c)}" style="border-left:4px solid #2563eb"><h4 style="font-size:20px">📈 今天盤中 K 線＋接下來的預測<span class="xt ${lean[0]==='up'?'g':lean[0]==='dn'?'r':''}" style="margin-left:6px">${lean[1]}</span></h4>
  <p style="margin:4px 0;font-size:14px">${esc(J.t)} 更新｜開盤 ${px(f.o)}、現在 ${px(now)}（${pf((now/f.o-1)*100)}，從開盤算）。找過去 60 天裡「開盤到現在走法最像」的 80 天，看它們之後怎麼走：<b>收盤中間值約 ${px(end)}（比現在 ${pf((end/now-1)*100)}）</b>，一半機率落在 ${px(ea)}–${px(eb)}；剩下時間最高大概到 ${px(f.hi)}、最低大概到 ${px(f.lo)}；收盤比現在高的機率 <b>${Math.round(f.pUp*100)}%</b>。</p>
  <div class="ipc" style="height:260px;margin:6px 0"></div>
  <p class="s" style="margin:0">藍色 K 棒＝今天實際走法；<span style="color:#ff7a00">橘線</span>＝預測中間值；細虛線＝50% 區間。</p>
  <p class="s" style="margin:4px 0 0">${btLine(J,f.k)} 只看價格走勢，沒看盤中新聞；不是買賣建議。</p></div>`};
function draw(el){const c=el.dataset.ip,g=get(c);const box=el.querySelector('.ipc');if(!g||!box||!window.LightweightCharts||box.dataset.done)return;box.dataset.done=1;const {f,m}=g;
  const d=new Date();const [oh,om]=m==='us'?[9,30]:[9,0];const t0=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),oh,om)/1000;
  const dark=matchMedia('(prefers-color-scheme: dark)').matches||document.documentElement.dataset.theme==='dark';
  const ch=LightweightCharts.createChart(box,{autoSize:true,layout:{background:{color:'transparent'},textColor:dark?'#ddd':'#333'},grid:{vertLines:{visible:false},horzLines:{color:dark?'#333':'#eee'}},timeScale:{timeVisible:true,secondsVisible:false},rightPriceScale:{borderVisible:false},handleScroll:false,handleScale:false});
  const cs=ch.addCandlestickSeries({upColor:'#dc2626',downColor:'#16a34a',borderVisible:false,wickUpColor:'#dc2626',wickDownColor:'#16a34a'});
  cs.setData(f.bars.map((b,i)=>({time:t0+i*300,open:b[0],high:b[1],low:b[2],close:b[3]})));
  const k=f.bars.length,now=f.bars[k-1][3];if(!f.m){cs.createPriceLine({price:f.o,color:'#999',lineWidth:1,lineStyle:3,axisLabelVisible:true,title:'開盤'});ch.timeScale().fitContent();return}const pts=(arr)=>[{time:t0+(k-1)*300,value:now},...arr.map((v,i)=>({time:t0+(k+i)*300,value:v}))];
  ch.addLineSeries({color:'#ff7a00',lineWidth:3,priceLineVisible:false,lastValueVisible:true}).setData(pts(f.m));
  [f.a,f.b].forEach(a=>ch.addLineSeries({color:'#ff7a00',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false}).setData(pts(a)));
  cs.createPriceLine({price:f.o,color:'#999',lineWidth:1,lineStyle:3,axisLabelVisible:true,title:'開盤'});
  ch.timeScale().fitContent()}
window.IPDRAW=root=>{(root||document).querySelectorAll('.ipcard[data-ip]').forEach(draw)};
async function refresh(){await load(true);document.querySelectorAll('.ipcard[data-ip]').forEach(el=>{const h=window.IPHTML(el.dataset.ip);const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;el.replaceWith(n);draw(n)})}
window.IPLOAD=load;load(true);setInterval(()=>{if(!document.hidden)refresh()},120000);
})();
