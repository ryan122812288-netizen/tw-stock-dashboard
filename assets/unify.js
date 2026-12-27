/* 數字統一：個股頁裡「支撐、壓力、停損、一天平均波動、RSI」全部用同一組（📆 波段參考卡的計算：均線＋近期高低點＋14 天平均真實波動 ATR、RSI 14 天 Wilder），
   其他卡片（獨立分析師、自動摘要…）裡寫到這些數字時，換成同一組，避免同一頁出現好幾個不同的支撐、停損。 */
(function(){
const fmt=(v,us)=>v==null||!isFinite(v)?'—':(us?'$':'')+(v>=1000?Math.round(v).toLocaleString('en-US'):v>=100?v.toFixed(1):v.toFixed(2));
function codeOf(b){const s=b.querySelector('.qv-head h3 .mute,h3 .mute');return s?s.textContent.trim():null}
function fix(b,K){const us=K.us;const R=[
  [/支撐約\s*\$?[\d,]+(?:\.\d+)?/g,'支撐約 '+fmt(K.S1,us)],[/壓力約\s*\$?[\d,]+(?:\.\d+)?/g,'壓力約 '+fmt(K.R1,us)],
  [/平均一天波動約\s*\$?[\d,]+(?:\.\d+)?/g,'平均一天波動約 '+fmt(K.atr,us)],[/跌破停損\s*\$?[\d,]+(?:\.\d+)?/g,'跌破停損 '+fmt(K.stop,us)],
  [/收盤跌破\s*\$?[\d,]+(?:\.\d+)?\s*代表支撐失守/g,'收盤跌破 '+fmt(K.S1,us)+' 代表支撐失守'],[/帶量站上\s*\$?[\d,]+(?:\.\d+)?\s*代表止跌轉強/g,'帶量站上 '+fmt(K.R1,us)+' 代表止跌轉強'],
  [/RSI\s*\d+(?:\.\d+)?/g,'RSI '+Math.round(K.rsi)]];
  const w=document.createTreeWalker(b,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('.lvcard,.verdict,script,style,table.kline')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const nodes=[];while(w.nextNode())nodes.push(w.currentNode);
  for(const n of nodes){let t=n.nodeValue,o=t;for(const [re,v] of R)t=t.replace(re,v);if(t!==o)n.nodeValue=t}
  /* 「支撐 <b>x</b>｜壓力 <b>y</b>」這種寫法 */
  b.querySelectorAll('b').forEach(x=>{if(x.closest('.lvcard,.verdict'))return;const pv=x.previousSibling;const tx=pv&&pv.nodeType===3?pv.nodeValue:'';
    const v=/支撐\s*$/.test(tx)?fmt(K.S1,us):/壓力\s*$/.test(tx)?fmt(K.R1,us):null;if(v&&x.textContent!==v.replace('$',us&&/^\$/.test(x.textContent)?'$':''))x.textContent=v})}
function apply(){const b=document.querySelector('.qv-wrap.on .qv-body');if(!b)return;const c=codeOf(b);const K=c&&window.KEYLV&&KEYLV[c];if(!K)return;try{fix(b,K)}catch(e){console.warn('unify',e)}}
let tm=null;new MutationObserver(()=>{clearTimeout(tm);tm=setTimeout(apply,500)}).observe(document.body,{childList:true,subtree:true,characterData:false});
window.UNIFY=apply;
})();
