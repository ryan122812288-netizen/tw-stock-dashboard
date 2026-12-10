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
function session(){const e=etNow();const wk=e.wd>=1&&e.wd<=5;return wk&&e.hm>=570&&e.hm<960?'live':wk&&e.hm>=540&&e.hm<570?'pre':'off'}
async function pull(){let j=null;
  if(Date.now()>apiOff){try{const r=await fetch(API,{headers:{Accept:'application/vnd.github.raw+json'},cache:'no-cache'});if(r.ok)j=await r.json();else if(r.status===403||r.status===429)apiOff=Date.now()+900000}catch(e){}}
  if(!j){try{j=await fetch(RAW+'?t='+Date.now()).then(r=>r.ok?r.json():null)}catch(e){}}
  if(j&&j.intra){L=j;window.USLIVE=j}render()}
const stars=n=>`<span style="color:#d97706">${'★'.repeat(n||0)}${'☆'.repeat(5-(n||0))}</span>`;
const nb=x=>`<b><button class="nm-btn" data-uq="${esc(x.c)}">${esc(x.n)}</button></b> <span class="mute">${esc(x.c)}</span>`;
function ixRow(I){const ix=I.ix||{};const k=['^GSPC','^IXIC','^SOX','^VIX','TSM','NQ=F'].filter(s=>ix[s]);
  return `<div class="uix">${k.map(s=>`<div><span>${esc(ix[s].n)}</span><b>${f2(ix[s].p)}</b><i class="${sg(s==='^VIX'?-ix[s].ch:ix[s].ch)}">${pm(ix[s].ch)}%</i></div>`).join('')}</div>`}
function impact(I){const ix=I.ix||{};const sox=(ix['^SOX']||{}).ch,tsm=(ix['TSM']||{}).ch;if(sox==null)return'';const est=sox*0.35;
  return `<p style="margin:8px 0 0"><b>對台股的影響：</b>費半 <b class="${sg(sox)}">${pm(sox)}%</b>${tsm!=null?`、台積電 ADR <b class="${sg(tsm)}">${pm(tsm)}%</b>`:''} → ${sox>=1?'台股容易開高':sox<=-1?'台股容易開低':'對台股影響不大'}（依過去相關性，加權指數約 ${pm(est)}%）。${sox<=-2?'隔日沖持股開盤先處理。':sox>=2?'隔日沖持股可以賣在開高。':''}</p>`}
function swRow(x){return `<li>${nb(x)} ${stars(x.st)} ${usd(x.p)}${twd(x.p)} <span class="${sg(x.ch)}">${pm(x.ch)}%</span>
  <div>拉回 <b>${usd(x.e)}</b> 附近、停損 <b class="dn">${usd(x.sl)}</b>、目標 <b class="up">${usd(x.tg)}</b></div><div class="s">${esc(x.why||'')}</div></li>`}
function ltRow(x){return `<li>${nb(x)} ${stars(x.st)} ${usd(x.p)}${twd(x.p)} <span class="${sg(x.ch)}">${pm(x.ch)}%</span><div class="s">${esc(x.why||'')}</div></li>`}
function staticPlan(){const U=window.USD||{};const P=U.picks||{};const sw=(P.sw||[]).slice(0,3),lt=(P.lt||[]).slice(0,3);
  const row=x=>{const a=(x.atr||2.5)/100*x.p;const e=+(x.p-0.5*a).toFixed(2),sl=+(e-1.2*a).toFixed(2),tg=+(e+2*(e-sl)).toFixed(2);return swRow({...x,st:x.st||4,e,sl,tg,why:`近 5 日 ${pm(x.r5,1)}%、平常一天波動約 ${f2(x.atr,1)}%`})};
  return `<div class="pgrid"><div class="pc ok"><h3>下一個交易日：波段觀察</h3><p class="s">昨天收盤強勢、帶量的股票。開盤後 30 分鐘站穩才考慮，不追開盤。</p><ol class="pl">${sw.map(row).join('')||'<li class="mute">沒有</li>'}</ol></div>
  <div class="pc mid"><h3>長期分批</h3><p class="s">長期趨勢向上、估值或位置合理的股票；用定期定額或分 3–5 次買。</p><ol class="pl">${lt.map(x=>ltRow({...x,st:x.st||4,why:`近 120 日 ${pm(x.r120,1)}%・離 52 週高點 ${pm(x.dh,1)}%`})).join('')||'<li class="mute">沒有</li>'}</ol></div></div>`}
function render(){const view=$('usView');if(!view)return;let box=$('u_plan');
  if(!box){const at=$('u_watch')||$('u_picks');if(!at)return;box=document.createElement('section');box.className='band sep';box.id='u_plan';box.innerHTML='<div class="wrap"></div>';at.before(box)}
  const ss=session(),e=etNow();const I=L&&L.intra;const today=L&&L.et&&L.et.slice(0,10)===e.iso;
  let title,note,inner;
  if(ss==='live'&&I&&today){title='美股作戰計畫（盤中）';note=`美東 ${esc(I.et)}（台灣 ${esc(L.t.slice(11,16))}）・約每 2.5 分鐘自動更新`;
    const sw=I.sw.filter(x=>x.st>=3).slice(0,3),lt=I.lt.filter(x=>x.st>=3).slice(0,3);
    inner=ixRow(I)+`<div class="pgrid"><div class="pc ok"><h3>波段推薦</h3><p class="s">複委託手續費較高，美股適合波段（拿幾天到幾週），不適合當沖。最多挑 2 檔，跌破停損就出。</p><ol class="pl">${sw.map(swRow).join('')||'<li class="mute">目前沒有夠好的（要 ★★★ 以上），空手也可以。</li>'}</ol></div>
    <div class="pc mid"><h3>長期分批觀察（好公司跌下來）</h3><ol class="pl">${lt.map(ltRow).join('')||'<li class="mute">今天沒有跌深的長期好股票。</li>'}</ol></div></div>
    ${(I.jump||[]).length?`<p style="margin:10px 0 2px"><b>正在急拉：</b>${I.jump.slice(0,5).map(x=>`${esc(x.n)} <span class="up">${pm(x.mo)}%</span>`).join('、')}</p>`:''}
    ${(I.drop||[]).length?`<p style="margin:4px 0"><b>今天大跌：</b>${I.drop.slice(0,5).map(x=>`${esc(x.n)} <span class="dn">${pm(x.ch,1)}%</span>`).join('、')}</p>`:''}${impact(I)}`}
  else if(I&&L.et&&(Date.now()-Date.parse(L.t.replace(' ','T')+'+08:00'))<20*3600e3){const pre=I.phase==='盤前';title=pre?'美股前一個交易日收盤（今晚開盤前）':'美股收盤結果和下一步';note=pre?`美股還沒開盤（美東 ${esc(I.et)}）；開盤後（台灣冬天 22:30、夏天 21:30）自動換成即時推薦`:`依美東 ${esc(I.et)} 收盤資料（台灣 ${esc(L.t.slice(5,16))}）`;
    inner=ixRow(I)+(pre?'<p class="s" style="margin:8px 0 0">這是前一晚的美股收盤，已經反映在今天的台股了；要看「明天台股」受什麼影響，等今晚美股收盤（台灣清晨）。</p>':impact(I))+`<div class="pgrid" style="margin-top:10px"><div class="pc ok"><h3>收盤強勢（下一個交易日波段觀察）</h3><ol class="pl">${I.sw.filter(x=>x.st>=3).slice(0,3).map(swRow).join('')||'<li class="mute">沒有</li>'}</ol></div>
    <div class="pc mid"><h3>長期分批觀察</h3><ol class="pl">${I.lt.filter(x=>x.st>=3).slice(0,3).map(ltRow).join('')||'<li class="mute">沒有跌深的長期好股票</li>'}</ol></div></div>`}
  else{title='美股作戰計畫';note=ss==='pre'?'美股快開盤了（台灣晚上），開盤後會換成即時推薦':'美股開盤（台灣冬天 22:30、夏天 21:30）後會自動換成即時推薦';inner=staticPlan()}
  box.querySelector('.wrap').innerHTML=`<div class="plan"><div class="ih"><h3>${title}</h3><span class="note" style="margin:0">${note}</span></div>${inner}
  <p class="s" style="margin:8px 0 0">價格是美元，括號是用匯率 ${f2(FX(),2)} 換算的台幣。都只是條件和機率，不是保證；複委託下單前記得算手續費。</p></div>`;
  const ix=I&&I.ix&&I.ix['^GSPC'];if(ss==='live'&&today&&ix&&$('u_spx')){$('u_spx').textContent=f2(ix.p);const cc=$('u_spxC');if(cc){cc.textContent=`${pm(ix.p-ix.y)}（${pm(ix.ch)}%）盤中`;cc.className='num '+sg(ix.ch)}}}
const css=document.createElement('style');css.textContent='#u_plan .uix{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:10px 0}#u_plan .uix div{background:var(--bg);padding:8px 10px}#u_plan .uix span{display:block;font-size:12px;color:var(--mute)}#u_plan .uix b{font-size:18px;font-family:Archivo,sans-serif}#u_plan .uix i{font-style:normal;margin-left:6px;font-size:14px}';document.head.appendChild(css);
window.USLIVESET=j=>{L=j;window.USLIVE=j;render()};
window.USLIVEINIT=function(){pull();setInterval(()=>{if(document.hidden)return;if(session()!=='off'||!L)pull();else render()},120000)};
})();
