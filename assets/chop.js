/* 🔥 熱門震盪股：成交量大、盤中「一下上去一下下來」來回很多次的股票（來回當沖候選）。資料：ai/chop.py（每天台股、美股收盤後重算） */
(function(){
const RAW='https://raw.githubusercontent.com/ryan122812288-netizen/tw-stock-dashboard/ipath/chop.json';
let CH=null,ld=null;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const f=(v,d=2)=>v==null||!isFinite(v)?'—':(+v).toFixed(d);
const pf=v=>v==null||!isFinite(v)?'—':(v>=0?'+':'')+(+v).toFixed(2)+'%';
function load(){return ld||(ld=fetch(RAW+'?t='+Math.floor(Date.now()/6e5)).then(r=>r.ok?r.json():null).then(j=>CH=j).catch(()=>null))}
function live(m,c){try{if(m==='us'){const q=window.USLIVE&&USLIVE.q&&USLIVE.q[c];if(!q)return null;return{p:q[6]&&!/盤中/.test((USLIVE.intra||{}).phase||'')?q[6]:q[0],ch:q[6]&&!/盤中/.test((USLIVE.intra||{}).phase||'')?(q[6]/q[0]-1)*100:q[1],h:q[3],l:q[4]}}
  const q=window.EX&&EX.liveQ&&EX.liveQ(c);if(!q||!q.p)return null;return{p:q.p,ch:q.y?(q.p/q.y-1)*100:null,h:q.h,l:q.l}}catch(e){return null}}
function money(m,v){return m==='us'?'$'+(v/1e9>=1?f(v/1e9,1)+'B':f(v/1e6,0)+'M'):f(v/1e8,0)+' 億'}
function rows(m){const M=CH&&CH[m];if(!M||!M.s||!M.s.length)return '<p class="s">資料準備中（每天收盤後更新）。</p>';const $$=m==='us'?'$':'';
  return M.s.slice(0,20).map((r,i)=>{const g=window.DTGET&&DTGET(r.c);const L=live(m,r.c);const px=L&&L.p||r.p;
    const band=g?`${$$}${f(g.pL)}–${$$}${f(g.pH)}`:'—';const pos=g&&px?Math.round((px-g.pL)/Math.max(1e-9,g.pH-g.pL)*100):null;
    const where=pos==null?'':pos<=25?'<span class="xt g">靠近今天預估低點</span>':pos>=75?'<span class="xt r">靠近今天預估高點</span>':'<span class="xt">區間中間</span>';
    const type=r.eff<=0.4?'來回型':r.eff<=0.55?'偏來回':'常單邊';
    return `<div style="padding:10px 0;border-bottom:1px solid var(--soft,#ddd)">
      <div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b style="min-width:1.6em">${i+1}.</b><button class="nm-btn" data-q="${esc(r.c)}" style="font-weight:800;font-size:16px">${esc(r.n)} <span style="opacity:.65">${esc(r.c)}</span></button>
      <span style="font-weight:800">${$$}${f(px)}</span>${L&&L.ch!=null?`<span class="${L.ch>0?'up':L.ch<0?'dn':''}">${pf(L.ch)}</span>`:''}${where}</div>
      <div class="s" style="margin-top:3px">🔥 成交金額第 ${r.hot} 名（每天約 ${money(m,r.tv)}）｜一天振幅約 <b>${f(r.rng,1)}%</b>｜一天來回約 <b>${f(r.legs,0)} 段</b>、每段約 <b>${f(r.leg,1)}%</b>｜${type}（收盤只走完振幅的 ${Math.round(r.eff*100)}%）｜${Math.round(r.good*100)}% 的日子有 3 段以上來回</div>
      <div class="s" style="margin-top:2px">📅 預估當天區間 ${band}${g&&g.src?`（${esc(g.src)}）`:''}｜近 20 天區間 ${$$}${f(r.lo)}–${$$}${f(r.hi)}</div></div>`}).join('')}
function html(m){const M=CH&&CH[m];const B=(M&&M.bt)||{};
  return `<section class="band sep" id="${m==='us'?'u_chop':'chop'}" data-jump="🔥 熱門震盪"><h2>🔥 熱門震盪股：成交量大、盤中一直來回的（${m==='us'?'美股':'台股'}）</h2>
  <p class="s" style="margin:4px 0 8px">從${m==='us'?'成交金額前 120 大的美股':'成交金額前 80 大的台股'}裡，用最近 20 天每天的 5 分 K 數「一下上去一下下來」的次數（每段至少 ${f(B.min_leg,1)}%，扣掉來回成本約 ${f(B.cost,2)}% 還有得賺）。越前面＝越熱門、振幅越大、越常在區間裡來回。點名字看今天每 30 分鐘的預估走勢。${CH?`｜${esc(CH.t)} 更新`:''}</p>
  <div class="pc mid" style="padding:10px 12px;margin:0 0 10px;font-size:14px;line-height:1.6"><b>來回沖的做法（條件，不是指令）</b>：${m==='us'?'複委託只能先買後賣，所以只做「跌到低點附近、止跌才買，反彈賣」：':'只做「跌到低點附近止跌再買、反彈賣」（不放空，比較單純）：'}
  ① 價格靠近「今天預估低點」或前一段低點，5 分 K 出現紅 K 收回才買；② 反彈一段（約「每段 %」的一半到七成）或碰到預估高點就賣；③ 跌破前一段低點、或跌破今天預估低點就停損，不凹單；④ 一天最多來回 2～3 次，賠 2 次就停手。</div>
  <div>${rows(m)}</div>
  <p class="s" style="margin:8px 0 0">誠實說明：回測（${B.days||'—'} 個交易日）顯示，「過去 20 天很會來回的股票，隔天也很會來回」這件事相當穩定（等級相關 ${B.ic_cap!=null?f(B.ic_cap,2):'—'}，1 是完全一樣、0 是沒關係）；但<b>「下一段往上還往下」沒辦法預測</b>，每段也不可能都抓到，實際能賺到的通常只有一小部分，還要扣手續費和稅。請小部位、一定照停損。</p></section>`}
function mount(){if(!CH)return;[['tw','#twView #picks'],['us','#usView #u_picks']].forEach(([m,sel])=>{const at=document.querySelector(sel);if(!at)return;const id=m==='us'?'u_chop':'chop';const old=document.getElementById(id);
  const t=document.createElement('div');t.innerHTML=html(m);const n=t.firstElementChild;if(old)old.replaceWith(n);else at.parentNode.insertBefore(n,at)})}
window.CHOP={load,mount};
load().then(()=>{mount();[3e3,8e3,2e4].forEach(t=>setTimeout(mount,t));setInterval(()=>{if(!document.hidden)mount()},60000)});
document.addEventListener('click',e=>{const b=e.target.closest('#chop [data-q],#u_chop [data-q]');if(!b)return;e.preventDefault();e.stopPropagation();const c=b.dataset.q;
  if(/^[A-Z]/.test(c)&&window.GOUS)GOUS(c);else if(window.TWQ)TWQ(c);else if(window.openQuick)openQuick(c)},true);
})();
