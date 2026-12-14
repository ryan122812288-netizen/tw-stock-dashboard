/* 離線快取：網頁、程式、資料都先抓最新（不走瀏覽器快取），抓不到（離線）才用上次的；外部圖表元件用快取。
   GitHub 部署的那一兩分鐘可能回空白檔案：空白的回應一律不存、不用，改用上次正常的版本，避免整頁變白。 */
const V='v41';const SHELL=['./','./index.html','./assets/common.js','./assets/extra.js','./assets/pro.js','./assets/us_live.js','./manifest.webmanifest','./icons/icon-192.png',
 'https://cdn.jsdelivr.net/npm/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js'];
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
const isCode=u=>/\.(html|js|css)$/.test(u.pathname)||u.pathname.endsWith('/');
async function fresh(req,u){
  const r=await fetch(req,{cache:'no-store'});
  if(r.ok&&isCode(u)){const t=await r.clone().text();if(t.length<50)throw new Error('empty');}
  if(r.ok){const cp=r.clone();caches.open(V).then(c=>c.put(req,cp)).catch(()=>{})}
  return r}
async function fromCache(req){const m=await caches.match(req,{ignoreSearch:true});if(m){const t=await m.clone().text();if(t.length>=50)return m}
  // 快取也沒有好的：直接再向網路要一次（加時間參數避開任何快取）
  const u=new URL(req.url);u.searchParams.set('sw',Date.now());return fetch(u.toString(),{cache:'no-store'})}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
  if(u.origin===location.origin){e.respondWith(fresh(e.request,u).catch(()=>fromCache(e.request)));return}
  if(u.hostname.includes('twse.com.tw'))return;
  if(u.hostname==='cdn.jsdelivr.net')e.respondWith(caches.match(e.request).then(m=>m||fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(V).then(c=>c.put(e.request,cp))}return r})));
});
