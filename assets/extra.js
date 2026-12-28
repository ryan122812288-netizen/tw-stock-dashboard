/* 新功能：玩法雷達、Claude 今日研判、盤前國際、熱力圖、推薦成績單、我的持股、
   個股補充（融資融券、月營收、千張大戶、處置注意、除權息）、標籤。
   主程式載入 data.json 後設定 window.TWD，再呼叫 EX.init(D)。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'—':Number(n).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
const sg=n=>n>0?'up':n<0?'dn':'';
const pm=(n,d=0)=>n==null||isNaN(n)?'—':(n>0?'+':'')+fmt(n,d);
const px=p=>p==null?'—':fmt(p,p<100?2:p<1000?1:0);
const D=()=>window.TWD||{};
const EX={};window.EX=EX;

/* ---------- 樣式 ---------- */
const st=document.createElement('style');st.textContent=`
.jump{display:flex;gap:6px;flex-wrap:wrap;margin-top:16px}.jump a{font-size:14px;font-weight:700;padding:4px 10px;border:2px solid var(--line);color:inherit;text-decoration:none;min-height:36px;display:inline-flex;align-items:center}
.jump a:hover{background:var(--ink);color:var(--bg)}
.xt{display:inline-block;font-size:11px;font-weight:700;padding:0 5px;margin-left:4px;border:1.5px solid currentColor;line-height:16px;vertical-align:2px;white-space:nowrap}
.xt.r{color:var(--acc)}.xt.g{color:var(--dn)}.xt.m{color:var(--mute)}
.rg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:12px}
@media(max-width:1000px){.rg{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.rg{grid-template-columns:1fr}}
.rc{border-top:6px solid var(--mute);background:var(--panel);padding:14px}
.rc.ok{border-color:var(--up)}.rc.mid{border-color:var(--mute)}.rc.no{border-color:var(--dn)}
.rc h3{display:flex;justify-content:space-between;align-items:baseline}.rc .lb{font-size:24px;font-weight:800;margin-top:6px}
.rc.ok .lb{color:var(--up)}.rc.no .lb{color:var(--dn)}
.meter{height:8px;background:var(--soft);margin:8px 0}.meter i{display:block;height:100%;background:var(--ink)}
.rc ul{margin:8px 0 0;padding-left:1.1em;font-size:14px}.rc li{margin:4px 0}
.aibox{margin-top:16px;border-left:6px solid var(--acc);padding:12px 16px;background:var(--panel)}
.aibox h3{margin-bottom:6px}.aibox p{margin:6px 0;font-size:15px;max-width:80ch}.aibox .src{font-size:13px;color:var(--mute)}
.aibox .src a{color:inherit}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;margin-top:18px}@media(max-width:800px){.two{grid-template-columns:1fr}}
.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-top:2px solid var(--line)}
.facts div{padding:8px 8px 8px 0;border-bottom:1px solid var(--soft)}.facts b{display:block;font-family:Archivo,sans-serif;font-size:19px}.facts span{font-size:13px;color:var(--mute)}
.pre{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border-top:2px solid var(--line)}
@media(max-width:900px){.pre{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:480px){.pre{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pre div{padding:10px 8px 10px 0;border-bottom:1px solid var(--soft)}.pre b{display:block;font-family:Archivo,sans-serif;font-size:20px;white-space:nowrap}.pre span{font-size:13px;color:var(--mute)}
.pre em{font-style:normal;font-family:Archivo,sans-serif;font-size:14px;font-weight:700}
.tm{position:relative;width:100%;height:560px;border-top:2px solid var(--line);margin-top:10px;overflow:hidden}
@media(max-width:700px){.tm{height:620px}}
.tm .g{position:absolute;border:2px solid var(--bg);box-sizing:border-box}
.tm .g>span{position:absolute;left:3px;top:1px;font-size:11px;font-weight:700;color:var(--ink);z-index:2;text-shadow:0 0 3px var(--bg);pointer-events:none}
.tm button{position:absolute;border:1px solid var(--bg);box-sizing:border-box;padding:2px;overflow:hidden;cursor:pointer;color:#fff;font:inherit;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}
.tm button b{font-size:12px;font-weight:700}.tm button i{font-style:normal;font-size:11px;font-family:Archivo,sans-serif}
.tm button:focus-visible{outline:3px solid var(--acc);z-index:3}
.tmleg{display:flex;gap:4px;align-items:center;font-size:12px;color:var(--mute);margin-top:6px;flex-wrap:wrap}.tmleg i{display:inline-block;width:28px;height:12px}
.tk{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:12px}@media(max-width:800px){.tk{grid-template-columns:1fr}}
.tk>div{background:var(--panel);padding:14px}.tk b.n{display:block;font-family:Archivo,sans-serif;font-size:30px;line-height:1.1}
.tk table{margin-top:8px}
.pf form{display:grid;grid-template-columns:7em 1fr 1fr 1fr auto;gap:8px;align-items:end}
@media(max-width:700px){.pf form{grid-template-columns:1fr 1fr}}
.pf label{font-size:13px;color:var(--mute);display:flex;flex-direction:column;gap:2px}
.pf input,.pf select{min-height:44px;padding:0 8px;border:2px solid var(--line);background:var(--bg);color:var(--ink);border-radius:0;width:100%}
.pf .tot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:2px solid var(--line);margin-top:14px}
.pf .tot div{padding:10px 8px 10px 0;border-bottom:1px solid var(--soft)}.pf .tot b{display:block;font-family:Archivo,sans-serif;font-size:24px}.pf .tot span{font-size:13px;color:var(--mute)}
.pf .x{min-width:40px;min-height:36px;border:0;background:none;color:var(--mute);cursor:pointer;font-size:18px}
.excard{margin-top:18px;background:var(--panel);padding:14px}
.excard .g4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 16px;margin-top:8px}@media(max-width:700px){.excard .g4{grid-template-columns:repeat(2,minmax(0,1fr))}}
.excard .g4 b{display:block;font-family:Archivo,sans-serif;font-size:18px}.excard .g4>div>span{font-size:13px;color:var(--mute)}
.intra{background:var(--panel);padding:14px;margin:14px 0 18px;border-left:6px solid var(--acc)}
.intra .ih{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;align-items:baseline}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--up);margin-right:6px;animation:blink 1.6s infinite}@keyframes blink{50%{opacity:.25}}
.evbox{margin:12px 0;padding:12px 14px;background:var(--panel);border-left:4px solid var(--acc)}
.plan{margin:0 0 16px;padding:14px;border:2px solid var(--acc);background:var(--panel)}
.pgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:8px}@media(max-width:720px){.pgrid{grid-template-columns:1fr}}
.plan .pc{padding:10px 12px;background:var(--bg);border-left:4px solid var(--line)}.plan .pc.ok{border-left-color:var(--up)}.plan .pc.no{border-left-color:var(--mute)}.plan .pc.mid{border-left-color:#d97706}
.plan .pc h3{margin:0;font-size:17px}.plan .lb2{font-size:19px}.plan .pc.ok .lb2{color:var(--up)}.plan .pc.mid .lb2{color:#d97706}
.plan .pl{margin:4px 0 0;padding-left:20px;font-size:14px}.plan .pl li{margin:6px 0}.plan>.pc{margin-top:12px}
.patbox{padding:0 0 10px;border-bottom:1px solid var(--line)}.patbox h4{margin:0 0 2px;font-size:15px}.patbox table{font-size:13px}
.bt{font-size:13px;margin-top:3px;padding:3px 8px;background:color-mix(in srgb,var(--acc) 8%,transparent);border-radius:3px}
.fccard{margin:12px 0;padding:12px 14px;background:var(--panel);border-left:4px solid #9b51e0}
.fccard h4{margin:0 0 4px;font-size:15px}.fccard table{font-size:14px}
.fcgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.fcgrid ul{margin:4px 0 0;padding-left:18px;font-size:14px}
@media(max-width:560px){.fcgrid{grid-template-columns:1fr}}
.fctl{list-style:none;margin:4px 0 0;padding:0;font-size:14px}.fctl li{display:grid;grid-template-columns:96px 1fr;gap:8px;padding:5px 0;border-top:1px solid var(--line)}.fctl .d{color:var(--mute);white-space:nowrap}
.fctl .s{color:var(--mute);font-size:13px;margin-top:2px}
.evbox h4{margin:10px 0 4px;font-size:15px}.evbox h4:first-child{margin-top:0}
.evbox ul{list-style:none;margin:0;padding:0}.evbox li{padding:5px 0;border-bottom:1px solid var(--soft);font-size:14px;display:grid;grid-template-columns:5.2em minmax(0,1fr);gap:8px}
.evbox li .d{font-family:Archivo,sans-serif;color:var(--mute);font-size:13px}.evbox a{color:inherit;text-underline-offset:3px}
.evbox .s{font-size:12px;color:var(--mute)}
.lvcard{margin:12px 0;padding:12px 14px;background:var(--panel);border-left:4px solid var(--ink)}
.lvcard .top{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:baseline}.lvcard .top b{font-family:Archivo,sans-serif;font-size:28px}
.lvg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}@media(max-width:640px){.lvg{grid-template-columns:1fr}}
.lvg>div{background:var(--bg);padding:10px;border-top:3px solid var(--mute)}.lvg .buy{border-color:#2f7de1}.lvg .sell{border-color:var(--up)}.lvg .lvl{border-color:var(--mute)}
.lvg h5{margin:0 0 6px;font-size:14px}.lvg table{font-size:14px}.lvg td.n{font-size:15px}
.lvus{margin-top:10px;font-size:14px}.lvus button{border:0;background:none;color:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer;font:inherit;padding:0}
`;document.head.appendChild(st);

/* ---------- 標籤 ---------- */
EX.tag=c=>{const d=D(),r=d.risk||{},out=[];
  if((r.punish||{})[c])out.push('<span class="xt r" title="處置中，改成分盤撮合">處置</span>');
  else if((r.near||[]).includes(c))out.push('<span class="xt r" title="近 3 天多次被列注意，可能快被處置">快處置</span>');
  else if((r.notice||{})[c]&&r.notice[c][3])out.push('<span class="xt m" title="今天被列為注意股">注意</span>');
  const rv=(d.rev||{})[c];if(rv&&rv[5])out.push('<span class="xt g" title="月營收創近 12 個月新高">營收新高</span>');
  else if(rv&&rv[3]!=null&&rv[3]>=30)out.push(`<span class="xt g" title="月營收年增 ${fmt(rv[3],0)}%">營收+${fmt(rv[3],0)}%</span>`);
  const b=((d.big||{}).s||{})[c];if(b&&b[1]!=null&&b[1]>=1)out.push(`<span class="xt g" title="千張大戶持股比例本週增加 ${b[1]} 個百分點">大戶增</span>`);
  return out.join('')};

/* ---------- 版面插入 ---------- */
function section(id,html,after,before){const s=document.createElement('section');s.className='band';s.id=id;s.style.borderTop='6px solid var(--line)';s.innerHTML='<div class="wrap">'+html+'</div>';
  if(after){const a=$(after);if(a)a.after(s)}else if(before){const b=$(before);if(b)b.before(s)}return s}

/* ---------- 玩法雷達 ---------- */
const NM={ov:'隔日沖',dt:'當沖',sw:'波段',lt:'長期'};
function renderRegime(){const d=D(),R=d.regime;const el=$('regime');if(!el)return;
  if(!R){el.querySelector('.wrap').innerHTML='<h2>玩法雷達</h2><p class="note">下一次盤後更新後就會出現。</p>';return}
  const cls=l=>l==='適合'||l==='可以分批'?'ok':l==='先觀望'?'no':'mid';
  const cards=Object.keys(NM).map(k=>{const x={...R[k]};const V=verdict(k);const ruleL=x.l;x.l=V.l;return `<div class="rc ${cls(x.l)}"><h3>${NM[k]}<span class="num mute" style="font-size:14px">${x.s} 分</span></h3><div class="lb">${esc(x.l)}</div>${V.diff?`<div class="s" style="font-size:12px;color:var(--mute)">系統規則：${esc(ruleL)}；Claude 加入最新消息後調整</div>`:""}<div class="meter"><i style="width:${x.s}%"></i></div><ul>${x.why.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`}).join('');
  const AI=d.regimeAI;let ai='';
  if(AI){const stale=AI.date&&AI.date!==focusDay();ai=`<div class="aibox"><h3>Claude ${stale?'研判':'今日研判'} <span class="note" style="font-weight:400">${esc(AI.date||'')}${stale?`（這是 ${esc(AI.date.slice(5).replace('-','/'))} 盤前的看法；${esc(mdS(focusDay()))} 的判斷改用系統規則，已算進今天收盤資料）`:''}</span></h3>${(AI.text||[]).map(p=>`<p>${esc(p)}</p>`).join('')}
    ${AI.styles?`<table style="margin-top:8px"><tbody>${Object.keys(NM).filter(k=>AI.styles[k]).map(k=>`<tr><th style="width:5em">${NM[k]}</th><td>${esc(AI.styles[k])}</td></tr>`).join('')}</tbody></table>`:''}
    ${(AI.avoid||[]).length?`<p><b>Claude 認為先不要碰：</b>${AI.avoid.map(esc).join('；')}</p>`:''}
    ${(AI.sources||[]).length?`<p class="src">參考來源：${AI.sources.map(s=>`<a href="${esc(s[1])}" target="_blank" rel="noopener">${esc(s[0])}</a>`).join('、')}</p>`:''}</div>`}
  const f=R.facts||{};const fin=f.fin;
  const facts=[[f.fstreak?((f.fstreak>0?'連買 ':'連賣 ')+Math.abs(f.fstreak)+' 天'):'—','外資現貨'],[pm(f.f5)+' 億','外資近 5 日'],[fin?fmt(fin[1])+' 億':'—','融資餘額'+(fin?`（今天 ${pm(f.finChg,1)} 億）`:'')],
    [f.pcoi!=null?fmt(f.pcoi,1)+'%':'—','台指選擇權 P/C（未平倉）'],[f.nPunish!=null?f.nPunish+' 檔':'—','處置股'],[f.vol20!=null?fmt(f.vol20,0)+'%':'—','大盤 20 日波動度'+(f.volPct!=null?`（第 ${f.volPct} 百分位）`:'')],
    [f.breadth!=null?f.breadth+'%':'—','今天上漲家數比例'],[f.amtRatio!=null?fmt(f.amtRatio,2)+' 倍':'—','成交值 / 20 日平均']];
  const av=(R.avoid||[]);
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>玩法雷達：現在比較適合哪種做法</h2><span class="note" style="margin:0">${esc(R.asof)} 收盤資料・每天自動重算</span></div>
  <p style="margin:6px 0 0;max-width:78ch">把大盤趨勢、外資、波動度、成交值、融資、選擇權、處置股數量、重大事件和系統過去選股的實際成績放在一起看，判斷四種做法目前順不順。門檻不是寫死的，是跟過去的數據比排名。這是環境判斷，不是買賣指令。</p>
  <div class="rg">${cards}</div>${ai}
  <div class="two"><div><h3>先不要碰（系統自動找出）</h3>${av.length?`<div class="scroll"><table><tbody>${av.map(a=>`<tr><td><button class="nm-btn" data-q="${esc(a[0])}">${esc(a[1])}</button> <span class="mute">${esc(a[0])}</span></td><td style="font-size:14px">${esc(a[2])}</td></tr>`).join('')}</tbody></table></div>`:'<p class="note">今天沒有特別需要避開的股票。</p>'}
  <p class="note">條件：處置中、近 3 天多次被列注意（可能快被處置）、融資一天暴增但外資在賣。</p></div>
  <div><h3>市場溫度</h3><div class="facts">${facts.map(x=>`<div><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div>
  ${(R.events||[]).length?`<h3 style="margin-top:16px">接下來的重大事件</h3><ul class="cal">${R.events.map(e=>`<li><span class="dt">${esc(e[0].slice(5).replace('-','/'))}</span>　${esc(e[1])}</li>`).join('')}</ul>`:''}
  <p class="note">融資融券每天晚上 9:30 補更新；P/C 比率在台灣習慣上「越高代表賣權賣方越多、下檔支撐越強」，但要配合其他數據看。</p></div></div>`}

/* ---------- 盤前國際 ---------- */
EX.renderPre=()=>renderPre();function renderPre(){const d=D(),X=d.usx;const el=$('pre');if(!el)return;if(!X||!X.series){el.hidden=true;return}
  const S=X.series;const one=(k,n,u='')=>{const a=S[k];if(!a||a.length<2)return'';const v=a[a.length-1][1],c=(v/a[a.length-2][1]-1)*100;return `<div><span>${n}</span><b>${fmt(v,v<100?2:0)}${u}</b><em class="${k==='^VIX'||k==='^TNX'?'':sg(c)}">${pm(c,2)}%</em></div>`};
  const items=[one('^SOX','費城半導體'),one('^IXIC','那斯達克'),one('^GSPC','標普 500'),one('TSM','台積電 ADR'),one('NVDA','輝達'),one('^VIX','VIX 恐慌指數'),
    one('NQ=F','那斯達克期貨'),one('ES=F','標普期貨'),one('^TNX','美債 10 年','%'),one('^N225','日經 225'),one('^KS11','韓國綜合'),
    X.fx?`<div><span>美元兌台幣</span><b>${fmt(X.fx,3)}</b><em class="mute">ADR 溢價 ${pm(X.adrPrem,2)}%</em></div>`:''].join('');
  const sox=S['^SOX'];const c=sox&&sox.length>1?(sox[sox.length-1][1]/sox[sox.length-2][1]-1)*100:0;
  const tip=X.liveAt?`費半現在 ${pm(c,2)}%，美股還沒收盤，明早收盤後才算數。`:c<=-2?'費半前一晚大跌，台股今天開低的機率高；隔日沖留倉的部位要小心開盤賣壓，當沖不要急著搶第一根。':c>=2?'費半前一晚大漲，電子股今天容易開高；隔日沖的部位常可以趁開高先出，追高要留意開高走低。':'費半前一晚變化不大，今天台股比較看自己的籌碼與消息。';
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>${X.liveAt?'美股現在怎麼樣（影響明天台股）':'盤前：昨晚國際市場'}</h2><span class="note" style="margin:0">${esc(X.asof||'')}${X.liveAt?`・台灣 ${esc(X.liveAt)} 即時`:' 收盤'}</span></div><div class="pre">${items}</div><p class="note">${tip} 日經、韓股是前一個交易日收盤；期貨是更新當下的價格。台積電 ADR 溢價 = ADR 換算台幣後比台股貴多少。</p>`}

/* ---------- 樹狀熱力圖 ---------- */
function squarify(items,x,y,w,h){const out=[];let rest=items.filter(i=>i.v>0).sort((a,b)=>b.v-a.v);const tot=rest.reduce((a,b)=>a+b.v,0);if(!tot)return out;const sc=w*h/tot;rest.forEach(i=>i.a=i.v*sc);
  while(rest.length){const sh=Math.min(w,h);const worst=r=>{const s=r.reduce((a,b)=>a+b.a,0),mx=Math.max(...r.map(z=>z.a)),mn=Math.min(...r.map(z=>z.a));return Math.max(sh*sh*mx/(s*s),s*s/(sh*sh*mn))};
    let row=[rest[0]],i=1;while(i<rest.length&&worst([...row,rest[i]])<=worst(row)){row.push(rest[i]);i++}
    const s=row.reduce((a,b)=>a+b.a,0);
    if(w>=h){const cw=s/h;let cy=y;row.forEach(r=>{const rh=r.a/cw;out.push({...r,x,y:cy,w:cw,h:rh});cy+=rh});x+=cw;w-=cw}
    else{const rh=s/w;let cx=x;row.forEach(r=>{const rw=r.a/rh;out.push({...r,x:cx,y,w:rw,h:rh});cx+=rw});y+=rh;h-=rh}
    rest=rest.slice(i)}return out}
function heatColor(ch){const a=Math.min(1,Math.abs(ch)/5);const p=Math.round(25+a*75);return ch>0?`color-mix(in srgb,var(--up) ${p}%,#555)`:ch<0?`color-mix(in srgb,var(--dn) ${p}%,#555)`:'#666'}
function drawTree(el,rows,attr,maxGroups=14){/* rows: [code,name,ch,size,group] */
  const W=1000,H=el.clientHeight/el.clientWidth*1000||560;const G={};rows.forEach(r=>{(G[r[4]]=G[r[4]]||[]).push(r)});
  let groups=Object.entries(G).map(([g,a])=>({g,list:a,v:a.reduce((s,r)=>s+r[3],0)})).sort((a,b)=>b.v-a.v);
  if(groups.length>maxGroups){const keep=groups.slice(0,maxGroups-1),rest=groups.slice(maxGroups-1);keep.push({g:'其他',list:rest.flatMap(x=>x.list),v:rest.reduce((s,x)=>s+x.v,0)});groups=keep}
  const P=(v,t)=>(v/t*100).toFixed(3)+'%';let html='';
  squarify(groups,0,0,W,H).forEach(g=>{html+=`<div class="g" style="left:${P(g.x,W)};top:${P(g.y,H)};width:${P(g.w,W)};height:${P(g.h,H)}"><span>${esc(g.g)}</span></div>`;
    const pad=14;squarify(g.list.map(r=>({r,v:r[3]})),g.x,g.y+pad,g.w,Math.max(1,g.h-pad)).forEach(c=>{const r=c.r;const big=c.w>60&&c.h>34,mid=c.w>38&&c.h>22;
      html+=`<button ${attr}="${esc(r[0])}" style="left:${P(c.x,W)};top:${P(c.y,H)};width:${P(c.w,W)};height:${P(c.h,H)};background:${heatColor(r[2])}" title="${esc(r[1])} ${esc(r[0])} ${pm(r[2],2)}%" aria-label="${esc(r[1])} ${pm(r[2],2)}%">${mid?`<b>${esc(big?r[1]:r[1].slice(0,4))}</b>`:''}${big?`<i>${pm(r[2],1)}%</i>`:''}</button>`})});
  el.innerHTML=html}
const legend='<div class="tmleg"><span>跌 5%</span>'+[-5,-3,-1,0,1,3,5].map(v=>`<i style="background:${heatColor(v)}"></i>`).join('')+'<span>漲 5%</span><span style="margin-left:10px">方塊大小 = 成交值，點方塊可以看個股快覽</span></div>';
function renderHeat(){const d=D(),el=$('heat');if(!el)return;if(!d.heat||!d.heat.length){el.hidden=true;return}
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>今日熱力圖：資金流向哪裡</h2><span class="note" style="margin:0">成交值前 ${d.heat.length} 大上市股票，依產業分組</span></div><div class="tm" id="tmTW"></div>${legend}`;
  const go=()=>drawTree($('tmTW'),d.heat,'data-q');go();let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(go,200)})}
const USSEC={AAPL:'科技硬體',MSFT:'軟體',NVDA:'半導體',AMZN:'電商零售',GOOGL:'網路媒體',META:'網路媒體',AVGO:'半導體',TSLA:'汽車',  'BRK-B':'金融',JPM:'金融',LLY:'醫療',V:'金融',UNH:'醫療',XOM:'能源',MA:'金融',COST:'電商零售',HD:'電商零售',PG:'消費品',JNJ:'醫療',WMT:'電商零售',NFLX:'網路媒體',ABBV:'醫療',BAC:'金融',CRM:'軟體',ORCL:'軟體',CVX:'能源',KO:'消費品',MRK:'醫療',AMD:'半導體',PEP:'消費品',TMO:'醫療',ADBE:'軟體',CSCO:'科技硬體',LIN:'工業',ACN:'軟體',MCD:'消費品',ABT:'醫療',WFC:'金融',DHR:'醫療',TXN:'半導體',QCOM:'半導體',INTU:'軟體',AMGN:'醫療',IBM:'軟體',GE:'工業',CAT:'工業',PM:'消費品',NOW:'軟體',ISRG:'醫療',AMAT:'半導體',UNP:'工業',SPGI:'金融',GS:'金融',MS:'金融',BKNG:'網路媒體',HON:'工業',LOW:'電商零售',RTX:'工業',BLK:'金融',PFE:'醫療',T:'電信',VZ:'電信',NEE:'公用事業',SBUX:'消費品',MU:'半導體',LRCX:'半導體',ADI:'半導體',KLAC:'半導體',PANW:'資安',SNPS:'軟體',CDNS:'軟體',MRVL:'半導體',ASML:'半導體',TSM:'半導體',ARM:'半導體',SMCI:'科技硬體',DELL:'科技硬體',ANET:'科技硬體',PLTR:'軟體',UBER:'網路媒體',ABNB:'網路媒體',SHOP:'電商零售',COIN:'金融',MSTR:'軟體',INTC:'半導體',DIS:'網路媒體',NKE:'消費品',BA:'工業',PYPL:'金融',CMG:'消費品',DE:'工業',ADP:'軟體',MDLZ:'消費品',GILD:'醫療',REGN:'醫療',VRTX:'醫療',ZS:'資安',CRWD:'資安',DDOG:'軟體',SNOW:'軟體',NET:'資安',MELI:'電商零售',ANT:'軟體',SPCX:'工業'};
async function renderUSHeat(){const el=$('u_heat');if(!el||el.dataset.done)return;el.dataset.done='1';
  let U=null;try{U=await fetch('data/us.json?t='+Date.now()).then(r=>r.json())}catch(e){}EX.US=U;if(!U||!U.all){el.hidden=true;return}
  const rows=Object.values(U.all).filter(x=>x.dv).map(x=>[x.c,x.n||x.c,x.ch||0,x.dv,USSEC[x.c]||'其他']);
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>美股熱力圖</h2><span class="note" style="margin:0">${rows.length} 檔大型股・方塊大小 = 20 日平均成交額</span></div><div class="tm" id="tmUS"></div>${legend.replace('看個股快覽','看美股個股快覽')}`;
  const go=()=>drawTree($('tmUS'),rows,'data-uq',12);go();let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(go,200)});renderPort()}

/* ---------- 推薦成績單 ---------- */
function renderTrack(){const d=D(),T=d.track,el=$('track');if(!el)return;
  const since=T&&T.since?T.since.slice(4,6)+'/'+T.since.slice(6):'今天';
  const ov=T&&T.ov,dt=T&&T.dt,lt=T&&T.lt;
  const box1=ov?`<b class="n ${ov.winOpen>=50?'up':'dn'}">${ov.winOpen}%</b><span class="mute">隔天開高的比例（${ov.n} 筆、${ov.days} 天）</span>
    <table><tbody><tr><th>平均開盤報酬</th><td class="n ${sg(ov.avgOpen)}">${pm(ov.avgOpen,2)}%</td></tr><tr><th>平均收盤報酬</th><td class="n ${sg(ov.avgClose)}">${pm(ov.avgClose,2)}%</td></tr><tr><th>平均最高可到</th><td class="n ${sg(ov.avgHigh)}">${pm(ov.avgHigh,2)}%</td></tr></tbody></table>
    <p class="note">${ov.avgOpen>ov.avgClose?'開盤賣通常比收盤賣好，符合隔日沖「開高就走」的做法。':'最近收盤比開盤好，強勢股有延續性。'}</p>`:'<b class="n">—</b><span class="mute">還沒有結果</span>';
  const box2=dt?`<b class="n">${fmt(dt.avgAmp,2)}%</b><span class="mute">隔天平均振幅（${dt.n} 筆）</span><table><tbody><tr><th>振幅 3% 以上的比例</th><td class="n">${dt.ampOver3}%</td></tr></tbody></table><p class="note">當沖清單看的是「有沒有波動可以做」，不看方向。</p>`:'<b class="n">—</b><span class="mute">還沒有結果</span>';
  const box3=lt?`<b class="n ${lt.win>=50?'up':'dn'}">${lt.win}%</b><span class="mute">20 個交易日後上漲的比例（${lt.n} 筆）</span><table><tbody><tr><th>平均 20 日報酬</th><td class="n ${sg(lt.avg)}">${pm(lt.avg,2)}%</td></tr></tbody></table>`:'<b class="n">—</b><span class="mute">要累積 20 個交易日才會有第一筆</span>';
  const daily=ov&&ov.daily&&ov.daily.length?`<h3 style="margin-top:18px">隔日沖清單每天的平均開盤報酬</h3><div class="bars">${ov.daily.slice().reverse().map(x=>{const w=Math.min(50,Math.abs(x[1])/4*50);return `<div class="brow"><span>${x[0].slice(4,6)}/${x[0].slice(6)}</span><div class="track"><i style="left:${x[1]>=0?50:50-w}%;width:${w}%;background:${x[1]>=0?'var(--up)':'var(--dn)'}"></i></div><span class="v ${sg(x[1])}">${pm(x[1],2)}%</span></div>`}).join('')}</div>`:'';
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>推薦成績單：系統選的股票後來怎麼了</h2><span class="note" style="margin:0">從 ${since} 開始記錄・每天各取前 10 檔</span></div>
  <p style="margin:6px 0 0;max-width:76ch">每天收盤把三份清單存下來，下一個交易日用實際的開盤、最高、收盤價算結果。這樣可以知道條件選股是不是真的有用，玩法雷達也會參考這個成績自動調整。</p>
  <div class="tk"><div><h3>隔日沖</h3>${box1}</div><div><h3>當沖</h3>${box2}</div><div><h3>長期</h3>${box3}</div></div>${daily}
  <p class="note">計算方式：隔日沖、當沖用「選出當天收盤價」買進；沒有算手續費和證交稅（一買一賣大約 0.4% 到 0.6%）。過去成績不代表未來。</p>`}

/* ---------- 我的持股 ---------- */
let PORT=[];try{PORT=JSON.parse(localStorage.getItem('tw-port')||'[]')}catch(e){}
let FEE={disc:1,minLot:20,minOdd:1};try{Object.assign(FEE,JSON.parse(localStorage.getItem('tw-port-fee')||'{}'))}catch(e){}
const savePort=()=>{try{localStorage.setItem('tw-port',JSON.stringify(PORT));localStorage.setItem('tw-port-fee',JSON.stringify(FEE))}catch(e){}};
let MIS={};
async function pullMis(){}
function priceOf(p){const d=D();if(p.m==='us'){const U=EX.US;const a=U&&U.all&&U.all[p.c];return a?{p:a.p,ch:a.ch,n:a.n||p.c}:{p:null}}
  const lq=((window.TWLIVE||{}).q||{})[p.c];const m=lq&&lq.p?{p:lq.p,y:lq.y,n:lq.n}:null;const close=(d.close||{})[p.c];const nm=(d.names||{})[p.c]||(m&&m.n)||p.c;
  if(m&&m.p)return{p:m.p,ch:m.y?(m.p/m.y-1)*100:null,n:nm,live:true};
  const h=(d.heat||[]).find(r=>r[0]===p.c);const st=(d.stocks||{})[p.c];const sr=st&&st.r;const last=sr&&sr.length?sr[sr.length-1][4]:null;const pv=sr&&sr.length>1?sr[sr.length-2][4]:null;return{p:close??last,ch:h?h[2]:(last&&pv?(last/pv-1)*100:null),n:nm||(st&&st.n)}}
function sellCost(p,v){if(p.m!=='tw')return 0;const odd=p.q%1000!==0;const fee=Math.max(v*0.001425*FEE.disc,odd?FEE.minOdd:FEE.minLot);const tax=v*(/^00/.test(p.c)?0.001:0.003);return Math.round(fee)+Math.round(tax)}
function buyCost(p){if(p.m!=='tw')return 0;const v=p.q*p.cost;const odd=p.q%1000!==0;return Math.round(Math.max(v*0.001425*FEE.disc,odd?FEE.minOdd:FEE.minLot))}
function renderPort(){const el=$('port');if(!el)return;const d=D();const fx=(d.usx||{}).fx||32;
  let tc=0,tv=0,tday=0;const rows=PORT.map((p,i)=>{const q=priceOf(p);const rate=p.m==='us'?fx:1;const cost=p.q*p.cost*rate+buyCost(p);
    if(q.p==null)return `<tr><td>${esc(p.c)}</td><td class="n">${fmt(p.q)}</td><td class="n">${px(p.cost)}</td><td colspan="5" class="mute">還沒有這檔的價格</td><td><button class="x" data-del="${i}" aria-label="刪除">×</button></td></tr>`;
    const val=p.q*q.p*rate;const net=val-sellCost(p,p.q*q.p);const pl=net-cost;tc+=cost;tv+=net;if(q.ch!=null)tday+=val-val/(1+q.ch/100);
    return `<tr><td><button class="nm-btn" ${p.m==='us'?'data-uq':'data-q'}="${esc(p.c)}">${esc(q.n)}</button> <span class="mute">${esc(p.c)}${p.m==='us'?'（美）':''}</span></td><td class="n">${fmt(p.q)}</td><td class="n">${px(p.cost)}</td><td class="n">${px(q.p)}${q.live?' <span class="xt m">盤中</span>':''}</td><td class="n ${sg(q.ch)}">${q.ch==null?'—':pm(q.ch,2)+'%'}</td><td class="n">${fmt(val)}</td><td class="n ${sg(pl)}">${pm(pl)}</td><td class="n ${sg(pl)}">${pm(pl/cost*100,2)}%</td><td><button class="x" data-del="${i}" aria-label="刪除 ${esc(q.n)}">×</button></td></tr>`}).join('');
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>我的持股</h2><span class="note" style="margin:0">存在這台裝置・台幣計價</span></div>
  <div class="pf"><form id="pfForm"><label>市場<select id="pfM"><option value="tw">台股</option><option value="us">美股</option></select></label><label>代號<input id="pfC" placeholder="2330 或 NVDA" maxlength="8" required></label><label>股數（零股照填）<input id="pfQ" inputmode="decimal" placeholder="例如 50" required></label><label>每股成本<input id="pfP" inputmode="decimal" placeholder="例如 1025" required></label><button class="btn pri" type="submit">加入</button></form>
  ${PORT.length?`<div class="scroll" style="margin-top:12px"><table><thead><tr><th>股票</th><th class="n">股數</th><th class="n">成本</th><th class="n">現價</th><th class="n">今日</th><th class="n">市值</th><th class="n">損益（扣費稅）</th><th class="n">報酬率</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="tot"><div><b>${fmt(tv)}</b><span>賣掉後大約可拿回（元）</span></div><div><b class="${sg(tv-tc)}">${pm(tv-tc)}</b><span>總損益（元）・${tc?pm((tv-tc)/tc*100,2)+'%':''}</span></div><div><b class="${sg(tday)}">${pm(tday)}</b><span>今日損益（元）</span></div></div>`:'<p class="note">還沒有持股。輸入代號、股數和成本就能自動算損益，台股會扣掉賣出的手續費和證交稅。</p>'}
  <details style="margin-top:12px"><summary>手續費設定</summary><div class="pf"><form id="pfFee" style="grid-template-columns:repeat(3,minmax(0,1fr)) auto"><label>手續費折數（例：2.8 折填 0.28）<input id="fD" inputmode="decimal" value="${FEE.disc}"></label><label>整股最低手續費（元）<input id="fL" inputmode="numeric" value="${FEE.minLot}"></label><label>零股最低手續費（元）<input id="fO" inputmode="numeric" value="${FEE.minOdd}"></label><button class="btn" type="submit">儲存</button></form>
  <p class="note">台股手續費 0.1425% 乘以折數，證交稅股票 0.3%、ETF 0.1%（當沖股票 0.15%）。美股的複委託手續費每家不同，這裡沒有扣，匯率用 ${fmt(fx,2)}。</p></div></details></div>`;
  $('pfForm').onsubmit=e=>{e.preventDefault();const m=$('pfM').value,c=$('pfC').value.trim().toUpperCase(),q=parseFloat($('pfQ').value),cost=parseFloat($('pfP').value);if(!c||!(q>0)||!(cost>0))return;PORT.push({m,c,q,cost});savePort();renderPort();if(m==='tw')pullMis();if(m==='us'&&!EX.US)loadUS()};
  $('pfFee').onsubmit=e=>{e.preventDefault();FEE.disc=parseFloat($('fD').value)||1;FEE.minLot=parseFloat($('fL').value)||0;FEE.minOdd=parseFloat($('fO').value)||0;savePort();renderPort()};
  el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{PORT.splice(+b.dataset.del,1);savePort();renderPort()})}
async function loadUS(){if(EX.US)return;try{EX.US=await fetch('data/us.json?t='+Date.now()).then(r=>r.json())}catch(e){}renderPort()}

/* ---------- 個股補充（自選股詳情底下） ---------- */
function exCard(c){const d=D();const m=((d.margin||{}).s||{})[c],rv=(d.rev||{})[c],b=((d.big||{}).s||{})[c],r=d.risk||{};
  const pun=(r.punish||{})[c],no=(r.notice||{})[c];const ex=(d.exr||[]).filter(x=>x[1]===c);
  if(!m&&!rv&&!b&&!pun&&!no&&!ex.length)return'';
  const cell=(v,l)=>`<div><b>${v}</b><span>${l}</span></div>`;const g=[];
  if(rv){g.push(cell(`${fmt(rv[1],1)} 億`,`${rv[0].slice(0,3)}/${rv[0].slice(3)} 月營收${rv[5]?' <span class="xt g">創新高</span>':''}`),cell(`<span class="${sg(rv[3])}">${pm(rv[3],1)}%</span>`,'營收年增率'),cell(`<span class="${sg(rv[2])}">${pm(rv[2],1)}%</span>`,'營收月增率'),cell(`<span class="${sg(rv[4])}">${pm(rv[4],1)}%</span>`,'今年累計年增'))}
  if(m){const ratio=m[0]?m[2]/m[0]*100:0;g.push(cell(`${fmt(m[0])} 張`,`融資餘額（今天 ${pm(m[1])}）`),cell(`${fmt(m[2])} 張`,`融券餘額（今天 ${pm(m[3])}）`),cell(`${fmt(ratio,1)}%`,'券資比'))}
  if(b)g.push(cell(`${fmt(b[0],2)}%`,`千張大戶持股${b[1]!=null?`（本週 ${pm(b[1],2)}）`:''}`),cell(b[2]!=null?`<span class="${sg(-b[2])}">${pm(b[2],2)}%</span>`:'—','股東人數週變化（減少=籌碼集中）'));
  let warn='';if(pun)warn=`<p class="warn">處置中：${esc(pun[1])}，${esc(pun[3])}。處置期間成交量和流動性會變差，不適合當沖。</p>`;else if(no)warn=`<p class="warn">近 5 個交易日被列為注意股 ${no[1]} 次：${esc(no[2])}</p>`;
  const exr=ex.length?`<p class="note">除權息：${ex.map(x=>`${x[0].slice(4,6)}/${x[0].slice(6)} 除${esc(x[3])}${x[4]?`，現金 ${fmt(x[4],2)} 元`:''}`).join('；')}</p>`:'';
  return `<div class="excard"><h3>籌碼與基本面補充</h3><div class="g4">${g.join('')}</div>${warn}${exr}<p class="note">融資融券是 ${esc((d.margin||{}).date||'')} 的資料、千張大戶是集保 ${esc((d.big||{}).week||'')} 那週。</p></div>`}
function hookDetail(){const det=$('detail');if(!det)return;const add=()=>{if(det.querySelector('.excard'))return;const c=window.TWCUR||'';if(!c)return;const h=exCard(c);if(h)det.insertAdjacentHTML('beforeend',h)};
  const addLv=()=>{const c=window.TWCUR||'';if(!c||det.querySelector('.lvcard'))return;const st=(D().stocks||{})[c];const r=st&&st.r;if(!r||r.length<30)return;const anchor=det.querySelector('.chips')||det.querySelector('.dhead');const h=twCard(c,r).html;if(anchor)anchor.insertAdjacentHTML('afterend',h);else det.insertAdjacentHTML('afterbegin',h)};
  const addEv=()=>{const c=window.TWCUR||'';if(!c||det.querySelector('.evbox'))return;loadEvents().then(E=>{if(!det.querySelector('.evbox')&&window.TWCUR===c)det.insertAdjacentHTML('beforeend',evHTML(c,E))})};
  new MutationObserver(()=>{addLv();add();addEv()}).observe(det,{childList:true});addLv();add();addEv()}

/* ---------- 除權息預告（行事曆旁） ---------- */
function renderExr(){const d=D();const cal=$('calList');if(!cal||!d.exr||$('exrList'))return;let today='';try{today=d.asof.replace(/-/g,'')}catch(e){}
  const w=new Set(d.watch||[]);let mine=[];try{mine=JSON.parse(localStorage.getItem('tw-watch')||'[]')}catch(e){}mine.forEach(c=>w.add(c));PORT.forEach(p=>w.add(p.c));
  const up=d.exr.filter(x=>x[0]>=today);const list=[...up.filter(x=>w.has(x[1])),...up.filter(x=>!w.has(x[1])&&/^\d{4}$/.test(x[1]))].slice(0,10);if(!list.length)return;
  cal.insertAdjacentHTML('afterend',`<h3 style="margin:20px 0 10px">除權息預告</h3><ul class="cal" id="exrList">${list.map(x=>`<li><span class="dt">${x[0].slice(4,6)}/${x[0].slice(6)}</span>　<button class="nm-btn" data-q="${esc(x[1])}">${esc(x[2])}</button> <span class="mute">${esc(x[1])}</span> 除${esc(x[3])}${x[4]?`・現金 ${fmt(x[4],2)} 元`:''}${w.has(x[1])?' <span class="xt r">你的股票</span>':''}</li>`).join('')}</ul><p class="note">資料來自證交所除權除息預告表；單筆股利超過 2 萬元會被扣 2.11% 二代健保補充保費。</p>`)}

/* ---------- 盤中即時清單 ---------- */
let IT=null;
const ITN={rd:'當沖推薦',ro:'隔日沖推薦',jump:'盤中急拉',ov:'隔日沖候選',dt:'當沖熱門',lu:'漲停',ld:'跌停',hot:'成交值排行'};
EX.onLive=function(j){try{renderIntra(j);renderPlan(j);renderPort()}catch(e){console.warn(e)}};
function renderIntra(j){const P=$('picks');if(!P)return;let box=$('intra');if(!box){const w=P.querySelector('.wrap');const tabs=w&&w.querySelector('.pk-tabs');if(!tabs)return;box=document.createElement('div');box.id='intra';box.className='intra';tabs.before(box);
    box.addEventListener('click',e=>{const b=e.target.closest('[data-it]');if(b){IT=b.dataset.it;renderIntra(window.TWLIVE)}})}
  const d=D();const I=j&&j.intra;const today=new Date(Date.now()+480*60000).toISOString().slice(0,10);
  if(!I){box.innerHTML='<div class="ih"><h3>盤中即時清單</h3><span class="note" style="margin:0">交易日 09:00 到 13:30 會出現，約每 1.5 分鐘更新</span></div><p class="note">現在不是交易時間，下面是昨天收盤後的條件選股。</p>';return}
  const hm=j.t?+j.t.slice(11,13)*60+ +j.t.slice(14,16):0;const live=j.t&&j.t.slice(0,10)===today&&hm>=540&&hm<=820;
  if(!IT||!(IT in ITN))IT=(I.rd?(hm>=750?'ro':'rd'):'ov');
  const list=(IT==='rd'||IT==='ro')?adjust(I[IT]):(I[IT]||[]);
  const PL=IT==='rd'||IT==='ro';const xt=x=>x.x==='otc'?' <span class="xt">上櫃</span>':'';
  const nmc=x=>`<button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button> <span class="mute">${esc(x.c)}</span>${xt(x)}${EX.tag(x.c)}${x.st?`<div class="s" style="white-space:nowrap"><span style="color:#d97706">${'★'.repeat(x.st)}${'☆'.repeat(5-x.st)}</span> ${x.ok?'<span class="xt g">符合條件</span>':'<span class="xt">接近條件</span>'}${x.lu?' <span class="xt r">鎖漲停</span>':''}${x.av?' <span class="xt r">⚠ 要避開</span>':''}</div>`:''}`;
  const head=PL?'<tr><th>#</th><th>股票</th><th class="n">現價</th><th class="n">漲跌</th><th class="n">'+(IT==='rd'?'拉回買點':'收盤前參考')+'</th><th class="n">停損</th><th class="n">目標</th><th class="n">量比</th><th class="n">委買/委賣</th><th>為什麼</th></tr>'
    :IT==='jump'?'<tr><th>#</th><th>股票</th><th class="n">現價</th><th class="n">今天</th><th class="n">近 5 分鐘</th><th class="n">這幾分鐘量（倍）</th><th class="n">成交值(億)</th><th class="n">委買/委賣</th></tr>'
    :'<tr><th>#</th><th>股票</th><th class="n">現價</th><th class="n">漲跌</th><th class="n">成交值(億)</th><th class="n">量比(估)</th><th class="n">振幅</th><th class="n">離最高</th><th class="n">委買/委賣</th></tr>';
  const imbc=x=>`<td class="n ${x.imb>=1.3?'up':x.imb!=null&&x.imb<0.77?'dn':''}">${x.imb==null?'—':fmt(x.imb,2)}</td>`;
  const rows=list.map((x,i)=>PL?`<tr><td class="n">${i+1}</td><td>${nmc(x)}</td><td class="n">${px(x.p)}</td><td class="n ${sg(x.ch)}">${pm(x.ch,2)}%</td><td class="n"><b>${px(x.e)}</b></td><td class="n dn">${px(x.sl)}</td><td class="n up">${px(x.tg)}${x.tg2&&x.tg2>x.tg?' / '+px(x.tg2):''}</td><td class="n">${x.vr==null?'—':fmt(x.vr,1)}</td>${imbc(x)}<td class="s" style="min-width:180px">${esc(x.why||'')}${IT==='ro'?btHTML(x,'ov'):''}</td></tr>`
    :IT==='jump'?`<tr><td class="n">${i+1}</td><td>${nmc(x)}</td><td class="n">${px(x.p)}</td><td class="n ${sg(x.ch)}">${pm(x.ch,2)}%</td><td class="n up">${pm(x.mo,2)}%</td><td class="n">${fmt(x.dv,1)}</td><td class="n">${fmt(x.amt,1)}</td>${imbc(x)}</tr>`
    :`<tr><td class="n">${i+1}</td><td>${nmc(x)}</td><td class="n">${px(x.p)}</td><td class="n ${sg(x.ch)}">${pm(x.ch,2)}%</td><td class="n">${fmt(x.amt,1)}</td><td class="n">${x.vr==null?'—':fmt(x.vr,2)}</td><td class="n">${fmt(x.amp,1)}%</td><td class="n">${fmt(x.nh,1)}%</td>${imbc(x)}</tr>`).join('');
  const tip={rd:'條件：漲 1.5% 到 8.5%、站在開盤價上、在今天區間 65% 以上的高檔、量比 1.5 倍以上、委買不少於委賣、成交值夠大（上市 3 億、上櫃 1.5 億）。買點是「拉回到開盤價或今天區間 6 成位置」，不是現在追價；跌破停損就出場。',ro:'條件：漲 3% 到 9.5%、離今天最高 1.2% 以內、量比 1.5 倍以上、委買不少於委賣、沒有鎖漲停。做法是收盤前買、隔天早盤開高就賣；停損用今天最低或 -3%。12:30 以後比較準。',jump:'最近約 5 分鐘漲 1.5% 以上，而且這幾分鐘的量是今天平均速度的 2.5 倍以上。急拉後常常回測，追價要小量，跌回拉之前的價格就代表失敗。',ov:'條件：現在漲 2.5% 到 9.5%、離今天最高 1.5% 以內、量比（跟昨天同時間估算）1.3 倍以上、成交值 3 億以上，已排除處置與快處置股。'+(I.phase==='尾盤'?'現在是尾盤，最接近收盤後的結果。':'13:00 以後比較準，太早進場容易被洗。'),
    dt:'條件：成交值 3 億以上、今天振幅 2.5% 以上、股價 20 元以上，依振幅和成交值排序。只代表「現在波動大、好進出」，不代表方向；是否可當沖請以券商為準。',lu:'目前鎖在漲停價的股票。',ld:'目前在跌停價的股票。',hot:'今天到目前成交值最大的股票。'}[IT];
  box.innerHTML=`<div class="ih"><h3>${live?'<span class="dot"></span>':''}盤中即時清單（${esc(I.phase)}）</h3><span class="note" style="margin:0">${live?'更新於 '+esc(j.t.slice(11,16))+'・約每 1.5 分鐘更新、網頁每分鐘自動刷新':'上次盤中資料 '+esc((j.t||'').slice(5,16))}</span></div>
  <div class="pk-tabs" style="margin:10px 0">${Object.keys(ITN).map(k=>`<button class="tab" data-it="${k}" aria-pressed="${k===IT}">${ITN[k]}（${(k==='rd'||k==='ro')?((I[k]||[]).length?((I['n'+k]||0)+' 符合／排 '+(I[k]||[]).length):'0'):(I['n'+k]!=null?I['n'+k]:(I[k]||[]).length)}）</button>`).join('')}</div>
  <p class="note" style="margin:0 0 8px">${tip}</p>
  <div class="scroll"><table><thead>${head}</thead><tbody>${rows||'<tr><td colspan="10" class="mute" style="padding:12px 4px">目前沒有股票符合。</td></tr>'}</tbody></table></div>
  <p class="note">涵蓋成交值較大的約 ${I.n} 檔股票（其中上櫃 ${I.notc||0} 檔）；量比是用「到目前的成交值 ÷（昨天成交值 × 已經過的交易時間比例）」估算的；委買/委賣是最佳五檔掛買張數 ÷ 掛賣張數，大於 1.3 代表買方掛單比較多（但掛單可能是假單，要配合成交看）。</p>`}

/* ---------- 個股：最近發生 / 接下來會發生 ---------- */
let EVP=null;
function loadEvents(){if(!EVP)EVP=fetch('data/events.json?t='+Date.now()).then(r=>r.ok?r.json():{}).catch(()=>({}));return EVP}
const ymd2=s=>s?s.slice(4,6)+'/'+s.slice(6,8):'';
function evHTML(c,E){const d=D();const past=[],future=[];
  const r=d.risk||{};const pun=(r.punish||{})[c],no=(r.notice||{})[c];
  if(pun){past.push(['處置中',`被列為處置股（${pun[1]}，${pun[3]}），期間交易受限`,'r']);const end=(pun[1].split('～')[1]||'');future.push([end,'處置期間結束（之後恢復正常撮合，常有資金回流或解禁賣壓）'])}
  else if(no)past.push(['注意股',`近 5 個交易日被列注意 ${no[1]} 次：${no[2]}`,'r']);
  const rv=(d.rev||{})[c];if(rv)past.push([rv[0].slice(0,3)+'/'+rv[0].slice(3)+' 營收',`月營收 ${fmt(rv[1],1)} 億元，年增 ${pm(rv[3],1)}%、月增 ${pm(rv[2],1)}%${rv[5]?'，創近 12 個月新高':''}`,rv[3]>0?'g':'']);
  const ia=(d.instAll||{})[c];if(ia)past.push(['法人',`外資近 5 日${ia[0]>=0?'買超':'賣超'} ${fmt(Math.abs(ia[0]))} 張、20 日${ia[1]>=0?'買超':'賣超'} ${fmt(Math.abs(ia[1]))} 張；投信近 5 日 ${pm(ia[2])} 張${ia[6]?`；外資${ia[6]>0?'連買':'連賣'} ${Math.abs(ia[6])} 天`:''}`,'']);
  const m=((d.margin||{}).s||{})[c];if(m&&m[0]){const base=m[0]-m[1];if(base>0&&Math.abs(m[1]/base)>=0.03)past.push(['融資',`融資一天${m[1]>0?'增加':'減少'} ${fmt(Math.abs(m[1]))} 張（${pm(m[1]/base*100,1)}%）`,m[1]>0?'r':''])}
  const b=((d.big||{}).s||{})[c];if(b&&b[1]!=null&&Math.abs(b[1])>=0.5)past.push(['大戶',`千張大戶持股本週 ${pm(b[1],2)} 個百分點（${fmt(b[0],1)}%）`,b[1]>0?'g':'r']);
  const mi=(E.mi||{})[c]||[];const nw=(E.news||{})[c]||[];
  (d.exr||[]).filter(x=>x[1]===c&&x[0]>=d.asof.replace(/-/g,'')).forEach(x=>future.push([ymd2(x[0]),`除${x[3]}${x[4]?`，現金股利 ${fmt(x[4],2)} 元`:''}（除息前一天買進才領得到）`]));
  const agm=(E.agm||{})[c];if(agm)future.push([ymd2(agm[0]),`股東${agm[1]}${agm[2]?'（'+agm[2]+'）':''}`]);
  const t=new Date(d.asof);const nm=new Date(t.getFullYear(),t.getMonth()+(t.getDate()>=10?1:0),10);future.push([`${nm.getMonth()+1}/10 前`,`公布 ${nm.getMonth()===0?12:nm.getMonth()} 月營收`]);
  ((d.regime||{}).events||[]).forEach(e=>future.push([e[0].slice(5).replace('-','/'),e[1]+'（大盤事件）']));
  const tag=x=>x==='r'?'<span class="xt r">注意</span>':x==='g'?'<span class="xt g">偏多</span>':'';
  const bd=t=>t==='利多'?'<span class="bd up">利多</span>':t==='利空'?'<span class="bd dn">利空</span>':'';
  const pn=nw.filter(n=>n[1]==='利多').length,nn=nw.filter(n=>n[1]==='利空').length;
  const sum=nw.length?`近 7 天抓到 ${nw.length} 則新聞：利多 ${pn}、利空 ${nn}${pn>nn?'，消息面偏正面':nn>pn?'，消息面偏負面':''}。`:'';
  return `<div class="evbox">${window.PRO?PRO.block(c):''}<h4>最近發生的事</h4>${sum?`<p class="note" style="margin:0 0 6px">${sum}</p>`:''}<ul>${past.map(x=>`<li><span class="d">${esc(x[0])}</span><span>${esc(x[1])}${tag(x[2])}</span></li>`).join('')}
  ${mi.slice(0,5).map(x=>`<li><span class="d">${ymd2(x[0])} 公告</span><span><a href="https://mopsov.twse.com.tw/mops/web/t146sb05?step=1&firstin=Y&co_id=${encodeURIComponent(c)}" target="_blank" rel="noopener">${esc(x[2])}</a>${x[3]?`<div class="s">${esc(x[3])}</div>`:''}</span></li>`).join('')}
  ${nw.slice(0,6).map(x=>`<li><span class="d">${esc(x[0].slice(0,5))}</span><span>${bd(x[1])}<a href="${esc(x[4])}" target="_blank" rel="noopener">${esc(x[2])}</a> <span class="s">${esc(x[3])}</span></span></li>`).join('')}</ul>
  ${!mi.length&&!nw.length?`<p class="note">這檔最近沒有抓到公司公告或新聞（新聞只預先抓成交值較大、清單裡和自選股的約 250 檔）。<a href="https://www.google.com/search?tbm=nws&q=${encodeURIComponent(c+' '+((d.names||{})[c]||''))}" target="_blank" rel="noopener">用 Google 新聞查</a></p>`:''}
  <h4>接下來會發生</h4><ul>${future.map(x=>`<li><span class="d">${esc(x[0])}</span><span>${esc(x[1])}</span></li>`).join('')}</ul>
  <p class="s" style="margin:6px 0 0">公司公告來自證交所每日重大訊息、新聞來自 Google 新聞（利多利空用關鍵字判斷）${E.newsAt?'，新聞更新於 '+esc(E.newsAt):''}。</p></div>`}
function hookQuick(){document.addEventListener('click',e=>{const q=e.target.closest('[data-q]');if(q)EX.qCode=q.dataset.q;else if(e.target.closest('[data-uq]'))EX.qCode=null},true);
  if(window.TWQ&&!window.TWQ._ex){const o=window.TWQ;window.TWQ=c=>{EX.qCode=c;return o(c)};window.TWQ._ex=1}
  let busy=false;new MutationObserver(()=>{if(busy)return;const b=document.querySelector('.qv-body');const c=EX.qCode;if(b&&c&&b.querySelector('.qv-head'))try{EX.ensureQuickCard(b,c)}catch(e){console.warn(e)}if(!b||!c||b.querySelector('.evbox')||!b.children.length)return;busy=true;
    loadEvents().then(E=>{if(!b.querySelector('.evbox')&&EX.qCode===c){const first=b.querySelector('.lvcard')||b.firstElementChild;if(first)first.insertAdjacentHTML('afterend',evHTML(c,E));else b.insertAdjacentHTML('afterbegin',evHTML(c,E))}busy=false})}).observe(document.body,{childList:true,subtree:true})}

/* ---------- 價位卡：現價、支撐壓力、買點、停損、目標、賣點、ADR 與相關美股 ---------- */
const ADR={'2330':['TSM',5],'2303':['UMC',5],'3711':['ASX',2],'2412':['CHT',10]};
function tick(v,us){if(us)return Math.round(v*100)/100;const t=v<10?.01:v<50?.05:v<100?.1:v<500?.5:v<1000?1:5;return Math.round(v/t)*t}
function levels(r,p,us){const c=r.map(z=>z[4]),L=r.length-1;const sma=n=>c.length>=n?c.slice(-n).reduce((a,b)=>a+b,0)/n:null;
  const hi=n=>Math.max(...r.slice(-n).map(z=>z[2])),lo=n=>Math.min(...r.slice(-n).map(z=>z[3]));
  let tr=[];for(let i=Math.max(1,L-13);i<=L;i++)tr.push(Math.max(r[i][2]-r[i][3],Math.abs(r[i][2]-c[i-1]),Math.abs(r[i][3]-c[i-1])));const atr=tr.reduce((a,b)=>a+b,0)/tr.length;
  const m5=sma(5),m20=sma(20),m60=sma(60);p=p||c[L];
  const cand=[['20 日線',m20],['60 日線',m60],['5 日線',m5],['近 20 日低點',lo(20)],['近 60 日低點',lo(Math.min(60,r.length))],['近 20 日高點',hi(20)],['近 60 日高點',hi(Math.min(60,r.length))],['昨天最高',r[L-1][2]],['昨天最低',r[L-1][3]]].filter(x=>x[1]);
  const uniq=a=>{const o=[];a.forEach(x=>{if(!o.some(y=>Math.abs(y[1]/x[1]-1)<0.008))o.push(x)});return o};
  let sup=uniq(cand.filter(x=>x[1]<p*0.998).sort((a,b)=>b[1]-a[1])).slice(0,2),res=uniq(cand.filter(x=>x[1]>p*1.002).sort((a,b)=>a[1]-b[1])).slice(0,2);
  if(!sup.length)sup=[['用波動推算',p-2*atr]];if(sup.length<2)sup.push(['用波動推算',sup[0][1]-1.5*atr]);
  if(!res.length)res=[['用波動推算',p+2*atr]];if(res.length<2)res.push(['用波動推算',res[0][1]+1.5*atr]);
  const S1=sup[0][1],S2=sup[1][1],R1=res[0][1],R2=res[1][1];
  const buyLo=tick(S1,us),buyHi=tick(Math.min(S1+0.3*atr,p),us);const stop=tick(Math.max(S1-1.0*atr,Math.min(S1-0.5*atr,S2-0.2*atr)),us);
  const mid=(buyLo+buyHi)/2,t1=tick(R1,us),t2=tick(Math.max(R2,R1+(R1-S1)),us);const rr=(t1-mid)/Math.max(mid-stop,1e-9);
  const trend=m5&&m20&&m60?(m5>m20&&m20>m60?'up':m5<m20&&m20<m60?'dn':'mix'):'mix';
  return {p,atr,m5,m20,m60,sup,res,S1,S2,R1,R2,buyLo,buyHi,brk:tick(R1,us),brkStop:tick(R1-0.8*atr,us),stop,t1,t2,rr,trend,near:(R1-p)<0.5*atr}}
function lvHTML(c,lv,o){const us=o.us,u=us?' 美元':' 元',f=v=>us?fmt(v,2):px(v);
  const live=o.live;const ch=o.prev?(lv.p/o.prev-1)*100:null;
  const tnote=lv.trend==='dn'?`目前均線空頭排列（價格在 20 日線 ${f(lv.m20)} 下面），拉回買點只適合短線，波段最好等站回 20 日線再買。`:lv.trend==='up'?'目前均線多頭排列，拉回到支撐附近分批買的勝算比較高。':'目前均線糾結、方向不明，買進部位小一點。';
  let usx='';if(o.adr||o.rel)usx=`<div class="lvus">${o.adr||''}${o.rel||''}</div>`;
  return `<div class="lvcard" data-p="${lv.p}"><div class="top"><span class="mute" style="font-size:14px">${live?'盤中 '+esc(live):'最新收盤'}</span><b class="${sg(ch)}">${f(lv.p)}</b>${ch!=null?`<span class="num ${sg(ch)}" style="font-weight:700">${pm(ch,2)}%</span>`:''}<span class="note" style="margin:0">一天正常波動約 ±${f(lv.atr)}${u}</span></div>
  <p style="margin:4px 0 6px;font-size:13.5px;font-weight:700">📆 波段參考（持有幾天～幾週用，<u>不是今天當沖</u>；今天的最高最低請看「📅 今天的走勢」）</p>
  <div class="lvg"><div class="buy"><h5>要買的話</h5><table><tbody><tr><th>拉回買</th><td class="n">${f(lv.buyLo)} – ${f(lv.buyHi)}</td></tr><tr><th>停損</th><td class="n dn">${f(lv.stop)}</td></tr><tr><th>目標 1</th><td class="n up">${f(lv.t1)}</td></tr><tr><th>目標 2</th><td class="n up">${f(lv.t2)}</td></tr><tr><th>風險報酬比</th><td class="n">${lv.rr>0?'1 : '+fmt(lv.rr,1):'—'}</td></tr></tbody></table>
    <p class="note" style="margin:6px 0 0">或等收盤站上 ${f(lv.brk)} 再追，停損 ${f(lv.brkStop)}。${lv.rr<1.5?'現在風險報酬比偏低，追價不划算。':''}</p></div>
  <div class="sell"><h5>已經有的話，要賣在哪</h5><table><tbody><tr><th>先賣一半</th><td class="n up">${f(lv.t1)}</td></tr><tr><th>剩下的</th><td class="n up">${f(lv.t2)}</td></tr><tr><th>跌破就走</th><td class="n dn">${f(lv.stop)}</td></tr><tr><th>移動停損</th><td class="n">20 日線 ${f(lv.m20)}</td></tr></tbody></table>
    <p class="note" style="margin:6px 0 0">${lv.near?'現在已經很接近第一個壓力，有賺的可以先賣一部分。':'隔日沖的部位：隔天開高就先走，沒開高跌破昨天最低 '+f(o.pl)+' 就出場。'}</p></div>
  <div class="lvl"><h5>支撐與壓力</h5><table><tbody>${lv.res.slice().reverse().map(x=>`<tr><th>壓力</th><td>${esc(x[0])}</td><td class="n up">${f(x[1])}</td></tr>`).join('')}<tr><th>現在</th><td></td><td class="n"><b>${f(lv.p)}</b></td></tr>${lv.sup.map(x=>`<tr><th>支撐</th><td>${esc(x[0])}</td><td class="n dn">${f(x[1])}</td></tr>`).join('')}</tbody></table></div></div>
  <p class="note" style="margin:8px 0 0">${tnote} 這些價位也畫在 K 線圖上（藍＝買點、紅＝壓力／目標、綠＝支撐、灰＝停損）。用均線、近期高低點和波動度自動算的，不是買賣建議。</p>${usx}</div>`}
function usQuote(sym){const d=D();const S=((d.usx||{}).series||{})[sym];if(S&&S.length>1){const v=S[S.length-1][1];return{p:v,ch:(v/S[S.length-2][1]-1)*100,d:S[S.length-1][0]}}const a=EX.US&&EX.US.all&&EX.US.all[sym];return a?{p:a.p,ch:a.ch}:null}
function usExtras(c,p){const d=D();const fx=(d.usx||{}).fx;let adr='',rel='';const A=ADR[c];
  if(A){const q=usQuote(A[0]);if(q){const tw=fx?q.p*fx/A[1]:null;adr=`<p style="margin:0 0 4px"><b>美股 ADR：</b><button data-goto="us:${A[0]}">${A[0]}</button> ${fmt(q.p,2)} 美元 <span class="${sg(q.ch)}">${pm(q.ch,2)}%</span>${q.d?`（美東 ${esc(q.d)}）`:''}${tw?`，換算台幣每股 ${px(tw)} 元，比台股${tw>=p?'貴':'便宜'} ${fmt(Math.abs(tw/p-1)*100,1)}%（1 ADR = ${A[1]} 股）`:''}</p>`}}
  const R=(window.SC&&SC.TW2US&&SC.TW2US[c])||[];const items=R.slice(0,5).map(s=>{const q=usQuote(s);return q?`<button data-goto="us:${s}">${s}</button> ${fmt(q.p,2)} <span class="${sg(q.ch)}">${pm(q.ch,2)}%</span>`:''}).filter(Boolean);
  if(items.length)rel=`<p style="margin:0"><b>相關美股（昨晚）：</b>${items.join('　')}</p>`;return{adr,rel}}
function drawLines(series,lv){if(!series||!series.createPriceLine)return;const L=(price,color,title,style=2,w=1)=>{try{series.createPriceLine({price,color,lineWidth:w,lineStyle:style,axisLabelVisible:true,title})}catch(e){}};
  L(lv.S1,'#2e9e5b','支撐');L(lv.S2,'#2e9e5b','支撐 2');L(lv.R1,'#d6001c','壓力');L(lv.R2,'#d6001c','壓力 2');L(lv.buyLo,'#2f7de1','買點',0,2);L(lv.stop,'#888888','停損',0,1);if(Math.abs(lv.t2/lv.R2-1)>0.01)L(lv.t2,'#d6001c','目標 2',1)}
function liveQ(c){const j=window.TWLIVE;if(!j||!j.t)return null;const n=twNow();if(j.t.slice(0,10)!==n.iso)return null;const hm=+j.t.slice(11,13)*60+ +j.t.slice(14,16);if(hm<540)return null;if((D().asof||'')>=n.iso)return null;
  const q=j.q&&j.q[c];if(q&&q.p)return{p:q.p,y:q.y,o:q.o,h:q.h,l:q.l,v:q.v,t:j.t.slice(11,16)};const a=j.qa&&j.qa[c];if(a&&a[0])return{p:a[0],y:a[1],o:a[2],h:a[3],l:a[4],v:a[5],t:j.t.slice(11,16)};return null}
function liveOf(c){const q=liveQ(c);return q?{p:q.p,y:q.y,t:q.t}:null}
function liveRows(c,r){const q=liveQ(c);if(!q||!r||!r.length)return r;const n=twNow();const md=n.iso.slice(5,7)+'/'+n.iso.slice(8,10);const L=r.length-1;const p=q.p;
  const bar=[md,q.o||p,Math.max(q.h||p,p),Math.min(q.l||p,p),p,q.v||0];const r2=r.slice();if(r2[L][0]===md)r2[L]=bar;else r2.push(bar);r2.live=q.t;r2.liveDate=n.iso;return r2}
EX.liveRows=liveRows;EX.liveQ=liveQ;
function twCard(c,r){const lq=liveOf(c);const lv=levels(r,lq&&lq.p,false);const L=r.length-1;const ex=usExtras(c,lv.p);return {lv,html:lvHTML(c,lv,{us:false,live:lq&&lq.t,prev:lq?lq.y:r[L-1][4],pl:r[L][3],adr:ex.adr,rel:ex.rel})}}
EX.ensureQuickCard=function(b,c){if(!b||b.querySelector('.lvcard'))return;const st=(D().stocks||{})[c];const r=st&&st.r;if(!r||r.length<30)return;const head=b.querySelector('.qv-head');if(!head)return;head.insertAdjacentHTML('afterend',twCard(c,r).html);if(!EX.US&&(SC.TW2US||{})[c])loadUS().then(()=>{const box=b.querySelector('.lvcard');if(box){box.querySelector('.lvus')?.remove();const x=usExtras(c,box.dataset.p?+box.dataset.p:0);box.insertAdjacentHTML('beforeend',`<div class="lvus">${x.adr}${x.rel}</div>`)}})};
/* 頁面開著不動時：每一筆新報價都更新最上面的價格、價位卡和 K 線最後一根 */
const rsi14=r=>{const cl=r.map(z=>z[4]);let g=0,l=0;const n=Math.min(14,cl.length-1);for(let i=1;i<=n;i++){const d=cl[i]-cl[i-1];g+=Math.max(d,0);l+=Math.max(-d,0)}g/=n;l/=n;for(let i=n+1;i<cl.length;i++){const d=cl[i]-cl[i-1];g=(g*13+Math.max(d,0))/14;l=(l*13+Math.max(-d,0))/14}return l>0?100-100/(1+g/l):100};
function tickQuick(){const X=window.__QV;const b=document.querySelector('.qv-wrap.on .qv-body');if(!X||!b||X.b!==b||document.hidden)return;const m=b.querySelector('.qv-head h3 .mute');if(!m||m.textContent.trim()!==X.c)return;const us=X.us;let q;
  if(us){const L=window.USLIVE;const z=L&&L.q&&L.q[X.c];if(!z||!z[0]||(L.intra||{}).phase!=='盤中')return;q={p:z[0],y:z[0]/(1+z[1]/100),o:z[2],h:z[3],l:z[4],v:z[5],t:String(L.t).slice(11,16),d:L.day}}
  else{const z=liveQ(X.c);if(!z)return;q={...z,d:twNow().iso}}
  if(X.p===q.p&&X.t===q.t)return;X.p=q.p;X.t=q.t;const r=X.r;let n=r.length-1;const md=q.d.slice(5).replace('-','/');const same=String(r[n][0]).replace(/-/g,'/').slice(-5)===md;
  if(!same){if(!q.o)return;r.push([/^\d{4}-/.test(String(r[n][0]))?q.d:md,q.o,q.h||q.p,q.l||q.p,q.p,q.v||0]);n++}r[n]=[r[n][0],q.o||r[n][1],Math.max(q.h||0,q.p),Math.min(q.l||q.p,q.p),q.p,q.v||r[n][5]];const y=us?r[n-1][4]:q.y;const lv=levels(r,q.p,us);window.KEYLV[X.c]={...lv,us,rsi:rsi14(r)};
  try{const D0=X.cs.data?X.cs.data():null;const la=D0&&D0[D0.length-1];if(la)X.cs.update({time:typeof la.time==='string'&&la.time<q.d?q.d:la.time,open:r[n][1],high:r[n][2],low:r[n][3],close:q.p})}catch(e){}
  const old=b.querySelector('.lvcard');if(old){const t=document.createElement('div');t.innerHTML=lvHTML(X.c,lv,{us,live:q.t,prev:y,pl:r[n][3],adr:'',rel:''});const e=t.firstElementChild;const k=old.querySelector('.lvus');if(k)e.appendChild(k);old.replaceWith(e)}
  const ns=b.querySelectorAll('.qv-head > span.num'),pr=ns[0],ce=ns[1];const ch=q.p-y,cc=ch>0?'up':ch<0?'dn':'';
  if(pr){pr.textContent=window.SC&&SC.px?SC.px(q.p):px(q.p);pr.className='num '+cc}if(ce){ce.textContent=`${pm(ch,2)}（${pm(ch/y*100,2)}%）`;ce.className='num '+cc}}
setInterval(tickQuick,4000);
EX.onQuickChart=function(cs,r,o,b,ch){window.__QV={c:o.code,r,b,cs,us:!!(o.unit&&o.unit!=='元')};const us=o.unit&&o.unit!=='元';const c=o.code;if(c&&r.length>=8)setTimeout(()=>addFC(b,c,r,ch,(o.time||(x=>x))(r[r.length-1][0]),us),0);const lq=us?null:liveOf(c);const lv=levels(r,lq&&lq.p,us);drawLines(cs,lv);try{const cl=r.map(z=>z[4]);let g=0,l=0;const n=Math.min(14,cl.length-1);for(let i=1;i<=n;i++){const d=cl[i]-cl[i-1];g+=Math.max(d,0);l+=Math.max(-d,0)}g/=n;l/=n;for(let i=n+1;i<cl.length;i++){const d=cl[i]-cl[i-1];g=(g*13+Math.max(d,0))/14;l=(l*13+Math.max(-d,0))/14}(window.KEYLV=window.KEYLV||{})[c]={...lv,us,rsi:l>0?100-100/(1+g/l):100}}catch(e){}
  const L=r.length-1;const prev=lq?lq.y:r[L-1][4];const ex=us?{}:usExtras(c,lv.p);
  const html=lvHTML(c,lv,{us,live:us?((window.USLIVE&&USLIVE.intra||{}).phase==='盤中'?String(USLIVE.t).slice(11,16):null):lq&&lq.t,prev,pl:r[L][3],adr:ex.adr,rel:ex.rel});const head=b.querySelector('.qv-head');b.querySelector('.lvcard')?.remove();
  if(head)head.insertAdjacentHTML('afterend',html);else b.insertAdjacentHTML('afterbegin',html);if(!us&&!EX.US&&(SC.TW2US||{})[c])loadUS().then(()=>{const e=b.querySelector('.lvcard .lvus');const x=usExtras(c,lv.p);if(b.querySelector('.lvcard')){const box=b.querySelector('.lvcard');box.querySelector('.lvus')?.remove();box.insertAdjacentHTML('beforeend',`<div class="lvus">${x.adr}${x.rel}</div>`)}})};
EX.onKChart=function(cs,r,ch){const c=window.TWCUR;if(!c)return;if(r.length>=25)setTimeout(()=>{const det=$('detail');if(det)addFC(det,c,r,ch,typeof T==='function'?T(r[r.length-1][0]):null)},0);const lq=liveOf(c);const lv=levels(r,lq&&lq.p,false);drawLines(cs,lv);const det=$('detail');if(!det)return;det.querySelector('.lvcard')?.remove();
  const L=r.length-1;const ex=usExtras(c,lv.p);const html=lvHTML(c,lv,{us:false,live:lq&&lq.t,prev:lq?lq.y:r[L-1][4],pl:r[L][3],adr:ex.adr,rel:ex.rel});
  const anchor=det.querySelector('.chips')||det.querySelector('.dhead');if(anchor)anchor.insertAdjacentHTML('afterend',html);else det.insertAdjacentHTML('afterbegin',html)};

/* ---------- 走勢預估（機率區間＋時間軸） ---------- */
const HOL=new Set(['2027-01-01']);const HOLUS=new Set(['2026-12-25','2027-01-01','2027-01-18','2027-02-15']);
function fdays(base,n,hol){hol=hol||HOL;const a=base.split('-').map(Number);const dt=new Date(a[0],a[1]-1,a[2]);const o=[];while(o.length<n){dt.setDate(dt.getDate()+1);const w=dt.getDay();const s=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');if(w&&w<6&&!hol.has(s))o.push(s)}return o}
const Phi=x=>{const t=1/(1+0.2316419*Math.abs(x)),d=0.3989423*Math.exp(-x*x/2),p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
const ymdS=s=>s.replace(/-/g,'');const mdS=s=>+s.slice(5,7)+'/'+ +s.slice(8,10);const WD='日一二三四五六';const wd=s=>{const a=s.split('-').map(Number);return WD[new Date(a[0],a[1]-1,a[2]).getDay()]};
function forecast(c,r,opt){opt=opt||{};const us=!!opt.us;const d=us?{}:D();const ul=us&&window.USLIVE&&window.USLIVE.intra?[...(USLIVE.intra.hot||[]),...(USLIVE.intra.sw||[]),...(USLIVE.intra.lt||[]),...(USLIVE.intra.drop||[])].find(x=>x.c===c):null;const lq=us?ul:liveOf(c);const cl=r.map(z=>z[4]);const L=cl.length-1;const p=lq?lq.p:cl[L];
  const today=new Date(Date.now()+480*60000).toISOString().slice(0,10);const lastD=String(r[L][0]);const base=us?(/^\d{4}-/.test(lastD)?lastD:today):(lq?today:(d.asof||today));
  const rets=[];for(let i=Math.max(1,L-39);i<=L;i++){if(r[i][0]==='11/24'||r[i-1][0]==='11/24')continue;if(cl[i-1]>0)rets.push(Math.log(cl[i]/cl[i-1]))}
  const mean=rets.reduce((a,b)=>a+b,0)/rets.length;let sd=Math.sqrt(rets.reduce((a,b)=>a+(b-mean)**2,0)/Math.max(1,rets.length-1));sd=Math.max(sd,0.006);
  const sma=n=>cl.length>=n?cl.slice(-n).reduce((a,b)=>a+b,0)/n:null;const m5=sma(5),m20=sma(20),m60=sma(60);
  const m20p=cl.length>=25?cl.slice(-25,-5).reduce((a,b)=>a+b,0)/20:null;
  let g=0,l=0;for(let i=Math.max(1,L-13);i<=L;i++){const x=cl[i]-cl[i-1];if(x>0)g+=x;else l-=x}const rsi=l?100-100/(1+g/l):100;
  const F=[];const add=(v,w,txt)=>{v=Math.max(-1,Math.min(1,v));F.push({v,w,txt})};
  if(m20){add((p>m20?.5:-.5)+(m20p?Math.sign(m20-m20p)*.5:0),1.2,p>m20?(m20p&&m20>m20p?'站上往上的 20 日線，趨勢偏多':'站上 20 日線，但 20 日線還沒翻揚'):(m20p&&m20<m20p?'在往下的 20 日線下面，趨勢偏空':'跌破 20 日線'))}
  if(m5&&m20&&m60)add(m5>m20&&m20>m60?1:m5<m20&&m20<m60?-1:0,.8,m5>m20&&m20>m60?'均線多頭排列':m5<m20&&m20<m60?'均線空頭排列':'均線糾結，方向還不明');
  if(L>=20){const r20=Math.log(cl[L]/cl[L-20]);add(Math.tanh(r20/(sd*Math.sqrt(20))),.8,`近 20 日 ${pm((Math.exp(r20)-1)*100,1)}%`)}
  if(rsi>=75)add(-.8,.7,`RSI ${fmt(rsi,0)} 過熱，短線容易拉回`);else if(rsi<=25)add(.8,.7,`RSI ${fmt(rsi,0)} 超賣，短線容易反彈`);
  if(m20){const z=Math.log(p/m20)/(sd*Math.sqrt(10));if(Math.abs(z)>1.3)add(-Math.sign(z)*.6,.6,z>0?'離 20 日線太遠，有回測需求':'離 20 日線太遠，有反彈需求')}
  const ia=(d.instAll||{})[c];if(ia){const v=Math.tanh((ia[0]+ia[2])/Math.max(300,Math.abs(ia[1])+300));add(v,.9,`外資＋投信近 5 日 ${pm(ia[0]+ia[2])} 張${ia[6]?`，外資${ia[6]>0?'連買':'連賣'} ${Math.abs(ia[6])} 天`:''}`)}
  const pr=((d.pro||{}).s||{})[c];if(pr&&pr[4]!=null)add((pr[4]-50)/40,.7,`RS ${pr[4]}（${pr[4]>=70?'比大盤強':pr[4]<=30?'比大盤弱':'跟大盤差不多'}）`);
  const rv=(d.rev||{})[c];if(rv&&rv[3]!=null)add(Math.tanh(rv[3]/30),.6,`月營收年增 ${pm(rv[3],1)}%${rv[5]?'（創新高）':''}`);
  const mg=((d.margin||{}).s||{})[c];if(mg&&mg[0]&&mg[0]-mg[1]>0){const q=mg[1]/(mg[0]-mg[1]);if(Math.abs(q)>=.03)add(-Math.tanh(q*10),.4,`融資一天${q>0?'增加':'減少'} ${fmt(Math.abs(q*100),1)}%${q>0?'（散戶追價）':''}`)}
  const sb=((d.sbl||{}).s||{})[c];if(sb&&sb[1]&&sb[0]){const q=sb[1]/sb[0];if(Math.abs(q)>=.05)add(-Math.tanh(q*5),.5,`借券賣出${q>0?'增加':'減少'} ${fmt(Math.abs(sb[1]))} 張${q>0?'（空方加碼）':'（空方回補）'}`)}
  if(us){const a=((window.USD||{}).all||{})[c];if(a){if(a.a200!=null)add(a.a200?.5:-.5,.8,a.a200?'在 200 日線上，長期趨勢向上':'在 200 日線下，長期趨勢偏弱');if(a.ud)add(Math.tanh((a.ud-1)*1.5),.5,`上漲日成交量是下跌日的 ${fmt(a.ud,2)} 倍`)}}
  const R=d.regime||{};const sw=us?null:(R.sw||{}).l;if(sw)add(sw==='先觀望'?-.6:sw==='可以分批'||sw==='適合'?.5:0,.6,`大盤環境：波段${sw}`);
  const rk=d.risk||{};if((rk.punish||{})[c])add(-.5,.5,'處置中，成交受限');
  const W=F.reduce((a,x)=>a+x.w,0)||1;let score=F.reduce((a,x)=>a+x.v*x.w,0)/W;
  const PT=us?null:patOf(c);let mu=score*0.2*sd;if(PT&&PT.h[5]){const e5=PT.h[5][6],e10=PT.h[10]?PT.h[10][6]:e5;mu=Math.log(1+(e5/5*0.5+e10/10*0.5)/100);score=Math.max(-1,Math.min(1,(PT.h[5][5]-.5)*4))}const N=20;const days=fdays(base,N,us?HOLUS:HOL);
  const path=days.map((s,i)=>{const t=i+1,k=sd*Math.sqrt(t);return{d:s,m:p*Math.exp(mu*t),u1:p*Math.exp(mu*t+k),l1:p*Math.exp(mu*t-k),u2:p*Math.exp(mu*t+2*k),l2:p*Math.exp(mu*t-2*k),pu:Phi(mu*t/k)}});
  const lv=levels(r,p,us);const touch=(lvl,T)=>hitP(p,lvl,mu,sd,T);
  return{c,p,sd,mu,score,F,days,path,lv,base,us,PT,live:!!lq,pR1:touch(lv.R1,20),pS1:touch(lv.S1,20),pT1:touch(lv.t1,20),pStop:touch(lv.stop,20)}}
function fcEvents(c,f,E){const d=f.us?{regime:(D()||{}).regime}:D();const ev={};const put=(s,txt,k)=>{if(!s)return;(ev[s]=ev[s]||[]).push([txt,k||''])};const inR=s=>s>f.base&&s<=f.days[f.days.length-1];
  const nm=(d.names||{})[c]||c;
  (d.exr||[]).filter(x=>x[1]===c).forEach(x=>{const s=x[0].slice(0,4)+'-'+x[0].slice(4,6)+'-'+x[0].slice(6);if(inR(s)||s===f.base)put(s,`除${x[3]}${x[4]?`：參考價會扣掉現金股利 ${fmt(x[4],2)} 元（約 ${fmt(x[4]/f.p*100,2)}%），這不是下跌；之後漲回去叫「填息」`:''}`,'k')});
  const agm=((E&&E.agm)||{})[c];if(agm){const s=agm[0].slice(0,4)+'-'+agm[0].slice(4,6)+'-'+agm[0].slice(6);if(inR(s))put(s,`股東${agm[1]}：可能公布營運展望`,'')}
  const rv=(d.rev||{})[c];if(!f.us)f.days.forEach(s=>{if(+s.slice(8,10)<=10&&!f.days.some(t=>t<s&&t.slice(0,7)===s.slice(0,7)&&+t.slice(8,10)<=10)){const pm0=(+s.slice(5,7)+10)%12+1;put(s,`這幾天（10 號前）公布 ${pm0} 月營收${rv?`；上個月年增 ${pm(rv[3],1)}%，${rv[3]>20?'若繼續成長，股價容易被拉抬；若明顯變差容易下跌':'營收若轉強可能是轉折點'}`:''}`,'k')}});
  ((d.regime||{}).events||[]).filter(e=>!f.us||/CPI|Fed|聯準會|非農|PCE|FOMC/.test(e[1])).forEach(e=>{if(inR(e[0])||e[0]===f.base)put(e[0],`${e[1]}（大盤事件）${/CPI/.test(e[1])?'：數字比預期高→美股壓力大、台股隔天容易開低；比預期低→有利科技股':/結算/.test(e[1])?'：權值股和指數波動可能變大，結算後常換方向':/Fed|聯準會/.test(e[1])?'：利率決策會影響全球股市和匯率':''}`,'m')});
  const pun=((d.risk||{}).punish||{})[c];if(pun){const m=(pun[1].split('～')[1]||'').match(/(\d+)\/(\d+)/);if(m){const y=+f.base.slice(0,4)+((+m[1])<+f.base.slice(5,7)?1:0);const s=y+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0');if(inR(s))put(s,'處置期間結束，恢復正常撮合（常有資金回流或解禁賣壓）','k')}}
  const ye=f.us?[]:f.days.filter(s=>s.slice(5)>='12-24'&&s.slice(5)<='12-31');if(ye.length){const ia=(d.instAll||{})[c];put(ye[0],`年底投信作帳期（到 12/31）${ia&&ia[2]>0?`：投信近 5 日買超 ${fmt(ia[2])} 張，這類股常被拉抬`:''}`,'')}
  const xm=f.us&&f.days.find(s=>s.slice(5)==='12-24');if(xm)put(xm,'美國聖誕節前後交易量少，常有「聖誕行情」但波動也可能放大','');
  const qe=f.days.find(s=>s.slice(5,7)==='01'&&+s.slice(8)<=8);if(qe)put(qe,'新年度開始，資金重新布局，常有換股行情','');
  if(f.lv.R1)put(f.days[Math.min(4,f.days.length-1)],`5 天內碰到壓力 ${px(f.lv.R1)} 的機率約 ${fmt(touch5(f,f.lv.R1)*100,0)}%；碰到支撐 ${px(f.lv.S1)} 約 ${fmt(touch5(f,f.lv.S1)*100,0)}%`,'t');
  return ev}
function hitP(p,lvl,mu,sd,T){if(!lvl||!p)return null;const a=Math.abs(Math.log(lvl/p));if(a<1e-6)return 1;const m=(lvl>p?1:-1)*mu,s=sd*Math.sqrt(T);const v=Phi((m*T-a)/s)+Math.exp(Math.min(50,2*m*a/(sd*sd)))*Phi((-a-m*T)/s);return Math.max(0,Math.min(.99,v))}
function touch5(f,lvl){return hitP(f.p,lvl,f.mu,f.sd,5)||0}
function fcHTML(f,E){const ev=fcEvents(f.c,f,E);const P=f.path;const pick=(f.ai?[0,1,2,3,4,5,6,7,8,9]:[0,1,2,3,4,9,19]).map(i=>[i,P[i]]);
  const PV=f.PT?patVerdict(f.PT):null;const lean=f.ai?(P[4].pu>=.58?['up','5 天偏多']:P[4].pu<=.42?['dn','5 天偏空']:['','方向不明']):PV?[PV[0],PV[1]]:f.score>=.35?['up','偏多']:f.score>=.12?['up','略偏多']:f.score<=-.35?['dn','偏空']:f.score<=-.12?['dn','略偏空']:['','中性'];
  const e20=P[19];const exp20=(e20.m/f.p-1)*100;
  const pros=f.F.filter(x=>x.v>.15).sort((a,b)=>b.v*b.w-a.v*a.w).slice(0,4),cons=f.F.filter(x=>x.v<-.15).sort((a,b)=>a.v*a.w-b.v*b.w).slice(0,4);
  const rows=pick.map(([i,x])=>`<tr><td>${i===0?'下一個交易日':i+1+' 個交易日後'}<div class="s">${mdS(x.d)}（${wd(x.d)}）</div></td><td class="n"><b>${px(x.m)}</b> <span class="${sg(x.m-f.p)}" style="font-size:12px">${pm((x.m/f.p-1)*100,1)}%</span></td><td class="n">${px(x.l1)} – ${px(x.u1)}</td><td class="n mute">${px(x.l2)} – ${px(x.u2)}</td><td class="n ${x.pu>=.55?'up':x.pu<=.45?'dn':''}">${fmt(x.pu*100,0)}%</td></tr>`).join('');
  const tl=f.days.slice(0,20).map((s,i)=>{const x=P[i];const e=ev[s]||[];if(i>=5&&!e.length&&i!==9&&i!==19)return'';return `<li><span class="d">${mdS(s)}（${wd(s)}）</span><span>預估 ${px(x.l1)}–${px(x.u1)}（中間值 ${px(x.m)}）${e.map(z=>`<div class="s"${z[1]==='k'?' style="color:var(--ink)"':''}>• ${esc(z[0])}</div>`).join('')}</span></li>`}).join('');
  const patH='';  // 歷史型態機率、明天情境：跟「🧭 綜合結論」重複，拿掉
  const nH='';
  return `<div class="fccard">${nH}${patH}<h4 style="font-size:20px;${patH?'margin-top:12px':''}">${f.ai&&f.ai.src==='ai'?'🔮 Claude AI 預測未來走勢（圖上<span style="color:#ff7a00">橘色粗線</span>）':f.ai&&f.ai.src==='indie'?'🔮 獨立分析師預測未來走勢（圖上<span style="color:#ff7a00">橘色粗線</span>）':'🔮 模型參考走勢（圖上<span style="color:#8a8a8a">灰色虛線</span>）'}<span class="xt ${lean[0]==='up'?'g':lean[0]==='dn'?'r':''}" style="margin-left:6px">${lean[1]}</span></h4>
  ${f.ai&&f.ai.shock?`<p style="margin:4px 0 8px;padding:8px 10px;border-left:4px solid #d97706;background:rgba(217,119,6,.12)"><b>⚠ 這份分析是 ${esc(f.ai.made||"")} 寫的，現價已經比它當時預期的${f.ai.shock>0?"高":"低"} ${Math.abs(f.ai.shock).toFixed(1)}%（今天有分析沒料到的大波動）。</b>下面的預測已經改用<b>現價</b>重新對齊，只保留之後幾天的走法；但大跌／大漲的原因它還沒看過，可信度打折。下一次自動重新分析會更新。</p>`:""}<p style="margin:4px 0 8px">${f.ai?(f.ai.src==='ai'?'🧠 <b>Claude AI 分析師</b>（'+esc(f.ai.made||'')+'，看完 K 線、籌碼和新聞寫的）預測':f.ai.src==='indie'?'📊 <b>獨立分析師</b>（'+esc(f.ai.made||'')+'，綜合 K 線、籌碼、營收、新聞、量化模型自動算）預測':(f.ai.us?'用美股 K 線相似型態模型（約 220 檔裡最像的走勢，形狀參考最像的一段真實走法）預測':'用 K 線相似型態模型（全市場最像的走勢＋大盤 3 年相似型態，形狀參考最像的真實走法）預測'))+'：10 天後約 <b>'+px(P[9].m)+'</b>（<span class="'+sg(P[9].m-f.p)+'">'+pm((P[9].m/f.p-1)*100,1)+'%</span>），上漲機率 <b>'+fmt(P[9].pu*100,0)+'%</b>。':''}${f.PT&&!f.ai?'依上面的型態機率（假設大盤持平）推算，':''} 20 天後中間值約 <b>${px(e20.m)}</b>（<span class="${sg(exp20)}">${pm(exp20,1)}%</span>），大概 2/3 機率落在 <b>${px(e20.l1)} – ${px(e20.u1)}</b>；上漲機率約 <b class="${e20.pu>=.5?'up':'dn'}">${fmt(e20.pu*100,0)}%</b>。${f.ai&&(f.ai.src==='ai'||f.ai.src==='indie')?'K 線圖上<b style="color:#ff7a00">橘色粗線</b>是分析後預測的未來走勢（每個點是一天，有標價格），細灰虛線是 2/3 機率會落在的範圍。':'這檔還沒有 AI 分析，K 線圖上的<b>灰色虛線</b>只是模型參考；AI 分析完會換成橘色粗線。'}下面表格是每一天的預測。</p>
  <div class="scroll"><table><thead><tr><th>哪一天</th><th class="n">預測收盤</th><th class="n">2/3 機率區間</th><th class="n">95% 區間</th><th class="n">比現在高的機率</th></tr></thead><tbody>${rows}</tbody></table></div>
  ${f.PT?'<p class="s" style="margin:8px 0 0">其他參考（技術面、籌碼面）：</p>':''}<div class="fcgrid"><div><b class="up">偏多的理由</b><ul>${pros.map(x=>`<li>${esc(x.txt)}</li>`).join('')||'<li class="mute">沒有明顯的</li>'}</ul></div><div><b class="dn">偏空的理由</b><ul>${cons.map(x=>`<li>${esc(x.txt)}</li>`).join('')||'<li class="mute">沒有明顯的</li>'}</ul></div></div>
  <p class="s" style="margin:6px 0">20 天內碰到 ${f.lv.t1?`目標 ${px(f.lv.t1)} 的機率約 ${fmt((f.pT1||0)*100,0)}%、`:''}${f.lv.stop?`跌破停損 ${px(f.lv.stop)} 約 ${fmt((f.pStop||0)*100,0)}%`:''}。</p>
  <h4 style="margin-top:10px">每個時間點會發生什麼</h4><ul class="fctl">${tl}</ul>
  <p class="s" style="margin:6px 0 0">${f.us?`價格單位是美元（20 天後中間值約 NT$${Math.round(e20.m*(((D()||{}).usx||{}).fx||32.5)).toLocaleString()}）。`:''}怎麼算的：用這檔近 40 天的波動算出區間寬度，再依${f.us?'趨勢、均線、200 日線和量能':'趨勢、均線、法人、RS、營收、融資、借券和大盤環境'}把中間值往上或往下調。沒有人能準確預測股價，這是「機率上比較可能」的範圍；突發消息（財報、美股大跌）會讓股價跑出區間。不是買賣建議。</p></div>`}
function drawFC(ch,f){if(!ch||!ch.addLineSeries||!f)return;const st=(col,w,s,lv)=>ch.addLineSeries({color:col,lineWidth:w,lineStyle:s,priceLineVisible:false,lastValueVisible:!!lv,crosshairMarkerVisible:false,title:lv||''});
  try{const anchor=f.anchor||(f.live?f.base:null);const pre=anchor?[{time:anchor,value:f.p}]:[];const P=f.path.slice(0,f.ai?10:20);
    st('rgba(128,128,128,.55)',1,2).setData([...pre,...P.map(x=>({time:x.d,value:x.u1}))]);st('rgba(128,128,128,.55)',1,2).setData([...pre,...P.map(x=>({time:x.d,value:x.l1}))]);
    const isAI=!!(f.ai&&(f.ai.src==='ai'||f.ai.src==='indie'));const col=isAI?'#ff7a00':'#8a8a8a';const m=st(col,isAI?3:2,isAI?0:2,isAI?'AI 預測':'模型參考');m.setData([...pre,...P.map(x=>({time:x.d,value:x.m}))]);
    const lab=new Set([0,4,P.length-1]);m.setMarkers(P.map((x,i)=>({time:x.d,position:x.m>=f.p?'aboveBar':'belowBar',color:col,shape:'circle',size:lab.has(i)?1:.5,text:lab.has(i)?px(x.m):''})));
    // 放大到最近約 3 個月＋未來預測，橘線才看得清楚（滑鼠滾輪／手指縮放可以看更久以前）
    setTimeout(()=>{try{const ts=ch.timeScale();ts.fitContent();const r=ts.getVisibleLogicalRange();if(r&&r.to-r.from>90)ts.setVisibleLogicalRange({from:r.to-75,to:r.to+2})}catch(e){}},60)}catch(e){console.warn('fc draw',e)}}
async function addFC(box,c,r,ch,anchorT,us){try{if(window.AIREADY&&!AIREADY()){box.querySelector('.fccard')?.remove();const at0=box.querySelector('.lvcard');const h0='<div class="fccard"><h4 style="font-size:18px">⏳ 分析資料載入中…</h4><p style="margin:4px 0 0;font-size:14px">全部股票的分析還在下載，載完會自動畫上這檔的橘色預測線（通常幾秒）。</p></div>';if(at0)at0.insertAdjacentHTML('afterend',h0);else box.insertAdjacentHTML('beforeend',h0);return}const f=forecast(c,r,{us});f.anchor=anchorT;try{const a=window.AIFC&&AIFC(c,us);if(a){const p=f.p;let lastM=p;f.path.forEach((x,i)=>{if(i<10){x.m=p*(1+a.q50[i]/100);x.u1=p*(1+a.q75[i]/100);x.l1=p*(1+a.q25[i]/100);x.pu=a.pUp[i];lastM=x.m}else{const g=Math.log(lastM/p)/10,k=f.sd*Math.sqrt(i+1);x.m=p*Math.exp(g*(i+1));x.u1=x.m*Math.exp(k);x.l1=x.m*Math.exp(-k);x.pu=Phi(g*(i+1)/k)}x.u2=x.m+(x.u1-x.m)*1.8;x.l2=x.m-(x.m-x.l1)*1.8});f.ai=a}}catch(e){console.warn('aifc',e)}drawFC(ch,f);let E={};try{E=await loadEvents()}catch(e){}try{if(window.IPLOAD)await IPLOAD()}catch(e){}box.querySelector('.fccard')?.remove();box.querySelectorAll('.dtcard,.ipcard').forEach(x=>x.remove());const at=box.querySelector('.lvcard');let h=fcHTML(f,E);try{if(window.DTHTML)h=DTHTML(c)+h}catch(e){}try{if(window.IPHTML)h=IPHTML(c)+h}catch(e){}if(at)at.insertAdjacentHTML('afterend',h);else box.insertAdjacentHTML('beforeend',h);try{window.IPDRAW&&IPDRAW(box)}catch(e){}}catch(e){console.warn('forecast',e)}}

/* 條件選股旁邊的 AI 預測：明天＋10 天，方向相反時直接標出來 */
EX.fcChip=(c,kind)=>{try{const f=window.AIFC&&AIFC(c,false);if(!f||!f.q50||!f.q50.length)return '';const d1=f.q50[0],d10=f.q50[f.q50.length-1],p1=Math.round(((f.pUp||[])[0]||0)*100);
  const s=v=>(v>=0?'+':'')+v.toFixed(1)+'%';const cl=v=>v>=0?'#dc2626':'#16a34a';
  let note='';
  if(kind==='ov'||kind==='dt'){if(d1<0||p1<50)note='<span class="xt r">⚠ AI 看明天偏跌，跟名單相反，先別碰</span>';else if(d10<0)note='<span class="xt m">短線可沖、波段偏空：隔天就走，不要抱</span>';else note='<span class="xt g">明天、10 天都偏漲</span>'}
  else{if(d10<0)note='<span class="xt r">⚠ AI 看 10 天偏跌，跟名單相反</span>';else note='<span class="xt g">AI 也看漲</span>'}
  return `<div class="s" style="font-size:12px;white-space:nowrap">AI 預測 明天 <b style="color:${cl(d1)}">${s(d1)}</b>（漲機率 ${p1}%）｜10 天 <b style="color:${cl(d10)}">${s(d10)}</b> ${note}</div>`}catch(e){return ''}};
EX.forecast=forecast;EX._addFC=addFC;

/* ---------- 統一結論：規則判斷＋Claude 研判，只給一個答案 ---------- */
function aiLabel(t){if(!t)return null;const h=t.split(/[。，,]/)[0];return /先觀望|觀望|不建議|避開/.test(h)?'先觀望':/可以分批/.test(h)?'可以分批':/適合/.test(h)?'適合':/中性/.test(h)?'中性':null}
function verdict(k,fd){const d=D(),R=d.regime||{},AI=d.regimeAI;const r=(R[k]||{}).l||'中性';fd=fd||focusDay();const a=AI&&AI.styles&&AI.date===fd?aiLabel(AI.styles[k]):null;
  return a?{l:a,rule:r,src:'ai',txt:AI.styles[k],diff:a!==r}:{l:r,rule:r,src:'rule',txt:((R[k]||{}).why||[]).slice(0,2).join('；'),diff:false}}
EX.verdict=verdict;
function btHTML(x,kind){const b=x&&x.bt;if(!b)return'';const lv=['只比對漲幅','比對漲幅和收盤位置','比對漲幅、收盤位置和量','四個條件都相同'][x.btl??0]||'';
  if(kind==='dt')return `<div class="bt">📊 過去 ${b[0]} 次類似情況：隔天平均振幅 <b>${fmt(b[1],1)}%</b>、振幅 3% 以上 <b>${Math.round(b[2]*100)}%</b>、開盤後最高平均 ${pm(b[3],1)}%</div>`;
  const up=Math.round(b[1]*100);return `<div class="bt">📊 過去 ${b[0]} 次類似情況（${lv}）：隔天開高 <b class="${up>=55?'up':up<45?'dn':''}">${up}%</b>、平均開盤 <b class="${sg(b[2])}">${pm(b[2],1)}%</b>、平均收盤 ${pm(b[3],1)}%、盤中最高平均 ${pm(b[4],1)}%${x.st0&&x.st0!==x.st?`（規則給 ${x.st0} 星，依實際結果調成 ${x.st} 星）`:''}</div>`}
EX.btHTML=btHTML;
const BTL={ch:{lu:'漲停','7':'漲 7–9.4%','5':'漲 5–7%','3':'漲 3–5%','1':'漲 1–3%'},nh:{a:'收在最高點 0.5% 內',b:'離最高 0.5–1.5%',c:'離最高 1.5–3%',e:'離最高 3% 以上'},vr:{'1':'量沒放大','2':'量 1.2–2 倍','3':'量 2–3 倍','4':'量 3 倍以上',x:''},mk:{u:'大盤漲',d:'大盤跌',f:'大盤平'}};
function btLabel(k){const a=k.split('|');return [BTL.ch[a[0]],a[1]&&BTL.nh[a[1]],a[2]&&BTL.vr[a[2]],a[3]&&BTL.mk[a[3]]].filter(Boolean).join('・')}
function renderBT(){const sec=$('track');const bt=D().bt;if(!sec||!bt||!bt.ov)return;let box=$('btbox');if(!box){box=document.createElement('div');box.id='btbox';box.style.marginTop='18px';(sec.querySelector('.wrap')||sec).appendChild(box)}
  const S=bt.sum||{};const rows=Object.entries(bt.ov).filter(([k,v])=>k.split('|').length===3&&v[0]>=30);
  const best=rows.slice().sort((a,b)=>b[1][2]-a[1][2]).slice(0,8),worst=rows.slice().sort((a,b)=>a[1][2]-b[1][2]).slice(0,5);
  const tr=([k,v])=>`<tr><td>${esc(btLabel(k))}</td><td class="n">${v[0]}</td><td class="n ${v[1]>=.55?'up':v[1]<.45?'dn':''}">${Math.round(v[1]*100)}%</td><td class="n ${sg(v[2])}">${pm(v[2],2)}%</td><td class="n ${sg(v[3])}">${pm(v[3],2)}%</td><td class="n">${pm(v[4],2)}%</td></tr>`;
  const head='<tr><th>今天的條件</th><th class="n">次數</th><th class="n">隔天開高</th><th class="n">平均開盤</th><th class="n">平均收盤</th><th class="n">盤中最高平均</th></tr>';
  box.innerHTML=`<h3 style="margin:0 0 4px">隔日沖歷史驗證：哪種條件真的有用</h3><p class="note" style="margin:0 0 8px">用 ${esc(String(S.from||'').slice(4,6))}/${esc(String(S.from||'').slice(6))} 到 ${esc(String(S.to||'').slice(4,6))}/${esc(String(S.to||'').slice(6))}（${S.days||0} 個交易日）全部上市股票實際算的：所有「當天上漲、成交值 1.5 億以上」的股票共 ${(S.nov||0).toLocaleString()} 次，隔天開高 ${Math.round((S.ovUp||0)*100)}%、平均開盤 ${pm(S.ovGap,2)}%。下面是比平均好很多和差很多的條件，推薦的星等就是照這個調的。每天收盤後自動加入新資料。</p>
  <p style="margin:6px 0 2px"><b class="up">最有效的條件</b></p><div class="scroll"><table><thead>${head}</thead><tbody>${best.map(tr).join('')}</tbody></table></div>
  <p style="margin:10px 0 2px"><b class="dn">最容易失敗的條件（看起來強，隔天卻常開低）</b></p><div class="scroll"><table><thead>${head}</thead><tbody>${worst.map(tr).join('')}</tbody></table></div>
  <p class="s" style="margin:6px 0 0">沒算手續費和證交稅（一買一賣約 0.4–0.6%）。樣本越多越可靠；市場氣氛改變時，過去有效的條件也可能失效。</p>`}
EX.renderBT=renderBT;EX.renderUSHeat=()=>renderUSHeat();EX.sysStatus=()=>{try{sysStatus()}catch(e){}};
function avoidSet(){const d=D(),R=d.regime||{},rk=d.risk||{};return new Set([...(R.avoid||[]).map(a=>a[0]),...Object.keys(rk.punish||{}),...(rk.near||[])])}
function adjust(list){const A=avoidSet();return (list||[]).map(x=>A.has(x.c)?{...x,st:1,ok:false,av:true}:x).sort((a,b)=>(a.av?1:0)-(b.av?1:0))}
EX.adjust=adjust;EX.avoidSet=avoidSet;
const RULE={ov:{'先觀望':[4,1,'今天不建議新買隔日沖。真的要做，只挑 ★★★★ 以上 1 檔、用平常 1/3 的資金。'],'中性':[4,2,'可以小量做：只挑 ★★★★ 以上，最多 2 檔，每檔用平常一半的資金。'],'適合':[3,3,'環境順，可以做：★★★ 以上，最多 3 檔。'],'可以分批':[3,3,'環境順，可以做：★★★ 以上，最多 3 檔。']},
  dt:{'先觀望':[4,1,'今天不建議當沖，盤勢容易來回洗。真的要做只挑 ★★★★ 以上 1 檔、小量。'],'中性':[4,2,'可以挑 ★★★★ 以上的做，最多 2 檔，一定要設停損、不留倉。'],'適合':[3,3,'波動和量都夠，可以做 ★★★ 以上，最多 3 檔，照停損走。'],'可以分批':[3,3,'可以做 ★★★ 以上，最多 3 檔。']}};
function planPicks(k,live){const v=verdict(k),rule=RULE[k][v.l]||RULE[k]['中性'];const [minSt,maxN,adv]=rule;const I=live&&live.intra;const key=k==='ov'?'ro':'rd';const d=D();
  const raw=(I&&I[key]?adjust(I[key]):[]).map(x=>{if(x.av)return x;const st=(d.stocks||{})[x.c];if(!st||!st.r||st.r.length<25)return x;try{const f=forecast(x.c,st.r);if(f.score<=-.12)return{...x,st:Math.max(1,(x.st||1)-(k==='ov'?1:0)),fcNeg:true,why:(x.why||'')+(k==='ov'?'；走勢預估偏空，星等降一級':'；走勢預估偏空，只適合當天短打')};if(f.score>=.12)return{...x,why:(x.why||'')+'；走勢預估偏多'};}catch(e){}return x}).sort((a,b)=>(b.st||0)-(a.st||0)||(b.s||0)-(a.s||0));
  return {v,minSt,maxN,adv,cand:raw.filter(x=>!x.av&&!x.lu&&(x.st||0)>=minSt).slice(0,maxN),best:raw.find(x=>!x.av&&!x.lu),top:raw.filter(x=>!x.av&&!x.lu).slice(0,3),lu:raw.filter(x=>x.lu&&!x.av).slice(0,3),has:!!(I&&I[key])}}
EX.planPicks=k=>planPicks(k,window.TWLIVE);
function planCol(k,live,hm){const pp=planPicks(k,live);const v=pp.v,minSt=pp.minSt,adv=pp.adv;const d=D();
  const today=new Date(Date.now()+480*60000).toISOString().slice(0,10);const md=(+today.slice(5,7))+'/'+(+today.slice(8,10));const night=((d.regime||{}).events||[]).filter(e=>{const m=e[1].match(/(\d+)\/(\d+)\s*(晚上|晚間|深夜)/);return !m||(+m[1]+'/'+(+m[2]))===md}).find(e=>(e[0]===today&&!/\d+\/\d+/.test(e[1]))||new RegExp(md+'\\s*(晚上|晚間|深夜)').test(e[1])||(e[0]>today&&e[0]<=fdays(today,1)[0]&&/21:30|22:00|晚上/.test(e[1])&&!/\d+\/\d+/.test(e[1].replace(/（.*?）/,''))));
  const I=live&&live.intra;const key=k==='ov'?'ro':'rd';const early=k==='ov'&&hm<750;const lu=pp.lu,cand=pp.cand,best=pp.best;
  const fcT=c=>{const st=(d.stocks||{})[c];if(!st||!st.r||st.r.length<25)return'';try{const f=forecast(c,st.r);const pu=f.path[4].pu;return ` · 5 日上漲機率 ${fmt(pu*100,0)}%`}catch(e){return''}};
  const row=x=>`<li><b><button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button></b> <span class="mute">${esc(x.c)}${x.x==='otc'?' 上櫃':''}</span> <span style="color:#d97706">${'★'.repeat(x.st||0)}</span> ${px(x.p)} <span class="${sg(x.ch)}">${pm(x.ch,2)}%</span>
    <div>${k==='ov'?'收盤前在':'拉回到'} <b>${px(x.e)}</b> 附近、停損 <b class="dn">${px(x.sl)}</b>、目標 <b class="up">${px(x.tg)}</b>${x.tg2&&x.tg2>x.tg?' / '+px(x.tg2):''}</div><div class="s">${esc(x.why||'')}${fcT(x.c)}</div>${k==='ov'?btHTML(x,'ov'):''}</li>`;
  let body='';
  if(!I||!I[key])body='<p class="note">盤中清單 09:00 開盤後才會出現。</p>';
  else{if(cand.length)body=`<p style="margin:6px 0 2px"><b>${early?'目前最有機會（12:30 後再確認，太早會變）':'今天可以考慮的'}</b></p><ol class="pl">${cand.map(row).join('')}</ol>`;
    else body=`<p style="margin:6px 0"><b>目前沒有夠好的${NM[k]}標的（要 ${'★'.repeat(minSt)} 以上）。空手也是一種選擇。</b></p>${pp.top.length?`<p style="margin:4px 0 2px"><b>如果還是要做，系統排名前 ${pp.top.length} 名</b><span class="s">（還沒達到 ${'★'.repeat(minSt)} 門檻：資金用平常 1/3、只挑 1 檔、一定設停損）</span></p><ol class="pl">${pp.top.map(row).join('')}</ol>`:''}`;
    if(k==='ov'&&lu.length)body+=`<p class="s">鎖漲停的（排隊不一定買得到，隔天常開高）：${lu.map(x=>esc(x.n)).join('、')}</p>`}
  const warn=night&&k==='ov'?`<p class="s" style="color:#c2410c;font-weight:700">⚠ 今晚有 ${esc(night[1])}，留倉過夜風險比較高，資金再減半。</p>`:'';
  return `<div class="pc ${v.l==='先觀望'?'no':v.l==='中性'?'mid':'ok'}"><h3>${NM[k]}：<span class="lb2">${esc(v.l)}</span></h3><p style="margin:4px 0">${adv}</p>${warn}${body}
    <p class="s" style="margin:6px 0 0">${v.src==='ai'?`依 Claude ${esc(d.regimeAI.date)} 綜合研判${v.diff?`（系統規則算出來是「${esc(v.rule)}」，因為已經把昨晚美股、期貨夜盤等新消息算進去，以這個為準）`:''}`:'依系統規則判斷'}</p></div>`}
function yesterdayOv(live){const d=D();const P=adjust((d.picks||{}).ov||[]).filter(x=>x.ok||x.st>=4).slice(0,5);if(!P.length)return'';const q=(live&&live.q)||{};
  return `<div class="pc"><h3>昨天（${esc(d.asof)}）收盤選的隔日沖，今天怎麼賣</h3><ul class="pl">${P.map(x=>{const z=q[x.c];const st=(d.stocks||{})[x.c];if(!z||!z.p)return `<li>${esc(x.n)} ${esc(x.c)}：還沒有今天的報價</li>`;
    const op=z.o||z.p,yc=z.y||x.p;const gap=(op/yc-1)*100;const now=(z.p/yc-1)*100;
    const yl0=st&&st.r&&st.r.length?st.r[st.r.length-1][3]:null;const yl=yl0?` ${px(yl0)}`:'';
    const adv=now<=-2?`走弱了，跌破昨天低點${yl}就出場，不要攤平`:gap>0.5?(now>=gap?'開高又往上，可以先賣一半，剩下用今天最低當停損':now>0?'開高後拉回，隔日沖最好的賣點已經過了，剩下的趁還在紅盤先出':'開高走低翻黑，盡快出場'):now>=1.5?`開盤沒開高，但盤中轉強（現在 ${pm(now,1)}%），可以趁強先賣一半，剩下跌破今天最低就走`:`沒有開高，照紀律：跌破昨天低點${yl}就出場，不要硬抱`;
    return `<li><b><button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button></b>：今天開盤 ${pm(gap,2)}%、現在 <span class="${sg(now)}">${pm(now,2)}%</span>　→ ${adv}</li>`}).join('')}</ul></div>`}
function twNow(){const t=new Date(Date.now()+480*60000);return{iso:t.toISOString().slice(0,10),hm:t.getUTCHours()*60+t.getUTCMinutes(),wd:t.getUTCDay()}}
function focusDay(){const n=twNow();const tr=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);return tr&&n.hm<=810?n.iso:fdays(n.iso,1)[0]}
function usLine(){const u=D().usx;if(!u||!u.series)return null;const ch=k=>{const s=u.series[k];if(!s||s.length<2)return null;const a=s[s.length-1][1],b=s[s.length-2][1];return b?(a/b-1)*100:null};
  return{sox:ch('^SOX'),nq:ch('NQ=F'),tsm:ch('TSM'),asof:u.asof}}
function nextPlan(L){const d=D();const fd=focusDay();const n0=twNow();const liveSrc=!!(L&&L.intra&&L.t&&L.t.slice(0,10)===n0.iso&&d.asof!==n0.iso);const srcDay=liveSrc?n0.iso:d.asof;const A=avoidSet();const st=c=>(d.stocks||{})[c];
  const lowOf=x=>{if(x.lo)return x.lo;const s=st(x.c);return s&&s.r&&s.r.length&&s.r[s.r.length-1][0]===mdS(d.asof).replace(/^(\d)\//,'0$1/').replace(/\/(\d)$/,'/0$1')?s.r[s.r.length-1][3]:null};const hiOf=x=>x.hi||x.p*(1+(x.nh||0)/100);
  const U=usLine();let usTxt='',usAdj=0;
  const usFresh=U&&U.asof&&(()=>{const m=U.asof.match(/(\d+)\/(\d+)/);if(!m)return false;return (+m[1])*100+ +m[2]>=(+srcDay.slice(5,7))*100+ +srcDay.slice(8,10)||(+m[1]===1&&+srcDay.slice(5,7)===12)})();
  if(U&&U.sox!=null&&!usFresh)usTxt=`美股：今晚美股收盤後（明早 06:15）會自動加入判斷。${U.nq!=null?`目前那斯達克期貨 <b class="${sg(U.nq)}">${pm(U.nq,2)}%</b>。`:''}`;
  else if(U&&U.sox!=null){usAdj=U.sox<=-2?-1:U.sox>=2?1:0;usTxt=`美股（${esc(U.asof)}）：費半 <b class="${sg(U.sox)}">${pm(U.sox,2)}%</b>${U.tsm!=null?`、台積電 ADR <b class="${sg(U.tsm)}">${pm(U.tsm,2)}%</b>`:''}${U.nq!=null?`、那斯達克期貨 <b class="${sg(U.nq)}">${pm(U.nq,2)}%</b>`:''}。${usAdj<0?'美股大跌，明天開盤容易開低：隔日沖持股開盤先處理、當沖前 30 分鐘先別動。':usAdj>0?'美股大漲，明天容易開高：隔日沖持股可以賣在開高，當沖不要追開盤第一根。':'美股變化不大，照計畫走。'}`}
  const pend=liveSrc?'<p class="s" style="color:#d97706">現在是用收盤即時資料算的；三大法人（約 16:30）和完整收盤資料出來後會自動換成更準的版本。</p>':(d.pending||[]).length?`<p class="s" style="color:#d97706">${esc(d.pending.join('、'))}還沒公布，先用前一次的資料，17:20 會自動補上。</p>`:'';
  const md0=(+srcDay.slice(5,7))+'/'+(+srcDay.slice(8,10));const ev=((d.regime||{}).events||[]).find(e=>new RegExp(md0+'\\s*(晚上|晚間|深夜)').test(e[1])||(e[0]===fd&&/21:30|晚上|開盤前/.test(e[1])));
  const evTxt=ev?`<p class="s" style="color:#c2410c;font-weight:700;margin:6px 0 0">⚠ 今晚到明早有 ${esc(ev[1])}：明天開盤可能大幅跳空，隔日沖持股開盤就先處理，當沖等 09:30 方向出來再動。</p>`:'';
  const vo=verdict('ov',fd),vd=verdict('dt',fd);
  const fromLive=x=>({...x,lo:x.l,hi:x.h,lu:x.lu});
  const ovSrc=liveSrc?(L.intra.ro||[]).map(fromLive):((d.picks||{}).ov||[]);
  const ovP=adjust(ovSrc).filter(x=>!x.av&&(x.st||0)>=3).sort((a,b)=>(b.st||0)-(a.st||0)).slice(0,5);
  const ovRows=ovP.map(x=>{const lo=lowOf(x);return `<li><b><button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button></b> <span class="mute">${esc(x.c)}</span> <span style="color:#d97706">${'★'.repeat(x.st)}</span> 收 ${px(x.p)} <span class="${sg(x.ch)}">${pm(x.ch,2)}%</span>${x.lu?' <span class="xt r">漲停</span>':''}
    <div>明天開高 1–3% 先賣一半，開高走低剩下的也出；沒開高${lo?`、跌破 <b class="dn">${px(lo)}</b>（今天低點）`:''}就出場</div>${btHTML(x,'ov')}${(()=>{const P=patOf(x.c);const v=P&&P.h[5];return v&&v[5]<=.4?`<div class="s" style="color:#c2410c">⚠ 5 天型態偏弱（跑贏大盤只有 ${Math.round(v[5]*100)}%）：隔天開高就走，不要抱成波段</div>`:''})()}</li>`}).join('');
  const dtSrc=liveSrc?[...(L.intra.rd||[]),...(L.intra.dt||[]).filter(x=>!(L.intra.rd||[]).some(y=>y.c===x.c))].map(fromLive):((d.picks||{}).dt||[]);
  const dtP=adjust([...dtSrc]).filter(x=>!x.av).slice(0,6).map(x=>{const s=st(x.c);let sc=x.st||3;let f=null;if(s&&s.r&&s.r.length>=25){try{f=forecast(x.c,s.r);if(f.score<=-.2)sc--;if(f.score>=.2)sc++}catch(e){}}return{...x,sc,f}}).sort((a,b)=>b.sc-a.sc).slice(0,4);
  const dtRows=dtP.map(x=>{const hi=hiOf(x),lo=lowOf(x);const k=Math.max(1,Math.min(5,x.sc));return `<li><b><button class="nm-btn" data-q="${esc(x.c)}">${esc(x.n)}</button></b> <span class="mute">${esc(x.c)}</span> <span style="color:#d97706">${'★'.repeat(k)}</span> 收 ${px(x.p)} <span class="${sg(x.ch)}">${pm(x.ch,2)}%</span>・${liveSrc?'今天振幅':'平常一天波動'} ${fmt(x.amp,1)}%
    <div>站上 <b class="up">${px(hi)}</b>（今天高點）帶量才做多${lo?`；跌破 <b class="dn">${px(lo)}</b>（今天低點）不碰`:''}</div>${x.f?`<div class="s">走勢預估${x.f.score>=.12?'偏多':x.f.score<=-.12?'偏空':'中性'}・5 日上漲機率 ${fmt(x.f.path[4].pu*100,0)}%</div>`:''}${btHTML(x,'dt')}</li>`}).join('');
  const lbl=v=>`<span class="lb2">${esc(v.l)}</span>`;const cls=v=>v.l==='先觀望'?'no':v.l==='中性'?'mid':'ok';
  return `<div class="pgrid"><div class="pc ${cls(vo)}"><h3>隔日沖（${mdS(fd)}）：${lbl(vo)}</h3>
    <p style="margin:6px 0 2px"><b>${esc(srcDay)} 收盤${liveSrc?'（用收盤即時資料，傍晚法人資料出來後會再更新）':''}選出的，${mdS(fd)} 怎麼賣</b>（收盤有買的話）</p>${ovRows?`<ol class="pl">${ovRows}</ol>`:'<p class="s">今天收盤沒有夠好的隔日沖標的。</p>'}
    <p class="s" style="margin:6px 0 0">${mdS(fd)} 要再買新的：12:30 以後這裡會換成盤中即時推薦。</p></div>
    <div class="pc ${cls(vd)}"><h3>當沖觀察名單（${mdS(fd)}）：${lbl(vd)}</h3><p class="s" style="margin:4px 0">${esc((RULE.dt[vd.l]||RULE.dt['中性'])[2])}下面是 ${dtP.length} 檔觀察名單，開盤後照關鍵價挑出真的轉強的${(RULE.dt[vd.l]||RULE.dt['中性'])[1]} 檔就好。</p>${dtRows?`<ol class="pl">${dtRows}</ol>`:'<p class="s">沒有合適的觀察名單。</p>'}
    <p class="s" style="margin:6px 0 0">開盤後 09:10 起這裡會換成盤中即時推薦。</p></div></div>
    ${patBoard()}${usTxt?`<p style="margin:10px 0 0">${usTxt}</p>`:''}${evTxt}${pend}`}
function renderPlan(j){const P=$('picks');if(!P)return;let box=$('plan');if(!box){const w=P.querySelector('.wrap');const anchor=$('intra')||w.querySelector('.pk-tabs');if(!anchor)return;box=document.createElement('div');box.id='plan';anchor.before(box)}
  const n=twNow();const tr=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);const isToday=j&&j.t&&j.t.slice(0,10)===n.iso;const hm=isToday?+j.t.slice(11,13)*60+ +j.t.slice(14,16):0;
  const d=D();const phase=tr&&isToday&&n.hm>=540&&n.hm<810?'live':'next';
  const title=phase==='live'?'今天的作戰計畫（只看這裡就好）':phase==='closed'?'收盤了：今天的結果和明天怎麼做':`${mdS(focusDay())}（${wd(focusDay())}）的作戰計畫`;
  const useLive=isToday&&d.asof!==n.iso&&tr;const note=phase==='live'?`依 ${esc(j.t.slice(11,16))} 盤中資料・每 1.5 分鐘自動更新`:useLive?`依今天收盤即時資料（${esc(j.t.slice(11,16))}）・傍晚法人資料出來後自動更新`:`依 ${esc(d.asof)} 收盤資料（${esc(d.updated||'')} 更新）・明早 06:15 加入美股結果再更新`;
  let inner;
  if(phase==='live')inner=`<div class="pgrid">${planCol('ov',j,hm)}${planCol('dt',j,hm)}</div>${yesterdayOv(j)}`;
  else if(phase==='closed')inner=`<div class="pgrid">${planCol('ov',j,810)}${planCol('dt',j,810)}</div><p class="s">上面是 13:30 收盤時的最後排名（收盤前有買的參考）。</p>`;
  else inner=nextPlan(j);
  try{inner=invHTML(j,phase)+inner}catch(e){console.warn('inv',e)}
  box.innerHTML=`<div class="plan"><div class="ih"><h3>${title}</h3><span class="note" style="margin:0">${note}</span></div>${inner}
  <p class="s" style="margin:8px 0 0">這裡已經把「環境判斷、要避開的股票、星等、走勢預估、美股和重大事件」合在一起給一個答案；下面的清單是完整排名。都只是條件和機率，不是保證，停損一定要設。</p></div>`;try{nightBoard()}catch(e){console.warn('nb',e)}}
function sysStatus(){const top=document.querySelector('#twView .band.top .wrap');if(!top)return;let el=$('sysStatus');if(!el){el=document.createElement('div');el.id='sysStatus';el.className='note';el.style.cssText='margin:8px 0 0;font-size:13px';const h=top.querySelector('h1');(h&&h.parentElement?h.parentElement:top).appendChild(el)}
  const n=twNow();const d=D();const L=window.TWLIVE,UL=window.USLIVE;const tr=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);
  const sched=[[375,'加入美股收盤結果'],[530,'盤中即時清單'],[810,'收盤速報、明天計畫'],[940,'盤後完整更新'],[1040,'法人補充更新'],[1290,'融資、處置股更新']];
  let next=null;if(tr)for(const [m,t] of sched)if(m>n.hm){next=[n.iso,m,t];break}
  if(!next){const nd=fdays(n.iso,1)[0];next=[nd,375,'加入美股結果']}
  const hhmm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  const ok=(t,maxMin)=>t&&(Date.now()-Date.parse(t.replace(' ','T')+'+08:00'))<maxMin*60e3;
  const liveOn=tr&&n.hm>=540&&n.hm<=816;
  el.innerHTML=`資料狀態：盤後 ${esc((d.updated||'').slice(5))} ✓・台股盤中 ${liveOn?(L&&L.t?(ok(L.t,6)?esc(L.t.slice(11,16))+' ✓ 更新中':esc(L.t.slice(11,16))+' ⚠ 延遲'):'⚠ 還沒收到'):'休市中'}・美股 ${UL&&UL.t?esc(UL.t.slice(11,16))+(ok(UL.t,8)?' ✓ 更新中':''):'—'}・下一次自動更新：${next[0]===n.iso?'今天':mdS(next[0])} ${hhmm(next[1])} ${next[2]}`}
function collapseAI(){const a=document.querySelector('#regime .aibox');if(!a||a.closest('details')||!/盤前的看法/.test(a.querySelector('h3')?.textContent||''))return;const d=document.createElement('details');d.className='aiold';d.innerHTML=`<summary style="cursor:pointer;min-height:40px;display:flex;align-items:center;color:var(--mute)">${esc(a.querySelector('h3').childNodes[0].textContent.trim())} ${esc((D().regimeAI||{}).date||'')} 盤前的看法（已過期，上面的判斷已用最新資料，點開看原文）</summary>`;a.before(d);d.appendChild(a)}
setInterval(()=>{try{renderPlan(window.TWLIVE);collapseAI();sysStatus()}catch(e){}},60000);


/* ---------- 型態機率（歷史實測） ---------- */
const PD={r:{A:'近 20 日大跌超過 15%',B:'近 20 日跌 5–15%',C:'近 20 日盤整（±5%）',D:'近 20 日漲 5–15%',E:'近 20 日大漲超過 15%'},m:{Uu:'站上往上的 20 日線',Ud:'站上 20 日線但 20 日線還往下',Du:'跌破往上的 20 日線',Dd:'在往下的 20 日線下面'},s:{'1':'RSI 超賣','2':'RSI 偏弱','3':'RSI 偏強','4':'RSI 過熱'},q:{d:'今天大跌',f:'今天漲跌不大',u:'今天大漲'},v:{l:'量縮',n:'量正常',h:'爆量'}};
function patDesc(k){const a=(k||'').split('|');return [PD.r[a[0]],PD.m[a[1]],PD.s[a[2]],PD.q[a[3]],PD.v[a[4]]].filter(Boolean).join('、')}
function patOf(c){const F=D().fc;return F&&F.s&&F.s[c]?{key:F.s[c][0],h:{1:F.s[c][1],5:F.s[c][2],10:F.s[c][3],20:F.s[c][4]},base:F.base,F}:null}
EX.patOf=patOf;
function patVerdict(P){const v5=P.h[5],v10=P.h[10];if(!v5)return null;const b=v5[5],b10=v10?v10[5]:b;const n=v5[0];
  if(n>=40&&b>=.65&&b10>=.55)return['up','高機率跑贏大盤'];if(n>=40&&b<=.35&&b10<=.45)return['dn','高機率輸給大盤'];if(b>=.58)return['up','略偏強'];if(b<=.42)return['dn','略偏弱'];return['','沒有明顯優勢']}
EX.patVerdict=patVerdict;
function patHTML(P){if(!P)return'';const H=[1,5,10,20];const lab={1:'1 天後',5:'5 天後',10:'10 天後',20:'20 天後'};const big={1:3,5:5,10:7,20:10};const V=patVerdict(P)||['','—'];
  const lvl=n=>['只比對近 20 日漲跌','再加上 20 日線','再加上 RSI','再加上今天漲跌','五個條件都相同'][n]||'';
  const row=h=>{const v=P.h[h];if(!v)return'';const B=(P.base||{})[h]||[];const hp=x=>x>=.65?'up':x<=.35?'dn':'';
    return `<tr><td>${lab[h]}</td><td class="n">${v[0]}</td><td class="n ${hp(v[5])}"><b>${Math.round(v[5]*100)}%</b></td><td class="n ${sg(v[6])}">${pm(v[6],1)}%</td><td class="n ${hp(v[1])}">${Math.round(v[1]*100)}%</td><td class="n ${sg(v[2])}">${pm(v[2],1)}%</td><td class="n">${Math.round(v[3]*100)}%</td><td class="n">${Math.round(v[4]*100)}%</td></tr>`};
  const F=P.F;const b5=(P.base||{})[5];
  return `<div class="patbox"><h4>歷史型態機率 <span class="xt ${V[0]==='up'?'g':V[0]==='dn'?'r':''}">${V[1]}</span></h4>
  <p class="s" style="margin:2px 0 6px">現在的型態：<b>${esc(patDesc(P.key))}</b>。用 ${esc(String(F.from||'').slice(4,6))}/${esc(String(F.from||'').slice(6))}–${esc(String(F.to||'').slice(4,6))}/${esc(String(F.to||'').slice(6))} 全部上市股票實際算的（${lvl((P.h[5]||[])[7])}）：</p>
  <div class="scroll"><table><thead><tr><th></th><th class="n">次數</th><th class="n">跑贏大盤</th><th class="n">平均贏大盤</th><th class="n">上漲機率</th><th class="n">平均漲跌</th><th class="n">大漲機率</th><th class="n">大跌機率</th></tr></thead><tbody>${H.map(row).join('')}</tbody></table></div>
  <p class="s" style="margin:6px 0 0">「大漲／大跌」是 1 天 ±3%、5 天 ±5%、10 天 ±7%、20 天 ±10%。這段期間大盤整體偏弱（所有股票 5 天後上漲的只有 ${b5?Math.round(b5[1]*100):'—'}%），所以「上漲機率」普遍偏低；「跑贏大盤」不受大盤方向影響，比較能看出這檔本身強不強。<b>65% 以上或 35% 以下、而且次數夠多</b>才算高機率。</p></div>`}
function patBoard(){const F=D().fc;if(!F||!F.up)return'';const nm=c=>(D().names||{})[c]||c;
  const li=(x,up)=>`<li><b><button class="nm-btn" data-q="${esc(x[0])}">${esc(nm(x[0]))}</button></b> <span class="mute">${esc(x[0])}</span>：5 天後跑贏大盤 <b class="${up?'up':'dn'}">${Math.round(x[2][5]*100)}%</b>（平均 ${pm(x[2][6],1)}%）、10 天後 ${x[3]?Math.round(x[3][5]*100)+'%':'—'}<span class="s">・過去 ${x[2][0]} 次</span></li>`;
  return `<div class="pgrid" style="margin-top:12px"><div class="pc ok"><h3>高勝率型態（未來 5–10 天）</h3><p class="s">現在的型態，歷史上最常跑贏大盤的股票。適合波段，不是隔日沖。</p><ol class="pl">${F.up.slice(0,6).map(x=>li(x,1)).join('')||'<li class="mute">今天沒有</li>'}</ol></div>
  <div class="pc no"><h3>最該避開的型態</h3><p class="s">歷史上最常輸給大盤的；手上有的考慮減碼，不要攤平。</p><ol class="pl">${F.dn.slice(0,5).map(x=>li(x,0)).join('')||'<li class="mute">今天沒有</li>'}</ol></div></div>`}
EX.patBoard=patBoard;

EX.levels=levels;EX.liveOf=liveOf;EX.loadEvents=loadEvents;EX.usQuote=usQuote;EX.priceOf=priceOf;EX.getPort=()=>PORT;EX.sellCost=sellCost;EX.buyCost=buyCost;EX.loadUS=loadUS;
/* ---------- 啟動 ---------- */
EX.init=function(d){window.TWD=d;if(window.SC){SC.onQuickChart=EX.onQuickChart;SC.liveRows=liveRows}
  const hero=document.querySelector('#twView header .wrap');if(hero&&!document.querySelector('.jump'))hero.insertAdjacentHTML('beforeend','<nav class="jump" aria-label="跳到">'+[['regime','玩法雷達'],['pre','盤前國際'],['market','大盤'],['heat','熱力圖'],['picks','條件選股'],['track','成績單'],['rank','系統評分'],['port','我的持股'],['watch','自選股'],['news','消息面']].map(x=>`<a href="#${x[0]}">${x[1]}</a>`).join('')+'</nav>');
  const al=$('alerts');const alSec=al&&al.closest('section');if(alSec&&!$('regime')){alSec.id=alSec.id||'alertsSec';section('regime','',alSec.id);section('pre','','regime')}
  if(!$('heat'))section('heat','','market');if(!$('track'))section('track','','picks');if(!$('port'))section('port','',null,'watch');
  const ua=$('u_alerts');const uaSec=ua&&ua.closest('section');if(uaSec&&!$('u_heat')){uaSec.id=uaSec.id||'u_alertsSec';section('u_heat','',uaSec.id)}
  [renderRegime,renderPre,renderHeat,renderTrack,renderPort,renderExr,hookDetail,hookQuick,()=>renderIntra(window.TWLIVE),()=>renderPlan(window.TWLIVE),collapseAI,sysStatus,renderBT].forEach(f=>{try{f()}catch(e){console.warn('extra',f.name,e)}});
  const uv=$('usView');if(uv){const chk=()=>{if(!uv.hidden)renderUSHeat()};new MutationObserver(chk).observe(uv,{attributes:true,attributeFilter:['hidden']});chk()}
  if(PORT.some(p=>p.m==='us'))loadUS();pullMis();
  setInterval(async()=>{try{if(document.hidden)return;const j=await fetch('data/data.json?t='+Date.now(),{cache:'no-store'}).then(r=>r.json());if(j.updated&&window.TWD&&j.updated!==window.TWD.updated){const busy=document.querySelector('.qv-wrap.on,#modal.on,#chatBox:not([hidden]) input:focus');if(busy)return;sessionStorage.setItem('tw-y',String(scrollY));location.reload()}}catch(e){}},300000);
  try{const y=sessionStorage.getItem('tw-y');if(y){sessionStorage.removeItem('tw-y');setTimeout(()=>scrollTo(0,+y),600)}}catch(e){}setInterval(()=>{const t=new Date(Date.now()+(new Date().getTimezoneOffset()+480)*60000);const m=t.getHours()*60+t.getMinutes();if(t.getDay()>0&&t.getDay()<6&&m>=540&&m<=820)pullMis()},60000);
};
/* ---------- 明天大盤偏空 → 反一（00632R）隔日沖 ---------- */
function invHTML(j,phase){const d=D(),V=d.inv;if(!V||!V.t)return'';const n=twNow();
  const tr0=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);const isT=j&&j.t&&j.t.slice(0,10)===n.iso;
  if(isT&&j.ix&&j.ix.p&&j.ix.y)window.__ix={d:n.iso,p:j.ix.p,y:j.ix.y};const IX=window.__ix&&window.__ix.d===n.iso?window.__ix:null;
  const liveToday=!!IX&&d.asof!==n.iso;if(!liveToday&&tr0&&n.hm>=540&&d.asof!==n.iso)return '<div class="pc mid" style="margin-bottom:10px"><h3>⚖ 明天大盤 / 反一判斷</h3><p class="s">這一輪沒抓到加權指數即時資料，1.5 分鐘後自動再算。</p></div>';
  const r=liveToday?(IX.p/IX.y-1)*100:V.today.r;
  const bk=r<=-3?'A':r<=-1.5?'B':r<=-.5?'C':r<.5?'F':r<1.5?'D':'E';const tr=V.today.tr;
  const S=(V.t[bk+'|'+tr]&&V.t[bk+'|'+tr][0]>=25)?V.t[bk+'|'+tr]:V.t[bk];if(!S)return'';
  const p0=(S[1]*S[0]+V.pDown*10)/(S[0]+10);let pd=p0,mean=S[2],usTxt='';
  const ref=(tr0&&n.hm>=540)?n.iso:twLastClose();const X=usX(ref);
  if(X&&X.k!=='none'&&window.USLIVE&&USLIVE.day>=ref&&d.usb&&d.usb.m&&d.usb.m['^SOX']){const bo=d.usb.m['^SOX'][3],x=X.x['^SOX'];pd=1-Phi(PhiInv(1-p0)+bo*x/Math.max(.6,V.sd));mean=S[2]+bo*x;usTxt=`，再加上${esc(X.src)}`}
  const pdC=Math.min(.9,Math.max(.1,pd));const trT={up:'大盤在往上的 20 日線之上',dn:'大盤在往下的 20 日線之下',mx:'大盤在 20 日線附近'}[tr]||'';
  const bkT={A:'大跌 3% 以上',B:'跌 1.5–3%',C:'跌 0.5–1.5%',F:'漲跌不到 0.5%',D:'漲 0.5–1.5%',E:'漲 1.5% 以上'}[bk];
  const base=`今天大盤 <b class="${sg(r)}">${pm(r,2)}%</b>（${bkT}、${trT}）。過去 3 年一樣的情況有 ${S[0]} 次，隔天大盤下跌 <b>${Math.round(S[1]*100)}%</b>、平均 <span class="${sg(S[2])}">${pm(S[2],2)}%</span>${usTxt}，系統估明天大盤<b>下跌機率 ${Math.round(pdC*100)}%</b>。`;
  const c632=(d.close||{})['00632R'];const est=c632&&liveToday?c632*(1-r/100):c632;void tr0;
  const tagT=phase==='live'?'收盤前（13:15–13:25）':'明天收盤前（若情況沒變）';
  if(pdC>=.56)return `<div class="pc no" style="margin-bottom:10px"><h3>📉 明天大盤偏空：反一隔日沖可以考慮</h3><p style="margin:4px 0">${base}</p>
    <ol class="pl"><li><b><button class="nm-btn" data-q="00632R">元大台灣50反1</button></b> <span class="mute">00632R</span> <span style="color:#d97706">${'★'.repeat(pdC>=.65?4:3)}</span> ${est?'約 '+px(est):''}
    <div>${tagT}買、明天 09:00–09:30 賣；明天大盤若開高 0.8% 以上（反一開低 0.8% 以上）就直接停損出場</div><div class="s">反一跟台灣 50 每天反向，大盤跌 1% 它約漲 1%。ETF 證交稅 0.1%，比個股便宜。只適合短抱，放久了會因為每天重新平衡而耗損。</div></li></ol>
    <p class="s" style="margin:4px 0 0">這時候做多的隔日沖要更保守；手上有多單也可以用反一避險。</p></div>`;
  if(pdC<=.40)return `<div class="pc ok" style="margin-bottom:10px"><h3>📈 明天大盤偏多：不適合反一</h3><p style="margin:4px 0">${base}反一隔日沖勝算低，${r<=-1.5?'大跌後隔天反彈的機會比較大，別追空。':'做多的隔日沖比較有利。'}</p></div>`;
  return `<div class="pc mid" style="margin-bottom:10px"><h3>⚖ 明天大盤方向不明顯：反一先不做</h3><p style="margin:4px 0">${base}機率太接近一半，反一隔日沖沒有優勢。${r<=-3?'大跌後常常會來回震盪，追空容易被軋。':''}</p></div>`}

/* ---------- 明天每檔情境（跟美股即時連動） ---------- */
const PhiInv=p=>{p=Math.min(.999,Math.max(.001,p));let lo=-6,hi=6;for(let i=0;i<50;i++){const m=(lo+hi)/2;Phi(m)<p?lo=m:hi=m}return(lo+hi)/2};
function twLastClose(){const n=twNow();const tr=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);return tr&&n.hm>=810?n.iso:(D().asof||n.iso)}
function usX(ref0){const L=window.USLIVE;const ref=ref0||twLastClose();const z={x:{'^SOX':0,'^GSPC':0},src:'還沒有美股資料，先當美股持平',k:'none'};
  if(!L||!L.q||!L.day||!L.et)return z;const q=L.q;const hm=+L.et.slice(11,13)*60+ +L.et.slice(14,16);
  const age=(Date.now()-Date.parse(L.t.replace(' ','T')+'+08:00'))/60e3;
  if(L.day>=ref&&hm>=570&&q['^SOX']&&q['^GSPC']){const fin=hm>=960;
    return{x:{'^SOX':q['^SOX'][1],'^GSPC':q['^GSPC'][1]},src:`${fin?'美股收盤':'美股盤中'}（美東 ${L.et.slice(11,16)}）：費半 ${pm(q['^SOX'][1],2)}%、標普 ${pm(q['^GSPC'][1],2)}%`,k:fin?'close':'live',t:L.t}}
  if(age<45&&q['NQ=F']&&q['ES=F']){const nq=q['NQ=F'][1],es=q['ES=F'][1];
    return{x:{'^SOX':nq*1.3,'^GSPC':es},src:`美股還沒開盤，先用期貨推估（${L.t.slice(11,16)}）：那斯達克期貨 ${pm(nq,2)}%、標普期貨 ${pm(es,2)}%`,k:'fut',t:L.t}}
  return z}
function nightOf(c,X){const B=D().usb;if(!B||!B.s||!B.s[c])return null;X=X||usX();const u=B.s[c];const fac=u[0],x=X.x[fac]||0,r=u[7];const w=Math.abs(r)<.12?0:1;
  const Eg=u[2]+w*u[1]*x,Pg=Phi(Eg/Math.max(.2,u[3]));const P=patOf(c);const h1=P&&P.h[1]&&P.h[1][0]>=30?P.h[1]:null;
  const shift=w*u[4]*x/Math.max(.4,u[6]);const Po=h1?Phi(PhiInv(h1[1])+shift):Phi((u[5]+w*u[4]*x)/Math.max(.4,u[6]));const Eo=(h1?h1[2]:u[5])+w*u[4]*x;
  const cp=v=>Math.min(.95,Math.max(.05,v));return{c,fac,x,b:w?u[4]:0,bg:w?u[1]:0,r,n:u[8],Eg,Pg:cp(Pg),Eo,Po:cp(Po),sd:u[6],h1}}
const facN={'^SOX':'費半','^GSPC':'標普 500'};
function nightHTML(c){const N=nightOf(c);if(!N)return'';const X=usX();
  const lv=N.Po>=.6?['up','明天偏向收紅']:N.Po<=.4?['dn','明天偏向收黑']:['','明天方向不明顯'];
  return `<h4>明天開盤、收盤情境<span class="xt ${lv[0]==='up'?'g':lv[0]==='dn'?'r':''}" style="margin-left:6px">${lv[1]}</span></h4>
  <div class="nbx"><div><span>開盤</span><b class="${sg(N.Eg)}">${pm(N.Eg,1)}%</b><i>開高機率 ${fmt(N.Pg*100,0)}%</i></div><div><span>收盤</span><b class="${sg(N.Eo)}">${pm(N.Eo,1)}%</b><i>收紅機率 ${fmt(N.Po*100,0)}%</i></div><div><span>跟美股連動</span><b>${N.b?(N.b>=0?'+':'')+fmt(N.b,2):'很弱'}</b><i>${N.b?`${facN[N.fac]}每漲 1%，這檔隔天平均 ${pm(N.b,2)}%`:'美股漲跌對它影響不明顯'}</i></div></div>
  <p class="s" style="margin:6px 0 12px">${esc(X.src)}。用過去 ${N.n} 天「前一晚美股 → 隔天這檔」的實際資料算的${N.h1?'，再加上這檔目前型態的歷史隔天表現':''}。美股每 2 分鐘更新一次，這裡會跟著變。</p>`}
let nbQ='';
function nightBoard(){const d=D();const B=d.usb;const box0=$('plan');if(!B||!B.s||!box0)return;const n=twNow();const tr=n.wd>=1&&n.wd<=5&&!HOL.has(n.iso);
  const show=!(tr&&n.hm>=540&&n.hm<810);let el=$('nightb');
  if(!show){if(el)el.hidden=true;return}
  if(!el){el=document.createElement('div');el.id='nightb';el.className='plan';el.innerHTML=`<div class="ih"><h3>🌙 明天每一檔的情境（跟美股即時連動）</h3><span class="note" id="nbSrc" style="margin:0"></span></div>
    <div id="nbMkt"></div><label class="nbs">查任何一檔：<input id="nbIn" inputmode="search" placeholder="代號或名稱，例如 2330、聯電" autocomplete="off"></label><div id="nbOne"></div><div id="nbList"></div>
    <p class="s" style="margin:8px 0 0">怎麼算：每檔用過去約 4 個月「台股收盤後那一晚美股（費半或標普，挑跟它關係比較強的那個）漲跌 → 隔天這檔開盤、收盤」的實際資料，加上這檔現在型態的歷史隔天表現。美股開盤前先用期貨推估，開盤後每 2 分鐘換成真正的指數，收盤後就是最終版。這是機率，不是保證。</p>`;box0.after(el);
    $('nbIn').addEventListener('input',e=>{nbQ=e.target.value.trim();nbOne()})}
  el.hidden=false;const X=usX();$('nbSrc').textContent=X.src;
  const M=B.m&&B.m['^SOX'];if(M){const g=M[1]+M[0]*X.x['^SOX'],o=M[4]+M[3]*X.x['^SOX'];$('nbMkt').innerHTML=`<p style="margin:6px 0">依目前美股，明天台股平均一檔 <b>開盤 <span class="${sg(g)}">${pm(g,2)}%</span></b>、<b>收盤 <span class="${sg(o)}">${pm(o,2)}%</span></b>。</p>`}
  const nm=c=>(d.names||{})[c]||c;const cl=d.close||{};
  const all=Object.keys(B.s).filter(c=>!/^00/.test(c)&&cl[c]).map(c=>nightOf(c,X)).filter(Boolean);
  const liq=all.filter(z=>z.n>=60&&(d.fc&&d.fc.s&&d.fc.s[z.c]));
  const row=z=>`<tr><td><button class="lnk" data-q="${esc(z.c)}">${esc(nm(z.c))}</button> <span class="mute">${esc(z.c)}</span></td><td class="n">${px(cl[z.c])}</td><td class="n ${sg(z.Eg)}">${pm(z.Eg,1)}%<div class="s">${fmt(z.Pg*100,0)}%</div></td><td class="n ${sg(z.Eo)}">${pm(z.Eo,1)}%<div class="s ${z.Po>=.6?'up':z.Po<=.4?'dn':''}">${fmt(z.Po*100,0)}%</div></td><td class="n">${z.b?pm(z.b,2):'—'}</td></tr>`;
  const head=`<thead><tr><th>股票</th><th class="n">今天收盤</th><th class="n">明天開盤<div class="s">開高機率</div></th><th class="n">明天收盤<div class="s">收紅機率</div></th><th class="n">美股 1% 影響</th></tr></thead>`;
  const up=[...liq].sort((a,b)=>b.Po-a.Po).slice(0,12),dn=[...liq].sort((a,b)=>a.Po-b.Po).slice(0,12);
  const sens=[...liq].filter(z=>z.b).sort((a,b)=>Math.abs(b.b*b.x)-Math.abs(a.b*a.x)).slice(0,10);
  $('nbList').innerHTML=`<div class="pgrid"><div><h4 class="up">明天最可能收紅</h4><div class="scroll"><table>${head}<tbody>${up.map(row).join('')}</tbody></table></div></div><div><h4 class="dn">明天最可能收黑</h4><div class="scroll"><table>${head}<tbody>${dn.map(row).join('')}</tbody></table></div></div></div>
   ${Math.abs(X.x['^SOX'])>=.3?`<h4 style="margin-top:10px">今晚美股影響最大的</h4><div class="scroll"><table>${head}<tbody>${sens.map(row).join('')}</tbody></table></div>`:''}
   <p class="s">共 ${all.length} 檔有算（成交量太小或上市不到 40 天的沒有）。點股票名稱看完整預估。</p>`;
  el.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{try{window.TWQ&&TWQ(b.dataset.q)}catch(e){}});
  nbOne();
  function nbOne(){const o=$('nbOne');if(!o)return;if(!nbQ){o.innerHTML='';return}const q=nbQ.toLowerCase();
    const hits=all.filter(z=>z.c.toLowerCase().startsWith(q)||nm(z.c).toLowerCase().includes(q)).slice(0,8);
    o.innerHTML=hits.length?`<div class="scroll"><table>${head}<tbody>${hits.map(row).join('')}</tbody></table></div>`:'<p class="mute">找不到（可能成交量太小、剛上市，或還沒有足夠的歷史資料）。</p>';
    o.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{try{window.TWQ&&TWQ(b.dataset.q)}catch(e){}})}
}
EX.nightBoard=nightBoard;EX.nightOf=nightOf;EX.usX=usX;
setInterval(()=>{try{nightBoard()}catch(e){console.warn('nightBoard',e)}},60000);
(function(){const css=document.createElement('style');css.textContent=`.nbx{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0}.nbx>div{border:1px solid var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column}.nbx span{font-size:12px;color:var(--mute)}.nbx b{font-size:20px}.nbx i{font-style:normal;font-size:12px;color:var(--mute)}@media(max-width:560px){.nbx{grid-template-columns:1fr 1fr}}.nbs{display:flex;gap:8px;align-items:center;margin:8px 0;flex-wrap:wrap}.nbs input{flex:1;min-width:200px;min-height:40px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}#nightb{margin-top:14px}button.lnk{background:none;border:0;padding:0;color:var(--acc);font:inherit;cursor:pointer;text-decoration:underline}`;document.head.appendChild(css)})();

})();
