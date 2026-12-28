/* AI 分析師：對話（會看 K 線圖）、K 線相似型態預測、本週每日走勢、長期記憶與預測成績單。
   在 Claude 裡打開時可以對話；在一般瀏覽器只顯示統計與預測。 */
(function(){
'use strict';
const ART='https://claude.ai/artifact/S4DPPAL1DY1APpyQa3AqPa';
const RAWAI='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ai/';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,d=2)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
const pm=(v,d=2)=>v==null||isNaN(v)?'—':(v>0?'+':'')+fmt(v,d);
const sg=v=>v>0?'up':v<0?'dn':'';
const Phi=x=>{const t=1/(1+.2316419*Math.abs(x)),d=.3989423*Math.exp(-x*x/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
const PhiInv=p=>{p=Math.min(.999,Math.max(.001,p));let lo=-6,hi=6;for(let i=0;i<60;i++){const m=(lo+hi)/2;Phi(m)<p?lo=m:hi=m}return(lo+hi)/2};
const css=(n,f)=>{try{const e=document.createElement('i');e.style.color=`var(${n},${f||'#888'})`;e.style.display='none';document.body.appendChild(e);const c=getComputedStyle(e).color;e.remove();return c||f||'#888'}catch(_){return f||'#888'}};
const r2=x=>x==null||isNaN(x)?null:Math.round(x*100)/100;
const pd=p=>p<100?2:p<1000?1:0;
let A=null;               // data/ai/d.json
let KALL=null,kallP=null,VIEW=null;  // VIEW：後台 AI 分析師（排程）寫的預測  // data/ai/kall.json（全部上市櫃）
const anOf=c=>(A&&A.an||{})[c]||(KALL&&KALL[c]&&KALL[c][2])||null;
const TWD=()=>window.TWD||{};
const ymd=md=>{if(md.length===8)return md.slice(0,4)+'-'+md.slice(4,6)+'-'+md.slice(6);const a=(A&&A.asof)||new Date().toISOString().slice(0,10);let y=+a.slice(0,4);const m=+md.slice(0,2),am=+a.slice(5,7);if(m<am-6)y++;else if(m>am+6)y--;return y+'-'+md.replace('/','-')};
const nextDays=(fromMd,n)=>{const out=[];let d=new Date(ymd(fromMd)+'T12:00:00');while(out.length<n){d=new Date(d.getTime()+864e5);const w=d.getDay();if(w&&w<6)out.push(String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0'))}return out};
function loadLib(src){return new Promise(r=>{const s=document.createElement('script');s.src=src;s.onload=()=>r(true);s.onerror=()=>r(false);document.head.appendChild(s)})}

/* ---------- 樣式 ---------- */
const st=document.createElement('style');st.textContent=`
#aiSync{position:fixed;right:18px;bottom:84px;z-index:9000;min-height:48px;padding:0 18px;border-radius:99px;border:2px solid var(--ink,#111);background:var(--bg,#fff);color:var(--ink,#111);font:800 16px/1 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2);cursor:pointer}#aiRun{position:fixed;right:18px;bottom:144px;z-index:9000;min-height:48px;padding:0 18px;border-radius:99px;border:0;background:#ff7a00;color:#fff;font:800 16px/1 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);cursor:pointer}#aiRun[disabled]{opacity:.8;cursor:wait}#aiSync[disabled]{opacity:.75;cursor:wait}#aiSyncMsg{position:fixed;right:18px;bottom:204px;z-index:9000;max-width:300px;padding:10px 14px;border-radius:12px;background:var(--bg,#fff);color:var(--ink,#111);border:1px solid rgba(128,128,128,.4);font:14px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)}
#aiFab{position:fixed;right:18px;bottom:18px;z-index:9000;min-height:56px;padding:0 20px;border-radius:99px;border:0;background:var(--ink,#111);color:var(--bg,#fff);font:800 17px/1 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);cursor:pointer}
#aiPanel{position:fixed;top:0;right:0;bottom:0;width:min(560px,100vw);z-index:9001;background:var(--bg,#fff);color:var(--ink,#111);border-left:2px solid var(--ink,#111);display:none;flex-direction:column;box-shadow:-8px 0 30px rgba(0,0,0,.25)}
#aiPanel.on{display:flex}
#aiPanel .ah{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--soft,#ddd)}
#aiPanel .ah h3{flex:1;margin:0;font-size:18px}
#aiPanel .ah button,#aiPanel .tabs button{min-height:40px;padding:0 12px;border:1px solid var(--soft,#ccc);background:var(--bg,#fff);color:inherit;border-radius:10px;font:inherit;font-size:14px;cursor:pointer}
#aiPanel .tabs{display:flex;gap:6px;padding:8px 12px;border-bottom:1px solid var(--soft,#ddd);flex-wrap:wrap}
#aiPanel .tabs button[aria-pressed=true]{background:var(--ink,#111);color:var(--bg,#fff)}
#aiPanel .pane{flex:1;overflow-y:auto;padding:12px;display:none}#aiPanel .pane.on{display:block}
#aiLog{display:flex;flex-direction:column;gap:12px}
.ai-u{align-self:flex-end;background:var(--ink,#111);color:var(--bg,#fff);padding:9px 13px;border-radius:14px 14px 4px 14px;max-width:88%;white-space:pre-wrap}
.ai-a .who{font-size:12px;opacity:.65;margin-bottom:2px}
.ai-sys{align-self:center;font-size:13px;opacity:.7;text-align:center}
.ai-tool{font-size:12px;opacity:.7;border-left:3px solid var(--soft,#ccc);padding-left:8px;margin:2px 0}
.ai-card{border:1px solid var(--soft,#ddd);border-radius:12px;padding:10px;margin:4px 0}
.ai-card h4{margin:0 0 6px;font-size:15px}.ai-cv{height:260px}
#aiSug{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-top:1px solid var(--soft,#ddd)}
#aiSug button{font:inherit;font-size:13px;min-height:34px;padding:2px 10px;border-radius:99px;border:1px solid var(--soft,#ccc);background:transparent;color:inherit;cursor:pointer}
#aiForm{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--soft,#ddd)}
#aiForm textarea{flex:1;resize:none;min-height:46px;max-height:150px;padding:10px;border:1px solid var(--soft,#ccc);border-radius:12px;background:var(--bg,#fff);color:inherit;font:inherit;font-size:16px}
#aiForm button{min-width:64px;border:0;border-radius:12px;background:var(--ink,#111);color:var(--bg,#fff);font:inherit;font-weight:800;cursor:pointer}
#aiForm button:disabled{opacity:.5}
.ai-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px;margin:6px 0}
.ai-pb{height:10px;border-radius:99px;background:var(--dn,#0a8a4a);overflow:hidden}.ai-pb i{display:block;height:100%;background:var(--up,#d6001c)}
.kf{border:2px solid var(--ink,#111);border-radius:14px;padding:12px 14px;margin:14px 0}
.kf h4{margin:0 0 4px;font-size:18px}.kf .g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0}
.kf .g div{background:var(--panel,#f4f4f4);border-radius:8px;padding:6px 8px;text-align:center}.kf .g b{display:block;font-size:18px}.kf .g span{font-size:12px;opacity:.7}
.kf .cv{height:240px;margin-top:6px}
.kf .ex{font-size:13px;opacity:.85;margin-top:6px}
.kf .askb{margin-top:8px;min-height:44px;padding:0 16px;border-radius:10px;border:0;background:var(--ink,#111);color:var(--bg,#fff);font:inherit;font-weight:800;cursor:pointer}
#aiWeek .days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px}
@media(max-width:900px){#aiWeek .days{grid-template-columns:1fr}}
#aiWeek .day{border:1px solid var(--soft,#ddd);border-radius:12px;padding:10px 12px}
#aiWeek .day b{font-size:17px}#aiWeek .day .s{font-size:13px;opacity:.8}
#aiWeek .wcv{height:300px;margin-top:12px}
#aiWeek .bt{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
#aiWeek .bt button{min-height:44px;padding:0 16px;border-radius:10px;border:2px solid var(--ink,#111);background:transparent;color:inherit;font:inherit;font-weight:800;cursor:pointer}
#aiWeek .bt button.pri{background:var(--ink,#111);color:var(--bg,#fff)}
.ai-mem li{margin:4px 0}.ai-mem button{font-size:12px;margin-left:6px}
.ai-off{padding:12px;font-size:14px;opacity:.85}
@media(max-width:600px){.kf .g{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;document.head.appendChild(st);

/* ---------- 指標 ---------- */
const SMA=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((s,x)=>s+x,0)/n);
const EMA=(a,n)=>{const k=2/(n+1);let e=null;return a.map(x=>e=e==null?x:x*k+e*(1-k))};
function rowsOf(code){if(code!=='TAIEX'&&/^[A-Z^]/.test(code))return usRowsMD(code);if(code==='TAIEX'){const ix=(A&&A.ix)||[];return ix.map(r=>[r[0].slice(4,6)+'/'+r[0].slice(6),r[1],r[1],r[1],r[1],0])}
  let r=(A&&A.k&&A.k[code])||((TWD().stocks||{})[code]||{}).r||(KALL&&KALL[code]&&KALL[code][1]);if(!r)return null;r=r.slice();try{if(window.EX&&EX.liveRows)r=EX.liveRows(code,r)}catch(e){}return r}
function ind(rows){const c=rows.map(r=>r[4]),h=rows.map(r=>r[2]),l=rows.map(r=>r[3]),v=rows.map(r=>r[5]);const L=c.length-1;
  const m5=SMA(c,5),m10=SMA(c,10),m20=SMA(c,20),m60=SMA(c,60);let K=50,Dd=50;
  const kd=c.map((x,i)=>{if(i<8)return null;const hh=Math.max(...h.slice(i-8,i+1)),ll=Math.min(...l.slice(i-8,i+1));const rsv=hh===ll?50:(x-ll)/(hh-ll)*100;K=K*2/3+rsv/3;Dd=Dd*2/3+K/3;return[K,Dd]});
  let ag=0,al=0;const rsi=c.map((x,i)=>{if(!i)return null;const d=x-c[i-1],g=Math.max(d,0),lo=Math.max(-d,0);if(i<=14){ag+=g/14;al+=lo/14;return i<14?null:100-100/(1+ag/(al||1e-9))}ag=(ag*13+g)/14;al=(al*13+lo)/14;return 100-100/(1+ag/(al||1e-9))});
  const e12=EMA(c,12),e26=EMA(c,26),dif=c.map((_,i)=>e12[i]-e26[i]),sig=EMA(dif,9);
  const sd20=c.map((_,i)=>i<19?null:Math.sqrt(c.slice(i-19,i+1).reduce((s,x)=>s+(x-m20[i])**2,0)/20));
  const tr=c.map((x,i)=>i?Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])):h[i]-l[i]);const atr=SMA(tr,14);
  const rets=c.slice(1).map((x,i)=>Math.log(x/c[i])).slice(-20);const vol=Math.sqrt(rets.reduce((s,x)=>s+x*x,0)/Math.max(1,rets.length));
  return{c,h,l,v,L,m5,m10,m20,m60,kd,rsi,dif,sig,sd20,atr,vol}}
function candles(rows){const out=[];const n=rows.length;for(let i=Math.max(1,n-8);i<n;i++){const[d,o,h,l,c]=rows[i];const pc=rows[i-1][4];const body=Math.abs(c-o),rng=h-l||1e-9;let t=[];
  if(o>pc*1.02)t.push('跳空開高');if(o<pc*.98)t.push('跳空開低');if(body/rng<.15)t.push('十字線');else if(c>o&&body/rng>.7)t.push('長紅');else if(c<o&&body/rng>.7)t.push('長黑');
  if(Math.min(o,c)-l>2*body&&body/rng<.35)t.push('長下影線');if(h-Math.max(o,c)>2*body&&body/rng<.35)t.push('長上影線');out.push(d+'：'+(t.join('、')||(c>=o?'紅K':'黑K'))+`（${pm((c/pc-1)*100)}%）`)}return out}

/* ---------- 逐根 K 棒解讀（規則同 ai/candles.py，統計是用全市場歷史學出來的） ---------- */
const CPN={doji:['十字線','多空拉鋸、可能轉折',0],bigUp:['長紅K','買盤強',1],bigDn:['長黑K','賣壓重',-1],hammer:['錘子線（低檔長下影）','低檔有人接，可能止跌',1],hangman:['吊人線（高檔長下影）','高檔出現賣壓試探',-1],
 shoot:['射擊之星（高檔長上影）','上方賣壓重，可能轉弱',-1],invHammer:['倒錘線（低檔長上影）','低檔試探反彈',1],bullEng:['多頭吞噬','一根紅K吃掉前一根黑K，可能翻多',1],bearEng:['空頭吞噬','一根黑K吃掉前一根紅K，可能翻空',-1],
 haramiUp:['多頭母子','大黑K後縮小，跌勢可能暫停',1],haramiDn:['空頭母子','大紅K後縮小，漲勢可能暫停',-1],gapUp:['跳空上漲','留下缺口，缺口是支撐',1],gapDn:['跳空下跌','留下缺口，缺口是壓力',-1],
 volBurst:['爆量（20 日均量 2 倍）','有大資金進出',0],volDry:['量縮（不到均量一半）','觀望、籌碼沉澱',0],upMA20:['站上 20 日線','短線轉強',1],dnMA20:['跌破 20 日線','短線轉弱',-1],
 hi20:['創 20 日新高','突破整理區',1],lo20:['創 20 日新低','跌破整理區',-1],mornStar:['晨星（三根底部反轉）','底部反轉型態',1],eveStar:['夜星（三根頭部反轉）','頭部反轉型態',-1],'3white':['紅三兵','連三紅、買盤持續',1],'3black':['黑三兵','連三黑、賣壓持續',-1]};
function candleTags(R,i){if(i<1)return[];const[,o,h,l,c,v]=R[i];const po=R[i-1][1],ph=R[i-1][2],pl=R[i-1][3],pc=R[i-1][4];const rng=Math.max(h-l,1e-9),body=Math.abs(c-o),up=h-Math.max(o,c),lo=Math.min(o,c)-l;
  const bs=[];for(let j=Math.max(0,i-10);j<i;j++)bs.push(Math.abs(R[j][4]-R[j][1]));const ab=bs.length?bs.reduce((a,b)=>a+b,0)/bs.length:body;
  const vs=[];for(let j=Math.max(0,i-20);j<i;j++)vs.push(R[j][5]);const av=vs.length?vs.reduce((a,b)=>a+b,0)/vs.length:v;const r5=c/R[Math.max(0,i-5)][4]-1;const out=[];
  if(body/rng<=.1)out.push('doji');else if(c>o&&body/rng>=.6&&body>=1.2*ab)out.push('bigUp');else if(c<o&&body/rng>=.6&&body>=1.2*ab)out.push('bigDn');
  if(lo>=2*Math.max(body,rng*.05)&&up<=Math.max(body,rng*.1))out.push(r5<0?'hammer':'hangman');
  if(up>=2*Math.max(body,rng*.05)&&lo<=Math.max(body,rng*.1))out.push(r5>0?'shoot':'invHammer');
  if(pc<po&&c>o&&c>=po&&o<=pc)out.push('bullEng');if(pc>po&&c<o&&c<=po&&o>=pc)out.push('bearEng');
  const pb=Math.abs(pc-po);if(pb>1.2*ab&&body<pb*.5&&Math.max(o,c)<=Math.max(po,pc)&&Math.min(o,c)>=Math.min(po,pc))out.push(pc<po?'haramiUp':'haramiDn');
  if(l>ph)out.push('gapUp');if(h<pl)out.push('gapDn');if(av&&v>=2*av)out.push('volBurst');if(av&&v<=.5*av)out.push('volDry');
  if(i>=20){let m=0,mp=0;for(let j=i-19;j<=i;j++)m+=R[j][4];for(let j=i-20;j<i;j++)mp+=R[j][4];m/=20;mp/=20;if(pc<mp&&c>m)out.push('upMA20');if(pc>mp&&c<m)out.push('dnMA20');
    let hh=-1e18,ll=1e18;for(let j=i-20;j<i;j++){hh=Math.max(hh,R[j][2]);ll=Math.min(ll,R[j][3])}if(c>hh)out.push('hi20');if(c<ll)out.push('lo20')}
  if(i>=2){const a=R[i-2],b=R[i-1],aB=Math.abs(a[4]-a[1]),bB=Math.abs(b[4]-b[1]);
    if(a[4]<a[1]&&aB>1.2*ab&&bB<.4*aB&&c>o&&c>(a[1]+a[4])/2)out.push('mornStar');if(a[4]>a[1]&&aB>1.2*ab&&bB<.4*aB&&c<o&&c<(a[1]+a[4])/2)out.push('eveStar');
    const body2=j=>Math.abs(R[j][4]-R[j][1])/Math.max(R[j][2]-R[j][3],1e-9);
    if([i-2,i-1,i].every(j=>R[j][4]>R[j][1]&&body2(j)>=.5)&&a[4]<b[4]&&b[4]<c)out.push('3white');if([i-2,i-1,i].every(j=>R[j][4]<R[j][1]&&body2(j)>=.5)&&a[4]>b[4]&&b[4]>c)out.push('3black')}
  return out}
const cpStat=t=>{const s=(A&&A.cp||{})[t];return s&&s[5]?{樣本:s[5][0],'5天後上漲':Math.round(s[5][1]*100)+'%','5天平均':s[5][2]+'%','5天贏大盤':s[5][3]!=null?Math.round(s[5][3]*100)+'%':null,'隔天上漲':s[1]?Math.round(s[1][1]*100)+'%':null}:null};
function candleRows(code,n){const R=rowsOf(code);if(!R)return[];const out=[];for(let i=Math.max(1,R.length-n);i<R.length;i++){const[d,o,h,l,c,v]=R[i];const pc=R[i-1][4];const tg=candleTags(R,i);
  const vs=R.slice(Math.max(0,i-20),i).map(x=>x[5]);const av=vs.reduce((a,b)=>a+b,0)/(vs.length||1);
  out.push({d,o,h,l,c,ch:r2((c/pc-1)*100),vr:r2(v/(av||1)),body:c>=o?'紅K':'黑K',tags:tg})}return out}
function candleHTML(code){const rows=candleRows(code,10);if(!rows.length)return'';let bull=0,bear=0;rows.slice(-3).forEach(r=>r.tags.forEach(t=>{const k=CPN[t];if(k&&k[2]>0)bull++;if(k&&k[2]<0)bear++}));
  return `<div class="kf"><h4>逐根 K 線解讀（最近 10 根）</h4><div style="font-size:13px;opacity:.8">每一根都判斷型態，後面的數字是「全市場過去 3 個月出現同樣型態後，5 天贏過大盤的比例」——系統從歷史學到的。最近 3 根：偏多訊號 <b class="up">${bull}</b> 個、偏空訊號 <b class="dn">${bear}</b> 個。</div>
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:6px"><tr style="text-align:left;border-bottom:1px solid var(--ink,#111)"><th>日期</th><th>K 棒</th><th>漲跌</th><th>量比</th><th>型態與意義</th></tr>
  ${rows.slice().reverse().map(r=>`<tr style="border-bottom:1px solid var(--soft,#ddd);vertical-align:top"><td>${esc(r.d)}</td><td class="${r.body==='紅K'?'up':'dn'}">${r.body}</td><td class="${sg(r.ch)}">${pm(r.ch)}%</td><td>${fmt(r.vr,1)}</td><td>${r.tags.length?r.tags.map(t=>{const k=CPN[t]||[t,''];const s=(A&&A.cp||{})[t];const x=s&&s[5]&&s[5][3]!=null?Math.round(s[5][3]*100):null;return `<div><b class="${k[2]>0?'up':k[2]<0?'dn':''}">${esc(k[0])}</b>：${esc(k[1])}${x!=null?`<span style="opacity:.75">（歷史 ${s[5][0]} 次，5 天贏大盤 ${x}%）</span>`:''}</div>`}).join(''):'<span style="opacity:.6">普通 K 棒，沒有特別型態</span>'}</td></tr>`).join('')}</table></div></div>`}

/* ---------- 資料整理（給 AI 的工具） ---------- */
function combo(code){const a=anOf(code),ix=A&&A.anIx;if(!a||!a.x||!a.x.q25)return null;const m=[],lo=[],hi=[],pu=[];
  for(let i=0;i<10;i++){const im=ix?ix.p.q50[i]:0,mu=im+a.x.q50[i];const sdx=Math.max(.5,(a.x.q75[i]-a.x.q25[i])/1.35),sdm=ix?Math.max(.3,(ix.p.q75[i]-ix.p.q25[i])/1.35):1;const sd=Math.sqrt(sdx*sdx+sdm*sdm);
    m.push(r2(mu));lo.push(r2(mu-.674*sd));hi.push(r2(mu+.674*sd));pu.push(Math.round(Phi(mu/sd)*100)/100)}return{q50:m,q25:lo,q75:hi,pUp:pu}}
function analog(code){const a=code==='TAIEX'?(A&&A.anIx):anOf(code);if(!a)return null;const P=a.p;const H=[0,2,4,9];
  return{說明:code==='TAIEX'?'用近 3 年加權指數每一段 20 天走勢，找出跟現在最像的 40 段，看它們之後 1～10 天的真實表現':'用全市場約 500 檔股票過去 3 個月的每一段 20 天 K 線（形狀、量能、波動），找出跟這檔現在最像的 80 段，看它們之後 1～10 天的真實表現',
    原始上漲機率:Object.fromEntries(H.map(h=>[(h+1)+'天後',Math.round(P.pUp[h]*100)+'%'])),原始中位數路徑百分比:P.q50,區間25到75百分比:P.q25.map((x,i)=>[x,P.q75[i]]),
    贏大盤機率:a.x?Object.fromEntries(H.map(h=>[(h+1)+'天後',Math.round(a.x.pUp[h]*100)+'%'])):null,
    綜合預測:code!=='TAIEX'&&combo(code)?{說明:'大盤 3 年相似型態預測 + 這檔相對大盤的強弱（消除樣本期間大盤偏空的偏差），比原始機率公平，優先參考這個',上漲機率:Object.fromEntries(H.map(h=>[(h+1)+'天後',Math.round(combo(code).pUp[h]*100)+'%'])),中間路徑百分比:combo(code).q50,區間:combo(code).q25.map((x,i)=>[x,combo(code).q75[i]])}:null,
    相似度距離:a.sim,最像的例子:a.ex,
    模型歷史命中率:code==='TAIEX'?a.val:A.anVal,提醒:code==='TAIEX'?'回測命中率要跟「一律猜多數方向」比；接近的話代表這段型態沒有明顯優勢':'樣本期間大盤跌很多，個股結果整體偏空，看「贏大盤機率」比較公平'}}
function stockReport(code){const rows=rowsOf(code);if(!rows||rows.length<20)return{error:'找不到這檔的 K 線資料'};const I=ind(rows),L=I.L,p=I.c[L],kd=I.kd[L]||[];const d=TWD(),Aa=A||{};
  const fc=((d.fc||Aa.fc||{}).s||{})[code];const lab=['1天','5天','10天','20天'];const inst=((d.instAll||Aa.inst)||{})[code],val=((d.valAll||Aa.val)||{})[code],ub=((d.usb&&d.usb.s)||Aa.usb||{})[code];
  const picks=d.picks||Aa.picks||{};const vr=I.v[L]/(I.v.slice(-21,-1).reduce((s,x)=>s+x,0)/20||1);
  return{代號:code,名稱:nameOf(code),產業:(Aa.ind||{})[code]||null,資料日期:rows[L][0],收盤或即時價:p,今天漲跌幅:r2((p/I.c[L-1]-1)*100)+'%',近5日:r2((p/I.c[Math.max(0,L-5)]-1)*100)+'%',近20日:r2((p/I.c[Math.max(0,L-20)]-1)*100)+'%',
    均線:{MA5:r2(I.m5[L]),MA10:r2(I.m10[L]),MA20:r2(I.m20[L]),MA60:r2(I.m60[L]),MA20方向:I.m20[L]>I.m20[L-1]?'上彎':'下彎'},KD:{K:r2(kd[0]),D:r2(kd[1])},RSI14:r2(I.rsi[L]),
    MACD:{DIF:r2(I.dif[L]),訊號:r2(I.sig[L]),柱狀:r2(I.dif[L]-I.sig[L]),前一天柱狀:r2(I.dif[L-1]-I.sig[L-1])},布林:{上軌:r2(I.m20[L]+2*I.sd20[L]),下軌:r2(I.m20[L]-2*I.sd20[L])},
    ATR14:r2(I.atr[L]),日波動率:r2(I.vol*100)+'%',量比20日:r2(vr),區間:{近20日高:Math.max(...I.h.slice(-20)),近20日低:Math.min(...I.l.slice(-20)),近60日高:Math.max(...I.h.slice(-60)),近60日低:Math.min(...I.l.slice(-60))},
    量化排名模型:(A&&A.rk&&A.rk.s&&A.rk.s[code])?{欄位:A.rk.cols,值:A.rk.s[code],回測:A.rk.eval,說明:'排名0~1，越高越強；回測 ok=false 時只當參考'}:null,
    逐根K線解讀_最近20根:candleRows(code,20).map(r=>({日期:r.d,開:r.o,高:r.h,低:r.l,收:r.c,漲跌:r.ch+'%',量比:r.vr,K棒:r.body,型態:r.tags.map(t=>({名稱:(CPN[t]||[t])[0],意義:(CPN[t]||['',''])[1],歷史學到的表現:cpStat(t)}))})),最近15根K線:rows.slice(-15).map(r=>[r[0],r[1],r[2],r[3],r[4],r[5]]),K線欄位:'日期,開,高,低,收,量(張)',
    K線相似型態預測:analog(code),全市場同狀態統計:fc?fc.slice(1).map((r,i)=>r?{期間:lab[i],樣本:r[0],上漲機率:Math.round(r[1]*100)+'%',平均:r2(r[2])+'%',贏大盤:Math.round(r[5]*100)+'%'}:null):null,
    美股連動:ub?{對象:{'^SOX':'費半','^GSPC':'標普500'}[ub[0]],前一晚每漲1隔天開盤:r2(ub[1])+'%',隔天收盤:r2(ub[4])+'%',相關:ub[7]}:null,
    法人張數:inst?{外資5日:inst[0],外資20日:inst[1],投信5日:inst[2],投信20日:inst[3],自營5日:inst[4],自營20日:inst[5],外資連續:inst[6]}:null,評價:val?{殖利率:val[0],本益比:val[1],淨值比:val[2]}:null,
    系統選進:['ov','dt','lt'].filter(k=>(picks[k]||[]).some(x=>x.c===code)).map(k=>({ov:'隔日沖',dt:'當沖',lt:'長期'}[k])),系統文字分析:((d.analysis||{}).stocks||Aa.analysis||{})[code]||null,後台AI分析師上次的預測:VIEW&&VIEW.stocks&&VIEW.stocks[code]?{時間:VIEW.made,...VIEW.stocks[code]}:null}}
function nameOf(c){if(c==='TAIEX')return'加權指數';const d=TWD();return(d.names||{})[c]||(A&&A.names||{})[c]||((d.stocks||{})[c]||{}).n||(KALL&&KALL[c]&&KALL[c][0])||c}
function marketReport(){const s=(A&&A.ixs)||{},d=TWD(),Aa=A||{};const L=window.TWLIVE;
  return{資料:{盤後:d.asof||Aa.asof,AI資料:Aa.built},即時加權:L&&L.ix&&L.ix.p?{時間:L.t,指數:L.ix.p,漲跌幅:r2((L.ix.p/L.ix.y-1)*100)+'%'}:null,收盤:s.close,日期:s.date,漲跌幅:s.chg,近5日:s.r5,近20日:s.r20,
    均線:{MA5:s.ma5,MA10:s.ma10,MA20:s.ma20,MA60:s.ma60,半年線:s.ma120,年線:s.ma240},趨勢:{up:'在往上的20日線之上',dn:'在往下的20日線之下',mx:'20日線附近'}[s.trend],
    區間:{近20日:[s.lo20,s.hi20],近60日:[s.lo60,s.hi60],一年:[s.lo240,s.hi240]},每日波動:s.sd20,大盤K線相似型態預測:analog('TAIEX'),
    美股前一晚:Aa.us?{日期:Aa.us.asof,費半:Aa.us.sox,標普:Aa.us.gspc,那指期:Aa.us.nq,台積電ADR:Aa.us.tsm,說明:Aa.us.view,連動係數:Aa.us.beta}:null,美股即時:window.USLIVE&&USLIVE.q?{時間:USLIVE.t,費半:(USLIVE.q['^SOX']||[])[1],標普:(USLIVE.q['^GSPC']||[])[1],那指期:(USLIVE.q['NQ=F']||[])[1]}:Aa.uslive||null,
    後台AI分析師的大盤預測:VIEW&&VIEW.market?{時間:VIEW.made,...VIEW.market}:null,後台AI分析師過去命中率:viewTrack(),系統環境判斷:d.regime||Aa.regime,盤前解讀:d.regimeAI||Aa.regimeAI,外資期貨:d.fut||Aa.fut,漲跌家數:d.adv||Aa.adv,法人近10日:(d.mkt||Aa.mkt||[]).slice(-10),
    類股:(d.sect||Aa.sect||[]).slice().sort((a,b)=>a[2]-b[2]).filter((_,i,a)=>i<5||i>=a.length-5),行事曆:d.cal||Aa.cal,新聞:(Aa.news||[]).slice(0,20).map(n=>n.join(' '))}}
function weekPlan(){if(!A||!A.ixs)return[];const s=A.ixs,V=A.inv||{},days=(A.week.days||[]).filter(d=>!d.past);const sd=Math.max(.6,s.sd20);
  const r=s.chg,bk=r<=-3?'A':r<=-1.5?'B':r<=-.5?'C':r<.5?'F':r<1.5?'D':'E';const S=(V.t||{})[bk+'|'+s.trend]&&V.t[bk+'|'+s.trend][0]>=25?V.t[bk+'|'+s.trend]:(V.t||{})[bk];
  const ul=window.USLIVE;const x=(ul&&ul.q&&ul.q['^SOX']&&ul.day&&ul.day.replace(/-/g,'')>=s.date?ul.q['^SOX'][1]:A.us.sox)||0;const beta=A.us.beta||.35;const an=A.anIx&&A.anIx.p;
  let cum=0,cumv=0;const base=s.close;
  return days.map((d,i)=>{let p,mu,why;
    if(i===0&&S){const p0=1-((S[1]*S[0]+(V.pDown||.45)*10)/(S[0]+10));mu=S[2]+beta*x;p=Phi(PhiInv(p0)+beta*x/sd);why=`前一交易日 ${pm(r)}%，近3年同情況 ${S[0]} 次隔天上漲 ${Math.round((1-S[1])*100)}%；美股費半 ${pm(x)}%`}
    else{const a=d.dn[0]>=20?d.dn:d.all;p=(a[1]*a[0]+.5*20)/(a[0]+20);mu=(a[2]||0)*.5;why=`星期${d.wd}弱勢盤歷史 ${a[0]} 次上漲 ${Math.round(a[1]*100)}%`}
    if(an&&an.pUp[i]!=null){p=.7*p+.3*an.pUp[i];why+=`；K 線相似型態 ${i+1} 天後上漲 ${Math.round(an.pUp[i]*100)}%`}
    if(i>0)mu=PhiInv(p)*sd*.3;
    cum+=mu;cumv+=sd*sd;let mid=base*(1+cum/100);const band=base*Math.sqrt(cumv)/100;
    const vm=VIEW&&VIEW.market&&VIEW.market.path&&VIEW.market.path.find(x=>x.d===d.md);if(vm){const prevMid=i?null:base;mid=vm.c;why='AI 後台分析師的預測；統計：'+why;const ch=(vm.c/(i?(VIEW.market.path.find(x=>x.d===days[i-1].md)||{c:base}).c:base)-1)*100;mu=r2(ch);p=Phi(PhiInv(p)*.5+ch/sd*.8)}
    return{日期:d.md,星期:d.wd,上漲機率:Math.round(p*100),預估漲跌:r2(mu),中間路徑:Math.round(mid),低:Math.round(mid-band),高:Math.round(mid+band),依據:why,事件:(d.ev||[]).map(e=>e[1]+'：'+e[2])}})}

/* ---------- 圖 ---------- */
function drawChart(el,code,fc,opts={}){const rows=rowsOf(code);if(!rows||!window.LightweightCharts)return null;
  const ch=LightweightCharts.createChart(el,{autoSize:true,layout:{background:{color:'transparent'},textColor:css('--mute','#777')},grid:{vertLines:{visible:false},horzLines:{color:css('--soft','#ddd')}},rightPriceScale:{borderVisible:false},timeScale:{borderVisible:false},handleScroll:false,handleScale:false});
  const use=rows.slice(-(opts.n||(code==='TAIEX'?60:60))),T=r=>ymd(r[0]);
  if(code==='TAIEX'){const s=ch.addLineSeries({color:css('--ink','#111'),lineWidth:2,priceLineVisible:false});s.setData(use.map(r=>({time:T(r),value:r[4]})))}
  else{const up=css('--up','#d6001c'),dn=css('--dn','#0a8a4a');const cs=ch.addCandlestickSeries({upColor:up,downColor:dn,borderUpColor:up,borderDownColor:dn,wickUpColor:up,wickDownColor:dn,priceLineVisible:false});cs.setData(use.map(r=>({time:T(r),open:r[1],high:r[2],low:r[3],close:r[4]})))}
  const c=rows.map(r=>r[4]);[[20,'#2f7de1'],[60,'#9b51e0'],[5,'#e0a800']].forEach(([n,col])=>{const m=SMA(c,n).slice(-use.length);const s=ch.addLineSeries({color:col,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});s.setData(use.map((r,i)=>m[i]==null?null:{time:T(r),value:m[i]}).filter(Boolean))});
  if(fc&&fc.length){const last=use[use.length-1];const p0={time:T(last),value:last[4]};const OR='#ff7a00';
    if(fc.some(f=>f.hi!=null)){['hi','lo'].forEach(k=>{const b=ch.addLineSeries({color:'rgba(128,128,128,.6)',lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});b.setData([p0,...fc.filter(f=>f[k]!=null).map(f=>({time:ymd(f.d),value:f[k]}))])})}
    const s=ch.addLineSeries({color:OR,lineWidth:3,priceLineVisible:false,title:'預測'});s.setData([p0,...fc.map(f=>({time:ymd(f.d),value:f.c}))]);
    const lab=new Set(fc.length<=5?[0,fc.length-1]:[0,Math.min(4,fc.length-1),fc.length-1]);const dg=last[4]<100?2:last[4]<1000?1:0;
    s.setMarkers(fc.map((f,i)=>({time:ymd(f.d),position:f.c>=last[4]?'aboveBar':'belowBar',color:OR,shape:'circle',size:lab.has(i)?1:.5,text:lab.has(i)?f.d+' '+fmt(f.c,dg):''})))}
  ch.timeScale().fitContent();return ch}
function analogPath(code){const a=code==='TAIEX'?(A&&A.anIx&&A.anIx.p):(combo(code)||((A&&A.an||{})[code]||{}).p);const rows=rowsOf(code);if(!a||!rows)return null;const L=rows[rows.length-1],p=L[4];const ds=nextDays(L[0],10);
  return ds.map((d,i)=>({d,c:p*(1+a.q50[i]/100),lo:p*(1+a.q25[i]/100),hi:p*(1+a.q75[i]/100)}))}

/* ---------- 記憶（db）---------- */
let DB=null,UID=null,MEM=[],PREDS=[];
async function dbInit(){try{if(!(window.claude&&claude.use))return;const db=await claude.use('db'),u=await claude.use('user');if(!db||!u)return;UID=await u.id();DB=db;await loadMem()}catch(e){DB=null}}
const P=x=>'data/users/'+UID+'/lists/'+x;
async function loadMem(){if(!DB)return;try{const m=await DB.collection(P('mem')).get();MEM=m.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.ts-b.ts);
  const p=await DB.collection(P('preds')).get();PREDS=p.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.ts-b.ts)}catch(e){console.warn('mem',e)}renderMem()}
async function remember(text){text=String(text||'').slice(0,400);if(!text)return{ok:false};const id='m'+Date.now();const doc={t:text,ts:Date.now()};MEM.push({id,...doc});
  if(DB)try{await DB.doc(P('mem')+'/'+id).set(doc)}catch(e){}else saveLocal();renderMem();return{ok:true,記住了:text}}
async function forget(id){MEM=MEM.filter(m=>m.id!==id);if(DB)try{await DB.doc(P('mem')+'/'+id).delete()}catch(e){}else saveLocal();renderMem()}
async function savePred(code,path,title){const rows=rowsOf(code);if(!rows)return;const L=rows[rows.length-1];const id='p'+Date.now();const doc={code,name:nameOf(code),made:L[0],base:L[4],path:path.slice(0,15).map(x=>({d:x.d,c:+x.c})),title:String(title||'').slice(0,80),ts:Date.now()};
  PREDS.push({id,...doc});if(DB)try{await DB.doc(P('preds')+'/'+id).set(doc)}catch(e){}else saveLocal();renderMem()}
function saveLocal(){try{localStorage.setItem('ai-mem',JSON.stringify({MEM,PREDS}))}catch(e){}}
function loadLocal(){try{const o=JSON.parse(localStorage.getItem('ai-mem')||'{}');MEM=o.MEM||[];PREDS=o.PREDS||[]}catch(e){}}
function track(){const out=[];let n=0,hit=0,err=0;for(const p of PREDS){const rows=rowsOf(p.code);if(!rows)continue;const m=new Map(rows.map(r=>[r[0],r[4]]));
  for(const pt of p.path){const act=m.get(pt.d);if(act==null)continue;n++;const pdir=Math.sign(pt.c-p.base),adir=Math.sign(act-p.base);if(pdir===adir)hit++;err+=Math.abs(pt.c-act)/act*100;
    out.push({股票:p.name||p.code,預測日:p.made,目標日:pt.d,預測價:r2(pt.c),實際:act,方向對:pdir===adir})}}
  return{已驗證點數:n,方向命中率:n?Math.round(hit/n*100)+'%':null,平均誤差:n?r2(err/n)+'%':null,最近:out.slice(-15),還沒到期的預測:PREDS.filter(p=>!p.path.some(pt=>rowsOf(p.code)&&rowsOf(p.code).some(r=>r[0]===pt.d))).slice(-8).map(p=>({股票:p.name,預測日:p.made,到:p.path[p.path.length-1].d,目標:r2(p.path[p.path.length-1].c)}))}}

/* ---------- 對話 ---------- */
let S=null,busy=false,HIST=[];
const samp=()=>window.claude&&claude.use?claude.use('sample').catch(()=>null):Promise.resolve(null);
function mdBox(text){const host=document.createElement('div');const sh=host.attachShadow({mode:'open'});
  const html=window.marked&&window.DOMPurify?DOMPurify.sanitize(marked.parse(text||''),{FORBID_TAGS:['style','form','input','button','textarea','select'],FORBID_ATTR:['style','color','bgcolor']}):'';
  sh.innerHTML=`<style>:host{display:block;contain:paint;overflow:auto}p,li{line-height:1.65}table{border-collapse:collapse;font-size:14px;display:block;overflow-x:auto}th,td{border-bottom:1px solid ${css('--soft','#ddd')};padding:4px 8px;text-align:left}h1,h2,h3{font-size:16px;margin:12px 0 4px}a{color:${css('--acc','#1f4fd8')}}</style><div></div>`;
  const div=sh.querySelector('div');if(html)div.innerHTML=html;else div.textContent=text||'';return host}
const log=()=>$('aiLog');
function add(cls,t){const d=document.createElement('div');d.className=cls;if(t!=null)d.textContent=t;log().appendChild(d);scrollLog();return d}
const scrollLog=()=>{const p=$('aiChatPane');p.scrollTop=p.scrollHeight};
function chartCard(code,fc,title){const c=document.createElement('div');c.className='ai-card';c.innerHTML=`<h4>${esc(title||nameOf(code)+' '+(code==='TAIEX'?'':code)+(fc?'：預測走勢':'：K 線'))}</h4><div class="ai-cv"></div>${fc?'<div style="font-size:12px;opacity:.7;margin-top:4px">虛線是預測的收盤路徑、點線是可能區間</div>':''}`;
  log().appendChild(c);const ch=drawChart(c.querySelector('.ai-cv'),code,fc);scrollLog();return ch}
function findCodes(t){const out=[];(t.match(/\b\d{4,6}[A-Z]?\b/g)||[]).forEach(x=>{if(rowsOf(x)&&!out.includes(x))out.push(x)});
  if(out.length<2){const names=Object.assign({},KALL?Object.fromEntries(Object.entries(KALL).map(([c,v])=>[c,v[0]])):{},(A&&A.names)||{},TWD().names||{});const ent=Object.entries(names).filter(([c,n])=>n&&n.length>=2&&t.includes(n)&&rowsOf(c)).sort((a,b)=>b[1].length-a[1].length);for(const[c]of ent){if(!out.includes(c))out.push(c);if(out.length>=2)break}}
  if(/大盤|加權|指數/.test(t)&&rowsOf('TAIEX'))out.push('TAIEX');return out.slice(0,2)}
window.AIFIND=t=>findCodes(t);async function shot(ch){try{const cv=ch.takeScreenshot();return await new Promise(r=>cv.toBlob(b=>r(b),'image/png'))}catch(e){return null}}
const TOOLS=[
 {name:'find_stock',description:'用代號或名稱找台股，回傳代號、名稱、有沒有 K 線。',inputSchema:{type:'object',properties:{q:{type:'string'}},required:['q']},
  execute:async({q})=>{await loadKall();const names=Object.assign({},KALL?Object.fromEntries(Object.entries(KALL).map(([c,v])=>[c,v[0]])):{},(A&&A.names)||{},TWD().names||{});return Object.entries(names).filter(([c,n])=>c.startsWith(q)||(n||'').includes(q)).slice(0,8).map(([c,n])=>({代號:c,名稱:n,有K線:!!rowsOf(c)}))}},
 {name:'stock_report',description:'一檔台股的完整資料：最近 K 線和 K 棒型態、均線、KD、RSI、MACD、布林、量比、支撐壓力、K 線相似型態預測（全市場找最像的走勢看之後怎麼走，含模型回測命中率）、同狀態統計、美股連動、法人、評價、系統是否選進。分析個股前一定要先呼叫。',
  inputSchema:{type:'object',properties:{code:{type:'string'}},required:['code']},execute:async({code})=>{await loadKall();return stockReport(String(code).trim().toUpperCase())}},
 {name:'market_report',description:'大盤完整狀態：即時或收盤指數、均線、趨勢、區間、大盤 K 線相似型態預測（近 3 年）、前一晚與即時美股、外資期貨、法人、漲跌家數、類股、行事曆、新聞。談大盤或方向前先呼叫。',inputSchema:{type:'object',properties:{}},execute:()=>marketReport()},
 {name:'week_plan',description:'本週每一天大盤的上漲機率、預估漲跌、區間、依據、事件（歷史統計 + 美股 + K 線相似型態）。',inputSchema:{type:'object',properties:{}},execute:()=>weekPlan()},
 {name:'today_picks',description:'系統今天的隔日沖、當沖、長期名單（星等、理由、歷史驗證），以及盤中即時名單。',inputSchema:{type:'object',properties:{}},
  execute:()=>{const p=TWD().picks||(A&&A.picks)||{};const L=window.TWLIVE&&TWLIVE.intra;const m=x=>({代號:x.c,名稱:x.n,價:x.p,漲跌:x.ch,星等:x.st,理由:x.why,歷史:x.bt});return{隔日沖:(p.ov||[]).slice(0,10).map(m),當沖:(p.dt||[]).slice(0,10).map(m),長期:(p.lt||[]).slice(0,10).map(m),盤中:L?{當沖:(L.rd||[]).slice(0,8).map(m),隔日沖:(L.ro||[]).slice(0,8).map(m),時間:TWLIVE.t}:null}}},
 {name:'us_stock',description:'美股個股或指數（例如 NVDA、TSM、PLTR、^SOX）的完整資料：最近 30 根日 K、逐根 K 線型態（附美股歷史統計）、相似型態模型預測、系統評分、AI 後台作戰計畫、即時報價。分析美股一定先呼叫。',inputSchema:{type:'object',properties:{symbol:{type:'string'}},required:['symbol']},
  execute:({symbol})=>{const s=String(symbol).toUpperCase().trim();const U=window.USD||{};const r=usRows(s);const ixr=(U.index||[]).find(x=>x.c===s);
    if(!r&&!ixr)throw new Error('美股資料庫沒有 '+s+'（約 220 檔）');const q=window.USLIVE&&USLIVE.q&&USLIVE.q[s];const a=(U.all||{})[s]||{};const w=((U.screen||{}).w||{})[s];const an=r?usAnalog(s):null;const V=usValidate();
    return{代號:s,名稱:a.n||((U.stocks||{})[s]||{}).n||s,即時:q?{價:q[0],漲跌pct:q[1],開:q[2],高:q[3],低:q[4],時間:USLIVE.t}:null,
      最近30根K棒:r?r.slice(-30).map(x=>[x[0],x[1],x[2],x[3],x[4],x[5]]):(ixr.rows||[]).slice(-30),逐根K線解讀_最近10根:r?candleRows(s,10).map(x=>({...x,tags:x.tags.map(t=>(CPN[t]||[t])[0]+((usLib()||{}).cp&&usLib().cp[t]&&usLib().cp[t][5][3]!=null?`（美股歷史5天贏SPY ${Math.round(usLib().cp[t][5][3]*100)}%）`:''))})):null,
      指標:r?ind(r):null,系統評分:w?{總分:w[0],趨勢:w[1],資金:w[2],穩定:w[3],動能:w[4],排名:w[5]+'/'+(U.screen||{}).n}:null,RSI:a.rsi,ATR:a.atr,距52週高:a.dh,站上200日線:a.a200,
      相似型態模型:an?{'1到10天上漲機率':an.pUp,'中位數%':an.q50,'25%':an.q25,'75%':an.q75,最像的例子:an.ex,回測:V}:null,
      AI後台作戰計畫:VIEW&&VIEW.us&&VIEW.us[s]?{...VIEW.us[s],寫於:VIEW.made}:null,AI盤中快評:VIEW&&VIEW.quick&&VIEW.quick.us?(VIEW.quick.us.dt||[]).find(x=>x.c===s)||null:null,
      台灣相關:((U.stocks||{})[s]||{}).tw||null,匯率台幣:FXR()}}},
 {name:'draw_forecast',description:'把你對一檔股票（或大盤 TAIEX）未來每個交易日的預測收盤 c（可加 lo/hi 區間）畫在 K 線後面，並存進預測成績單，之後會自動跟實際價格比對。給出任何未來走勢預測時都要呼叫。日期 MM/DD、跳過週末。',
  inputSchema:{type:'object',properties:{code:{type:'string'},title:{type:'string'},path:{type:'array',items:{type:'object',properties:{d:{type:'string'},c:{type:'number'},lo:{type:'number'},hi:{type:'number'}},required:['d','c']}}},required:['code','path']},
  execute:async({code,path,title})=>{code=String(code).toUpperCase();if(!rowsOf(code))throw new Error('沒有這檔的 K 線');const p=(path||[]).slice(0,25);chartCard(code,p,title);await savePred(code,p,title);return{ok:true,已存入成績單:true}}},
 {name:'remember',description:'把使用者說的、之後還用得到的事記下來（例如持股和成本、操作習慣、偏好、在意的股票）。不要記敏感個資。',inputSchema:{type:'object',properties:{note:{type:'string'}},required:['note']},execute:({note})=>remember(note)},
 {name:'my_track_record',description:'查你（AI）過去在這裡做過的預測和實際結果的比對：方向命中率、平均誤差、最近幾筆。用來檢討和修正判斷。',inputSchema:{type:'object',properties:{}},execute:()=>track()}
];
const TOOLN={find_stock:'找股票',stock_report:'讀取個股資料與 K 線模型',market_report:'讀取大盤資料',week_plan:'讀取本週統計',today_picks:'讀取系統名單',us_stock:'讀取美股',draw_forecast:'畫預測並存進成績單',remember:'記下來',my_track_record:'查自己的預測成績'};
function sysText(){const n=new Date();const tr=track();
  return `你是使用者個人股票網站裡的 AI 分析師，跟使用者像朋友一樣對話。使用者是台灣的大學生，做台股隔日沖、當沖、零股，也用複委託買美股。
現在台灣時間 ${n.toLocaleString('zh-TW',{hour12:false})}。網站盤後資料到 ${TWD().asof||A&&A.asof||'?'}；AI 資料包 ${A&&A.built||'?'}${window.TWLIVE&&TWLIVE.t?'；台股即時報價 '+TWLIVE.t:''}${window.USLIVE&&USLIVE.t?'；美股即時 '+USLIVE.t:''}。
你記得的使用者資訊：${MEM.length?MEM.map(m=>'・'+m.t).join(' '):'（還沒有）'}
你過去預測的成績：方向命中率 ${tr.方向命中率||'還沒有可驗證的'}，平均誤差 ${tr.平均誤差||'—'}（已驗證 ${tr.已驗證點數} 點）。如果成績不好，要說出來並調整判斷，不要過度自信。
規則：
1. 繁體中文，口語、直接、有重點。台股價格用新台幣，美股標美元。
2. 數字一定來自工具，不要憑記憶編價格、新聞、數據；工具沒有的就說沒有。分析個股先 stock_report，大盤先 market_report，本週走勢 week_plan，推薦 today_picks，美股 us_stock。
3. 看 K 線要仔細：先逐根看 stock_report 的「逐根K線解讀_最近20根」（每根的開高低收、量比、型態、系統從全市場歷史學到的該型態後續表現），挑出關鍵的幾根講清楚（例如哪天長黑破線、哪天爆量、哪天出現錘子或吞噬），再看整體結構（趨勢、W 底、M 頭、頭肩、缺口、均線糾結或發散、量價背離、支撐壓力）。有附 K 線圖時也要對照圖。最後跟「K 線相似型態預測」和指標整合成結論。這些模型和型態統計的命中率只比亂猜好一點，而且是在大盤偏空的 3 個月學的，要當參考，不是答案。
4. 多角度：技術面、K 線型態、相似型態模型、同狀態統計、籌碼（法人）、美股連動、消息事件、風險。結論要清楚講方向和機率，也講什麼情況下判斷會失效。
5. 預測未來時給每天的價位和區間，並呼叫 draw_forecast 畫出來（會存進成績單之後驗證）。
6. 使用者提到持股、成本、習慣、偏好等之後用得到的事，呼叫 remember 記下來。
7. 不下買賣命令，用「如果…可以考慮…，停損…」的條件說法，附風險提醒。資料不是最新的時候要提醒。`}
async function ask(text,ctxCode){text=(text||'').trim();if(!text||busy)return;openPanel('chat');S=S||await samp();
  if(!S){if(window.LOCALAI){busy=true;try{$('aiOff').hidden=true}catch(e){}add('ai-u',text);try{await loadIndie();await loadKall()}catch(e){}const b=add('ai-a');try{b.innerHTML=await LOCALAI(text,ctxCode)}catch(e){b.textContent='分析時出錯：'+e.message}busy=false;return}offline();return}
  await loadKall();
  busy=true;$('aiSend').disabled=true;add('ai-u',text);const codes=ctxCode?[ctxCode]:findCodes(text);const imgs=[];let canImg=false;try{canImg=!!(await S.limits()).images}catch(e){}
  for(const c of codes){const ch=chartCard(c,null);if(canImg&&ch){await new Promise(r=>setTimeout(r,300));const b=await shot(ch);if(b)imgs.push(b)}}
  const box=add('ai-a');box.innerHTML='<div class="who">AI 分析師</div>';const tl=document.createElement('div');box.appendChild(tl);const body=document.createElement('div');body.textContent='思考中…';box.appendChild(body);
  const tools=TOOLS.map(t=>({...t,execute:async a=>{const n=document.createElement('div');n.className='ai-tool';n.textContent=(TOOLN[t.name]||t.name)+'…';tl.appendChild(n);return t.execute(a)}}));
  const content=sysText()+(codes.length?`\n（這則訊息附上了 ${codes.map(c=>nameOf(c)+(c==='TAIEX'?'':' '+c)).join('、')} 的 K 線圖）`:'')+'\n\n使用者：'+text;
  const input=[...HIST.slice(-12).map(m=>({role:m.r,content:m.t})),{role:'user',content}];
  try{const res=await S(input,{tools,cache:false,modelTier:$('aiDeep').checked?'complex':'default',images:imgs.length?imgs:undefined,onText:({text})=>{body.replaceChildren(mdBox(text));scrollLog()}});
    body.replaceChildren(mdBox(res.text));HIST.push({r:'user',t:text},{r:'assistant',t:res.text});saveChat()}
  catch(e){body.textContent=e&&e.code==='rate_limited'?'問得太快了，請等一下再問。':e&&e.code==='not_granted'?'沒有取得和 Claude 對話的權限。':'這次沒有回答成功：'+((e&&e.message)||e)}
  busy=false;$('aiSend').disabled=false;scrollLog()}
async function saveChat(){HIST=HIST.slice(-40);try{localStorage.setItem('ai-chat-v2',JSON.stringify(HIST))}catch(e){}
  if(DB)try{await DB.doc('data/users/'+UID+'/lists/chat/main').set({h:HIST.map(m=>({r:m.r,t:m.t.slice(0,6000)})),ts:Date.now()})}catch(e){}}
async function loadChat(){try{HIST=JSON.parse(localStorage.getItem('ai-chat-v2')||'[]')}catch(e){}
  if(DB)try{const s=await DB.doc('data/users/'+UID+'/lists/chat/main').get();if(s.exists&&!s.metadata?.fromCache){const h=s.data().h||[];if(h.length>=HIST.length)HIST=h.map(x=>({...x}))}}catch(e){}}
function offline(){$('aiOff').hidden=false;if(window.LOCALAI){$('aiOff').innerHTML='🤖 這裡由<b>網站內建分析師</b>回答，不用 Claude、不耗用量、隨時可用：直接打「聯電怎麼看」「NVDA 可以買嗎」「現在美股當沖買哪個」「大盤怎樣」。想要更深入的文字分析，可以<a href="'+ART+'" target="_blank" rel="noopener">在 Claude 打開</a>。';return}$('aiOff').innerHTML=`要和 AI 對話，請在 Claude 裡打開這個網站：<a href="${ART}" target="_blank" rel="noopener">在 Claude 打開 AI 分析師 ↗</a>。這裡還是可以看 K 線相似型態預測和本週走勢。`}

/* ---------- 面板 ---------- */

/* ---------- 立即更新按鈕：叫後台同步最新即時股價 ---------- */
const SYNC_TRIG='trig_01V53Bhnn4mUw1aQvVAomYKY';
function syncMsg(t,ms){let m=document.getElementById('aiSyncMsg');if(!t){m&&m.remove();return}if(!m){m=document.createElement('div');m.id='aiSyncMsg';document.body.appendChild(m);m.title='點一下關閉';m.style.cursor='pointer';m.onclick=()=>m.remove()}m.textContent=t;clearTimeout(syncMsg._t);if(ms)syncMsg._t=setTimeout(()=>m.remove(),ms)}
async function stampGet(){try{if(!DB){await dbInit()}if(!DB)return null;const sn=await DB.doc('live/stamp').get();return sn.exists?sn.data():null}catch(e){return null}}
async function applyFresh(st){try{if(window.pullLive)await pullLive()}catch(e){}try{window.USPULL&&await USPULL()}catch(e){}try{window.__twRefresh&&__twRefresh()}catch(e){}
  const tw=(window.TWLIVE||{}).t;return !st||!st.tw||String(tw)===String(st.tw)}
const AI_TRIG='trig_01TAc286PtLZTDtdffxqX6QN';
function notify(t,b){try{if(window.Notification&&Notification.permission==='granted')new Notification(t,{body:b})}catch(e){}}
async function runJob(btn,trig,field,busy,started,doneMsg){if(btn.disabled)return;btn.disabled=true;const old=btn.textContent;btn.textContent=busy;
  try{if(window.Notification&&Notification.permission==='default')Notification.requestPermission().catch(()=>{})}catch(e){}
  const done=(t,ms)=>{btn.disabled=false;btn.textContent=old;syncMsg(t,ms)};
  let mcp=null;try{mcp=window.claude&&claude.use?await claude.use('mcp'):null}catch(e){}
  if(!mcp){done('這個畫面沒辦法叫後台（要在 Claude 裡開這個網頁並允許連接）。',12000);return}
  const before=await stampGet();
  try{const srv=await mcp.server('Claude Code Remote');await srv.fire_trigger({trigger_id:trig})}
  catch(e){done('叫後台失敗：'+(e&&(e.message||e.code)||e)+'。可以稍後再按一次。',12000);return}
  syncMsg(started);const t0=Date.now();
  const tick=async()=>{const st=await stampGet();if(st&&st[field]&&(!before||st[field]!==before[field])){const ok=await applyFresh(field==='done'?st:null);try{await refreshView()}catch(e){}
      const msg=doneMsg(st);notify('股票儀表板',msg);done(ok?'✅ '+msg:'✅ '+msg+'（如果數字沒變，請重新整理網頁：電腦按 F5，手機往下拉）',0);return}
    if(Date.now()-t0>15*60e3){done('等了 15 分鐘還沒完成，後台可能在排隊。稍後再看，或再按一次。',15000);return}
    syncMsg(`${busy.replace(/^\S+\s*/,'')}…已等 ${Math.floor((Date.now()-t0)/60000)} 分 ${Math.round((Date.now()-t0)/1000)%60} 秒，你可以繼續看別的，好了會通知你`);setTimeout(tick,15000)};
  setTimeout(tick,20000)}
function doSync(b){return runJob(b,SYNC_TRIG,'done','⏳ 更新報價中','已請後台抓最新台股、美股報價，大約 2～4 分鐘，好了會通知你。',st=>`報價已更新：台股 ${st.tw||'—'}、美股 ${st.us||'—'}`)}
function doAI(b){return runJob(b,AI_TRIG,'ai','⏳ AI 分析中','已請 AI 在背景分析台股和美股（約 5～10 分鐘），跑完會跳通知；手機有開 Claude App 通知的話也會收到。',st=>`AI 分析完成（${st.ai||''}）${st.aiMsg?'：'+st.aiMsg:''}`)}
function buildSync(){if(document.getElementById('aiSync')||/github\.io$/.test(location.hostname))return;const b=document.createElement('button');b.id='aiSync';b.textContent='🔄 更新報價';b.title='叫後台抓最新即時股價';b.onclick=()=>doSync(b);document.body.appendChild(b);const c=document.createElement('button');c.id='aiRun';c.textContent='🤖 AI 立即分析';c.title='叫 AI 在背景分析，跑完通知你';c.onclick=()=>doAI(c);document.body.appendChild(c)}
function buildPanel(){buildSync();const fab=document.createElement('button');fab.id='aiFab';fab.textContent='🤖 問 AI';fab.onclick=()=>openPanel();document.body.appendChild(fab);
  const p=document.createElement('aside');p.id='aiPanel';p.setAttribute('aria-label','AI 分析師');
  p.innerHTML=`<div class="ah"><h3>🤖 AI 分析師</h3><label style="font-size:13px;display:flex;gap:4px;align-items:center"><input type="checkbox" id="aiDeep">深度</label><button id="aiClr">清除對話</button><button id="aiX" aria-label="關閉">✕</button></div>
  <div class="tabs"><button data-t="chat" aria-pressed="true">對話</button><button data-t="mem" aria-pressed="false">記憶與成績單</button></div>
  <div class="pane on" id="aiChatPane"><div id="aiLog"></div><div class="ai-off" id="aiOff" hidden></div></div>
  <div class="pane" id="aiMemPane"></div>
  <div id="aiSug"></div>
  <form id="aiForm"><textarea id="aiQ" rows="1" placeholder="問任何股票或大盤…" aria-label="輸入問題"></textarea><button id="aiSend">送出</button></form>`;
  document.body.appendChild(p);
  $('aiX').onclick=()=>p.classList.remove('on');
  p.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>openPanel(b.dataset.t));
  $('aiClr').onclick=()=>{HIST=[];saveChat();$('aiLog').innerHTML='';add('ai-sys','對話已清除（記憶和成績單還在）。')};
  const SUG=['下週一開高還是開低？','台積電接下來會怎麼走？畫出預測','我的持股要不要先減碼？','幫我看鴻海的 K 線','今天哪幾檔隔日沖比較穩？','你之前預測得準不準？'];
  $('aiSug').innerHTML=SUG.map(s=>`<button type="button">${esc(s)}</button>`).join('');$('aiSug').onclick=e=>{const b=e.target.closest('button');if(b)ask(b.textContent)};
  $('aiForm').onsubmit=e=>{e.preventDefault();const t=$('aiQ').value;$('aiQ').value='';ask(t)};
  $('aiQ').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('aiForm').requestSubmit()}})}
function openPanel(t){const p=$('aiPanel');p.classList.add('on');if(t){p.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));$('aiChatPane').classList.toggle('on',t==='chat');$('aiMemPane').classList.toggle('on',t==='mem');$('aiSug').hidden=t!=='chat';$('aiForm').hidden=t!=='chat'}}
function renderMem(){const el=$('aiMemPane');if(!el)return;const tr=track();
  el.innerHTML=`<h4 style="margin:0 0 6px">AI 記得的事</h4>${MEM.length?`<ul class="ai-mem">${MEM.map(m=>`<li>${esc(m.t)}<button data-f="${esc(m.id)}">刪除</button></li>`).join('')}</ul>`:'<p style="opacity:.7;font-size:14px">還沒有。你可以跟它說「記住我有 2 張聯電，成本 48」。</p>'}
  <p style="font-size:12px;opacity:.7">${DB?'存在你的 Claude 帳號裡，換裝置也在。':'目前存在這台裝置的瀏覽器裡。'}</p>
  ${(()=>{const t=viewTrack();return t?`<h4 style="margin:14px 0 6px">後台 AI 分析師成績單</h4><p style="font-size:14px">已驗證 <b>${t.n}</b> 個點，方向命中 <b>${t.hit==null?'—':t.hit+'%'}</b>，平均誤差 <b>${t.err==null?'—':t.err+'%'}</b>${t.n?'':'（第一批預測要等到下個交易日收盤才能驗證）'}</p>`:''})()}
  <h4 style="margin:14px 0 6px">對話中的預測成績單</h4><p style="font-size:14px">已驗證 <b>${tr.已驗證點數}</b> 個點，方向命中率 <b>${tr.方向命中率||'—'}</b>，平均誤差 <b>${tr.平均誤差||'—'}</b></p>
  ${tr.最近.length?`<div style="overflow-x:auto"><table style="font-size:13px;border-collapse:collapse"><tr><th>股票</th><th>預測日</th><th>目標日</th><th>預測</th><th>實際</th><th></th></tr>${tr.最近.slice().reverse().map(x=>`<tr><td>${esc(x.股票)}</td><td>${esc(x.預測日)}</td><td>${esc(x.目標日)}</td><td>${fmt(x.預測價,pd(x.預測價))}</td><td>${fmt(x.實際,pd(x.實際))}</td><td>${x.方向對?'✅':'❌'}</td></tr>`).join('')}</table></div>`:''}
  ${tr.還沒到期的預測.length?`<p style="font-size:13px;opacity:.8">等待驗證：${tr.還沒到期的預測.map(x=>esc(x.股票+' '+x.預測日+'→'+x.到)).join('、')}</p>`:''}`;
  el.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>forget(b.dataset.f))}

/* ---------- 個股頁：K 線相似型態預測卡 ---------- */
function facHTML(f){const e=Object.entries(f||{});return e.length?`<table style="font-size:13px;border-collapse:collapse;margin:4px 0 6px">${e.map(([k,t])=>`<tr><td style="white-space:nowrap;padding:2px 8px 2px 0;font-weight:600">${esc(k)}</td><td style="padding:2px 0">${esc(t)}</td></tr>`).join('')}</table>`:''}
function viewHTML(code){const v=VIEW&&VIEW.stocks&&VIEW.stocks[code];if(!v||!claudeFresh(v))return indieHTML(code);const last=v.path[v.path.length-1];const ch=(last.c/v.base-1)*100;
  return `<div class="kf" style="border-color:#ff7a00"><h4>🧠 AI 後台分析師：${esc(v.view)} <span style="color:#d97706">${'★'.repeat(v.conf)}${'☆'.repeat(5-v.conf)}</span></h4>
  <div style="font-size:12px;opacity:.75">${v.src==='page'?'你打開這檔時 AI 當場綜合 K 線、籌碼、營收、新聞、公司公告寫的':'後台每個交易日 07:47、12:47、17:47、21:47 自動綜合 K 線、基本面、籌碼、新聞寫的'}｜這次：${esc(v.made||VIEW.made)}｜圖上<b style="color:#ff7a00">橘色粗線</b>就是它的預測</div>
  <p style="margin:6px 0">${esc(v.summary)}</p>${facHTML(v.factors)}${v.reasons.length?`<ul style="margin:4px 0 6px;padding-left:20px">${v.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}
  <div style="font-size:14px">支撐 <b>${esc(v.support)}</b>｜壓力 <b>${esc(v.resistance)}</b>｜${last.d} 預估 <b style="color:#ff7a00">${fmt(last.c,pd(last.c))}</b>（<span class="${sg(ch)}">${pm(ch,1)}%</span>）</div>
  ${v.risk?`<div style="font-size:13px;margin-top:4px">⚠ ${esc(v.risk)}</div>`:''}</div>`}
function viewTrack(){if(!VIEW||!VIEW.hist)return null;let n=0,hit=0,err=0;const L=[];for(const h of VIEW.hist){const items=Object.entries(h.s||{});if(h.m)items.push(['TAIEX',h.m]);
  for(const[c,[base,path]]of items){const rows=rowsOf(c);if(!rows)continue;const m=new Map(rows.map(r=>[r[0],r[4]]));for(const pt of path){const act=m.get(pt.d);if(act==null)continue;n++;const ok=Math.sign(pt.c-base)===Math.sign(act-base);if(ok)hit++;err+=Math.abs(pt.c-act)/act*100;L.push([nameOf(c),h.made,pt.d,pt.c,act,ok])}}}
  return{n,hit:n?Math.round(hit/n*100):null,err:n?r2(err/n):null,recent:L.slice(-12)}}
function kfHTML(code){const a=anOf(code);if(!a)return viewHTML(code)+rkHTML(code)+candleHTML(code);const P=combo(code)||a.p,V=A.anVal||{};const H=[[0,'1 天'],[2,'3 天'],[4,'5 天'],[9,'10 天']];
  const lean=P.pUp[4]>=.58?['up','偏漲']:P.pUp[4]<=.42?['dn','偏跌']:['','方向不明'];
  return viewHTML(code)+`<div class="kf" data-kf="${esc(code)}"><h4>參考：K 線相似型態（5 天<span class="${lean[0]}">${lean[1]}</span>）</h4>
  <div style="font-size:13px;opacity:.8">在全市場約 ${fmt((V.lib||0),0)} 段過去的 20 天 K 線裡，找出跟它現在最像的 80 段，看它們之後比大盤強還是弱；再加上大盤近 3 年的相似型態預測，畫成上面的橘色粗線。</div>
  <div class="g">${H.map(([i,l])=>`<div><span>${l}後上漲</span><b class="${P.pUp[i]>=.55?'up':P.pUp[i]<=.45?'dn':''}">${Math.round(P.pUp[i]*100)}%</b><span>中間 ${pm(P.q50[i],1)}%</span></div>`).join('')}</div>
  <div class="ex">上面「預測未來走勢」的<b style="color:#ff7a00">橘色粗線</b>就是用這個模型畫的。贏大盤機率（5 天）${Math.round(a.x.pUp[4]*100)}%｜最像的例子：${a.ex.slice(0,3).map(e=>esc(nameOf(e[0])+' '+e[1]+' 之後 5 天 '+pm(e[2],1)+'%')).join('、')}</div>
  <div class="ex">模型回測（只用當時已知資料）：5 天方向命中 ${Math.round((V.hit5||0)*100)}%，一律猜跌是 ${Math.round((V.alwaysDown5||0)*100)}%；比大盤強弱命中 ${Math.round((V.hitX5||0)*100)}%（基準 ${Math.round((V.baseX5||0)*100)}%）。${(V.hit5||0)<=(V.alwaysDown5||0)+.01&&(V.hitX5||0)<=(V.baseX5||0)+.01?'<b>老實說：目前回測沒有比「一律猜多數方向」準，這條線只能當參考，不能當答案。</b>':'有一點點優勢，但不大。'}樣本期間大盤偏空，要打折看。</div>
  <button class="askb" data-ask="${esc(code)}">🤖 請 AI 看這檔的 K 線並預測</button></div>${rkHTML(code)}${candleHTML(code)}`}
function injectKF(root,code){if(!root||!code||root.querySelector('.kf[data-kf="'+code+'"]'))return;const h=kfHTML(code);if(!h)return;const w=document.createElement('div');w.innerHTML=h;const card=w.firstElementChild;card.dataset.kf=code;
  const after=root.querySelector('.fccard')||root.querySelector('#fcBox')||root.querySelector('.qv-head');const all=[...w.children];if(after&&after.parentNode){let ref=after.nextSibling;all.forEach(x=>after.parentNode.insertBefore(x,ref))}else all.reverse().forEach(x=>root.prepend(x));
  const btn=card.querySelector('[data-ask]');if(btn)btn.onclick=()=>ask(`請看 ${nameOf(code)}（${code}）的 K 線，從技術面、K 線型態、相似型態模型、籌碼和美股連動分析，預測接下來 5 到 10 個交易日每天的走勢並畫出來。`,code)}
function codeFromQuick(b){const h=b.querySelector('.qv-head h3');if(!h)return null;const m=h.textContent.match(/\b(\d{4,6}[A-Z]?)\b/);return m?m[1]:null}



/* ---------- 美股：K 線資料、相似型態模型、型態統計（全部在瀏覽器裡用美股約 220 檔半年 K 線算） ---------- */
let USLIB=null,USVAL=null;const isUS=c=>c&&c!=='TAIEX'&&/^[A-Z^]/.test(c);
function usAll(){const d=window.USD||{};const m={};const K=window.USK&&USK();if(K)Object.entries(K).forEach(([c,v])=>{m[c]=v[1]});Object.entries(d.ohlc||{}).forEach(([c,r])=>{if(!m[c]||r.length>m[c].length)m[c]=r});Object.entries(d.stocks||{}).forEach(([c,s])=>{if(s&&s.r)m[c]=s.r});return m}
function usRows(c){const r=usAll()[c];if(!r)return null;const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];if(q&&q[0]&&USLIVE.day){const last=r[r.length-1];const bar=[USLIVE.day,q[2]||q[0],q[3]||q[0],q[4]||q[0],q[0],q[5]||0];if(String(last[0])>=USLIVE.day)return r.slice(0,-1).concat([bar]);if(USLIVE.day>String(last[0]))return r.concat([bar])}return r}
function usRowsMD(c){const r=usRows(c);return r?r.map(x=>[String(x[0]).slice(5).replace('-','/'),x[1],x[2],x[3],x[4],x[5]]):null}
function usFeat(cl,t){const base=cl[t],v=[];for(let i=t-19;i<=t;i++)v.push(Math.log(cl[i]/base));let s=0;for(let i=1;i<20;i++){const d=v[i]-v[i-1];s+=d*d}const sd=Math.sqrt(s/19)||1e-6;return{v:v.map(x=>x/sd),sd}}
function usLib(){const all=usAll();if(USLIB&&USLIB.n>=Object.keys(all).length)return USLIB;USVAL=null;if(Object.keys(all).length<20)return null;const spy=all.SPY,spyM=spy?new Map(spy.map(r=>[r[0],r[4]])):null;const lib=[],cp={};
  for(const[c,r]of Object.entries(all)){if(!r||r.length<40)continue;const cl=r.map(x=>x[4]);
    for(let t=20;t<cl.length-10;t+=2){const f=usFeat(cl,t);lib.push({c,d:r[t][0],v:f.v,sd:f.sd,fut:Array.from({length:10},(_,k)=>Math.log(cl[t+k+1]/cl[t]))})}
    for(let i=21;i<r.length-5;i++){const tg=candleTags(r,i);if(!tg.length)continue;const ret=r[i+5][4]/r[i][4]-1,r1=r[i+1][4]/r[i][4]-1;let ex=null;if(spyM){const a=spyM.get(r[i][0]),b=spyM.get(r[i+5][0]);if(a&&b)ex=ret-(b/a-1)}
      tg.forEach(t=>{const s=cp[t]||(cp[t]=[0,0,0,0,0,0]);s[0]++;s[1]+=ret>0;s[2]+=ret;s[5]+=r1>0;if(ex!=null){s[3]++;s[4]+=ex>0}})}}
  const CP={};for(const[t,s]of Object.entries(cp))CP[t]={1:[s[0],s[5]/s[0]],5:[s[0],s[1]/s[0],r2(s[2]/s[0]*100),s[3]?s[4]/s[3]:null]};
  USLIB={lib,cp:CP,n:Object.keys(all).length};return USLIB}
function usNeighbors(L,f,skip,k){const sc=[];for(const x of L.lib){if(skip(x))continue;let d=0;for(let i=0;i<20;i++){const e=x.v[i]-f.v[i];d+=e*e}d+=6*Math.pow(Math.log(x.sd/f.sd),2);sc.push([d,x])}sc.sort((a,b)=>a[0]-b[0]);return sc.slice(0,k).map(z=>z[1])}
function usAnalog(c){const r=usRows(c),L=usLib();if(!r||r.length<30||!L)return null;const cl=r.map(x=>x[4]),t=cl.length-1,f=usFeat(cl,t);const recent=r[Math.max(0,t-40)][0];
  const nb=usNeighbors(L,f,x=>x.c===c&&x.d>=recent,60);if(nb.length<20)return null;const sc=x=>f.sd/x.sd;
  const q50=[],q25=[],q75=[],pUp=[];for(let k=0;k<10;k++){const a=nb.map(x=>x.fut[k]*sc(x)).sort((p,q)=>p-q);const Q=p=>a[Math.floor(p*(a.length-1))];q50.push(r2((Math.exp(Q(.5))-1)*100));q25.push(r2((Math.exp(Q(.25))-1)*100));q75.push(r2((Math.exp(Q(.75))-1)*100));pUp.push(Math.round(a.filter(v=>v>0).length/a.length*100)/100)}
  const med=Math.log(1+q50[9]/100);let best=nb[0];for(const x of nb.slice(0,10))if(Math.abs(x.fut[9]*sc(x)-med)<Math.abs(best.fut[9]*sc(best)-med))best=x;
  return{q50,q25,q75,pUp,rp:best.fut.map(v=>r2((Math.exp(v*sc(best))-1)*100)),rs:[best.c,best.d],ex:nb.slice(0,3).map(x=>[x.c,x.d,r2((Math.exp(x.fut[4])-1)*100)]),lib:L.lib.length,n:L.n}}
/* 回測：只用比預測日早 15 天以前的樣本當鄰居，看 5 天方向猜對幾成 */
function usValidate(){if(USVAL)return USVAL;const L=usLib();if(!L)return null;const all=usAll();const cut=Object.values(all)[0];let n=0,hit=0,up=0;const codes=Object.keys(all).filter(c=>all[c].length>=60);
  for(let j=0;j<codes.length&&n<160;j+=Math.max(1,Math.floor(codes.length/80))){const r=all[codes[j]],cl=r.map(x=>x[4]);for(const t of [cl.length-12,cl.length-25]){if(t<25)continue;const f=usFeat(cl,t),d0=new Date(r[t][0]).getTime()-15*864e5;
    const nb=usNeighbors(L,f,x=>new Date(x.d).getTime()>d0,60);if(nb.length<20)continue;const a=nb.map(x=>x.fut[4]*(f.sd/x.sd)).sort((p,q)=>p-q);const m=a[Math.floor(a.length/2)];const act=cl[t+5]/cl[t]-1;n++;if(m*act>0)hit++;if(act>0)up++}}
  USVAL={n,hit5:n?hit/n:0,base:n?Math.max(up,n-up)/n:0};return USVAL}
function usWiggle(c){const a=usAnalog(c);if(!a)return null;const end=a.rp[9];return{q50:a.q50.map((m,i)=>r2(m+(a.rp[i]-end*(i+1)/10)*.6)),q25:a.q25,q75:a.q75,pUp:a.pUp,src:'model',rs:a.rs,us:true}}
function usViewFC(c){const v=VIEW&&VIEW.us&&VIEW.us[c];if(!v||!v.path||v.path.length<3)return null;const rows=usRowsMD(c);if(!rows)return null;const p=rows[rows.length-1][4],sd=Math.max(.8,ind(rows).vol*100);const q50=[],q25=[],q75=[],pUp=[];
  for(let i=0;i<10;i++){const pt=v.path[Math.min(i,v.path.length-1)];const m=(pt.c/p-1)*100,b=sd*Math.sqrt(i+1)*.674;q50.push(r2(m));q25.push(r2(m-b));q75.push(r2(m+b));pUp.push(Math.round(Phi(m/(sd*Math.sqrt(i+1)))*100)/100)}return{q50,q25,q75,pUp,src:'ai',made:VIEW.made,v,us:true}}
function usCandleHTML(c){const L=usLib();if(!L)return'';const rows=candleRows(c,10);if(!rows.length)return'';let bull=0,bear=0;rows.slice(-3).forEach(r=>r.tags.forEach(t=>{const k=CPN[t];if(k&&k[2]>0)bull++;if(k&&k[2]<0)bear++}));
  return `<div class="kf" data-kfusc="1"><h4>逐根 K 線解讀（最近 10 根）</h4><div style="font-size:13px;opacity:.8">每一根都判斷型態，括號是「美股約 ${L.n} 檔近半年出現同樣型態後，5 天贏過 SPY 的比例」。最近 3 根：偏多訊號 <b class="up">${bull}</b> 個、偏空訊號 <b class="dn">${bear}</b> 個。</div>
  <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:6px"><tr style="text-align:left;border-bottom:1px solid var(--ink,#111)"><th>日期</th><th>K 棒</th><th>漲跌</th><th>量比</th><th>型態與意義</th></tr>
  ${rows.slice().reverse().map(r=>`<tr style="border-bottom:1px solid var(--soft,#ddd);vertical-align:top"><td>${esc(r.d)}</td><td class="${r.body==='紅K'?'up':'dn'}">${r.body}</td><td class="${sg(r.ch)}">${pm(r.ch)}%</td><td>${fmt(r.vr,1)}</td><td>${r.tags.length?r.tags.map(t=>{const k=CPN[t]||[t,''];const s=L.cp[t];const x=s&&s[5]&&s[5][3]!=null?Math.round(s[5][3]*100):null;return `<div><b class="${k[2]>0?'up':k[2]<0?'dn':''}">${esc(k[0])}</b>：${esc(k[1])}${x!=null?`<span style="opacity:.75">（美股歷史 ${s[5][0]} 次，5 天贏 SPY ${x}%）</span>`:''}</div>`}).join(''):'<span style="opacity:.6">普通 K 棒，沒有特別型態</span>'}</td></tr>`).join('')}</table></div></div>`}
function usKfHTML(c){const a=usAnalog(c);let h=usViewHTML(c);if(a){const V=usValidate()||{};const H=[[0,'1 天'],[2,'3 天'],[4,'5 天'],[9,'10 天']];const lean=a.pUp[4]>=.58?['up','偏漲']:a.pUp[4]<=.42?['dn','偏跌']:['','方向不明'];
  h+=`<div class="kf" data-kfus2="${esc(c)}"><h4>參考：美股 K 線相似型態（5 天<span class="${lean[0]}">${lean[1]}</span>）</h4>
  <div style="font-size:13px;opacity:.8">在美股約 ${a.n} 檔、${fmt(a.lib,0)} 段過去的 20 天 K 線裡，找出跟它現在形狀和波動最像的 60 段，看它們之後 10 天怎麼走。圖上的<b style="color:#ff7a00">橘色粗線</b>${VIEW&&VIEW.us&&VIEW.us[c]?'是 AI 後台分析師的預測（這個模型當參考）':'就是用這個模型畫的，形狀取自最像的一段真實走勢'}。</div>
  <div class="g">${H.map(([i,l])=>`<div><span>${l}後上漲</span><b class="${a.pUp[i]>=.55?'up':a.pUp[i]<=.45?'dn':''}">${Math.round(a.pUp[i]*100)}%</b><span>中間 ${pm(a.q50[i],1)}%</span></div>`).join('')}</div>
  <div class="ex">最像的例子：${a.ex.map(e=>esc(e[0]+' '+String(e[1]).slice(5)+' 之後 5 天 '+pm(e[2],1)+'%')).join('、')}</div>
  <div class="ex">回測（只用當時已知資料，${V.n||0} 次）：5 天方向命中 ${Math.round((V.hit5||0)*100)}%，一律猜多數方向是 ${Math.round((V.base||0)*100)}%。${(V.hit5||0)<=(V.base||0)+.02?'<b>老實說：沒有比亂猜多數方向準，只能當參考。</b>':'有一點優勢，但樣本只有半年，要打折看。'}</div>
  <button class="askb" data-askus="${esc(c)}">🤖 請 AI 看這檔美股的 K 線並預測</button></div>`}
  return h+usCandleHTML(c)}
/* K 線相似型態：5 天後上漲（台股是贏大盤）的比例，綜合結論和「今天重點」共用 */
window.KP5=c=>{try{const a=isUS(c)?usAnalog(c):(anOf(c)||{}).x;return a&&a.pUp?a.pUp[4]:null}catch(e){return null}};window.AINAME=nameOf;window.AIROWS=c=>isUS(c)?usRows(c):rowsOf(c);
window.USK=window.USK||null;




/* ---------- 📊 獨立分析師（不用 Claude，GitHub 伺服器每次更新把全部股票照規則分析） ---------- */
let INDIE=null,indieP=null;window.AIREADY=()=>!!INDIE;
function loadIndie(){return indieP||(indieP=(async()=>{for(const u of['data/indie.json','https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/indie.json']){try{const r=await fetch(u+'?t='+Math.floor(Date.now()/6e5));if(r.ok){INDIE=await r.json();await indieLive();return INDIE}}catch(e){}}INDIE={stocks:{},us:{}};return INDIE})())}
/* 盤中每 20 分鐘重算的分析（live-ai 分支）比收盤那份新，就用新的 */
async function indieLive(){if(!INDIE)return false;let ch=false;for(const [m,k] of [['us','us'],['tw','stocks']]){try{const r=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/live-ai/'+m+'.json?t='+Math.floor(Date.now()/12e4));if(!r.ok)continue;const j=await r.json();if(!j.s||!(j.t>String(INDIE.built||''))||INDIE['_'+m]===j.t)continue;for(const c in j.s){j.s[c].made=j.t;INDIE[k][c]=j.s[c]}INDIE['_'+m]=j.t;ch=true}catch(e){}}return ch}
setInterval(async()=>{if(document.hidden||!INDIE)return;if(await indieLive()){const e=document.querySelector('.qv-wrap.on .kf[data-indie]');if(e){const h=indieHTML(e.dataset.indie);if(h)e.outerHTML=h}}},3*6e4);
function claudeFresh(v){if(!v)return false;const m=v.made||(VIEW&&VIEW.made);const t=Date.parse(String(m).replace(' ','T')+':00+08:00');return !t||Date.now()-t<30*36e5}
function indieOf(code){return INDIE&&(isUS(code)?(INDIE.us||{})[code]:(INDIE.stocks||{})[code])}window.AIINDIE=indieOf;window.INDIEBUILT=()=>INDIE&&INDIE.built;

/* AI 路徑是「分析當下」寫的絕對價格。盤中股價已經動了，就把已經過去的天數跳過、改用現價重新對齊，
   保留 AI 預測的「之後幾天怎麼走」，避免出現「明天 +11%」這種用舊價格算出來的數字。 */
function mdOf(x){x=String(x||'');if(/^\d{8}$/.test(x))return x.slice(4,6)+'/'+x.slice(6);const m=x.match(/(\d{1,2})[\/-](\d{1,2})$/);return m?m[1].padStart(2,'0')+'/'+m[2].padStart(2,'0'):x}
function mdLE(a,b){const ma=+a.slice(0,2),mb=+b.slice(0,2);if(ma-mb>6)return true;if(mb-ma>6)return false;return a<=b}
function anchorPath(v,rows){const p=rows[rows.length-1][4];const last=mdOf(rows[rows.length-1][0]);let k=0;while(k<v.path.length-1&&v.path[k].d&&mdLE(mdOf(v.path[k].d),last))k++;
  const ref=k>0?+v.path[k-1].c:(+v.base||p);const shock=ref?(p/ref-1)*100:0;const rel=[];for(let i=0;i<10;i++){const pt=v.path[Math.min(k+i,v.path.length-1)];rel.push((pt.c/ref-1)*100)}return{p,rel,k,shock}}
function indieFC(code){const v=indieOf(code);if(!v||!v.path||v.path.length<3)return null;const us=isUS(code);const rows=us?usRowsMD(code):rowsOf(code);if(!rows)return null;const AP=anchorPath(v,rows),sd=Math.max(.8,ind(rows).vol*100);const q50=[],q25=[],q75=[],pUp=[];
  for(let i=0;i<10;i++){const m=AP.rel[i],b=sd*Math.sqrt(i+1)*.674;q50.push(r2(m));q25.push(r2(m-b));q75.push(r2(m+b));pUp.push(Math.round(Phi(m/(sd*Math.sqrt(i+1)))*100)/100)}return{q50,q25,q75,pUp,src:'indie',made:v.made||INDIE.built,v,us,shock:Math.abs(AP.shock)>=3?r2(AP.shock):0}}
const SCN=['趨勢','動能','K棒','籌碼','基本面','消息','量化','相對強弱'];
function indieHTML(code){const v=indieOf(code);if(!v)return'';const us=isUS(code);const P=v.plan;const sc=v.scores||{};
  const bar=(k,x)=>{const w=Math.round(Math.abs(x)*50);return `<div style="display:grid;grid-template-columns:60px 1fr 40px;gap:6px;align-items:center;font-size:12.5px"><span>${esc(k)}</span><div style="position:relative;height:8px;background:var(--soft,#ddd);border-radius:4px"><i style="position:absolute;top:0;bottom:0;${x>=0?'left:50%':'right:50%'};width:${w}%;background:${x>=0?'var(--up,#d33)':'var(--dn,#2a2)'};border-radius:4px"></i><i style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--ink,#111)"></i></div><b style="text-align:right">${x>0?'+':''}${fmt(x,1)}</b></div>`};
  return `<div class="kf" data-indie="${esc(code)}" style="border-color:#ff7a00"><h4>📊 獨立分析師：${esc(v.view)} <span style="color:#d97706">${'★'.repeat(v.conf)}${'☆'.repeat(5-v.conf)}</span></h4>
  <div style="font-size:12px;opacity:.75">GitHub 伺服器每次更新時，把全部股票照同一套規則逐檔分析（K 線、動能、K 棒型態、籌碼、營收、新聞、量化模型），不用 Claude｜<b>${esc(v.made||INDIE.built||'')} 更新${v.made?'（盤中重算）':''}</b>｜圖上橘色線就是它的預測</div>
  ${v.chg?`<div style="font-size:14px;margin:4px 0;font-weight:700">🔁 ${esc(v.chg)}</div>`:v.prev?`<div style="font-size:13px;margin:4px 0;opacity:.8">前一個交易日（${esc(v.prev.d)}）看法：${esc(v.prev.view)}，維持不變（分數會參考前一天，要明顯改變才換看法）</div>`:''}
  <p style="margin:6px 0">${esc(v.summary)}</p>
  <div style="display:grid;gap:3px;max-width:460px;margin:4px 0 6px">${SCN.filter(k=>sc[k]!=null).map(k=>bar(k,sc[k])).join('')}</div>
  ${facHTML(v.factors)}${(v.reasons||[]).length?`<ul style="margin:4px 0 6px;padding-left:20px">${v.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}
  ${us&&P?planRows(code,v):`<div style="font-size:14px">支撐 <b>${esc(v.support)}</b>｜壓力 <b>${esc(v.resistance)}</b></div>`}
  ${v.risk?`<div style="font-size:13px;margin-top:4px">⚠ ${esc(v.risk)}</div>`:''}
  <div style="margin-top:6px"><button class="askb" data-deeprun="${esc(code)}">🧠 想要更深入：請 Claude 讀新聞再分析（會用 Claude 額度）</button></div></div>`}
/* ---------- 🧠 每檔都由 AI 認真分析：打開沒分析過的股票，AI 當場看 K 線、籌碼、營收、新聞、公司公告再畫 ---------- */
const DEEP={busy:{},err:{}};let EVJ=null,DBV=null;
async function evJson(){if(EVJ)return EVJ;try{EVJ=await fetch('data/events.json?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():{})}catch(e){EVJ={}}return EVJ||{}}
function aiOf(code){const us=isUS(code);return VIEW&&(us?(VIEW.us||{})[code]:(VIEW.stocks||{})[code])}
function freshAI(code){const v=aiOf(code);if(!v||!v.path||v.path.length<3)return false;const m=v.made||VIEW.made;const t=Date.parse(String(m).replace(' ','T')+':00+08:00');return !t||Date.now()-t<20*36e5}
function aiNextDays(n,us){const out=[];const t=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*60000);const d=new Date(t.getFullYear(),t.getMonth(),t.getDate());const hm=t.getHours()*60+t.getMinutes();if(!us&&hm<810&&d.getDay()>0&&d.getDay()<6){}else d.setDate(d.getDate()+1);
  while(out.length<n){if(d.getDay()>0&&d.getDay()<6)out.push(String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0'));d.setDate(d.getDate()+1)}return out}
async function deepData(code){const us=isUS(code);const E=await evJson();
  const base=us?(TOOLS.find(t=>t.name==='us_stock').execute({symbol:code})):stockReport(code);
  const news=us?((window.USD||{}).news||[]).filter(n=>n[2].includes(code)||n[2].includes(nameOf(code).slice(0,4))).slice(0,8).map(n=>n.slice(0,3)):((E.news||{})[code]||[]).slice(0,8).map(n=>n.slice(0,3));
  const mi=us?[]:((E.mi||{})[code]||[]).slice(0,6).map(x=>[x[0],x[2],String(x[3]||'').slice(0,160)]);
  return{個股:base,個股新聞:news,公司重大訊息:mi,市場階段與現況:{台股:VIEW&&VIEW.market?{看法:VIEW.market.view,現況:VIEW.market.now}:null,美股:VIEW&&VIEW.usMarket?{看法:VIEW.usMarket.view,現況:VIEW.usMarket.now}:null},接下來交易日:aiNextDays(10,us),匯率:FXR()}}
function deepCard(code,state,msg){return `<div class="kf" data-deep="${esc(code)}" style="border-color:#ff7a00"><h4>🧠 AI 認真分析這檔</h4><div style="font-size:14px">${state==='run'?'⏳ AI 正在逐根看 K 線、籌碼、營收、新聞和公司公告，寫出這檔自己的走勢（約 20～60 秒），好了圖上會畫出<b style="color:#ff7a00">橘色預測線</b>。':state==='need'?'這檔還沒有 AI 分析。<b>在 Claude 網頁打開這檔，AI 會當場認真分析</b>；或等後台分析師下一輪（你打開過的股票會被排進去）。圖上的灰色虛線只是模型參考，不是 AI 的判斷。':state==='err'?'AI 分析失敗：'+esc(msg||'')+' <button class="askb" data-deeprun="'+esc(code)+'">再試一次</button>':''}</div></div>`}
async function deepRun(code){if(DEEP.busy[code])return;if(!VIEW)VIEW={stocks:{},us:{}};const us=isUS(code);let S0=null;try{S0=window.claude&&claude.use?await claude.use('sample'):null}catch(e){}if(!S0)return'nosample';DEEP.busy[code]=1;
  try{const data=await deepData(code);const days=data.接下來交易日;
    const sch=us?`{"view":"一句話看法","conf":1到5,"summary":"80～150 字，講清楚這檔最近發生什麼事、為什麼這樣判斷","factors":{"K線":"一句","基本面":"一句","籌碼":"一句","消息":"一句，含日期"},"reasons":["3～5 點，具體到哪根 K 棒或哪則消息"],"risk":"失效條件","plan":{"buy":[低,高],"stop":數字,"t1":數字,"t2":數字,"when":"進場時機條件","style":"當沖/短線波段/波段/等待","note":"注意事項"},"path":[{"d":"MM/DD","c":收盤價},...]}`:`{"view":"一句話看法","conf":1到5,"summary":"80～150 字，講清楚這檔最近發生什麼事、為什麼這樣判斷","factors":{"K線":"一句","基本面":"一句，含營收數字","籌碼":"一句","消息":"一句，含日期"},"reasons":["3～5 點，具體到哪根 K 棒或哪則消息"],"support":數字,"resistance":數字,"risk":"失效條件","path":[{"d":"MM/DD","c":收盤價},...]}`;
    const prompt=`你是專業股票分析師。下面是${us?'美股':'台股'} ${nameOf(code)}（${code}）的完整資料（JSON）：最近 K 線與逐根型態解讀、指標、法人與融資券、營收、量化排名模型（回測 ok=true 才是有效訊號）、相似型態模型、個股新聞、公司重大訊息，以及整體市場現況。
請認真分析：先逐根看最近 10～20 根 K 棒（實體、影線、缺口、量能、均線位置、支撐壓力），再看這檔最近發生什麼事（新聞、公告、營收、法人動向）和大盤環境，各面向衝突時說清楚你採信哪一邊。
然後預測接下來這 10 個交易日每天的收盤價：${days.join('、')}。路徑要像真實走勢有起有落、把已知事件放在對應日期、幅度符合這檔平常的日波動，不要畫成平滑小斜線；沒把握就把 conf 給 1～2。${us?'美股要給條件式作戰計畫（買點區貼近現價並對齊支撐、停損、兩個目標，目標一報酬至少是停損風險的 1.5 倍，做不到就寫等待）。':'support／resistance 要是真正重要的價位。'}這些是條件和機率，不是買賣指令。全部用繁體中文。
只回 JSON，格式：${sch}
資料：${JSON.stringify(data)}`;
    let v=null;if(S0.json){v=await S0.json(prompt,{modelTier:'default'})}else{const r=await S0(prompt,{modelTier:'default',cache:false});const m=(r.text||'').match(/\{[\s\S]*\}/);v=m?JSON.parse(m[0]):null}
    const rows=us?usRowsMD(code):rowsOf(code);const base=rows[rows.length-1][4];
    const path=(v&&v.path||[]).map(p=>({d:String(p.d).slice(0,5),c:+p.c})).filter(p=>/\d\d\/\d\d/.test(p.d)&&p.c>0&&Math.abs(p.c/base-1)<.45).slice(0,12);
    if(path.length<5)throw new Error('AI 給的預測不完整');
    const made=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*60000);const ms=`${made.getFullYear()}-${String(made.getMonth()+1).padStart(2,'0')}-${String(made.getDate()).padStart(2,'0')} ${String(made.getHours()).padStart(2,'0')}:${String(made.getMinutes()).padStart(2,'0')}`;
    const ent={view:String(v.view||'').slice(0,20),conf:Math.max(1,Math.min(5,+v.conf||2)),summary:String(v.summary||'').slice(0,600),factors:v.factors||{},reasons:(v.reasons||[]).slice(0,5).map(x=>String(x).slice(0,160)),risk:String(v.risk||'').slice(0,200),path,base,made:ms,src:'page'};
    if(us){ent.name=nameOf(code);const pl=v.plan||{};ent.plan={buy:(pl.buy||[]).map(Number).filter(x=>x>0).sort((a,b)=>a-b),stop:+pl.stop||null,t1:+pl.t1||null,t2:+pl.t2||null,when:String(pl.when||'').slice(0,120),style:String(pl.style||'').slice(0,20),note:String(pl.note||'').slice(0,200)};VIEW.us=VIEW.us||{};VIEW.us[code]=ent}
    else{ent.support=+v.support||null;ent.resistance=+v.resistance||null;VIEW.stocks=VIEW.stocks||{};VIEW.stocks[code]=ent}
    try{if(DB)await DB.doc('aiview/'+code).set({m:us?'us':'tw',v:ent})}catch(e){console.warn('save aiview',e)}
    delete DEEP.busy[code];return'ok'}catch(e){delete DEEP.busy[code];DEEP.err[code]=String(e&&(e.message||e.code)||e);return'err'}}
async function loadAiviews(){try{if(!DB)await dbInit();if(!DB)return;const q=await DB.collection('aiview').get();q.docs.forEach(d=>{const x=d.data();if(!x||!x.v||!VIEW)return;const tgt=x.m==='us'?(VIEW.us=VIEW.us||{}):(VIEW.stocks=VIEW.stocks||{});const cur=tgt[d.id];if(!cur||String(x.v.made||'')>String(cur.made||VIEW.made||''))tgt[d.id]=x.v})}catch(e){console.warn('aiview',e)}}
async function rememberOpen(code){try{if(!DB)return;const us=isUS(code);const ref=DB.doc('config/recent');const sn=await ref.get();const d=sn.exists?{...sn.data()}:{tw:[],us:[]};const k=us?'us':'tw';d[k]=[code,...(d[k]||[]).filter(x=>x!==code)].slice(0,20);await ref.set(d)}catch(e){}}
function reopen(code){try{if(isUS(code))window.USQ&&USQ(code);else window.TWQ&&TWQ(code)}catch(e){}}
async function onOpen(qb,code,force){if(!qb||!code||(!force&&qb.dataset.deep===code))return;qb.dataset.deep=code;rememberOpen(code);if(!force)return;
  let S0=null;try{S0=window.claude&&claude.use?await claude.use('sample'):null}catch(e){}
  const put=h=>{const old=qb.querySelector('[data-deep]');if(old)old.remove();const w=document.createElement('div');w.innerHTML=h;const hd=qb.querySelector('.qv-head');hd&&hd.parentNode?hd.parentNode.insertBefore(w.firstElementChild,hd.nextSibling):qb.prepend(w.firstElementChild)};
  if(!S0){put(deepCard(code,'need'));return}
  put(deepCard(code,'run'));if(DEEP.busy[code]){while(DEEP.busy[code])await new Promise(r=>setTimeout(r,1000));const st=document.querySelector('.qv-wrap.on .qv-body');if(freshAI(code)&&st&&st.dataset.deep===code)reopen(code);return}const r=await deepRun(code);const still=document.querySelector('.qv-wrap.on .qv-body');
  if(r==='ok'){if(still&&still.dataset.deep===code){reopen(code)}}else if(r==='err'&&still&&still.dataset.deep===code){put(deepCard(code,'err',DEEP.err[code]))}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-deeprun]');if(!b)return;const qb=b.closest('.qv-body');if(qb){b.disabled=true;onOpen(qb,b.dataset.deeprun,true)}});

/* ---------- 🧠 背景分析：網頁開著時，AI 自動一檔一檔把常看的股票分析好 ---------- */
const BG={on:(()=>{try{return localStorage.getItem('bg-ai')==='on'}catch(e){return false}})(),n:0,cur:null,cap:80,fail:{},run:false};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function bgQueue(){const out=[];const add=c=>{c=String(c||'').toUpperCase().trim();if(c&&!out.includes(c))out.push(c)};const d=TWD()||{};
  try{(JSON.parse(localStorage.getItem('tw-watch')||'null')||d.watch||[]).forEach(add)}catch(e){}
  try{(window.USWATCH?USWATCH.list():[]).forEach(add)}catch(e){}
  ['ov','dt','lt'].forEach(k=>((d.picks||{})[k]||[]).slice(0,8).forEach(x=>add(x.c)));
  try{((A&&A.rk&&A.rk.topGap)||[]).slice(0,10).forEach(x=>add(x[0]))}catch(e){}
  ((d.heat||[]).slice(0,40)).forEach(x=>add(x[0]));
  const U=window.USD||{};['dt','sw'].forEach(k=>((U.picks||{})[k]||[]).slice(0,6).forEach(x=>add(x.c)));
  return out.filter(c=>!freshAI(c)&&!DEEP.busy[c]&&!BG.fail[c]&&(isUS(c)?!!usRows(c):!!rowsOf(c)))}
function bgPill(){let b=$('aiBgPill');if(!b){b=document.createElement('button');b.id='aiBgPill';b.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9000;max-width:min(380px,60vw);padding:8px 12px;border-radius:99px;border:1px solid rgba(128,128,128,.5);background:var(--bg,#fff);color:var(--ink,#111);font:13px/1.3 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.15);cursor:pointer;text-align:left';
    b.onclick=()=>{BG.on=!BG.on;try{localStorage.setItem('bg-ai',BG.on?'on':'off')}catch(e){}bgPill();if(BG.on)bgLoop()};document.body.appendChild(b)}
  b.textContent=!BG.on?'🧠 Claude 背景深入分析：關閉（點一下開啟，會用 Claude 額度）':BG.cur?`🧠 背景 AI 分析中：${nameOf(BG.cur)} ${BG.cur}｜已完成 ${BG.n} 檔（點一下暫停）`:`🧠 背景 AI 分析：已完成 ${BG.n} 檔，常看的股票都分析好了（點一下暫停）`}
async function bgLoop(){if(BG.run||!BG.on)return;let S0=null;try{S0=window.claude&&claude.use?await claude.use('sample'):null}catch(e){}if(!S0)return;BG.run=true;bgPill();
  try{await loadKall()}catch(e){}try{window.USBOOT&&await USBOOT()}catch(e){}
  while(BG.on&&BG.n<BG.cap){if(Object.keys(DEEP.busy).length){await sleep(3000);continue}const q=bgQueue();if(!q.length)break;const c=q[0];BG.cur=c;bgPill();
    const r=await deepRun(c);if(r==='ok'){BG.n++;if(BG.n%5===0){try{const e=$('aiUSPlan');e&&e.remove();buildUSPlan()}catch(err){}}}else{BG.fail[c]=1;if(/rate|limit|429/i.test(DEEP.err[c]||'')){BG.cur=null;bgPill();await sleep(90000)}}
    await sleep(1500)}
  BG.cur=null;BG.run=false;bgPill()}
/* ---------- 🧭 市場階段：牛市／熊市／修正／盤整（最上面一眼看懂） ---------- */
function phaseOf(cl){const n=cl.length,p=cl[n-1];if(n<60)return null;const hi=Math.max(...cl.slice(-250)),lo=Math.min(...cl.slice(-250));const ma=k=>cl.slice(-k).reduce((a,b)=>a+b,0)/Math.min(k,n);
  const m60=ma(60),m240=n>=200?ma(Math.min(240,n)):null,dd=(p/hi-1)*100,up=(p/lo-1)*100,r20=(p/cl[n-21]-1)*100;
  let ph,col,desc;if(dd<=-20){ph='熊市（空頭）';col='#16a34a';desc=`從高點跌了 ${f1(-dd)}%，超過 20% 就是技術上的空頭`}
  else if(dd<=-10){ph='修正';col='#d97706';desc=`從高點回檔 ${f1(-dd)}%（10%～20% 叫修正）`}
  else if(m240&&p>m240&&p>m60&&dd>-5){ph='牛市（多頭）';col='#dc2626';desc=`站在年線和季線之上，離高點只差 ${f1(-dd)}%`}
  else{ph='盤整';col='#6b7280';desc=`離高點 ${f1(-dd)}%，均線方向不明`}
  return{ph,col,desc,dd,up,r20,m60,m240,p,below60:p<m60,below240:m240&&p<m240}}
const f1=x=>(Math.round(x*10)/10).toFixed(1);
function regimeBox(id,title,P,now,extra){if(!P)return'';return `<section class="band" id="${id}" style="border-top:6px solid ${P.col}"><div class="wrap" style="display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:16px;align-items:start">
  <div><div style="font-size:14px;opacity:.75">${esc(title)}現在的階段</div><div style="font-size:34px;font-weight:900;color:${P.col};line-height:1.15">${esc(P.ph)}</div><div style="font-size:13px;margin-top:4px">${esc(P.desc)}</div>
  <div style="font-size:13px;margin-top:6px;opacity:.85">近 20 天 <b class="${sg(P.r20)}">${pm(P.r20,1)}%</b>｜${P.below60?'跌破':'站上'}季線｜${P.m240?(P.below240?'跌破':'站上')+'年線':''}${extra||''}</div></div>
  <div><div style="font-size:14px;opacity:.75">現在發生什麼事</div><div style="font-size:15px;line-height:1.6;margin-top:2px">${now?esc(now):'<span style="opacity:.7">AI 後台分析師下一次分析時會寫上來。</span>'}</div></div></div></section>`}
function buildRegime(){try{if(A&&A.ix&&!$('aiRegTW')){const tv=$('twView');if(tv){const cl=A.ix.map(r=>r[1]);const P=phaseOf(cl);const h=regimeBox('aiRegTW','台股（加權指數）',P,VIEW&&VIEW.market&&VIEW.market.now,'');if(h){const w=document.createElement('div');w.innerHTML=h;const hd=tv.querySelector('header');hd&&hd.nextSibling?tv.insertBefore(w.firstElementChild,hd.nextSibling):tv.prepend(w.firstElementChild)}}}
  const U=window.USD;if(U&&!$('aiRegUS')){const uv=$('usView');const g=(U.index||[]).find(x=>x.c==='^GSPC');if(uv&&g){const cl=g.rows.map(r=>r[1]);const P=phaseOf(cl);if(P){P.desc=P.desc.replace('高點','半年高點');const nq=(U.index||[]).find(x=>x.c==='^IXIC');const h=regimeBox('aiRegUS','美股（標普 500）',P,VIEW&&VIEW.usMarket&&VIEW.usMarket.now,nq?`｜那斯達克距半年高點 ${pm(nq.dh,1)}%`:'');const w=document.createElement('div');w.innerHTML=h;const hd=uv.querySelector('header');hd&&hd.nextSibling?uv.insertBefore(w.firstElementChild,hd.nextSibling):uv.prepend(w.firstElementChild)}}}}catch(e){console.warn('regime',e)}}
/* ---------- 部位計算：每筆最多願意虧多少台幣 → 該買幾股 ---------- */
function riskTWD(){try{return +localStorage.getItem('risk-twd')||3000}catch(e){return 3000}}
function sizeInfo(entry,stop,target,us){if(!entry||!stop||entry<=stop)return null;const fx=us?FXR():1;const per=(entry-stop)*fx;const n=Math.floor(riskTWD()/per);if(n<1)return{n:0,cost:0,loss:0,gain:0};return{n,cost:Math.round(n*entry*fx),loss:Math.round(n*per),gain:target?Math.round(n*(target-entry)*fx):null}}
function riskBar(){return `<div style="margin:8px 0;font-size:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">💰 每筆最多願意虧 NT$ <input class="riskIn" type="number" min="100" step="500" value="${riskTWD()}" style="width:110px;min-height:36px;padding:0 8px;font-size:15px;border:2px solid var(--line,#111);background:var(--bg,#fff);color:var(--ink,#111)"> <span style="opacity:.75">→ 系統用「進場價到停損價的距離」算出每檔該買幾股，碰到停損最多就虧這麼多</span></div>`}
document.addEventListener('change',e=>{const i=e.target.closest&&e.target.closest('.riskIn');if(!i)return;try{localStorage.setItem('risk-twd',String(Math.max(100,+i.value||3000)))}catch(err){}['aiQuickUS','aiUSPlan','aiQuickTW'].forEach(id=>{const el=$(id);el&&el.remove()});try{buildQuick();buildUSPlan()}catch(err){}});
/* ---------- 📊 量化排名模型（全市場特徵＋滾動回測） ---------- */
function rkOk(k){return !!(A&&A.rk&&A.rk.eval&&A.rk.eval[k]&&A.rk.eval[k].ok)}
function rkHTML(code){const R=A&&A.rk;const v=R&&R.s&&R.s[code];if(!v)return'';const E=R.eval||{};
  const row=(lab,k,pi,ei,unit)=>{const e=E[k];const p=v[pi];if(p==null)return'';const w=Math.round(p*100);return `<tr><td style="padding:3px 8px 3px 0">${lab}</td><td style="width:40%"><div style="height:8px;background:var(--soft,#ddd);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:${w}%;background:${w>=70?'var(--up,#d33)':w<=30?'var(--dn,#2a2)':'var(--mute,#888)'}"></i></div></td><td style="padding:3px 6px"><b>贏過 ${w}%</b></td><td>${v[ei]!=null?'預期 '+pm(v[ei],2)+'%':''}</td><td style="font-size:12px">${e?(e.ok?'<b class="up">回測有效</b>':'<span style="opacity:.7">回測未達標</span>'):''}</td></tr>`};
  const ev=Object.values(E);return `<div class="kf"><h4>📊 量化排名模型：這檔在全市場排第幾</h4>
  <div style="font-size:13px;opacity:.8">用全市場約 ${fmt(Object.keys(R.s).length,0)} 檔流動性足夠的股票、${R.days} 個交易日的日 K，學 30 個 K 線與量能特徵（均線距離、K 棒實體與影線、跳空、量比、波動、相對強弱…），每天只用過去資料重新訓練，再拿最近的交易日回測。</div>
  <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:6px">${row('隔天開盤跳空（隔日沖）','gapn',0,1)}${row('隔天收盤贏大盤','x1',2,3)}${row('5 天贏大盤','x5',4,5)}</table>
  <div class="ex">回測：${ev.map(e=>`${esc(e.label)} IC ${fmt(e.IC,3)}（t=${fmt(e.t,1)}，${e.n} 次），前 10% 平均 ${pm(e['top%'],2)}%、後 10% ${pm(e['bottom%'],2)}%`).join('；')}。${ev.some(e=>e.ok)?'':'<b>目前資料只有 '+R.days+' 天，回測還沒達到統計上有效（t≥2），先當參考；資料會自動累積到一年，模型每天重新驗證。</b>'}</div></div>`}

let SURGE=null,SURGEUS=null;
async function loadSurge(){const get=async f=>{for(const u of['data/'+f,'https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/main/data/'+f]){try{const r=await fetch(u+'?t='+Math.floor(Date.now()/6e5));if(r.ok)return await r.json()}catch(e){}}return null};[SURGE,SURGEUS]=await Promise.all([get('surge.json'),get('surge_us.json')]);window.SURGE=SURGE;window.SURGEUS=SURGEUS;try{buildSurge()}catch(e){console.warn('surge',e)}}
function buildSurge(){if($('aiSurge')||!(SURGE||SURGEUS))return;const tv=$('twView');if(!tv)return;const pc=x=>Math.round((x||0)*100);
  const sec=document.createElement('section');sec.className='band';sec.id='aiSurge';sec.style.borderTop='6px solid #dc2626';
  const kindTip={'反彈':'剛大跌完、模型看到容易強彈（波動最大，最危險）','突破':'股價貼近 20 日新高、量能放大','蓄勢':'整理中、波動收斂後準備動'};
  const tw=SURGE?`<h3 style="margin:14px 0 4px">台股（${esc(SURGE.asof)} 收盤資料）</h3>
  <p style="margin:0;font-size:14px">回測最近 ${SURGE.bt.n} 次：模型前 20 檔<b>3 天內漲 8% 以上 ${pc(SURGE.bt.up8_top)}%</b>（隨便挑 ${pc(SURGE.bt.up8_all)}%）、3 天內曾單日大漲 7% ${pc(SURGE.bt.surge_top)}%（全體 ${pc(SURGE.bt.surge_all)}%）｜<b class="down">但 3 天內跌 7% 以上也有 ${pc(SURGE.bt.crash_top)}%</b>（全體 ${pc(SURGE.bt.crash_all)}%）｜平均 3 天報酬 ${pm(SURGE.bt.ret_top,2)}%（全體 ${pm(SURGE.bt.ret_all,2)}%）</p>
  <div class="scroll" style="margin-top:8px"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>#</th><th>股票</th><th>爆發分數</th><th>類型</th><th>5 日漲跌</th><th>量比</th><th>發動價（站上才算）</th><th>停損參考</th></tr></thead><tbody>${SURGE.top.slice(0,20).map((x,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button> <span style="opacity:.6">${esc(x.c)}</span></td><td>${pc(x.p)}</td><td title="${esc(kindTip[x.kind]||'')}">${esc(x.kind)}</td><td class="${sg(x.r5)}">${pm(x.r5,1)}%</td><td>${x.vr}×</td><td><b>${x.trig}</b></td><td>${x.close}（跌回昨收）</td></tr>`).join('')}</tbody></table></div>`:'';
  const us=SURGEUS?`<h3 style="margin:18px 0 4px">美股（${esc(SURGEUS.asof)} 收盤資料，不含槓桿 ETF）</h3>
  <p style="margin:0;font-size:14px">回測最近 ${SURGEUS.bt.n} 次：前 10 檔 3 天漲 6% 以上 ${pc(SURGEUS.bt.up6_top)}%（全體 ${pc(SURGEUS.bt.up6_all)}%）｜<b class="down">跌 6% 以上 ${pc(SURGEUS.bt.crash_top)}%</b>（全體 ${pc(SURGEUS.bt.crash_all)}%）｜平均 ${pm(SURGEUS.bt.ret_top,2)}%（全體 ${pm(SURGEUS.bt.ret_all,2)}%）｜<b>美股只有約半年資料，${SURGEUS.bt.ret_top>SURGEUS.bt.ret_all?'目前小贏':'目前還沒贏過隨便挑'}，當觀察名單；真正的訊號是下面的盤前／盤中異動推播</b></p>
  <div class="scroll" style="margin-top:8px"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>#</th><th>股票</th><th>爆發分數</th><th>類型</th><th>5 日</th><th>量比</th><th>發動價</th><th>停損參考</th></tr></thead><tbody>${SURGEUS.top.slice(0,12).map((x,i)=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><b>${esc(x.c)}</b> <span style="opacity:.7">${esc(x.n)}</span>${x.earn?' <span style="color:#dc2626;font-size:12px">財報將至</span>':''}</td><td>${pc(x.p)}</td><td>${esc(x.kind)}</td><td class="${sg(x.r5)}">${pm(x.r5,1)}%</td><td>${x.vr}×</td><td><b>$${x.trig}</b></td><td>$${x.stop}</td></tr>`).join('')}</tbody></table></div>`:'';
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">🚀 爆發候選：還沒噴之前先列出來</h2>
  <p style="margin:6px 0 0;font-size:14px;opacity:.85">每天收盤後，模型用全市場 K 線和量能，找「接下來幾天最可能突然大漲」的股票。<b>怎麼用：</b>先放觀察名單，盤中真的站上「發動價」而且帶量才算開始（台股會推播到手機）；沒發動就不碰。這些股票波動很大，<b>大漲和大跌的機率都比一般股票高很多</b>，一定要先想好停損和張數。只看 K 線和量能，沒看消息；不是買賣指令。</p>${tw}${us}</div>`;
  const after=$('aiRank')||$('aiWeek');if(after&&after.parentNode)after.parentNode.insertBefore(sec,after.nextSibling);else tv.appendChild(sec)}
function buildRank(){const R=A&&A.rk;if(!R||!R.topGap||$('aiRank'))return;const tv=$('twView');const after=$('aiWeek');if(!tv)return;const sec=document.createElement('section');sec.className='band';sec.id='aiRank';sec.style.borderTop='6px solid var(--line,#111)';
  const ok=rkOk('gapn'),e=(R.eval||{}).gapn||{};
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:26px">📊 量化模型：明天比較容易開高的股票</h2><p style="margin:6px 0 0;font-size:14px;opacity:.8">全市場排名（${esc(R.to)} 收盤資料）｜回測：前 10% 隔天平均跳空 ${pm(e['top%'],2)}%、後 10% ${pm(e['bottom%'],2)}%｜${ok?'<b class="up">回測有效</b>':'<b>回測還沒達標（資料 '+R.days+' 天），先當參考</b>'}｜<b>注意：買賣一趟手續費＋證交稅約 0.4～0.6%，平均優勢扣掉成本後很小，要挑條件更好的（AI 快評、量價確認）才值得做</b>｜只看 K 線與量能，沒看消息</p>
  <div class="scroll" style="margin-top:10px"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>#</th><th>股票</th><th>隔日開高排名</th><th>同組歷史平均跳空</th><th>5 天贏大盤排名</th></tr></thead><tbody>${R.topGap.filter(x=>!/^00/.test(x[0])).slice(0,10).map((x,i)=>{const v=R.s[x[0]]||[];return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td>${i+1}</td><td><button class="nm-btn" data-q="${esc(x[0])}">${esc(x[1])}</button> <span style="opacity:.6">${esc(x[0])}</span>${x[4]?' <span style="color:#dc2626;font-size:12px">收漲停，可能買不到</span>':''}</td><td>贏過 ${Math.round(x[2]*100)}%</td><td class="${sg(x[3])}">${pm(x[3],2)}%</td><td>${v[4]!=null?'贏過 '+Math.round(v[4]*100)+'%':'—'}</td></tr>`}).join('')}</tbody></table></div></div>`;
  if(after&&after.parentNode)after.parentNode.insertBefore(sec,after.nextSibling);else tv.appendChild(sec)}
/* ---------- ⚡ AI 盤中快評（每小時） ---------- */
function qTable(arr,us){if(!arr||!arr.length)return'<p style="opacity:.7">這一輪沒有挑到符合條件的股票。</p>';const P=v=>v==null?'—':(us?'$'+fmt(v,2):fmt(v,v<100?2:1));const SZ=x=>{const e=x.entry&&x.entry.length?x.entry[x.entry.length-1]:null;const z=sizeInfo(e,x.stop,x.target,us);return z?(z.n?`<b>${z.n.toLocaleString()} 股</b><div style="font-size:12px;opacity:.8">約 NT$${z.cost.toLocaleString()}｜停損虧 ${z.loss.toLocaleString()}${z.gain!=null?'｜到目標賺 '+z.gain.toLocaleString():''}</div>`:'<span style="opacity:.7">風險金額太小</span>'):'—'};
  return `<div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>判斷</th><th>信心</th><th>${us?'買進價（觸發）':'觀察進場'}</th><th>停損（賣出）</th><th>目標（賣出）</th><th>建議股數</th><th>理由與出場時間</th></tr></thead><tbody>${arr.map(x=>`<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" ${us?'data-uq':'data-q'}="${esc(x.c)}">${esc(x.n||x.c)}</button> <span style="opacity:.6">${esc(x.c)}</span></td><td><b>${esc(x.act)}</b></td><td style="color:#d97706">${'★'.repeat(x.conf)}</td><td>${x.entry&&x.entry.length?x.entry.map(P).join('～'):'—'}</td><td class="dn">${P(x.stop)}</td><td class="up">${P(x.target)}${x.t2?' ／ '+P(x.t2):''}</td><td>${SZ(x)}</td><td style="font-size:13px">${esc(x.why)}${x.exit?'<div><b>⏰ '+esc(x.exit)+'</b></div>':''}</td></tr>`).join('')}</tbody></table></div>`}
function ageTag(m){const t=Date.parse(String(m).replace(' ','T')+':00+08:00');if(!t)return'';const h=(Date.now()-t)/36e5;return h>3?` <span style="color:#c00">（${Math.round(h)} 小時前，較舊）</span>`:''}
function buildQuick(){if(!VIEW||!VIEW.quick)return;const Q=VIEW.quick;
  const mk=(id,parent,before,html)=>{let el=$(id);if(!el){if(!parent)return;el=document.createElement('section');el.className='band';el.id=id;el.style.borderTop='6px solid #ff7a00';if(before&&before.parentNode===parent)parent.insertBefore(el,before);else{const hd=parent.querySelector('header');hd&&hd.nextSibling?parent.insertBefore(el,hd.nextSibling):parent.prepend(el)}}el.innerHTML=html};
  if(Q.tw){const t=Q.tw;mk('aiQuickTW',$('twView'),$('aiWeek'),`<div class="wrap"><h2 style="font-size:28px">⚡ AI 盤中快評：當沖・隔日沖</h2>
    <p style="margin:6px 0 0;font-size:14px;opacity:.8">後台每小時看一次（09:10～13:10，13:10 那輪專看隔日沖），這次 ${esc(t.made)}${ageTag(t.made)}｜價格是條件，不是指令；即時報價看上面每分鐘更新的數字</p>
    <p style="margin:10px 0 4px;font-size:16px">${esc(t.summary)}</p>${t.inv?`<p style="margin:4px 0;font-size:15px">🔻 反一（00632R）：${esc(t.inv)}</p>`:''}
    ${riskBar()}<h3 style="margin:14px 0 6px">隔日沖觀察</h3>${qTable(t.ov)}<h3 style="margin:14px 0 6px">當沖觀察</h3>${qTable(t.dt)}</div>`)}
  if(Q.us){const u=Q.us;mk('aiQuickUS',$('usView'),$('aiUSPlan'),`<div class="wrap"><h2 style="font-size:28px">⚡ AI 美股盤中快評</h2>
    <p style="margin:6px 0 0;font-size:14px;opacity:.8">美股開盤後（台灣 22:10、23:10）各看一次，這次 ${esc(u.made)}${ageTag(u.made)}｜美元價，條件不是指令</p>
    <p style="margin:10px 0 4px;font-size:16px">${esc(u.summary)}</p>${riskBar()}${qTable(u.dt,true)}</div>`)}}
async function refreshView(){let v=null;try{const r=await fetch('data/ai/view.json?t='+Date.now(),{cache:'no-cache'});if(r.ok)v=await r.json()}catch(e){}
  if(!v||/github\.io$/.test(location.hostname))try{const r=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/view/view.json?t='+Date.now());if(r.ok){const g=await r.json();if(!v||String(g.made)>String(v.made)||((g.quick&&g.quick.tw&&g.quick.tw.made)||'')>((v.quick&&v.quick.tw&&v.quick.tw.made)||''))v=g}}catch(e){}
  if(!v)return;const ch=!VIEW||v.made!==VIEW.made;VIEW=v;try{buildQuick()}catch(e){}if(ch){['aiUSPlan','aiWeek','aiRegTW','aiRegUS'].forEach(id=>{const e=$(id);e&&e.remove()});try{buildRegime()}catch(e){}try{buildWeek()}catch(e){}try{buildUSPlan()}catch(e){}}}
/* ---------- 美股：AI 條件式作戰計畫 ---------- */
const FXR=()=>(VIEW&&VIEW.fx)||((window.TWD||{}).usx||{}).fx||32.5;
const usd2=v=>v==null?'—':'$'+fmt(v,2);
const ntd=v=>v==null?'':`<span style="opacity:.7;font-size:12px">（NT$${Math.round(v*FXR()).toLocaleString('zh-TW')}）</span>`;
function usLiveP(c){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];return q&&q[0]?q[0]:null}
function planRows(c,v){const p=v.plan||{},now=usLiveP(c)||v.base;const st=now&&p.buy&&p.buy.length?(now<p.buy[0]?'低於觀察區':now<=p.buy[p.buy.length-1]?'<b style="color:#ff7a00">在觀察區內</b>':'高於觀察區'):'';
  return `<table style="display:none"><tr><td style="padding:2px 10px 2px 0">現價</td><td><b>${usd2(now)}</b>${ntd(now)} ${st?'｜'+st:''}</td></tr>
  <tr><td style="padding:2px 10px 2px 0">觀察買點區</td><td><b>${p.buy&&p.buy.length?p.buy.map(usd2).join(' ～ '):'—'}</b>${p.buy&&p.buy.length?ntd(p.buy[0]):''}</td></tr>
  <tr><td style="padding:2px 10px 2px 0">停損（跌破就出場）</td><td><b class="dn">${usd2(p.stop)}</b>${ntd(p.stop)}</td></tr>
  <tr><td style="padding:2px 10px 2px 0">目標一／目標二</td><td><b class="up">${usd2(p.t1)}</b>${ntd(p.t1)} ／ <b class="up">${usd2(p.t2)}</b>${ntd(p.t2)}</td></tr>
  ${p.when?`<tr><td style="padding:2px 10px 2px 0">時機</td><td>${esc(p.when)}</td></tr>`:''}${p.style?`<tr><td style="padding:2px 10px 2px 0">類型</td><td>${esc(p.style)}</td></tr>`:''}</table>
  ${p.note?`<div style="font-size:13px">💡 ${esc(p.note)}</div>`:''}`}
function usViewHTML(c){const v=VIEW&&VIEW.us&&VIEW.us[c];if(!v||!claudeFresh(v))return indieHTML(c);
  return `<div class="kf" data-kfus="${esc(c)}" style="border-color:#ff7a00"><h4>🧠 AI 美股作戰計畫：${esc(v.view)} <span style="color:#d97706">${'★'.repeat(v.conf)}${'☆'.repeat(5-v.conf)}</span></h4>
  <div style="font-size:12px;opacity:.75">${esc(VIEW.made)} 後台綜合 K 線、基本面、籌碼、新聞、總經寫的｜下面是「條件」，不是買賣指令，最後由你決定</div>
  <p style="margin:6px 0">${esc(v.summary)}</p>${planRows(c,v)}${facHTML(v.factors)}
  ${v.reasons.length?`<ul style="margin:4px 0 6px;padding-left:20px">${v.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:''}
  ${v.risk?`<div style="font-size:13px">⚠ ${esc(v.risk)}</div>`:''}</div>`}
function buildUSPlan(){const uv=$('usView');if(!uv||!VIEW||!VIEW.us||!Object.keys(VIEW.us).length)return;/* 超過 3 天沒更新的作戰計畫就不顯示，價位早就不對了 */if(Date.now()-Date.parse(String(VIEW.made).replace(' ','T')+':00+08:00')>3*864e5)return;let sec=$('aiUSPlan');if(sec)return;
  const hd=uv.querySelector('header');sec=document.createElement('section');sec.className='band';sec.id='aiUSPlan';sec.style.borderTop='6px solid var(--line,#111)';
  const L=Object.entries(VIEW.us).sort((a,b)=>b[1].conf-a[1].conf);const um=VIEW.usMarket;
  sec.innerHTML=`<div class="wrap"><h2 style="font-size:28px">🇺🇸 AI 美股作戰計畫：在哪個價位觀察、停損、目標</h2>
  ${riskBar()}<p style="margin:6px 0 0;font-size:14px;opacity:.8">後台 ${esc(VIEW.made)} 寫的｜價格同時列台幣（匯率約 ${fmt(FXR(),2)}）｜「觀察買點區」是條件，要配合盤中走勢確認，不是叫你一定買</p>
  ${um?`<div class="kf" style="border-color:#ff7a00;margin-top:10px"><h4>美股大盤：${esc(um.view)}</h4><p style="margin:6px 0">${esc(um.summary)}</p>${facHTML(um.factors)}</div>`:''}
  <div class="scroll" style="margin-top:12px"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>股票</th><th>看法</th><th>信心</th><th>現價</th><th>觀察買點區</th><th>停損</th><th>目標一／二</th><th>建議股數</th><th>時機</th></tr></thead><tbody>
  ${L.map(([c,v])=>{const p=v.plan||{},now=usLiveP(c)||v.base;return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><button class="nm-btn" data-uq="${esc(c)}">${esc(v.name||c)}</button> <span style="opacity:.6">${esc(c)}</span></td><td>${esc(v.view)}</td><td style="color:#d97706">${'★'.repeat(v.conf)}</td><td>${usd2(now)}${ntd(now)}</td><td><b>${p.buy&&p.buy.length?p.buy.map(usd2).join('～'):'—'}</b></td><td class="dn">${usd2(p.stop)}</td><td class="up">${usd2(p.t1)}／${usd2(p.t2)}</td><td>${(()=>{const z=sizeInfo(p.buy&&p.buy.length?p.buy[p.buy.length-1]:null,p.stop,p.t1,true);return z&&z.n?`<b>${z.n} 股</b><div style="font-size:12px;opacity:.8">約 NT$${z.cost.toLocaleString()}｜停損虧 ${z.loss.toLocaleString()}</div>`:'—'})()}</td><td style="font-size:13px">${esc(p.when||'')}</td></tr>`}).join('')}</tbody></table></div>
  <p style="font-size:13px;opacity:.75;margin-top:8px">點股票名稱可以看完整理由、各面向分析和風險。美股一般交易時間是台灣晚上 22:30～隔天 05:00（冬令），盤前盤後流動性差、價差大，條件單要設好停損。</p></div>`;
  if(hd&&hd.nextSibling)uv.insertBefore(sec,hd.nextSibling);else uv.prepend(sec)}
function usCodeFromQuick(b){const m=b.querySelector('.qv-head h3 .mute');const t=m&&m.textContent.trim();return t&&/^[A-Z][A-Z.\-]{0,6}$/.test(t)?t:null}
const mo=new MutationObserver(()=>{try{const qb=document.querySelector('.qv-wrap.on .qv-body');if(qb&&qb.querySelector('.qv-head')){const cc=codeFromQuick(qb)||usCodeFromQuick(qb);if(cc&&qb.dataset.deep!==cc){if(!INDIE&&!qb.dataset.iw){qb.dataset.iw=1;loadIndie().then(()=>{const st=document.querySelector('.qv-wrap.on .qv-body');if(st&&(codeFromQuick(st)||usCodeFromQuick(st))===cc)reopen(cc)})}setTimeout(()=>onOpen(qb,cc),300)}}if(qb){const c=codeFromQuick(qb);if(c&&!qb.querySelector('.kf'))injectKF(qb,c);const uc=usCodeFromQuick(qb);if(uc&&!qb.querySelector('[data-kfus2],[data-kfus],[data-kfusc]')&&!qb.dataset.usk){qb.dataset.usk=1;setTimeout(()=>{try{delete qb.dataset.usk;if(qb.querySelector('[data-kfus2],[data-kfus],[data-kfusc]'))return;const h=usKfHTML(uc);if(!h)return;const w=document.createElement('div');w.innerHTML=h;const after=qb.querySelector('.fccard')||qb.querySelector('.qv-head');const all=[...w.children];if(after&&after.parentNode){let ref=after.nextSibling;all.forEach(x=>after.parentNode.insertBefore(x,ref))}else all.reverse().forEach(x=>qb.prepend(x));const b=qb.querySelector('[data-askus]');if(b)b.onclick=()=>ask(`請看美股 ${uc} 的 K 線，用 us_stock 讀資料，從技術面、K 線型態、相似型態模型、相對 SPY 強弱和最新消息分析，預測接下來 5 到 10 個美股交易日每天的走勢並用 draw_forecast 畫出來，最後給觀察買點、停損、目標。`,uc)}catch(e){console.warn('uskf',e)}},600)}}
  const det=$('detail');if(det&&window.TWCUR&&!det.querySelector('.kf[data-kf="'+window.TWCUR+'"]')&&det.querySelector('#fcBox'))injectKF(det,window.TWCUR)}catch(e){}});

/* ---------- 本週走勢區塊 ---------- */
function buildWeek(){if(!A||$('aiWeek'))return;const tv=$('twView');const hd=tv&&tv.querySelector('header');const anchor=hd?hd.nextElementSibling:$('picks');if(!anchor)return;const sec=document.createElement('section');sec.className='band';sec.id='aiWeek';
  const P=weekPlan(),w=A.week||{},ai=A.anIx,V=ai&&ai.val;
  sec.style.borderTop='6px solid var(--line,#111)';sec.innerHTML=`<div class="wrap"><h2 style="font-size:28px">📈 本週大盤預測：每天會怎麼走</h2><p style="margin:6px 0 0;font-size:14px;opacity:.8">近 3 年加權指數統計＋前一晚美股＋K 線相似型態（大盤），資料 ${esc(A.built)}。上週大盤 <b class="${sg(w.last_week)}">${pm(w.last_week,1)}%</b>；近 3 年上週跌超過 3% 的 ${w.wk_after_drop3?w.wk_after_drop3[0]:0} 次，下一週上漲 ${w.wk_after_drop3?Math.round(w.wk_after_drop3[1]*100):'—'}%。</p>
   <div class="scroll" style="margin-top:12px"><table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="text-align:left;border-bottom:2px solid var(--ink,#111)"><th>日期</th><th>預測收盤</th><th>預測漲跌</th><th>上漲機率</th><th>可能範圍</th><th>當天要注意</th></tr></thead><tbody>${P.map((d,i)=>{const prev=i?P[i-1].中間路徑:A.ixs.close;const ch=d.中間路徑-prev;return `<tr style="border-bottom:1px solid var(--soft,#ddd)"><td><b>週${esc(d.星期)} ${esc(d.日期)}</b></td><td><b style="color:#ff7a00">${fmt(d.中間路徑,0)}</b></td><td class="${sg(ch)}">${pm(ch,0)} 點（${pm(ch/prev*100,2)}%）</td><td class="${d.上漲機率>=55?'up':d.上漲機率<=45?'dn':''}"><b>${d.上漲機率}%</b></td><td>${fmt(d.低,0)}–${fmt(d.高,0)}</td><td style="font-size:13px">${d.事件.map(esc).join('；')||'—'}</td></tr>`}).join('')}</tbody></table></div>
   ${VIEW&&VIEW.market?`<div class="kf" style="border-color:#ff7a00"><h4>🧠 AI 後台分析師：${esc(VIEW.market.view)}</h4><div style="font-size:12px;opacity:.75">${esc(VIEW.made)} 寫的，每個交易日 07:47、12:47、17:47 自動更新</div><p style="margin:6px 0 0">${esc(VIEW.market.summary)}</p>${facHTML(VIEW.market.factors)}</div>`:''}
   <p style="font-size:13px;opacity:.8;margin:6px 0 0">下面圖上的<b style="color:#ff7a00">橘色粗線</b>就是本週每天的預測收盤，灰色虛線是約 2/3 機率的範圍。</p>
   <div class="wcv"></div>
   ${V?`<p style="font-size:13px;opacity:.75;margin:6px 0 0">大盤相似型態模型近一年回測：隔天方向命中 ${Math.round(V.hit1*100)}%（猜多數方向 ${Math.round(V.base1*100)}%）、5 天 ${Math.round(V.hit5*100)}%（${Math.round(V.base5*100)}%）。命中率沒有明顯高過基準時，就當參考。</p>`:''}
   <div class="bt"><button class="pri" id="aiAskWeek">🤖 請 AI 逐日分析本週</button><button id="aiAskIx">🤖 請 AI 預測大盤未來 10 天</button></div></div>`;
  anchor.parentNode.insertBefore(sec,anchor);
  drawChart(sec.querySelector('.wcv'),'TAIEX',P.map(d=>({d:d.日期,c:d.中間路徑,lo:d.低,hi:d.高})),{n:30});
  $('aiAskWeek').onclick=()=>ask('請逐日分析本週每一天大盤可能怎麼走：開高開低、盤中走法、收紅收黑機率、事件和關鍵點位，最後整週結論，並畫出本週預測走勢。','TAIEX');
  $('aiAskIx').onclick=()=>ask('請看加權指數的 K 線和相似型態模型，預測未來 10 個交易日每天的收盤和區間，說明理由並畫出來。','TAIEX')}

/* ---------- 啟動 ---------- */
window.AIVIEW=()=>VIEW;async function boot(){loadIndie().then(()=>{try{window.__twRefresh&&__twRefresh()}catch(e){}});buildPanel();loadLocal();renderMem();
  try{const r=await fetch('data/ai/d.json?t='+Date.now(),{cache:'no-cache'});if(r.ok)A=await r.json()}catch(e){}
  if(!A)try{const r=await fetch(RAWAI+'d.json?t='+Date.now());if(r.ok)A=await r.json()}catch(e){}
  try{const r=await fetch('data/ai/view.json?t='+Date.now(),{cache:'no-cache'});if(r.ok)VIEW=await r.json()}catch(e){}
  if(!VIEW||/github\.io$/.test(location.hostname))try{const r=await fetch('https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/view/view.json?t='+Date.now());if(r.ok){const g=await r.json();if(!VIEW||String(g.made)>=String(VIEW.made))VIEW=g}}catch(e){}
  if(!window.LightweightCharts)await loadLib('https://cdn.jsdelivr.net/npm/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js');
  loadLib('https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js');loadLib('https://cdn.jsdelivr.net/npm/dompurify@3.5.0/dist/purify.min.js');
  try{if(window.drawIndex)drawIndex()}catch(e){}
  const tryWeek=()=>{try{buildWeek()}catch(e){console.warn('week',e)}try{buildUSPlan()}catch(e){console.warn('usplan',e)}try{buildQuick()}catch(e){console.warn('quick',e)}try{buildRank()}catch(e){console.warn('rank',e)}try{buildSurge()}catch(e){}try{buildRegime()}catch(e){}};tryWeek();setTimeout(tryWeek,2500);setTimeout(tryWeek,6000);
  mo.observe(document.body,{childList:true,subtree:true});loadKall();loadIndie();loadSurge();setInterval(()=>{try{buildRegime();if(window.USD&&!$('aiUSPlan'))buildUSPlan()}catch(e){}},3000);setInterval(refreshView,5*60e3);
  const hideOld=()=>{const o=$('chatBtn');if(o&&!o.dataset.ai){o.dataset.ai=1;o.style.display='none'}};hideOld();setTimeout(hideOld,3000);setTimeout(hideOld,8000);
  await dbInit();await loadAiviews();setTimeout(()=>{if(window.claude&&claude.use){bgPill();bgLoop()}},12000);await loadChat();
  if(HIST.length){HIST.slice(-10).forEach(m=>{if(m.r==='user')add('ai-u',m.t);else{const b=add('ai-a');b.innerHTML='<div class="who">AI 分析師</div>';b.appendChild(mdBox(m.t))}});add('ai-sys','以上是之前的對話')}
  else add('ai-sys','嗨！問我任何股票或大盤，我會看 K 線圖、跑相似型態模型，幫你分析和畫預測。我會記得你告訴我的持股和習慣，也會記錄自己預測準不準。');
  S=await samp();if(!S)offline()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
window.AIASK=ask;
function loadKall(){return kallP||(kallP=(async()=>{for(const u of['data/ai/kall.json',RAWAI+'kall.json']){try{const r=await fetch(u+'?t='+Date.now());if(r.ok){KALL=await r.json();try{window.__twRefresh&&__twRefresh()}catch(e){}return KALL}}catch(e){}}return null})())}
window.AISTOCKSYNC=code=>{const r=rowsOf(code);return r&&code!=='TAIEX'?{n:nameOf(code),r:r.map(x=>x.slice(0,6))}:null};
window.AISTOCK=async code=>{let s=window.AISTOCKSYNC(code);if(s)return s;await loadKall();return window.AISTOCKSYNC(code)};
window.AIWEEK=()=>A?weekPlan():null;
window.AIFC=(code,us)=>{try{if(us||isUS(code)){const cv=VIEW&&VIEW.us&&VIEW.us[code];return (claudeFresh(cv)&&usViewFC(code))||indieFC(code)||usWiggle(code)}if(code!=='TAIEX'){const cv=VIEW&&VIEW.stocks&&VIEW.stocks[code];const r=(claudeFresh(cv)&&viewFC(code))||indieFC(code);if(r)return r}return viewFC(code)||wiggleFC(code)}catch(e){console.warn('aifc',e);return null}};
function viewFC(code){const v=VIEW&&(code==='TAIEX'?VIEW.market:VIEW.stocks&&VIEW.stocks[code]);if(!v||!v.path||v.path.length<3)return null;const rows=rowsOf(code);if(!rows)return null;
  const AP=anchorPath(v,rows),sd=Math.max(.8,ind(rows).vol*100);const q50=[],q25=[],q75=[],pUp=[];
  for(let i=0;i<10;i++){const m=AP.rel[i],b=sd*Math.sqrt(i+1)*.674;q50.push(r2(m));q25.push(r2(m-b));q75.push(r2(m+b));pUp.push(Math.round(Phi(m/(sd*Math.sqrt(i+1)))*100)/100)}
  return{q50,q25,q75,pUp,src:'ai',made:VIEW.made,v,shock:Math.abs(AP.shock)>=3?r2(AP.shock):0}}
function wiggleFC(code){const c=combo(code),a=anOf(code);if(!c)return null;const v=A&&A.rk&&A.rk.s&&A.rk.s[code];const adj=i=>rkOk('x5')&&v&&v[5]!=null?v[5]*Math.min(1,(i+1)/5)*.6:0;if(!a||!a.rp)return{...c,q50:c.q50.map((m,i)=>r2(m+adj(i)))};const rp=a.rp,end=rp[9];
  return{...c,q50:c.q50.map((m,i)=>r2(m+(rp[i]-end*(i+1)/10)*.6+adj(i))),src:'model',rs:a.rs}}
})();
