/* 工具：📅 事件日曆、📒 交易日誌＋AI 檢討、🔔 到價提醒
   資料存放：Claude 網頁存在雲端資料庫（換裝置也在、AI 分析師讀得到）；GitHub 網站存在這台瀏覽器。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,d=2)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
const pm=(v,d=2)=>v==null||isNaN(v)?'—':(v>0?'+':'')+f(v,d);
const sg=v=>v>0?'up':v<0?'dn':'';
const TW=()=>window.TWD||{},US=()=>window.USD||{};
const FX=()=>(TW().usx||{}).fx||32.5;
const isUS=c=>/^[A-Z]/.test(String(c||''));
let DB=null,J=[],AL=[],REV=null;
const LS=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}};
J=LS('journal')||[];AL=LS('my-alerts')||[];
async function initDB(){try{if(!(window.claude&&claude.use))return;const db=await claude.use('db');if(!db)return;DB=db;
  db.collection('journal').onSnapshot(q=>{if(q.metadata&&q.metadata.fromCache&&!q.docs.length)return;J=q.docs.map(d=>({id:d.id,...d.data()}));LS('journal',J);renderAll(true)});
  db.collection('alerts').onSnapshot(q=>{if(q.metadata&&q.metadata.fromCache&&!q.docs.length)return;AL=q.docs.map(d=>({id:d.id,...d.data()}));LS('my-alerts',AL);renderAll(true)});
  db.doc('journal_review/latest').onSnapshot(s=>{if(s.exists){REV=s.data();renderAll()}})}catch(e){console.warn('tools db',e)}}
async function put(col,obj){obj.id=obj.id||Date.now().toString(36)+Math.random().toString(36).slice(2,6);if(DB){try{await DB.doc(col+'/'+obj.id).set(obj);return}catch(e){console.warn(e)}}const L=col==='journal'?J:AL;const i=L.findIndex(x=>x.id===obj.id);if(i>=0)L[i]=obj;else L.push(obj);LS(col==='journal'?'journal':'my-alerts',L);renderAll(true)}
async function del(col,id){if(DB){try{await DB.doc(col+'/'+id).delete();return}catch(e){console.warn(e)}}if(col==='journal')J=J.filter(x=>x.id!==id);else AL=AL.filter(x=>x.id!==id);LS(col==='journal'?'journal':'my-alerts',col==='journal'?J:AL);renderAll(true)}
function nameOf(c){if(isUS(c)){const U=US();return((U.all||{})[c]||{}).n||((U.stocks||{})[c]||{}).n||(window.USK&&USK()&&USK()[c]&&USK()[c][0])||c}const D=TW();return(D.names||{})[c]||((D.stocks||{})[c]||{}).n||c}
function livePrice(c){if(isUS(c)){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];return q&&q[0]?q[0]:null}const L=window.TWLIVE||{};const q=(L.q||{})[c];if(q&&q.p)return q.p;const a=(L.qa||{})[c];return a&&a[0]?a[0]:null}

/* ---------- 📅 事件日曆 ---------- */
function today(){const t=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*60000);return t}
const P2=n=>String(n).padStart(2,'0');const dstr=d=>`${d.getFullYear()}-${P2(d.getMonth()+1)}-${P2(d.getDate())}`;const dtstr=d=>`${P2(d.getMonth()+1)}-${P2(d.getDate())} ${P2(d.getHours())}:${P2(d.getMinutes())}`;
function ymd(d){return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate()}
function parseMD(s){const m=String(s).match(/(?:(\d{4})[\/-])?(\d{1,2})[\/-](\d{1,2})/);if(!m)return null;const t=today();let y=m[1]?+m[1]:t.getFullYear();const d=new Date(y,+m[2]-1,+m[3]);if(!m[1]&&d<new Date(t.getFullYear(),t.getMonth(),t.getDate()-40))d.setFullYear(y+1);return d}
function thirdWed(y,mo){const d=new Date(y,mo,1);let n=0;while(true){if(d.getDay()===3&&++n===3)return d;d.setDate(d.getDate()+1)}}
function globalEvents(us){const t=today(),t0=new Date(t.getFullYear(),t.getMonth(),t.getDate()),lim=new Date(t0.getTime()+30*864e5);const ev=[];
  for(const x of TW().cal||[]){const d=parseMD(x[0]);if(!d||d<t0||d>lim)continue;const isU=/美國|Fed|聯準|CPI|PCE|非農|美股/.test(x[1]);if(us&&!isU)continue;ev.push([d,x[1],x[2]||''])}
  if(!us){for(let k=0;k<2;k++){const m=t.getMonth()+k,y=t.getFullYear()+Math.floor(m/12);const w=thirdWed(y,m%12);if(w>=t0&&w<=lim&&!ev.some(e=>e[0].getTime()===w.getTime()&&/結算/.test(e[1])))ev.push([w,'台指期月結算','結算日前後波動通常變大']);const r=new Date(y,m%12,10);if(r>=t0&&r<=lim)ev.push([r,'上市櫃公司公布上月營收（10 日前）','營收創新高或衰退會影響個股'])}}
  return ev.sort((a,b)=>a[0]-b[0])}
function stockEvents(c){const t=today(),t0=new Date(t.getFullYear(),t.getMonth(),t.getDate());const ev=[];
  if(isUS(c)){const e=(US().earn||{})[c];if(e){const d=new Date(e[0]+'T00:00:00');if(d>=t0)ev.push([d,`📢 財報（${e[1]}）`,'財報前後跳空機率高，當沖和隔夜部位要小心'])}}
  else{for(const x of TW().exr||[]){if(x[1]!==c)continue;const s=String(x[0]);const d=new Date(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8));if(d>=t0)ev.push([d,`💰 除${x[3]}${x[4]?'（'+f(x[4],2)+' 元）':''}`,'除權息當天開盤價會扣掉配發的金額'])}
    const pz=((TW().risk||{}).punish||{})[c];if(pz)ev.push([t0,`⚠️ 處置股 ${pz[1]}`,pz[3]||''])}
  return ev.concat(globalEvents(isUS(c)).slice(0,6)).sort((a,b)=>a[0]-b[0])}
const wd='日一二三四五六';
function evHTML(c){const ev=stockEvents(c);if(!ev.length)return'';return `<div class="kf" data-ev="${esc(c)}"><h4>📅 接下來要注意的事件</h4><table style="width:100%;border-collapse:collapse;font-size:14px">${ev.slice(0,10).map(e=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td style="white-space:nowrap;padding:4px 10px 4px 0">${e[0].getMonth()+1}/${e[0].getDate()}（${wd[e[0].getDay()]}）</td><td style="padding:4px 0"><b>${esc(e[1])}</b>${e[2]?`<div style="font-size:12.5px;opacity:.8">${esc(e[2])}</div>`:''}</td></tr>`).join('')}</table></div>`}
new MutationObserver(()=>{const qb=document.querySelector('.qv-wrap.on .qv-body');if(!qb||qb.querySelector('[data-ev]'))return;const m=qb.querySelector('.qv-head h3 .mute');const c=m&&m.textContent.trim();if(!c)return;const h=evHTML(c);if(!h)return;const w=document.createElement('div');w.innerHTML=h;qb.appendChild(w.firstElementChild)}).observe(document.body,{childList:true,subtree:true});

/* ---------- 📒 交易日誌 ---------- */
function cfg(){return LS('fee-cfg')||{disc:0.6,usFee:0.1}}
function pnl(t){const q=+t.qty||0,b=+t.buy||0,s=+t.sell||0;if(!q||!b||!s)return null;const us=t.m==='us';const C=cfg();
  if(us){const fee=(b+s)*q*(C.usFee/100);const p=(s-b)*q-fee;return{twd:p*FX(),pct:p/(b*q)*100,fee:fee*FX()}}
  const fr=0.001425*C.disc;const etf=/^00/.test(t.c);const tax=etf?0.001:(t.type==='當沖'?0.0015:0.003);const fee=Math.max(20,b*q*fr)+Math.max(20,s*q*fr)+s*q*tax;const p=(s-b)*q-fee;return{twd:p,pct:p/(b*q)*100,fee}}
function stats(L){const done=L.map(t=>({t,r:pnl(t)})).filter(x=>x.r);const n=done.length;if(!n)return null;const w=done.filter(x=>x.r.twd>0),l=done.filter(x=>x.r.twd<=0);
  const sum=a=>a.reduce((s,x)=>s+x.r.twd,0);const by=k=>{const g={};done.forEach(x=>{const key=x.t[k]||'未填';(g[key]=g[key]||[]).push(x)});return Object.entries(g).map(([k2,a])=>({k:k2,n:a.length,win:a.filter(x=>x.r.twd>0).length/a.length,sum:sum(a)})).sort((a,b)=>b.sum-a.sum)};
  return{n,win:w.length/n,total:sum(done),avgW:w.length?sum(w)/w.length:0,avgL:l.length?sum(l)/l.length:0,fee:done.reduce((s,x)=>s+x.r.fee,0),byType:by('type'),bySrc:by('src'),byStock:by('c').slice(0,5),worst:by('c').slice(-3)}}
function jHTML(m){const L=J.filter(t=>t.m===m).sort((a,b)=>String(b.date).localeCompare(String(a.date)));const S=stats(L);const us=m==='us';const cur=us?'$':'';
  const types=us?['當沖','短線波段','波段']:['隔日沖','當沖','短線波段','波段','存股'];const C=cfg();
  return `<div class="wrap"><h2 style="font-size:26px">📒 我的${us?'美股':'台股'}交易日誌＋AI 檢討</h2>
  <p style="margin:6px 0 0;font-size:14px;opacity:.8">每筆買賣記下來，系統自動算損益（已扣${us?'複委託手續費':'手續費和證交稅'}），AI 會告訴你哪種做法最賺、哪裡最常虧。${DB?'存在雲端，換裝置也看得到，AI 分析師每週六會幫你檢討。':'目前存在這台瀏覽器（在 Claude 網頁記錄才會存雲端、AI 每週檢討）。'}</p>
  <form class="jform" data-m="${m}" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-top:10px">
   <input name="date" type="date" value="${dstr(today())}" aria-label="日期"><input name="c" placeholder="${us?'代號 例 NVDA':'代號 例 2330'}" required aria-label="代號">
   <select name="type" aria-label="類型">${types.map(x=>`<option>${x}</option>`).join('')}</select>
   <input name="buy" type="number" step="any" placeholder="買進價" required aria-label="買進價"><input name="sell" type="number" step="any" placeholder="賣出價（還沒賣先空白）" aria-label="賣出價">
   <input name="qty" type="number" step="any" placeholder="${us?'股數':'股數（1 張=1000）'}" required aria-label="股數">
   <select name="src" aria-label="依據"><option>AI 快評</option><option>AI 作戰計畫</option><option>量化模型</option><option>系統推薦</option><option>自己判斷</option><option>朋友／新聞</option></select>
   <input name="note" placeholder="備註（為什麼買、為什麼賣）" aria-label="備註" style="grid-column:span 2"><button type="submit">＋ 記一筆</button></form>
  <details style="font-size:13px;margin-top:6px"><summary>費用設定</summary>台股手續費折數 <input class="feeDisc" type="number" step="0.05" min="0.1" max="1" value="${C.disc}" style="width:70px">（6 折填 0.6）｜美股複委託手續費 <input class="feeUS" type="number" step="0.01" min="0" value="${C.usFee}" style="width:70px">%／每邊</details>
  ${S?`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px">
    <div class="kf" style="margin:0"><div style="font-size:13px;opacity:.75">總損益（台幣）</div><b style="font-size:24px" class="${sg(S.total)}">${pm(Math.round(S.total),0)}</b></div>
    <div class="kf" style="margin:0"><div style="font-size:13px;opacity:.75">勝率</div><b style="font-size:24px">${Math.round(S.win*100)}%</b><div style="font-size:12px">${S.n} 筆已平倉</div></div>
    <div class="kf" style="margin:0"><div style="font-size:13px;opacity:.75">平均賺／平均虧</div><b class="up">${pm(Math.round(S.avgW),0)}</b> ／ <b class="dn">${pm(Math.round(S.avgL),0)}</b><div style="font-size:12px">盈虧比 ${S.avgL?f(Math.abs(S.avgW/S.avgL),2):'—'}</div></div>
    <div class="kf" style="margin:0"><div style="font-size:13px;opacity:.75">付掉的手續費＋稅</div><b>${Math.round(S.fee).toLocaleString()}</b></div></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:10px;font-size:14px">
     <div><b>依類型</b>${S.byType.map(x=>`<div>${esc(x.k)}：${x.n} 筆、勝率 ${Math.round(x.win*100)}%、<span class="${sg(x.sum)}">${pm(Math.round(x.sum),0)}</span></div>`).join('')}</div>
     <div><b>依靠什麼買的</b>${S.bySrc.map(x=>`<div>${esc(x.k)}：${x.n} 筆、勝率 ${Math.round(x.win*100)}%、<span class="${sg(x.sum)}">${pm(Math.round(x.sum),0)}</span></div>`).join('')}</div></div>`:''}
  <div style="margin-top:10px"><button class="jai" data-m="${m}" style="min-height:44px;padding:0 16px;font-weight:800;border:0;background:#ff7a00;color:#fff;cursor:pointer">🤖 請 AI 現在檢討我的交易</button> <span class="jaiMsg" style="font-size:13px;opacity:.8"></span></div>
  <div class="jrev" style="white-space:pre-wrap;font-size:15px;line-height:1.6;margin-top:8px">${REV&&REV.text&&(!REV.m||REV.m===m)?`<div class="kf"><h4>🧠 AI 檢討（${esc(REV.made||'')}）</h4>${esc(REV.text)}</div>`:''}</div>
  <div class="scroll" style="margin-top:10px"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>日期</th><th>股票</th><th>類型</th><th>買</th><th>賣</th><th>股數</th><th>損益（台幣）</th><th>依據</th><th></th></tr></thead><tbody>
  ${L.slice(0,60).map(t=>{const r=pnl(t);const lp=!t.sell&&livePrice(t.c);const ur=lp?pnl({...t,sell:lp}):null;return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${esc(t.date)}</td><td>${esc(nameOf(t.c))} <span style="opacity:.6">${esc(t.c)}</span></td><td>${esc(t.type)}</td><td>${cur}${f(+t.buy)}</td><td>${t.sell?cur+f(+t.sell):'<span style="opacity:.7">持有中'+(lp?'（現價 '+cur+f(lp)+'）':'')+'</span>'}</td><td>${f(+t.qty,0)}</td><td class="${sg(r?r.twd:ur&&ur.twd)}">${r?pm(Math.round(r.twd),0)+'（'+pm(r.pct,1)+'%）':ur?'未實現 '+pm(Math.round(ur.twd),0):'—'}</td><td style="font-size:12.5px">${esc(t.src)}${t.note?'<div style="opacity:.75">'+esc(t.note)+'</div>':''}</td><td style="white-space:nowrap">${t.sell?'':`<button class="jsell" data-id="${esc(t.id)}" style="font-size:12px">賣出</button>`}<button class="jdel" data-id="${esc(t.id)}" aria-label="刪除" style="font-size:12px">×</button></td></tr>`}).join('')||'<tr><td colspan="9" style="opacity:.7;padding:12px 0">還沒有紀錄。買了就記一筆，賣出時按「賣出」填價格。</td></tr>'}</tbody></table></div>
  ${alHTML(m)}</div>`}

/* ---------- 🔔 到價提醒 ---------- */
function alHTML(m){const L=AL.filter(a=>a.m===m);const us=m==='us';return `<h3 style="margin:18px 0 6px">🔔 到價提醒</h3><p style="font-size:13.5px;opacity:.8;margin:0">價格漲到或跌到你設的價位時，手機會收到通知（要裝 ntfy App 並訂閱，見下方說明；網頁開著時也會跳通知）。你的自選股碰到 AI 給的支撐、壓力、買點、停損、目標，也會自動提醒。</p>
  <form class="aform" data-m="${m}" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input name="c" placeholder="${us?'代號 例 NVDA':'代號 例 2330'}" required style="width:120px"><select name="dir"><option value="below">跌到</option><option value="above">漲到</option></select><input name="p" type="number" step="any" placeholder="價格" required style="width:110px"><input name="note" placeholder="備註（例：到這裡考慮買）" style="flex:1;min-width:160px"><button type="submit">＋ 設提醒</button></form>
  <div style="margin-top:6px;font-size:14px">${L.map(a=>{const lp=livePrice(a.c);return `<div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-bottom:1px solid var(--soft,#ddd)"><span>${esc(nameOf(a.c))} ${esc(a.c)} ${a.dir==='above'?'漲到':'跌到'} <b>${us?'$':''}${f(+a.p)}</b>${a.note?'（'+esc(a.note)+'）':''}${lp?` <span style="opacity:.7">現價 ${us?'$':''}${f(lp)}</span>`:''}${a.hit?' <b class="up">✅ 已觸發 '+esc(a.hit)+'</b>':''}</span><button class="adel" data-id="${esc(a.id)}" style="margin-left:auto" aria-label="刪除提醒">×</button></div>`}).join('')||'<span style="opacity:.7">還沒有提醒。</span>'}</div>
  <details style="font-size:13px;margin-top:8px"><summary>手機通知怎麼設定（一次就好）</summary>1. 手機安裝免費 App「ntfy」（iPhone／Android 都有）。2. 打開後按「＋」訂閱主題：<b>${esc((TW().ntfy)||'twstock-14a35c89a9')}</b>。3. 完成，之後隔日沖機會、AI 價位、你設的提醒都會推到手機。你設的提醒會在 AI 分析師下一次更新時（每天 4 次）同步到推播系統。</details>`}
function checkAlerts(){for(const a of AL){if(a.hit)continue;const p=livePrice(a.c);if(!p)continue;const ok=a.dir==='above'?p>=+a.p:p<=+a.p;if(!ok)continue;const ts=dtstr(today());a.hit=ts;put('alerts',{...a});try{if(window.Notification&&Notification.permission==='granted')new Notification('🔔 '+nameOf(a.c)+' '+(a.dir==='above'?'漲到':'跌到')+' '+a.p,{body:'現價 '+p+(a.note?'｜'+a.note:'')})}catch(e){}}}
setInterval(checkAlerts,60000);

/* ---------- 畫面 ---------- */
function mount(m,force){const host=m==='us'?$('usView'):$('twView');if(!host)return;let s=$('jSec'+m);if(!s){s=document.createElement('section');s.className='band';s.id='jSec'+m;s.style.borderTop='6px solid var(--line,#111)';const before=host.querySelector('footer');before?host.insertBefore(s,before):host.appendChild(s)}
  const open=!force&&document.activeElement&&s.contains(document.activeElement)&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);if(open)return;s.innerHTML=jHTML(m)}
function renderAll(force){try{mount('tw',force);mount('us',force)}catch(e){console.warn('tools',e)}}
document.addEventListener('submit',e=>{const fm=e.target;if(fm.classList.contains('jform')){e.preventDefault();const d=Object.fromEntries(new FormData(fm));d.c=String(d.c).trim().toUpperCase();d.m=fm.dataset.m;if(!d.c)return;fm.querySelector('[name=c]').blur();put('journal',d);fm.reset()}
  if(fm.classList.contains('aform')){e.preventDefault();const d=Object.fromEntries(new FormData(fm));d.c=String(d.c).trim().toUpperCase();d.m=fm.dataset.m;try{if(window.Notification&&Notification.permission==='default')Notification.requestPermission()}catch(err){}fm.querySelector('[name=c]').blur();put('alerts',d);fm.reset()}});
document.addEventListener('click',async e=>{const ok=e.target.closest('.jsellOk');if(ok){const t=J.find(x=>x.id===ok.dataset.id);const v=+ok.parentNode.querySelector('input').value;if(t&&v>0){ok.disabled=true;document.activeElement&&document.activeElement.blur();put('journal',{...t,sell:v,sellDate:dstr(today())})}return}
  const b=e.target.closest('.jdel,.jsell,.adel,.jai');if(!b)return;
  if(b.classList.contains('jdel')){if(b.dataset.sure){del('journal',b.dataset.id)}else{b.dataset.sure=1;b.textContent='確定刪除？';setTimeout(()=>{delete b.dataset.sure;b.textContent='×'},4000)}return}
  if(b.classList.contains('adel')){del('alerts',b.dataset.id);return}
  if(b.classList.contains('jsell')){const t=J.find(x=>x.id===b.dataset.id);if(!t)return;const td=b.parentNode;td.innerHTML=`<input class="jsellIn" type="number" step="any" value="${livePrice(t.c)||''}" style="width:90px" aria-label="賣出價"><button class="jsellOk" data-id="${esc(t.id)}" style="font-size:12px">確定賣出</button>`;td.querySelector('input').focus();return}
  if(b.classList.contains('jai')){const m=b.dataset.m;const msg=b.parentNode.querySelector('.jaiMsg');const out=b.closest('section').querySelector('.jrev');
    let S=null;try{S=window.claude&&claude.use?await claude.use('sample'):null}catch(err){}if(!S){msg.textContent='這裡叫不到 AI（要在 Claude 網頁開），每週六 AI 分析師會自動檢討一次。';return}
    const L=J.filter(t=>t.m===m).map(t=>({...t,損益台幣:(pnl(t)||{}).twd}));if(L.length<3){msg.textContent='先記至少 3 筆，AI 才看得出模式。';return}
    msg.textContent='AI 檢討中…';b.disabled=true;
    try{const r=await S(`你是嚴格但友善的交易教練。下面是使用者的${m==='us'?'美股':'台股'}交易紀錄（JSON，損益已扣手續費稅，台幣），以及統計。請用繁體中文、條列、600 字內：1) 整體表現一句話；2) 最賺錢的做法（類型／依據／股票）和原因；3) 最常虧錢的模式（例如停損太晚、追高、持有過夜、依據不可靠）；4) 具體改進 3 條（要可執行，例如「當沖單筆虧損超過 X 就停」「AI 快評星等 2 以下不做」）；5) 下週建議專注的做法。不要叫他一定買賣哪檔。\n統計：${JSON.stringify(stats(J.filter(t=>t.m===m)))}\n紀錄：${JSON.stringify(L.slice(0,120))}`,{modelTier:'default',cache:false});
      const text=(r&&r.text)||'';REV={text,made:dstr(today())+' '+dtstr(today()).slice(6),m};if(DB)try{await DB.doc('journal_review/latest').set(REV)}catch(err){}out.innerHTML=`<div class="kf"><h4>🧠 AI 檢討（剛剛）</h4>${esc(text)}</div>`;msg.textContent=''}catch(err){msg.textContent='AI 檢討失敗：'+(err&&(err.message||err.code)||err)}b.disabled=false}});
document.addEventListener('change',e=>{if(e.target.classList.contains('feeDisc')||e.target.classList.contains('feeUS')){const C=cfg();if(e.target.classList.contains('feeDisc'))C.disc=Math.min(1,Math.max(.1,+e.target.value||.6));else C.usFee=Math.max(0,+e.target.value||0);LS('fee-cfg',C);renderAll()}});
async function boot(){let n=0;while(!window.TWD&&n++<40)await new Promise(r=>setTimeout(r,500));renderAll();initDB();setInterval(()=>{const a=document.activeElement;if(!(a&&a.closest&&a.closest('[id^=jSec]')))renderAll()},120000);
  let k=0;const t=setInterval(()=>{if(window.USD){renderAll();clearInterval(t)}if(++k>200)clearInterval(t)},3000)}
window.TOOLS={journal:()=>J,alerts:()=>AL,stats,events:stockEvents};
boot();
})();
