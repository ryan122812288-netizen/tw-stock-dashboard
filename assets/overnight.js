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
function mount(){if(!OV)return;[['us','usView','usRadar'],['tw','twView','twRadar']].forEach(([m,v,after])=>{const V=document.getElementById(v);if(!V)return;const h=html(m);if(!h)return;const id=m+'Ov';const old=document.getElementById(id);const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;
  if(old)old.replaceWith(n);else{const A=document.getElementById(after);if(A&&A.parentNode===V)A.after(n);else V.insertBefore(n,V.firstChild)}})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-oq]');if(!b)return;e.preventDefault();e.stopPropagation();const c=b.dataset.oq;if(/^[A-Z]/.test(c)&&window.GOUS)GOUS(c);else if(window.TWQ)TWQ(c)},true);
load().then(()=>{mount();setTimeout(mount,4000);setInterval(()=>{if(!document.hidden)mount()},120000)});setInterval(()=>load().then(mount),20*60000);
window.OVN={load,mount};window.OVDATA=()=>OV;
})();
