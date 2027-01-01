const version=12
// Project Pages share an origin. Only manage caches for this installation.
const cachePrefix='mojos-poker:'+self.registration.scope+':'
const cacheName=cachePrefix+version+'-__PAGES_COMMIT__'
self.addEventListener('message',event=>{
  if(event.data==='river-club-version')event.source?.postMessage({riverClubVersion:version})
})
const files=['./','./index.html','./style.css','./app.js','./engine.js','./series.js','./account.js','./transfer.js','./rank.js','./opponent.js','./odds.js','./coach.js','./mojo.webp','./grain.svg','./mojo-1024.png','./mojo-180.png','./mojo-192.png','./mojo-512.png','./manifest.webmanifest']
const url=path=>new URL(path,self.registration.scope).href
const allowed=new Set(files.map(url))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await Promise.all(files.map(async path=>{
    const response=await fetch(url(path),{cache:'reload',credentials:'same-origin'})
    if(!response.ok||response.redirected&&new URL(response.url).origin!==self.location.origin)throw Error('Could not save '+path)
    if(path==='./'||path==='./index.html'){
      if(!(await response.clone().text()).includes('id="app"'))throw Error('Unexpected start page')
    }
    await cache.put(url(path),response)
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(cachePrefix)&&key!==cacheName)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!allowed.has(req.url))return
  event.respondWith((async()=>{
    // Preserve the site's sign-in flow when online. Only serve a cached
    // document on a network failure, never on an authorization error.
    if(req.mode==='navigate'){
      try{return await fetch(req)}catch{}
    }
    return await (await caches.open(cacheName)).match(req.url,{ignoreVary:true})||fetch(req)
  })())
})
