/* 版面整理：每種玩法只留一個最好的區塊，其餘重複的藏起來；依「當沖 → 隔日沖 → 自選 → 大盤 → 排行 → 新聞」排好；次要區塊可收合。
   用 CSS order 排，不管各區塊是什麼時候插進來的都會在對的位置。 */
(function(){
const HIDE=['aiSurge','aiQuickTW','aiRank','dtTW','pro','intra','aiRegTW','aiQuickUS','dtUS','u_watch','u_picks','u_plan','aiRegUS'];
const ORDER={twView:['@HEADER','twFocus','twFlash','twLab','alertsSec','twNews','twMoves','twJump','twRadar','chop','twOv','twAlpha','twTheory','twLedger','track','aiSurge','watch','port','picks','regime','pre','market','heat','us','aiWeek','rank','@tops','news','jSectw','glossary','@FOOTER'],
  usView:['@HEADER','usFocus','usFlash','usLab','u_alertsSec','usNews','usMoves','usJump','usRadar','usSig','u_chop','usOv','usGuru','usTheory','usLedger','usWatch','aiUSPlan','u_heat','@index','u_rank','u_news','jSecus','@FOOTER']};
const FOLD=['usSig','track','glossary','regime','rank','u_rank'];  // 預設收起來（點標題打開）
const css=['#twView,#usView{display:flex;flex-direction:column}#twView>*,#usView>*{order:60}',
  HIDE.map(i=>'#'+i).join(',')+'{display:none!important}',
  '#regime .aibox{display:none!important}','.jump{display:none!important}',
  '.lyFold>:not(h2):not(.lyKeep):not(.secthead){display:none!important}.lyFold>.secthead>:not(h2){display:none!important}.lyFoldable>h2,.lyFoldable>.secthead>h2{cursor:pointer}.lyFoldable>h2::after,.lyFoldable>.secthead>h2::after{content:"  ▾ 收起";font-size:13px;font-weight:600;opacity:.6}.lyFold>h2::after,.lyFold>.secthead>h2::after{content:"  ▸ 點我打開"!important}'];
Object.entries(ORDER).forEach(([v,L])=>L.forEach((id,i)=>{const o=(i+1)*2;if(id==='@HEADER')css.push(`#${v}>header{order:0!important}`);else if(id==='@FOOTER')css.push(`#${v}>footer{order:999!important}`);
  else if(!id.startsWith('@'))css.push(`#${v}>#${id}{order:${o}!important}`);else css.push(`#${v}>[data-ly="${id.slice(1)}"]{order:${o}!important}`)}));
const st=document.createElement('style');st.id='layoutCss';st.textContent=css.join('\n');document.head.appendChild(st);
function tag(){[['twView','法人買賣超','tops'],['usView','指數走勢','index']].forEach(([v,txt,k])=>{const V=document.getElementById(v);if(!V)return;
    for(const s of V.children){if(!s.id&&!s.dataset.ly){const h=s.querySelector('h2');if(h&&h.textContent.includes(txt))s.dataset.ly=k}}});
  /* 台股頁的爆發候選只留台股（美股那份回測沒有優勢） */
  const w=document.querySelector('#twView #aiSurge .wrap');if(w){let hide=false;for(const e of w.children){if(e.tagName==='H3')hide=/美股/.test(e.textContent);if(hide)e.style.display='none'}}
  FOLD.forEach(id=>{const s=document.getElementById(id);if(!s)return;const h=s.querySelector('h2');if(!h)return;const pa=h.parentElement;const box=pa.classList.contains('secthead')?pa.parentElement:pa;if(box.dataset.lyf)return;box.dataset.lyf=1;box.dataset.lyid=id;box.classList.add('lyFoldable');
    let open=false;try{open=localStorage.getItem('fold-'+id)==='1'}catch(e){}if(!open)box.classList.add('lyFold');
  })}
document.addEventListener('click',e=>{const h=e.target.closest('.lyFoldable>h2,.lyFoldable>.secthead>h2');if(!h)return;const s=h.closest('.lyFoldable');s.classList.toggle('lyFold');try{localStorage.setItem('fold-'+(s.dataset.lyid||s.id),s.classList.contains('lyFold')?'0':'1')}catch(_){}});
let tm=null;new MutationObserver(()=>{clearTimeout(tm);tm=setTimeout(tag,300)}).observe(document.body,{childList:true,subtree:true});tag();
})();
