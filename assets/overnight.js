/* 🌙 隔日沖：今天收盤前買、明天開盤賣，模型挑「明天比較可能開高」的（ai/overnight.py，每天收盤後重算） */
(function(){
let OV=null;const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);const pf=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(2)+'%';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fx=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||32.5}catch(e){return 32.5}};
function load(){return fetch('data/overnight.json?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>OV=j).catch(()=>null)}
function verdict(m,B){const gross=B.top_open+(OV[m].cost||0),gall=B.all_open+(OV[m].cost||0);const sig=(B.edge_t||0)>=2&&(B.ic_t||0)>=2;
  if(B.top_open>0&&sig)return `<b class="up">✅ 回測有效：前 10 名明天開盤賣，扣完成本平均 ${pf(B.top_open)}、賺錢的比例 ${Math.round(B.top_open_win*100)}%（全部股票平均 ${pf(B.all_open)}）。</b>`;
  return `<b>⚠️ 老實說：回測（最近 ${B.days} 個交易日）${m==='us'?'美股這個模型挑的沒有比隨便挑好':'模型挑的前 10 名比平均好一點'}：前 10 名明天開盤賣，<u>還沒扣成本</u>平均 ${pf(gross)}（全部股票 ${pf(gall)}），<u>扣掉一買一賣成本約 ${f(OV[m].cost,2)}% 之後</u>平均 ${pf(B.top_open)}、賺錢的比例 ${Math.round(B.top_open_win*100)}%。${m==='us'?'':'差距在統計上還不夠可靠（t='+f(B.edge_t,1)+'，要 2 以上）。'}所以這份清單是「明天比較可能開高」的排序，不是穩賺；成本會吃掉大部分。</b>`}
function rows(m){const M=OV&&OV[m];if(!M||!M.s)return '<p class="s">資料準備中。</p>';const $$=m==='us'?'$':'';
  return `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;opacity:.75"><th>#</th><th>股票</th><th style="text-align:right">收盤</th><th style="text-align:right">預估明天開盤</th><th style="text-align:right">明天碰到 +${f(M.tgt,1)}%</th><th style="text-align:right">預估明天收盤</th></tr></thead><tbody>
  ${M.s.slice(0,15).map((r,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-oq="${esc(r.c)}" style="font-weight:800">${esc(r.n)} <span style="opacity:.65">${esc(r.c)}</span></button><div class="s" style="margin:0">今天 ${pf(r.r1)}${(()=>{const w=(r.why||[]).filter(x=>!/^今天/.test(x));return w.length?'｜'+w.map(esc).join('、'):''})()}</div></td>
   <td style="text-align:right">${$$}${f(r.p)}${m==='us'?`<div class="s" style="margin:0">NT$${Math.round(r.p*fx()).toLocaleString('zh-TW')}</div>`:''}</td><td style="text-align:right" class="${r.po>0?'up':'dn'}"><b>${pf(r.po)}</b><div class="s" style="margin:0">${$$}${f(r.p*(1+r.po/100))}</div></td><td style="text-align:right"><b>${Math.round(r.pt*100)}%</b><div class="s" style="margin:0">${$$}${f(r.p*(1+M.tgt/100))}</div></td><td style="text-align:right" class="${r.pc>0?'up':'dn'}">${pf(r.pc)}</td></tr>`).join('')}</tbody></table></div>`}
function html(m){const M=OV&&OV[m];if(!M)return '';const B=M.bt||{};
  return `<section class="band sep" id="${m}Ov" data-jump="🌙 隔日沖" style="border:3px solid #6366f1;border-radius:12px;padding:12px 14px;margin:10px 0">
  <h2 style="margin:0">🌙 隔日沖：明天比較可能開高的（${m==='us'?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0">模型看每檔今天收盤的 K 線、量能、位置、大盤，排出「明天開盤比今天收盤高」可能性最高的。用 ${esc(M.asof)} 收盤資料算的，給它的「下一個交易日」用（每天${m==="us"?"美股":"台股"}收盤後自動換新）${m==='tw'?'｜已排除漲停、跌停鎖住買不到的｜只看近 20 天每天成交值 2 億以上的':'｜已排除槓桿、反向 ETF'}</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14px;line-height:1.6"><b>做法（條件，不是指令）</b>：${m==='us'?'美股收盤前（台灣 04:30–05:00，夏令 03:30–04:00）買；隔天':'今天 13:20 前（收盤前）買；明天'}<b>開盤就賣</b>（回測開盤賣比抱到收盤好很多：表格最右邊「預估明天收盤」大多比開盤差）。明天開低超過一個停損（例如 -2%）也直接走，不要凹。</div>
  <p style="font-size:14px;margin:6px 0">${verdict(m,B)}</p>
  ${rows(m)}
  <p class="s" style="margin:6px 0 0">「明天碰到 +${f(M.tgt,1)}%」＝明天盤中最高價碰到今天收盤 +${f(M.tgt,1)}% 的機率（回測前 10 名實際碰到 ${Math.round((B.top_touch||0)*100)}%、全部股票 ${Math.round((B.all_touch||0)*100)}%；模型自己估 ${Math.round((B.pred_touch||0)*100)}%，有點偏樂觀）。不是買賣建議。</p></section>`}
/* 台股：10 年資料的尾盤模型（ai/ovpro.py），13:06／13:12／13:18 用即時價算 */
let PRE=null;
async function loadP(){const L=[];const a=await FRESH('live','pre.json').catch(()=>null);if(a&&a.s)L.push(a);
  try{const x=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ovm/pre_close.json?t='+Math.floor(Date.now()/3e5));if(x.ok)L.push(await x.json())}catch(e){}
  L.sort((x,y)=>x.d<y.d?1:x.d>y.d?-1:0);if(L[0]){PRE=L[0];const m=L.find(x=>x.real);if(m&&!PRE.real)PRE.real=m.real;PRE.last=L[1]}}
const dz=d=>(+d.slice(4,6))+'/'+(+d.slice(6,8));
function htmlTW(){const P=PRE;if(!P)return '';const B=P.bt,T5=B.top5,T3=B.top3,L=(B.lvl||[])[P.lv]||[];const n=new Date(Date.now()+288e5),td=n.toISOString().slice(0,10).replace(/-/g,''),m=n.getUTCHours()*60+n.getUTCMinutes();const pre=+P.t.slice(11,13)*60+ +P.t.slice(14,16)<815,isT=P.d===td;
  const st=isT&&pre&&m<805?`<b class="up">✅ 今天 ${esc(P.t.slice(11,16))} 用即時價算的，13:25 前都還來得及。</b>`:isT?`<b>今天（${dz(P.d)}）的名單。</b>已經收盤，現在是給你看明天開盤會怎樣，不是叫你現在買。`:`<b>這是上一個交易日（${dz(P.d)}）的名單。</b>今天的會在 13:06 左右出來，13:12 推播到手機。`;
  const lvT=P.lv>=4?'強':P.lv>=2?'普通':'弱';const Y=Object.entries(T5.yr||{}).filter(([,v])=>v[2]>60);const Q=P.real||{};
  return `<section class="band sep" id="twOv" data-jump="🌙 隔日沖" style="border:3px solid #6366f1;border-radius:12px;padding:12px 14px;margin:10px 0">
  <h2 style="margin:0">🌙 尾盤隔日沖：收盤前買、明天開盤賣</h2>
  <p class="s" style="margin:4px 0">用 10 年資料練的新模型，每個交易日 13:06、13:12、13:18 用即時價重算。</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14.5px;line-height:1.6">${st}<br>今天的強度：<b>${lvT}</b>${L[3]!=null?`。過去這種強度有 ${L[2]} 天，前 5 名扣成本平均 <b class="${L[3]>0?'up':'dn'}">${pf(L[3])}</b>，${L[4]}% 賺錢`:''}。</div>
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14.5px"><thead><tr style="text-align:left;opacity:.75"><th>#</th><th>股票</th><th style="text-align:right">名單價格</th><th style="text-align:right">平常一天震幅</th></tr></thead><tbody>${P.s.slice(0,10).map((x,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd);${i===5?'border-top:3px solid #6366f1':''}"><td>${i+1}</td><td><button class="nm-btn" data-oq="${esc(x.c)}" style="font-weight:800">${esc(x.n)} <span style="opacity:.65">${esc(x.c)}</span></button><div class="s" style="margin:0">當天 <span class="${x.r1>0?'up':'dn'}">${pf(x.r1)}</span>${x.why.length?'｜'+x.why.slice(0,3).map(esc).join('、'):''}</div></td><td style="text-align:right">${f(x.p)}</td><td style="text-align:right">${f(x.atr,1)}%</td></tr>`).join('')}</tbody></table></div>
  <div class="pc" style="padding:10px 12px;margin:10px 0 6px;font-size:14.5px;line-height:1.65"><b>規則（條件，不是指令）</b><br>・收盤前買，<b>明天 9:00 開盤就賣</b>，漲跌都賣。考試只驗證這種做法，抱到收盤就沒有明顯優勢。<br>・平均分散到 5 檔比押 1 檔穩。漲停、跌停、處置股已經排除。<br>・長假前（例如春節）和重大消息前，風險特別大。</div>
  <h3 style="margin:12px 0 2px;font-size:16px">📊 考試成績（${esc(B.from.slice(0,4))}～${esc(B.to.slice(0,4))}，${B.days} 個交易日，沒偷看答案）</h3>
  <table style="width:100%;border-collapse:collapse;font-size:14px"><tr style="opacity:.75;text-align:right"><th style="text-align:left">每天買</th><th>平均每天</th><th>賺錢比例</th><th>最慘一天</th></tr>${[['前 3 名',T3],['前 5 名',T5],['前 10 名',B.top10]].map(([a,t])=>`<tr style="text-align:right;border-bottom:1px solid var(--soft,#ddd)"><td style="text-align:left">${a}</td><td class="${t.net>0?'up':'dn'}"><b>${pf(t.net)}</b></td><td>${t.win}%</td><td class="dn">${pf(t.min)}</td></tr>`).join('')}<tr style="text-align:right;border-bottom:1px solid var(--soft,#ddd)"><td style="text-align:left">全部股票</td><td class="${B.all[0]>0?'up':'dn'}">${pf(B.all[0])}</td><td>${B.all[1]}%</td><td>—</td></tr></table>
  <p class="s" style="margin:6px 0">已扣成本 ${f(B.cost,2)}%（手續費約 5 折＋證交稅）。手續費沒打折的話，每次要再少約 0.13%。前 5 名每年平均：${Y.map(([y,v])=>`${y} 年 ${pf(v[0])}`).join('、')}。</p>
  <p class="s" style="margin:6px 0"><b>上線後的真實成績：</b>${Q.days?`${Q.days} 天、${Q.n} 筆，平均 ${pf(Q.net)}，${Q.win}% 賺錢${Q.days<40?'（天數還少，先不要當真）':''}`:'剛上線，還沒有紀錄。每天會自動對答案'}。</p>
  ${Q.last&&Q.last.length?`<details><summary style="cursor:pointer;font-weight:700">看最近幾天</summary>${Q.last.slice().reverse().map(x=>`<div class="s" style="margin:4px 0">${dz(x.d)}：${x.p.map((p,i)=>`${esc(p[1])} <span class="${x.r[i]>0?'up':'dn'}">${pf(x.r[i])}</span>`).join('、')}</div>`).join('')}</details>`:''}
  <p class="s" style="margin:6px 0 0">⚠️ 每次賺的很小，大約 10 檔裡有 4 檔會賠。遇到突發大跌（像 2025 年 4 月關稅），一個晚上可能賠約 10% 而且賣不掉；過去連續回檔最深約 ${f(T5.dd,0)}%。股票名單是現在還在的公司，考試成績會偏好看一點。不是買賣建議。</p></section>`}
function mount(){if(PRE){const V=document.getElementById('twView');if(V){const t=document.createElement('div');let h='';try{h=htmlTW()}catch(e){console.warn('pre',e)}t.innerHTML=h;const n=t.firstElementChild,o=document.getElementById('twOv');if(n){if(o){const d=o.querySelector('details'),e=n.querySelector('details');if(d&&e)e.open=d.open;o.replaceWith(n)}else V.appendChild(n)}}}
  if(!OV)return;(PRE?[['us','usView','usRadar']]:[['us','usView','usRadar'],['tw','twView','twRadar']]).forEach(([m,v,after])=>{const V=document.getElementById(v);if(!V)return;const h=html(m);if(!h)return;const id=m+'Ov';const old=document.getElementById(id);const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;
  if(old)old.replaceWith(n);else{const A=document.getElementById(after);if(A&&A.parentNode===V)A.after(n);else V.insertBefore(n,V.firstChild)}})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-oq]');if(!b)return;e.preventDefault();e.stopPropagation();const c=b.dataset.oq;if(/^[A-Z]/.test(c)&&window.GOUS)GOUS(c);else if(window.TWQ)TWQ(c)},true);
load().then(()=>{mount();setTimeout(mount,4000);setInterval(()=>{if(!document.hidden)mount()},120000)});setInterval(()=>load().then(mount),20*60000);
window.OVN={load,mount};window.OVDATA=()=>PRE?{...(OV||{}),tw:{pro:1,asof:PRE.d,bt:PRE.bt,s:PRE.s.map(x=>({...x,po:x.g}))}}:OV;window.PREDATA=()=>PRE;loadP().then(mount);setInterval(()=>{if(!document.hidden)loadP().then(mount)},60000);
})();
