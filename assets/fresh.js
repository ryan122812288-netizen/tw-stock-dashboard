/* 🕒 個股頁最上面的「資料時間」：每一種資料各自更新到幾點，一眼看得出哪個是即時、哪個是收盤後才會有的。 */
(function(){
const st=document.createElement('style');st.textContent='.frB{margin:8px 0 10px;padding:8px 12px;border:1.5px solid var(--soft,#ccc);border-radius:10px;font-size:13px;line-height:1.7}.frB b{white-space:nowrap}.frB .old{color:#d97706}';document.head.appendChild(st);
const P=s=>{const m=String(s||'').match(/(\d{4})-?(\d\d)-?(\d\d)(?:[ T](\d\d):(\d\d))?/);return m?Date.UTC(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0)):0};
const now=()=>Date.now()+288e5;const p2=n=>String(n).padStart(2,'0');
const show=t=>{if(!t)return '';const d=new Date(t),n=new Date(now());const same=d.toISOString().slice(0,10)===n.toISOString().slice(0,10);return (same?'':(d.getUTCMonth()+1)+'/'+d.getUTCDate()+' ')+p2(d.getUTCHours())+':'+p2(d.getUTCMinutes())};
const day=s=>{const m=String(s||'').match(/(\d{4})-?(\d\d)-?(\d\d)/);return m?(+m[2])+'/'+(+m[3]):''};
function mins(tz){const p=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',weekday:'short',hour12:false}).formatToParts(new Date());const g=k=>p.find(x=>x.type===k).value;return {m:+g('hour')%24*60+ +g('minute'),w:!/Sat|Sun/.test(g('weekday'))}}
function html(c){const us=/^[A-Z]/.test(c);const T=mins(us?'America/New_York':'Asia/Taipei');const on=T.w&&(us?T.m>=570&&T.m<960:T.m>=540&&T.m<810);
  const L=us?window.USLIVE:window.TWLIVE;const lt=P(L&&L.t);const age=(now()-lt)/6e4;const V=window.AIINDIE&&AIINDIE(c);const at=P(V&&V.made)||P(window.INDIEBUILT&&INDIEBUILT());
  const S=(window.NEWSW&&NEWSW()||{});const nt=P((S.J||{}).t);const A=window.ALPHADATA&&ALPHADATA();const a=A&&A[us?'us':'tw'];const base=us?((window.USD||{}).asof):((window.TWD||{}).asof);
  const it=(k,t,limit,extra)=>t?`<b class="${limit&&(now()-t)/6e4>limit?'old':''}">${limit&&(now()-t)/6e4>limit?'⚠️':'✅'} ${k} ${show(t)}</b>${extra||''}`:'';
  const X=[it('報價',lt,on?8:0),it('分析師',at,on?50:0,V&&V.made?'（盤中重算）':''),it('新聞',nt,120)].filter(Boolean);
  const close=[base?`均線、籌碼、條件檢查、評分：${day(base)} 收盤`:'',a?`10 年模型、大變動機率：${day(a.asof)} 收盤`:''].filter(Boolean);
  return `<div class="frB">🕒 ${on?'<b class="up">盤中，持續更新</b>':'<b>現在沒開盤，價格停在最後一筆是正常的</b>'}｜${X.join('｜')}<br><span class="s">收盤後才會更新的：${close.join('；')||'—'}。時間都是台灣時間。</span></div>`}
function go(){const b=document.querySelector('.qv-wrap.on .qv-body');if(!b)return;const m=b.querySelector('.qv-head h3 .mute,h3 .mute');const c=m&&m.textContent.trim();if(!c||!/^([A-Z][A-Z.\-]*|\d{4,6}[A-Z]?)$/.test(c))return;const hd=b.querySelector('.qv-head');if(!hd)return;
  let h;try{h=html(c)}catch(e){console.warn('fresh',e);return}const o=b.querySelector('.frB');if(!(o&&o._h===h)){const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;o?o.replaceWith(n):hd.after(n)}
  const f=b.querySelector('.frB'),v=b.querySelector('.verdict');if(f&&v&&(f.compareDocumentPosition(v)&2))v.before(f);
  /* 收盤時寫死的「自動摘要」跟即時數字會打架，內容上面的卡片都有，拿掉 */
  b.querySelectorAll('.note').forEach(e=>{if(/^(自動摘要|Claude 分析)：/.test(e.textContent.trim())){const i=e.textContent.indexOf('台灣相關供應鏈');const j=e.textContent.indexOf('利多利空與進出場');e.textContent=e.textContent.slice(i>=0?i:Math.max(j,0))}})}
let tm=null;new MutationObserver(()=>{if(!document.querySelector('.qv-wrap.on'))return;clearTimeout(tm);tm=setTimeout(go,300)}).observe(document.body,{childList:true,subtree:true});
setInterval(()=>{if(!document.hidden)go()},30000);
})();
