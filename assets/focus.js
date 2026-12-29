/* ⭐ 今天重點（一頁看完，不用自己到處找）＋ 🧠 預測帳本（模型真實成績）
   全部用網站上同一組模型算，跟每檔股票裡的「綜合結論」一致。 */
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const pf=(v,d=1)=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(d)+'%';const sg=v=>v>0?'up':v<0?'dn':'';
const pct=v=>v==null||!isFinite(v)?'—':Math.round(v*100)+'%';
const st=document.createElement('style');st.textContent=`.fcS{border:4px solid var(--ink,#111);border-radius:14px;padding:14px 16px;margin:10px 0}.fcS h3{margin:14px 0 4px;font-size:17px}.fcS ul{margin:4px 0;padding-left:1.2em;line-height:1.65;font-size:14.5px}
.fcR{padding:9px 0;border-bottom:1px solid var(--soft,#ddd);font-size:14.5px;line-height:1.55}.fcR .nm-btn{font-weight:800;font-size:16px}.fcR .v{display:inline-block;border:1.5px solid currentColor;border-radius:5px;padding:0 7px;font-weight:700;font-size:13px;margin-left:6px}
.fcL{height:44px;display:flex;align-items:center;gap:2px;margin-top:4px}.fcL i{flex:1;max-width:14px;display:block;border-radius:2px}`;document.head.appendChild(st);
const us=m=>m==='us';const P=(m,v)=>v==null||!isFinite(v)?'—':us(m)?'$'+(+v).toFixed(2):(+v).toLocaleString('en-US',{maximumFractionDigits:v<100?2:v<1000?1:0});
function quote(m,c){if(us(m)){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];return q?{p:q[0],ch:q[1]}:null}const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(q&&q.y)return{p:q.p,ch:(q.p/q.y-1)*100};const r=window.AIROWS&&AIROWS(c);if(!r||r.length<2)return null;const a=r[r.length-1][4],b=r[r.length-2][4];return{p:a,ch:(a/b-1)*100}}
function lv(m,c){try{const r=AIROWS(c);if(!r||r.length<30||!window.EX||!EX.levels)return null;const q=quote(m,c);return EX.levels(r,q&&q.p,us(m))}catch(e){return null}}
const name=(m,c)=>{const V=window.AIINDIE&&AIINDIE(c);let n=us(m)?((((window.USD||{}).all||{})[c]||{}).n||(V&&V.name)||c):(window.AINAME?AINAME(c):c);return String(n).replace(/,? (Inc|Corp|Company).*$/,'')};
const btn=(m,c)=>{const n=name(m,c);return `<button class="nm-btn" data-oq="${esc(c)}">${esc(n)}${n!==c?` <span style="opacity:.65">${esc(c)}</span>`:''}</button>`};
const jump=(m,c)=>{try{const J=window.JUMPRAW&&JUMPRAW();return J&&J[m]&&J[m].s[c]}catch(e){return null}};
const news=(m,c)=>{const N=window.NEWSW&&NEWSW();return (N&&N.S&&N.S[m]&&N.S[m][c])||[]};
function watch(m){try{const s=JSON.parse(localStorage.getItem(us(m)?'us-watch':'tw-watch')||'null');if(Array.isArray(s)&&s.length)return s}catch(e){}return us(m)?Object.keys((window.USD||{}).stocks||{}).filter(c=>!['SPY','QQQ'].includes(c)):((window.TWD||{}).watch||[])}

/* 1 大盤一句話 */
function market(m){const o=[];const L=window.USLIVE,N=window.NEWSW&&NEWSW().J;const q=c=>L&&L.q&&L.q[c];const sp=q('^GSPC'),sx=q('^SOX'),ts=q('TSM');const on=(L&&L.intra||{}).phase==='盤中';const A=window.ALPHADATA&&ALPHADATA();
  if(us(m)){if(sp)o.push(`標普 500 ${on?'現在':'上一盤'} <b class="${sg(sp[1])}">${pf(sp[1],2)}</b>、費半 <b class="${sg(sx&&sx[1])}">${pf(sx&&sx[1],2)}</b>。`);if(N&&N.vix)o.push(`恐慌指數 ${N.vix}：${N.vix>=25?'<b>偏高，波動會很大，部位要小</b>':N.vix>=18?'有點緊張，留意突然的大波動':'市場算平靜'}；這週標普大約在 ±${(N.vix/Math.sqrt(52)).toFixed(1)}% 內（68% 機率）。`)}
  else{const X=(window.TWD||{}).usx||{};const beta=X.beta||.37;if(sx)o.push(`美股${on?'現在':'上一盤'}：費半 <b class="${sg(sx[1])}">${pf(sx[1],2)}</b>${ts?`、台積電 ADR <b class="${sg(ts[1])}">${pf(ts[1],2)}</b>`:''} → 照過去的關係，台股下一盤大約受影響 <b class="${sg(sx[1])}">${pf(sx[1]*beta,2)}</b>（${Math.abs(sx[1]*beta)<.3?'影響不大，看台股自己':sx[1]>0?'偏向開高':'偏向開低'}）。`);
    const M=A&&A.tw&&A.tw.mkt&&A.tw.mkt['5'];if(M)o.push(`加權指數 5 天後上漲機率 ${pct(M.p)}（歷史上平常就有 ${pct(M.always_up)}，方向沒有優勢）。`)}
  return o}
/* 2 接下來 36 小時的大事 */
function events(m){const N=window.NEWSW&&NEWSW().J;const now=Date.now()/1000;const E=((N&&N.wk||{}).e||[]).filter(e=>e.ts>now-1800&&e.ts<now+72*3600&&e.lv>=2&&(us(m)?e.c!=='TW':true)).slice(0,4);const T=(N&&N.th||[]).filter(t=>((t.st||{})[m]||[]).length).slice(0,2);
  const d=ts=>{const t=new Date(ts*1000+288e5);return `${t.getUTCMonth()+1}/${t.getUTCDate()}`};
  return E.map(e=>`<li><b>${d(e.ts)} ${esc(e.t||'')}</b> ${'★'.repeat(e.lv)} ${esc(e.n)}</li>`).concat(T.map(t=>`<li>🔥 <b>${esc(t.n)}</b>（近 24 小時 ${t.c1} 則${t.nn>t.pn*1.5?'，標題多半偏空':t.pn>t.nn*1.5?'，標題多半偏多':''}）：${esc((t.a[0]||[])[1]||'')}</li>`))}
/* 3 自選股一行一檔 */
function row(m,c,why){const W=window.SWING5&&SWING5(c);const q=quote(m,c),K=lv(m,c),j=jump(m,c),n=news(m,c);const w=[];if(!W||W.S==null)return '';
  if(j&&j[3]+j[4]>=(us(m)?13:42))w.push(`⚡ 5 天內容易大動（漲 ${Math.round(j[3])}%／跌 ${Math.round(j[4])}%）`);const nn=n.filter(a=>a[2]<0).length,np=n.filter(a=>a[2]>0).length;if(nn>np+1)w.push(`📰 消息偏空（${nn} 則）`);else if(np>nn+1)w.push(`📰 消息偏多（${np} 則）`);
  const vo=window.VOLCHK&&VOLCHK(c);if(vo&&vo.flag)w.push('📊 '+esc(vo.short));if(W.V&&W.V.chg)w.push('🔁 '+esc(W.V.chg));if(K&&q){if(q.p<=K.S1*1.005)w.push('已經貼近支撐');else if(q.p>=K.R1*.995)w.push('已經貼近壓力')}
  return `<div class="fcR">${btn(m,c)}${q?` ${P(m,q.p)} <span class="${sg(q.ch)}">${pf(q.ch,2)}</span>`:''}<span class="v ${W.L[1]}">5–10 天 ${W.L[0]}</span>${(()=>{const t=window.THLONG&&THLONG(c);return t?`<span class="v ${t[1]}">3 個月 ${t[0]}</span>`:''})()}
  ${K?`<div>支撐 <b class="dn">${P(m,K.S1)}</b>｜壓力 <b class="up">${P(m,K.R1)}</b>｜跌破 <b>${P(m,K.stop)}</b> 代表看錯</div>`:''}${why?`<div class="s">${why}</div>`:''}${w.length?`<div style="font-size:13.5px">${w.join('　')}</div>`:''}</div>`}
/* 4、5 全市場挑：綜合分數最高／最低，只看成交夠大的 */
let PK={};function picks(m){const k=m+Math.floor(Date.now()/3e5)+((window.LEDGER&&LEDGER()||{}).t||'')+!!(window.ALPHADATA&&ALPHADATA());if(PK[m]&&PK[m].k===k)return PK[m];if(!window.SWING5||!window.AIINDIE)return null;let C=[];
  if(us(m)){C=Object.keys((window.USLIVE||{}).q||{}).filter(c=>/^[A-Z][A-Z\-]*$/.test(c)&&AIINDIE(c)&&USLIVE.q[c][0]*(USLIVE.q[c][5]||0)>3e8&&!/倍/.test(name(m,c))&&!/ETF|基金|美債/.test(name(m,c)))}
  else{const A=window.ALPHADATA&&ALPHADATA();if(!A||!A.tw)return null;const amt=c=>{const r=AIROWS(c);return r&&r.length>5?r.slice(-5).reduce((s,x)=>s+x[4]*(x[5]||0),0)/5/1e5:0};C=Object.keys(A.tw.s).filter(c=>AIINDIE(c)&&amt(c)>=2)}
  if(C.length<30)return null;
  /* 先用不含相似型態的分數初選，再對前後各 25 檔算完整分數（跟個股頁同一個公式） */
  const pre=C.map(c=>{const V=AIINDIE(c),A=!us(m)&&window.ALPHA&&ALPHA(c),W=LGW(us(m));return[c,W.ind5*Math.max(-1,Math.min(1,V.score/.5))+(A&&A.use&&A.r5!=null?W.alp5*(A.r5-.5)*2.2:0)]}).sort((a,b)=>b[1]-a[1]);
  const full=L=>L.map(([c])=>({c,W:SWING5(c)})).filter(x=>x.W.S!=null);const up=full(pre.slice(0,25)).filter(x=>x.W.S>.12).sort((a,b)=>b.W.S-a.W.S),dn=full(pre.slice(-25)).filter(x=>x.W.S<-.12).sort((a,b)=>a.W.S-b.W.S);
  const ok=up.filter(x=>{const r=AIROWS(x.c);if(!r)return false;const a=r[r.length-1],b=r[r.length-2];const d1=a[4]/b[4]-1;if(!us(m)&&d1>.092)return false;if(d1<-(us(m)?.06:.065))return false;/* 漲停買不到；剛大跌的不列為條件好 */const j=jump(m,x.c);if(j&&j[4]>=(us(m)?20:28))return false;return news(m,x.c).filter(z=>z[2]<0).length<=news(m,x.c).filter(z=>z[2]>0).length+2});
  return PK[m]={k,up:ok.slice(0,5),dn:dn.slice(0,5),n:C.length}}
const whyOf=x=>x.W.parts.map(esc).join('；');
window.FOCUSD={picks,events,market,watch,name,quote,lv,news,jump};
function record(m){const L=window.LEDGER&&LEDGER();const M=L&&L.m&&L.m[m];if(!M)return '';const t=M.T||{};const a=t.ind5,b=t.alp5;const f=x=>x&&x.days?`${esc(x.n)} ${x.days} 天、平均猜對 ${(x.hit*100).toFixed(0)}%`:null;const s=[f(a),f(b)].filter(Boolean);return s.length?`上線後真實成績：${s.join('；')}（<a href="#${m}Ledger" data-goto="${m}Ledger">看全部</a>）。`:''}
function html(m){const mk=market(m),ev=events(m),W=watch(m).slice(0,12),pk=picks(m);if(!mk.length&&!pk)return '';const A=window.ALPHADATA&&ALPHADATA();const weak=us(m);
  return `<section class="band sep fcS" id="${m}Focus" data-jump="⭐ 今天重點"><h2 style="margin:0">⭐ 今天重點：看這裡就好（${us(m)?'美股':'台股'}）</h2><p class="s" style="margin:2px 0">系統每 5 分鐘把大盤、消息、所有模型整理成這一頁，點股票名字看細節。</p>
  <h3>🌏 大盤</h3><ul>${mk.map(x=>`<li>${x}</li>`).join('')}</ul>${ev.length?`<h3>📅 接下來要注意</h3><ul>${ev.join('')}</ul>`:''}
  <h3>⭐ 我的自選股</h3>${W.map(c=>row(m,c)).join('')||'<p class="s">還沒有自選股。</p>'}
  ${pk?`<h3>👀 條件比較好的（從 ${pk.n} 檔成交夠大的裡面挑）</h3><p class="s" style="margin:0">${weak?'⚠️ 美股的方向模型回測沒有優勢，這裡只是「技術面、相對強弱、消息加起來最好的」，猜對率大約一半。':'綜合分數最高的 5 檔。模型的優勢很小，分散看、不要只押一檔；已排除漲停鎖住、剛大跌、很容易再大跌和消息明顯偏空的。'}</p>${pk.up.length?pk.up.map(x=>row(m,x.c,whyOf(x))).join(''):'<p class="s">現在沒有股票的條件夠好，<b>空手等也是一種選擇</b>。</p>'}
  <h3>⚠️ 條件比較差、手上有的要小心</h3>${pk.dn.length?pk.dn.map(x=>row(m,x.c,whyOf(x))).join(''):'<p class="s">目前沒有。</p>'}`:'<p class="s">個股排名計算中…</p>'}
  <p class="s" style="margin:10px 0 0">${record(m)}這些是機率和條件，不是買賣建議。</p></section>`}

/* 🧠 預測帳本 */
function ledger(m){const L=window.LEDGER&&LEDGER();const M=L&&L.m&&L.m[m];if(!M)return '';const T=M.T||{};const W=M.w||{};const nm={ind5:'獨立分析師',alp5:'10 年方向模型',kpt5:'K 線相似型態'};
  const bars=(x,base)=>`<div class="fcL">${(x.cur||[]).map(([d,v])=>{const z=Math.max(-1,Math.min(1,(v-base)/.3));return `<i title="${esc(d)}：${v}" style="height:${Math.max(3,Math.abs(z)*22)}px;background:${z>=0?'var(--up,#d33)':'var(--dn,#2a2)'};transform:translateY(${z>=0?-50:50}%)"></i>`}).join('')}</div>`;
  const line=(k,x)=>{if(!x.days)return `<div class="fcR"><b>${esc(x.n)}</b><div class="s">已經存了 ${x.pend} 天的預測，等 ${x.h} 個交易日後對答案。</div></div>`;const few=x.days<20?`<span class="s">（才 ${x.days} 天，還太少，先不要當真）</span>`:'';
    let t;if(k==='rng1')t=`最高價超過預估中間值的日子 <b>${Math.round(x.sp)}%</b>、最低價跌破的 <b>${Math.round(x.top)}%</b>（理想都是 50%，愈接近愈準）。`;
    else if(k==='jmp5')t=`排最前面的 20 檔，5 天內真的單日大漲的有 <b>${pct(x.hit)}</b>，全部股票平均 ${Math.round(x.sp)}%。`;
    else if(k==='gap1')t=`強弱排對的比例 <b>${(x.hit*100).toFixed(1)}%</b>（50% 是亂猜）；前 10% 比後 10% 隔天開盤平均多 ${pf(x.sp,2)}。包含漲停鎖住買不到的，實際做會比較差。`;
    else t=`強弱排對的比例 <b>${(x.hit*100).toFixed(1)}%</b>（50% 是亂猜）；前 10% 比後 10% 的股票，${x.h} 天平均多賺 <b class="${sg(x.sp)}">${pf(x.sp,2)}</b>；${x.pos!=null?pct(x.pos)+' 的日子方向是對的':''}。`;
    return `<div class="fcR"><b>${esc(x.n)}</b> <span class="s">${esc(x.from.slice(5))}～${esc(x.to.slice(5))}，${x.days} 天、還有 ${x.pend} 天待對答案</span><div>${t}${few}</div>${x.cur&&x.cur.length>1?bars(x,k==='rng1'||k==='jmp5'?.5:0):''}</div>`};
  return `<section class="band sep nwS" id="${m}Ledger" data-jump="🧠 模型成績" style="border-color:#16a34a"><h2 style="margin:0">🧠 預測帳本：模型的真實成績（${us(m)?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0">每天收盤後把所有模型的預測存起來、不能改，到期自動對答案，一直累積。跟回測不一樣，這是<b>真的先講、後來才揭曉</b>的成績。更新 ${esc(L.t)}</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14.5px;line-height:1.6"><b>現在「綜合結論」的權重</b>（依成績自動調整）：${Object.entries(W).sort((a,b)=>b[1]-a[1]).map(([k,w])=>`${nm[k]} <b>${Math.round(w*100)}%</b>`).join('、')}。<br><span class="s">剛開始主要看 10 年回測；真實紀錄愈多，愈看真實成績。準的變重、不準的變輕，單一模型最多 65%。${us(m)?'美股的 10 年模型回測沒效，所以是 0%。':''}</span></div>
  ${['alp5','ind5','rnk5','alp10','th20','th60','gap1','jmp5','rng1','kpt5'].filter(k=>T[k]).map(k=>line(k,T[k])).join('')}
  <p class="s" style="margin:6px 0 0">連續幾天的 5 天預測會重疊，所以 5 天份的紀錄其實差不多只等於 1 次獨立的考試；大約要累積 2～3 個月才看得出真本事。</p></section>`}
function mount(){[['us','usView'],['tw','twView']].forEach(([m,v])=>{const V=document.getElementById(v);if(!V||(us(m)&&!window.USD))return;if((location.hash==='#us')!==us(m)&&document.getElementById(m+'Focus'))return;
  for(const [id,fn] of [[m+'Focus',html],[m+'Ledger',ledger]]){let h='';try{h=fn(m)}catch(e){console.warn('focus',e)}if(!h)continue;const o=document.getElementById(id);if(o&&o._h===h)continue;const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;n._h=h;o?o.replaceWith(n):V.appendChild(n)}})}
document.addEventListener('click',e=>{const a=e.target.closest('[data-goto]');if(a){e.preventDefault();const x=document.getElementById(a.dataset.goto);x&&x.scrollIntoView({behavior:'smooth'})}});
[3500,8000,15000].forEach(t=>setTimeout(mount,t));setInterval(()=>{if(!document.hidden&&!document.querySelector('.qv-wrap.on'))mount()},30000);window.addEventListener('hashchange',()=>setTimeout(mount,1200));
})();
