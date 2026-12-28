/* 美股搜尋分流：在任何台股搜尋框打美股代號或名稱（例如 ANT、Anthropic、NVDA、特斯拉），
   會出現「這是美股」按鈕，點了直接打開那檔美股的完整分析。 */
(function(){
let KK=null,kp=null;
function K(){return (window.USK&&window.USK())||KK}
function loadK(){if(K())return Promise.resolve(K());return kp||(kp=fetch('data/us_k.json?t='+Math.floor(Date.now()/3e5)).then(r=>r.json()).then(j=>KK=j).catch(()=>null))}
async function ready(){try{if(window.USBOOT)await window.USBOOT()}catch(e){}await loadK()}
function nameOf(k){const D=window.USD||{},k2=K()||{};return ((D.all||{})[k]||{}).n||((D.stocks||{})[k]||{}).n||(k2[k]||[])[0]||k}
function find(q,max){q=String(q||'').trim();if(!q)return[];const c=q.toUpperCase(),D=window.USD||{},k2=K()||{};
  const keys=[...new Set([...Object.keys(D.all||{}),...Object.keys(D.stocks||{}),...Object.keys(k2)])];
  const out=[];if(keys.includes(c))out.push(c);
  if(q.length>=2)for(const k of keys){if(out.length>=(max||5))break;if(k===c)continue;const n=nameOf(k);if(k.startsWith(c)||(n&&n.toUpperCase().includes(c)))out.push(k)}
  return out.slice(0,max||5)}
async function go(c){if(location.hash!=='#us')location.hash='#us';await ready();const D=window.USD,k2=K();
  if(D&&!(D.stocks||{})[c]&&!(D.ohlc||{})[c]&&k2&&k2[c]){D.ohlc=D.ohlc||{};D.ohlc[c]=k2[c][1]}
  try{window.USQ(c)}catch(e){console.warn('USQ',e)}}
window.USFIND=async(q,max)=>{await ready();return find(q,max)};window.GOUS=go;window.USKK=()=>K();window.USKLOAD=loadK;
const esc=s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
function box(hits){return `<div class="usHit" style="margin:6px 0;padding:8px 10px;border:2px solid var(--line,#111);border-radius:10px">🇺🇸 這些是美股，點了看完整分析（K 線、今日走勢預測、消息、基本面）：<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${hits.map(c=>{const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];return `<button class="btn" data-gous="${esc(c)}">${esc(nameOf(c))}（${esc(c)}）${q&&q[0]?` $${q[0]} ${q[1]>=0?'+':''}${q[1]}%`:''}</button>`}).join('')}</div></div>`}
document.addEventListener('click',e=>{const b=e.target.closest('[data-gous]');if(b){e.preventDefault();go(b.dataset.gous)}});
/* 台股「查任何一檔」框：台股找不到或打英文時，順便列出美股 */
let tm=null;
document.addEventListener('input',e=>{if(e.target.id!=='nbIn')return;clearTimeout(tm);const v=e.target.value.trim();
  tm=setTimeout(async()=>{const o=document.getElementById('nbOne');if(!o)return;o.querySelectorAll('.usHit').forEach(x=>x.remove());if(!v||/^\d+$/.test(v))return;
    const h=await window.USFIND(v,6);if(h.length&&document.getElementById('nbIn').value.trim()===v){o.querySelectorAll('.usHit').forEach(x=>x.remove());
      const miss=o.querySelector('p.mute');if(miss&&/找不到/.test(miss.textContent))miss.remove();o.insertAdjacentHTML('afterbegin',box(h))}},250)},true);
/* 台股自選股「新增」框：打的是美股就直接帶去美股 */
document.addEventListener('submit',async e=>{if(!e.target||e.target.id!=='addForm')return;const inp=document.getElementById('addIn');const v=(inp&&inp.value||'').trim();
  if(!v||/^\d/.test(v))return;e.preventDefault();e.stopImmediatePropagation();const h=await window.USFIND(v,1);const m=document.getElementById('addMsg');
  if(h.length){inp.value='';if(m)m.textContent=`${nameOf(h[0])}（${h[0]}）是美股，已幫你打開美股分析，也加進美股自選股。`;try{window.USWATCH&&USWATCH.add(h[0])}catch(_){}go(h[0])}
  else if(m)m.textContent=`找不到「${v}」。台股請輸入數字代號（例如 2330）；美股請到美股頁輸入代號（例如 NVDA）。`},true);
/* 美股自選股框：用同一份完整清單（含 us_k 的新上市股）找 */
document.addEventListener('keydown',async e=>{if(e.key!=='Enter'||!e.target||e.target.id!=='uwIn')return;await loadK()},true);
})();
