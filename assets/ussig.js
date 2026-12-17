/* ⚡ 美股即時當沖訊號（只做多）：讀 us_live.json 的 sig（盤中每 2 分鐘）。
   上面：持有中的訊號；中間：觀察名單（還沒突破，列出突破價）；下面：已結束的訊號（整天保留，標「不要再買」）。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fx=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||32.5}catch(e){return 32.5}};
const MODE=()=>{try{return localStorage.getItem('us-stop')||'quick'}catch(e){return 'quick'}};const tight=()=>MODE()!=='std';
const risk=()=>{try{return +localStorage.getItem('risk-twd')||3000}catch(e){return 3000}};
const ntd=v=>'NT$'+Math.round(v).toLocaleString();
const pm=v=>(v>=0?'+':'')+(+v).toFixed(2)+'%';
const dst=()=>{try{return /EDT/.test(new Date().toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}))}catch(e){return false}};
function twTime(k){const m=(dst()?21*60+30:22*60+30)+k*5+5;const h=Math.floor(m/60)%24;return `${h}:${String(m%60).padStart(2,'0')}`}
function curK(J){try{const [h,m]=J.et.slice(11,16).split(':').map(Number);return Math.floor((h*60+m-570)/5)}catch(e){return 0}}
const stars=q=>'★'.repeat(q||1)+'☆'.repeat(3-(q||1));
function render(){const uv=$('usView');if(!uv)return;const J=window.USLIVE;const S=J&&J.sig;let sec=$('usSig');
  if(!sec){sec=document.createElement('section');sec.className='band';sec.id='usSig';sec.style.borderTop='6px solid #dc2626';uv.prepend(sec)}
  const R=risk(),FX=fx(),K=J?curK(J):0,M=MODE(),TG=M!=='std',QK=M==='quick';const ST=x=>QK?(x.st3||x.st2||x.st):TG?(x.st2||x.st):x.st,RET=x=>QK?(x.ret3!=null?x.ret3:x.ret2):TG?(x.ret2!=null?x.ret2:x.ret):x.ret,SL=x=>TG?(x.sl2||x.sl):x.sl,XX=x=>QK?(x.x3||x.x2):TG?(x.x2||x.x):x.x,TGT=x=>QK?(x.tg3||x.tg):x.tg;
  const L=(S&&S.list)||[];const open=L.filter(x=>ST(x)==='持有'),done=L.filter(x=>ST(x)!=='持有');const W=(S&&S.watch)||[];
  const sh=(e,sl)=>{const per=Math.max(e-sl,e*0.003);return per>0?Math.max(1,Math.floor(R/FX/per)):0};
  const row=(x,isOpen)=>{const sl=SL(x),st=ST(x),ret=RET(x)||0,xx=XX(x);const n=sh(x.e,sl);const stc=st==='達標'?'up':/停損|轉弱|沒漲/.test(st)?'dn':'';const stale=K-x.k>=2;
    return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-q="${esc(x.c)}"><b>${esc(x.c)}</b></button> <span style="color:#d97706">${stars(x.q)}</span><div class="s">${esc(x.n)}｜台灣 ${twTime(x.k)} 觸發${x.rs!=null?`｜比大盤 ${pm(x.rs)}`:''}</div>${x.fund?`<div class="s">✅ ${esc(x.fund)}</div>`:''}${(stale||!isOpen)?`<div class="s" style="color:#dc2626"><b>（已報過，不要再追買）</b></div>`:'<div class="s" style="color:#16a34a"><b>剛觸發，還可以照價買</b></div>'}</td>
    <td><b>$${x.e}</b></td><td><b>${n} 股</b><div class="s">約 ${ntd(n*x.e*FX)}</div></td><td class="dn"><b>$${sl}</b><div class="s">${TG?'跌回突破價就賣':'收盤跌破支撐就賣'}（−${(TG?(x.risk2||x.risk):x.risk)}%）${!TG&&x.slh?`<br>盤中碰 $${x.slh} 直接賣`:''}</div></td><td class="up">$${TGT(x)}<div class="s">+${((TGT(x)/x.e-1)*100).toFixed(2)}%${QK?'（小賺就跑）':''}</div></td>
    <td>${x.now!=null?'$'+(+x.now).toFixed(2):'—'}${isOpen&&x.kn?`<div class="s"><b>${esc(x.kn)}</b></div>`:''}</td><td class="${stc}"><b>${esc(st)}</b>${xx?`<div class="s">$${xx} 出場</div>`:''}</td><td class="${ret>=0?'up':'dn'}"><b>${pm(ret)}</b><div class="s">${n?(ret>=0?'+':'−')+ntd(Math.abs(ret/100*n*x.e*FX)):''}</div></td></tr>`};
  const head=`<thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>買進價</th><th>買多少</th><th>支撐／停損</th><th>目標</th><th>現價</th><th>狀態</th><th>損益（扣手續費）</th></tr></thead>`;
  const wrow=w=>{const sup=TG?w.orh*0.999:(w.orh+w.orl)/2;const n=sh(w.orh,sup);return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-q="${esc(w.c)}"><b>${esc(w.c)}</b></button><div class="s">${esc(w.n)}</div>${w.fund?`<div class="s">✅ ${esc(w.fund)}</div>`:''}</td>
    <td>$${(+w.p).toFixed(2)}</td><td><b>$${w.orh}</b><div class="s">${w.armed?'<b style="color:#16a34a">✅ 已突破！等拉回到這附近、守住、收紅 K 才買</b>':`還差 ${w.dist<=0?'0':w.dist.toFixed(2)+'%'}，先突破再等拉回`}</div></td><td class="dn">$${sup.toFixed(2)}<div class="s">−${((1-sup/w.orh)*100).toFixed(2)}%</div></td><td>${n} 股<div class="s">約 ${ntd(n*w.orh*FX)}</div></td><td class="${w.rs>=0?'up':'dn'}">${pm(w.rs)}</td></tr>`};
  const T=(S&&S.today)||{n:0,done:0,win:0,sum:0,avg:0};const B=(S&&S.bt)||{};
  const phase=!J?'':K<6?'⏳ 美股開盤 30 分鐘內（台灣 23:00 前）：先看觀察名單，還不能進場。':K>=36?'🕐 已過美東 12:30（台灣 01:30）：今天不再發新訊號，只追蹤已發出的。':'';
  const hET=+(((window.USLIVE||{}).et||'').slice(11,13))*60+(+(((window.USLIVE||{}).et||'').slice(14,16)));const preOpen=hET&&(hET<570||hET>=960);const mkt=preOpen?(hET<570?'🕓 還沒開盤（現在是美股盤前）：正常盤台灣 22:30 開始（夏令 21:30），開盤 30 分鐘後才會有當沖訊號；下面的觀察名單會先準備好。':'🌙 正常盤已收盤：當沖訊號只在正常盤出現，明天晚上再開始。'):!S?'盤中資料還沒到（美股開盤後才開始，台灣時間 22:30～隔天 05:00）。':S.spy_ok?'✅ 標普 500 在今天開盤價之上：可以接受新訊號':'⛔ 標普 500 在今天開盤價之下：暫停新訊號，持有中的也會「大盤轉弱出場」';
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">⚡ 美股即時當沖（只做多）：現在買哪檔、買多少、賣在哪</h2>
  <p style="margin:6px 0;font-size:14px"><b>怎麼選：</b>平常波動大、基本面不差的股票（虧損、市值小於 20 億美元、本益比離譜、槓桿 ETF 都排除）。<b>什麼時候買（看 K 線）：</b>台灣 23:00～01:30，5 分 K 先收盤<b>突破開盤 30 分鐘最高點</b>，之後<b>拉回碰到突破價、守住、收紅 K</b> 才買（不追第一根，避開假突破）。另外要同時符合：<b>標普 500 比開盤高 0.3% 以上</b>、<b>這檔從開盤漲不到 3.2%（不追高）</b>、<b>開盤 30 分鐘區間夠寬</b>。<b>什麼時候賣（先到先賣）：</b>①<b>支撐沒了就賣</b>（看下面選哪一種）②賺到目標（預設小賺就跑） ③標普 500 跌回開盤價之下 ④進場 90 分鐘還沒賺 ⑤收盤前。星等：比大盤強、風險小的訊號星比較多；手機只推 ★★ 以上。</p>
  <p style="margin:6px 0;font-size:14px"><b>賣法（三選一，下面的狀態和損益照你選的顯示）：</b><br>
  <label><input type="radio" name="usStop" value="quick" ${M==='quick'?'checked':''}> <b>🎯 高勝率：小賺就跑</b>——漲到約 +0.5%～+0.8% 就賣，跌回突破價就停損（回測勝率約 ${Math.round((B.win3||0)*100)}%，平均每筆 ${pm(B.avg3||0)}）</label><br>
  <label><input type="radio" name="usStop" value="tight" ${M==='tight'?'checked':''}> 讓它跑：目標 2 倍風險，跌回突破價就停損（勝率約 ${Math.round((B.win2||0)*100)}%，平均 ${pm(B.avg2||0)}，賺的時候賺比較多）</label><br>
  <label><input type="radio" name="usStop" value="std" ${M==='std'?'checked':''}> 標準：收盤跌破區間中線才賣（勝率約 ${Math.round((B.win||0)*100)}%，平均 ${pm(B.avg||0)}，單筆可能賠 2% 以上）</label></p>
  <p style="margin:6px 0;font-size:14px">股數用「每筆最多願意賠 <input class="riskIn" type="number" min="100" step="100" value="${R}" style="width:90px"> 台幣」算（匯率 ${FX}）。</p>
  <p style="margin:6px 0;font-size:14px;padding:8px 10px;border-left:4px solid #d97706;background:rgba(217,119,6,.12)"><b>⚠ 老實說：</b>${esc(B.note||'')}</p>
  <p style="margin:6px 0;font-size:14px"><b>${esc(mkt)}</b>${phase?'<br>'+esc(phase):''}<br>今天 ${T.n} 筆訊號：高勝率版平均每筆 ${pm(T.avg3!=null?T.avg3:0)}（賺 ${T.win3!=null?T.win3:'—'} 筆）｜讓它跑 ${pm(T.avg2!=null?T.avg2:0)}（賺 ${T.win2!=null?T.win2:'—'} 筆）｜標準 ${pm(T.avg||0)}（賺 ${T.win} 筆）。${J?`｜${esc(J.t)} 更新`:''}</p>
  ${open.length?`<h3 style="margin:10px 0 4px">🟢 持有中（${open.length}）</h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${open.map(x=>row(x,true)).join('')}</tbody></table></div>`:''}
  ${K<36&&W.length?`<h3 style="margin:12px 0 4px">👀 觀察名單：還沒突破，<b>站上「突破價」才買</b>（${W.length}）</h3><p class="s" style="margin:0 0 4px">最上面「✅ 已突破」的，只差最後一步：拉回碰到突破價、沒跌破、收一根紅 K 就是買點，會移到「持有中」並推播。不追突破第一根，是因為回測發現很多是假突破。</p><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>現價</th><th>突破價（突破後拉回守住才買）</th><th>支撐（跌破就賣）</th><th>買多少</th><th>今天比大盤</th></tr></thead><tbody>${W.map(wrow).join('')}</tbody></table></div>`:''}
  ${S&&S.skip&&Object.keys(S.skip).length?`<p class="s" style="margin:10px 0 4px">🚫 今天有突破、但不符條件所以<b>沒有發買進</b>：${Object.entries(S.skip).slice(0,15).map(([c,w])=>`<b>${esc(c)}</b>（${esc(w)}）`).join('、')}</p>`:''}
  ${done.length?`<h3 style="margin:12px 0 4px">已結束（${done.length}）— 今天報過的，<span style="color:#dc2626">不要再買</span></h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${done.map(x=>row(x,false)).join('')}</tbody></table></div>`:''}
  ${!open.length&&!done.length&&!(K<36&&W.length)?'<p class="s">目前沒有訊號。</p>':''}
  <details class="sigHist" style="margin-top:14px" ${window.__histOpen?'open':''}><summary style="cursor:pointer;font-weight:700">📜 當沖歷史紀錄（點開看之前每天的訊號和成績）</summary><div class="sigHistBody"><p class="s">載入中…</p></div></details></div>`;
  if(window.__histOpen)loadHist(sec)}
let HIST=null,histT=0;
async function loadHist(sec){const body=sec.querySelector('.sigHistBody');if(!body)return;
  if(!HIST||Date.now()-histT>300000){histT=Date.now();const api='https://api.github.com/repos/ryan122812288-netizen/tw-stock-dashboard/contents/us_sig_hist.json?ref=live-us';
    try{HIST=window.GHFETCH?await GHFETCH(api):null}catch(e){}
    if(!HIST){try{HIST=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/live-us/us_sig_hist.json?t='+Date.now()).then(r=>r.ok?r.json():null)}catch(e){}}}
  const D=(HIST&&HIST.days)||{};const days=Object.keys(D).sort().reverse();
  if(!days.length){body.innerHTML='<p class="s">還沒有歷史紀錄（從 12/14 開始累積，每天美股收盤後存一筆）。</p>';return}
  const M=MODE();const pick=x=>M==='quick'?[x.st3||x.st2||x.st,x.ret3!=null?x.ret3:x.ret2]:M==='tight'?[x.st2||x.st,x.ret2!=null?x.ret2:x.ret]:[x.st,x.ret];
  let tot=[],rows='';
  for(const d of days){const L=D[d].list||[];const rs=L.map(x=>pick(x)[1]||0);tot=tot.concat(rs);const w=rs.filter(v=>v>0).length;const avg=rs.length?rs.reduce((a,b)=>a+b,0)/rs.length:0;
    rows+=`<tr style="border-top:2px solid var(--ink,#111)"><td colspan="5"><b>${esc(d)}（美東）</b>：${L.length} 筆，賺 ${w} 筆，平均每筆 <b class="${avg>=0?'up':'dn'}">${pm(avg)}</b></td></tr>`+
      L.map(x=>{const [st,r]=pick(x);return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${esc(x.c)} <span class="s">${esc(x.n||'')}</span></td><td>$${x.e}</td><td>${twTime(x.k)}</td><td>${esc(st||'')}</td><td class="${(r||0)>=0?'up':'dn'}">${pm(r||0)}</td></tr>`}).join('')}
  const tw=tot.filter(v=>v>0).length,ta=tot.length?tot.reduce((a,b)=>a+b,0)/tot.length:0;
  body.innerHTML=`<p style="margin:6px 0;font-size:14px">照你選的賣法（${M==='quick'?'🎯 高勝率':M==='tight'?'讓它跑':'標準'}）計算：累計 <b>${days.length}</b> 天、<b>${tot.length}</b> 筆，賺 ${tw} 筆（勝率 ${tot.length?Math.round(tw/tot.length*100):0}%），平均每筆 <b class="${ta>=0?'up':'dn'}">${pm(ta)}</b>（已扣手續費）。<br><span class="s">註：12/14 那天還是舊規則（一突破就追、沒有三個條件），12/15 起才是新規則。</span></p>
  <div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="text-align:left"><th>股票</th><th>買進價</th><th>觸發（台灣）</th><th>結果</th><th>損益</th></tr></thead><tbody>${rows}</tbody></table></div>`}
document.addEventListener('toggle',e=>{const d=e.target;if(d.classList&&d.classList.contains('sigHist')){window.__histOpen=d.open;if(d.open)loadHist(d.closest('#usSig'))}},true);
window.USSIG=render;
setInterval(()=>{if(!document.hidden)try{render()}catch(e){console.warn('ussig',e)}},30000);
setTimeout(()=>{try{render()}catch(e){}},3000);
document.addEventListener('change',e=>{if(e.target.name==='usStop'){try{localStorage.setItem('us-stop',e.target.value)}catch(_){}setTimeout(render,30);return}if(e.target.closest&&e.target.closest('#usSig .riskIn')){try{localStorage.setItem('risk-twd',e.target.value)}catch(_){}setTimeout(render,50)}});
})();
