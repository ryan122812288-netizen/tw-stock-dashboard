/* 美股盤中即時：讀 live-us 分支的 us_live.json，畫「美股作戰計畫」 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f2=(v,d=2)=>v==null||isNaN(v)?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const pm=(v,d=2)=>v==null||isNaN(v)?'—':(v>0?'+':'')+f2(v,d);
const sg=v=>v>0?'up':v<0?'dn':'';
const FX=()=>((window.TWD||{}).usx||{}).fx||32.5;
const usd=v=>v==null?'—':'$'+f2(v);
const twd=v=>v==null?'':`<span class="mute" style="font-size:12px">（約 NT$${Math.round(v*FX()).toLocaleString('en-US')}）</span>`;
const API='https://api.github.com/repos/ryan122812288-netizen/tw-stock-dashboard/contents/us_live.json?ref=live-us';
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/live-us/us_live.json';
let L=null,apiOff=0;
function etNow(){const s=new Date().toLocaleString('en-US',{timeZone:'America/New_York',hour12:false});const d=new Date(s);return{wd:d.getDay(),hm:d.getHours()*60+d.getMinutes(),iso:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}}
window.USTRYAPPLY=tryApply;function tryApply(){const j=window.USLIVE,s0=session();if(j&&(s0==='live'||s0==='post')&&window.USAPPLY&&window.USD&&j.q&&(Date.now()-Date.parse(j.t.replace(' ','T')+'+08:00'))<20*60e3){try{USAPPLY(j)}catch(e){console.warn(e)}}}
function session(){const e=etNow();const wk=e.wd>=1&&e.wd<=5;if(!wk)return'off';return e.hm<240?'night':e.hm<570?'pre':e.hm<960?'live':e.hm<1200?'post':'night'}
window.USPULL=()=>pull();async function pull(){let j=null;
  if(Date.now()>apiOff){try{j=window.GHFETCH?await GHFETCH(API):null;if(!window.GHFETCH){const r=await fetch(API,{headers:{Accept:'application/vnd.github.raw+json'},cache:'no-cache'});if(r.ok)j=await r.json()}}catch(e){if(e.rate)apiOff=Date.now()+900000}}
  if(!j){try{j=await fetch(RAW+'?t='+Date.now()).then(r=>r.ok?r.json():null)}catch(e){}}
  if(!j){try{j=await fetch('data/us_live.json?t='+Date.now()).then(r=>r.ok?r.json():null)}catch(e){}}
  if(j&&j.intra){L=j;window.USLIVE=j}tryApply();try{window.EX&&EX.nightBoard&&EX.nightBoard()}catch(e){}render();strip();window.EX&&EX.sysStatus&&EX.sysStatus()}
const stars=n=>`<span style="color:#d97706">${'★'.repeat(n||0)}${'☆'.repeat(5-(n||0))}</span>`;
const nb=x=>`<b><button class="nm-btn" data-uq="${esc(x.c)}">${esc(x.n)}</button></b> <span class="mute">${esc(x.c)}</span>`;
function ixRow(I){const ix=I.ix||{};const k=['^GSPC','^IXIC','^SOX','^VIX','TSM','NQ=F'].filter(s=>ix[s]);
  return `<div class="uix">${k.map(s=>`<div><span>${esc(ix[s].n)}</span><b>${f2(ix[s].p)}</b><i class="${sg(s==='^VIX'?-ix[s].ch:ix[s].ch)}">${pm(ix[s].ch)}%</i></div>`).join('')}</div>`}
function impact(I){const ix=I.ix||{};const sox=(ix['^SOX']||{}).ch,tsm=(ix['TSM']||{}).ch;if(sox==null)return'';const est=sox*0.35;
  return `<p style="margin:8px 0 0"><b>對台股的影響：</b>費半 <b class="${sg(sox)}">${pm(sox)}%</b>${tsm!=null?`、台積電 ADR <b class="${sg(tsm)}">${pm(tsm)}%</b>`:''} → ${sox>=1?'台股容易開高':sox<=-1?'台股容易開低':'對台股影響不大'}（依過去相關性，加權指數約 ${pm(est)}%）。${sox<=-2?'隔日沖持股開盤先處理。':sox>=2?'隔日沖持股可以賣在開高。':''}</p>`}
function swRow(x){return `<li>${nb(x)} ${stars(x.st)} ${usd(x.p)}${twd(x.p)} <span class="${sg(x.ch)}">${pm(x.ch)}%</span>
  <div>拉回 <b>${usd(x.e)}</b> 附近、停損 <b class="dn">${usd(x.sl)}</b>、目標 <b class="up">${usd(x.tg)}</b></div><div class="s">${esc(x.why||'')}</div></li>`}
function dtRow(x){return `<li>${nb(x)} ${stars(x.st)} ${usd(x.p)}${twd(x.p)} <span class="${sg(x.ch)}">${pm(x.ch)}%</span>
  <div>拉回 <b>${usd(x.e)}</b> 附近、停損 <b class="dn">${usd(x.sl)}</b>、目標 <b class="up">${usd(x.tg)}</b>（扣手續費淨 <b class="${sg(x.net)}">${pm(x.net)}%</b>）</div><div class="s">${esc(x.why||'')}</div></li>`}
function ltRow(x){return `<li>${nb(x)} ${stars(x.st)} ${usd(x.p)}${twd(x.p)} <span class="${sg(x.ch)}">${pm(x.ch)}%</span><div class="s">${esc(x.why||'')}</div></li>`}
function extList(I){const ex=I.ext||[];if(!ex.length)return '<p class="s">目前沒有盤前／盤後漲跌超過 2% 的大型股。</p>';
  return `<ol class="pl">${ex.slice(0,8).map(x=>`<li>${nb(x)} ${usd(x.xp)}${twd(x.xp)} <b class="${sg(x.xch)}">${pm(x.xch,1)}%</b> <span class="mute">（正常盤收 ${usd(x.p)}）</span>${x.a200?'':' <span class="s">・在 200 日線下</span>'}</li>`).join('')}</ol>`}
function staticPlan(){const U=window.USD||{};const P=U.picks||{};const sw=(P.sw||[]).slice(0,3),lt=(P.lt||[]).slice(0,3);
  const row=x=>{const a=(x.atr||2.5)/100*x.p;const e=+(x.p-0.5*a).toFixed(2),sl=+(e-1.2*a).toFixed(2),tg=+(e+2*(e-sl)).toFixed(2);return swRow({...x,st:x.st||4,e,sl,tg,why:`近 5 日 ${pm(x.r5,1)}%、平常一天波動約 ${f2(x.atr,1)}%`})};
  return `<div class="pgrid"><div class="pc ok"><h3>下一個交易日：波段觀察</h3><p class="s">昨天收盤強勢、帶量的股票。開盤後 30 分鐘站穩才考慮，不追開盤。</p><ol class="pl">${sw.map(row).join('')||'<li class="mute">沒有</li>'}</ol></div>
  <div class="pc mid"><h3>長期分批</h3><p class="s">長期趨勢向上、估值或位置合理的股票；用定期定額或分 3–5 次買。</p><ol class="pl">${lt.map(x=>ltRow({...x,st:x.st||4,why:`近 120 日 ${pm(x.r120,1)}%・離 52 週高點 ${pm(x.dh,1)}%`})).join('')||'<li class="mute">沒有</li>'}</ol></div></div>`}
function render(){const view=$('usView');if(!view)return;let box=$('u_plan');
  if(!box){const at=$('u_watch')||$('u_picks');if(!at)return;box=document.createElement('section');box.className='band sep';box.id='u_plan';box.innerHTML='<div class="wrap"></div>';at.before(box)}
  const ss=session(),e=etNow();const I=L&&L.intra;const today=L&&L.et&&L.et.slice(0,10)===e.iso;
  let title,note,inner;
  if(ss==='live'&&I&&today){title='美股作戰計畫（盤中）';note=`美東 ${esc(I.et)}（台灣 ${esc(L.t.slice(11,16))}）・約每 2.5 分鐘自動更新`;
    const sw=I.sw.filter(x=>x.st>=3).slice(0,3),lt=I.lt.filter(x=>x.st>=3).slice(0,3),dt=(I.dt||[]).filter(x=>x.st>=3).slice(0,3);const e2=etNow();const late=e2.hm>=930;
    inner=ixRow(I)+`<div class="pgrid"><div class="pc ok"><h3>當沖推薦</h3><p class="s">${late?'<b style="color:#c2410c">⚠ 收盤前 30 分鐘，不要再開新的當沖部位，手上的準備出場。</b>':'複委託只能先買後賣。國泰網路單一買一賣手續費約 0.16%，目標都已經算進去；最多做 2 檔，跌破停損馬上出，收盤前一定要賣掉。'}</p><ol class="pl">${dt.map(dtRow).join('')||'<li class="mute">目前沒有夠好的當沖標的（要 ★★★ 以上），空手也可以。</li>'}</ol></div>
    <div class="pc ok"><h3>波段推薦（拿幾天到幾週）</h3><ol class="pl">${sw.map(swRow).join('')||'<li class="mute">目前沒有夠好的（要 ★★★ 以上）。</li>'}</ol></div></div>
    <div class="pc mid" style="margin-top:12px"><h3>長期分批觀察（好公司跌下來）</h3><ol class="pl">${lt.map(ltRow).join('')||'<li class="mute">今天沒有跌深的長期好股票。</li>'}</ol></div>
    ${(I.jump||[]).length?`<p style="margin:10px 0 2px"><b>正在急拉：</b>${I.jump.slice(0,5).map(x=>`${esc(x.n)} <span class="up">${pm(x.mo)}%</span>`).join('、')}</p>`:''}
    ${(I.drop||[]).length?`<p style="margin:4px 0"><b>今天大跌：</b>${I.drop.slice(0,5).map(x=>`${esc(x.n)} <span class="dn">${pm(x.ch,1)}%</span>`).join('、')}</p>`:''}${impact(I)}`}
  else if((ss==='pre'||ss==='post')&&I&&today&&(I.phase==='盤前'||I.phase==='盤後')){const pre=ss==='pre';title=pre?'美股盤前（還沒開盤）':'美股盤後';note=`美東 ${esc(I.et)}（台灣 ${esc(L.t.slice(11,16))}）・約每 2.5 分鐘自動更新`;
    inner=ixRow(I)+`<div class="pgrid"><div class="pc mid"><h3>${pre?'盤前異動（可能開高／開低）':'盤後異動（多半是財報）'}</h3>${extList(I)}<p class="s">盤前盤後成交量少、價差大，開盤後常會變。想做的等正常盤開盤 15–30 分鐘方向確定再說。</p></div>
    <div class="pc ok"><h3>${pre?'今晚開盤後的觀察名單':'下一個交易日觀察'}</h3><ol class="pl">${[...(I.dt||[]).filter(x=>x.st>=3).slice(0,2),...I.sw.filter(x=>x.st>=3).slice(0,2)].map(swRow).join('')||'<li class="mute">沒有</li>'}</ol><p class="s">${pre?'這是前一個交易日收盤的強勢股；開盤後會換成即時當沖、波段推薦。':'這是今天收盤的強勢股。'}</p></div></div>`+(pre?'':impact(I))}
  else if(ss==='night'&&I){title='美股夜盤時段';note='Nasdaq 新的夜盤（台灣白天）大多數報價來源沒有個股價格，這裡先看期貨';
    inner=ixRow(I)+'<p class="s">個股要等美股盤前（台灣冬天 17:00、夏天 16:00）才會重新更新。</p>'+staticPlan()}
  else if(I&&L.et&&(Date.now()-Date.parse(L.t.replace(' ','T')+'+08:00'))<20*3600e3){const pre=I.phase==='盤前';title=pre?'美股前一個交易日收盤（今晚開盤前）':'美股收盤結果和下一步';note=pre?`美股還沒開盤（美東 ${esc(I.et)}）；開盤後（台灣冬天 22:30、夏天 21:30）自動換成即時推薦`:`依美東 ${esc(I.et)} 收盤資料（台灣 ${esc(L.t.slice(5,16))}）`;
    inner=ixRow(I)+(pre?'<p class="s" style="margin:8px 0 0">這是前一晚的美股收盤，已經反映在今天的台股了；要看「明天台股」受什麼影響，等今晚美股收盤（台灣清晨）。</p>':impact(I))+`<div class="pgrid" style="margin-top:10px"><div class="pc ok"><h3>收盤強勢（下一個交易日波段觀察）</h3><ol class="pl">${I.sw.filter(x=>x.st>=3).slice(0,3).map(swRow).join('')||'<li class="mute">沒有</li>'}</ol></div>
    <div class="pc mid"><h3>長期分批觀察</h3><ol class="pl">${I.lt.filter(x=>x.st>=3).slice(0,3).map(ltRow).join('')||'<li class="mute">沒有跌深的長期好股票</li>'}</ol></div></div>`}
  else{title='美股作戰計畫';note=ss==='pre'?'美股快開盤了（台灣晚上），開盤後會換成即時推薦':'美股開盤（台灣冬天 22:30、夏天 21:30）後會自動換成即時推薦';inner=staticPlan()}
  box.querySelector('.wrap').innerHTML=`<div class="plan"><div class="ih"><h3>${title}</h3><span class="note" style="margin:0">${note}</span></div>${inner}
  <p class="s" style="margin:8px 0 0">價格是美元，括號是用匯率 ${f2(FX(),2)} 換算的台幣。手續費照國泰網路單 0.08%（優惠到 2026/12/31），用台幣交割的話換匯一來一回還會多約 0.3%，當沖最好用美元交割。美股從 12 月起幾乎 23 小時都能交易，但盤前、盤後和夜盤成交量少、價差大，這裡的推薦只看正常交易時段。都只是條件和機率，不是保證。</p></div>`;
  const ix=I&&I.ix&&I.ix['^GSPC'];if(ss==='live'&&today&&ix&&$('u_spx')){$('u_spx').textContent=f2(ix.p);const cc=$('u_spxC');if(cc){cc.textContent=`${pm(ix.p-ix.y)}（${pm(ix.ch)}%）盤中`;cc.className='num '+sg(ix.ch)}}}
const css=document.createElement('style');css.textContent='#u_plan .uix{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:10px 0}#u_plan .uix div{background:var(--bg);padding:8px 10px}#u_plan .uix span{display:block;font-size:12px;color:var(--mute)}#u_plan .uix b{font-size:18px;font-family:Archivo,sans-serif}#u_plan .uix i{font-style:normal;margin-left:6px;font-size:14px}';document.head.appendChild(css);
function strip(){const top=document.querySelector('#twView .band.top .wrap');if(!top||!L||!L.intra)return;let el=$('usStrip');if(!el){el=document.createElement('a');el.id='usStrip';el.href='#us';el.style.cssText='display:block;margin:10px 0 0;padding:8px 12px;background:var(--panel);border-left:4px solid #1a56db;color:inherit;text-decoration:none;font-size:14px';top.appendChild(el)}
  const I=L.intra,ix=I.ix||{},ss=session();const fresh=(Date.now()-Date.parse(L.t.replace(' ','T')+'+08:00'))<15*60e3;
  const item=k=>ix[k]?`${esc(ix[k].n)} <b class="${sg(k==='^VIX'?-ix[k].ch:ix[k].ch)}">${pm(ix[k].ch)}%</b>`:'';
  const ph={live:'盤中',pre:'盤前',post:'盤後',night:'夜盤（看期貨）',off:'休市'}[ss];
  const sox=(ix['^SOX']||{}).ch;const tw=sox==null?'':sox>=1?'→ 台股容易開高':sox<=-1?'→ 台股容易開低':'→ 對台股影響不大';
  el.innerHTML=`<b>🇺🇸 美股${ph}</b> <span class="mute">${esc(L.t.slice(11,16))} 更新${fresh&&ss!=='off'?'・每 2 分鐘自動更新':''}</span>　${['^GSPC','^IXIC','^SOX','TSM','NQ=F'].map(item).filter(Boolean).join('　')}　<b>${tw}</b>${(I.dt||[]).filter(x=>x.st>=3).length?`　｜ 當沖推薦 ${(I.dt||[]).filter(x=>x.st>=3).length} 檔`:''} <span class="mute">（點這裡看美股）</span>`}
window.USLIVESET=j=>{L=j;window.USLIVE=j;render();strip()};
window.USLIVEINIT=function(){if(window.__usli)return;window.__usli=1;pull();setInterval(()=>{if(document.hidden)return;const ss=session();if(ss==='live'||ss==='pre'||ss==='post'||!L)pull();else render()},ss_iv())};const ss_iv=()=>20000;
})();
