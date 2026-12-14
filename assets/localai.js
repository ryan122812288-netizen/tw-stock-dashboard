/* 🤖 網站自己的 AI 分析師（不用 Claude、不耗用量）：
   用網站後台每天算好的資料回答——獨立分析師（K 線、籌碼、基本面、新聞七個面向）、今天走勢模型、盤中 K 線預測、
   美股即時當沖訊號、爆發候選、量化排名、基本面快篩。認得股票代號、中文名稱、美股代號，還有「當沖」「隔日沖」「大盤」「推薦」這類問題。 */
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pm=(v,d=2)=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(d)+'%';
const px=p=>p==null||!isFinite(p)?'—':(+p).toFixed(p<10?2:p<1000?2:0);
const isUS=c=>/^[A-Z^]/.test(c);
const FX=()=>{try{const v=window.AIVIEW&&AIVIEW();return (v&&v.fx)||32.5}catch(e){return 32.5}};
const nt=usd=>'NT$'+Math.round(usd*FX()).toLocaleString();
function usNames(){const out={};try{const K=window.USK&&USK();if(K)for(const[c,v]of Object.entries(K))out[c]=v[0]||c}catch(e){}try{const q=(window.USLIVE||{}).q||{};for(const c of Object.keys(q))if(!out[c])out[c]=c}catch(e){}return out}
function findAll(t){let out=[];try{out=(window.AIFIND?AIFIND(t):[]).filter(c=>c!=='TAIEX')}catch(e){}
  const U=usNames();(t.toUpperCase().match(/\b[A-Z]{1,5}\b/g)||[]).forEach(x=>{if(U[x]&&!out.includes(x))out.push(x)});
  if(out.length<3)for(const[c,n]of Object.entries(U)){if(n&&n.length>=2&&n!==c&&t.includes(n)&&!out.includes(c))out.push(c)}
  return out.slice(0,3)}
const has=(t,re)=>re.test(t);
function sigOf(c){const S=(window.USLIVE||{}).sig;if(!S)return null;return (S.list||[]).find(x=>x.c===c)||null}
function watchOf(c){const S=(window.USLIVE||{}).sig;return S&&(S.watch||[]).find(x=>x.c===c)}
function stockAnswer(c){const us=isUS(c);const v=window.AIINDIE&&AIINDIE(c);const g=window.DTGET&&DTGET(c);const name=(v&&v.name)||(g&&g.n)||usNames()[c]||c;
  const parts=[];let price=null;
  try{if(us){const q=((window.USLIVE||{}).q||{})[c];if(q){price=q[0];parts.push(`<p>現價 <b>$${px(q[0])}</b>（約 ${nt(q[0])}），今天 ${pm(q[1])}。</p>`)}}else{const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(q&&q.p){price=q.p;parts.push(`<p>現價 <b>${px(q.p)}</b>，今天 ${pm((q.p/q.y-1)*100)}。</p>`)}}}catch(e){}
  if(v){parts.push(`<p><b>📌 綜合看法：${esc(v.view)}</b>（信心 ${'★'.repeat(+v.conf||1)}）——${esc(v.summary||'')}</p>`);
    if(v.support||v.resistance)parts.push(`<p>支撐 <b>${px(+v.support)}</b>、壓力 <b>${px(+v.resistance)}</b>。${v.risk?'⚠ '+esc(v.risk):''}</p>`);
    if(v.plan){const P=v.plan;parts.push(`<p>🎯 作戰計畫：買點 ${esc(P.buy||P.entry||'')}，停損 ${esc(P.stop||'')}，目標 ${esc(P.t1||'')}${P.t2?' / '+esc(P.t2):''}。</p>`)}}
  if(g){parts.push(`<p><b>📅 ${g.nx?'下一個交易日':'今天'}的走勢：</b>${esc(g.src)}，開盤約 ${px(g.open)}；模型估最高約 <b>${px(g.pH)}</b>（${pm(g.up,1)}）、最低約 <b>${px(g.pL)}</b>（${pm(g.dn,1)}），收紅機率 ${Math.round(g.pUp)}%（方向參考價值低，振幅比較準）。</p>`)}
  if(us){const s=sigOf(c),w=watchOf(c);
    if(s)parts.push(`<p><b>⚡ 當沖訊號：</b>台灣時間今天已觸發，買進價 $${s.e}、停損 $${s.sl}、目標 $${s.tg}，目前「${esc(s.st)}」${s.ret!=null?'，損益 '+pm(s.ret):''}。<b style="color:#dc2626">已報過，不要再追買。</b></p>`);
    else if(w)parts.push(`<p><b>👀 當沖觀察名單：</b>還沒突破，<b>站上 $${w.orh} 才買</b>（還差 ${w.dist}%），停損 $${w.orl}。</p>`);
    const F=window.USFUND&&USFUND[c];if(F&&F.why)parts.push(`<p>🏦 基本面：${F.g==='ok'?'✅ ':F.g==='bad'?'❌ ':''}${esc(F.why)}</p>`)}
  try{const S=us?window.SURGEUS:window.SURGE;const i=S&&S.top?S.top.findIndex(x=>x.c===c):-1;if(i>=0)parts.push(`<p>🚀 在「爆發候選」第 ${i+1} 名（${esc(S.top[i].kind)}型），波動大，上下都可能很大。</p>`)}catch(e){}
  if(!parts.length)return `<p>找不到 ${esc(name)}（${esc(c)}）的資料，可能是還沒收錄或成交量太小。</p>`;
  const tips=[];if(v){if(/偏多|看多/.test(v.view))tips.push('趨勢偏多：拉回到支撐附近、不破才考慮，跌破支撐就走');else if(/偏空|看空/.test(v.view))tips.push('趨勢偏空：先別急著抄底，等站回壓力再說');else tips.push('方向不明：等突破壓力或跌破支撐再決定')}
  if(g)tips.push(`當沖：開盤 30 分鐘後站上這段的高點才買，停損放這段低點；目標不要超過 ${px(g.pH)}`);
  return `<h4 style="margin:0 0 6px">${esc(name)}（${esc(c)}）</h4>${parts.join('')}${tips.length?`<p><b>💡 條件式建議：</b></p><ul>${tips.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}`}
function dayTradeAnswer(t){const S=(window.USLIVE||{}).sig;const out=[];
  if(S){const open=(S.list||[]).filter(x=>x.st==='持有'),W=S.watch||[];
    out.push(`<p><b>🇺🇸 美股當沖（只做多）</b>｜${S.spy_ok?'✅ 標普 500 在開盤價之上，可以接受新訊號':'⛔ 標普 500 在開盤價之下，暫停做多'}</p>`);
    if(open.length)out.push(`<p>持有中：${open.map(x=>`<b>${esc(x.c)}</b>（買 $${x.e}，停損 $${x.sl}，目標 $${x.tg}，${pm(x.ret)}）`).join('、')}。這些已經報過，不要再追。</p>`);
    if(W.length)out.push(`<p>👀 最接近突破、可以準備的：${W.slice(0,6).map(w=>`<b>${esc(w.c)}</b> 站上 $${w.orh} 才買（還差 ${w.dist}%，停損 $${w.orl}）`).join('；')}。</p>`);
    if(!open.length&&!W.length)out.push('<p>現在沒有符合條件的訊號（可能還沒開盤、已過 01:30，或大盤在跌）。</p>')}
  try{const L=document.querySelectorAll('#dtTW tbody tr');if(L.length&&!/美股/.test(t))out.push(`<p><b>⚡ 台股振幅最大的當沖候選</b>：${[...L].slice(0,6).map(r=>esc(r.cells[1].innerText.split('\n')[0])).join('、')}（開盤 15 分鐘後往上突破才買）。</p>`)}catch(e){}
  out.push('<p class="s">規則和回測成績在美股頁最上面「⚡ 美股即時當沖」。回測優勢很小，用小部位、一定照停損。</p>');return out.join('')}
function marketAnswer(){const V=window.AIVIEW&&AIVIEW();const out=[];
  if(V&&V.market)out.push(`<p><b>台股大盤：${esc(V.market.view||'')}</b>${V.market.now?'——'+esc(V.market.now):''}</p>`);
  if(V&&V.usMarket)out.push(`<p><b>美股：${esc(V.usMarket.view||'')}</b>${V.usMarket.now?'——'+esc(V.usMarket.now):''}</p>`);
  try{const s=window.AIINDIE&&AIINDIE('0050');if(s)out.push(`<p>0050（代表大盤）：${esc(s.view)}，支撐 ${px(+s.support)}、壓力 ${px(+s.resistance)}。</p>`)}catch(e){}
  return out.join('')||'<p>大盤資料還在載入，等幾秒再問一次。</p>'}
function pickAnswer(t){const out=[];
  try{const S=window.SURGE;if(S&&S.top)out.push(`<p><b>🚀 台股爆發候選前 5</b>：${S.top.slice(0,5).map(x=>`${esc(x.n)}（${esc(x.c)}，站上 ${x.trig} 才算發動）`).join('、')}。</p>`)}catch(e){}
  try{const S=window.SURGEUS;if(S&&S.top)out.push(`<p><b>🚀 美股爆發候選前 5</b>：${S.top.slice(0,5).map(x=>`${esc(x.c)}（站上 $${x.trig}）`).join('、')}。</p>`)}catch(e){}
  try{const r=document.querySelectorAll('#aiRank tbody tr');if(r.length)out.push(`<p><b>📊 量化模型「明天比較容易開高」前 5</b>：${[...r].slice(0,5).map(x=>esc(x.cells[1].innerText.split('\n')[0])).join('、')}。</p>`)}catch(e){}
  out.push('<p class="s">這些都是條件和機率，不是買賣指令；爆發候選上下波動都很大。</p>');return out.join('')}
window.LOCALAI=async(text,ctx)=>{const t=String(text||'');const codes=ctx?[ctx]:findAll(t);const out=[];
  if(codes.length)codes.forEach(c=>out.push(stockAnswer(c)));
  if(has(t,/當沖|日內|現在買|買哪|買什麼/))out.push(dayTradeAnswer(t));
  if(has(t,/大盤|加權|指數|行情|多頭|空頭|牛市|熊市/))out.push(marketAnswer());
  if(!codes.length&&has(t,/推薦|隔日沖|明天|爆發|會漲|潛力|選股/))out.push(pickAnswer(t));
  if(!out.length)out.push(`<p>我是網站自己的分析師（不用 Claude，也能隨時回答）。可以這樣問：</p><ul><li>「聯電怎麼看」「NVDA 現在可以買嗎」「2330 支撐在哪」</li><li>「現在美股當沖買哪個」「今天當沖候選」</li><li>「大盤現在怎樣」「明天推薦什麼」「有什麼會爆發的」</li></ul>`);
  return `<div class="who">AI 分析師（網站內建，不用 Claude）</div>${out.join('<hr style="border:none;border-top:1px dashed var(--soft,#ccc);margin:8px 0">')}`};
})();
