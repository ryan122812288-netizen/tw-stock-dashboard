/* 讓「不在個股頁裡」的區塊也跟著即時資料走：台股頁的昨晚／現在美股、美股類股、盤勢摘要；並把在 GitHub 版按了沒反應的按鈕藏起來。 */
(function(){
const p2=n=>String(n).padStart(2,'0');
/* 美股報價屬於哪個交易日：夜盤和盤前時，價格還是上一個交易日的收盤 */
function tradeDay(L){const ph=(L.intra||{}).phase;const hm=+String(L.et||'').slice(11,13);let d=new Date(L.day+'T12:00:00Z');if(ph==='盤前'||(ph==='夜盤'&&hm<12))d.setUTCDate(d.getUTCDate()-1);while(d.getUTCDay()%6===0)d.setUTCDate(d.getUTCDate()-1);return d}
let lastT='';
function go(){const L=window.USLIVE,X=(window.TWD||{}).usx;if(!L||!L.q||!L.day||!X||!X.series||L.t===lastT)return;const age=Date.now()-Date.parse(L.t.replace(' ','T')+'+08:00');if(!(age<36e5*14))return;lastT=L.t;
  const d=tradeDay(L),md=p2(d.getUTCMonth()+1)+'/'+p2(d.getUTCDate());const on=(L.intra||{}).phase==='盤中';let n=0;
  for(const [k,a] of Object.entries(X.series)){const q=L.q[k];if(!q||!q[0]||!a.length)continue;const la=a[a.length-1];if(/=F$/.test(k)){la[1]=q[0];continue}
    if(la[0]===md){la[1]=q[0];n++}else if(md>la[0]||(+md.slice(0,2)===1&&+la[0].slice(0,2)===12)){a.push([md,q[0]]);n++}}
  if(!n)return;X.asof=md+'（美東）'+(on?' 盤中':'');X.liveAt=on?L.t.slice(11,16):null;X.dayEnd=!on;
  const s=X.series['^SOX'];if(s&&s.length>1&&X.view)X.view.sum=`費半${on?'今晚盤中':'前一晚'} ${((s[s.length-1][1]/s[s.length-2][1]-1)*100).toFixed(2)}%，距三個月高點 ${((s[s.length-1][1]/Math.max(...s.map(x=>x[1]))-1)*100).toFixed(1)}%。`;
  try{window.EX&&EX.renderPre&&EX.renderPre()}catch(e){console.warn(e)}
  try{if(typeof renderUS==='function'){const y=scrollY;renderUS();scrollTo(0,y)}}catch(e){console.warn(e)}
  dead()}
/* GitHub 版不能呼叫 Claude，那些按鈕按了只會說「無法使用」 */
function dead(){if(window.claude&&/claude/.test(location.hostname+document.referrer))return;for(const e of document.querySelectorAll('#aiS,#aiM,#aiU,#aiR,#reqBtn,#aiRun,#aiAskWeek,#aiAskIx,button.askb,button.jai'))if(/Claude|AI/.test(e.textContent)||e.id)e.style.display='none'}
setInterval(go,5000);setTimeout(go,3000);
let tm=null;new MutationObserver(()=>{clearTimeout(tm);tm=setTimeout(dead,500)}).observe(document.body,{childList:true,subtree:true});
})();
