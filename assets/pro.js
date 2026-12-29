/* 專業指標排行、名詞點一下就有解釋、內建 AI 助理。依賴 extra.js 的 window.EX 與 window.TWD。 */
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=0)=>n==null||isNaN(n)?'—':Number(n).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d});
const pm=(n,d=0)=>n==null||isNaN(n)?'—':(n>0?'+':'')+fmt(n,d);
const sg=n=>n>0?'up':n<0?'dn':'';
const px=p=>p==null?'—':fmt(p,p<100?2:p<1000?1:0);
const D=()=>window.TWD||{};
const PRO={};window.PRO=PRO;

/* ================= 名詞小辭典 ================= */
const GL={
'借券賣出':['籌碼','向持股的人（多半是壽險、基金）借股票來賣，是法人放空最常用的方法，比融券限制少。','餘額一天大增＝空方加碼，股價容易被壓；之後大減（還券回補）常是止跌或軋空的前兆。'],
'急拉':['盤中','幾分鐘內股價突然往上衝，而且那幾分鐘的成交量遠大於平常速度，通常是有大單或消息。','急拉後常常會回測一下；跌回拉之前的價格，通常代表這次拉抬失敗。'],
'上櫃':['市場','在櫃買中心（TPEx）交易的股票，多半是股本比較小的公司；上市則是在證交所（TWSE）。','上櫃股股本小、波動大，常是隔日沖、當沖的熱門標的，但流動性和風險都要注意。'],
'回補':['籌碼','放空的人把股票買回來還掉（融券回補、借券還券）。','大量回補會推升股價，就是常聽到的「軋空」。'],
'外資':['籌碼','外國的投資機構（基金、銀行、券商）。資金大，買賣常常影響大型股和大盤方向。','連續幾天買超通常是好訊號；大盤急跌時常是外資在賣。'],
'投信':['籌碼','國內的基金公司（例如元大、國泰投信）。偏好中小型成長股，季底、年底常有「作帳」行情。','投信連續買超的中小型股，常常會走一段。'],
'自營商':['籌碼','證券公司用自己的錢在買賣，包含避險部位，進出很快，參考價值比外資、投信低。',''],
'三大法人':['籌碼','外資、投信、自營商三種大型機構投資人的合稱。','看三大法人合計買賣超，可以知道大資金的方向。'],
'買超':['籌碼','某段時間買進的股數比賣出多，代表在加碼。','例如「外資買超 5,000 張」= 外資淨買進 5,000 張。'],
'賣超':['籌碼','某段時間賣出的股數比買進多，代表在減碼或出場。',''],
'融資':['籌碼','跟券商借錢買股票（自己大約出 4 成），通常是散戶在用。要付利息，跌太多會被追繳、斷頭。','融資暴增代表散戶追價，股價反而容易不穩。'],
'融券':['籌碼','跟券商借股票先賣，之後再買回來還，也就是「放空」。看壞才會用。','融券很多又遇到利多時，空方被迫回補，可能出現「軋空」急漲。'],
'券資比':['籌碼','融券餘額 ÷ 融資餘額。比例越高，代表放空的人相對越多。','券資比高的強勢股可能有軋空行情；但也代表很多人看壞。'],
'融資使用率':['籌碼','融資餘額 ÷ 可融資的上限。越高代表散戶用槓桿越多。','超過 60% 通常算偏高，股價下跌時容易引發斷頭賣壓。'],
'做多':['交易','先買進，等股價上漲再賣出賺價差。一般買股票就是做多。',''],
'做空':['交易','先賣出（借股票來賣），等股價下跌再買回來還，賺下跌的價差。看壞一檔股票時才會做空。','做空理論上虧損沒有上限，風險比做多大。'],
'放空':['交易','同「做空」：先借股票賣出，跌了再買回來賺差價。',''],
'軋空':['交易','放空的人太多，股價卻上漲，空方被迫買回，導致股價加速上漲。',''],
'利多':['交易','對股價有利、可能讓股價上漲的消息或因素，例如營收創新高、接到大單、法人買超。',''],
'利空':['交易','對股價不利、可能讓股價下跌的消息或因素，例如營收衰退、法人賣超、被處置。',''],
'隔日沖':['交易','今天買進，隔天（通常是開盤附近）就賣出，賺一天的價差。常挑今天強勢、量大、收在高點的股票。','隔天開高就先走，沒開高跌破今天最低就停損。'],
'當沖':['交易','同一天買進又賣出（或先賣後買），當天就結清，不留股票過夜。需要先跟券商申請。','當沖證交稅減半（0.15%），但手續費一買一賣都要付，要扣掉成本才是真的賺。'],
'波段':['交易','持有幾週到幾個月，賺一段趨勢的漲幅。看的是均線方向、法人和基本面。',''],
'存股':['交易','長期持有穩定配息的股票，賺股利和長期成長，不太在意短期漲跌。',''],
'零股':['交易','不滿 1 張（1,000 股）的股票。可以盤中或盤後交易，適合小資金。','零股手續費有最低金額（很多券商 1 元），買太少手續費比例會很高。'],
'處置股':['交易','短期漲跌或成交量太異常，被證交所限制交易：改成每 5 或 20 分鐘才撮合一次，有些還要先付錢。','處置期間流動性變差，不適合當沖、隔日沖。'],
'注意股':['交易','交易出現異常（漲太多、量太大、週轉率太高），證交所公告提醒。連續被列注意就可能變成處置股。',''],
'快處置':['交易','本網站的提醒：近 3 天多次被列為注意股，再一次就可能被處置。',''],
'漲停':['交易','台股一天最多只能漲 10%，漲到這個價格就叫漲停。',''],
'跌停':['交易','台股一天最多只能跌 10%，跌到這個價格就叫跌停。',''],
'鎖漲停':['交易','股價停在漲停價、而且委買排很多張買不到，代表買盤非常強。','鎖漲停買不到很正常；打開漲停（賣壓出來）要小心。'],
'開高走低':['交易','開盤價很高，之後一路往下跌。常見於隔日沖賣壓或利多出盡。',''],
'跳空':['技術','今天的價格區間和昨天完全沒有重疊（跳空上漲或跳空下跌），通常代表有重大消息或很強的力道。',''],
'量比':['技術','今天成交量（或成交值）÷ 過去平均量。大於 1 代表比平常熱絡。','本網站盤中的量比是用時間比例估算的。'],
'振幅':['技術','今天最高價和最低價的差距 ÷ 昨天收盤價。振幅大代表波動大，當沖機會多但風險也大。',''],
'成交值':['技術','今天成交的總金額（股數 × 價格）。比成交量更能比較不同價位的股票熱不熱。',''],
'成交量':['技術','今天成交的股數（或張數）。量是價的先行指標，上漲配合量增比較健康。',''],
'均線':['技術','過去 N 天收盤價的平均，畫成一條線，用來看趨勢方向。','價格在均線上面、均線往上 = 偏多；反過來偏空。'],
'5 日線':['技術','最近 5 個交易日的平均價（大約一週），看很短線的方向。',''],
'20 日線':['技術','最近 20 個交易日的平均價，也叫「月線」，看短中期趨勢。跌破常被當成轉弱訊號。',''],
'60 日線':['技術','最近 60 個交易日的平均價，也叫「季線」，看中期趨勢。',''],
'年線':['技術','最近約 240 個交易日的平均價，看長期趨勢，常被當作多空分界。',''],
'月線':['技術','同 20 日線。',''],
'季線':['技術','同 60 日線。',''],
'多頭排列':['技術','短的均線在上面、長的在下面（5 日 > 20 日 > 60 日），代表趨勢向上。',''],
'空頭排列':['技術','短的均線在下面、長的在上面（5 日 < 20 日 < 60 日），代表趨勢向下。',''],
'支撐':['技術','股價跌到這附近，比較容易有買盤進來、止跌的價位（例如均線、前波低點）。','跌破支撐通常要小心，支撐會變成壓力。'],
'壓力':['技術','股價漲到這附近，比較容易有賣壓、漲不上去的價位（例如前波高點、套牢區）。','有效突破壓力（收盤站上）常會再漲一段。'],
'停損':['交易','事先設定好「跌到這個價格就賣掉認賠」，避免小虧變大虧。','買之前就要想好停損價。'],
'停利':['交易','漲到目標價就先賣掉獲利。可以分批停利，先賣一半。',''],
'移動停損':['交易','股價上漲時，停損價也跟著往上調（例如改用 20 日線），保住已經賺到的部分。',''],
'風險報酬比':['交易','（目標價 − 買價）÷（買價 − 停損價）。例如 1 : 2 代表冒 1 元的風險、可能賺 2 元。','一般建議至少 1 : 1.5 以上才值得做。'],
'KD':['技術','隨機指標，看股價在最近一段時間高低區間的位置。0 到 100，80 以上算過熱、20 以下算超賣。','K 線由下往上穿過 D 線叫黃金交叉，偏多。'],
'RSI':['技術','相對強弱指標，比較最近上漲和下跌的力道。70 以上偏過熱、30 以下偏超賣。','注意：和 RS（跟大盤比強弱）是不同的東西。'],
'MACD':['技術','用兩條不同天數的平均線差距看趨勢和動能。柱狀體由負轉正通常代表轉強。',''],
'布林通道':['技術','以 20 日線為中心，上下各加減 2 個標準差畫出的通道。價格碰上緣代表偏強或過熱，碰下緣代表偏弱或超賣。',''],
'黃金交叉':['技術','短天期的線由下往上穿過長天期的線（例如 5 日線穿過 20 日線），偏多訊號。',''],
'死亡交叉':['技術','短天期的線由上往下跌破長天期的線，偏空訊號。',''],
'本益比':['基本面','股價 ÷ 每股盈餘（EPS）。代表用幾年的獲利可以「回本」。越低越便宜，但要跟同產業比。',''],
'股價淨值比':['基本面','股價 ÷ 每股淨值。低於 1 代表股價比公司帳面價值還便宜，常用在金融、景氣循環股。',''],
'殖利率':['基本面','一年的現金股利 ÷ 股價。例如 5% 代表買 100 元每年可領約 5 元股利。',''],
'EPS':['基本面','每股盈餘 = 公司稅後淨利 ÷ 股數。代表每一股幫你賺了多少錢。',''],
'月營收':['基本面','公司每個月的營業收入，每月 10 號前公布，是最即時的基本面數據。',''],
'年增率':['基本面','跟去年同一期比，成長或衰退多少 %。營收年增率可以排除季節影響。',''],
'月增率':['基本面','跟上一個月比，成長或衰退多少 %。',''],
'毛利率':['基本面','（營收 − 成本）÷ 營收。代表產品本身賺不賺錢，越高代表越有競爭力。',''],
'營益率':['基本面','營業利益 ÷ 營收。再扣掉管銷、研發費用後，本業賺多少。',''],
'淨利率':['基本面','稅後淨利 ÷ 營收。全部扣完（含業外、稅）最後真正賺多少。',''],
'三率三升':['基本面','毛利率、營益率、淨利率三個都比上一期提高，代表獲利能力全面改善，市場很愛的基本面訊號。','要注意是不是靠業外收入撐起來的。'],
'除權息':['基本面','公司發股利的那天。除息：股價扣掉現金股利；除權：扣掉配股價值。除息前一天買進才領得到。',''],
'填息':['基本面','除息後股價漲回除息前的價格，代表領到的股利沒有被股價下跌吃掉。',''],
'千張大戶':['籌碼','持有 1,000 張以上的股東。他們持股比例上升，代表籌碼往大戶集中，通常比較好漲。','一般認為 40% 到 70% 比較健康。'],
'籌碼集中':['籌碼','股票集中在少數大戶或主力手上，散戶比較少，股價比較容易被拉動。',''],
'當沖比率':['籌碼','當天當沖成交量 ÷ 總成交量。越高代表短線投機越多，股價容易急漲急殺。','超過 30% 到 40% 算偏高，不適合長抱、追高。'],
'外資持股比率':['籌碼','外資持有的股數 ÷ 公司發行的股數。持續上升代表外資在長期布局。',''],
'RS':['技術','相對強弱分數（1 到 99），比較個股和大盤近 20、60 日的表現。90 分代表比 90% 的股票強。','強勢股常常大盤跌它不跌、大盤漲它漲更多。'],
'委買':['交易','還沒成交、想買的掛單（價格和張數）。',''],
'委賣':['交易','還沒成交、想賣的掛單（價格和張數）。',''],
'五檔':['交易','最接近成交價的 5 個委買價和 5 個委賣價，以及各掛了多少張。','掛單可能是假單，要配合實際成交看。'],
'內盤':['交易','成交在委買價（賣方主動降價賣出），代表賣方比較急。',''],
'外盤':['交易','成交在委賣價（買方主動追價買進），代表買方比較急。',''],
'內外盤比':['交易','內盤和外盤成交量的比例。外盤比較多代表買方積極，但大戶可能用掛單製造假象。',''],
'ADR':['美股','台灣公司在美國掛牌的股票（例如台積電 TSM）。美股晚上交易，可以提前反映台股隔天的方向。',''],
'溢價':['美股','ADR 換算成台幣後比台股貴多少 %。溢價變大代表美國投資人比較看好。',''],
'費半':['美股','費城半導體指數，美國半導體股的指標，跟台灣電子股連動很高。',''],
'VIX':['美股','美股恐慌指數，用選擇權算出來的預期波動。20 以下平靜，30 以上代表很恐慌。',''],
'P/C':['大盤','選擇權賣權和買權的比例（Put/Call Ratio）。台灣常看未平倉 P/C，越高代表賣權賣方（認為不會大跌的人）越多。',''],
'未平倉':['大盤','期貨或選擇權還沒有結清的口數。外資期貨未平倉多單增加，通常代表看多大盤。',''],
'結算':['大盤','期貨、選擇權到期的那天（台指期每月第三個星期三），前後大盤波動常會變大。',''],
'升息':['大盤','央行調高利率。資金成本變高，通常對股市、尤其高本益比的科技股不利。',''],
'點陣圖':['大盤','美國 Fed 官員對未來利率的預測，每一點代表一位官員，市場用它猜明年會升息或降息幾次。',''],
'CPI':['大盤','消費者物價指數，衡量通膨。CPI 太高，Fed 就比較可能升息。',''],
'作帳':['籌碼','投信或集團在季底、年底把手上的股票拉高，讓帳面績效好看。結算後常有賣壓。',''],
'套牢':['交易','買進後股價下跌，賣掉會虧錢、捨不得賣。很多人套牢的價位會變成壓力。',''],
'主力':['籌碼','資金很大、能影響股價的投資人或機構。',''],
'波動度':['技術','股價漲跌幅度的大小（用標準差計算）。年化 30% 大約代表一年內正常會在 ±30% 範圍波動。',''],
'百分位':['技術','排名的位置。「第 80 百分位」代表比過去 80% 的日子都高。本網站用它代替寫死的門檻。',''],
'股東會':['基本面','公司每年開的股東大會，會決定股利、選董事。改選董監時有時會有搶籌碼行情。',''],
'重大訊息':['基本面','上市公司依規定必須公告的重要事情（營收、董事會決議、合併、澄清媒體報導等），在公開資訊觀測站看得到。',''],
'熱力圖':['技術','用方塊大小代表成交值、顏色代表漲跌，一眼看出資金流向哪些產業。',''],
'斷頭':['籌碼','融資買的股票跌太多，保證金不夠又沒補錢，被券商強制賣掉。',''],
'追繳':['籌碼','融資或融券的維持率低於規定，券商要求你補錢，不補就會被斷頭。',''],
'年化':['技術','把一段期間的數字換算成一年的標準，方便比較。',''],
'出貨':['籌碼','主力或大戶趁股價高的時候把股票賣給散戶。',''],
'洗盤':['籌碼','主力故意把股價壓低或震盪，嚇走意志不堅的散戶，之後再拉抬。','']
};
window.GLOSSARY=GL;const TERMS=Object.keys(GL).sort((a,b)=>b.length-a.length);
const RE=new RegExp(TERMS.map(t=>t.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&')).join('|'),'g');
PRO.GL=GL;

const st=document.createElement('style');st.textContent=`
abbr.gl{text-decoration:underline dotted;text-decoration-color:var(--mute);text-underline-offset:3px;cursor:help;border:0}
abbr.gl:hover,abbr.gl:focus-visible{text-decoration-color:var(--acc);outline:none;background:color-mix(in srgb,var(--acc) 12%,transparent)}
.gl-pop{position:fixed;z-index:10000;max-width:min(340px,92vw);background:var(--bg);color:var(--ink);border:2px solid var(--ink);padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.25);font-size:14px;line-height:1.6}
.gl-pop b{font-size:16px}.gl-pop .c{font-size:12px;color:var(--mute);margin-left:6px}.gl-pop p{margin:6px 0 0}.gl-pop .u{color:var(--mute)}
.glsrch{min-height:44px;padding:0 10px;border:2px solid var(--line);background:var(--bg);color:var(--ink);width:min(420px,100%);margin:10px 0}
.glgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
.glgrid div{background:var(--panel);padding:10px 12px;font-size:14px}.glgrid b{display:block;font-size:16px;margin-bottom:2px}.glgrid .c{font-size:12px;color:var(--mute)}
.pro4{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px 14px;margin:2px 0 10px}@media(max-width:700px){.pro4{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pro4 b{display:block;font-family:Archivo,sans-serif;font-size:18px}.pro4>div>span{font-size:12px;color:var(--mute)}
.chatbtn{position:fixed;right:16px;bottom:16px;z-index:9000;min-height:52px;padding:0 18px;border:0;background:var(--ink);color:var(--bg);font:inherit;font-weight:800;font-size:16px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)}
.chatbox{position:fixed;right:16px;bottom:16px;z-index:9001;width:min(420px,calc(100vw - 24px));height:min(640px,calc(100vh - 40px));background:var(--bg);color:var(--ink);border:2px solid var(--ink);display:none;flex-direction:column;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.chatbox.on{display:flex}@media(max-width:560px){.chatbox{right:0;bottom:0;width:100vw;height:88vh;border-width:2px 0 0}}
.chathd{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:2px solid var(--line)}.chathd b{font-size:16px}
.chathd button{min-width:44px;min-height:44px;border:0;background:none;color:inherit;font-size:22px;cursor:pointer}
.chatmsgs{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px}
.cm{max-width:92%;padding:10px 12px;font-size:14px;line-height:1.6}.cm.u{align-self:flex-end;background:var(--ink);color:var(--bg)}.cm.a{align-self:flex-start;background:var(--panel)}
.cm ul{margin:4px 0;padding-left:1.1em}.cm li{margin:2px 0}.cm .s{font-size:12px;color:var(--mute)}.cm table{font-size:13px}
.chips{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-top:1px solid var(--soft)}
.chips button{min-height:36px;padding:0 10px;border:1.5px solid var(--line);background:var(--bg);color:inherit;font:inherit;font-size:13px;cursor:pointer}
.chatin{display:flex;gap:6px;padding:10px 12px;border-top:2px solid var(--line)}.chatin input{flex:1;min-height:46px;padding:0 10px;border:2px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;font-size:16px}
.chatin button{min-height:46px;padding:0 16px;border:0;background:var(--acc);color:#fff;font:inherit;font-weight:800;cursor:pointer}
`;document.head.appendChild(st);

/* 自動標示名詞：每一區塊每個名詞只標第一次，避免整頁都是底線 */
const SKIP=new Set(['BUTTON','A','INPUT','TEXTAREA','SELECT','SCRIPT','STYLE','ABBR','svg','SVG','CANVAS','H1','LABEL','SUMMARY','OPTION']);
function annotate(root){if(!root)return;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(n){if(!n.nodeValue||n.nodeValue.length<2)return NodeFilter.FILTER_REJECT;let p=n.parentElement;
      for(let i=0;p&&i<8;i++,p=p.parentElement){if(SKIP.has(p.tagName)||p.classList.contains('tm')||p.classList.contains('gl-pop')||p.classList.contains('glgrid')||p.classList.contains('chatin')||p.id==='kChart'||p.classList.contains('qv-chart'))return NodeFilter.FILTER_REJECT}
      RE.lastIndex=0;return RE.test(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT}});
  const nodes=[];while(w.nextNode())nodes.push(w.currentNode);const used=new Map();
  for(const n of nodes){const sec=n.parentElement.closest('section,.qv-body,.cm,.lvcard,.evbox,.fccard')||document.body;if(!used.has(sec))used.set(sec,new Set([...sec.querySelectorAll('abbr.gl')].map(a=>a.dataset.g)));const U=used.get(sec);
    const t=n.nodeValue;RE.lastIndex=0;let m,last=0,frag=null;
    while((m=RE.exec(t))){const term=m[0];if(U.has(term))continue;U.add(term);frag=frag||document.createDocumentFragment();frag.appendChild(document.createTextNode(t.slice(last,m.index)));
      const a=document.createElement('abbr');a.className='gl';a.dataset.g=term;a.tabIndex=0;a.textContent=term;a.setAttribute('role','button');a.setAttribute('aria-label',term+'：點一下看解釋');frag.appendChild(a);last=m.index+term.length}
    if(frag){frag.appendChild(document.createTextNode(t.slice(last)));n.parentNode.replaceChild(frag,n)}}}
let pop=null;
function closePop(){if(pop){pop.remove();pop=null}}
function showPop(el){closePop();const g=GL[el.dataset.g];if(!g)return;pop=document.createElement('div');pop.className='gl-pop';pop.setAttribute('role','dialog');
  pop.innerHTML=`<b>${esc(el.dataset.g)}</b><span class="c">${esc(g[0])}</span><p>${esc(g[1])}</p>${g[2]?`<p class="u">${esc(g[2])}</p>`:''}<p class="u" style="font-size:12px">點其他地方關閉・<a href="#glossary" style="color:inherit">看全部名詞</a></p>`;
  document.body.appendChild(pop);const r=el.getBoundingClientRect();const pw=pop.offsetWidth,ph=pop.offsetHeight;let x=Math.min(Math.max(8,r.left),innerWidth-pw-8),y=r.bottom+6;if(y+ph>innerHeight-8)y=Math.max(8,r.top-ph-6);pop.style.left=x+'px';pop.style.top=y+'px'}
document.addEventListener('click',e=>{const a=e.target.closest('abbr.gl');if(a){e.preventDefault();e.stopPropagation();showPop(a);return}if(pop&&!e.target.closest('.gl-pop'))closePop()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePop();const a=e.target.closest&&e.target.closest('abbr.gl');if(a&&(e.key==='Enter'||e.key===' ')){e.preventDefault();showPop(a)}});
addEventListener('scroll',closePop,{passive:true});
let atimer=null;function scheduleAnnotate(){clearTimeout(atimer);atimer=setTimeout(()=>{try{annotate($('twView'));document.querySelectorAll('.qv-body').forEach(annotate)}catch(e){console.warn(e)}},500)}

function renderGlossary(){if($('glossary'))return;const foot=document.querySelector('#twView footer')||null;const s=document.createElement('section');s.className='band';s.id='glossary';s.style.borderTop='6px solid var(--line)';
  const cats=['交易','技術','籌碼','基本面','大盤','美股'];
  s.innerHTML=`<div class="wrap"><div class="secthead"><h2>名詞小辭典</h2><span class="note" style="margin:0">${TERMS.length} 個常見名詞・網站裡有虛線底線的字都可以點</span></div>
  <input class="glsrch" id="glQ" type="search" placeholder="搜尋名詞，例如 融券、本益比、隔日沖" aria-label="搜尋名詞"><div id="glList"></div></div>`;
  if(foot)foot.before(s);else ($('twView')||document.body).appendChild(s);
  const draw=q=>{const keys=Object.keys(GL).filter(k=>!q||k.includes(q)||GL[k][1].includes(q));$('glList').innerHTML=cats.map(c=>{const ks=keys.filter(k=>GL[k][0]===c);return ks.length?`<h3 style="margin:16px 0 8px">${c}</h3><div class="glgrid">${ks.map(k=>`<div><b>${esc(k)}</b>${esc(GL[k][1])}${GL[k][2]?`<div class="c" style="margin-top:4px">${esc(GL[k][2])}</div>`:''}</div>`).join('')}</div>`:''}).join('')||'<p class="note">找不到這個名詞。</p>'};
  draw('');$('glQ').addEventListener('input',e=>draw(e.target.value.trim()))}

/* ================= 專業指標 ================= */
const P=c=>((D().pro||{}).s||{})[c];
const NAME=c=>(D().names||{})[c]||c;
PRO.block=function(c){const p=P(c);if(!p)return'';const cell=(v,l)=>`<div><b>${v}</b><span>${l}</span></div>`;const g=[];
  if(p[4]!=null)g.push(cell(`<span class="${p[4]>=80?'up':p[4]<=20?'dn':''}">${p[4]}</span>`,p[4]>=80?'RS：比大盤強':p[4]<=20?'RS：比大盤弱':'RS 強弱分數'));
  if(p[0]!=null)g.push(cell(`<span class="${p[0]>=40?'up':''}">${fmt(p[0],0)}%</span>`,p[0]>=40?'當沖比率：投機很熱':p[0]>=25?'當沖比率：偏高':'當沖比率'));
  if(p[1]!=null)g.push(cell(`${fmt(p[1],1)}%`,`外資持股${p[2]!=null?`（5 日 ${pm(p[2],2)}）`:''}`));
  if(p[5]!=null)g.push(cell(`${fmt(p[5],0)}／${fmt(p[6],0)}／${fmt(p[7],0)}`,`毛利／營益／淨利率 ${esc(p[10]||'')}${p[8]===true?' 三率三升':''}`));
  if(p[9]!=null)g.push(cell(`<span class="${p[9]>=60?'up':''}">${fmt(p[9],1)}%</span>`,p[9]>=60?'融資使用率：偏高':'融資使用率'));
  const sb=((D().sbl||{}).s||{})[c];if(sb&&sb[0])g.push(cell(`<span class="${sb[1]>0?'dn':sb[1]<0?'up':''}">${fmt(sb[0])}</span>`,`借券賣出餘額（張）${sb[1]?`，昨天 ${pm(sb[1])}`:''}`));
  const vv=(D().valAll||{})[c];if(vv&&vv[1])g.push(cell(`${fmt(vv[1],1)} 倍`,`本益比・殖利率 ${fmt(vv[0],2)}%`));
  return g.length?`<h4>專業指標</h4><div class="pro4">${g.join('')}</div>`:''};
let PT='rs';
const PTN={rs:'RS 強勢股',qf:'外資持股增加',m3:'高毛利（三率）',dt:'當沖比率最高',val:'便宜又高殖利率',sbl:'借券賣出大增（空方）',otc:'上櫃熱門'};
function renderPro2(el,d){const hc={};(d.heat||[]).forEach(r=>hc[r[0]]=r[2]);let head='',rows='',tip='';const nb=(c,n)=>`<button class="nm-btn" data-q="${esc(c)}">${esc(n||NAME(c))}</button> <span class="mute">${esc(c)}</span>${window.EX?EX.tag(c):''}`;
  if(PT==='val'){const V=d.valAll||{};const liquid=new Set((d.heat||[]).map(r=>r[0]));const L=Object.entries(V).filter(([c,v])=>liquid.has(c)&&v[0]>=4&&v[1]>0&&v[1]<=15&&v[2]>0).sort((a,b)=>b[1][0]-a[1][0]).slice(0,25);
    tip='成交值前 180 大裡：殖利率 4% 以上、本益比 15 倍以下（有賺錢）的股票，依殖利率排序。便宜可能有原因（景氣循環高點、獲利要衰退），要配合營收趨勢看。';
    head='<th class="n">收盤</th><th class="n">漲跌</th><th class="n">殖利率</th><th class="n">本益比</th><th class="n">股價淨值比</th>';
    rows=L.map(([c,v],i)=>`<tr><td class="n">${i+1}</td><td>${nb(c)}</td><td class="n">${px((d.close||{})[c])}</td><td class="n ${sg(hc[c])}">${hc[c]==null?'—':pm(hc[c],2)+'%'}</td><td class="n up">${fmt(v[0],2)}%</td><td class="n">${fmt(v[1],1)}</td><td class="n">${fmt(v[2],2)}</td></tr>`).join('')}
  else if(PT==='sbl'){const S=d.sbl;if(S){tip=`借券賣出是法人放空最常用的方式（${esc(S.date.slice(4,6)+'/'+S.date.slice(6))}）。一天大增代表空方加碼，股價容易被壓；之後餘額大減（回補）反而常是軋空、止跌的訊號。`;
    head='<th class="n">收盤</th><th class="n">漲跌</th><th class="n">借券賣出增加（張）</th><th class="n">借券賣出餘額（張）</th><th class="n">當日賣出（張）</th>';
    rows=S.up.slice(0,25).map((x,i)=>`<tr><td class="n">${i+1}</td><td>${nb(x[0],x[1])}</td><td class="n">${px((d.close||{})[x[0]])}</td><td class="n ${sg(hc[x[0]])}">${hc[x[0]]==null?'—':pm(hc[x[0]],2)+'%'}</td><td class="n dn">${pm(x[2])}</td><td class="n">${fmt(x[3])}</td><td class="n">${fmt(x[4])}</td></tr>`).join('')}else tip='下一次盤後更新後就會出現。'}
  else{const O=d.otc||[];tip='櫃買中心（上櫃）昨天成交值最大的股票。上櫃股股本小、波動大，是隔日沖、當沖最常出現的地方；盤中即時清單也會追這些股票。';
    head='<th class="n">收盤</th><th class="n">漲跌</th><th class="n">成交值(億)</th>';
    rows=O.slice(0,30).map((x,i)=>`<tr><td class="n">${i+1}</td><td>${nb(x[0],x[1])}</td><td class="n">${px(x[2])}</td><td class="n ${sg(x[3])}">${pm(x[3],2)}%</td><td class="n">${fmt(x[4],1)}</td></tr>`).join('');if(!O.length)tip='下一次盤後更新後就會出現。'}
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>專業指標排行</h2><span class="note" style="margin:0">每天盤後更新</span></div>
  <div class="pk-tabs" style="margin:10px 0">${Object.keys(PTN).map(k=>`<button class="tab" data-pt="${k}" aria-pressed="${k===PT}">${PTN[k]}</button>`).join('')}</div><p class="note" style="margin:0 0 8px">${tip}</p>
  <div class="scroll"><table><thead><tr><th>#</th><th>股票</th>${head}</tr></thead><tbody>${rows||'<tr><td colspan="8" class="mute">還沒有資料。</td></tr>'}</tbody></table></div>`;
  el.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{PT=b.dataset.pt;renderPro()})}
function renderPro(){const el=$('pro');if(!el)return;const d=D();if(['val','sbl','otc'].includes(PT))return renderPro2(el,d);const S=(d.pro||{}).s;if(!S){el.querySelector('.wrap').innerHTML='<h2>專業指標排行</h2><p class="note">下一次盤後更新後就會出現。</p>';return}
  const liquid=new Set((d.heat||[]).map(r=>r[0]));const hc={};(d.heat||[]).forEach(r=>hc[r[0]]=r[2]);const all=Object.entries(S).filter(([c])=>/^\d{4}$/.test(c));
  let list=[],cols='',tip='';
  if(PT==='rs'){list=all.filter(([c,p])=>p[4]!=null&&liquid.has(c)).sort((a,b)=>b[1][4]-a[1][4]).slice(0,25);tip='RS 是跟大盤比近 20、60 日表現的排名分數（1–99）。強勢股的特徵是大盤跌它少跌、大盤漲它多漲；只挑成交值前 180 大的股票。'}
  else if(PT==='qf'){list=all.filter(([c,p])=>p[2]!=null).sort((a,b)=>b[1][2]-a[1][2]).slice(0,25);tip='外資持股比率 5 天內增加最多的股票，代表外資在慢慢布局。'+(((d.pro||{}).mkt||{}).qfiiDays<6?' 目前資料還在累積（要 6 個交易日），先顯示有資料的部分。':'');
    if(!list.length)list=all.filter(([c,p])=>p[1]!=null&&liquid.has(c)).sort((a,b)=>b[1][1]-a[1][1]).slice(0,25)}
  else if(PT==='m3'){list=all.filter(([c,p])=>p[5]!=null&&p[6]>0&&p[7]>0&&liquid.has(c)).sort((a,b)=>b[1][5]-a[1][5]).slice(0,25);tip='成交值前 180 大裡毛利率最高、而且本業和稅後都賺錢的公司。三率三升要等下一季財報出來才比得出來。'}
  else{list=all.filter(([c,p])=>p[0]!=null&&liquid.has(c)).sort((a,b)=>b[1][0]-a[1][0]).slice(0,25);tip='當沖比率越高，代表短線客越多、股價越容易急漲急殺。適合短進短出，不適合長抱或追高。'}
  const rows=list.map(([c,p],i)=>`<tr><td class="n">${i+1}</td><td><button class="nm-btn" data-q="${esc(c)}">${esc(NAME(c))}</button> <span class="mute">${esc(c)}</span>${window.EX?EX.tag(c):''}</td><td class="n">${px((d.close||{})[c])}</td><td class="n ${sg(hc[c])}">${hc[c]==null?'—':pm(hc[c],2)+'%'}</td><td class="n">${p[4]??'—'}</td><td class="n">${p[0]==null?'—':fmt(p[0],0)+'%'}</td><td class="n">${p[1]==null?'—':fmt(p[1],1)+'%'}${p[2]!=null?` <span class="${sg(p[2])}" style="font-size:12px">${pm(p[2],2)}</span>`:''}</td><td class="n">${p[5]==null?'—':fmt(p[5],0)+'%'}</td></tr>`).join('');
  el.querySelector('.wrap').innerHTML=`<div class="secthead"><h2>專業指標排行</h2><span class="note" style="margin:0">當沖比率、外資持股、RS 強弱、三率・每天盤後更新</span></div>
  <div class="pk-tabs" style="margin:10px 0">${Object.keys(PTN).map(k=>`<button class="tab" data-pt="${k}" aria-pressed="${k===PT}">${PTN[k]}</button>`).join('')}</div><p class="note" style="margin:0 0 8px">${tip}</p>
  <div class="scroll"><table><thead><tr><th>#</th><th>股票</th><th class="n">收盤</th><th class="n">漲跌</th><th class="n">RS</th><th class="n">當沖比率</th><th class="n">外資持股</th><th class="n">毛利率</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="mute">還沒有資料。</td></tr>'}</tbody></table></div>
  <p class="note">大盤昨天的當沖成交值占比 ${fmt(((d.pro||{}).mkt||{}).dtValue,1)}%（越高代表市場越投機）。</p>`;
  el.querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{PT=b.dataset.pt;renderPro()})}

/* ================= 內建 AI 助理 ================= */
const NOW=()=>new Date(Date.now()+480*60000);
const tradingNow=()=>{const t=NOW();const m=t.getUTCHours()*60+t.getUTCMinutes();const d=t.getUTCDay();return d>0&&d<6&&m>=540&&m<=815};
const STY={ov:'隔日沖',dt:'當沖',sw:'波段',lt:'長期'};
const stockBtn=(c,n)=>`<button class="nm-btn" data-q="${esc(c)}">${esc(n||NAME(c))}</button> <span class="mute">${esc(c)}</span>`;
const DISC='<p class="s">依網站資料和條件自動整理，不是買賣建議；進場前請自己判斷、設好停損。</p>';
function findStock(q){const d=D();const m=q.match(/(?<![\d])(\d{4,6}[A-Z]?)(?![\d])/);if(m&&((d.names||{})[m[1]]||(d.close||{})[m[1]]))return m[1];
  let best=null,bl=0;const NM2=Object.assign({},...Object.entries(d.stocks||{}).map(([c,v])=>({[c]:v&&v.n})),d.names||{});for(const [c,n] of Object.entries(NM2)){if(!n||n.length<2)continue;const nn=n.replace(/-KY$|\*$/,'');if(nn.length>=2&&q.includes(nn)&&nn.length>bl){best=c;bl=nn.length}}return best}
function findUS(q){const m=q.toUpperCase().match(/\b[A-Z]{2,5}\b/g);if(!m)return null;const d=D();const S=(d.usx||{}).series||{};const U=(window.EX&&EX.US&&EX.US.all)||{};
  const alias={'輝達':'NVDA','蘋果':'AAPL','超微':'AMD','博通':'AVGO','美光':'MU','特斯拉':'TSLA','微軟':'MSFT','谷歌':'GOOGL','亞馬遜':'AMZN','台積電ADR':'TSM'};
  for(const k of Object.keys(alias))if(q.includes(k))return alias[k];return m.find(s=>S[s]||U[s])||null}
function glossaryHit(q){const want=/(什麼是|是什麼|什麼意思|意思|解釋|定義|甚麼)/.test(q);for(const t of TERMS){if(q.includes(t)&&(want||q.trim()===t))return t}return null}
function glAns(t){const g=GL[t];return `<b>${esc(t)}</b>（${esc(g[0])}）<p style="margin:4px 0">${esc(g[1])}</p>${g[2]?`<p class="s">${esc(g[2])}</p>`:''}`}
function regimeLine(){const R=D().regime;if(!R)return'';const V=k=>window.EX&&EX.verdict?EX.verdict(k).l:R[k].l;return `<p style="margin:0 0 6px">現在環境：${Object.keys(STY).map(k=>`${STY[k]} <b>${esc(V(k))}</b>`).join('、')}</p>`}
function pickList(kind,n=3){const d=D();const avoid=new Set(((d.regime||{}).avoid||[]).map(a=>a[0]));const live=window.TWLIVE;const t=NOW();const mm=t.getUTCHours()*60+t.getUTCMinutes();
  let src='盤後條件選股',arr=[];
  const lk=kind==='dt'?'rd':kind==='ov'?'ro':null;
  if(tradingNow()&&live&&live.intra&&lk&&live.intra[lk]&&window.EX&&EX.planPicks){const pp=EX.planPicks(kind);src='今天的作戰計畫（'+esc(live.t.slice(11,16))+'）';const a=pp.cand.length?pp.cand:(pp.best?[pp.best]:[]);return {src,arr:a.slice(0,n),adv:pp.adv,none:!pp.cand.length}}
  else if(tradingNow()&&live&&live.intra&&(kind==='dt'||(kind==='ov'&&mm>=720))){arr=live.intra[kind]||[];src='盤中即時清單（'+esc(live.t.slice(11,16))+'）'}
  else arr=((d.picks||{})[kind==='sw'?'lt':kind])||[];
  const A=window.EX&&EX.avoidSet?EX.avoidSet():avoid;arr=arr.filter(x=>!A.has(x.c)&&!x.lu).slice(0,n);return {src,arr}}
function pickLine(kind,x){if(x.e!=null&&x.sl!=null)return `<li>${stockBtn(x.c,x.n)}${x.x==='otc'?'（上櫃）':''} ${px(x.p)}（${pm(x.ch,2)}%）：${kind==='dt'?'拉回':'收盤前'} <b>${px(x.e)}</b> 附近、停損 ${px(x.sl)}、目標 ${px(x.tg)}${x.tg2&&x.tg2>x.tg?' / '+px(x.tg2):''}<div class="s">${esc(x.why||'')}</div>${window.EX&&EX.btHTML&&kind==='ov'?EX.btHTML(x,'ov'):''}</li>`;
  const btx=window.EX&&EX.btHTML&&x.bt?EX.btHTML(x,kind==='dt'?'dt':'ov'):'';const why=kind==='ov'?`漲 ${pm(x.ch,2)}%、量比 ${fmt(x.vr,1)} 倍、離最高 ${fmt(x.nh,1)}%`:kind==='dt'?`振幅 ${fmt(x.amp,1)}%、成交值 ${fmt(x.amt,1)} 億`:`本益比 ${fmt(x.pe,1)}、殖利率 ${fmt(x.y,1)}%、20 日 ${pm(x.r20,1)}%`;
  let lv='';const st=(D().stocks||{})[x.c];if(st&&st.r&&st.r.length>30&&window.EX){const L=EX.levels(st.r,null,false);lv=`；參考買 ${px(L.buyLo)}–${px(L.buyHi)}、停損 ${px(L.stop)}、目標 ${px(L.t1)}`}
  return `<li>${stockBtn(x.c,x.n)} ${px(x.p)}：${why}${lv}${btx}</li>`}
function recommend(style){const d=D();const R=d.regime||{};const AI=d.regimeAI;let h=regimeLine();
  if(AI&&AI.text&&AI.text[3])h+=`<p class="s" style="margin:0 0 6px">Claude 研判（${esc(AI.date)}）：${esc(AI.text[3])}</p>`;
  const kinds=style?[style]:['ov','dt','lt'];
  for(const k of kinds){const {src,arr,adv,none}=pickList(k);const lab=window.EX&&EX.verdict?EX.verdict(k).l:(R[k]||{}).l;h+=`<p style="margin:8px 0 2px"><b>${STY[k]}</b>（${src}）${lab==='先觀望'?' <span class="xt r">環境先觀望</span>':''}</p>`;
    if(adv)h+=`<p class="s" style="margin:0 0 2px">${esc(adv)}</p>`;if(none&&arr.length)h+='<p class="s" style="margin:0">目前沒有夠好的標的，最接近的是：</p>';
    h+=arr.length?`<ul>${arr.map(x=>pickLine(k,x)).join('')}</ul>`:'<p class="s">目前沒有符合條件的股票。</p>';
    if(style){const vt=window.EX&&EX.verdict?EX.verdict(k).txt:((R[k]||{}).why||[]).slice(0,2).join('；');if(vt)h+=`<p class="s">環境理由：${esc(vt)}</p>`}}
  if(!style)h+='<p class="s">想要更精準可以問：「隔日沖推薦」、「當沖有哪些」、「長期可以買什麼」，或直接打股票名稱。</p>';
  const av=(R.avoid||[]).slice(0,4);if(av.length)h+=`<p class="s">先不要碰：${av.map(a=>esc(a[1])).join('、')}</p>`;return h+DISC}
async function stockAns(c){const d=D();const n=NAME(c);const lq=window.EX&&EX.liveOf(c);const st=(d.stocks||{})[c];const r=st&&st.r;
  const close=lq?lq.p:(d.close||{})[c]??(r?r[r.length-1][4]:null);const hc=(d.heat||[]).find(x=>x[0]===c);const ch=lq&&lq.y?(lq.p/lq.y-1)*100:hc?hc[2]:null;
  let h=`<p style="margin:0">${stockBtn(c,n)} ${window.EX?EX.tag(c):''}</p><p style="margin:4px 0"><b style="font-size:20px">${px(close)}</b> <span class="${sg(ch)}">${ch==null?'':pm(ch,2)+'%'}</span> <span class="s">${lq?'盤中 '+esc(lq.t):'最新收盤'}</span></p>`;
  if(r&&r.length>30&&window.EX){const L=EX.levels(r,lq&&lq.p,false);h+=`<ul><li>要買：拉回 ${px(L.buyLo)}–${px(L.buyHi)}，停損 ${px(L.stop)}，目標 ${px(L.t1)} / ${px(L.t2)}（風險報酬比 1 : ${fmt(L.rr,1)}）</li><li>已持有：先賣一半 ${px(L.t1)}，跌破 ${px(L.stop)} 出場</li><li>支撐 ${px(L.S1)}、壓力 ${px(L.R1)}；${L.trend==='up'?'均線多頭排列':L.trend==='dn'?'均線空頭排列，拉回買只適合短線':'均線糾結'}</li></ul>`}
  else h+='<p class="s">這檔的詳細買點要點名字打開完整分析才會計算。</p>';
  const facts=[];const ia=(d.instAll||{})[c];if(ia)facts.push(`外資近 5 日${ia[0]>=0?'買超':'賣超'} ${fmt(Math.abs(ia[0]))} 張`);
  const rv=(d.rev||{})[c];if(rv)facts.push(`月營收年增 ${pm(rv[3],1)}%${rv[5]?'（創新高）':''}`);
  const p=P(c);if(p){if(p[4]!=null)facts.push(`RS ${p[4]}`);if(p[0]!=null)facts.push(`當沖比率 ${fmt(p[0],0)}%`)}
  const rk=d.risk||{};if((rk.punish||{})[c])facts.push('⚠ 處置中');else if((rk.near||[]).includes(c))facts.push('⚠ 快被處置');
  if(facts.length)h+=`<p style="margin:4px 0">${facts.map(esc).join('・')}</p>`;
  try{const E=await EX.loadEvents();const nw=((E.news||{})[c]||[]).slice(0,2);const mi=((E.mi||{})[c]||[]).slice(0,1);
    if(mi.length||nw.length)h+=`<p style="margin:6px 0 2px"><b>最近發生</b></p><ul>${mi.map(x=>`<li>${esc(x[0].slice(4,6)+'/'+x[0].slice(6))} 公告：${esc(x[2])}</li>`).join('')}${nw.map(x=>`<li>${esc(x[0].slice(0,5))} ${x[1]!=='中性'?'['+esc(x[1])+'] ':''}<a href="${esc(x[4])}" target="_blank" rel="noopener">${esc(x[2])}</a></li>`).join('')}</ul>`;
    const ex=(d.exr||[]).find(x=>x[1]===c&&x[0]>=d.asof.replace(/-/g,''));if(ex)h+=`<p class="s">接下來：${esc(ex[0].slice(4,6)+'/'+ex[0].slice(6))} 除${esc(ex[3])}${ex[4]?`（現金 ${fmt(ex[4],2)} 元）`:''}</p>`}catch(e){}
  return h+`<p class="s">點股票名稱可以看完整分析、K 線上的買賣點。</p>`+DISC}
function usAns(s){const q=window.EX&&EX.usQuote(s);if(!q)return `找不到 ${esc(s)} 的報價。`;const tw=Object.entries((window.SC&&SC.US2TW)||{}).find(([u])=>u===s);
  return `<b>${esc(s)}</b> ${fmt(q.p,2)} 美元 <span class="${sg(q.ch)}">${pm(q.ch,2)}%</span>${q.d?` <span class="s">美東 ${esc(q.d)}</span>`:''}${tw&&tw[1].length?`<p class="s" style="margin:4px 0">相關台股：${tw[1].slice(0,5).map(c=>stockBtn(c)).join('、')}</p>`:''}<p class="s"><button class="nm-btn" data-goto="us:${esc(s)}">打開美股分析</button></p>`}
function marketAns(){const d=D();const R=d.regime;if(!R)return'還沒有大盤資料。';const f=R.facts||{};const AI=d.regimeAI;
  let h=regimeLine()+`<ul><li>加權指數 ${fmt(f.p,0)}，20 日線 ${fmt(f.m20,0)}、60 日線 ${fmt(f.m60,0)}</li><li>外資近 5 日 ${pm(f.f5)} 億元${f.fstreak?`（${f.fstreak>0?'連買':'連賣'} ${Math.abs(f.fstreak)} 天）`:''}</li><li>上漲家數 ${f.breadth??'—'}%、成交值是平均的 ${fmt(f.amtRatio,2)} 倍、處置股 ${f.nPunish??'—'} 檔</li>${f.vix?`<li>美股 VIX ${fmt(f.vix,1)}、費半前一晚 ${pm(f.sox1,2)}%</li>`:''}</ul>`;
  const live=window.TWLIVE;if(tradingNow()&&live&&live.ix&&live.ix.p)h+=`<p>盤中加權指數 <b>${fmt(live.ix.p,2)}</b>（${pm((live.ix.p/live.ix.y-1)*100,2)}%，${esc(live.t.slice(11,16))}）</p>`;
  if(AI&&AI.text)h+=`<p class="s">Claude 研判（${esc(AI.date)}）：${esc(AI.text[0])}</p>`;
  if((R.events||[]).length)h+=`<p class="s">接下來的大事：${R.events.slice(0,3).map(e=>esc(e[0].slice(5)+' '+e[1])).join('；')}</p>`;return h+DISC}
function portAns(){if(!window.EX)return'';const P0=EX.getPort();if(!P0.length)return '你還沒有輸入持股。到「我的持股」輸入代號、股數、成本，我就能幫你算損益和該賣在哪。';const fx=((D().usx||{}).fx)||32;let tc=0,tv=0;
  const rows=P0.map(p=>{const q=EX.priceOf(p);if(q.p==null)return `<li>${esc(p.c)}：還沒有價格</li>`;const rate=p.m==='us'?fx:1;const cost=p.q*p.cost*rate+EX.buyCost(p);const net=p.q*q.p*rate-EX.sellCost(p,p.q*q.p);tc+=cost;tv+=net;
    let adv='';const st=(D().stocks||{})[p.c];if(p.m==='tw'&&st&&st.r&&st.r.length>30){const L=EX.levels(st.r,q.p,false);adv=`；先賣一半 ${px(L.t1)}、跌破 ${px(L.stop)} 出場`}
    return `<li>${p.m==='us'?`<b>${esc(p.c)}</b>`:stockBtn(p.c,q.n)}：${px(q.p)}，損益 <span class="${sg(net-cost)}">${pm(net-cost)} 元（${pm((net-cost)/cost*100,2)}%）</span>${adv}</li>`}).join('');
  return `<ul>${rows}</ul><p>合計損益 <b class="${sg(tv-tc)}">${pm(tv-tc)} 元</b>（已扣台股賣出手續費和證交稅）</p>`+DISC}
function avoidAns(){const R=D().regime||{};const av=R.avoid||[];if(!av.length)return '今天沒有特別需要避開的股票。';return `<ul>${av.slice(0,10).map(a=>`<li>${stockBtn(a[0],a[1])}：${esc(a[2])}</li>`).join('')}</ul>`}
function liveAns(){const live=window.TWLIVE;if(!live||!live.intra)return '現在沒有盤中資料（交易日 09:00 到 13:30 才會更新）。';const I=live.intra;
  const jp=(I.jump||[]).slice(0,3);
  return `<p>盤中 ${esc(live.t.slice(11,16))}（${esc(I.phase)}）：當沖推薦 ${I.nrd??'—'} 檔、隔日沖推薦 ${I.nro??'—'} 檔、急拉 ${I.njump??0} 檔、漲停 ${I.nlu} 檔、跌停 ${I.nld} 檔${I.ixmo!=null?`；大盤近 5 分鐘 ${pm(I.ixmo,2)}%`:''}</p>${(I.rd||[]).length?`<p style="margin:4px 0 2px"><b>當沖推薦前 3</b></p><ul>${I.rd.slice(0,3).map(x=>pickLine('dt',x)).join('')}</ul>`:''}${jp.length?`<p style="margin:4px 0 2px"><b>正在急拉</b></p><ul>${jp.map(x=>`<li>${stockBtn(x.c,x.n)} ${px(x.p)}，近 5 分鐘 ${pm(x.mo,2)}%、量是平常 ${fmt(x.dv,1)} 倍</li>`).join('')}</ul>`:''}${I.ov.length?`<p style="margin:4px 0 2px"><b>隔日沖候選前 3</b></p><ul>${I.ov.slice(0,3).map(x=>`<li>${stockBtn(x.c,x.n)} ${px(x.p)}（${pm(x.ch,2)}%），量比 ${fmt(x.vr,1)}、委買/委賣 ${fmt(x.imb,2)}</li>`).join('')}</ul>`:''}`+DISC}
function eventsAns(){const d=D();const R=d.regime||{};const ev=(R.events||[]).map(e=>`<li>${esc(e[0].slice(5))} ${esc(e[1])}</li>`).join('');const today=(d.asof||'').replace(/-/g,'');
  const exr=(d.exr||[]).filter(x=>x[0]>=today&&/^\d{4}$/.test(x[1])).slice(0,5).map(x=>`<li>${esc(x[0].slice(4,6)+'/'+x[0].slice(6))} ${stockBtn(x[1],x[2])} 除${esc(x[3])}</li>`).join('');
  return `${ev?`<p style="margin:0 0 2px"><b>大盤事件</b></p><ul>${ev}</ul>`:''}${exr?`<p style="margin:6px 0 2px"><b>除權息</b></p><ul>${exr}</ul>`:''}`||'近期沒有登記的事件。'}
function helpAns(){return `我可以用網站裡的資料回答這些問題：<ul><li>「今天推薦買什麼」「隔日沖有哪些」「長期可以買什麼」</li><li>直接打股票名稱或代號，例如「台積電」「2317 怎麼看」</li><li>「大盤怎麼看」「現在盤中怎樣」「有什麼要避開」</li><li>「我的持股」「最近有什麼事件」</li><li>名詞：「什麼是融券」「當沖比率是什麼意思」</li><li>美股：「輝達」「NVDA」</li></ul>`}
async function answer(q){q=q.trim();if(!q)return helpAns();
  const t=glossaryHit(q);if(t&&!findStock(q))return glAns(t);
  const c=findStock(q);if(c)return await stockAns(c);
  if(/(持股|庫存|我的股票|損益|我買的)/.test(q))return portAns();
  if(/(推薦|買什麼|買哪|可以買|看好|選股|進場|標的|飆股)/.test(q)){const s=/隔日沖/.test(q)?'ov':/當沖/.test(q)?'dt':/(長期|存股|長抱)/.test(q)?'lt':/波段/.test(q)?'sw':null;return recommend(s)}
  if(/隔日沖/.test(q))return recommend('ov');if(/當沖/.test(q))return recommend('dt');if(/(長期|存股|長抱)/.test(q))return recommend('lt');if(/波段/.test(q))return recommend('sw');
  if(/(避開|不要碰|處置|注意股|危險)/.test(q))return avoidAns();
  if(/(盤中|現在|即時|目前)/.test(q))return liveAns();
  if(/(事件|行事曆|除息|除權|Fed|FOMC|CPI|結算)/i.test(q))return eventsAns();
  const u=findUS(q);if(u)return usAns(u);
  if(/(大盤|盤勢|行情|台股|指數|怎麼看|環境|多空)/.test(q))return marketAns();
  if(t)return glAns(t);
  return '我還不太懂這個問題。'+helpAns()}
function chatUI(){if($('chatBox'))return;const b=document.createElement('button');b.className='chatbtn';b.id='chatBtn';b.textContent='問 AI 助理';b.setAttribute('aria-haspopup','dialog');document.body.appendChild(b);
  const box=document.createElement('div');box.className='chatbox';box.id='chatBox';box.setAttribute('role','dialog');box.setAttribute('aria-label','AI 助理');
  box.innerHTML=`<div class="chathd"><div><b>AI 助理</b><div class="s" style="font-size:12px;color:var(--mute)">內建在網站裡，用網站的即時資料回答</div></div><button id="chatX" aria-label="關閉">×</button></div><div class="chatmsgs" id="chatMsgs" aria-live="polite"></div>
  <div class="chips">${['今天推薦買什麼','隔日沖有哪些','大盤怎麼看','現在盤中怎樣','台積電','有什麼要避開','我的持股','什麼是融券'].map(t=>`<button data-ask="${esc(t)}">${esc(t)}</button>`).join('')}</div>
  <form class="chatin" id="chatF"><input id="chatI" placeholder="打字問，例如：2330 可以買嗎" autocomplete="off" aria-label="輸入問題"><button type="submit">送出</button></form>`;document.body.appendChild(box);
  const msgs=$('chatMsgs');const add=(html,who)=>{const m=document.createElement('div');m.className='cm '+who;m.innerHTML=html;msgs.appendChild(m);msgs.scrollTop=msgs.scrollHeight;if(who==='a')try{annotate(m)}catch(e){}return m};
  const ask=async q=>{add(esc(q),'u');const wait=add('思考中…','a');try{wait.innerHTML=await answer(q);annotate(wait)}catch(e){wait.textContent='出了點問題，請再問一次。'}msgs.scrollTop=msgs.scrollHeight};
  b.onclick=()=>{box.classList.add('on');b.hidden=true;if(!msgs.children.length)add('你好，我是網站內建的助理。'+helpAns(),'a');setTimeout(()=>$('chatI').focus(),50)};
  $('chatX').onclick=()=>{box.classList.remove('on');b.hidden=false};
  box.addEventListener('click',e=>{const c=e.target.closest('[data-ask]');if(c)ask(c.dataset.ask);if(e.target.closest('[data-q],[data-goto]')&&innerWidth<560){box.classList.remove('on');b.hidden=false}});
  $('chatF').onsubmit=e=>{e.preventDefault();const v=$('chatI').value;$('chatI').value='';if(v.trim())ask(v)}}

/* ================= 啟動 ================= */
PRO.init=function(){try{const o=EX.tag;if(!o._pro){EX.tag=c=>{let h=o(c);const p=P(c);if(p){if(p[4]>=90)h+='<span class="xt g" title="RS 強弱分數 90 以上，比 9 成股票強">RS強</span>';if(p[0]>=45)h+='<span class="xt m" title="當沖比率很高，急漲急殺">當沖熱</span>'}return h};EX.tag._pro=1}}catch(e){}
  if(!$('pro')){const tr=$('track');const s=document.createElement('section');s.className='band';s.id='pro';s.style.borderTop='6px solid var(--line)';s.innerHTML='<div class="wrap"></div>';if(tr)tr.after(s)}
  try{renderPro()}catch(e){console.warn(e)}try{renderGlossary()}catch(e){console.warn(e)}try{chatUI()}catch(e){console.warn(e)}
  const j=document.querySelector('.jump');if(j&&!j.querySelector('[href="#pro"]')){j.insertAdjacentHTML('beforeend','<a href="#pro">專業指標</a><a href="#glossary">名詞小辭典</a>')}
  scheduleAnnotate();new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&!n.classList?.contains('gl-pop')&&n.tagName!=='ABBR')))scheduleAnnotate()}).observe(document.body,{childList:true,subtree:true})};
})();
