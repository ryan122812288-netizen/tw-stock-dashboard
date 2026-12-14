/* ⚡ 美股即時當沖訊號：讀 us_live.json 的 sig（盤中每 2 分鐘），列出「現在可以買哪一檔、買多少股、賣在哪」，
   並追蹤每一筆後來碰到目標、停損還是收盤出場（今天的模擬成績）。股數依「每筆最多願意賠多少台幣」計算。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fx=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||((window.TWD||{}).usx||{}).fx||32.5}catch(e){return 32.5}};
const risk=()=>{try{return +localStorage.getItem('risk-twd')||3000}catch(e){return 3000}};
const ntd=v=>'NT$'+Math.round(v).toLocaleString();
function kTime(k){const m=570+k*5+5;return `${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`}
function render(){const uv=$('usView');if(!uv)return;const J=window.USLIVE;const S=J&&J.sig;let sec=$('usSig');
  if(!sec){sec=document.createElement('section');sec.className='band';sec.id='usSig';sec.style.borderTop='6px solid #dc2626';uv.prepend(sec)}
  const R=risk(),FX=fx();const ph=(J&&J.intra&&J.intra.phase)||'';
  const L=(S&&S.list)||[];const open=L.filter(x=>x.st==='持有'),done=L.filter(x=>x.st!=='持有');
  const row=x=>{const per=(x.e-x.sl);const sh=per>0?Math.max(1,Math.floor(R/FX/per)):0;const cost=sh*x.e*FX;
    const stc=x.st==='達標'?'up':x.st==='停損'?'dn':'';
    return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-q="${esc(x.c)}"><b>${esc(x.c)}</b></button><div class="s">${esc(x.n)}｜美東 ${kTime(x.k)} 觸發</div>${x.fund?`<div class="s">✅ ${esc(x.fund)}</div>`:''}</td>
    <td><b>$${x.e}</b></td><td><b>${sh} 股</b><div class="s">約 ${ntd(cost)}</div></td><td class="dn">$${x.sl}<div class="s">−${x.risk}%</div></td><td class="up">$${x.tg}<div class="s">+${(x.risk*2).toFixed(2)}%</div></td>
    <td>${x.now!=null?'$'+(+x.now).toFixed(2):'—'}</td><td class="${stc}"><b>${esc(x.st)}</b>${x.x?`<div class="s">在 $${x.x} 出場</div>`:''}</td><td class="${(x.ret||0)>=0?'up':'dn'}"><b>${(x.ret>=0?'+':'')+(x.ret||0).toFixed(2)}%</b><div class="s">${sh?((x.ret||0)>=0?'+':'−')+ntd(Math.abs((x.ret||0)/100*sh*x.e*FX)):''}</div></td></tr>`};
  const head=`<thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>買進價</th><th>買多少</th><th>停損（跌到就賣）</th><th>目標（漲到就賣）</th><th>現價</th><th>狀態</th><th>損益（扣手續費）</th></tr></thead>`;
  const T=(S&&S.today)||{n:0,done:0,win:0,sum:0};const B=(S&&S.bt)||{};
  const status=!S?'盤中資料還沒到（美股開盤後才會開始，台灣時間 22:30～隔天 05:00）。':
    `${S.spy_ok?'✅ 大盤（SPY）在今天開盤價之上：可以接受新訊號':'⛔ 大盤（SPY）在今天開盤價之下：暫停發新訊號，不追多'}｜今天 ${T.n} 筆訊號，已結束 ${T.done} 筆（賺 ${T.win} 筆），全部加起來 ${(T.sum>=0?'+':'')+T.sum}%。`;
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">⚡ 美股即時當沖訊號：現在買哪檔、買多少、賣在哪</h2>
  <p style="margin:6px 0;font-size:14px"><b>規則：</b>只看平常波動大、<b>基本面不差</b>（有獲利、市值 20 億美元以上、本益比不離譜）的股票；美東 10:00 到 12:30 之間，5 分 K 收盤第一次站上「開盤 30 分鐘最高點」就發訊號（手機也會推播）。<b>買進價＝訊號價</b>，<b>停損＝開盤 30 分鐘最低點</b>，<b>目標＝賺 2 倍風險</b>，兩個都沒碰到就收盤前賣掉。複委託只能先買後賣，所以只有做多。</p>
  <p style="margin:6px 0;font-size:14px">股數用「每筆最多願意賠 <input class="riskIn" type="number" min="100" step="100" value="${R}" style="width:90px"> 台幣」算：碰到停損剛好賠這麼多（匯率 ${FX}）。</p>
  <p style="margin:6px 0;font-size:14px;padding:8px 10px;border-left:4px solid #d97706;background:rgba(217,119,6,.12)"><b>⚠ 老實說：</b>${esc(B.note||'')} 勝率約 ${Math.round((B.win||0)*100)}%、平均每筆 ${B.avg}%。也就是說<b>目前還沒有證明能賺錢</b>，這裡是把「當沖該怎麼進出」清楚算給你，並記錄每天的真實成績；請用小部位，一定照停損。</p>
  <p style="margin:6px 0;font-size:14px">${esc(status)}${ph?'（'+esc(ph)+'）':''}</p>
  ${open.length?`<h3 style="margin:10px 0 4px">🟢 還在場內（${open.length}）</h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${open.map(row).join('')}</tbody></table></div>`:'<p class="s" style="margin:6px 0">目前沒有在場內的訊號。</p>'}
  ${done.length?`<h3 style="margin:10px 0 4px">已結束（${done.length}）</h3><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${done.map(row).join('')}</tbody></table></div>`:''}
  </div>`}
window.USSIG=render;
setInterval(()=>{if(!document.hidden)try{render()}catch(e){console.warn('ussig',e)}},30000);
setTimeout(()=>{try{render()}catch(e){}},3000);
document.addEventListener('change',e=>{if(e.target.closest&&e.target.closest('#usSig .riskIn'))setTimeout(render,50)});
})();
