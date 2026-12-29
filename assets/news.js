/* 📰 消息雷達（scripts/news_watch.py 產生，放在 news 分支）：
   1. 本週大事＋可能的影響＋歷史上這類事件實際動多少  2. 正在發酵的大主題  3. 突然大漲大跌的股票＋可能原因（盤中即時補上剛發生的）  4. 個股頁的「這檔的消息」 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/news/';
let J=null,S=null,sp=null;const open=new Set();
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const pf=(v,d=1)=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(d)+'%';const cls=v=>v>0?'up':v<0?'dn':'';
const isU=c=>/^[A-Z]/.test(c);const url=u=>/^https:\/\//.test(u||'')?esc(u):'#';
const tw=ts=>new Date(ts*1000+288e5);const p2=n=>String(n).padStart(2,'0');
const when=ts=>{const h=(Date.now()/1000-ts)/3600;if(h>=0&&h<1)return Math.max(1,Math.round(h*60))+' 分鐘前';if(h>=0&&h<24)return Math.round(h)+' 小時前';const d=tw(ts);return p2(d.getUTCMonth()+1)+'/'+p2(d.getUTCDate())};
const WD=['日','一','二','三','四','五','六'];const dlab=d=>{const t=new Date(d+'T00:00:00Z');return (t.getUTCMonth()+1)+'/'+t.getUTCDate()+'（'+WD[t.getUTCDay()]+'）'};
const twToday=()=>tw(Date.now()/1000).toISOString().slice(0,10);
const st=document.createElement('style');st.textContent=`.nwS{border:3px solid #f59e0b;border-radius:12px;padding:12px 14px;margin:10px 0}.nwS h3{margin:14px 0 4px;font-size:17px}.nwS ul,.nwC ul{list-style:none;margin:0;padding:0}
.nwE{padding:9px 0;border-bottom:1px solid var(--soft,#ddd);font-size:14.5px;line-height:1.55}.nwE.past{opacity:.6}.nwE .t{font-weight:800;margin-right:6px}.nwE .im{font-size:13.5px;margin-top:2px}
.nwT{display:inline-block;font-size:12px;font-weight:700;padding:0 6px;border:1.5px solid currentColor;border-radius:4px;margin-right:5px;line-height:18px;white-space:nowrap}
.nwK{display:inline-block;border:1.5px solid var(--soft,#ccc);border-radius:999px;padding:1px 9px;margin:3px 4px 0 0;font-size:13px;font-weight:700;background:none;color:inherit;cursor:pointer;min-height:28px}
.nwA{font-size:14px;line-height:1.5;padding:3px 0}.nwA a{color:inherit}.nwC{margin:10px 0;padding:12px 14px;border:2px solid #f59e0b;border-radius:12px;font-size:14.5px}.nwC h4{margin:10px 0 4px}.nwC h4:first-child{margin-top:0}
.nwM{margin:6px 0 0;min-height:36px;padding:0 14px;font-weight:700;border:2px solid var(--line,#111);background:none;color:inherit;border-radius:8px;cursor:pointer}`;document.head.appendChild(st);
const tag=(k,pol)=>k||pol?`<span class="nwT ${cls(pol)}">${esc(k||(pol>0?'偏多':'偏空'))}</span>`:'';
const trans=t=>/[\u4e00-\u9fff]/.test(t)?'':` <a class="s" target="_blank" rel="noopener" href="https://translate.google.com/?sl=en&tl=zh-TW&op=translate&text=${encodeURIComponent(t)}">翻中文</a>`;
const art=a=>`<li class="nwA">${tag(a[1],a[2])}<a href="${url(a[5])}" target="_blank" rel="noopener">${esc(a[3])}</a> <span class="s">${esc(a[4])}・${when(a[0])}</span>${trans(a[3])}</li>`;
function nameOf(c){try{if(isU(c)){const K=window.USK&&USK();return K&&K[c]?K[c][0].replace(/,? (Inc|Corp).*$/,''):c}const n=((window.TWD||{}).names||{})[c];if(n)return n}catch(e){}
  for(const m of['tw','us'])for(const x of(((J||{}).mv||{})[m]||[]))if(x.c===c)return x.n;return NM[c]||c}
const NM={'2330':'台積電','2454':'聯發科','3711':'日月光投控','2382':'廣達','3231':'緯創','2317':'鴻海','2308':'台達電','2881':'富邦金','2882':'國泰金','2603':'長榮','1301':'台塑','2002':'中鋼','6505':'台塑化','2610':'華航','2618':'長榮航','3017':'奇鋐','3324':'雙鴻','2408':'南亞科','2344':'華邦電','3260':'威剛','8299':'群聯','2634':'漢翔','8033':'雷虎'};
const chip=c=>`<button class="nwK" data-oq="${esc(c)}">${esc(nameOf(c))}${nameOf(c)!==c?` <span style="opacity:.6">${esc(c)}</span>`:''}</button>`;
const chips=(s,m)=>{const L=((s||{})[m]||[]);return L.length?`<div>${L.map(chip).join('')}</div>`:''};
function load(){return fetch(RAW+'news.json?t='+Math.floor(Date.now()/12e4)).then(r=>r.ok?r.json():null).then(j=>{if(j)J=j}).catch(()=>{})}
let sAt=0;function loadS(){if(sp&&Date.now()-sAt<10*6e4)return sp;sAt=Date.now();return sp=fetch(RAW+'stocks.json?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>{if(j)S=j;else sp=null}).catch(()=>{sp=null})}

/* 事件：歷史上這種日子實際動多少 */
function histTxt(e,m){const H=(J.hs||{}),h=e.h&&H[e.h],b=H.base;if(!h||!b)return '';
  const r=h.g/b.g;return `<div class="im">📊 過去 ${h.n} 次公布當天：標普通常漲或跌 <b>${h.g}%</b>（平常日 ${b.g}%，都取中位數）、費半 <b>${h.s}%</b>（平常 ${b.s}%）${m==='tw'&&h.t?`、台股隔天 <b>${h.t}%</b>（平常 ${b.t}%）`:''}；標普收漲的比例 ${h.up}%。→ ${r>=1.25?'<b>這天波動通常明顯比較大</b>':r>=1.08?'這天波動稍微大一點':'其實跟平常日差不多，除非內容很意外'}，方向猜不準。</div>`}
function evHTML(e,m){const past=e.ts<Date.now()/1000-3600&&e.t||e.d<twToday();const v=(e.v||[]).filter(x=>x[1]||x[2]);
  return `<li class="nwE${past?' past':''}"><span class="t">${esc(e.t||'整天')}</span><b>${'★'.repeat(e.lv)} ${esc(e.n)}</b>${past?' <span class="s">（已公布）</span>':''}
  <div class="im">${esc(e.w)}${v.length&&e.lv>1||v.length===1?` <span class="s">市場預期 ${esc(v[0][1]||'—')}，前次 ${esc(v[0][2]||'—')}</span>`:''}</div>
  ${e.up?`<div class="im"><span class="up">▲ ${esc(e.up)}</span></div>`:''}${e.dn?`<div class="im"><span class="dn">▼ ${esc(e.dn)}</span></div>`:''}${histTxt(e,m)}${chips(e.st,m)}</li>`}
function weekHTML(m){const W=J.wk;if(!W||!W.e)return '<p class="s">本週行事曆準備中。</p>';const E=W.e.filter(e=>m==='us'?e.c!=='TW':!(e.c==='US'&&e.lv<2));
  const big=E.filter(e=>e.lv>=2),small=E.filter(e=>e.lv<2);const by=L=>{let d='',o='';L.forEach(e=>{if(e.d!==d){if(d)o+='</ul>';d=e.d;o+=`<div style="font-weight:800;margin-top:8px">${dlab(d)}${d===twToday()?' <span class="nwT">今天</span>':''}</div><ul>`}o+=evHTML(e,m)});return o+(d?'</ul>':'')};
  const k='wk'+m;return (big.length?by(big):'<p class="s">這週沒有重大的固定事件。</p>')+(small.length?`<button class="nwM" data-nwo="${k}">${open.has(k)?'收起':'還有 '+small.length+' 個影響比較小的'}</button>${open.has(k)?by(small):''}`:'')}
function rangeTxt(){const v=J.vix;if(!v)return '';const w=v/Math.sqrt(52);return `<p style="font-size:14.5px;margin:6px 0">📏 恐慌指數 VIX 現在 ${v}，代表市場估標普 500 一週大約會在 <b>±${w.toFixed(1)}%</b> 以內（約 68% 的機率）。</p>`}
function themeHTML(m){const T=(J.th||[]);if(!T.length)return '';const k='th'+m;const L=open.has(k)?T:T.slice(0,4);
  return L.map(t=>`<div class="nwE"><b style="font-size:15.5px">${esc(t.n)}</b> <span class="s">近 24 小時 ${t.c1}${t.full?'+':''} 則、近 3 天 ${t.c3}${t.full?'+':''} 則${t.pn+t.nn>=5?`｜標題偏多 ${t.pn}、偏空 ${t.nn}`:''}</span>
  <ul>${t.a.slice(0,3).map(a=>`<li class="nwA"><a href="${url(a[3])}" target="_blank" rel="noopener">${esc(a[1])}</a> <span class="s">${esc(a[2])}・${when(a[0])}</span></li>`).join('')}</ul>
  <div class="im"><span class="up">▲ ${esc(t.up)}</span></div><div class="im"><span class="dn">▼ ${esc(t.dn)}</span></div>${chips(t.st,m)}</div>`).join('')+(T.length>4?`<button class="nwM" data-nwo="${k}">${open.has(k)?'收起':'看另外 '+(T.length-4)+' 個主題'}</button>`:'')}

/* 突然大變動 */
function why(x){const a=x.a||[],w=x.w||[];if(a.length||w.length)return `${w.length?`<div class="im">🌐 ${w.map(esc).join('；')}</div>`:''}<ul>${a.map(art).join('')}</ul>${!a.length?'<div class="s">沒找到這檔自己的消息，比較像是跟著一起動。</div>':''}`;
  return `<div class="s">${x.live?'剛發生，消息約 15 分鐘內會自動補上。':'找不到對應的消息（可能是籌碼、技術面或還沒公開的原因）。'} <a target="_blank" rel="noopener" href="https://www.google.com/search?tbm=nws&q=${encodeURIComponent(x.n+' '+x.c)}">自己查新聞</a></div>`}
function mvRow(x){return `<li class="nwE"><button class="nm-btn" data-oq="${esc(x.c)}" style="font-weight:800;font-size:15.5px">${esc(x.n)} <span style="opacity:.65">${esc(x.c)}</span></button>
  <b class="${cls(x.ch)}" style="font-size:17px;margin-left:6px">${pf(x.ch)}</b> <span class="s">${x.ph?esc(x.ph)+'｜':''}${x.live?'現在｜':''}${x.z?`平常一天的 ${x.z} 倍`:''}${x.vr?`｜成交量 ${x.vr} 倍`:''}${x.since!=null?`｜之後到現在 <span class="${cls(x.since)}">${pf(x.since)}</span>`:''}</span>${why(x)}</li>`}
function liveMoves(m,have){const o=[];try{if(m==='us'){const L=window.USLIVE;const ph=(L&&L.intra||{}).phase;if(L&&L.q&&ph==='盤中')for(const[c,q]of Object.entries(L.q)){if(/^\^|=|SPY/.test(c)||have.has(c))continue;const amt=q[0]*(q[5]||0)/1e8;if(Math.abs(q[1])>=5&&amt>=1)o.push({c,n:nameOf(c),ch:q[1],amt,live:1})}}
  else{const L=window.TWLIVE;if(L&&(L.t||'').slice(0,10)===twToday()&&(L.t||'').slice(11,16)>='09:05')for(const[c,q]of Object.entries(L.q||{})){if(!/^\d{4}$/.test(c)||/^00/.test(c)||have.has(c)||!q.p||!q.y)continue;const ch=(q.p/q.y-1)*100,amt=q.p*(q.v||0)/1e5;if(Math.abs(ch)>=6&&amt>=3)o.push({c,n:q.n||nameOf(c),ch,amt,live:1})}}}catch(e){}
  return o.sort((a,b)=>Math.abs(b.ch)-Math.abs(a.ch)).slice(0,10)}
function movesHTML(m){const A=((J.mv||{})[m]||[]);const ds=[...new Set(A.map(x=>x.d))].sort().reverse();const today=ds[0];const now=m==='us'?new Date(Date.now()).toLocaleDateString('en-CA',{timeZone:'America/New_York'}):twToday();
  const LV=liveMoves(m,new Set(A.filter(x=>x.d===now).map(x=>x.c)));const X=m==='us'?(J.ext||[]):[];const fresh=Date.now()/1000-J.ts<3*3600;let o='';
  if(LV.length)o+=`<div style="font-weight:800;margin-top:8px">🔴 現在正在大變動</div><ul>${LV.map(mvRow).join('')}</ul>`;
  if(X.length&&fresh)o+=`<div style="font-weight:800;margin-top:8px">🌙 盤前／盤後／夜盤突然變動（成交少，開盤後可能不一樣）</div><ul>${X.slice(0,8).map(mvRow).join('')}</ul>`;
  const k='mv'+m;let shown=0,nd=0;ds.forEach((d,i)=>{if(shown>=6&&!open.has(k))return;const L=A.filter(x=>x.d===d);const kd=k+d;const n=open.has(kd)?99:8;shown+=L.length;nd++;o+=`<div style="font-weight:800;margin-top:10px">${dlab(d)}${m==='us'?' 美股':''}</div><ul>${L.slice(0,n).map(mvRow).join('')}</ul>${L.length>n?`<button class="nwM" data-nwo="${kd}">這天還有 ${L.length-n} 檔</button>`:''}`});
  if(ds.length>nd||open.has(k))o+=` <button class="nwM" data-nwo="${k}">${open.has(k)?'收起':'再看前 '+(ds.length-nd)+' 個交易日'}</button>`;
  return o||'<p class="s">最近沒有股票出現不尋常的大變動。</p>'}
function btTxt(m){const B=(J.bt||{})[m];if(!B||!B.up||!B.dn)return '';const s=(x,w)=>`大${w}之後 5 天繼續比大盤${w==='漲'?'強':'弱'}的比例 <b>${x.cont}%</b>（${x.n} 次）`;
  return `<p class="s" style="margin:6px 0">📊 看到消息再追有用嗎？用網站上的日 K 統計：${s(B.up,'漲')}；${s(B.dn,'跌')}。${Math.abs(B.up.cont-50)<=8&&Math.abs(B.dn.cont-50)<=8?'都接近一半，也就是<b>消息出來、股價已經跳了之後再追，沒有明顯優勢</b>。':B.up.cont<=50&&B.dn.cont<=42?'也就是<b>大漲之後再追沒有優勢</b>；大跌之後 5 天反而有 '+(100-B.dn.cont)+'% 比大盤強，但只統計最近約半年、很多次集中在同幾天，不能當成規律。':''}</p>`}
function sec(m){const at=J.t||'';return `<section class="band sep nwS" id="${m}News" data-jump="📰 本週消息">
  <h2 style="margin:0">📰 本週消息與影響（${m==='us'?'美股':'台股'}）</h2><p class="s" style="margin:2px 0">消息更新：${esc(at)}（平日約每 15–30 分鐘自動更新）｜時間都是台灣時間</p>
  ${rangeTxt()}<h3>📅 這週固定會公布的</h3>${weekHTML(m)}<h3>🔥 正在發酵的大消息</h3>${themeHTML(m)}
  <p class="s" style="margin:8px 0 0">「偏多／偏空」是用標題關鍵字判斷，會有誤判。突發消息（政策、戰爭、意外）沒辦法事先知道。不是買賣建議。</p></section>`}
function sec2(m){return `<section class="band sep nwS" id="${m}Moves" data-jump="🚨 突然大漲跌" style="border-color:#ef4444"><h2 style="margin:0">🚨 突然大漲大跌：可能的原因（${m==='us'?'美股':'台股'}）</h2>
  <p class="s" style="margin:2px 0">只列成交量夠大、漲跌遠超過自己平常波動的股票。原因是找時間最接近、方向最符合的新聞${m==='tw'?'和公司公告':''}，不保證就是真正原因。</p>${btTxt(m)}${movesHTML(m)}</section>`}
let busy=false;function mount(){if(!J)return;busy=true;[['us','usView'],['tw','twView']].forEach(([m,v])=>{const V=document.getElementById(v);if(!V)return;[[m+'News',sec],[m+'Moves',sec2]].forEach(([id,fn])=>{let h;try{h=fn(m)}catch(e){console.warn('news',e);return}const old=document.getElementById(id);if(old&&old._h===h)return;const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;if(old)old.replaceWith(n);else V.appendChild(n)})});busy=false}
document.addEventListener('click',e=>{const b=e.target.closest('[data-nwo]');if(!b)return;const k=b.dataset.nwo;open.has(k)?open.delete(k):open.add(k);if(b.closest('.nwC'))card(true);else mount()});

/* 個股頁 */
function codeOf(b){const s=b.querySelector('.qv-head h3 .mute,h3 .mute');return s?s.textContent.trim():null}
function cardHTML(c){const m=isU(c)?'us':'tw';const L=((S||{})[m]||{})[c]||[];const M=((J.mv||{})[m]||[]).filter(x=>x.c===c);const X=(J.ext||[]).filter(x=>x.c===c&&Date.now()/1000-J.ts<3*3600);const lv=liveMoves(m,new Set(M.filter(x=>x.d===(m==='us'?new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'}):twToday())).map(x=>x.c))).filter(x=>x.c===c);
  const T=(J.th||[]).filter(t=>((t.st||{})[m]||[]).includes(c));const now=Date.now()/1000;const E=((J.wk||{}).e||[]).filter(e=>e.ts>now-3600&&(((e.st||{})[m]||[]).includes(c)||(e.lv>=3&&e.c!=='TW')));
  const up=L.filter(a=>a[2]>0).length,dn=L.filter(a=>a[2]<0).length;const mv=[...lv,...X,...M];
  const head=L.length?`最近 7 天重要消息 ${L.length} 則：偏多 ${up}、偏空 ${dn} → ${up>dn+1?'<b class="up">消息面偏正面</b>':dn>up+1?'<b class="dn">消息面偏負面</b>':'<b>消息面中性</b>'}`:'最近 7 天沒抓到這檔的重要新聞';
  return `<div class="nwC"><h4>📰 這檔的消息</h4><div>${S?head:'新聞載入中…'}</div>
  ${mv.length?`<h4>🚨 最近突然大變動</h4><ul>${mv.map(x=>`<li class="nwE"><b>${x.live?'現在':x.ph?esc(x.ph):dlab(x.d)}</b> <b class="${cls(x.ch)}">${pf(x.ch)}</b> <span class="s">${x.z?`平常一天的 ${x.z} 倍`:''}${x.since!=null?`｜之後到現在 ${pf(x.since)}`:''}</span>${why(x)}</li>`).join('')}</ul>`:''}
  ${L.length?`<h4>最近的消息</h4><ul>${L.map(art).join('')}</ul>`:''}
  ${T.length?`<h4>會影響它的大主題</h4>${T.map(t=>`<div class="nwA"><b>${esc(t.n)}</b>（近 24 小時 ${t.c1}${t.full?'+':''} 則）：<span class="up">${esc(t.up)}</span>；<span class="dn">${esc(t.dn)}</span>${t.a[0]?`<br><a href="${url(t.a[0][3])}" target="_blank" rel="noopener">${esc(t.a[0][1])}</a> <span class="s">${when(t.a[0][0])}</span>`:''}</div>`).join('')}`:''}
  ${E.length?`<h4>這週要注意</h4><ul>${E.slice(0,5).map(e=>`<li class="nwA"><b>${dlab(e.d)} ${esc(e.t)}</b> ${'★'.repeat(e.lv)} ${esc(e.n)}${e.dn?`<br><span class="s">▲ ${esc(e.up)}｜▼ ${esc(e.dn)}</span>`:''}</li>`).join('')}</ul>`:''}
  <p class="s" style="margin:6px 0 0">更新 ${esc((S||{}).t||J.t)}。偏多偏空用標題關鍵字判斷；財報日期目前沒有穩定來源，請以公司公告為準。</p></div>`}
function card(){const b=document.querySelector('.qv-wrap.on .qv-body');if(!b||!J)return;const c=codeOf(b);if(!c||!/^([A-Z][A-Z.\-]*|\d{4,6}[A-Z]?)$/.test(c))return;const v=b.querySelector('.verdict');if(!v)return;if(!S||Date.now()-sAt>10*6e4)loadS().then(()=>S&&card());
  let h;try{h=cardHTML(c)}catch(e){console.warn('news card',e);return}const old=b.querySelector('.nwC');
  if(!old||old._h!==h){const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;if(old)old.replaceWith(n);else v.after(n)}
  /* 台股原本「最近發生的事」也列新聞，這裡已經有了就不重複 */
  if(((S||{}).tw||{})[c])b.querySelectorAll('.evbox li a[href*="news.google"]').forEach(a=>{const li=a.closest('li');if(li&&!li.hidden){li.hidden=true;li.style.display='none'}})}
let tm=null;new MutationObserver(()=>{if(busy||!document.querySelector('.qv-wrap.on'))return;clearTimeout(tm);tm=setTimeout(card,450)}).observe(document.body,{childList:true,subtree:true});
/* 頁面最下面的「新聞」清單也換成每 15 分鐘更新的 */
function feed(){const G=J&&J.gn;if(!G)return;for(const [D,k,at] of [[window.USD,'us','unf'],[window.TWD,'tw','nf']]){if(!D||!(G[k]||[]).length||D._gn===J.ts)continue;const key=x=>String(x[2]).slice(0,14);const have=new Set(G[k].map(key));D.news=[...G[k],...(D.news||[]).filter(x=>!have.has(key(x))&&k==='tw')].sort((a,b)=>a[0]<b[0]?1:-1).slice(0,60);D._gn=J.ts;const b=document.querySelector(`[data-${at}][aria-pressed="true"]`);if(b)b.click()}}
load().then(()=>{mount();feed();setTimeout(()=>{mount();feed()},5000)});setInterval(()=>{if(!document.hidden)load().then(()=>{mount();card();feed()})},3*6e4);setInterval(()=>{if(!document.hidden)mount()},45000);
window.NEWSW=()=>({J,S});window.NEWSLOAD=()=>loadS();
})();
