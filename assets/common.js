/* 共用：技術指標、利多利空因素、參考進出場、走勢小圖、個股快覽視窗 */
(function(){
const C={};
C.esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
C.fmt=(n,d=0)=>n==null||isNaN(n)?'—':Number(n).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
C.sg=n=>n>0?'up':n<0?'dn':'';
C.pm=(n,d=0)=>n==null||isNaN(n)?'—':(n>0?'+':'')+C.fmt(n,d);
C.px=p=>C.fmt(p,p<10?2:p<100?2:p<1000?1:0);
C.css=v=>{const e=document.createElement('i');e.style.color='var('+v+')';e.style.display='none';document.body.appendChild(e);const c=getComputedStyle(e).color;e.remove();return c||'#888'};
C.SMA=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((x,y)=>x+y,0)/n);
C.EMA=(a,n)=>{let e=a[0];return a.map(x=>e=e+(x-e)*2/(n+1))};
C.KD=r=>{let k=50,d=50;return r.map((x,i)=>{const w=r.slice(Math.max(0,i-8),i+1);const hi=Math.max(...w.map(z=>z[2])),lo=Math.min(...w.map(z=>z[3]));const rsv=hi==lo?50:(x[4]-lo)/(hi-lo)*100;k=k*2/3+rsv/3;d=d*2/3+k/3;return[k,d]})};
C.RSI=(c,n=14)=>{const o=c.map(()=>null);let g=0,l=0;if(c.length<=n)return o;for(let i=1;i<=n;i++){const x=c[i]-c[i-1];g+=Math.max(x,0);l+=Math.max(-x,0)}g/=n;l/=n;o[n]=l?100-100/(1+g/l):100;for(let i=n+1;i<c.length;i++){const x=c[i]-c[i-1];g=(g*(n-1)+Math.max(x,0))/n;l=(l*(n-1)+Math.max(-x,0))/n;o[i]=l?100-100/(1+g/l):100}return o};
C.MACD=c=>{const e26=C.EMA(c,26);const dif=C.EMA(c,12).map((x,i)=>x-e26[i]);const dea=C.EMA(dif,9);return dif.map((x,i)=>[x,dea[i],(x-dea[i])*2])};
C.ATR=(r,n=14)=>{const tr=[];for(let i=1;i<r.length;i++)tr.push(Math.max(r[i][2]-r[i][3],Math.abs(r[i][2]-r[i-1][4]),Math.abs(r[i][3]-r[i-1][4])));return tr.length>=n?tr.slice(-n).reduce((a,b)=>a+b,0)/n:null};
C.vol=r=>{const out=[];for(let i=Math.max(1,r.length-30);i<r.length;i++){if(r[i][0].endsWith('11/24')||r[i-1][0].endsWith('11/24'))continue;if(r[i-1][4]>0)out.push(Math.log(r[i][4]/r[i-1][4]))}const m=out.reduce((s,x)=>s+x,0)/out.length;return Math.sqrt(out.reduce((s,x)=>s+(x-m)**2,0)/Math.max(1,out.length-1))};
C.futDays=(last,n=10)=>{const a=last.split(/[-/]/).map(Number);const y=a.length===3?a[0]:new Date().getFullYear();const m=a.length===3?a[1]:a[0],d=a.length===3?a[2]:a[1];let dt=new Date(y,m-1,d);const o=[];while(o.length<n){dt.setDate(dt.getDate()+1);const w=dt.getDay();if(w&&w<6)o.push(dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0'))}return o};
C.cone=(p,sd,days)=>days.map((d,i)=>{const k=Math.sqrt(i+1);return{d,u1:p*Math.exp(sd*k),l1:p*Math.exp(-sd*k),u2:p*Math.exp(2*sd*k),l2:p*Math.exp(-2*sd*k)}});

/* 走勢小圖（SVG） */
C.spark=(a,w=90,h=26)=>{if(!a||a.length<2)return '<span class="mute">—</span>';const mx=Math.max(...a),mn=Math.min(...a),r=mx-mn||1;const pts=a.map((v,i)=>(i/(a.length-1)*w).toFixed(1)+','+(h-2-(v-mn)/r*(h-4)).toFixed(1)).join(' ');const col=a[a.length-1]>=a[0]?'var(--up)':'var(--dn)';return `<svg class="spk" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="${col}" stroke-width="1.6" points="${pts}"/></svg>`};

/* 利多／利空因素：只用價量與可得的籌碼、評價資料，規則式產生 */
C.factors=(r,x={})=>{const c=r.map(z=>z[4]),L=c.length-1,p=c[L];const m5=C.SMA(c,5)[L],m20=C.SMA(c,20)[L],m60=c.length>=60?C.SMA(c,60)[L]:null;
  const kd=C.KD(r),rsi=C.RSI(c)[L],mc=C.MACD(c);const bull=[],bear=[];
  const hi20=Math.max(...r.slice(-20).map(z=>z[2])),lo20=Math.min(...r.slice(-20).map(z=>z[3]));
  const v5=r.slice(-5).reduce((s,z)=>s+z[5],0)/5,v20=r.slice(-20).reduce((s,z)=>s+z[5],0)/20;
  if(m60&&m5>m20&&m20>m60)bull.push('均線多頭排列（5日 > 20日 > 60日）');else if(m60&&m5<m20&&m20<m60)bear.push('均線空頭排列（5日 < 20日 < 60日）');
  (p>m20?bull:bear).push(p>m20?`站上 20 日線 ${C.px(m20)}`:`跌破 20 日線 ${C.px(m20)}`);
  if(m60)(p>m60?bull:bear).push(p>m60?`在 60 日線 ${C.px(m60)} 之上，中期趨勢偏多`:`在 60 日線 ${C.px(m60)} 之下，中期趨勢偏空`);
  const [k1,d1]=kd[L],[k0,d0]=kd[L-1];
  if(k0<=d0&&k1>d1)bull.push(`KD 黃金交叉（K ${k1.toFixed(0)}）`+(k1<30?'，而且在低檔':''));
  if(k0>=d0&&k1<d1)bear.push(`KD 死亡交叉（K ${k1.toFixed(0)}）`+(k1>70?'，而且在高檔':''));
  if(k1<20)bull.push('KD 進入超賣區，短線有反彈機會');if(k1>80)bear.push('KD 進入過熱區，短線容易拉回');
  if(rsi!=null){if(rsi<30)bull.push(`RSI ${rsi.toFixed(0)} 超賣`);else if(rsi>70)bear.push(`RSI ${rsi.toFixed(0)} 過熱`)}
  const [df,de]=mc[L],[df0,de0]=mc[L-1];if(df0<=de0&&df>de)bull.push('MACD 翻正（柱狀體由負轉正）');else if(df0>=de0&&df<de)bear.push('MACD 翻負（柱狀體由正轉負）');
  if(p>=hi20*0.995)bull.push('收盤接近或突破近 20 日高點');if(p<=lo20*1.005)bear.push('收盤接近或跌破近 20 日低點');
  const ch=(p/c[L-1]-1)*100;if(v5>v20*1.3&&ch>0)bull.push('近 5 日量增，而且今天收紅');if(v5>v20*1.3&&ch<0)bear.push('近 5 日量增，而且今天收黑（賣壓出籠）');
  if(v5<v20*0.7)(m20&&p>m20?bull:bear).push(p>m20?'量縮整理，賣壓不大':'量縮下跌，買盤觀望');
  if(x.f20!=null){if(x.f20>0)bull.push(`外資近 20 日買超 ${C.fmt(x.f20)} 張`);else if(x.f20<0)bear.push(`外資近 20 日賣超 ${C.fmt(-x.f20)} 張`)}
  if(x.t20!=null){if(x.t20>0)bull.push(`投信近 20 日買超 ${C.fmt(x.t20)} 張`);else if(x.t20<0)bear.push(`投信近 20 日賣超 ${C.fmt(-x.t20)} 張`)}
  if(x.fstreak)(x.fstreak.startsWith('連買')?bull:bear).push('外資'+x.fstreak);
  if(x.pe>0){if(x.pe<12)bull.push(`本益比 ${x.pe.toFixed(1)} 倍，評價偏低`);else if(x.pe>40)bear.push(`本益比 ${x.pe.toFixed(1)} 倍，評價偏高`)}
  if(x.y>=4)bull.push(`殖利率 ${x.y.toFixed(1)}%，有配息支撐`);
  if(x.ud!=null){if(x.ud>=1.3)bull.push(`近 20 日上漲日成交量是下跌日的 ${x.ud} 倍，有資金流入`);else if(x.ud<=0.75)bear.push(`近 20 日下跌日成交量較大（比值 ${x.ud}），有資金流出`)}
  if(x.a200!=null)(x.a200?bull:bear).push(x.a200?'在 200 日線之上，長期趨勢向上':'在 200 日線之下，長期趨勢向下');
  const sc=bull.length-bear.length;const view=sc>=3?'偏多':sc>=1?'中性偏多':sc<=-3?'偏空':sc<=-1?'中性偏空':'中性';
  return{bull,bear,view,m20,m60,hi20,lo20,p}};

/* 參考進出場：純規則，不是買賣建議 */
C.plans=(r,F,unit='元')=>{const p=F.p,atr=C.ATR(r)||p*0.02,hi60=Math.max(...r.slice(-60).map(z=>z[2])),lo60=Math.min(...r.slice(-60).map(z=>z[3]));
  const today=r[r.length-1];const up=p>F.m20;
  const sup=up?Math.max(F.m20,F.lo20):F.lo20;const res=p>=F.hi20*0.99?hi60:F.hi20;
  const rr=(e,s,t)=>t>e&&e>s?((t-e)/(e-s)).toFixed(1):'—';
  const swEntry=p,swStop=Math.min(today[3],p-atr*0.8),swT=p+atr;
  const ltE1=p,ltE2=Math.max(sup,F.m60||sup),ltE3=Math.min(lo60,ltE2*0.95);
  return [
   {k:'隔日沖',rows:[['進場參考',`尾盤 ${C.px(swEntry)} 附近（只在今天強勢收高時才考慮）`],['隔天出場',`開盤就看：開高可分批賣；開平或開低、跌破 ${C.px(today[4]-atr*0.3)} 先出場`],['停損參考',`${C.px(swStop)}（今天低點或 0.8 倍 ATR）`],['目標參考',`${C.px(swT)}（約 1 倍 ATR）`]],note:'隔日沖賺的是隔天開盤的慣性，持有不超過一天。大盤或美股前一晚大跌時，強勢股也常開低。'},
   {k:'當沖',rows:[['平均震幅',`每日約 ${C.px(atr)} ${unit}（${(atr/p*100).toFixed(1)}%）`],['做多參考',`突破開盤後 15 分鐘高點再進，停損設在該高點下方 ${C.px(atr*0.4)}`],['做空參考',`跌破開盤後 15 分鐘低點，停損設在該低點上方 ${C.px(atr*0.4)}（需能先賣後買）`],['原則','當天一定平倉，賠到停損就出，不要攤平']],note:'當沖靠波動，方向錯得快。手續費和交易稅會吃掉利潤，新手建議先用模擬或小量練習。'},
   {k:'波段',rows:[['趨勢',up?'股價在 20 日線之上，偏多':'股價在 20 日線之下，偏空，等站回再說'],['拉回進場參考',up?`${C.px(sup)}–${C.px(sup*1.02)}（20 日線或近期支撐附近）`:`等收盤站回 ${C.px(F.m20)} 再考慮`],['停損參考',`${C.px(sup-atr)}（支撐下方 1 倍 ATR）`],['目標參考',`${C.px(res)}，風險報酬比約 ${rr(up?sup*1.01:F.m20,sup-atr,res)}`]],note:'波段持有幾天到幾週。進場前先決定停損，跌破就執行。'},
   {k:'長期',rows:[['分批買法','分 3 批，每批約 1/3'],['第一批',`現價 ${C.px(ltE1)} 附近`],['第二批',`回到 ${C.px(ltE2)} 附近（中期均線／支撐）`],['第三批',`${C.px(ltE3)} 附近，或確認營收、獲利持續成長時`],['重新評估',`跌破 ${C.px(lo60*0.92)}（60 日低點再下 8%）或基本面轉差時`]],note:'長期投資看的是公司能不能持續賺錢。買之前請看月營收、財報與產業前景，也不要把太多資金放在單一股票。'}
  ]};

/* 個股快覽視窗 */
let modal=null,charts=[];
function ensure(){if(modal)return modal;modal=document.createElement('div');modal.className='qv-wrap';modal.innerHTML='<div class="qv" role="dialog" aria-modal="true" aria-label="個股快覽"><button class="qv-x" aria-label="關閉">×</button><div class="qv-body"></div></div>';document.body.appendChild(modal);
  modal.addEventListener('click',e=>{if(e.target===modal||e.target.classList.contains('qv-x'))C.closeQuick()});document.addEventListener('keydown',e=>{if(e.key==='Escape')C.closeQuick()});return modal}
C.closeQuick=()=>{if(!modal)return;modal.classList.remove('on');charts.forEach(c=>{try{c.remove()}catch(e){}});charts=[];document.body.style.overflow=''};
C.openQuick=async o=>{const m=ensure();const b=m.querySelector('.qv-body');m.classList.add('on');document.body.style.overflow='hidden';
  b.innerHTML=`<h3 style="font-size:24px">${C.esc(o.name)} <span class="mute" style="font-size:16px">${C.esc(o.code)}</span></h3><p class="mute">讀取資料中…</p>`;
  let r=o.rows;if(!r&&o.load)try{r=await o.load()}catch(e){}
  if((o.unit||'元')==='元'&&C.liveRows)try{r=C.liveRows(o.code,r)}catch(e){}
  if(!r||r.length<8){b.innerHTML=`<h3 style="font-size:24px">${C.esc(o.name)} ${C.esc(o.code)}</h3><p class="mute">抓不到這檔股票的歷史資料。</p>${o.links||''}`;return}
  const F=C.factors(r,o.extra||{}),c=r.map(z=>z[4]),L=c.length-1,p=c[L],ch=p-c[L-1];const sd=C.vol(r);const days=C.futDays((r&&r.liveDate)||o.lastDate||r[L][0]);const cn=C.cone(p,sd,days),e=cn[cn.length-1];
  const P=C.plans(r,F,o.unit||'元');
  b.innerHTML=`<div class="qv-head"><h3 style="font-size:26px">${C.esc(o.name)} <span class="mute" style="font-size:16px">${C.esc(o.code)}</span></h3>
   <span class="num ${C.sg(ch)}" style="font-size:30px;font-weight:800">${C.px(p)}</span><span class="num ${C.sg(ch)}" style="font-weight:700">${C.pm(ch,2)}（${C.pm(ch/c[L-1]*100,2)}%）</span><span class="tag">判斷：${F.view}</span>${r.live?`<span class="tag" style="color:var(--acc)">● 盤中即時 ${C.esc(r.live)}</span>`:""}</div>
   ${r.length<30?`<p class="note" style="margin:6px 0">⚠️ 新上市股票：目前只有 ${r.length} 天的資料，60 日線、長期型態等指標還算不出來，分析和預測的準度比一般股票低，會隨著天數增加慢慢變準。</p>`:''}<div class="qv-chart" id="qvK"></div><div class="legend"><span><i style="background:#e0a800"></i>MA5</span><span><i style="background:#2f7de1"></i>MA20</span><span><i style="background:#9b51e0"></i>MA60</span><span><i style="background:var(--acc)"></i>未來 10 日預測區間</span></div>
   <div class="qv-grid"><div class="qv-box"><b class="up">利多因素（${F.bull.length}）</b><ul>${F.bull.map(t=>`<li>${C.esc(t)}</li>`).join('')||'<li class="mute">目前沒有明顯利多</li>'}</ul></div>
   <div class="qv-box"><b class="dn">利空因素（${F.bear.length}）</b><ul>${F.bear.map(t=>`<li>${C.esc(t)}</li>`).join('')||'<li class="mute">目前沒有明顯利空</li>'}</ul></div></div>
   <div class="qv-box" style="margin-top:12px"><b>未來 10 個交易日預測區間</b><div class="qv-fc"><span>68% 機率：<b>${C.px(e.l1)} – ${C.px(e.u1)}</b></span><span>95% 機率：<b>${C.px(e.l2)} – ${C.px(e.u2)}</b></span><span class="mute">依近 30 日波動度推算，不是目標價</span></div></div>
   ${o.checks?`<div class="qv-box" style="margin-top:12px"><b>條件檢查：符合哪些選股清單</b>${o.checks}</div>`:''}
   <div class="qv-box" style="margin-top:12px;display:none"><b>參考進出場（規則計算，不是買賣建議）</b><div class="tabs" role="group">${P.map((x,i)=>`<button class="tab" data-pl="${i}" aria-pressed="${i===(o.plan||0)}">${x.k}</button>`).join('')}</div><div id="qvPlan"></div></div>
   ${o.related?`<div class="qv-box" style="margin-top:12px"><b>台美連動：點了直接切換到另一個市場看</b><div class="rels">${o.related}</div></div>`:''}
   ${o.note?`<p class="note">${C.esc(o.note)}</p>`:''}${o.links||''}`;
  const showPlan=i=>{const x=P[i];b.querySelector('#qvPlan').innerHTML=`<table><tbody>${x.rows.map(rw=>`<tr><th style="width:7em">${rw[0]}</th><td>${C.esc(rw[1])}</td></tr>`).join('')}</tbody></table><p class="note">${x.note}</p>`;b.querySelectorAll('[data-pl]').forEach(t=>t.setAttribute('aria-pressed',t.dataset.pl==i))};
  b.querySelectorAll('[data-pl]').forEach(t=>t.onclick=()=>showPlan(+t.dataset.pl));showPlan(o.plan||0);
  if(typeof LightweightCharts==='undefined'){b.querySelector('#qvK').innerHTML='<p class="mute">圖表元件沒有載入。</p>';return}
  try{const el=b.querySelector('#qvK');const ch2=LightweightCharts.createChart(el,{autoSize:true,layout:{background:{type:'solid',color:'transparent'},textColor:C.css('--mute')},grid:{vertLines:{visible:false},horzLines:{color:C.css('--soft')}},rightPriceScale:{borderVisible:false},timeScale:{borderVisible:false}});charts.push(ch2);
   const T=o.time||(d=>d);const up=C.css('--up'),dn=C.css('--dn'),acc=C.css('--acc');
   const cs=ch2.addCandlestickSeries({upColor:up,downColor:dn,borderUpColor:up,borderDownColor:dn,wickUpColor:up,wickDownColor:dn,priceLineVisible:false});cs.setData(r.map(z=>({time:T(z[0]),open:z[1],high:z[2],low:z[3],close:z[4]})));cs.priceScale().applyOptions({scaleMargins:{top:.06,bottom:.22}});try{C.onQuickChart&&C.onQuickChart(cs,r,o,b,ch2)}catch(e){console.warn(e)}
   const line=(a,col,st=0,w=1)=>{const s=ch2.addLineSeries({color:col,lineWidth:w,lineStyle:st,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});s.setData(a)};
   [[5,'#e0a800'],[20,'#2f7de1'],[60,'#9b51e0']].forEach(([n,col])=>{const s=C.SMA(c,n);line(r.map((z,i)=>s[i]==null?null:{time:T(z[0]),value:s[i]}).filter(Boolean),col)});
   const lt=T(r[L][0]);['u1','l1'].forEach(k=>line([{time:lt,value:p},...cn.map(x=>({time:x.d,value:x[k]}))],acc,2,2));['u2','l2'].forEach(k=>line([{time:lt,value:p},...cn.map(x=>({time:x.d,value:x[k]}))],acc,3,1));
   const v=ch2.addHistogramSeries({priceScaleId:'v',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false});ch2.priceScale('v').applyOptions({scaleMargins:{top:.82,bottom:0},visible:false});v.setData(r.map(z=>({time:T(z[0]),value:z[5],color:z[4]>=z[1]?up:dn})));
   ch2.timeScale().fitContent()}catch(err){console.warn(err)}
};
C.injectCSS=()=>{const s=document.createElement('style');s.textContent=`.spk{vertical-align:middle}.qv-wrap{position:fixed;inset:0;background:rgba(0,0,0,.55);display:none;align-items:flex-start;justify-content:center;padding:24px 12px;z-index:20;overflow-y:auto}.qv-wrap.on{display:flex}.qv{position:relative;background:var(--bg);color:var(--ink);width:min(980px,100%);padding:22px;border-top:6px solid var(--acc)}.qv-x{position:absolute;top:8px;right:8px;width:44px;height:44px;border:0;background:none;color:var(--ink);font-size:28px;cursor:pointer}.qv-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;padding-right:40px}.qv-chart{position:relative;height:360px;margin-top:10px;border-top:2px solid var(--line)}.qv-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}.qv-box{background:var(--panel);padding:12px 14px}.qv-box ul{margin:6px 0 0;padding-left:1.2em;font-size:15px}.qv-box li{margin:3px 0}.qv-fc{display:flex;flex-wrap:wrap;gap:6px 22px;margin-top:6px;font-size:15px}.qv-box table{margin-top:8px}.qv-box th{font-weight:700;border-bottom:1px solid var(--soft);vertical-align:top}.ck{display:grid;gap:6px;margin-top:8px;font-size:14px}.ck div{display:grid;grid-template-columns:5.5em minmax(0,1fr);gap:8px}.ck .ok{color:var(--up);font-weight:700}.ck .no{color:var(--mute);font-weight:700}.rels{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.rel{min-height:40px;padding:0 12px;border:2px solid var(--line);background:var(--bg);color:var(--ink);font-weight:700;cursor:pointer}.rel:hover{background:var(--ink);color:var(--bg)}.nm-btn{background:none;border:0;padding:0;color:inherit;font:inherit;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px;min-height:32px}@media(max-width:640px){.qv-grid{grid-template-columns:1fr}.qv-chart{height:280px}}`;document.head.appendChild(s)};
/* 條件檢查表 */
C.checkHTML=list=>`<div class="ck">${list.map(x=>`<div><span class="${x.ok?'ok':'no'}">${x.ok?'✓ 符合':'✗ 不符合'}</span><span><b>${x.k}</b>：${x.ok?'全部條件都過':'卡在 '+C.esc(x.fail.join('、'))}</span></div>`).join('')}</div>`;
C.TWN={'2330':'台積電','2317':'鴻海','2382':'廣達','3231':'緯創','6669':'緯穎','3711':'日月光投控','2408':'南亞科','2344':'華邦電','3008':'大立光','4938':'和碩','2454':'聯發科','2345':'智邦','2308':'台達電','3665':'貿聯-KY','1536':'和大','2356':'英業達','2324':'仁寶','3443':'創意','3661':'世芯-KY'};
C.US2TW={NVDA:['2330','2317','2382','3231','6669'],AMD:['2330','3711','3231'],AVGO:['2330','3443','3661'],MU:['2408','2344'],AAPL:['2317','3008','2330','4938'],TSM:['2330'],MSFT:['2382','6669'],GOOGL:['2382','6669','2330'],META:['2382','6669'],AMZN:['6669','2382'],TSLA:['2308','3665','1536'],ARM:['2330','2454'],QCOM:['2330','3711'],SMCI:['3231','2356'],DELL:['3231','2324'],ANET:['2345'],ASML:['2330']};
C.USN={NVDA:'輝達',AMD:'超微',AVGO:'博通',MU:'美光',AAPL:'蘋果',TSM:'台積電 ADR',MSFT:'微軟',GOOGL:'Alphabet',META:'Meta',AMZN:'亞馬遜',TSLA:'特斯拉',ARM:'安謀',QCOM:'高通',SMCI:'美超微',DELL:'戴爾',ANET:'Arista',ASML:'艾司摩爾'};
C.TW2US={};for(const [u,arr] of Object.entries(C.US2TW))for(const t of arr)(C.TW2US[t]=C.TW2US[t]||[]).push(u);
C.relTW=u=>(C.US2TW[u]||[]).map(t=>`<button class="rel" data-goto="tw:${t}">${C.TWN[t]||t} ${t}</button>`).join('');
C.relUS=t=>(C.TW2US[t]||[]).map(u=>`<button class="rel" data-goto="us:${u}">${C.USN[u]||u} ${u}</button>`).join('');
window.SC=C;
})();
