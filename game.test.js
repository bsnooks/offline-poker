import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {consolidate,finishRound,seriesPrize,seriesPool,tournamentSizes,buyIns} from './dist/series.js'
import {Account} from './dist/account.js'
import {Game,defaults,skillAt,stakesInfo,cashOpening} from './dist/engine.js'
import {guesses,compare} from './dist/odds.js'
import {coaches,recommend} from './dist/coach.js'
import {equity,styles,bluffSpot,planMove,volunteer} from './dist/opponent.js'
import {score,describe,bestFive} from './dist/rank.js'

// Fixed button and known amounts for scripted action sequences.
const opening={dealer:0,amounts:[1000,1000]}
test('all 2,598,960 five-card hands match known rank frequencies',()=>{
 const counts=Array(9).fill(0)
 for(let a=0;a<48;a++)for(let b=a+1;b<49;b++)for(let c=b+1;c<50;c++)
 for(let d=c+1;d<51;d++)for(let e=d+1;e<52;e++)counts[score([a,b,c,d,e])>>20]++
 assert.deepEqual(counts,[1302540,1098240,123552,54912,10200,5108,3744,624,40])
 assert.equal(describe(score([8,9,10,11,12])),'Royal flush')
 assert.ok(score([12,0,1,2,3])<score([0,1,2,3,4]))
})
test('seven card scores match best five',()=>{
 for(let n=0;n<2000;n++){
   const cards=new Game(defaults).deck.slice(0,7)
   let max=0
   for(let i=0;i<6;i++)for(let j=i+1;j<7;j++)max=Math.max(max,score(cards.filter((_,k)=>k!==i&&k!==j)))
   assert.equal(score(cards),max)
   const best=bestFive(cards.slice(0,2),cards.slice(2))
   assert.equal(new Set(best).size,5)
   assert.ok(best.every(c=>cards.includes(c)))
   assert.equal(score(best),max)
 }
})
test('short raise, side pots, uncalled bet and split odd chips',()=>{
 const t=new Game({...defaults,bots:2,stake:1},opening)
 t.players[2].stack=5;t.act('call');t.act('call');t.act(15)
 assert.equal(t.limits.raise,false);assert.equal(t.limits.call,5)
 t.board=[1,14,3,8,20]
 t.players.forEach((p,i)=>Object.assign(p,{hole:[[12,25],[11,37],[10,36]][i],paid:[30,80,100][i],stack:0}))
 t.settle()
 assert.deepEqual(t.players.map(p=>p.stack),[90,100,20])
 assert.deepEqual(t.winningHands.map(w=>w.player.name),['Maya','You'])
 assert.deepEqual(t.winningHands.map(w=>w.cards),[[11,37,1,14,8],[12,25,1,14,8]])
 t.board=[8,9,10,11,12]
 t.players.forEach((p,i)=>p.hole=[13+i,26+i])
 t.players.forEach((p,i)=>Object.assign(p,{stack:0,paid:5,won:0,fold:i===2}))
 t.settle()
 assert.deepEqual(t.players.map(p=>p.stack),[7,8,0])
 assert.deepEqual(t.winningHands.map(w=>w.cards),[[12,11,10,9,8],[12,11,10,9,8]])
})
test('bot information, exact river equity, level boundaries',()=>{
 const t=new Game({...defaults,tournament:true,clock:'timer'})
 t.act('call')
 const input=t.decision()
 t.hero.hole=[11,12];t.deck.reverse()
 assert.deepEqual(t.decision(),input)
 assert.equal(equity({...input,hole:[8,9],board:[10,11,12,13,14],skill:2,rivals:1}),1)
 t.elapsed=120000
 assert.equal(t.big,20)
 t.ended=true;t.deal();assert.equal(t.big,30)
 const g=new Game({...defaults,tournament:true})
 g.hand=5;g.ended=true;assert.equal(g.big,20);g.deal();assert.equal(g.big,30)
})
test('randomized play, save and restore, chips and dealing for 2–7 opponents',()=>{
 for(let bots=2;bots<=7;bots++)for(const tournament of [true,false]){
  let g=new Game({...defaults,tournament,bots,players:bots+1})
  for(let h=0;h<120;h++){
   const total=(g.ended?0:g.pot)+g.players.reduce((a,p)=>a+p.stack,0)
   let n=0
   while(!g.ended){
    assert.ok(++n<250)
    if(g.runLimit){g.chooseRuns(g.runLimit);break}
    assert.ok(g.active.includes(g.acting))
    const {call,min,max,raise}=g.limits,r=Math.random()
    assert.ok(call>=0)
    if(h===0&&g.actor)g.bot()
    else g.act(raise&&r<.23?(r<.06?max:min):call&&r<.42?'fold':'call')
    const state=JSON.stringify(g)
    g=Game.restore(JSON.parse(state))
    assert.equal(JSON.stringify(g),state)
   }
   assert.equal(total,g.players.reduce((a,p)=>a+p.stack,0))
   const extra=g.runouts?.slice(1).flatMap(r=>r.board.slice(g.sharedCount))??[]
   const cards=[...g.deck,...g.board,...extra,...g.players.flatMap(p=>p.hole)]
   assert.equal(cards.length,52)
   assert.equal(new Set(cards).size,52)
   if(g.finished)g=new Game({...defaults,tournament,bots,players:bots+1})
   else g.deal()
  }
 }
})
test('offline cache installation and offline launch use packaged assets only',async()=>{
 const handlers={},entries=new Map(),scope='https://example.test/offline-poker/'
 let online=true
 const cache={put:(k,v)=>entries.set(k,v),match:k=>entries.get(k)}
 const self={registration:{scope},location:{origin:new URL(scope).origin},clients:{claim(){}},skipWaiting(){},addEventListener:(k,f)=>handlers[k]=f}
 const fetch=async k=>{
   if(!online)throw Error('offline')
   return new Response(readFileSync('dist/'+(k.slice(scope.length)||'index.html')))
 }
 const prefix='mojos-poker:'+scope+':',deleted=[]
 let active
 const caches={
   open:async key=>{active=key;return cache},
   keys:async()=>[active,prefix+'previous','mojos-poker:https://example.test/another-game/:12','river-club-v9'],
   delete:async key=>deleted.push(key)
 }
 vm.runInNewContext(readFileSync('dist/sw.js','utf8'),{self,URL,fetch,caches})
 await handlers.install({waitUntil:p=>p})
 await handlers.activate({waitUntil:p=>p})
 assert.ok(active.startsWith(prefix))
 assert.deepEqual(deleted,[prefix+'previous'])
 let cachedVersion
 handlers.message({data:'river-club-version',source:{postMessage:m=>cachedVersion=m.riverClubVersion}})
 assert.ok(Number.isSafeInteger(cachedVersion))
 const appSource=await entries.get(scope+'app.js').clone().text()
 assert.equal(Number(appSource.match(/const version=(\d+)/)[1]),cachedVersion)
 online=false
 for(const url of entries.keys()){
   let pending;handlers.fetch({request:{method:'GET',mode:url===scope?'navigate':'same-origin',url},respondWith:p=>pending=p});const resp=await pending
   assert.ok((await resp.clone().arrayBuffer()).byteLength)
 }
 assert.match(await entries.get(scope).text(),/Mojo’s Poker/)
 assert.equal(entries.size,19)
 assert.ok(entries.has(scope+'transfer.js'))
 const html=await entries.get(scope+'index.html').text()
 assert.match(html,/apple-mobile-web-app-title" content="Mojo’s Poker"/)
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href=".\/mojo-180.png"/)
 const manifest=await entries.get(scope+'manifest.webmanifest').json()
 assert.equal(manifest.name,'Mojo’s Poker')
 assert.equal(manifest.short_name,manifest.name)
 assert.equal(manifest.start_url,'./')
 assert.ok(entries.has(scope+'mojo.webp'))
 for(const {src,sizes} of [...manifest.icons,{src:'./mojo-180.png',sizes:'180x180'}]){
   const png=Buffer.from(await entries.get(new URL(src,scope).href).arrayBuffer())
   assert.equal(png.toString('ascii',1,4),'PNG')
   assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes)
   assert.equal(png[25],2) // Opaque truecolor, including the iPhone icon.
 }
 assert.ok(entries.has(scope+'odds.js'))
 assert.ok(entries.has(scope+"account.js"))
})
test('app actions, increments, presets, resume after reload and replacement',async()=>{
  const handlers={},nodes={}
  const listen=(name,fn)=>handlers[name]=fn
  globalThis.window={addEventListener:listen}
  globalThis.document={addEventListener:listen,querySelector:k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}}
  let data
  globalThis.localStorage={setItem(k,x){data=x},getItem(){return data}}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  await import('./dist/app.js?first')
  assert.match(nodes['#app'].innerHTML,/Game type/)
  assert.match(nodes['#app'].innerHTML,/Texas Hold’em <span class="version" aria-label="Version (\d+)">v\1<\/span>/)
  assert.match(nodes['#app'].innerHTML,/id="update"[^>]+hidden/)
  assert.equal(JSON.parse(data).account.balance,1000)
  assert.match(nodes['#app'].innerHTML,/Starter · 70% easy/)
  tap('stake+')
  assert.match(nodes['#app'].innerHTML,/2,000 required/)
  tap('bank');tap('tiers')
  assert.match(nodes['#modal'].innerHTML,/Elite/)
  assert.match(nodes['#modal'].innerHTML,/Legend · \$500\/\$1,000/)
  assert.match(nodes['#modal'].innerHTML,/\$200,000 minimum/)
  tap('bank');tap('deposit');tap('credit')
  assert.equal(JSON.parse(data).account.balance,2000)
  tap('deposits')
  assert.match(nodes['#modal'].innerHTML,/Opening deposit/)
  tap('close')
  for(let i=1;i<stakesInfo.length;i++)tap('stake+')
  assert.equal(JSON.parse(data).config.stake,7)
  assert.match(nodes['#app'].innerHTML,/Legend · 100% hard/)
  assert.match(nodes['#app'].innerHTML,/Buy-in · \$100,000/)
  assert.match(nodes['#app'].innerHTML,/\$500 \/ \$1,000/)
  assert.match(nodes['#app'].innerHTML,/\$200,000 required/)
  assert.match(nodes['#app'].innerHTML,/data-do="stake\+"[^>]*disabled/)
  for(let i=7;i>1;i--)tap('stake-')
  tap('bots7')
  const rand=Math.random
  Math.random=()=>.8
  tap('new')
  Math.random=rand
  assert.match(nodes['#modal'].innerHTML,/Post now/)
  assert.equal(JSON.parse(data).account.balance,2000)
  tap('sit')
  assert.equal(JSON.parse(data).account.balance,1000)
  assert.equal(nodes['#app'].innerHTML.match(/class="skill tier/g).length,7)
  const moves=[]
  const bounds=(left,top)=>()=>({left,top,width:60,height:30})
  const element=k=>document.querySelector(k)
  window.matchMedia=()=>({matches:false})
  const animate=(frames,timing)=>{moves.push({frames,timing});return {}}
  element('#app').animate=animate
  element('.pocket').animate=animate
  element('.pocket').getBoundingClientRect=bounds(100,320)
  element('.pot').animate=animate
  element('.pot').getBoundingClientRect=bounds(100,100)
  element('.table').getBoundingClientRect=bounds(0,0)
  let flight
  element('.table').append=el=>{flight=el}
  document.createElement=()=>({style:{},setAttribute(){},animate})
  tap('raise')
  for(const [key,n] of [['pot0',22],['pot1',35],['pot2',60],['delta10',70],['delta-1',69],['pot3',1000]]){
    tap(key)
    assert.equal(nodes['#amount'].textContent,n.toLocaleString('en-US'))
  }
  tap('pot1');tap('bet')
  assert.match(flight.innerHTML,/\+25/)
  assert.match(moves[1].frames.at(-1).transform,/-220px/)
  assert.match(nodes['#app'].innerHTML,/You · Raise to 35/)
  tap('menu');tap('home')
  assert.equal(JSON.parse(data).game.players[0].round,35)
  const cards=JSON.parse(data).game.players[0].hole
  await import('./dist/app.js?reloaded')
  assert.match(nodes['#app'].innerHTML,/Resume/)
  tap('resume');tap('menu');tap('home')
  assert.deepEqual(JSON.parse(data).game.players[0].hole,cards)
  tap('tournament');tap('timer');tap('pace+');tap('new');tap('start')
  assert.equal(JSON.parse(data).game.rules.clock,'timer')
  assert.equal(JSON.parse(data).account.balance,1915)
  assert.match(nodes['#app'].innerHTML,/5:00/)
  tap('menu');tap('home')
  window.matchMedia=()=>({matches:true})
  const before=moves.length
  tap('resume');tap('call');tap('menu');tap('home')
  assert.equal(moves.length,before)
  const t=new Game({...defaults,bots:2,stake:1},opening)
  t.board=[1,14,3,8,20]
  t.players.forEach((p,i)=>Object.assign(p,{hole:[[12,25],[11,37],[10,36]][i],paid:[30,80,100][i],stack:0}))
  t.settle()
  data=JSON.stringify({config:defaults,game:t})
  await import('./dist/app.js?summary')
  tap('resume')
  assert.match(nodes['#app'].innerHTML,/Maya · Two pair/)
  assert.equal(nodes['#app'].innerHTML.match(/class="card used/g).length,5)
  tap('log')
  assert.equal(nodes['#modal'].innerHTML.match(/class="five"/g).length,2)
  assert.equal(nodes['#modal'].innerHTML.match(/class="card /g).length,10)
  tap('show0')
  assert.match(nodes['#app'].innerHTML,/You · Two pair/)
  assert.equal(nodes['#app'].innerHTML.match(/class="card used/g).length,5)
  assert.match(nodes['#app'].innerHTML,/pocket [^>]*><span class="card used/)
  const unshown=new Game({...defaults,bots:2},opening)
  unshown.act('fold');unshown.act('fold')
  data=JSON.stringify({config:defaults,game:unshown})
  await import('./dist/app.js?hidden')
  tap('resume')
  assert.match(nodes['#app'].innerHTML,/data-do="peek"/)
  tap('menu');tap('offers');tap('close')
  assert.doesNotMatch(nodes['#app'].innerHTML,/data-do="peek"/)
  tap('menu');tap('offers');tap('close')
  tap('peek');tap('close')
  assert.equal(JSON.parse(data).game.revealed,null)
  tap('peek');tap('pay')
  assert.match(nodes['#app'].innerHTML,/Leo shows/)
  assert.equal(JSON.parse(data).game.players[0].stack,197)
  assert.equal(JSON.parse(data).account.balance,800)
  tap('menu');tap('cashout');tap('leave')
  assert.equal(JSON.parse(data).account.balance,997)
  assert.equal(JSON.parse(data).game,null)
  tap('results')
  assert.match(nodes['#modal'].innerHTML,/first result/)
  const finished=new Game({...defaults,tournament:true,players:3})
  finished.hero.stack=0;finished.ended=true
  data=JSON.stringify({config:defaults,game:finished})
  await import('./dist/app.js?past')
  tap('results')
  assert.match(nodes['#modal'].innerHTML,/Losses<b>1/)
  assert.equal(JSON.parse(data).account.results.length,1)
  globalThis.setInterval=interval
})

test('showdown selection respects wheel, kickers, flush suit and playing the board',()=>{
  assert.deepEqual(bestFive([12,13],[1,2,29,20,37]),[29,2,1,13,12])
  assert.deepEqual(bestFive([12,11],[0,2,4,20,37]),[12,11,4,2,0])
  assert.deepEqual(bestFive([13,14],[0,1,2,3,4]),[4,3,2,1,0])
  assert.deepEqual(bestFive([11,24],[0,13,26,1,14]),[0,13,26,11,24])
})
test('no cards shown for a fold win, no stale action on next deal',()=>{
  const g=new Game({...defaults,bots:2,stake:1},opening)
  g.act('fold');g.act('fold')
  assert.equal(g.ended,true)
  assert.equal(g.showdown,false)
  assert.deepEqual(g.winningHands,[])
  assert.deepEqual(g.lastAction,{id:1,label:'Fold',amount:0,total:5,allIn:false})
  g.deal()
  assert.equal(g.lastAction,null)
})
test('chip animation uses actual cost, including posted blinds, across street transitions',()=>{
  const g=new Game({...defaults,bots:2,stake:1},opening)
  g.act('call');g.act(40)
  assert.deepEqual(g.lastAction,{id:1,label:'Raise to',amount:35,total:40,allIn:false})
  g.act('call');g.act('call')
  assert.equal(g.street,'Flop')
  assert.deepEqual(g.lastAction,{id:0,label:'Call',amount:30,total:40,allIn:false})
  assert.equal(g.hero.round,0)
})

test('cash bank opens once, gates tables, debits buy-ins, and cashes out exactly once',()=>{
  let bank=new Account()
  assert.equal(bank.balance,1000)
  assert.equal(bank.ledger[0].label,'Opening deposit')
  const club={...defaults,stake:1}
  assert.equal(bank.start(club),null)
  const g=bank.start(defaults)
  assert.equal(g.buy,200)
  assert.equal(bank.balance,800)
  assert.equal(bank.available(g),998)
  g.hero.stack=1200
  assert.equal(bank.canStart(club,g),true)
  const next=bank.start(club,g)
  assert.equal(next.buy,1000)
  assert.equal(bank.balance,1000)
  assert.equal(bank.cashOut(g),false)
  assert.equal(bank.available(g),1000)
  bank.deposit()
  bank=new Account(JSON.parse(JSON.stringify(bank)))
  assert.equal(bank.balance,2000)
  assert.deepEqual(bank.ledger.map(e=>e.amount),[1000,-1000,1200,-200,1000])
  assert.ok(bank.ledger.every(e=>Number.isFinite(e.at)))
  assert.equal(bank.ledger.reduce((n,e)=>n+e.amount,0),bank.balance)
  assert.equal(bank.cashOut(next),true)
  assert.equal(bank.cashOut(next),false)
  assert.equal(bank.balance,2990)
})

test('rebuys cost exactly one buy-in and stop at insufficient funds',()=>{
  const bank=new Account()
  const g=bank.start(defaults)
  for(let i=0;i<4;i++){
    g.hero.stack=0;g.ended=true
    assert.equal(bank.next(g),true)
    assert.equal(bank.balance,600-i*200)
    assert.equal(bank.next(g),false)
  }
  g.hero.stack=0;g.ended=true
  assert.equal(bank.next(g),false)
  assert.equal(g.ended,true)
  assert.equal(bank.balance,0)
  assert.equal(g.invested,1000)
  bank.deposit()
  assert.equal(bank.next(g),true)
  assert.equal(bank.balance,800)
})

test('legacy stacks survive upgrades without double counting buy-ins',()=>{
  for(const stake of stakesInfo.keys()){
    const game=new Game({...defaults,stake})
    game.hero.stack+=50
    const bank=new Account(null,game)
    assert.equal(bank.available(game),Math.max(1000,game.buy)+50-game.big)
    const restored=new Account(JSON.parse(JSON.stringify(bank)),game)
    assert.deepEqual(restored.ledger,bank.ledger)
    assert.equal(game.hero.stack,game.buy+50-game.big)
  }
})
test('higher tables draw harder opponents, tournament odds are unchanged',()=>{
  const counts=stakesInfo.map((_,stake)=>{
    const bins=[0,0,0]
    for(let i=0;i<100;i++)bins[skillAt({stake},(i+.5)/100)]++
    return bins
  })
  assert.deepEqual(counts,[[70,25,5],[35,50,15],[15,45,40],[5,25,70],[3,17,80],[1,9,90],[0,5,95],[0,0,100]])
  assert.deepEqual([.2,.5,.7].map(n=>skillAt({tournament:true},n)),[0,1,2])
})

test('paid reveal is optional, one-time, lasts one hand, respects stack and pot caps',()=>{
  for(const tournament of [true,false]){
    const bank=new Account()
    let g=bank.start({...defaults,tournament,bots:2,players:4},null,opening)
    const start=bank.balance
    assert.equal(g.reveal(),false)
    while(!g.ended)g.act('fold')
    const {winner,price}=g.revealOffer
    assert.equal(price,1)
    const before=g.players.map(p=>p.stack),pot=g.pot
    assert.equal(g.reveal(),true)
    assert.equal(g.hero.stack,before[0]-price)
    assert.equal(winner.stack,before[winner.id]+price)
    assert.equal(g.pot,pot)
    assert.equal(g.winningHands.length,0)
    g=Game.restore(JSON.parse(JSON.stringify(g)))
    assert.equal(g.reveal(),false)
    assert.deepEqual(g.revealed,{id:winner.id,price})
    assert.equal(bank.balance,start)
    assert.equal(bank.next(g),true)
    assert.equal(g.revealed,null)
  }
  const g=new Game({...defaults,bots:2,stake:1},opening)
  g.act(250);g.act(500);g.act('fold');g.act('fold')
  assert.equal(g.revealOffer.price,10)
  g.hero.stack=10
  assert.equal(g.revealOffer,null)
  const h=new Game({...defaults,bots:2,stake:1},opening)
  h.act(40);h.act(80);h.act('fold');h.act('fold')
  assert.equal(h.pot,90)
  assert.equal(h.revealOffer.price,3)
  h.deal()
  assert.equal(h.revealed,null)
  const winner=new Game({...defaults,bots:2},opening)
  winner.act('call');winner.act('fold');winner.act('fold')
  assert.equal(winner.revealOffer,null)
  const showdown=new Game({...defaults,bots:2},opening)
  while(!showdown.ended)showdown.act('call')
  assert.equal(showdown.revealOffer,null)
})

test('finished tournaments pay the prize and grant a qualifier exactly once across reloads',()=>{
  let bank=new Account()
  for(const win of [true,false]){
    const g=bank.start({...defaults,tournament:true,players:4,clock:'timer'})
    bank.recordResult(g)
    assert.equal(bank.results.length,win?0:1)
    g.players.forEach(p=>p.stack=(win?p.id===0:p.id===1)?8000:0)
    g.ended=true
    bank.recordResult(g)
    bank.recordResult(g)
    bank=new Account(JSON.parse(JSON.stringify(bank)))
    bank.recordResult(Game.restore(JSON.parse(JSON.stringify(g))))
  }
  assert.equal(bank.results.length,2)
  assert.equal(bank.wins,1)
  assert.deepEqual(bank.results.map(e=>e.win),[false,true])
  assert.equal(bank.results[0].interval,2)
  assert.equal(bank.balance,1300)
  assert.equal(bank.qualifiers,1)
  assert.equal(bank.ledger.length,4)
})

test('the previous offline app cannot overwrite a migrated bank or tournament history',async()=>{
  const handlers={},nodes={},store=new Map()
  const listen=(name,fn)=>handlers[name]=fn
  globalThis.window={addEventListener:listen}
  globalThis.document={addEventListener:listen,querySelector:k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}}
  globalThis.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)??null}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  const game=new Game({...defaults,bots:2,stake:1},opening)
  const old='river-club:session:1',current='river-club:session:3'
  store.set(old,JSON.stringify({config:game.rules,game}))
  await import('./dist/app.js?migrate')
  const first=JSON.parse(store.get(current))
  assert.equal(first.account.balance,0)
  assert.deepEqual(first.game.players,game.players)
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  tap('bank');tap('deposit');tap('credit');tap('close')
  store.set(old,JSON.stringify({config:defaults,game:null}))
  await import('./dist/app.js?after-migration')
  const restored=JSON.parse(store.get(current))
  assert.equal(restored.account.balance,1000)
  assert.equal(restored.account.ledger.length,3)
  assert.deepEqual(restored.game.players,game.players)
  globalThis.setInterval=interval
})

test('cash opponents include both short and deep stacks, only once, for all table sizes',()=>{
 for(let bots=2;bots<=7;bots++)for(let stake=0;stake<stakesInfo.length;stake++){
   const rules={...defaults,bots,stake}
   for(let n=0;n<10;n++){
     const table=cashOpening(rules)
     const g=new Game(rules,table)
     const balances=g.players.map(p=>p.stack+p.round)
     assert.equal(balances[0],g.buy)
     assert.deepEqual(balances.slice(1),table.amounts)
     assert.ok(Math.min(...table.amounts)<g.big*40)
     assert.ok(Math.max(...table.amounts)>g.buy*2)
     assert.ok(table.amounts.every(Number.isInteger))
     assert.equal(g.hero.round,g.big)
     assert.notEqual(g.sb,0)
     assert.equal(g.pot,g.big*(g.bb===0?1.5:2.5))
     while(!g.ended)g.act('call')
     const after=g.players.map(p=>p.stack)
     g.deal()
     assert.deepEqual(g.players.map(p=>p.stack+p.round),after)
     assert.equal(g.pot,1.5*g.big)
     assert.ok(!g.log.some(line=>line.includes('Post')))
   }
   const t=new Game({...rules,tournament:true})
   assert.ok(t.players.every(p=>p.stack+p.round===t.buy))
   assert.equal(t.pot,t.big*1.5)
 }
})
test('live entry counts toward call and permits a check or full raise, no double BB',()=>{
 const g=new Game({...defaults,bots:2},opening)
 assert.equal(g.actor,0)
 assert.equal(g.hero.status,'Post')
 assert.equal(g.limits.call,0)
 assert.equal(g.limits.min,4)
 g.act('call');g.act(8);g.act('fold')
 assert.equal(g.limits.call,6)
 assert.equal(g.limits.min,14)
 const wait=new Game({...defaults,bots:2},{...opening,dealer:1})
 assert.equal(wait.bb,0)
 assert.equal(wait.hero.status,'BB')
 assert.equal(wait.pot,3)
 assert.equal(wait.hero.stack,198)
 assert.equal(wait.log.length,2)
})
test('odds are heads-up only, use the bank once per hand, and never affect pot or stacks',()=>{
 const bank=new Account()
 let g=bank.start({...defaults,bots:2},null,opening)
 assert.equal(bank.unlockOdds(g),false)
 g.act('call');g.act('fold')
 assert.equal(g.headsUp,true)
 assert.equal(g.oddsPrice,1)
 const before=g.players.map(p=>p.stack),pot=g.pot
 assert.equal(bank.unlockOdds(g),true)
 assert.equal(bank.balance,799)
 assert.deepEqual(g.players.map(p=>p.stack),before)
 assert.equal(g.pot,pot)
 g=Game.restore(JSON.parse(JSON.stringify(g)))
 g.act('call');g.act(100)
 assert.equal(g.oddsPrice,0)
 assert.equal(bank.unlockOdds(g),true)
 assert.equal(bank.balance,799)
 g.act('fold')
 assert.equal(bank.unlockOdds(g),false)
 assert.equal(bank.next(g),true)
 assert.equal(g.oddsPaid,0)
 assert.equal(bank.ledger.filter(e=>e.label.startsWith('Odds')).length,1)
 const folded=new Game({...defaults,bots:2},opening)
 folded.act('fold')
 assert.equal(folded.live.length,2)
 assert.equal(bank.unlockOdds(folded),false)
 const t=bank.start({...defaults,players:4,tournament:true})
 t.act('call');t.act('fold');t.act('fold')
 assert.equal(t.headsUp,true)
 assert.equal(bank.unlockOdds(t),true)
 assert.equal(bank.balance,749)
})
test('insufficient funds block a paid guess and price never exceeds a big blind',()=>{
 const g=new Game({...defaults,bots:2},opening)
 g.act(100);g.act('fold')
 const bank=new Account()
 bank.balance=1
 assert.equal(g.oddsPrice,g.big)
 assert.equal(bank.unlockOdds(g),false)
 assert.equal(g.oddsPaid,0)
 assert.equal(bank.balance,1)
})
test('preflop categories respect blockers and stable win estimates',async()=>{
 const hole=[12,25],{groups,unseen}=guesses(hole,[])
 assert.equal(groups.any.pairs.length,1225)
 assert.equal(groups.p12.pairs.length,1)
 assert.equal(groups.pair.pairs.length,73)
 assert.equal(groups.ak.pairs.length,8)
 assert.equal(groups.top,undefined)
 const result=await compare(hole,[],groups.any,unseen)
 assert.equal(result.exact,false)
 assert.equal(result.total,50000)
 assert.ok(result.wins/result.total>.83&&result.wins/result.total<.87)
 assert.deepEqual(await compare(hole,[],groups.any,unseen),result)
})
test('top pairs, overpairs, wheel draws, gutshots and four-flush draws are board aware',()=>{
 const has=(group,a,b)=>group.pairs.some(([i,j])=>i===a&&j===b)
 const {groups}=guesses([8,22],[0,1,29])
 assert.ok(has(groups.top,3,23))
 assert.ok(has(groups.over,10,23))
 assert.ok(has(groups.flushDraw,3,5))
 assert.ok(!has(groups.flushDraw,3,23))
 assert.ok(has(groups.straightDraw,2,10))
 assert.ok(has(groups.straightDraw,10,12))
 assert.ok(!has(groups.straightDraw,2,12))
 assert.equal(guesses([8,22],[0,1,29,31,33]).groups.flushDraw,undefined)
 const turn=guesses([10,11],[0,1,2,3]).groups
 assert.ok(!has(turn.straightDraw,21,22))
 assert.ok(!has(turn.flushDraw,21,22))
})
test('post-flop counts all runouts and excludes no unknown cards or folded holdings',async()=>{
 const t=new Game({...defaults,bots:2},opening)
 t.hero.hole=[12,25];t.board=[0,1,29]
 const evalHand=async()=>{
   const {groups,unseen}=guesses(t.hero.hole,t.board)
   return compare(t.hero.hole,t.board,groups.top,unseen)
 }
 const a=await evalHand()
 assert.equal(a.total,114*990)
 t.players[1].hole=[4,8];t.players[2].hole=[5,7];t.deck.reverse()
 assert.deepEqual(await evalHand(),a)
 const board=[8,9,10,11],hole=[12,13]
 const turn=guesses(hole,board)
 const win=await compare(hole,board,turn.groups.any,turn.unseen)
 assert.equal(win.total,1035*44)
 assert.equal(win.wins,win.total)
 const river=board.concat(12),other=[0,1]
 const all=guesses(other,river)
 const tie=await compare(other,river,all.groups.any,all.unseen)
 assert.equal(tie.ties,990)
 assert.equal(tie.total,990)
 assert.equal(tie.exact,true)
})


test('odds panel only unlocks with consent, supports changing guesses, and reopens at no cost',async()=>{
 const handlers={},nodes={}
 const listen=(key,fn)=>handlers[key]=fn
 const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false},querySelectorAll(){return []}}
 globalThis.document={addEventListener:listen,querySelector:element}
 globalThis.window={addEventListener:listen}
 const interval=globalThis.setInterval
 globalThis.setInterval=()=>0
 let data
 globalThis.localStorage={setItem:(k,v)=>{data=v},getItem:()=>data}
 const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
 const account=new Account(),game=account.start({...defaults,bots:2},null,opening)
 game.act('call');game.act('fold');game.act('call');game.act('call')
 assert.equal(game.actor,0)
 game.hero.hole=[12,25]
 game.board=[0,1,29]
 data=JSON.stringify({config:defaults,account,game})
 await import('./dist/app.js?liveOdds')
 tap('resume')
 assert.match(element('#app').innerHTML,/odds-button/)
 tap('odds')
 assert.match(element('#modal').innerHTML,/Unlock for \$1/)
 tap('close')
 assert.equal(JSON.parse(data).account.balance,800)
 tap('odds');tap('unlock')
 assert.equal(JSON.parse(data).account.balance,799)
 assert.match(element('#modal').innerHTML,/Flush draw/)
 tap('guess-pair')
 assert.match(element('#pair-picker').innerHTML,/guess-p12/)
 tap('guess-p12')
 await new Promise(resolve=>setTimeout(resolve,50))
 assert.match(element('#broadcast').innerHTML,/Pocket AA · 1 combination/)
 assert.match(element('#odds-note').textContent,/Exact/)
 tap('guess-flushDraw')
 await new Promise(resolve=>setTimeout(resolve,60))
 assert.match(element('#broadcast').innerHTML,/Flush draw · 45 combinations/)
 tap('close');tap('odds')
 assert.match(element('#modal').innerHTML,/Unlocked for this hand/)
 assert.equal(JSON.parse(data).account.balance,799)
 tap('close');tap('menu');tap('home')
 const t=new Game({...defaults,players:3,tournament:true})
 t.act('call');t.act('fold');t.act('call');t.act('call')
 data=JSON.stringify({config:defaults,account,game:t})
 await import('./dist/app.js?freeOdds')
 tap('resume');tap('odds')
 assert.match(element('#modal').innerHTML,/Free in tournaments/)
 tap('close');tap('menu');tap('home')
 globalThis.setInterval=interval
})

test('fixed action slots and stale Check protection on cash and tournament tables',async()=>{
  const handlers={},nodes={}
  const listen=(type,fn)=>{handlers[type]=fn}
  globalThis.window={addEventListener:listen}
  globalThis.document={addEventListener:listen,querySelector:k=>nodes[k]??={addEventListener:listen,open:false}}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  let data
  globalThis.localStorage={getItem:()=>data,setItem:(key,value)=>{data=value}}
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const buttons=()=>{
    const bar=nodes['#app'].innerHTML.split('<div class="actions">')[1].split('</div>')[0]
    return [...bar.matchAll(/data-do="([^"]+)"([^>]*)>([^<]+)<\/button>/g)]
      .map(([,action,attrs,label])=>[action,label,attrs.includes('disabled')])
  }
  let i=0
  async function render(g){
    data=JSON.stringify({game:g,account:new Account(),config:g.rules})
    await import('./dist/app.js?slots'+(++i))
    tap('resume')
  }
  try{
    for(const tournament of [false,true]){
      const g=new Game({...defaults,tournament,bots:2,players:3},opening)
      // Play to an unbet flop.
      while(g.board.length===0)g.act('call')
      while(g.actor!==0)g.act('check')
      await render(g)
      assert.deepEqual(buttons(),[['check','Check',false],['call','Call',true],['raise','Raise',false]])
      const before=data
      tap('call');tap('fold')
      assert.equal(data,before)
      tap('check')
      const checked=JSON.parse(data).game
      assert.equal(checked.lastAction.label,'Check')
      assert.equal(checked.players[0].stack,g.hero.stack)
      assert.ok(buttons().every(b=>b[2]))
      handlers.pagehide()

      g.act('check')
      g.act(g.big)
      g.act('call')
      assert.equal(g.actor,0)
      await render(g)
      assert.deepEqual(buttons(),[['fold','Fold',false],['call','Call',false],['raise','Raise',false]])
      tap('check')
      assert.deepEqual(JSON.parse(data).game,JSON.parse(JSON.stringify(g)))
      tap('call')
      assert.equal(JSON.parse(data).game.players[0].stack,g.hero.stack-g.big)
      handlers.pagehide()

      g.hero.stack=g.big
      await render(g)
      assert.deepEqual(buttons(),[['fold','Fold',false],['call','Call',false],['raise','Raise',true]])
      tap('fold')
      assert.equal(JSON.parse(data).game.players[0].fold,true)
      handlers.pagehide()
    }
    const g=runTable()
    g.act(200);g.act('call');g.act('call')
    await render(g)
    assert.deepEqual(buttons(),[['run-1','Once',false],['run-2','Twice',false]])
    const saved=data
    tap('run-3');tap('call');tap('raise')
    assert.equal(data,saved)
    tap('run-1')
    assert.ok(JSON.parse(data).game.ended)
    assert.equal(JSON.parse(data).game.runouts,null)
    handlers.pagehide()
  }finally{globalThis.setInterval=interval}
})

const seriesRules={...defaults,tournament:true,series:true}
function verifyField(g){
  const {remaining,tables}=g.field
  const sizes=tables.map(t=>t.seats.length)
  assert.equal(tables.length,Math.ceil(remaining/8))
  assert.ok(Math.max(...sizes)-Math.min(...sizes)<=1)
  const all=tables.flatMap(t=>t.seats)
  assert.equal(all.length,remaining)
  assert.equal(new Set(all.map(p=>p.uid)).size,remaining)
  assert.equal(new Set(all.map(p=>p.name)).size,remaining)
  assert.equal(all.reduce((n,p)=>n+p.stack,0),g.totalPlayers*g.buy)
  assert.ok(all.every(p=>p.stack>0&&!('hole' in p)))
  if(g.ended)assert.equal(all.find(p=>!p.uid)?.stack??0,g.hero.stack)
}

test('World Series balances next BB to BB, breaks high tables and redraws the final table',()=>{
  let uid=0
  const make=(...sizes)=>sizes.map((n,i)=>({number:i+1,seats:Array.from({length:n},()=>({uid:uid++}))}))
  let tables=make(8,6,7)
  const next=tables[0].seats[0]
  consolidate(tables,21)
  assert.equal(tables[1].seats[0],next)
  assert.deepEqual(tables.map(t=>t.seats.length),[7,7,7])
  tables=make(7,6,3)
  consolidate(tables,16)
  assert.deepEqual(tables.map(t=>[t.number,t.seats.length]),[[1,8],[2,8]])
  tables=make(3,5)
  consolidate(tables,8)
  assert.equal(tables.length,1)
  assert.equal(new Set(tables[0].seats).size,8)
})

test('500-player event plays to one champion with real off-screen deals and a scripted winning hand at the visible table',()=>{
  const account=new Account()
  let g=account.start(seriesRules)
  assert.equal(g.field.remaining,500)
  assert.equal(g.field.tables.length,63)
  assert.equal(g.field.tables.filter(t=>t.seats.length===7).length,4)
  verifyField(g)
  while(!g.finished){
    assert.ok(g.hand<300)
    assert.equal(g.players[g.bb].uid,g.field.tables[g.tableNumber-1].seats[0].uid)
    assert.equal(g.hero.uid,0)
    // Fixture gives the user a royal flush on the visible table only.
    // Every seat calls the largest legal wager. Remote hands play normally.
    assert.ok(!g.ended)
    g.hero.hole=[11,12]
    for(const p of g.players.slice(1))p.hole=[13+p.id*2,14+p.id*2]
    g.deck=[0,1,8,9,10]
    while(!g.ended)g.act(g.limits.raise?g.limits.max:'call')
    verifyField(g)
    if(g.hand===1)assert.equal(g.finished,false)
    g=Game.restore(JSON.parse(JSON.stringify(g)))
    account.recordResult(g)
    if(!g.finished){
      assert.equal(account.belts,0)
      assert.ok(account.next(g))
    }
  }
  assert.equal(g.hero.stack,1000000)
  assert.equal(g.field.remaining,1)
  assert.equal(g.field.place,1)
  assert.equal(account.belts,1)
  assert.equal(account.seriesResults[0].finalTable,true)
  const restored=new Account(JSON.parse(JSON.stringify(account)))
  restored.recordResult(Game.restore(JSON.parse(JSON.stringify(g))))
  assert.equal(restored.belts,1)
  assert.equal(restored.results.length,0)
  assert.equal(restored.balance,100000)
  assert.equal(restored.next(g),false)
})

test('World Series simultaneous busts use opening stacks and do not award a belt',()=>{
  const field={tables:[{number:1,seats:[100,100,200,50,20].map((stack,uid)=>({uid,stack}))}],table:1}
  const players=[0,0,0,470,0].map((stack,uid)=>({uid,stack}))
  finishRound(field,players)
  assert.equal(field.place,3)
  const g=Game.restore({field,players,ended:true,rules:seriesRules,buy:1000,hand:82,reachedFinal:true})
  const a=new Account()
  a.recordResult(g)
  a.recordResult(g)
  assert.equal(a.belts,0)
  assert.equal(a.seriesResults.length,1)
  assert.equal(a.seriesResults[0].place,3)
  assert.equal(a.seriesResults[0].prize,38500)
  assert.equal(a.results.length,0)
})

test('World Series saves reveal transfers, clock, identities and live tables across deals',()=>{
  const g=new Game({...seriesRules,clock:'timer'})
  const winner=g.players[1]
  while(!g.ended)g.act(g.actor===winner.id?'call':'fold')
  assert.ok(g.reveal())
  verifyField(g)
  const all=g.field.tables.flatMap(t=>t.seats)
  assert.equal(winner.stack,all.find(p=>p.uid===winner.uid).stack)
  const saved=Game.restore(JSON.parse(JSON.stringify(g)))
  saved.elapsed=saved.duration*16
  saved.deal()
  assert.equal(saved.hero.stack+saved.hero.paid,g.hero.stack)
  assert.equal(saved.big,30000)
  assert.equal(saved.hand,2)
  assert.equal(saved.level,16)
  assert.ok(!('field' in new Game({...defaults,tournament:true})))
  assert.ok(!('field' in new Game(defaults)))
})

test('World Series lobby, live rankings, save and resume, belt tracking and legacy records',async()=>{
  const nodes={},handlers={}
  const listen=(k,cb)=>handlers[k]=cb
  const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}
  globalThis.window={addEventListener:listen}
  globalThis.document={addEventListener:listen,querySelector:element}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  let data=JSON.stringify({config:defaults,account:{balance:678,results:[{win:true}],ledger:[],offers:true}})
  globalThis.localStorage={getItem:()=>data,setItem:(k,v)=>data=v}
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const app=()=>nodes['#app'].innerHTML,panel=()=>nodes['#modal'].innerHTML
  try{
    await import('./dist/app.js?seriesLobby')
    tap('series')
    assert.match(app(),/500 players/)
    assert.doesNotMatch(app(),/Opponents/)
    tap('belts')
    assert.match(panel(),/0 belts/)
    tap('close');tap('prizes')
    assert.match(panel(),/\$500,000/)
    assert.match(panel(),/#41–50/)
    tap('close')
    assert.match(app(),/1 qualifying chip/)
    assert.match(app(),/1,000 required/)
    tap('pay-chip');tap('new')
    assert.equal(JSON.parse(data).account.qualifiers,0)
    assert.match(app(),/500 left/)
    const initial=JSON.parse(data)
    assert.equal(initial.game.field.tables.length,63)
    tap('standings')
    assert.match(panel(),/Your rank<b>#1/)
    assert.match(panel(),/Table 63/)
    tap('close');tap('menu');tap('home')
    await import('./dist/app.js?seriesReload')
    tap('resume')
    assert.deepEqual(JSON.parse(data).game,initial.game)
    tap('menu');tap('home');tap('tournament')
    assert.match(app(),/Total players/)
    assert.match(app(),/Including you/)
    assert.equal(JSON.parse(data).config.players,8)
    assert.match(app(),/\$800/)
    tap('size32');tap('buy-in+')
    assert.match(app(),/\$6,400/)
    tap('new');tap('close')
    assert.equal(JSON.parse(data).account.qualifiers,0)
    tap('cash')
    assert.match(app(),/Opponents/)
    assert.equal(JSON.parse(data).config.series,false)
    assert.equal(JSON.parse(data).account.balance,678)
    assert.equal(JSON.parse(data).account.results.length,1)
    assert.deepEqual(JSON.parse(data).account.seriesResults,[])
    tap('tournament');tap('new');tap('start')
    assert.match(app(),/32 left/)
    assert.match(app(),/Tournament standings/)
    assert.equal(JSON.parse(data).account.balance,578)
    tap('standings')
    assert.match(panel(),/Average stack 2,000/)
    assert.doesNotMatch(panel(),/World Series/)
    tap('close');tap('menu');tap('home')
    await import('./dist/app.js?multiReload')
    tap('resume')
    assert.equal(JSON.parse(data).game.field.remaining,32)
    assert.equal(JSON.parse(data).account.balance,578)
    tap('menu');tap('home')
  }finally{globalThis.setInterval=interval}
})

const spot={
  hole:[12,25],board:[],big:10,stack:1000,posted:0,position:'Button',behind:2,
  rivals:2,pot:15,current:10,call:10,raise:true,min:20,max:1000,tournament:false,
  remaining:3,effective:1000,inPosition:true,limpers:0,initiative:false,
  raisedBefore:false,raises:0,allInRival:false
}
const flop={...spot,board:[38,18,0],pot:60,call:0,current:0,min:10,rivals:1,inPosition:false}

test('Coach Says opens by position, style, format, blind size and effective stack',()=>{
  assert.equal(recommend(spot).target,30)
  assert.equal(recommend({...spot,tournament:true}).target,23)
  const short={...spot,tournament:true,stack:90,max:90,effective:90}
  assert.equal(recommend(short).target,90)
  assert.equal(recommend({...short,stack:1200,max:1200}).target,90)
  assert.equal(recommend({...spot,big:20,min:40,current:20,call:20,pot:30}).target,60)
  assert.equal(recommend({...spot,hole:[5,13]}).action,'fold')
  const marginal={...spot,hole:[12,19]}
  assert.equal(recommend(marginal).action,'raise')
  assert.equal(recommend(marginal,'patient').action,'fold')
  assert.equal(recommend({...marginal,position:'Early',behind:6,rivals:6}).action,'fold')
  assert.equal(recommend({...spot,hole:[12,13]},'aggressive').action,'raise')
  assert.equal(recommend({...spot,hole:[12,13]}).action,'fold')
  assert.equal(recommend({...spot,hole:[5,13],call:0,posted:10,position:'Big blind'}).action,'check')
})

test('Coach Says selects a dry-flop trap, charges draws, and adjusts multiway',()=>{
  assert.equal(recommend(flop).label,'Check · Slow play')
  assert.equal(recommend(flop,'aggressive').action,'raise')
  assert.equal(recommend({...flop,board:[38,37,0]}).action,'raise')
  assert.equal(recommend({...flop,rivals:3}).action,'raise')
  const draw={...flop,hole:[12,11],board:[0,6,23]}
  assert.equal(recommend(draw,'patient').action,'check')
  assert.match(recommend(draw,'aggressive').reason,/semi-bluff/)
  assert.equal(recommend({...draw,rivals:3},'aggressive').action,'check')
  assert.equal(recommend({...flop,board:[38,18,0,27,28],hole:[12,25]}).action,'raise')
})

test('Coach Says weighs price, honors capped action and splits a board royal flush',()=>{
  const bet={...spot,current:1000,pot:1015,raises:2,rivals:1,call:1000,raise:false,min:1000}
  assert.equal(recommend(bet).action,'call')
  assert.equal(recommend({...bet,hole:[5,13]}).action,'fold')
  const shortBlind={...spot,posted:5,call:1,stack:1,max:6,min:6,pot:11,rivals:1,
    position:'Small blind',tournament:true,raise:false,effective:6,hole:[5,13]}
  assert.equal(recommend(shortBlind).action,'call')
  const capped={...bet,current:20,pot:80,call:20}
  assert.equal(recommend(capped).price,.2)
  assert.equal(recommend(capped).action,'call')
  assert.equal(recommend({...bet,board:[8,9,10,11,12],hole:[19,23]}).equity,.5)
  assert.equal(recommend({...bet,board:[8,9,10,11,12],hole:[19,23]}).action,'call')
})

test('Advice never reads the deck or opposing cards, changes the game, or consumes game randomness',()=>{
  const g=new Game({...defaults,players:3,tournament:true})
  g.act('call');g.act('call');g.act('call')
  while(g.actor!==0)g.act('check')
  const view=g.coachView(),a=recommend(view)
  assert.equal(view.inPosition,true)
  assert.equal(view.position,'Button')
  assert.ok(!('deck' in view||'players' in view||'field' in view))
  const snap=JSON.stringify(g)
  assert.deepEqual(recommend(Game.restore(JSON.parse(snap)).coachView()),a)
  assert.equal(JSON.stringify(g),snap)
  g.deck.reverse()
  for(const p of g.players.slice(1))p.hole=[g.deck.pop(),g.deck.pop()]
  assert.deepEqual(g.coachView(),view)
  const random=Math.random
  try{
    Math.random=()=>assert.fail('game randomness consumed')
    assert.deepEqual(recommend(g.coachView()),a)
  }finally{Math.random=random}
  g.act('check')
  assert.equal(g.coachView(),null)
})

test('Every coaching style always recommends a legal player action throughout real hands',()=>{
  let turns=0
  for(const rules of [{...defaults,bots:2},{...defaults,tournament:true,bots:7},seriesRules]){
    const g=new Game(rules)
    for(let h=0;h<3&&!g.finished;h++){
      if(h)g.deal()
      while(!g.ended){
        if(g.runLimit){g.chooseRuns(1);break}
        const v=g.coachView()
        if(g.actor===0){
          turns++
          for(const style of Object.keys(coaches)){
            const a=recommend(v,style)
            assert.ok(a.label&&a.context&&a.reason&&a.depthNote)
            if(a.action==='raise'){
              assert.ok(v.raise)
              assert.ok(Number.isInteger(a.target)&&a.target>=v.min&&a.target<=v.max)
            }else assert.ok((v.call?['call','fold']:['check']).includes(a.action))
          }
        }else assert.equal(v,null)
        g.act(g.actor!==0&&g.board.length===3&&g.current===0&&g.limits.raise?g.limits.min:'call')
      }
    }
  }
  assert.ok(turns>=12)
})

test('Coach Says defaults on, explains without acting, fills a raise only on request and persists choices',async()=>{
  const handlers={},nodes={}
  const listen=(k,fn)=>handlers[k]=fn
  const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}
  globalThis.document={addEventListener:listen,querySelector:element}
  globalThis.window={addEventListener:listen}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  const g=new Game({...defaults,tournament:true,players:3})
  g.hero.hole=[12,25]
  let data=JSON.stringify({config:g.rules,game:g,account:{balance:890,ledger:[],results:[],offers:true}})
  globalThis.localStorage={getItem:()=>data,setItem:(k,v)=>data=v}
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const app=()=>nodes['#app'].innerHTML,panel=()=>nodes['#modal'].innerHTML
  try{
    await import('./dist/app.js?coach')
    tap('resume')
    assert.match(app(),/Coach Says.*Raise to 46/)
    assert.ok(app().indexOf('data-do="explain"')<app().indexOf('class="actions"'))
    assert.match(app(),/data-price="20"/)
    const initial=JSON.parse(data).game
    tap('explain')
    assert.match(panel(),/AA is a pocket pair/)
    assert.match(panel(),/Stack and blinds/)
    assert.match(panel(),/40[.]0% equity/)
    tap('close');tap('raise')
    assert.equal(element('#amount').textContent,'40')
    tap('suggested')
    assert.equal(element('#amount').textContent,'46')
    tap('close');tap('menu');tap('coach')
    assert.match(panel(),/Choose your coach/)
    tap('style-aggressive');tap('coach-toggle');tap('close')
    assert.doesNotMatch(app(),/coach-tip/)
    assert.equal(JSON.parse(data).account.coachOn,false)
    assert.equal(JSON.parse(data).account.coachStyle,'aggressive')
    assert.deepEqual(JSON.parse(data).game,initial)
    assert.equal(JSON.parse(data).account.balance,890)
    tap('menu');tap('home')
    await import('./dist/app.js?coachReload')
    assert.match(app(),/Coach Says · Off/)
    tap('coach');tap('coach-toggle');tap('close');tap('resume')
    assert.match(app(),/coach-tip/)
    tap('explain')
    assert.match(panel(),/Aggressive/)
    tap('close');tap('call')
    assert.doesNotMatch(app(),/coach-tip/)
    tap('menu');tap('home')
  }finally{globalThis.setInterval=interval}
})

const weakRiver={...flop,board:[12,23,33,3,14],hole:[5,26],skill:2,style:'trickster',
  cap:1000,raises:0,allInRival:false}
test('Bluffs are distinct from value, favor position and draws, and require fold equity',()=>{
  const v=weakRiver
  for(const [style,profile] of Object.entries(styles)){
    for(const skill of [0,1,2]){
      const info={...v,style,skill}
      const expected=profile.bluff[skill]/100*(skill===2?.82:1)
      assert.equal(bluffSpot(info,.15).chance,expected)
      assert.equal(planMove(info,.15,()=>expected-.001).intent,'bluff')
      assert.equal(planMove(info,.15,()=>expected+.001).intent,null)
      assert.equal(planMove(info,.92,()=>0).intent,'value')
    }
  }
  const base=bluffSpot(v,.15).chance
  assert.ok(bluffSpot({...v,inPosition:true},.15).chance>base)
  assert.ok(bluffSpot({...v,rivals:2},.15).chance<base)
  assert.ok(bluffSpot({...v,call:25,current:25},.15).chance<base)
  for(const change of [{rivals:3},{raise:false},{allInRival:true},{raises:2},{cap:10},{hole:[11,24]}]){
    assert.equal(bluffSpot({...v,...change},.15),null)
  }
  const draw={...v,board:[0,6,23],hole:[12,11]}
  assert.equal(planMove(draw,.4,()=>0).intent,'semi')
  const marginal={...v,call:20,current:20,raise:false}
  assert.equal(planMove({...marginal,style:'rock'},.24).move,'fold')
  assert.equal(planMove({...marginal,style:'caller'},.24).move,'call')
})
test('Skill, style and showing preferences persist at regular and moving tournament tables',()=>{
  for(const rules of [defaults,{...defaults,tournament:true},seriesRules]){
    const g=new Game(rules)
    const snapshot=JSON.parse(JSON.stringify(g))
    for(const p of [...snapshot.players,...(snapshot.field?.tables.flatMap(t=>t.seats)??[])]){
      delete p.style;delete p.showmanship
    }
    const restored=Game.restore(snapshot)
    const roster=game=>game.field?game.field.tables.flatMap(t=>t.seats):game.players
    const bots=roster(restored).filter(p=>p.skill!=null)
    assert.ok(new Set(bots.map(p=>p.style)).size>1)
    const profiles=new Map(bots.map(p=>[p.uid??p.id,[p.skill,p.style,p.showmanship]]))
    const next=Game.restore(JSON.parse(JSON.stringify(restored)))
    while(!next.ended)next.act('fold')
    next.deal()
    for(const p of next.players.slice(1)){
      assert.ok(styles[p.style])
      assert.ok([0,1,2].includes(p.showmanship))
      assert.deepEqual([p.skill,p.style,p.showmanship],profiles.get(p.uid??p.id))
    }
  }
})
function riverBot(){
  const g=new Game({...defaults,players:3,tournament:true})
  g.deck=[14,3,12,23,33]
  g.hero.hole=[0,13]
  Object.assign(g.players[1],{hole:[5,26],skill:2,style:'trickster',showmanship:2})
  g.players[2].hole=[10,24]
  g.act('call');g.act('call');g.act('fold')
  while(g.board.length<5)g.act('check')
  assert.equal(g.actor,1)
  return g
}
function withRoll(n,fn){
  const saved=Math.random
  try{Math.random=()=>n;return fn()}finally{Math.random=saved}
}
test('A real bot bluff can be shown only after everyone folds, with no charge or second offer',()=>{
  const g=riverBot()
  withRoll(0,()=>g.bot())
  assert.equal(g.players[1].botBet.intent,'bluff')
  assert.equal(g.players[1].shown,null)
  assert.equal(g.hero.shown,null)
  assert.doesNotMatch(g.log.join(' '),/Bluff/)
  const view=g.coachView()
  assert.ok(!('botBet' in view||'intent' in view||'showmanship' in view))
  const saved=Game.restore(JSON.parse(JSON.stringify(g)))
  const stack=saved.hero.stack
  withRoll(0,()=>saved.act('fold'))
  assert.equal(saved.players[1].shown.tag,'Bluff')
  assert.equal(saved.hero.stack,stack)
  assert.equal(saved.revealOffer,null)
  assert.equal(saved.reveal(),false)
  assert.match(saved.log.join(' '),/Maya shows.*Bluff/)
  const restored=Game.restore(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(restored.players[1].shown,saved.players[1].shown)
  restored.deal()
  assert.ok(restored.players.every(p=>!p.shown&&!p.botBet))
  withRoll(.999,()=>g.act('fold'))
  assert.equal(g.players[1].shown,null)
  assert.ok(g.revealOffer)
  assert.equal(g.reveal(),true)
})
test('Winning bots can show premium value or a semi-bluff and reserved players show less',()=>{
  const winning={hole:[12,25],board:[],bet:{street:0,intent:'value'},won:true}
  assert.equal(volunteer({...winning,showmanship:0},()=>.25),null)
  assert.equal(volunteer({...winning,showmanship:2},()=>.25).tag,'Big hand')
  assert.equal(volunteer({...winning,board:[1,2,3]},()=>0),null)
  const draw={hole:[12,11],board:[0,6,23],won:true,bet:{street:3,intent:'semi'}}
  assert.equal(volunteer(draw,()=>0).tag,'Semi-bluff')
  const fold={hole:[12,25],board:[0,16,34,10,19],foldStreet:3,won:false}
  assert.equal(volunteer(fold,()=>0).tag,'Tough fold')
  assert.equal(volunteer({...fold,publicBest:score([0,13,26,27,40])},()=>0).tag,'Good fold')
})
test('A folded hand can be shown after the actual river without claiming any chips',()=>{
  const g=new Game({...defaults,players:3,tournament:true})
  g.hero.hole=[0,13]
  g.players[1].hole=[11,10]
  g.players[2].hole=[25,38]
  g.deck=[12,16,8,9,26]
  g.act('call');g.act('call');g.act('call')
  g.act('check');g.act(20);g.act('call');g.act('fold')
  assert.equal(g.players[1].foldStreet,3)
  assert.equal(g.players[1].shown,null)
  assert.equal(g.board.length,4)
  withRoll(0,()=>{while(!g.ended)g.act('check')})
  assert.equal(g.players[1].shown.tag,'Missed win')
  assert.equal(g.players[1].won,0)
  assert.equal(g.winningHands.length,1)
  assert.equal(g.winningHands[0].player.id,2)
  assert.match(g.log.join(' '),/Royal flush/)
  assert.equal(g.players.reduce((n,p)=>n+p.stack,0),6000)
})

test('A missed draw or abandoned bluff can be shown without looking at hidden cards',()=>{
  const missed={hole:[11,10],board:[8,9,26,16,30],won:false,foldStreet:5}
  assert.equal(volunteer(missed,()=>0).tag,'Missed')
  assert.equal(volunteer({...missed,foldStreet:3},()=>0).tag,'Draw')
  assert.equal(volunteer({...missed,bet:{intent:'bluff',street:5}},()=>0).tag,'Bluff folded')
})
test('Tap a style symbol for public traits, and see a bluff only after the hand ends',async()=>{
  const handlers={},nodes={}
  const listen=(k,fn)=>handlers[k]=fn
  const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}
  globalThis.document={addEventListener:listen,querySelector:element}
  globalThis.window={addEventListener:listen}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  const g=riverBot()
  withRoll(0,()=>g.bot())
  let data=JSON.stringify({config:g.rules,game:g,account:new Account()})
  globalThis.localStorage={getItem:()=>data,setItem:(k,v)=>data=v}
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const app=()=>nodes['#app'].innerHTML,panel=()=>nodes['#modal'].innerHTML
  try{
    await import('./dist/app.js?personality')
    tap('resume')
    assert.match(app(),/persona trickster/)
    assert.doesNotMatch(app(),/class="card [^"]*little/)
    tap('player-1')
    assert.match(panel(),/Trickster/)
    assert.match(panel(),/27% base/)
    assert.match(panel(),/Showboat/)
    assert.doesNotMatch(panel(),/class="voluntary"|class="card /)
    tap('close')
    withRoll(0,()=>tap('fold'))
    assert.match(app(),/Shown cards/)
    assert.doesNotMatch(app(),/data-do="peek"/)
    assert.equal(app().match(/class="card [^"]*little/g).length,2)
    tap('player-1')
    assert.match(panel(),/class="voluntary"/)
    assert.match(panel(),/Bluffed and took the pot/)
    tap('close');tap('log')
    assert.match(panel(),/Maya shows.*Bluff/)
    tap('close');tap('menu');tap('help')
    for(const {name} of Object.values(styles))assert.ok(panel().includes(name))
    tap('close');tap('menu');tap('home')
  }finally{globalThis.setInterval=interval}
})

test('The lobby retains its running version and only offers reload for a newer active cache',async()=>{
  const handlers={},nodes={},events={}
  const listen=(name,fn)=>handlers[name]=fn
  globalThis.document={addEventListener:listen,querySelector:k=>nodes[k]??={addEventListener:listen}}
  globalThis.window={addEventListener:listen}
  globalThis.localStorage={getItem:()=>null,setItem(){}}
  const interval=globalThis.setInterval
  globalThis.setInterval=()=>0
  let requests=0
  const controller={postMessage:q=>{if(q==='river-club-version')requests++}}
  const workers={controller,addEventListener:(key,fn)=>events[key]=fn,register:async()=>{},ready:Promise.resolve()}
  Object.defineProperty(navigator,'serviceWorker',{value:workers,configurable:true})
  try{
    await import('./dist/app.js?update')
    const lobby=nodes['#app'].innerHTML
    const loaded=Number(lobby.match(/aria-label="Version (\d+)"/)[1])
    const send=n=>events.message({source:controller,data:{riverClubVersion:n}})
    events.controllerchange()
    assert.ok(requests>0)
    send(loaded)
    assert.equal(nodes['#update'].hidden,true)
    send(loaded+1)
    assert.equal(nodes['#update'].hidden,false)
    assert.equal(nodes['#update'].textContent,'Reload for v'+(loaded+1))
    assert.equal(nodes['#app'].innerHTML,lobby)
  }finally{
    delete navigator.serviceWorker
    globalThis.setInterval=interval
  }
})

test('all six tournament fields play to one winner, pay double the buy-ins and keep chips off the bank ledger',()=>{
  assert.deepEqual(tournamentSizes,[4,8,16,32,64,100])
  assert.equal(defaults.players,8)
  for(const players of tournamentSizes){
    const bank=new Account()
    const rules={...defaults,tournament:true,players,buyIn:25,stack:3}
    let g=bank.start(rules)
    assert.equal(g.field?.remaining??g.players.length,players)
    assert.equal(g.buy,5000)
    assert.equal(bank.balance,975)
    assert.equal(bank.cashOut(g),false)
    assert.equal(bank.available(g),975)
    while(!g.finished){
      assert.ok(g.hand<300)
      assert.ok(g.players.length<=8)
      // Keep the local player alive through every table consolidation.
      g.hero.hole=[11,12]
      for(const p of g.players.slice(1))p.hole=[13+p.id*2,14+p.id*2]
      g.deck=[0,1,8,9,10]
      while(!g.ended)g.act(g.limits.raise?g.limits.max:'call')
      if(g.field)verifyField(g)
      g=Game.restore(JSON.parse(JSON.stringify(g)))
      bank.recordResult(g)
      if(!g.finished){
        assert.equal(bank.balance,975)
        assert.equal(bank.qualifiers,0)
        assert.ok(bank.next(g))
      }
    }
    assert.equal(g.hero.stack,players*5000)
    assert.equal(bank.results[0].players,players)
    assert.equal(bank.results[0].prize,players*50)
    assert.equal(bank.balance,975+players*50)
    assert.equal(bank.qualifiers,1)
    assert.equal(bank.belts,0)
    assert.equal(bank.seriesResults.length,0)
  }
})

test('World Series entry spends only the selected currency, cannot reuse a chip, and never cashes out tournament stacks',()=>{
  let bank=new Account()
  const chip={...seriesRules,useChip:true}
  assert.equal(bank.start(chip),null)
  bank.qualifiers=2
  const cash=bank.start(seriesRules)
  assert.equal(bank.balance,0)
  assert.equal(bank.qualifiers,2)
  assert.equal(bank.available(cash),0)
  assert.equal(bank.start(seriesRules,cash),null)
  assert.equal(bank.start({...defaults,tournament:true},cash),null)
  const first=bank.start(chip,cash)
  assert.equal(bank.qualifiers,1)
  assert.equal(first.field.remaining,500)
  const second=bank.start(chip,first)
  bank=new Account(JSON.parse(JSON.stringify(bank)))
  assert.equal(bank.qualifiers,0)
  assert.equal(bank.start(chip,second),null)
  assert.equal(bank.balance,0)
  assert.equal(bank.ledger.length,2)
  second.ended=true
  second.hero.stack=0
  second.field.place=50
  bank.recordResult(second)
  assert.equal(bank.balance,2000)
  assert.equal(bank.seriesResults[0].usedChip,true)
  assert.equal(bank.seriesResults[0].prize,2000)
  assert.equal(bank.qualifiers,0)
  assert.equal(bank.belts,0)
  assert.equal(bank.start(chip,second),null)
})

test('World Series pays exactly the full pool across the top 50 and splits ties across tiers',()=>{
  const amounts=Array.from({length:500},(_,i)=>seriesPrize(i+1))
  assert.equal(amounts.reduce((sum,n)=>sum+n,0),500000)
  assert.equal(seriesPool,500000)
  assert.equal(amounts.filter(Boolean).length,50)
  assert.deepEqual(amounts,[...amounts].sort((a,b)=>b-a))
  assert.equal(seriesPrize(50,2),1000)
  assert.equal(seriesPrize(3,2),38500)
})

test('tournament fees must be valid, affordable and independent of the starting stack',()=>{
  for(const buyIn of buyIns){
    const bank=new Account()
    const g=bank.start({...defaults,tournament:true,buyIn})
    assert.equal(bank.balance,1000-buyIn)
    assert.equal(g.buy,2000)
    assert.equal(g.players.length,8)
  }
  const bank=new Account(),r={...defaults,tournament:true}
  for(const invalid of [{players:9},{players:500},{buyIn:0},{buyIn:-100},{buyIn:NaN}]){
    assert.equal(bank.start({...r,...invalid}),null)
  }
  assert.equal(bank.balance,1000)
  const g=bank.start(defaults,null,opening)
  assert.equal(bank.start({...r,buyIn:1000},g),null)
  assert.ok(!g.cashedOut)
  assert.equal(bank.balance,800)
})

test('old tournament saves can finish without inventing a buy-in or paying twice',()=>{
  const bank=new Account()
  const g=new Game({...defaults,tournament:true,players:3})
  delete g.rules.players
  delete g.rules.buyIn
  g.players.forEach(p=>p.stack=p.id?0:6000)
  g.ended=true
  bank.recordResult(g)
  assert.equal(bank.balance,1000)
  assert.equal(bank.results[0].players,3)
  assert.equal(bank.results[0].prize,0)
  assert.equal(bank.qualifiers,1)
  const entered=bank.start({...seriesRules,useChip:true},g)
  assert.equal(entered.field.remaining,500)
  const restored=new Account(JSON.parse(JSON.stringify(bank)))
  assert.equal(restored.qualifiers,0)
})

test('high-stakes tables enforce bankroll limits and preserve buy-ins, rebuys and cash-outs',()=>{
  for(const [stake,big] of [[4,100],[5,200],[6,500],[7,1000]]){
    const bank=new Account()
    const rules={...defaults,stake,bots:7}
    const buy=100*big
    bank.post('Test funds',2*buy-bank.balance-1)
    assert.equal(bank.start(rules),null)
    assert.equal(bank.balance,2*buy-1)
    bank.post('Test funds',1)
    const g=bank.start(rules)
    assert.equal(g.big,big)
    assert.equal(g.buy,buy)
    assert.equal(g.hero.stack+g.hero.paid,buy)
    assert.equal(bank.balance,buy)
    if(stake===7)assert.ok(g.players.slice(1).every(p=>p.skill===2))
    g.ended=true
    g.hero.stack=0
    assert.ok(bank.next(g))
    assert.equal(bank.balance,0)
    const resumed=Game.restore(JSON.parse(JSON.stringify(g)))
    assert.equal(resumed.big,big)
    assert.equal(resumed.invested,2*buy)
    const remaining=resumed.hero.stack
    assert.ok(bank.cashOut(resumed))
    assert.equal(bank.cashOut(resumed),false)
    assert.equal(bank.balance,remaining)
    assert.deepEqual(bank.ledger.slice(0,3).map(e=>e.amount),[remaining,-buy,-buy])
  }
})

test('transfer codes round-trip active hands, large fields, history and settings without paying twice',async()=>{
  const {encodeSave,decodeSave}=await import('./dist/transfer.js')
  for(const rules of [defaults,{...defaults,tournament:true,players:100},seriesRules]){
    const account=new Account()
    account.deposit()
    const game=account.start(rules)
    account.coachStyle='aggressive'
    game.log.push('You · A♠ K♦')
    const snapshot={account,game,config:rules}
    const code=encodeSave(snapshot)
    const loaded=decodeSave(' '+code+'\n')
    assert.deepEqual(JSON.parse(JSON.stringify(loaded)),JSON.parse(JSON.stringify(snapshot)))
    assert.equal(loaded.account.available(loaded.game),account.available(game))
    assert.equal(loaded.game.big,game.big)
    assert.throws(()=>decodeSave(code.slice(0,-1)))
    assert.throws(()=>decodeSave('bad input'))
    account.balance++
    assert.throws(()=>decodeSave(encodeSave(snapshot)))
    account.balance--
    game.players[1].name='<b>Untrusted</b>'
    assert.throws(()=>decodeSave(encodeSave(snapshot)))
  }
})

test('two independent installs can preview, cancel, restore, resume and undo a transfer',async()=>{
  const key='river-club:session:3',backup='mojos-poker:before-transfer'
  const source=new Map(),target=new Map()
  const account=new Account()
  account.deposit()
  const event=account.start({...defaults,tournament:true})
  event.players.forEach(p=>p.stack=p.id?0:16000)
  event.ended=true
  account.recordResult(event)
  const game=account.start({...defaults,stake:1},event)
  source.set(key,JSON.stringify({config:defaults,account,game}))
  let store=source,fail=false,copied=''
  const nodes={},handlers={}
  const listen=(k,cb)=>handlers[k]=cb
  const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}
  globalThis.window={addEventListener:listen}
  globalThis.document={addEventListener:listen,querySelector:element}
  globalThis.localStorage={getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k),setItem:(k,v)=>{
    if(fail&&k===key)throw Error('Quota exceeded')
    store.set(k,v)
  }}
  const interval=globalThis.setInterval
  const oldClipboard=navigator.clipboard
  navigator.clipboard={writeText:async text=>{copied=text}}
  globalThis.setInterval=()=>0
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const panel=()=>element('#modal').innerHTML
  try{
    await import('./dist/app.js?sourceIcon')
    tap('bank');tap('transfer');tap('copy-save')
    assert.match(copied,/^MOJO1[.]/)
    const original=source.get(key)
    store=target
    await import('./dist/app.js?newIcon')
    const fresh=target.get(key)
    tap('bank');tap('transfer')
    element('#save-code').value='bad code'
    tap('preview-save')
    assert.match(element('#transfer-status').textContent,/Couldn’t read/)
    assert.equal(target.get(key),fresh)
    element('#save-code').value=copied
    tap('preview-save')
    assert.match(panel(),/Incoming save/)
    assert.match(panel(),/1 qualifying chip/)
    tap('cancel-transfer')
    assert.equal(target.get(key),fresh)
    element('#save-code').value=copied
    tap('preview-save')
    fail=true
    tap('restore-save')
    assert.equal(target.get(key),fresh)
    assert.match(element('#restore-error').textContent,/unchanged/)
    assert.equal(target.has(backup),false)
    fail=false
    tap('restore-save')
    assert.deepEqual(JSON.parse(target.get(key)),JSON.parse(original))
    assert.deepEqual(JSON.parse(target.get(backup)),JSON.parse(fresh))
    handlers.pagehide()
    await import('./dist/app.js?newIconReload')
    assert.deepEqual(JSON.parse(target.get(key)),JSON.parse(original))
    tap('resume')
    assert.equal(JSON.parse(target.get(key)).account.balance,account.balance)
    tap('menu');tap('home');tap('bank');tap('transfer');tap('undo-transfer');tap('restore-save')
    assert.deepEqual(JSON.parse(target.get(key)),JSON.parse(fresh))
    assert.equal(source.get(key),original)
  }finally{
    globalThis.setInterval=interval
    navigator.clipboard=oldClipboard
  }
})

function runTable(amounts=[50,200]){
  const game=new Game({...defaults,bots:amounts.length},{dealer:0,amounts})
  game.players[1].style='pressure'
  game.players[2].style='rock'
  return game
}

test('the last caller limits the offer, and running once deals the usual single board',()=>{
  const g=runTable()
  const deck=g.deck.slice()
  g.act(200);g.act('call')
  assert.equal(g.actor,2)
  assert.equal(g.runLimit,null)
  assert.equal(g.chooseRuns(2),false)
  g.act('call')
  assert.equal(g.actor,null)
  assert.equal(g.runLimit,2)
  assert.equal(g.coachView(),null)
  assert.equal(g.headsUp,false)
  const pending=JSON.stringify(g)
  g.bot();g.act('fold')
  for(const invalid of [0,1.5,3,4])assert.equal(g.chooseRuns(invalid),false)
  assert.equal(JSON.stringify(g),pending)
  assert.deepEqual(g.deck,deck)
  assert.deepEqual(g.board,[])
  assert.equal(g.chooseRuns(1),true)
  assert.deepEqual(g.board,[...deck.slice(-3),deck.at(-4),deck.at(-5)])
  assert.ok(g.ended&&g.showdown)
  assert.equal(g.runouts,null)
  assert.equal(g.chooseRuns(2),false)
  assert.equal(g.players.reduce((sum,p)=>sum+p.stack,0),450)
})

test('only players still in the pot negotiate, including a bots-only showdown',()=>{
  const g=runTable()
  g.act(200);g.act('call')
  withRoll(.9,()=>g.act('fold'))
  assert.equal(g.runLimit,4)
  assert.equal(g.hero.stack,150)
  assert.equal(g.pot,102)
  assert.equal(g.chooseRuns(2),true)
  assert.deepEqual(g.runouts.map(r=>r.pots.flat().reduce((sum,a)=>sum+a.amount,0)),[51,51])
  assert.equal(g.players[2].won,0)
  assert.equal(g.players.reduce((sum,p)=>sum+p.stack,0),450)

  const bots=runTable([200,200])
  bots.act('fold');bots.act(200);bots.act('call')
  assert.ok(bots.ended)
  assert.equal(bots.runLimit,null)
  assert.equal(bots.runouts.length,2)
  assert.equal(bots.hero.won,0)
})

test('deep stacks finish betting before three runs share the flop and draw six distinct cards',()=>{
  const g=runTable()
  g.players[2].style='trickster'
  g.act('call');g.act(50);g.act('call');g.act('call')
  const flop=g.board.slice(),deck=g.deck.slice()
  assert.equal(flop.length,3)
  assert.equal(g.runLimit,null)
  assert.equal(g.actor,2)
  g.act(g.limits.max)
  assert.equal(g.actor,0)
  assert.equal(g.runLimit,null)
  withRoll(.1,()=>g.act('call'))
  assert.equal(g.runLimit,3)
  assert.equal(g.chooseRuns(3),true)
  for(const r of g.runouts){
    assert.deepEqual(r.board,[...flop,deck.pop(),deck.pop()])
    assert.deepEqual(r.pots.map(p=>p.reduce((sum,a)=>sum+a.amount,0)),[50,100])
  }
  assert.deepEqual(g.deck,deck)
  g.deal()
  assert.equal(g.runLimit,null)
  assert.equal(g.runouts,null)
  assert.equal(g.sharedCount,0)
})

test('uncontested bets, river all-ins and tournament all-ins have no run choice',()=>{
  const fold=runTable()
  fold.act(200);fold.act('fold');fold.act('fold')
  const river=runTable([200,200])
  for(let i=0;i<9;i++)river.act('call')
  assert.equal(river.board.length,5)
  const tournament=new Game({...defaults,tournament:true,players:4})
  for(const g of [river,tournament]){
    g.act(g.limits.max)
    for(let i=1;i<g.players.length;i++)g.act('call')
    assert.ok(g.showdown)
  }
  for(const g of [fold,river,tournament]){
    assert.ok(g.ended)
    assert.equal(g.runLimit,null)
    assert.equal(g.runouts,null)
  }
})

// Known turn, final seat folded. The deck deals the supplied rivers in order.
function scriptedTurn(paid,hands,board,rivers){
  const g=runTable(paid.slice(1).map(()=>200))
  g.players.forEach((p,i)=>Object.assign(p,{hole:hands[i],paid:paid[i],stack:0,round:0,
    fold:i===paid.length-1,style:i===paid.length-1?'rock':'pressure'}))
  g.board=board
  const used=new Set([...hands.flat(),...board,...rivers])
  g.deck=Array.from({length:52},(_,i)=>i).filter(c=>!used.has(c)).concat(rivers.slice().reverse())
  withRoll(.9,()=>g.advance(0))
  assert.equal(g.runLimit,4)
  assert.ok(g.chooseRuns(rivers.length))
  return g
}

test('four rivers award the main and two side pots independently, refund excess and preserve dead money',()=>{
  // AA, KK, QQ, JJ and folded TT. A blank, then a king, queen and jack.
  const hands=Array.from({length:5},(_,i)=>[12-i,25-i])
  const g=scriptedTurn([5,10,15,18,3],hands,[0,14,31,46],[6,50,49,48])
  assert.equal(g.pot,48)
  assert.deepEqual(g.runouts.map(r=>r.pots.map(p=>p.map(a=>[a.id,a.amount]))),[
    [[[0,6]],[[1,4]],[[2,3]]],
    [[[1,6]],[[1,4]],[[2,3]]],
    [[[2,6]],[[2,4]],[[2,2]]],
    [[[3,5]],[[3,3]],[[3,2]]]
  ])
  assert.deepEqual(g.players.map(p=>p.won),[6,14,18,10,0])
  assert.deepEqual(g.players.map(p=>p.stack),[6,14,18,13,0])
  for(const [i,r] of g.runouts.entries()){
    const [winner]=g.handsForRun(i)
    assert.equal(winner.player.id,i)
    assert.deepEqual(winner.cards,bestFive(hands[i],r.board))
    assert.equal(winner.score,score(winner.cards))
  }
})

test('board ties split each pot clockwise after the odd chip goes to the first run',()=>{
  const hands=Array.from({length:4},(_,i)=>[13+i,26+i])
  const g=scriptedTurn([3,6,6,2],hands,[8,9,10,11],[12,7])
  assert.deepEqual(g.runouts.map(r=>r.pots.map(p=>p.map(a=>[a.id,a.amount]))),[
    [[[1,2],[2,2],[0,2]],[[1,2],[2,1]]],
    [[[1,2],[2,2],[0,1]],[[1,2],[2,1]]]
  ])
  assert.deepEqual(g.players.map(p=>p.stack),[3,8,6,0])
})

test('transfer preserves pending consent and paid boards without redealing or crediting twice',async()=>{
  const {encodeSave,decodeSave}=await import('./dist/transfer.js')
  const account=new Account(),config={...defaults,bots:2}
  const game=account.start(config,null,{dealer:0,amounts:[50,200]})
  game.players[1].style='pressure';game.players[2].style='trickster'
  game.act(200);game.act('call')
  withRoll(.9,()=>game.act('call'))
  const pending=decodeSave(encodeSave({game,config,account}))
  assert.equal(pending.game.runLimit,4)
  assert.ok(pending.game.chooseRuns(4))
  const loaded=decodeSave(encodeSave(pending))
  assert.deepEqual(loaded.game.runouts,pending.game.runouts)
  assert.equal(loaded.game.chooseRuns(4),false)
  assert.equal(loaded.account.balance,account.balance)
  assert.ok(loaded.account.cashOut(loaded.game))
  assert.equal(loaded.account.balance,account.balance+pending.game.hero.won)
  const runs=pending.game.runouts
  runs[1].board[0]=runs[0].board[0]
  assert.throws(()=>decodeSave(encodeSave(pending)))
})

test('cash runouts reveal only new streets, then show winners, then the summary',async t=>{
  const handlers={},nodes={},timers=new Map()
  const listen=(k,fn)=>handlers[k]=fn
  const element=k=>nodes[k]??={addEventListener:listen,showModal(){this.open=true},close(){this.open=false}}
  const tap=action=>handlers.click({detail:1,target:{closest:()=>({dataset:{do:action}})}})
  const step=()=>{
    assert.equal(timers.size,1)
    const [[fn,delay]]=timers
    assert.ok(delay>0)
    timers.delete(fn)
    fn()
  }
  let data
  const {document,window,localStorage}=globalThis
  t.after(()=>Object.assign(globalThis,{document,window,localStorage}))
  globalThis.document={addEventListener:listen,querySelector:element}
  globalThis.window={addEventListener:listen}
  globalThis.localStorage={getItem:()=>data,setItem:(key,value)=>data=value}
  t.mock.method(globalThis,'setInterval',()=>0)
  t.mock.method(globalThis,'setTimeout',(fn,delay)=>{timers.set(fn,delay);return fn})
  t.mock.method(globalThis,'clearTimeout',fn=>timers.delete(fn))
  const felt=()=>element('.table').innerHTML
  const board=()=>felt().split('<div class="board')[1].split('</div>')[0]
  const modal=element('#modal')
  for(const shared of [0,3,4]){
    const game=runTable([200,200])
    for(let i=0;i<(shared===4?6:shared===3?3:0);i++)game.act('call')
    game.act(game.limits.max);game.act('call');game.act('call')
    assert.equal(game.board.length,shared)
    data=JSON.stringify({game,account:new Account(),config:game.rules})
    await import('./dist/app.js?playback'+shared)
    tap('resume');tap('run-2')
    assert.match(felt(),/Run it <em>2<\/em> times/)
    const settled=data
    assert.equal(JSON.parse(settled).game.runouts.length,2)
    tap('deal');tap('log')
    handlers.pagehide()
    assert.equal(timers.size,0)
    handlers.pageshow()
    for(let i=0;i<2;i++){
      for(const count of [shared,...[3,4,5].filter(n=>n>shared)]){
        step()
        assert.equal(element('.run-number').textContent,'Run '+(i+1)+' of 2')
        assert.equal((board().match(/class="card /g)??[]).length,count)
        assert.equal(felt().match(/class="card [^"]*little/g).length,4)
        assert.doesNotMatch(felt(),/winner-label|class="card used|class="seat [^"]*won/)
        assert.ok(!modal.open)
      }
      step()
      assert.match(felt(),/winner-label/)
      assert.equal(felt().match(/class="card used/g).length,5)
      assert.ok(!modal.open)
    }
    step()
    assert.ok(modal.open)
    assert.equal(modal.innerHTML.match(/class="run-result"/g).length,2)
    tap('replay-runs')
    assert.ok(!modal.open)
    step()
    tap('skip-runs')
    assert.ok(modal.open)
    assert.equal(timers.size,0)
    assert.equal(data,settled)
    tap('close')
  }
})
