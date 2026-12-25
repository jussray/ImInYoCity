// Deterministic source test: real same-URL browser fetches can be coalesced,
// so independently control only network completion/cache timing in this VM.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const url='https://fixture.example/src/game.js';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
function response(body,status=200){
  return {body,status,type:'basic',redirected:false,url,headers:new Headers({'content-type':'text/javascript'}),clone(){return response(body,status)}};
}
function deferred(){
  let resolve,reject;
  const promise=new Promise((a,b)=>{resolve=a;reject=b;});
  return {promise,resolve,reject};
}
function fixture(){
  const content=new Map([[url,response('initial public shell')]]),requests=[],events=new Map();
  let blockNextPut=null,blockNextMatch=null;
  const cache={
    async put(key,value){if(blockNextPut){const block=blockNextPut;blockNextPut=null;block.begun.resolve();await block.release.promise;}content.set(key,value);},
    async delete(key){return content.delete(key);},
  };
  vm.runInNewContext(source,{
    self:{registration:{scope:'https://fixture.example/'},addEventListener(name,fn){events.set(name,fn);}},
    URL,Headers,Response,
    fetch(){const request=deferred();requests.push(request);return request.promise;},
    caches:{async open(){return cache;},async match(key,{cacheName}){
      assert.equal(cacheName,'im-in-yo-city-static-v3');const result=content.get(key);
      if(blockNextMatch){const block=blockNextMatch;blockNextMatch=null;block.begun.resolve();await block.release.promise;}
      return result;
    }},
  });
  function fetchStatic(){
    let pending;
    events.get('fetch')({request:{url,method:'GET',headers:new Headers(),cache:'default',redirect:'follow'},respondWith(promise){pending=promise;}});
    assert.ok(pending);
    return {answer:pending,network:requests.at(-1)};
  }
  return {content,fetchStatic,bypasses(request){
    let handled=false;
    events.get('fetch')({request:{url,method:'GET',headers:new Headers(),cache:'default',redirect:'follow',...request},respondWith(){handled=true;}});
    return !handled;
  },blockPut(){return(blockNextPut={begun:deferred(),release:deferred()});},
    blockMatch(){return(blockNextMatch={begun:deferred(),release:deferred()});}};
}
// A restrictive answer invalidates all previously started public requests.
{
  const f=fixture(),older=f.fetchStatic(),restricted=f.fetchStatic();
  restricted.network.resolve(response('restricted',403));await restricted.answer;
  assert.equal(f.content.has(url),false);
  older.network.resolve(response('older public'));await older.answer;
  assert.equal(f.content.has(url),false,'old network success must not resurrect revoked data');
  const offline=f.fetchStatic();offline.network.reject(Error('offline'));
  assert.equal((await offline.answer).type,'error');
  const newRequest=f.fetchStatic();newRequest.network.resolve(response('new public'));await newRequest.answer;
  assert.equal(f.content.get(url).body,'new public','only a new post-revocation request repairs cache');
}
// If the old put was already running, the invalidation queues behind it and
// offline fallback must stop immediately, before the disk mutation finishes.
{
  const f=fixture(),older=f.fetchStatic(),blocked=f.blockPut();
  older.network.resolve(response('old public pending put'));await blocked.begun.promise;
  const restricted=f.fetchStatic();restricted.network.resolve(response('restricted',403));
  // Give the restrictive response its microtask turn, leaving the old put held.
  await Promise.resolve();await Promise.resolve();
  const offline=f.fetchStatic();offline.network.reject(Error('offline'));
  assert.equal((await offline.answer).type,'error','revocation must block fallback before queued deletion');
  blocked.release.resolve();await Promise.all([older.answer,restricted.answer]);
  assert.equal(f.content.has(url),false,'serialized deletion must follow old in-flight put');
}
// Older public responses cannot roll a newer public cache version backward.
{
  const f=fixture(),older=f.fetchStatic(),newer=f.fetchStatic();
  newer.network.resolve(response('new public result'));await newer.answer;
  older.network.resolve(response('old public result'));await older.answer;
  assert.equal(f.content.get(url).body,'new public result');
}
// A stale offline cache read already in flight must not return its old copy
// after revocation and even after a successful post-revocation public repair.
{
  const f=fixture(),offline=f.fetchStatic(),blocked=f.blockMatch();
  offline.network.reject(Error('offline'));await blocked.begun.promise;
  const restricted=f.fetchStatic();restricted.network.resolve(response('restricted',403));await restricted.answer;
  const repair=f.fetchStatic();repair.network.resolve(response('new public'));await repair.answer;
  blocked.release.resolve();
  assert.equal((await offline.answer).type,'error','pre-revocation offline read must not leak old cache');
}
// Unknown, credentialed, partial and explicit network-only requests must
// never be intercepted, even if a prior browser HTTP cache happens to exist.
{
  const f=fixture();
  for(const request of [
    {url:'https://fixture.example/api/private-fixture'},
    {url:'https://fixture.example/api/legacy-private-fixture'},
    {url:'https://fixture.example/src/game.js?fixture=private'},
    {url:'https://fixture.example/cache-fixture.html'},
    {url:'https://fixture.example/other-app-fixture'},
    {headers:new Headers({authorization:'synthetic'})},
    {headers:new Headers({range:'bytes=0-2'})},
    {cache:'no-store'},{headers:new Headers({'cache-control':'no-store'})},
  ]) assert.equal(f.bypasses(request),true,JSON.stringify(request));
}
console.log(JSON.stringify({status:'PASS',cases:5,source:'actual sw.js with deterministic synthetic fetch/cache timings and explicit bypass checks'}));
