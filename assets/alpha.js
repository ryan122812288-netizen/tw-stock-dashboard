/* 📈 10 年方向模型（ai/alpha.py，每天美股收盤後在 GitHub 上重算）：
   個股未來 5／10 天「比大盤強還是弱」的全市場排名＋大盤 5／10 天漲跌機率。機率都是用最近 4 年樣本外回測的實際比例校正的。
   只有回測有效（不重疊 t ≥ 2、每年 IC 大多為正）的市場才會被「綜合結論」採用；目前台股 5 天有效，美股沒有。 */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/alpha/alpha.json';
let AD=null,ld=null;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const pc=v=>v==null||!isFinite(v)?'—':Math.round(v*100)+'%';const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);
function load(){return ld||(ld=fetch(RAW+'?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>{AD=j;return j}).catch(()=>null))}
function good(m){const B=AD&&AD[m]&&AD[m].bt&&AD[m].bt['5'];if(!B)return false;const ys=Object.entries(B.years||{}).filter(([y,v])=>+y>=2023);
  return B.ic>0.02&&B.ic_t>=2&&ys.filter(([y,v])=>v.ic>0).length>=Math.max(2,ys.length-1)}
function mktLine(m){const M=AD&&AD[m]&&AD[m].mkt;if(!M||!M['5'])return '';const a=M['5'],b=M['10'];const nm=m==='tw'?'加權指數':'標普 500';
  const skill=a.skill>0.005&&a.acc>a.always_up;
  return `${nm} 5 天後上漲機率 <b>${pc(a.p)}</b>、10 天後 <b>${pc(b&&b.p)}</b>（${skill?'回測比「永遠猜漲」好一點':'⚠️ 回測沒有比「永遠猜漲」好：歷史上 5 天後上漲的比例本來就約 '+pc(a.always_up)+'，這個數字只當參考'}）`}
/* 各代模型同場比較＋行情考試 */
const VN={v2:'第 2 代（價量＋法人、營收、本益比）',v3:'第 3 代（再加同產業、相似股票、隔夜報酬，三種目標一起練）',v4:'第 4 代（再加融資融券、借券賣出）'};
function cmpT(M){const p=M.pick;if(!p||!p.cmp)return '';const R=(M.bt['5']||{}).reg,g={up:'大盤過去 20 天漲超過 3%',flat:'盤整（±3%）',dn:'大盤過去 20 天跌超過 3%'};
  return `<b>各代模型同場比賽</b>（同一段時間，都沒看過答案；每個月重新比一次）：<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:14px;width:100%;margin:4px 0"><tr style="opacity:.75"><th style="text-align:left">版本</th><th style="text-align:right">準度 IC</th><th style="text-align:right">前後 10% 差</th></tr>${Object.entries(p.cmp).map(([v,x])=>`<tr style="border-top:1px solid var(--soft,#ddd)"><td style="padding:4px 0">${v===p.ver?'✅ <b>使用中</b> ':''}${VN[v]||v}</td><td style="text-align:right">${x['5'].ic.toFixed(3)}</td><td style="text-align:right">${x['5'].spread.toFixed(2)}%</td></tr>`).join('')}</table></div>${R?`<b>行情考試</b>（不同行情都要有用才算過關，0 等於亂猜）：${Object.keys(g).filter(k=>R[k]).map(k=>`${g[k]} <b>${R[k][0].toFixed(3)}</b>（${R[k][2]} 天）`).join('、')}。<br>`:''}`}
window.ALPHA=function(c){if(!AD)return null;const m=/^[A-Z^]/.test(c)?'us':'tw';const M=AD[m];const s=M&&M.s&&M.s[c];if(!s)return null;
  const use=good(m),a=s['5']||[],b=s['10']||[];
  const top=r=>r==null?'—':(r>=0.5?'前 '+Math.max(1,Math.round((1-r)*100))+'%':'後 '+Math.max(1,Math.round(r*100))+'%');
  const line=use?`10 年方向模型（台股回測有效但優勢小）：未來 5 天強弱排在全市場<b>${top(a[0])}</b>，贏過全市場一半股票的機率 <b>${pc(a[1])}</b>、5 天後上漲 <b>${pc(a[2])}</b>、10 天後上漲 ${pc(b[2])}（機率是 4 年回測裡同一級距實際發生的比例）。${mktLine(m)?mktLine(m)+'。':''}`
    :`10 年方向模型：${m==='us'?'美股':'這個市場'}回測沒找到可靠的方向訊號（5 天 IC ${f(M.bt&&M.bt['5']&&M.bt['5'].ic,3)}，接近 0），所以不列入綜合分數；排在全市場${top(a[0])}，只當參考。${mktLine(m)?mktLine(m)+'。':''}`;
  return {m,use,r5:a[0],pb5:a[1],pu5:a[2],r10:b[0],pb10:b[1],pu10:b[2],line}};
window.ALPHADATA=()=>AD;
function yrs(B){return Object.entries(B.years||{}).filter(([y])=>+y>=2023).map(([y,v])=>`${y} 年 IC ${f(v.ic,3)}`).join('、')}
function html(){const M=AD&&AD.tw;if(!M||!M.s)return '';const B=M.bt['5'],B10=M.bt['10'];const L=Object.entries(M.s).map(([c,v])=>({c,n:v.n||c,a:v['5'],b:v['10']})).filter(x=>x.a);
  L.sort((x,y)=>y.a[0]-x.a[0]);const top=L.slice(0,20),bot=L.slice(-10).reverse();
  const row=(x,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-oq="${esc(x.c)}" style="font-weight:800">${esc(x.n)} <span style="opacity:.65">${esc(x.c)}</span></button></td><td style="text-align:right">${x.a[0]>=0.5?'前 '+Math.max(1,Math.round((1-x.a[0])*1000)/10)+'%':'後 '+Math.max(0.1,Math.round(x.a[0]*1000)/10)+'%'}</td><td style="text-align:right">${pc(x.a[1])}</td><td style="text-align:right"><b>${pc(x.a[2])}</b></td><td style="text-align:right">${pc(x.b&&x.b[2])}</td></tr>`;
  const th=`<thead><tr style="text-align:left;opacity:.75"><th>#</th><th>股票</th><th style="text-align:right">強弱排名</th><th style="text-align:right">5 天贏過一半股票</th><th style="text-align:right">5 天後上漲</th><th style="text-align:right">10 天後上漲</th></tr></thead>`;
  return `<section class="band sep" id="twAlpha" data-jump="📈 10 年模型" style="border:3px solid #0ea5e9;border-radius:12px;padding:12px 14px;margin:10px 0">
  <h2 style="margin:0">📈 10 年方向模型：接下來 5 天比較可能比大盤強的（台股）</h2>
  <p class="s" style="margin:4px 0">每天把成交值夠大的約 ${M.n} 檔台股，用 ${M.nf||49} 個特徵（動能、反轉、波動、量能、位置、一年高點、K 棒、大盤狀態${M.pick&&M.pick.flow?'、<b>外資投信自營買賣超、月營收、本益比</b>':''}${M.pick&&/v[34]/.test(M.pick.ver||'')?'、<b>同產業和走勢相似股票的表現、隔夜與盤中報酬、資金流向同伴</b>':''}${M.pick&&M.pick.ver==='v4'?'、<b>融資融券、借券賣出</b>':''}）一起算、全部排名。模型用 10 年日 K 練，${esc(M.asof)} 收盤資料。</p>
  <div class="pc mid" style="padding:10px 12px;margin:6px 0;font-size:14px;line-height:1.6"><b>老實的回測成績</b>（${esc(B.from)}～${esc(B.to)}，${B.days} 個交易日，每一天都只用「當時以前」的資料重新練、從沒看過答案）：<br>
  5 天：預測和實際強弱的相關（IC）平均 <b>${f(B.ic,3)}</b>，${pc(B.ic_pos)} 的日子是對的方向，統計 t=${f(B.ic_t,1)}（2 以上才算可靠 ✅）；${Object.entries(B.years||{}).filter(([y])=>+y>=2023).every(([y,v])=>v.ic>0)?'每年都是正的':'⚠️ 有的年份是負的'}（${yrs(B)}）。
  排第一級（前 10%）的股票 5 天後上漲比例 <b>${pc(B.top_up)}</b>，最後 10% 只有 ${pc(B.bot_up)}（全部平均 ${pc(B.all_up)}）。<br>
  ${cmpT(M)}
  10 天：IC ${f(B10.ic,3)}、t=${f(B10.ic_t,1)}（比 5 天弱一點）。<br>
  <b>這代表什麼</b>：模型確實能把「比較可能強」和「比較可能弱」分開，但差距不大（前後 10% 每 5 天只差約 ${f(B.spread,2)}%，${B.spread<.6?'比一買一賣成本約 0.6% 還小':'跟一買一賣成本約 0.6% 差不多'}；而且台股沒辦法輕鬆放空最弱的，只買最強 10% 平均只多 ${f(B.top_ex,2)}%），所以拿來<u>挑股票、避開弱的</u>有用，單靠它短線進出會被成本吃掉。美股同樣方法回測<b>沒有效果</b>，所以美股不列入。</div>
  ${mktLine('tw')?`<p style="font-size:14px;margin:6px 0">🌐 ${mktLine('tw')}。</p>`:''}
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px">${th}<tbody>${top.map(row).join('')}</tbody></table></div>
  <details style="margin-top:8px"><summary style="cursor:pointer;font-weight:700">⚠️ 模型覺得接下來 5 天最可能比大盤弱的 10 檔（手上有的要小心）</summary><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px">${th}<tbody>${bot.map(row).join('')}</tbody></table></div></details>
  <p class="s" style="margin:6px 0 0">機率是回測裡同一級距實際發生的比例。名單是現在還在的股票，回測的「上漲比例」可能偏樂觀一點，強弱排序（IC）比較不受影響。不是買賣建議。</p></section>`}
function mount(){const h=html();if(!h)return;const V=document.getElementById('twView');if(!V)return;const old=document.getElementById('twAlpha');const t=document.createElement('div');t.innerHTML=h;const n=t.firstElementChild;
  if(old)old.replaceWith(n);else{const A=document.getElementById('twOv');if(A&&A.parentNode===V)A.after(n);else V.appendChild(n)}}
load().then(()=>{mount();setTimeout(mount,4000)});setInterval(()=>{ld=null;load().then(mount)},30*60000);
})();
