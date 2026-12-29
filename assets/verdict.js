/* 🧭 綜合結論：個股頁最上面，今天／明天／5–10 天各只給一個答案（同一套數字），下面的細節都是它的來源。
   5–10 天用「綜合分數」-1～+1：獨立分析師、10 年方向模型（只有回測有效的市場才算，目前台股）、K 線相似型態，權重每天依「預測帳本」的實際成績自動調整；跟 TradingView 技術評等一樣分五級（±0.5 以上才算偏多／偏空，±0.12 以內算盤整）。 */
(function(){
const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);const pf=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(1)+'%';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const lab=S=>S>0.5?['偏多','up']:S>0.12?['略偏多','up']:S<-0.5?['偏空','dn']:S<-0.12?['略偏空','dn']:['盤整',''];
const cl=(x,a=1)=>Math.max(-a,Math.min(a,x));
function codeOf(b){const s=b.querySelector('.qv-head h3 .mute,h3 .mute');return s?s.textContent.trim():null}
function analogP5(b){for(const k of b.querySelectorAll('.kf[data-kf],.kf[data-kfus],.kf[data-kfus2]'))for(const d of k.querySelectorAll('.g>div')){const sp=d.querySelector('span');if(sp&&/^5 天後上漲/.test(sp.textContent)){const v=parseFloat(d.querySelector('b').textContent);if(isFinite(v))return v/100}}return null}
function cone(b){for(const x of b.querySelectorAll('.qv-fc span')){const m=x.textContent.match(/68% 機率：\s*([\d.,]+)\s*–\s*([\d.,]+)/);if(m)return[+m[1].replace(/,/g,''),+m[2].replace(/,/g,'')]}return null}
/* 5–10 天綜合分數：三個模型加權。權重來自「預測帳本」：回測＋上線後每天對答案的實際成績，準的自動變重（scripts/ledger.py） */
let LG=null;const DEF={tw:{ind5:.45,alp5:.35,kpt5:.2},us:{ind5:.7,alp5:0,kpt5:.3}};
const pullLG=()=>fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ledger/sum.json?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>{if(j)LG=j}).catch(()=>{});pullLG();setInterval(pullLG,30*6e4);
window.LEDGER=()=>LG;window.LGW=us=>((LG&&LG.m&&LG.m[us?'us':'tw'])||{}).w||DEF[us?'us':'tw'];
function swingOf(c,p5){const us=/^[A-Z^]/.test(c);const W=LGW(us),V=window.AIINDIE&&AIINDIE(c);if(p5==null&&window.KP5)p5=KP5(c);const parts=[],comp=[];const pw=w=>`，權重 ${Math.round(w*100)}%`;
  const AL=window.ALPHA&&ALPHA(c);const on={i:V&&V.score!=null,k:p5!=null,a:AL&&AL.use&&AL.r5!=null&&W.alp5>0};const t=(on.i?W.ind5:0)+(on.k?W.kpt5:0)+(on.a?W.alp5:0)||1;
  if(on.i){comp.push([W.ind5,cl(V.score/0.5)]);parts.push(`獨立分析師 ${esc(V.view)}（${(+V.score).toFixed(2)}${pw(W.ind5/t)}）`)}
  if(on.a){comp.push([W.alp5,cl((AL.r5-0.5)*2.2)]);parts.push(`10 年模型排在全市場${AL.r5>=0.5?'前 '+Math.max(1,Math.round((1-AL.r5)*100)):'後 '+Math.max(1,Math.round(AL.r5*100))}%（${pw(W.alp5/t).slice(1)}）`)}
  if(on.k){comp.push([W.kpt5,cl((p5-0.5)/0.2,0.8)]);parts.push(`K 線相似型態 ${Math.round(p5*100)}%（${pw(W.kpt5/t).slice(1)}）`)}
  const S=comp.length?cl(comp.reduce((a,x)=>a+x[0]*x[1],0)/comp.reduce((a,x)=>a+x[0],0)):null;return{S,L:S!=null?lab(S):['資料不足',''],parts,V,AL,p5}}
window.SWING5=swingOf;
/* 收盤後「今天」已經結束，講的是下一個交易日 */
function dayLab(us){try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:us?'America/New_York':'Asia/Taipei',hour:'2-digit',minute:'2-digit',weekday:'short',hour12:false}).formatToParts(new Date());const g=k=>p.find(x=>x.type===k).value;const m=(+g('hour')%24)*60+ +g('minute');return /Sat|Sun/.test(g('weekday'))||m>=(us?965:815)?'下個交易日':'今天'}catch(e){return '今天'}}
function build(b,c){const us=/^[A-Z^]/.test(c);const $$=us?'$':'';const P=v=>$$+(v>=1000?Math.round(v).toLocaleString('en-US'):f(v,v<10?3:v<100?2:1));
  const V=window.AIINDIE&&AIINDIE(c);const p5=analogP5(b);const T=window.DTGET&&DTGET(c);
  /* 今天 */
  let today='—';if(T){const dir=T.pNow!=null?(T.pNow>=58?'收盤比現在高的機率 '+T.pNow+'%':T.pNow<=42?'收盤比現在低的機率 '+(100-T.pNow)+'%':'方向接近五五波'):(T.pUp>=58?'偏收紅（'+Math.round(T.pUp)+'%）':T.pUp<=42?'偏收黑（'+Math.round(100-T.pUp)+'%）':'方向接近五五波');
    today=`最高約 <b class="up">${P(T.pH)}</b>、最低約 <b class="dn">${P(T.pL)}</b>，收盤中間值約 ${P(T.pC)}；${dir}。<span class="s">（${esc(T.basis||'')}）</span>`}
  /* ETF 等沒有當天模型的：用這檔近 60 天「開盤到最高／最低」的中間值估 */
  if(!T){try{const r=window.__QV&&__QV.c===c&&__QV.r;if(r&&r.length>=30){const h=r.slice(-61,-1),md=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];const live=!!(us?(window.USLIVE&&(USLIVE.intra||{}).phase==='盤中'):window.EX&&EX.liveQ&&EX.liveQ(c));const z=r[r.length-1],o=live?z[1]:z[4];const u=md(h.map(x=>x[2]/x[1]-1)),d=md(h.map(x=>x[3]/x[1]-1));
    today=`最高約 <b class="up">${P(Math.max(o*(1+u),live?z[2]:0))}</b>、最低約 <b class="dn">${P(Math.min(o*(1+d),live?z[3]:1e9))}</b>；方向接近五五波。<span class="s">（用近 60 天的平常走法估：開盤後最高 +${f(u*100,1)}%、最低 ${f(d*100,1)}%${live?'，已超出的換成實際高低':'，假設平盤開'}）</span>`}}catch(e){}}
  /* 明天 */
  let tmr='';try{const O=window.OVDATA&&OVDATA();const M=O&&O[us?'us':'tw'];if(M&&M.s){const i=M.s.findIndex(r=>r.c===c);
    tmr=M.pro?(i>=0&&i<10?`在尾盤隔日沖名單第 <b>${i+1}</b> 名（${+M.asof.slice(4,6)}/${+M.asof.slice(6)} 算的）。做法是收盤前買、隔天開盤就賣；過去前 10 名平均扣成本 ${pf(M.bt.top10.net)}、${M.bt.top10.win}% 賺錢。`:'不在尾盤隔日沖前 10 名裡。'):i>=0&&i<15?`在隔日沖名單第 <b>${i+1}</b> 名：預估明天開盤 <b class="${M.s[i].po>0?'up':'dn'}">${pf(M.s[i].po)}</b>，碰到 +${f(M.tgt,1)}% 的機率 ${Math.round(M.s[i].pt*100)}%（回測扣成本後沒有穩定優勢，要做就開盤賣）。`:'不在隔日沖名單裡：模型不覺得它明天特別容易開高。'}}catch(e){}
  /* 5–10 天 */
  const SW=swingOf(c,p5);const S=SW.S,parts=SW.parts,AL=SW.AL;
  const L=S!=null?lab(S):['資料不足',''];const end=V&&V.path&&V.path.length?V.path[V.path.length-1]:null;const cn=cone(b);
  const swing=S==null?'—':`<b class="${L[1]}" style="font-size:17px">${L[0]}</b>（綜合分數 ${S>=0?'+':''}${S.toFixed(2)}：${parts.join('、')}）${end?`；${esc(end.d)} 預估約 <b>${P(end.c)}</b>`:''}${cn?`，10 個交易日 68% 機率在 ${P(cn[0])}–${P(cn[1])}`:''}。${V&&V.chg?`<br>🔁 ${esc(V.chg)}`:V&&V.prev?`<br><span class="s">前一個交易日也是「${esc(V.prev.view)}」，看法沒變。</span>`:''}`;
  const swing2=swing+(AL&&AL.line?`<br><span style="font-size:13.5px">📈 ${AL.line}</span>`:'');
  return {L,html:`<div class="verdict" style="margin:10px 0;padding:12px 14px;border:3px solid var(--ink,#111);border-radius:12px">
  <b style="font-size:18px">🧭 綜合結論（以這裡為準）</b>
  <table style="width:100%;border-collapse:collapse;font-size:14.5px;margin-top:6px;line-height:1.55">
   <tr style="border-bottom:1px solid var(--soft,#ddd)"><th style="text-align:left;width:5.5em;vertical-align:top;padding:5px 6px 5px 0">${dayLab(us)}<br><span class="s">當沖</span></th><td style="padding:5px 0">${today}</td></tr>
   ${tmr?`<tr style="border-bottom:1px solid var(--soft,#ddd)"><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">明天<br><span class="s">隔日沖</span></th><td style="padding:5px 0">${tmr}</td></tr>`:''}
   <tr><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">5–10 天<br><span class="s">波段</span></th><td style="padding:5px 0">${swing2}</td></tr>
   ${(()=>{const t=window.THROW&&THROW(c);return t?`<tr style="border-top:1px solid var(--soft,#ddd)"><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">1–3 個月<br><span class="s">長期</span></th><td style="padding:5px 0">${t}</td></tr>`:''})()}
   ${(()=>{const v=window.VOLCHK&&VOLCHK(c);return v?`<tr style="border-top:1px solid var(--soft,#ddd)"><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">交易量<br><span class="s">正不正常</span></th><td style="padding:5px 0">${v.html}</td></tr>`:''})()}
   ${(()=>{const j=window.JUMP&&JUMP(c);return j?`<tr style="border-top:1px solid var(--soft,#ddd)"><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">突然大動<br><span class="s">5 天內</span></th><td style="padding:5px 0">${j}</td></tr>`:''})()}
   ${(()=>{const K=window.KEYLV&&KEYLV[c];if(!K)return '';return `<tr style="border-top:1px solid var(--soft,#ddd)"><th style="text-align:left;vertical-align:top;padding:5px 6px 5px 0">關鍵價位<br><span class="s">全頁統一</span></th><td style="padding:5px 0">支撐 <b class="dn">${P(K.S1)}</b>、${P(K.S2)}｜壓力 <b class="up">${P(K.R1)}</b>、${P(K.R2)}｜波段停損 <b>${P(K.stop)}</b>｜一天平均波動約 ${$$}${f(K.atr,K.atr<100?2:0)}（${f(K.atr/K.p*100,1)}%）｜RSI ${Math.round(K.rsi)}</td></tr>`})()}</table>
  <p class="s" style="margin:6px 0 0">三個時間長度方向不同是正常的（例如今天偏弱、但 10 天偏多）。下面的各個卡片是這個結論的來源和細節。回測：振幅、高低點範圍比較準；漲跌方向接近五五波，不是買賣建議。</p></div>`}}
function apply(){const b=document.querySelector('.qv-wrap.on .qv-body');if(!b)return;const c=codeOf(b);if(!c)return;const head=b.querySelector('.qv-head');if(!head)return;
  let r;try{r=build(b,c)}catch(e){console.warn('verdict',e);return}
  const old=b.querySelector('.verdict');if(old&&old._h===r.html&&old.dataset.c===c)return;
  const t=document.createElement('div');t.innerHTML=r.html;const n=t.firstElementChild;n._h=r.html;n.dataset.c=c;if(old)old.replaceWith(n);else head.after(n);
  for(const h of b.querySelectorAll('h4')){if(/^🔮/.test(h.textContent)){const x=h.querySelector('.xt');if(x){x.className='xt';x.textContent='方向看上面 🧭 綜合結論：'+r.L[0]}}}
  const tg=[...head.querySelectorAll('.tag')].find(x=>/^判斷：|^5–10 天：/.test(x.textContent));if(tg)tg.textContent='5–10 天：'+r.L[0]}
let tm=null;new MutationObserver(()=>{clearTimeout(tm);tm=setTimeout(apply,400)}).observe(document.body,{childList:true,subtree:true});
setInterval(apply,30000);
})();
