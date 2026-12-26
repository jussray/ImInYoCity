// The offline game is a public static shell, not a generic origin cache.
const CACHE='im-in-yo-city-static-v3';
const ASSETS=[
  ['./',['text/html']], ['./index.html',['text/html']],
  ['./src/game.js',['application/javascript','text/javascript']],
  ['./src/styles.css',['text/css']],
  ['./manifest.webmanifest',['application/manifest+json','application/json']],
  ['./assets/icon.svg',['image/svg+xml']],
  ['./assets/icon-192.png',['image/png']], ['./assets/icon-512.png',['image/png']],
];
const allowed=new Map(ASSETS.map(([path,types])=>[new URL(path,self.registration.scope).href,types]));
const revoked=new Set();
const revokedThrough=new Map();
const latestCached=new Map();
const mutations=new Map();
let requestSequence=0;
const noStore=value=>value.split(',').some(directive=>/^\s*no-store\s*(?:=|$)/i.test(directive));
function privateResponse(response){
  return (response.headers.get('cache-control')||'').split(',').some(value=>/^\s*(?:private|no-store)\s*(?:=|$)/i.test(value))
    ||(response.headers.get('vary')||'').split(',').some(value=>['*','cookie','authorization'].includes(value.trim().toLowerCase()));
}
function cacheable(response,url,types){
  const type=(response.headers.get('content-type')||'').split(';',1)[0].trim().toLowerCase();
  return response.status===200&&response.type==='basic'&&!response.redirected&&response.url===url&&types.includes(type)&&!privateResponse(response);
}
async function install(){
  // Fetch only declared anonymous assets; reject redirects or personalized
  // responses before populating a new cache. No old or unrelated cache is read
  // or deleted, including potentially contaminated previous game versions.
  const entries=await Promise.all([...allowed].map(async ([url,types])=>{
    const response=await fetch(url,{method:'GET',credentials:'omit',cache:'reload',redirect:'error'});
    if(!cacheable(response,url,types))throw new Error('Public game shell asset unavailable');
    return [url,response];
  }));
  const cache=await caches.open(CACHE);
  await Promise.all(entries.map(([url,response])=>cache.put(url,response)));
  await self.skipWaiting();
}
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function serializeMutation(url,operation){
  const previous=mutations.get(url)||Promise.resolve();
  const next=previous.catch(()=>{}).then(operation);
  mutations.set(url,next);
  try{return await next;}finally{if(mutations.get(url)===next)mutations.delete(url);}
}
async function invalidate(url){
  // The restriction invalidates EVERY request already in flight, including
  // requests started before the policy arrived but whose response comes last.
  revokedThrough.set(url,requestSequence);
  revoked.add(url);
  try{await serializeMutation(url,async()=>{await (await caches.open(CACHE)).delete(url);});}
  catch{/* Deny fallback for this worker even if storage is unavailable. */}
}
function canCache(url,sequence){
  return sequence>(revokedThrough.get(url)||0)&&sequence>=(latestCached.get(url)||0);
}
async function storePublic(url,response,sequence){
  if(!canCache(url,sequence))return;
  await serializeMutation(url,async()=>{
    if(!canCache(url,sequence))return;
    await (await caches.open(CACHE)).put(url,response.clone());
    if(canCache(url,sequence)){
      latestCached.set(url,sequence);
      revoked.delete(url);
    }
  });
}
async function networkFirst(request,url,types,sequence){
  let response;
  try{
    // Observe a redirect before following it. A cross-origin auth redirect
    // can fail CORS when followed, which is not an offline network failure.
    response=await fetch(request,{credentials:'omit',cache:'no-cache',redirect:'manual'});
  }catch{
    if(revoked.has(url))return Response.error();
    const barrier=revokedThrough.get(url)||0;
    const cached=await caches.match(url,{cacheName:CACHE});
    return !revoked.has(url)&&(revokedThrough.get(url)||0)===barrier
      &&cached&&cacheable(cached,url,types)?cached:Response.error();
  }
  if(response.type==='opaqueredirect'||response.redirected||[301,302,303,307,308].includes(response.status)){
    await invalidate(url);
    // Preserve the browser's own redirect semantics; no cache fallback if
    // following the authoritative redirect fails.
    return request.redirect==='manual'?response:fetch(request);
  }
  try{
    if(cacheable(response,url,types)){
      await storePublic(url,response,sequence);
    }else if(response.status===200||[401,403,404,410].includes(response.status)||privateResponse(response)){
      // If a known public asset becomes restricted or changes type, do not
      // allow its previous cached public copy to mask that restriction later.
      await invalidate(url);
    }
  }catch{/* Storage trouble must not replace a successful online response. */}
  return response;
}
// Online players get fresh public assets; offline reload uses only this
// version's known static shell. All other requests bypass this worker.
self.addEventListener('fetch',event=>{
  const request=event.request,url=request.url;
  if(request.method!=='GET'||request.headers.has('authorization')||request.headers.has('range')
    ||['if-range','if-match','if-none-match','if-modified-since','if-unmodified-since'].some(name=>request.headers.has(name))
    ||request.cache==='no-store'||request.cache==='only-if-cached'
    ||noStore(request.headers.get('cache-control')||'')||!allowed.has(url))return;
  event.respondWith(networkFirst(request,url,allowed.get(url),++requestSequence));
});
