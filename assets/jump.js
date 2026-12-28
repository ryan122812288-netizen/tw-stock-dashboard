/* ⚡ 大變動預警（ai/jump.py，10 年日 K、樣本外回測）：哪些股票接下來 5 天最可能突然大漲「或」大跌。
   回測結論：抓得到「誰快要大動」，但美股抓不到方向，所以漲跌機率一定要並排顯示。取代舊的「爆發候選」顯示。 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/alpha/jump.json';let J=null;const op=new Set();
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const p0=v=>v==null||!isFinite(v)?'—':Math.round(v*100)+'%';const p1=v=>v==null||!isFinite(v)?'—':(v*100).toFixed(1)+'%';
const nm=(c,n)=>/^[A-Z]/.test(c)?((window.USK&&USK()&&USK()[c]||[])[0]||n||c).replace(/,? (Inc|Corp).*$/,''):n;
const load=()=>fetch(RAW+'?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>{if(j)J=j}).catch(()=>{});
const rk=v=>v<=10?`模型排在全市場前 ${Math.max(1,Math.round(v))}%（有列入名單）`:v<=35?`模型排在全市場前 ${Math.round(v)}%（有點徵兆，但不在前 10%）`:'模型沒看出來';
const lim=m=>m==='us'?8:7;
function dirTxt(m){const d=J[m].dir;const ok=d.auc_day>=0.58&&d.auc>=0.58;return {ok,t:ok?`事先猜它是漲還是跌，猜對 <b>${p0(d.hit)}</b>（全部猜漲也有 ${p0(d.up)}），只有一點參考價值`:`事先猜它是漲還是跌，猜對 <b>${p0(d.hit)}</b>，跟丟銅板差不多`}}
function sec(m){const M=J&&J[m];if(!M||!M.s)return '';const u=M.bt.up5,d=M.bt.dn5,u1=M.bt.up1;const L=Object.entries(M.s).map(([c,v])=>({c,n:nm(c,v[0]),u1:v[1],d1:v[2],u5:v[3],d5:v[4],k:v[5]})).filter(x=>!/倍/.test(x.n)).sort((a,b)=>b.k-a.k);
  const N=op.has(m)?40:15,X=lim(m);const G=(M.gap||[]).find(g=>g.lo===0.05);
  const ex=(m==='us'?['NVDA','AMD','MU','TSLA']:['2330','2454','2303','4927']).map(c=>[c,((M.cases||{})[c]||[]).slice(-1)[0]]).filter(x=>x[1]);
  return `<section class="band sep" id="${m}Jump" data-jump="⚡ 大變動預警" style="border:3px solid #a855f7;border-radius:12px;padding:12px 14px;margin:10px 0"><h2 style="margin:0">⚡ 大變動預警：接下來 5 天最可能突然大漲或大跌（${m==='us'?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0">「大漲／大跌」＝單日收盤 ±${X}% 以上。用 ${esc(M.asof)} 收盤資料，每天自動重算。</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14.5px;line-height:1.65"><b>能提前預測嗎？${esc(M.from.slice(0,4))} 年底到現在的回測：</b><br>
  ✅ <b>「誰快要大動」看得出來</b>：每天排最前面的 20 檔，5 天內真的出現單日大漲的有 <b>${p0(u.top20)}</b>（一般股票 ${p1(u.base)}）；所有單日大漲裡，<b>${p0(u1.cap10)}</b> 前一天就在模型的前 10% 名單裡。<br>
  ⚠️ <b>但同一批股票 5 天內單日大跌的也有 ${p0(u.top20_opp)}</b>（一般 ${p1(d.base)}）。<br>
  ${dirTxt(m).ok?'🔸':'❌'} <b>方向</b>：${dirTxt(m).t}。<br>
  ${G?`❌ <b>看到開盤跳空 5–8% 才追</b>：開盤買、收盤賣平均 ${G.oc>0?'+':''}${G.oc}%（還沒扣成本），賺錢比例 ${p0(G.win)}。<br>`:''}
  <b>怎麼用</b>：想做的先放觀察名單、部位縮小、停損先想好；手上已經有的，要知道它可能突然大跌。</div>
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;opacity:.75"><th>#</th><th>股票</th><th style="text-align:right">5 天內<br>單日大漲</th><th style="text-align:right">5 天內<br>單日大跌</th><th style="text-align:right">明天就<br>大漲／大跌</th></tr></thead><tbody>${L.slice(0,N).map((x,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-oq="${esc(x.c)}" style="font-weight:800;text-align:left">${esc(x.n)} <span style="opacity:.65">${esc(x.c)}</span></button></td><td style="text-align:right" class="up"><b>${Math.round(x.u5)}%</b></td><td style="text-align:right" class="dn"><b>${Math.round(x.d5)}%</b></td><td style="text-align:right"><span class="up">${Math.round(x.u1)}%</span>／<span class="dn">${Math.round(x.d1)}%</span></td></tr>`).join('')}</tbody></table></div>
  <button data-jmo="${m}" style="margin-top:8px;min-height:36px;padding:0 14px;font-weight:700;border:2px solid var(--line,#111);background:none;color:inherit;border-radius:8px">${op.has(m)?'收起':'看前 40 名'}</button>
  ${ex.length?`<p style="font-size:14px;margin:8px 0 0"><b>實際例子（大漲的前一天，模型怎麼看）</b></p><ul style="margin:2px 0;padding-left:1.2em;font-size:14px;line-height:1.6">${ex.map(([c,x])=>`<li>${esc(nm(c,(M.s[c]||[c])[0]))} ${esc(x[0].slice(5).replace('-','/'))} 漲 ${x[1]}%：前一天${rk(x[2])}，當時估隔天大漲 ${x[3]}%、大跌 ${x[4]}%</li>`).join('')}</ul>`:''}
  <p class="s" style="margin:6px 0 0">機率用回測的實際比例校正。財報、政策、突發新聞事先看不到；股票名單是現在還在交易的，歷史數字會偏樂觀一點。不是買賣建議。</p></section>`}
let busy=false;function mount(){if(!J)return;busy=true;[['us','usView'],['tw','twView']].forEach(([m,v])=>{const V=document.getElementById(v);if(!V)return;let h='';try{h=sec(m)}catch(e){console.warn('jump',e)}if(!h)return;const o=document.getElementById(m+'Jump');if(o&&o._h===h)return;const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;o?o.replaceWith(n):V.appendChild(n);
  if(m==='tw'){const s=document.getElementById('aiSurge');if(s)s.style.setProperty('display','none','important')}});busy=false}
document.addEventListener('click',e=>{const b=e.target.closest('[data-jmo]');if(!b)return;const k=b.dataset.jmo;op.has(k)?op.delete(k):op.add(k);mount()});
/* 給 🧭 綜合結論用的一行 */
window.JUMPRAW=()=>J;window.JUMP=c=>{const m=/^[A-Z]/.test(c)?'us':'tw',M=J&&J[m],v=M&&M.s&&M.s[c];if(!v)return '';const bu=M.bt.up5.base*100,bd=M.bt.dn5.base*100,r=(v[3]+v[4])/(bu+bd);const cs=((M.cases||{})[c]||[]).slice(-1)[0];
  return `<b>${r>=3?'⚡ 很容易突然大動':r>=1.5?'比一般股票容易大動':r>=0.6?'跟一般股票差不多':'不太會突然大動'}</b>：5 天內單日漲 ${lim(m)}% 以上的機率 <b class="up">${v[3]}%</b>、跌 ${lim(m)}% 以上 <b class="dn">${v[4]}%</b>（一般股票 ${bu.toFixed(1)}%／${bd.toFixed(1)}%）。${dirTxt(m).ok?'':'方向猜不到。'}${cs?`<span class="s">上次大漲 ${esc(cs[0].slice(5).replace('-','/'))}（+${cs[1]}%），前一天${rk(cs[2])}。</span>`:''}`};
load().then(()=>{mount();setTimeout(mount,5000)});setInterval(()=>load().then(mount),30*6e4);
})();
