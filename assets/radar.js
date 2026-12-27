/* 🎯 當沖雷達：此時此刻，熱門震盪股裡「條件比較到位」的是哪幾檔（只做多：跌到低檔、出現止跌才算）。每 1 分鐘重排。 */
(function(){
const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);
const pf=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(2)+'%';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const risk=()=>{try{return +localStorage.getItem('risk-twd')||3000}catch(e){return 3000}};
const fx=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||32.5}catch(e){return 32.5}};
function sess(m){if(m==='us'){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour12:false,weekday:'short',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date());const g=k=>(p.find(x=>x.type===k)||{}).value;const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday')),hm=(+g('hour')%24)*60+(+g('minute'));return wd>=1&&wd<=5&&hm>=570&&hm<960?'open':wd>=1&&wd<=5&&hm>=240&&hm<570?'pre':'closed'}
  const t=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*6e4),hm=t.getHours()*60+t.getMinutes(),wd=t.getDay();return wd>=1&&wd<=5&&hm>=540&&hm<810?'open':wd>=1&&wd<=5&&hm>=480&&hm<540?'pre':'closed'}
function mkt(m){try{if(m==='us'){const q=USLIVE.q['^GSPC']||USLIVE.q.SPY;return q?{ch:q[1],weak:q[1]<-0.6}:null}const ix=TWLIVE&&TWLIVE.ix;return ix&&ix.p&&ix.y?{ch:(ix.p/ix.y-1)*100,weak:(ix.p/ix.y-1)*100<-0.8}:null}catch(e){return null}}
function grade(m,r){let s=null;try{s=window.SWING&&SWING(r.c)}catch(e){}if(!s||!s.live)return null;const T=window.DTGET&&DTGET(r.c);const X=s.X;
  const lo=T?T.pL:s.lo,hi=T?T.pH:s.hi;const pos=hi>lo?(s.now-lo)/(hi-lo):.5;
  const F=m==='us'&&window.USFUND&&USFUND[r.c];const bad=F&&(F.g==='bad'||F.g==='lev');
  let lvl=0,why=[],warn=[];
  if(X&&X.d===-1){const deep=X.sofar>=0.8*s.med;const atLow=X.back<0.25*s.thr;
    if(deep)why.push(`這段已經跌 ${f(X.sofar,1)}%（平常一段 ${f(s.med,1)}%）`);else warn.push(`這段才跌 ${f(X.sofar,1)}%，平常一段 ${f(s.med,1)}%，可能還沒跌完`);
    if(atLow)why.push('價格還在這段的低點附近');else warn.push(`已經從低點彈了 ${f(X.back,1)}%（回測：彈起來之後才追，沒有優勢）`);
    if(pos<=.35)why.push('價格在今天預估區間的下緣');
    lvl=deep&&atLow&&pos<=.45?3:deep&&pos<=.5?2:pos<=.35?1:0}
  else if(X&&X.d===1){if(X.back>=0.5*s.thr&&pos<=.5){lvl=1;why.push(`上漲後拉回 ${f(X.back,1)}%，回到區間中下緣`)}else warn.push('現在是上漲段，別追高')}
  else if(pos<=.3){lvl=1;why.push('靠近今天預估低點')}
  const M=mkt(m);if(M&&M.weak&&lvl>0){lvl--;warn.push(`大盤偏弱（${pf(M.ch)}）`)}
  if(bad&&lvl>0){lvl--;warn.push('基本面差（虧損或槓桿）')}
  if(lvl<=0)return null;
  const entry=lvl>=3?s.now:(X&&X.d===-1?Math.max(Math.min(X.tgt,s.now),lo):Math.min(s.now,lo*1.005));
  const stop=(lvl>=3&&X&&X.d===-1?Math.min(X.ep,entry):entry)*(1-0.5*s.thr/100);
  const t1=Math.min(hi,entry*(1+s.med*0.5/100)),t2=Math.max(t1,Math.min(hi,entry*(1+s.med/100)));
  if(t2-entry<1.0*(entry-stop)){lvl=Math.min(lvl,1);warn.push('能賺的空間比停損小，不划算')}
  if(lvl<=0)return null;
  const per=Math.max(1e-9,entry-stop);const R=risk();const sh=m==='us'?Math.max(0,Math.floor(R/(per*fx()))):Math.max(0,Math.floor(R/per));
  return{r,s,T,lvl,why,warn,pos,entry,stop,t1,t2,sh,risk:(entry/stop-1)*100}}
function card(m,g,i){const $$=m==='us'?'$':'';const P=v=>$$+f(v,v<10?3:2);const tag=g.lvl===3?'<span class="xt r" style="background:#16a34a;color:#fff;border-color:#16a34a">✅ 條件到位</span>':g.lvl===2?'<span class="xt" style="background:#f59e0b;color:#111;border-color:#f59e0b">👀 快到了</span>':'<span class="xt">觀察</span>';
  const ntd=m==='us'?`（約 NT$${Math.round(g.s.now*fx()).toLocaleString('zh-TW')}／股）`:'';
  return `<div style="padding:10px 0;border-bottom:1px solid var(--soft,#ddd)">
  <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b>${i+1}.</b><button class="nm-btn" data-rq="${esc(g.r.c)}" style="font-weight:800;font-size:17px">${esc(g.r.n)} <span style="opacity:.65">${esc(g.r.c)}</span></button>${tag}<b>${P(g.s.now)}</b>${ntd}</div>
  <div style="font-size:14px;margin-top:4px">✔ ${g.why.join('；')}${g.warn.length?`<br>⚠️ ${g.warn.join('；')}`:''}</div>
  <table style="font-size:14px;margin-top:4px;border-collapse:collapse"><tr><td style="padding:1px 10px 1px 0">${g.lvl===3?'可以考慮買在':'等它到這附近再考慮'}</td><td><b>${P(g.entry)}</b> 附近${g.entry<g.s.now?`（比現在低 ${f((1-g.entry/g.s.now)*100,1)}%）`:''}</td></tr>
  <tr><td style="padding:1px 10px 1px 0">先賣一半</td><td><b class="up">${P(g.t1)}</b>（${pf((g.t1/g.entry-1)*100)}）</td></tr>
  <tr><td style="padding:1px 10px 1px 0">剩下的賣在</td><td><b class="up">${P(g.t2)}</b>（${pf((g.t2/g.entry-1)*100)}，今天預估高點 ${P(g.T?g.T.pH:g.s.hi)}）</td></tr>
  <tr><td style="padding:1px 10px 1px 0">跌破就停損</td><td><b class="dn">${P(g.stop)}</b>（${pf(-g.risk)}）</td></tr>
  <tr><td style="padding:1px 10px 1px 0">建議數量</td><td>${g.sh>0?`<b>${g.sh} 股</b>，要花約 NT$${Math.round(g.sh*g.entry*(m==='us'?fx():1)).toLocaleString('zh-TW')}（停損時最多賠約 NT$${risk().toLocaleString('zh-TW')}；錢不夠就買少一點，賠的也會等比例變少）`:'停損距離太遠，這檔不適合你設定的風險'}</td></tr></table></div>`}

/* 📈 今天穩定上漲中：全部股票裡，今天開盤到現在「一路穩穩往上」的（線性回歸 R²≥0.7、漲 ≥1.5%、離今天高點不遠） */
function trendList(m){const keys=m==='us'?Object.keys((window.USLIVE&&USLIVE.q)||{}).filter(c=>/^[A-Z]/.test(c)):((window.CHOPDATA&&CHOPDATA().tw&&Object.keys(CHOPDATA().tw.st||{}))||[]);
  const sp=(()=>{try{const g=IPGET(m==='us'?'SPY':'0050');const B=g&&g.f&&g.f.bars;if(B&&B.length)return (B[B.length-1][3]/(g.f.o||B[0][0])-1)*100;if(m==='us'){const q=USLIVE.q['^GSPC'];return q&&q[2]?(q[0]/q[2]-1)*100:null}const ix=window.TWLIVE&&TWLIVE.ix;return ix&&ix.o?(ix.p/ix.o-1)*100:null}catch(e){return null}})();
  const out=[];for(const c of keys){let g=null;try{g=IPGET(c)}catch(e){}const B=g&&g.f&&!g.f.done&&g.f.bars;if(!B||B.length<12)continue;
    if(m==='us'&&window.USFUND&&USFUND[c]&&(USFUND[c].g==='lev'))continue;
    const o=g.f.o||B[0][0],x=B.map(b=>(b[3]/o-1)*100),n=x.length,tm=(n-1)/2,xm=x.reduce((a,b)=>a+b,0)/n;let sxy=0,sxx=0,syy=0;x.forEach((v,i)=>{sxy+=(i-tm)*(v-xm);sxx+=(i-tm)**2;syy+=(v-xm)**2});
    const sl=sxy/sxx,r2=syy>0?sxy*sxy/(sxx*syy):0,up=x[n-1],mx=Math.max(...x),dd=mx-up;
    if(r2>=0.7&&sl>0&&up>=1.5&&dd<=0.35*up)out.push({c,up,r2,dd,now:B[n-1][3],o,low:Math.min(...B.slice(-6).map(b=>b[2])),bad:m==='us'&&window.USFUND&&USFUND[c]&&USFUND[c].g==='bad'})}
  out.sort((a,b)=>b.r2*b.up-a.r2*a.up);return{sp,L:out.slice(0,8)}}
function trendHTML(m){if(sess(m)!=='open')return '';const {sp,L}=trendList(m);if(!L.length)return '';const $$=m==='us'?'$':'';const P=v=>$$+f(v,v<10?3:2);
  const weak=sp!=null&&sp<0;const nm=c=>{try{return m==='us'?(((window.USD||{}).all||{})[c]||{}).n||c:(CHOPDATA().tw.s.find(r=>r.c===c)||{}).n||c}catch(e){return c}};
  return `<div style="margin-top:12px;padding-top:10px;border-top:2px dashed var(--soft,#ccc)"><b style="font-size:16px">📈 今天一路穩定上漲中（順勢）</b>
  <p class="s" style="margin:4px 0">${m==='us'?'大盤（標普 500）':'大盤'}開盤到現在 ${pf(sp)}。${weak?'<b class="up">大盤偏弱、它卻穩穩漲＝相對強勢：回測這種情況收盤前還有一點點優勢（平均 +0.06～+0.09%、勝率 53～56%），但很小。</b>':'<b>老實說：大盤也在漲的日子，回測裡「已經穩穩漲了一段的股票」剩下時間平均反而小跌（美股 -0.37～-0.49%，勝率 29～34%），等拉回買也一樣是虧的。所以這裡只是讓你看到，不是叫你追。</b>'}</p>
  ${L.map(x=>`<div style="font-size:14px;padding:5px 0;border-bottom:1px dashed var(--soft,#ddd)"><button class="nm-btn" data-rq="${esc(x.c)}" style="font-weight:800">${esc(nm(x.c))} <span style="opacity:.65">${esc(x.c)}</span></button> 現在 <b>${P(x.now)}</b>，開盤到現在 <b class="up">${pf(x.up)}</b>（走得很直：${Math.round(x.r2*100)} 分，離今天高點 ${f(x.dd,1)}%）${x.bad?' ⚠️虧損公司':''}${weak?`｜真的要跟：拉回不破最近 30 分鐘低點 ${P(x.low)} 才考慮，跌破就走`:''}</div>`).join('')}
  <p class="s" style="margin:4px 0 0">回測樣本：美股約 580 檔、台股約 250 檔，最近約 50 個交易日、每 5 分 K。看起來「一直穩定上漲、一直錯過」，很多是事後才看得出來；當下你不知道哪一檔會繼續漲、哪一檔下一秒回頭。</p></div>`}
/* 掃描範圍：所有「有盤中 5 分 K＋來回統計」的股票（美股約 580 檔、台股約 500 檔），不是只看熱門清單的前幾名 */
function universe(m,CH){const M=CH&&CH[m]||{};const hot=new Map((M.s||[]).map((r,i)=>[r.c,{...r,hot:r.hot||i+1}]));const st=M.st||{};
  const nm=c=>{try{const v=window.AIINDIE&&AIINDIE(c);return (v&&v.name)||(m==='us'?(((window.USD||{}).all||{})[c]||{}).n:'')||c}catch(e){return c}};
  return Object.keys(st).filter(c=>!/^\^|^00/.test(c)).map(c=>hot.get(c)||{c,n:nm(c)})}
function panel(m){const S=sess(m);const CH=window.CHOPDATA&&CHOPDATA();const L=universe(m,CH);const M=mkt(m);
  let body='';
  if(S!=='open'){body=`<p style="font-size:15px;margin:6px 0">${m==='us'?(S==='pre'?'🕓 美股還沒開盤（台灣 22:30 開盤，夏令 21:30）。':'🌙 美股正常盤現在沒有開。'):(S==='pre'?'🕓 台股還沒開盤（09:00 開盤）。':'🌙 台股現在沒有開盤。')}開盤後這裡會每分鐘列出「此時此刻條件到位」的股票。先看今天的候選：</p>
    <p style="font-size:14px;margin:4px 0">${(CH&&CH[m]&&CH[m].s||[]).slice(0,8).map(r=>`<button class="nm-btn" data-rq="${esc(r.c)}">${esc(r.n)}</button>`).join('、')||'資料準備中'}</p>`}
  else{const G=L.map(r=>grade(m,r)).filter(Boolean).sort((a,b)=>b.lvl-a.lvl||(a.r.hot?0:1)-(b.r.hot?0:1)||a.pos-b.pos).slice(0,8);
    body=G.length?G.map((g,i)=>card(m,g,i)).join(''):`<p style="font-size:15px;margin:6px 0">⏳ 此時此刻沒有「跌深、在低檔」的熱門股。<b>沒有條件就不做</b>，這也是一種決定；每 1 分鐘會重新掃一次。</p>`;
    if(G.length<3){const $$=m==='us'?'$':'';const P=v=>$$+f(v,v<10?3:2);const have=new Set(G.map(g=>g.r.c));
      const near=L.filter(r=>!have.has(r.c)).map(r=>{let s=null;try{s=SWING(r.c)}catch(e){}const T=window.DTGET&&DTGET(r.c);if(!s||!s.live||!T)return null;const zone=T.pL+(T.pH-T.pL)*.3;
        return{r,s,T,zone,dist:(s.now/zone-1)*100}}).filter(x=>x&&x.dist>0).sort((a,b)=>a.dist-b.dist).slice(0,5);
      if(near.length)body+=`<div style="margin-top:8px"><b>👀 最接近條件的（還沒到，先別買）</b>${near.map(x=>`<div style="font-size:14px;padding:5px 0;border-bottom:1px dashed var(--soft,#ddd)"><button class="nm-btn" data-rq="${esc(x.r.c)}" style="font-weight:800">${esc(x.r.n)} <span style="opacity:.65">${esc(x.r.c)}</span></button> 現在 <b>${P(x.s.now)}</b>${x.s.X?`（${x.s.X.d<0?'下跌段':'上漲段'}）`:''}：要再跌 <b>${f(x.dist,1)}%</b> 到 <b>${P(x.zone)}</b> 附近（今天預估區間下緣，預估低點 ${P(x.T.pL)}），才會變成 ✅。</div>`).join('')}</div>`}}
  return `<section class="band sep" id="${m}Radar" data-jump="🎯 當沖雷達" style="border:3px solid #16a34a;border-radius:12px;padding:12px 14px;margin:10px 0">
  <h2 style="margin:0">🎯 當沖雷達：此時此刻看哪一檔（${m==='us'?'美股':'台股'}，只做多）</h2>
  <p class="s" style="margin:4px 0">每 1 分鐘掃描全部有盤中資料的股票（${m==='us'?'美股':'台股'}約 ${L.length} 檔），挑出：這一段已經跌到平常的幅度、價格還在低點附近、而且在今天預估區間的低檔。${M?`｜${m==='us'?'標普 500':'加權指數'} ${pf(M.ch)}`:''}｜每筆最多賠 NT$${risk().toLocaleString('zh-TW')}（可在「⚡ 即時當沖」改）｜${new Date().toLocaleTimeString('zh-TW',{hour12:false})} 更新</p>
  ${body}
  ${(()=>{try{return trendHTML(m)}catch(e){console.warn('trend',e);return ''}})()}
  <p class="s" style="margin:8px 0 0">📚 K 線回測（美股約 580 檔、台股約 250 檔、50 天的 5 分 K）：一段跌深之後<b>還在低點附近</b>時，接下來 30 分鐘平均美股 +0.12%（漲的機率 57%）、台股 +0.10%；<b>等出現「止跌 K」（長下影線、紅 K 吞噬）或已經彈起來才買，反而沒有優勢</b>（平均 0～-0.1%）。優勢很小，扣掉成本幾乎不剩，所以部位要小。這是條件，不是買賣指令。回測：「這一段會跌多深、彈多高」的幅度估得準，但「下一段往上還往下」猜不到，所以一定要照停損；一天賠 2 次就停手。</p></section>`}
function mount(){[['us','usView'],['tw','twView']].forEach(([m,v])=>{const V=document.getElementById(v);if(!V)return;const id=m+'Radar';const h=panel(m);const old=document.getElementById(id);
  const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;if(old)old.replaceWith(n);else V.insertBefore(n,V.firstChild)})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-rq]');if(!b)return;e.preventDefault();e.stopPropagation();const c=b.dataset.rq;if(/^[A-Z]/.test(c)&&window.GOUS)GOUS(c);else if(window.TWQ)TWQ(c)},true);
function go(){try{mount()}catch(e){console.warn('radar',e)}}
const st=setInterval(()=>{if(window.CHOPDATA&&CHOPDATA()){clearInterval(st);go();setTimeout(go,6000);setTimeout(go,15000);setInterval(()=>{if(!document.hidden)go()},60000)}},1000);
/* 讓它一直在最上面：其他區塊（例如即時當沖）插到最前面時，把雷達移回第一個 */
setInterval(()=>{['usView','twView'].forEach(v=>{const V=document.getElementById(v),R=V&&document.getElementById(v==='usView'?'usRadar':'twRadar');if(V&&R&&V.firstElementChild!==R)V.insertBefore(R,V.firstChild)})},3000);
})();
