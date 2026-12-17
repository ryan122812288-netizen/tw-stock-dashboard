/* 📅 今天的走勢（當沖用）：用 data/daytrade.json 的模型，依「今天實際跳空多少」算出今天可能的最高、最低、收盤，
   再對照現價，告訴你還剩多少空間。另外列出台股、美股「今天振幅最大、最適合當沖」的候選。
   誠實說明：回測顯示「振幅」預測得很準，「漲或跌」幾乎猜不準，所以方向要等開盤後的實際走勢確認。 */
(function(){
let DT=null,dtP=null,FUND=null;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pf=(v,d=1)=>(v>=0?'+':'')+(+v).toFixed(d)+'%';
const px=p=>p==null||!isFinite(p)?'—':(+p).toFixed(p<10?2:p<100?2:p<1000?1:0);
const isUS=c=>/^[A-Z^]/.test(c);
function load(){return dtP||(dtP=(async()=>{try{const r=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ipath/us_fund.json?t='+Math.floor(Date.now()/36e5));if(r.ok){FUND=(await r.json()).s;window.USFUND=FUND}}catch(e){}for(const u of['data/daytrade.json','https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/daytrade.json']){try{const r=await fetch(u+'?t='+Math.floor(Date.now()/6e5));if(r.ok){DT=await r.json();window.DT=DT;return DT}}catch(e){}}return null})())}
function lerp(G,arr,g){g=Math.max(G[0],Math.min(G[G.length-1],g));for(let i=0;i<G.length-1;i++){if(g<=G[i+1]){const t=(g-G[i])/(G[i+1]-G[i]);return arr[i]+(arr[i+1]-arr[i])*t}}return arr[arr.length-1]}
function usQ(c){const j=window.USLIVE;const q=j&&j.q&&j.q[c];if(!q)return null;const p=q[0],ch=q[1],y=ch!=null?p/(1+ch/100):null;return{p,y,o:q[2],h:q[3],l:q[4],xp:q[6],phase:(j.intra||{}).phase||''}}
/* 回傳今天的預測；沒有今天的開盤價時，美股用盤前價、台股假設平盤 */
function get(c){if(!DT)return null;const us=isUS(c);const M=us?DT.us:DT.tw;if(!M||!M.s||!M.s[c])return null;const [n,close,P,E,U,Dn,U8,D2]=M.s[c];const G=DT.grid;
  const nx=(()=>{if(us)return '';const t=new Date(Date.now()+8*36e5);const hm=t.getUTCHours()*60+t.getUTCMinutes();return hm>=810||t.getUTCDay()===0||t.getUTCDay()===6?'下一個交易日':''})();let gap=0,src=(nx?nx+'還沒開盤':'還沒開盤')+'，先假設平盤開',open=null,live=null,hi=null,lo=null,y=close;
  try{if(us){const q=usQ(c);if(q){y=q.y||close;const ph=q.phase;if(/盤中|收盤/.test(ph)&&q.o){open=q.o;live=q.p;hi=q.h;lo=q.l;gap=(open/y-1)*100;src='今天實際開盤'}else if(q.xp||q.p){y=q.p||y;const pre=q.xp||q.p;gap=(pre/y-1)*100;src=q.xp?(/夜盤/.test(ph)?'用夜盤價估計開盤':/盤後/.test(ph)?'用盤後價估計下一盤開盤':'用盤前價估計開盤'):'還沒有盤前價，先假設平盤開';open=null;live=pre}}}
    else{const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(q&&q.o){y=q.y||close;open=q.o;live=q.p;hi=q.h;lo=q.l;gap=(open/y-1)*100;src='今天實際開盤'}}}catch(e){}
  const pUp=lerp(G,P,gap),oc=lerp(G,E,gap),up=Math.max(.2,lerp(G,U,gap)),dn=Math.min(-.2,lerp(G,Dn,gap));
  const up8=U8?Math.max(up,lerp(G,U8,gap)):null,dn8=D2?Math.min(dn,lerp(G,D2,gap)):null;
  const o=open||y*(1+gap/100);
  /* 全頁「今天的最高／最低」只用這一組：開盤前＝模型；開盤後＝已經走出來的高低＋剩下時間的預測（盤中 K 線相似日），所以每個地方都會一樣 */
  let pH=o*(1+up/100),pL=o*(1+dn/100),pC=o*(1+oc/100),pH8=up8!=null?o*(1+up8/100):null,pL8=dn8!=null?o*(1+dn8/100):null,basis='開盤前模型（用跳空和這檔的習慣算）',pNow=null;
  if(open){let g=null;try{g=window.IPGET&&IPGET(c)}catch(e){}const F=g&&g.f;const same=F&&!F.done&&F.bars&&F.bars.length&&(!window.IPTODAY||g.J.day===IPTODAY(us?'us':'tw'));
    if(same){pH=Math.max(hi||0,F.hi);pL=Math.min(lo||1e18,F.lo);pC=F.m[F.m.length-1];pNow=Math.round(F.pUp*100);basis='盤中：已經走出來的高低＋剩下時間的預測（每 2 分鐘更新）'}
    else if(hi&&lo){pH=Math.max(pH,hi);pL=Math.min(pL,lo);basis='盤中：模型區間，已經超出的部分換成實際高低'}
    if(pH8!=null)pH8=Math.max(pH8,pH);if(pL8!=null)pL8=Math.min(pL8,pL)}
  const upR=(pH/o-1)*100,dnR=(pL/o-1)*100;
  return{c,n,us,nx:typeof nx==='string'?nx:'',gap,src,y,open:o,openReal:!!open,live,hi,lo,pUp,oc:(pC/o-1)*100,up:upR,dn:dnR,pH,pL,basis,pNow,up8:pH8!=null?(pH8/o-1)*100:null,dn8:pL8!=null?(pL8/o-1)*100:null,pH8,pL8,pC,bt:M.bt,asof:M.asof,cost:M.cost}}
function lean(x){if(x.pUp>=65)return['up','略偏收紅（參考）'];if(x.pUp<=35)return['dn','略偏收黑（參考）'];return['','方向沒有優勢（接近五五波）']}
function plan(x){const tgt=x.open*(1+x.up*.7/100),stp=x.open*(1+Math.max(x.dn*1.2,-8)/100);
  let state='';
  if(x.live!=null&&x.openReal){const usedUp=(x.hi!=null?(x.hi/x.open-1)*100:0),now=(x.live/x.open-1)*100;
    if(now>=x.up*.7)state=`<b class="dn">現價已經漲到預測高點的 ${Math.round(now/x.up*100)}%，剩下空間很少，不建議追。</b>`;
    else if(now<=x.dn*.8)state=`<b>現價已經跌到預測低點附近（${pf(now)}），再往下空間有限，但要等止跌、站回才考慮。</b>`;
    else state=`現價離開盤 ${pf(now)}；往上到預測高點還有約 <b>${pf(x.up-now)}</b>，往下到預測低點約 <b>${pf(x.dn-now)}</b>。${usedUp>=x.up*.9?'今天最高已經碰過預測高點，後面再創高的機會變小。':''}`}
  return{tgt,stp,state}}
function svg(x){const lo=Math.min(x.pL,x.lo||x.pL,x.live||x.pL),hi=Math.max(x.pH,x.hi||x.pH,x.live||x.pH);const pad=(hi-lo)*.08||1;const a=lo-pad,b=hi+pad;const W=320,X=v=>8+(v-a)/(b-a)*(W-16);
  const mk=(v,c,t,y)=>v==null?'':`<line x1="${X(v)}" x2="${X(v)}" y1="18" y2="42" stroke="${c}" stroke-width="2"/><text x="${X(v)}" y="${y}" fill="${c}" font-size="11" text-anchor="middle">${t}</text>`;
  return `<svg viewBox="0 0 ${W} 60" style="width:100%;max-width:520px;display:block;margin:6px 0"><rect x="${X(x.pL)}" y="24" width="${Math.max(2,X(x.pH)-X(x.pL))}" height="12" rx="3" fill="rgba(255,122,0,.25)" stroke="#ff7a00"/>
  ${x.lo!=null&&x.hi!=null?`<rect x="${X(x.lo)}" y="27" width="${Math.max(2,X(x.hi)-X(x.lo))}" height="6" fill="#888"/>`:''}
  ${mk(x.pL,'#16a34a','低 '+px(x.pL),56)}${mk(x.pH,'#dc2626','高 '+px(x.pH),56)}${mk(x.open,'#999','開 '+px(x.open),12)}${x.live!=null?mk(x.live,'#2563eb','現 '+px(x.live),12):''}</svg>`}
function html(c){const x=get(c);if(!x)return '';const L=lean(x),P=plan(x),B=x.bt||{};const $$=x.us?'$':'';
  const dir=B.dir_acc!=null?`方向準確率 ${Math.round(B.dir_acc*100)}%（跟丟銅板差不多）`:'';
  return `<div class="fccard dtcard" style="border-left:4px solid #ff7a00"><h4 style="font-size:20px">📅 ${x.nx?'下一個交易日':'今天'}的走勢（當沖參考）<span class="xt ${L[0]==='up'?'g':L[0]==='dn'?'r':''}" style="margin-left:6px">${L[1]}</span></h4>
  <p style="margin:4px 0;font-size:14px">${esc(x.src)}：跳空 <b>${pf(x.gap)}</b>，開盤 ${$$}${px(x.open)}。今天預估（${esc(x.basis)}）：<b>最高約 ${$$}${px(x.pH)}（${pf(x.up)}）</b>、<b>最低約 ${$$}${px(x.pL)}（${pf(x.dn)}）</b>、收盤中間值 ${$$}${px(x.pC)}（${pf(x.oc,2)}，從開盤算）；${x.pNow!=null?`收盤比現在高的機率 ${x.pNow}%`:`收紅機率 ${Math.round(x.pUp)}%`}。</p>
  ${x.pH8!=null?`<p style="margin:2px 0;font-size:14px">🌊 <b>波動大的日子</b>（大約 5 天有 1 天）：最高可到 <b class="up">${$$}${px(x.pH8)}（${pf(x.up8)}）</b>、最低可到 <b class="dn">${$$}${px(x.pL8)}（${pf(x.dn8)}）</b>，從開盤算。上面那組是「一般的日子」（一半的日子會超過、一半不到），所以看起來比較小。</p>`:''}
  <p style="margin:2px 0;font-size:14px">📊 換算成「比昨收 ${$$}${px(x.y)}」：最高 <b class="up">${pf((x.pH/x.y-1)*100)}</b>、最低 <b class="dn">${pf((x.pL/x.y-1)*100)}</b>、收盤中間值 <b>${pf((x.pC/x.y-1)*100)}</b>${x.live!=null?`；現在 ${$$}${px(x.live)}（${pf((x.live/x.y-1)*100)}）`:''}。</p>
  ${svg(x)}<p class="s" style="margin:0">橘色框＝今天大概的高低範圍（一半的日子會在框內，波動大的日子會超出）${x.lo!=null?'；灰色＝今天已經走過的高低':''}。</p>
  ${P.state?`<p style="margin:6px 0;font-size:14px">${P.state}</p>`:''}
  <p style="margin:6px 0;font-size:14px"><b>當沖做法（條件，不是指令）：</b>${x.us?'美股開盤（台灣 22:30）':'台股開盤（9:00）'}後先看 15 分鐘；往上突破這 15 分鐘的高點才買，停損放在 15 分鐘低點或 ${$$}${px(P.stp)}（取比較近的），目標 ${$$}${px(P.tgt)}（預測高點的 7 成），沒到就收盤前出場。跌破 15 分鐘低點、方向看錯就不做。來回成本約 ${x.cost}%，預測振幅小於 1.5% 的不值得沖。</p>
  <p class="s" style="margin:4px 0 0">誠實說明：用最近 ${B.n||0} 天回測，「今天振幅多大」預測得很準（相關係數 ${B.rng_ic!=null?B.rng_ic.toFixed(2):'—'}），但「今天收紅還是收黑」幾乎猜不準（${dir}），所以方向一定要等開盤後的實際走勢確認。資料到 ${esc(x.asof)}。</p></div>`}
/* 候選榜：今天振幅最大、值得沖的 */
const fundOk=c=>{if(!FUND)return true;const f=FUND[c];return !f||!f.g||f.g==='ok'||f.g==='etf'};
function list(us){if(!DT)return[];const M=us?DT.us:DT.tw;if(!M)return[];return Object.keys(M.s).map(get).filter(Boolean).filter(x=>!us||(!/^\^/.test(x.c)&&fundOk(x.c)&&!/倍/.test(x.n))).map(x=>({...x,rng:x.up-x.dn,ls:(x.pUp/100)*x.up+(1-x.pUp/100)*x.dn+x.oc})).filter(x=>!us||x.pUp>=50).sort((a,b)=>us?b.ls-a.ls:b.rng-a.rng)}
function row(x,i){const P=plan(x),L=lean(x),$$=x.us?'$':'';const lev=/倍/.test(x.n);
  return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-q="${esc(x.c)}">${x.us?'<b>'+esc(x.c)+'</b> '+esc(x.n):esc(x.n)+' <span style="opacity:.6">'+esc(x.c)+'</span>'}</button>${lev?' <span class="xt r">槓桿 ETF</span>':''}${x.us&&FUND&&FUND[x.c]&&FUND[x.c].why?`<div class="s">${FUND[x.c].g==='ok'?'✅ ':''}${esc(FUND[x.c].why)}</div>`:''}</td><td><b>${x.rng.toFixed(1)}%</b></td><td>${$$}${px(x.open)}<div class="s">${x.openReal?'實際':'估計'} ${pf(x.gap)}</div></td><td class="up">${$$}${px(x.pH)}</td><td class="dn">${$$}${px(x.pL)}</td><td>${$$}${px(P.tgt)}</td><td>${$$}${px(P.stp)}</td><td class="${L[0]}">${Math.round(x.pUp)}%</td><td>${x.live!=null&&x.openReal?pf((x.live/x.open-1)*100):'—'}</td></tr>`}
const noteUS=M=>`<p style="margin:6px 0;font-size:14px">複委託不能放空，所以這份<b>只列做多</b>：先排除收紅機率低於 50% 的，再依「往上空間 × 上漲機率 − 往下空間 × 下跌機率」排序，越上面代表<b>漲上去的空間大、往下的風險相對小</b>。<b>買法：</b>不要開盤就買，等台灣 23:00（開盤 30 分鐘）後股價<b>突破開盤 30 分鐘的最高點</b>才買，停損放 30 分鐘最低點，目標看「可能最高」或「目標」欄，收盤前一定賣。真的觸發時，上面「⚡ 即時當沖訊號」會列出來並推播。${FUND?'已排除基本面太差的（虧損、市值小於 20 億美元、本益比離譜）和槓桿 ETF。':''}</p><p style="margin:6px 0;font-size:14px;padding:8px 10px;border-left:4px solid #d97706;background:rgba(217,119,6,.12)"><b>⚠ 老實說：</b>回測「今天收紅還是收黑」猜對約 ${M.bt.dir_acc!=null?Math.round(M.bt.dir_acc*100):'—'}%，跟丟銅板差不多；最近約 53 天裡，不管用哪種條件挑，美股從 10:00 買到收盤平均都是小賠（這段期間大盤在跌）。這份是「條件比較好的」做多候選，不是保證會漲；大盤（SPY）在開盤價之下時建議整天不要做多當沖。</p>`;
function section(){const tv=$('twView'),uv=$('usView')||document.querySelector('[data-view="us"]');
  const head=`<thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>#</th><th>股票</th><th>預測振幅</th><th>開盤</th><th>可能最高</th><th>可能最低</th><th>目標（高點 7 成）</th><th>停損</th><th>收紅機率</th><th>開盤到現在</th></tr></thead>`;
  const note=(M,us)=>`<p style="margin:6px 0;font-size:14px">依今天${us?'盤前／實際開盤':'實際開盤'}的跳空，挑出<b>今天上下振幅最大</b>的股票（振幅大才有當沖的空間）。<b>只告訴你「會動多大」，不告訴你往哪邊</b>：回測振幅相關 ${M.bt.rng_ic!=null?M.bt.rng_ic.toFixed(2):'—'}（很準），方向準確率 ${M.bt.dir_acc!=null?Math.round(M.bt.dir_acc*100):'—'}%（接近丟銅板）。所以做法是：開盤後 15 分鐘，往哪邊突破就跟哪邊，碰停損就走；收紅機率 65% 以上或 35% 以下才算有一點方向參考。點股票名稱看完整「今天走勢」。來回成本約 ${M.cost}%。${us?(FUND?'<b>美股已排除基本面太差的</b>（虧損、市值小於 20 億美元、預估本益比超過 80 倍）和槓桿 ETF。':'（基本面資料還沒抓到，暫時沒有篩選）'):''}</p>`;
  if(DT.us&&!$('dtUS')){const L=list(true).slice(0,15);const sec=document.createElement('section');sec.className='band';sec.id='dtUS';sec.style.borderTop='6px solid #ff7a00';
    sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">🇺🇸 今天當沖候選（只做多）：最有機會往上的美股</h2>${noteUS(DT.us)}<div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${L.map(row).join('')}</tbody></table></div></div>`;
    const a=$('aiUSPlan');if(a&&a.parentNode)a.parentNode.insertBefore(sec,a.nextSibling);else if(uv)uv.prepend(sec)}
  if(DT.tw&&!$('dtTW')&&tv){const L=list(false).slice(0,15);const sec=document.createElement('section');sec.className='band';sec.id='dtTW';sec.style.borderTop='6px solid #ff7a00';
    sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">⚡ 今天當沖候選：振幅最大的台股</h2>${note(DT.tw,false)}<div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px">${head}<tbody>${L.map(row).join('')}</tbody></table></div></div>`;
    const a=$('aiSurge')||$('aiRank');if(a&&a.parentNode)a.parentNode.insertBefore(sec,a.nextSibling);else tv.appendChild(sec)}}
function refresh(){['dtUS','dtTW'].forEach(id=>{const e=$(id);if(e)e.remove()});try{section()}catch(e){console.warn('dt',e)}
  document.querySelectorAll('.dtcard[data-c]').forEach(el=>{const h=html(el.dataset.c);if(h){el.outerHTML=h.replace('class="fccard dtcard"',`class="fccard dtcard" data-c="${esc(el.dataset.c)}"`)}})}
window.DTHTML=c=>{const h=html(c);return h?h.replace('class="fccard dtcard"',`class="fccard dtcard" data-c="${esc(c)}"`):''};
window.DTLOAD=load;window.DTGET=c=>{try{return get(c)}catch(e){return null}};
load().then(()=>{refresh();setTimeout(refresh,4000);setInterval(()=>{if(!document.hidden)refresh()},120000)});
})();
