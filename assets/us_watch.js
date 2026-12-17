/* 美股自選股：跟台股一樣可以加入、刪除，每檔顯示即時價、台幣、綜合評分、四項分數、技術判斷、AI 作戰計畫 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,d=2)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const pm=(v,d=2)=>v==null||isNaN(v)?'—':(v>0?'+':'')+f(v,d);
const sg=v=>v>0?'up':v<0?'dn':'';
const FX=()=>((window.TWD||{}).usx||{}).fx||32.5;
const KEY='us-watch';
let W=null,K=null,kLoading=null,DB=null,dbReady=false;
const D=()=>window.USD;
function defaults(){return Object.keys((D()||{}).stocks||{}).filter(c=>c!=='SPY'&&c!=='QQQ').concat(['SPY','QQQ'])}
function load(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(Array.isArray(s)&&s.length)return s}catch(e){}return null}
function save(){try{localStorage.setItem(KEY,JSON.stringify(W))}catch(e){}if(DB)try{DB.doc('config/uswatch').set({codes:W,at:Date.now()}).catch(()=>{})}catch(e){}}
async function initDB(){try{if(!(window.claude&&claude.use))return;const db=await claude.use('db');if(!db)return;DB=db;
  db.doc('config/uswatch').onSnapshot(s=>{if(s.exists&&!s.metadata?.fromCache){const v=s.data();if(Array.isArray(v.codes)&&v.codes.join()!==(W||[]).join()){W=v.codes.slice();try{localStorage.setItem(KEY,JSON.stringify(W))}catch(e){}render()}}dbReady=true})}catch(e){}}
async function loadK(){if(K)return K;if(kLoading)return kLoading;kLoading=(async()=>{for(const u of ['data/us_k.json','https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/us_k.json']){try{const r=await fetch(u+'?t='+Math.floor(Date.now()/3e5));if(r.ok){K=await r.json();return K}}catch(e){}}K={};return K})();return kLoading}
function rowsOf(c){const d=D()||{};return ((d.stocks||{})[c]||{}).r||(d.ohlc||{})[c]||(K&&K[c]&&K[c][1])||null}
function nameOf(c){const d=D()||{};return ((d.all||{})[c]||{}).n||((d.stocks||{})[c]||{}).n||(K&&K[c]&&K[c][0])||c}
function universe(){const d=D()||{};const m=new Map();Object.keys(d.all||{}).forEach(c=>m.set(c,nameOf(c)));Object.keys(d.stocks||{}).forEach(c=>m.set(c,nameOf(c)));if(K)Object.keys(K).forEach(c=>m.set(c,K[c][0]));return m}
function live(c){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];return q&&q[0]?{p:q[0],ch:q[1]}:null}
function sma(a,n,i){if(i<n-1)return null;let s=0;for(let k=i-n+1;k<=i;k++)s+=a[k];return s/n}
function rsi(cl){let g=0,l=0;const n=14;if(cl.length<n+1)return null;for(let i=cl.length-n;i<cl.length;i++){const d=cl[i]-cl[i-1];if(d>0)g+=d;else l-=d}return l===0?100:100-100/(1+g/l)}
/* 技術面 8 項打分：每項 +1／-1，換成 0–100 */
function tech(r){const cl=r.map(x=>x[4]),v=r.map(x=>x[5]),L=cl.length-1,p=cl[L];const m5=sma(cl,5,L),m20=sma(cl,Math.min(20,cl.length),L),m50=sma(cl,50,L),m20p=sma(cl,20,L-5);
  const items=[['站上 20 日線',p>m20],['站上 50 日線',m50!=null&&p>m50],['20 日線往上',m20p!=null&&m20>m20p],['5 日線在 20 日線上',m5>m20],
    ['近 20 日上漲',p>cl[Math.max(0,L-20)]],['RSI 在 45～70 健康區',(()=>{const x=rsi(cl);return x!=null&&x>=45&&x<=70})()],
    ['上漲日量大於下跌日量',(()=>{let u=0,d=0;for(let i=Math.max(1,L-19);i<=L;i++){if(cl[i]>cl[i-1])u+=v[i];else d+=v[i]}return u>d})()],['離 60 日高點 10% 內',p>=Math.max(...cl.slice(-60))*0.9]];
  const ok=items.filter(x=>x[1]).length;return{score:Math.round(ok/items.length*100),items,rsi:rsi(cl)}}
function rs20(r){const spy=rowsOf('SPY');if(!r||!spy||r.length<21||spy.length<21)return null;const a=r[r.length-1][4]/r[r.length-21][4],b=spy[spy.length-1][4]/spy[spy.length-21][4];return (a/b-1)*100}
function bar(lab,v){const w=Math.max(0,Math.min(100,v||0));return `<div style="display:grid;grid-template-columns:44px 1fr 30px;gap:6px;align-items:center;font-size:12px"><span>${lab}</span><div style="height:7px;background:var(--soft,#ddd);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:${w}%;background:${w>=60?'var(--up,#d33)':w<=40?'var(--dn,#2a2)':'var(--mute,#888)'}"></i></div><b style="text-align:right">${v==null?'—':Math.round(v)}</b></div>`}
function spark(cl){if(!cl||cl.length<2)return'';const W_=200,H=36,mn=Math.min(...cl),mx=Math.max(...cl),s=mx-mn||1;const pts=cl.map((y,i)=>`${(i/(cl.length-1)*W_).toFixed(1)},${(H-(y-mn)/s*H).toFixed(1)}`).join(' ');return `<svg width="100%" height="${H}" viewBox="0 0 ${W_} ${H}" preserveAspectRatio="none" style="display:block"><polyline fill="none" stroke="currentColor" stroke-width="1.6" points="${pts}"/></svg>`}
function card(c){const d=D()||{};const a=(d.all||{})[c]||{};const sc=((d.screen||{}).w||{})[c];const r=rowsOf(c);
  if(!r||r.length<5)return `<div class="uwc"><div class="uwh"><b>${esc(nameOf(c))}</b> <span class="mute">${esc(c)}</span><button class="uwx" data-uwx="${esc(c)}" aria-label="刪除 ${esc(c)}">×</button></div><p class="mute" style="font-size:13px">資料載入中…（如果一直沒有，代表這檔不在資料庫）</p></div>`;
  const cl=r.map(x=>x[4]),L=cl.length-1;const lv=live(c);const p=lv?lv.p:cl[L],ch=lv?lv.ch:(cl[L]/cl[L-1]-1)*100;
  const T=tech(r),rs=rs20(r);const sys=sc?sc[0]:null;const ai=window.AIVIEW&&AIVIEW();const v=ai&&ai.us&&ai.us[c];
  const total=Math.round([sys,T.score,v?v.conf*20*(/空|弱|避/.test(v.view)?0.4:1):null].filter(x=>x!=null).reduce((s,x,i,arr)=>s+x/arr.length,0));
  const verdict=total>=65?['偏多','up']:total<=40?['偏弱','dn']:['中性',''];
  let plan='';if(v&&v.plan){const P=v.plan;const st=P.buy&&P.buy.length?(p<P.buy[0]?'低於買點區':p<=P.buy[P.buy.length-1]?'在買點區內':'高於買點區'):'';plan=`<div style="font-size:12.5px;margin-top:6px;padding-top:6px;border-top:1px dashed var(--soft,#ccc)">🧠 AI：<b>${esc(v.view)}</b> <span style="color:#d97706">${'★'.repeat(v.conf)}</span><br>買點 ${P.buy&&P.buy.length?P.buy.map(x=>'$'+f(x)).join('～'):'—'}${st?'（<b>'+st+'</b>）':''}｜停損 <span class="dn">$${f(P.stop)}</span>｜目標 <span class="up">$${f(P.t1)}</span></div>`}
  return `<div class="uwc" data-uq="${esc(c)}" role="button" tabindex="0"><div class="uwh"><b>${esc(nameOf(c))}</b> <span class="mute">${esc(c)}</span>${lv?'<span class="xt m" style="font-size:11px;margin-left:4px">即時</span>':''}<button class="uwx" data-uwx="${esc(c)}" aria-label="刪除 ${esc(c)}">×</button></div>
   <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span style="font-size:22px;font-weight:800" class="${sg(ch)}">$${f(p)}</span><span class="${sg(ch)}">${pm(ch)}%</span><span class="mute" style="font-size:12px">NT$${Math.round(p*FX()).toLocaleString('zh-TW')}</span>${(()=>{const L=window.USLIVE,q=L&&L.q&&L.q[c];if(!q||!q[6]||!q[0])return '';const x=q[6],xc=(x/q[0]-1)*100;const h=+((L.et||'').slice(11,13)),mi=h*60+(+((L.et||'').slice(14,16))||0);const lab=h<4||h>=20?'夜盤':mi<570?'盤前':mi>=960?'盤後':'';if(!lab)return '';return `<span class="${sg(xc)}" style="font-size:13px;font-weight:700">｜${lab} $${f(x)}（${pm(xc)}%）</span>`})()}</div>
   ${r.length<30?`<div class="mute" style="font-size:12px">⚠️ 新上市，只有 ${r.length} 天資料，評分準度較低</div>`:''}<div class="${sg(cl[L]-cl[Math.max(0,L-29)])}">${spark(cl.slice(-30))}</div>
   <div style="display:flex;justify-content:space-between;align-items:center;margin:4px 0"><span>綜合評分 <b style="font-size:20px">${isNaN(total)?'—':total}</b>/100</span><b class="${verdict[1]}">${verdict[0]}</b></div>
   ${bar('系統',sys)}${sc?bar('趨勢',sc[1])+bar('資金',sc[2])+bar('穩定',sc[3])+bar('動能',sc[4]):''}${bar('技術',T.score)}
   <div class="mute" style="font-size:12px;margin-top:4px">RSI ${f(T.rsi,0)}｜相對 SPY 20 日 <span class="${sg(rs)}">${pm(rs,1)}%</span>${a.dh!=null?'｜距 52 週高 '+pm(a.dh,1)+'%':''}${sc?'｜排名 '+sc[5]+'/'+(d.screen||{}).n:''}</div>
   <details style="font-size:12px;margin-top:4px" onclick="event.stopPropagation()"><summary>技術面 8 項檢查（${T.items.filter(x=>x[1]).length}/8）</summary>${T.items.map(x=>`<div>${x[1]?'✅':'⬜'} ${esc(x[0])}</div>`).join('')}</details>${plan}</div>`}
function css(){if($('uwCSS'))return;const s=document.createElement('style');s.id='uwCSS';s.textContent=`.uwgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin-top:12px}.uwc{border:2px solid var(--line,#111);padding:12px;cursor:pointer;background:var(--bg,#fff);text-align:left}.uwc:hover{outline:2px solid #ff7a00}.uwh{display:flex;align-items:baseline;gap:6px;margin-bottom:4px}.uwh b{font-size:17px}.uwx{margin-left:auto;border:0;background:none;color:inherit;font-size:22px;line-height:1;cursor:pointer;min-width:32px;min-height:32px}.uwadd{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.uwadd input{flex:1;min-width:200px;min-height:44px;padding:0 12px;font-size:16px;border:2px solid var(--line,#111);background:var(--bg,#fff);color:var(--ink,#111)}.uwadd button,.uwsort button{min-height:44px;padding:0 16px;font-weight:800;border:2px solid var(--line,#111);background:var(--ink,#111);color:var(--bg,#fff);cursor:pointer}.uwsort{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;font-size:14px;align-items:center}.uwsort button{min-height:34px;padding:0 10px;background:var(--bg,#fff);color:var(--ink,#111);font-weight:600}.uwsort button[aria-pressed=true]{background:var(--ink,#111);color:var(--bg,#fff)}`;document.head.appendChild(s)}
let sortBy='mine';
function sorted(){if(sortBy==='mine')return W.slice();const d=D()||{};const key=c=>{const r=rowsOf(c);if(sortBy==='chg'){const lv=live(c);return lv?lv.ch:r&&r.length>1?(r[r.length-1][4]/r[r.length-2][4]-1)*100:-999}if(sortBy==='score'){const sc=((d.screen||{}).w||{})[c];return sc?sc[0]:-1}if(sortBy==='tech')return r?tech(r).score:-1;return 0};return W.slice().sort((a,b)=>key(b)-key(a))}
function render(){const uv=$('usView');if(!uv||!D())return;css();if(!W)W=load()||defaults();let sec=$('usWatch');
  if(!sec){sec=document.createElement('section');sec.className='band';sec.id='usWatch';sec.style.borderTop='6px solid var(--line,#111)';const hd=uv.querySelector('header');hd&&hd.nextSibling?uv.insertBefore(sec,hd.nextSibling):uv.prepend(sec);
    sec.innerHTML=`<div class="wrap"><h2 style="font-size:28px">⭐ 我的美股自選股</h2><p class="mute" style="margin:6px 0 0;font-size:14px">輸入代號或中文名稱加入（資料庫約 ${universe().size} 檔）｜綜合評分＝系統評分＋技術面 8 項＋AI 看法平均｜盤中價格每 2 分鐘自動更新｜點卡片看 K 線與完整分析</p>
    <form class="uwadd" id="uwForm"><input id="uwIn" list="uwList" placeholder="例如 NVDA、輝達、PLTR、特斯拉" autocomplete="off" aria-label="加入美股自選股"><datalist id="uwList"></datalist><button type="submit">加入自選</button></form><div id="uwMsg" class="note" style="margin:6px 0 0"></div>
    <div class="uwsort">排序：<button data-uws="mine" aria-pressed="true">我的順序</button><button data-uws="score" aria-pressed="false">系統評分</button><button data-uws="tech" aria-pressed="false">技術面</button><button data-uws="chg" aria-pressed="false">今日漲跌</button></div><div class="uwgrid" id="uwGrid"></div></div>`;
    $('uwForm').addEventListener('submit',e=>{e.preventDefault();add($('uwIn').value)});
    sec.addEventListener('click',e=>{const x=e.target.closest('[data-uwx]');if(x){e.stopPropagation();e.preventDefault();W=W.filter(c=>c!==x.dataset.uwx);save();render();return}
      const s=e.target.closest('[data-uws]');if(s){sortBy=s.dataset.uws;sec.querySelectorAll('[data-uws]').forEach(b=>b.setAttribute('aria-pressed',b===s));render()}},true)}
  const dl=$('uwList');if(dl&&!dl.dataset.n){const U=universe();dl.innerHTML=[...U].map(([c,n])=>`<option value="${esc(c)}">${esc(n)}</option>`).join('');if(K)dl.dataset.n=U.size}
  $('uwGrid').innerHTML=sorted().map(card).join('')||'<p class="mute">還沒有自選股，上面輸入代號加入。</p>'}
function add(q){q=String(q||'').trim();if(!q)return;const U=universe();let c=q.toUpperCase();if(!U.has(c)){const hit=[...U].find(([k,n])=>n&&(n===q||n.includes(q)||n.toUpperCase().includes(c)));if(hit)c=hit[0];else{$('uwMsg').textContent=`找不到「${q}」：這檔還不在資料庫。跟 Claude 說「美股資料庫加入 ${q}」就能加，下一次每日更新後就有資料。`;return}}
  if(W.includes(c)){$('uwMsg').textContent=`${nameOf(c)}（${c}）已經在自選股裡了。`;return}W.unshift(c);save();$('uwIn').value='';$('uwMsg').textContent=`已加入 ${nameOf(c)}（${c}）。`;render()}
/* 讓卡片點開時有 K 線：不在 us.json 的股票從 us_k.json 補進去 */
document.addEventListener('click',e=>{const q=e.target.closest('#usWatch [data-uq]');if(!q||e.target.closest('[data-uwx],details'))return;const c=q.dataset.uq;const d=D();if(d&&!((d.stocks||{})[c])&&!((d.ohlc||{})[c])&&K&&K[c]){d.ohlc=d.ohlc||{};d.ohlc[c]=K[c][1]}},true);
async function boot(){while(!D())await new Promise(r=>setTimeout(r,1500));W=load()||defaults();render();loadK().then(()=>render());initDB();
  setInterval(()=>{const uv=$('usView');if(uv&&!uv.hidden)render()},60000)}
window.USWATCH={render,add,list:()=>W};window.USK=()=>K;
boot();
})();
