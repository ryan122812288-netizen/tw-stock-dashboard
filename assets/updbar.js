/* 🔄 更新狀態列：左下角永遠顯示「最後一次抓到資料的時間」和後台狀態，
   點開有「立即更新」和「自動更新 開/關」。自動更新開著時，不管盤中盤後，每 20 秒都去檢查一次新資料。 */
(function(){
const LS='auto-upd';let auto=(()=>{try{return localStorage.getItem(LS)!=='0'}catch(e){return true}})();
let last=0,busy=false,open=false;
const p2=n=>String(n).padStart(2,'0');
const hms=d=>`${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const tw=s=>s?Date.parse(String(s).replace(' ','T')+'+08:00'):NaN;
function etNow(){const f=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour12:false,weekday:'short',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date());const g=k=>(f.find(x=>x.type===k)||{}).value;return{wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday')),hm:(+g('hour')%24)*60+(+g('minute'))}}
function twNow(){const t=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*6e4);return{wd:t.getDay(),hm:t.getHours()*60+t.getMinutes()}}
const ago=ms=>ms<6e4?`${Math.max(0,Math.round(ms/1e3))} 秒前`:ms<36e5?`${Math.round(ms/6e4)} 分鐘前`:`${Math.round(ms/36e5)} 小時前`;
function usState(){const j=window.USLIVE;const t=j&&tw(j.t);const e=etNow();const wk=e.wd>=1&&e.wd<=5;
  const ses=!wk&&!(e.wd===0&&e.hm>=1200)?'週末休市':e.hm<240||e.hm>=1200?'夜間':e.hm<570?'盤前':e.hm<960?'盤中':'盤後';
  const on=(e.wd>=1&&e.wd<=4)||(e.wd===5&&e.hm<1205)||(e.wd===0&&e.hm>=1200);const age=isFinite(t)?Date.now()-t:Infinity;
  let dot,msg;if(age<(/夜間/.test(ses)?9:4)*6e4){dot='🟢';msg=/夜間/.test(ses)?'夜盤，後台每 4 分鐘抓一次（期貨一定有；個股夜盤報價免費來源不一定有，沒有時顯示盤後最後價）':`${ses}，後台${ses==="盤中"?"每 1 分鐘":"每 2 分鐘"}抓一次`}
  else if(!on){dot='⚪';msg=`${ses}。美股週一到週五幾乎 24 小時更新（週日晚上 8 點美東＝台灣週一早上 9 點開始），時間到後台會自動開始`}
  else{dot='🟡';msg=`${ses}，後台正在接班或延遲中（通常幾分鐘內恢復）`}
  return{dot,msg,t,j}}
function twState(){const j=window.TWLIVE;const t=j&&tw(j.t);const n=twNow();const wk=n.wd>=1&&n.wd<=5;const on=wk&&n.hm>=525&&n.hm<=900;const age=isFinite(t)?Date.now()-t:Infinity;
  let dot,msg;if(age<4*6e4){dot='🟢';msg='盤中，後台每 1 分鐘抓一次'}else if(!on){dot='⚪';msg=wk&&n.hm>900?'已收盤，最後一筆就是收盤後資料；明天 08:45 起自動更新':'休市中，開盤日 08:45 起自動更新'}else{dot='🟡';msg='盤中但資料延遲，後台正在接班'}
  return{dot,msg,t,j}}
const css=`#updBar{position:fixed;left:10px;bottom:12px;z-index:9998;font-size:13px;max-width:calc(100vw - 150px)}
#updBar .pill{display:flex;align-items:center;gap:6px;padding:7px 11px;border-radius:999px;background:var(--panel,#fff);color:var(--ink,#111);border:2px solid var(--line,#111);box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#updBar .pnl{margin-bottom:8px;padding:12px;border-radius:12px;background:var(--panel,#fff);color:var(--ink,#111);border:2px solid var(--line,#111);box-shadow:0 4px 16px rgba(0,0,0,.3);width:min(340px,calc(100vw - 20px));white-space:normal;line-height:1.5}
#updBar .pnl b{font-size:14px}#updBar .row{margin:6px 0}#updBar .mu{opacity:.75;font-size:12px}
#updBar .bt{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}#updBar button{padding:8px 10px;border-radius:8px;border:2px solid var(--line,#111);background:var(--bg,#fff);color:inherit;font-weight:700;font-size:13px;cursor:pointer}
#updBar button.on{background:#16a34a;color:#fff;border-color:#16a34a}#updBar .spin{display:inline-block;animation:updSp 1s linear infinite}@keyframes updSp{to{transform:rotate(360deg)}}`;
const st=document.createElement('style');st.textContent=css+'@media(max-width:600px){#aiFab{display:none!important}#updBar .pill{padding:5px 9px;font-size:12px}#updBar .pill .lg{display:none}}';document.head.appendChild(st);
const box=document.createElement('div');box.id='updBar';document.body.appendChild(box);
/* 🩺 後台自動巡邏（scripts/health.py，每 10 分鐘） */
let HL=null;const pullHL=()=>fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/health/health.json?t='+Math.floor(Date.now()/3e5)).then(r=>r.ok?r.json():null).then(j=>{if(j)HL=j}).catch(()=>{});pullHL();setInterval(pullHL,3e5);
const E=s=>String(s??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
function health(){if(!HL)return '';const bad=(HL.rows||[]).filter(r=>r[1]==='bad');const la=(HL.acts||[]).slice(-1)[0];
  return `<div class="row">🩺 <b>自動巡邏</b>（${E(String(HL.t).slice(5))}）：${bad.length?`<span style="color:#d97706">${bad.map(r=>E(r[0])+'（停在 '+E(r[2])+'）').join('、')} 過期，會自動重跑</span>`:'全部資料都在該有的時間內 ✅'}<div class="mu">每 10 分鐘檢查一次，過期就自動重跑${la?`；最近一次修復：${E(String(la[0]).slice(5))} ${E(la[1])}`:''}</div></div>`}
function render(){const U=usState(),T=twState();const isUS=location.hash==='#us';const M=isUS?U:T;
  const t=M.t;const lt=isFinite(t)?new Date(t):null;
  const pill=`<div class="pill" data-ub="tg">${busy?'<span class="spin">🔄</span>':M.dot} ${isUS?'美股':'台股'}資料 ${lt?hms(lt):'—'}${lt?`（${ago(Date.now()-t)}）`:''}<span class="lg">${auto?' · 自動':' · 手動'}</span></div>`;
  let pnl='';if(open){const us=U.j,uq=us&&us.q&&(us.q['^GSPC']||us.q.SPY);const ix=T.j&&T.j.ix;
    pnl=`<div class="pnl"><b>資料更新狀態</b>
    <div class="row">${T.dot} <b>台股</b>：最後抓到 ${isFinite(T.t)?hms(new Date(T.t))+'（'+ago(Date.now()-T.t)+'）':'—'}${ix&&ix.p?`｜加權 ${ix.p.toFixed(0)}（${((ix.p/ix.y-1)*100).toFixed(2)}%）`:''}<div class="mu">${T.msg}</div></div>
    <div class="row">${U.dot} <b>美股</b>：最後抓到 ${isFinite(U.t)?hms(new Date(U.t))+'（'+ago(Date.now()-U.t)+'）':'—'}${us&&us.et?`，美東 ${String(us.et).slice(11)}`:''}${uq?`｜S&amp;P ${uq[0]}（${uq[1]>=0?'+':''}${uq[1]}%）`:''}<div class="mu">${U.msg}</div></div>
    ${health()}<div class="row mu">網頁${auto?'每 20 秒自動檢查一次新資料（盤中盤後都會）':'目前是手動，要按「立即更新」才會抓'}；上次檢查 ${last?hms(new Date(last)):'—'}</div>
    <div class="bt"><button data-ub="now">🔄 立即更新</button><button data-ub="auto" class="${auto?'on':''}">自動更新：${auto?'開':'關'}</button><button data-ub="full">整頁重新載入</button></div>
    <div class="mu" style="margin-top:6px">「整頁重新載入」會連每日分析（隔日沖、K 線預測、AI 分析）一起抓最新版。</div></div>`}
  box.innerHTML=pnl+pill}
async function pullAll(){if(busy)return;busy=true;render();try{await Promise.allSettled([typeof pullLive==='function'?pullLive():null,window.USPULL?window.USPULL():null])}catch(e){}last=Date.now();busy=false;render()}
box.addEventListener('click',e=>{const b=e.target.closest('[data-ub]');if(!b)return;const k=b.dataset.ub;
  if(k==='tg'){open=!open;render();if(open)pullAll()}
  else if(k==='now')pullAll();
  else if(k==='auto'){auto=!auto;try{localStorage.setItem(LS,auto?'1':'0')}catch(_){}render();if(auto)pullAll()}
  else if(k==='full'){const u=new URL(location.href);u.searchParams.set('r',Date.now().toString(36));location.replace(u.toString())}});
setInterval(()=>{if(auto&&!document.hidden)pullAll();else render()},20000);
setInterval(render,5000);window.addEventListener('hashchange',render);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&auto)pullAll()});
setTimeout(pullAll,3000);render();
/* Claude 版（claude.ai 裡打開）不能連外網：顯示一條提示，帶去 GitHub 即時版 */
if(!/github\.io$|^localhost$|^127\./.test(location.hostname)){const b=document.createElement('div');b.style.cssText='position:sticky;top:0;z-index:9999;background:#dc2626;color:#fff;padding:10px 14px;font-size:15px;line-height:1.5;font-weight:700';
  b.innerHTML='⚠️ 這是 Claude 裡的「備份版」：Claude 的安全規定不准它自己連網抓資料，所以這裡的報價、盤前價、今日走勢都不是即時的。<a href="https://ryan122812288-netizen.github.io/tw-stock-dashboard/#us" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline">👉 點這裡開即時版（GitHub 版，每分鐘自動更新）</a>';
  document.body.prepend(b)}
})();
