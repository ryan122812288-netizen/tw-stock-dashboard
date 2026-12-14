/* ⚡ 美股即時當沖訊號（只做多）：讀 us_live.json 的 sig（盤中每 2 分鐘）。
   上面：持有中的訊號；中間：觀察名單（還沒突破，列出突破價）；下面：已結束的訊號（整天保留，標「不要再買」）。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fx=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||32.5}catch(e){return 32.5}};
const risk=()=>{try{return +localStorage.getItem('risk-twd')||3000}catch(e){return 3000}};
const ntd=v=>'NT$'+Math.round(v).toLocaleString();
const pm=v=>(v>=0?'+':'')+(+v).toFixed(2)+'%';
const dst=()=>{try{return /EDT/.test(new Date().toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}))}catch(e){return false}};
function twTime(k){const m=(dst()?21*60+30:22*60+30)+k*5+5;const h=Math.floor(m/60)%24;return `${h}:${String(m%60).padStart(2,'0')}`}
function curK(J){try{const [h,m]=J.et.slice(11,16).split(':').map(Number);return Math.floor((h*60+m-570)/5)}catch(e){return 0}}
const stars=q=>'★'.repeat(q||1)+'☆'.repeat(3-(q||1));
function render(){const uv=$('usView');if(!uv)return;const J=window.USLIVE;const S=J&&J.sig;let sec=$('usSig');
  if(!sec){sec=document.createElement('section');sec.className='band';sec.id='usSig';sec.style.borderTop='6px solid #dc2626';uv.prepend(sec)}
  const R=risk(),FX=fx(),K=J?curK(J):0;
  const L=(S&&S.list)||[];const open=L.filter(x=>x.st==='持有'),done=L.filter(x=>x.st!=='持有');const W=(S&&S.watch)||[];
  const sh=(e,sl)=>{const per=e-sl;return per>0?Math.max(1,Math.floor(R/FX/per)):0};
  const row=(x,isOpen)=>{const n=sh(x.e,x.sl);const stc=x.st==='達標'?'up':/停損|轉弱|沒漲/.test(x.st)?'dn':'';const stale=K-x.k>=2;
    return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-q="${esc(x.c)}"><b>${esc(x.c)}</b></button> <span style="color:#d97706">${stars(x.q)}</span><div class="s">${esc(x.n)}｜台灣 ${twTime(x.k)} 觸發${x.rs!=null?`｜比大盤 ${pm(x.rs)}`:''}</div>${x.fund?`<div class="s">✅ ${esc(x.fund)}</div>`:''}${(stale||!isOpen)?`<div class="s" style="color:#dc2626"><b>（已報過，不要再追買）</b></div>`:'<div class="s" style="color:#16a34a"><b>剛觸發，還可以照價買</b></div>'}</td>
    <td><b>$${x.e}</b></td><td><b>${n} 股</b><div class="s">約 ${ntd(n*x.e*FX)}</div></td><td class="dn">$${x.sl}<div class="s">−${x.risk}%</div></td><td class="up">$${x.tg}<div class="s">+${(x.risk*2).toFixed(2)}%</div></td>
    <td>${x.now!=null?'$'+(+x.now).toFixed(2):'—'}</td><td class="${stc}"><b>${esc(x.st)}</b>${x.x?`<div class="s">$${x.x} 出場</div>`:''}</td><td class="${(x.ret||0)>=0?'up':'dn'}"><b>${pm(x.ret||0)}</b><div class="s">${n?((x.ret||0)>=0?'+':'−')+ntd(Math.abs((x.ret||0)/100*n*x.e*FX)):''}</div></td></tr>`};
  const head=`<thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>買進價</th><th>買多少</th><th>停損</th><th>目標</th><th>現價</th><th>狀態</th><th>損益（扣手續費）</th></tr></thead>`;
  const wrow=w=>{const n=sh(w.orh,w.orl);return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-q="${esc(w.c)}"><b>${esc(w.c)}</b></button><div class="s">${esc(w.n)}</div>${w.fund?`<div class="s">✅ ${esc(w.fund)}</div>`:''}</td>
    <td>$${(+w.p).toFixed(2)}</td><td><b>$${w.orh}</b><div class="s">還差 ${w.dist<=0?'0（就在突破價）':w.dist.toFixed(2)+'%'}</div></td><td class="dn">$${w.orl}<div class="s">−${w.risk}%</div></td><td>${n} 股<div class="s">約 ${ntd(n*w.orh*FX)}</div></td><td class="${w.rs>=0?'up':'dn'}">${pm(w.rs)}</td></tr>`};
  const T=(S&&S.today)||{n:0,done:0,win:0,sum:0,avg:0};const B=(S&&S.bt)||{};
  const phase=!J?'':K<6?'⏳ 美股開盤 30 分鐘內（台灣 23:00 前）：先看觀察名單，還不能進場。':K>=36?'🕐 已過美東 12:30（台灣 01:30）：今天不再發新訊號，只追蹤已發出的。':'';
  const mkt=!S?'盤中資料還沒到（美股開盤後才開始，台灣時間 22:30～隔天 05:00）。':S.spy_ok?'✅ 標普 500 在今天開盤價之上：可以接受新訊號':'⛔ 標普 500 在今天開盤價之下：暫停新訊號，持有中的也會「大盤轉弱出場」';
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">⚡ 美股即時當沖（只做多）：現在買哪檔、買多少、賣在哪</h2>
  <p style="margin:6px 0;font-size:14px"><b>怎麼選：</b>平常波動大、基本面不差的股票（虧損、市值小於 20 億美元、本益比離譜、槓桿 ETF 都排除）。<b>什麼時候買：</b>台灣 23:00～01:30，5 分 K 收盤<b>站上開盤 30 分鐘的最高點</b>，而且標普 500 在開盤價之上。<b>什麼時候賣（先到先賣）：</b>①跌破開盤 30 分鐘最低點 ②賺到 2 倍風險 ③標普 500 跌回開盤價之下 ④進場 90 分鐘還沒賺 ⑤收盤前。星等：比大盤強、風險小的訊號星比較多；手機只推 ★★ 以上。</p>
  <p style="margin:6px 0;font-size:14px">股數用「每筆最多願意賠 <input class="riskIn" type="number" min="100" step="100" value="${R}" style="width:90px"> 台幣」算（匯率 ${FX}）。</p>
  <p style="margin:6px 0;font-size:14px;padding:8px 10px;border-left:4px solid #d97706;background:rgba(217,119,6,.12)"><b>⚠ 老實說：</b>${esc(B.note||'')}</p>
  <p style="margin:6px 0;font-size:14px"><b>${esc(mkt)}</b>${phase?'<br>'+esc(phase):''}<br>今天 ${T.n} 筆訊號，已結束 ${T.done} 筆（賺 ${T.win} 筆），平均每筆 ${pm(T.avg||0)}。${J?`｜${esc(J.t)} 更新`:''}</p>
  ${open.length?`<h3 style="margin:10px 0 4px">🟢 持有中（${open.length}）</h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${open.map(x=>row(x,true)).join('')}</tbody></table></div>`:''}
  ${K<36&&W.length?`<h3 style="margin:12px 0 4px">👀 觀察名單：還沒突破，<b>站上「突破價」才買</b>（${W.length}）</h3><p class="s" style="margin:0 0 4px">越上面越接近突破、而且比大盤強。真的突破時會移到「持有中」並推播。</p><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>現價</th><th>突破價（站上才買）</th><th>停損</th><th>買多少</th><th>今天比大盤</th></tr></thead><tbody>${W.map(wrow).join('')}</tbody></table></div>`:''}
  ${done.length?`<h3 style="margin:12px 0 4px">已結束（${done.length}）— 今天報過的，<span style="color:#dc2626">不要再買</span></h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${done.map(x=>row(x,false)).join('')}</tbody></table></div>`:''}
  ${!open.length&&!done.length&&!(K<36&&W.length)?'<p class="s">目前沒有訊號。</p>':''}</div>`}
window.USSIG=render;
setInterval(()=>{if(!document.hidden)try{render()}catch(e){console.warn('ussig',e)}},30000);
setTimeout(()=>{try{render()}catch(e){}},3000);
document.addEventListener('change',e=>{if(e.target.closest&&e.target.closest('#usSig .riskIn')){try{localStorage.setItem('risk-twd',e.target.value)}catch(_){}setTimeout(render,50)}});
})();
