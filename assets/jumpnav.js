/* 📂 分類快速跳轉：最上面一排按鈕，按了直接跳到那一區（台股、美股各自一排，會自動抓頁面上的每個大標題） */
(function(){
const nav=document.querySelector('.mnav');if(!nav)return;
const st=document.createElement('style');st.textContent=`.jnav{flex-basis:100%;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 0 0;-webkit-overflow-scrolling:touch}.jnav::-webkit-scrollbar{display:none}
.mnav .jnav button{flex:none!important;min-height:34px;padding:0 12px;font-size:14px;font-weight:700;border-radius:999px;border:2px solid var(--line);white-space:nowrap}
.mnav .jnav button.cur{background:var(--ink);color:var(--bg)}`;document.head.appendChild(st);
const row=document.createElement('div');row.className='jnav';row.setAttribute('aria-label','分類快速跳轉');nav.appendChild(row);
const SHORT=[[/突發快訊/,'⚡ 突發快訊'],[/工具箱/,'🧰 工具箱'],[/今天重點/,'⭐ 今天重點'],[/預測帳本/,'🧠 模型成績'],[/大變動預警/,'⚡ 大變動預警'],[/本週消息/,'📰 本週消息'],[/突然大漲/,'🚨 突然大漲跌'],[/10 年方向模型/,'📈 10年模型'],[/當沖雷達/,'🎯 當沖雷達'],[/本週大盤預測/,'📅 本週預測'],[/作戰計畫/,'🗺 作戰計畫'],[/推薦成績單/,'📊 成績單'],[/^🌙 隔日沖$/,'🌙 隔日沖'],[/自選美股|美股自選|我的美股自選/,'⭐ 自選'],[/^自選股|我的自選/,'⭐ 自選'],[/即時當沖|美股即時當沖/,'⚡ 即時當沖'],[/熱門震盪/,'🔥 熱門震盪'],[/隔日沖/,'🌙 隔日沖'],[/當沖/,'⚡ 當沖'],
  [/條件選股/,'🎯 條件選股'],[/系統評分排行|評分排行/,'🏆 排行'],[/暴漲|飆股|起漲/,'🚀 可能大漲'],[/法人/,'🏦 法人'],[/大盤|指數走勢/,'📈 大盤'],[/類股/,'🧩 類股'],[/消息|新聞/,'📰 新聞'],
  [/美股盤與台美連動/,'🇺🇸 美股連動'],[/今日提醒/,'🔔 提醒'],[/AI|分析師/,'🤖 AI 分析'],[/量化/,'🧮 量化']];
function label(t){t=(t||'').trim();for(const [re,l] of SHORT)if(re.test(t))return l;return t.replace(/[（(：:].*$/,'').slice(0,8)}
function view(){return ['twView','usView','mView'].map(i=>document.getElementById(i)).find(v=>v&&!v.hidden)}
let sig='';
function collect(){const V=view();if(!V)return [null,[]];const hs=[...V.querySelectorAll('h2')].filter(h=>h.offsetParent!==null&&h.textContent.trim());
  const seen=new Set(),items=[];hs.sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);hs.forEach(h=>{const l=label(h.closest('[data-jump]')?.dataset.jump||h.textContent);if(seen.has(l))return;seen.add(l);items.push([l,h])});return [V,items]}
function build(){const [V,items]=collect();if(!V)return;
  const s=V.id+'|'+items.map(x=>x[0]).join(',');if(s===sig)return;sig=s;row._items=items;
  row.innerHTML='<button data-j="top">⬆ 頂端</button>'+items.map(([l])=>`<button data-j="${l.replace(/[&<>"]/g,'')}">${l.replace(/[&<>"]/g,'')}</button>`).join('')}
row.addEventListener('click',e=>{const b=e.target.closest('button[data-j]');if(!b)return;row.querySelectorAll('.cur').forEach(x=>x.classList.remove('cur'));b.classList.add('cur');
  if(b.dataset.j==='top'){scrollTo({top:0,behavior:'smooth'});return}const it=collect()[1].find(x=>x[0].replace(/[&<>"]/g,'')===b.dataset.j);if(!it)return;
  const h=it[1];const sec=h.closest('section')||h;const y=sec.getBoundingClientRect().top+scrollY-nav.offsetHeight-6;scrollTo({top:y,behavior:'smooth'})});
let tm=null;const later=()=>{clearTimeout(tm);tm=setTimeout(build,400)};
new MutationObserver(later).observe(document.body,{childList:true,subtree:true});
addEventListener('hashchange',()=>{sig='';later()});document.addEventListener('click',e=>{if(e.target.closest('.mnav [data-view]')){sig='';setTimeout(build,300)}});
setTimeout(build,800);
})();
