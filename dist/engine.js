import {createField,finishRound,capacity,fieldSize} from './series.js'
import {choose,decide,assignTraits,volunteer,requestedRuns} from './opponent.js'
import {score,describe,face,bestFive} from './rank.js'

export const money = n => n.toLocaleString('en-US')
export const levels = [20,30,50,80,120,200,300,500,800,1200,2000,3000,5000,8000,12000,20000]
const seriesLevels = [...levels,30000,50000,80000,120000,200000,300000,500000,800000,1200000]
// Cumulative probabilities for Easy and Medium. The rest are Hard.
export const stakesInfo = [
  {name:'Starter',big:2,required:200,easy:.70,medium:.95},
  {name:'Club',big:10,required:2000,easy:.35,medium:.85},
  {name:'Pro',big:20,required:5000,easy:.15,medium:.60},
  {name:'Elite',big:50,required:10000,easy:.05,medium:.30},
  {name:'High Roller',big:100,required:20000,easy:.03,medium:.20},
  {name:'VIP',big:200,required:40000,easy:.01,medium:.10},
  {name:'Masters',big:500,required:100000,easy:0,medium:.05},
  {name:'Legend',big:1000,required:200000,easy:0,medium:0}
]
export const stakes=stakesInfo.map(tier=>tier.big)
export function skillAt(rules,roll=Math.random()){
  if(rules.tournament)return Math.floor(roll*3)
  const tier=stakesInfo[rules.stake]
  return roll<tier.easy?0:roll<tier.medium?1:2
}
export const stacks = [1000,2000,3000,5000]
export const intervals = {hands:[5,10,20], timer:[2,5,10]}
export const defaults = {tournament:false, series:false, players:8, buyIn:50, useChip:false, bots:4, stake:0, stack:1, clock:'hands', pace:0}
export const names = ['You','Maya','Leo','Ivy','Kai','Zoe','Max','Sam']
const sum = (arr,fn)=>arr.reduce((total,v)=>total+fn(v),0)
function shuffled() {
  const cards=Array.from({length:52},(_,i)=>i)
  const pool=new Uint32Array(1)
  for(let i=51;i>0;i--) {
    const range=i+1
    do crypto.getRandomValues(pool); while(pool[0]>=Math.floor(4294967296/range)*range)
    const j=pool[0]%range
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
  return cards
}

// Simulate sitting down at an established table. Seat balances are in
// whole chips, sampled once before the deal and independent of bot skill.
export function cashOpening(rules){
  const n=rules.bots, bb=stakes[rules.stake]
  const roll=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1))
  const amounts=[roll(12*bb,39*bb),roll(205*bb,320*bb)]
  while(amounts.length<n){
    const x=Math.random()
    amounts.push(x<.23?roll(18*bb,74*bb):x<.78?roll(75*bb,142*bb):roll(143*bb,255*bb))
  }
  for(let i=n-1;i>0;i--){
    const j=roll(0,i)
    ;[amounts[i],amounts[j]]=[amounts[j],amounts[i]]
  }
  // Seat 0 never joins as the small blind. Dealer n-1 puts seat 0 in the BB.
  return {dealer:roll(0,n-1),amounts}
}
export function revealPrice(pot,big){
  return Math.min(big,Math.max(1,Math.ceil(pot*3/100)))
}

export class Game {
  constructor(rules,opening=null) {
    this.rules={...rules}
    this.buy=rules.tournament?stacks[rules.stack]:100*stakes[rules.stake]
    this.invested=this.buy
    const start=rules.tournament?null:(opening??cashOpening(rules))
    const bots=rules.tournament?rules.players-1:rules.bots
    if(rules.tournament&&(rules.series||rules.players>capacity))this.field=createField(this.buy,this.totalPlayers)
    else this.players=names.slice(0,bots+1).map((name,id)=>({
      id,name,stack:id&&start?start.amounts[id-1]:this.buy,skill:id?skillAt(rules):null
    }))
    if(!this.field)assignTraits(this.players)
    this.hand=0
    this.level=0
    this.elapsed=0
    this.dealer=start?.dealer??(bots-2)
    this.deal()
  }
  static restore(data){
    const game=Object.assign(Object.create(Game.prototype),data)
    if(!game.virtual){
      // Migrate existing saves once. Permanent identities survive a redraw.
      if(game.field?.tables){
        const seats=game.field.tables.flatMap(t=>t.seats)
        assignTraits(seats)
        for(const p of game.players){
          const saved=seats.find(q=>q.uid===p.uid)
          if(saved?.style){p.style=saved.style;p.showmanship=saved.showmanship}
        }
      }
      assignTraits(game.players)
    }
    return game
  }
  get totalPlayers(){
    if(!this.rules.tournament)return this.players.length
    return this.rules.series?fieldSize:this.rules.players??this.players.length
  }
  get duration() {return intervals[this.rules.clock][this.rules.pace]*(this.rules.clock==='timer'?60000:1)}
  get timed() {return this.rules.tournament && this.rules.clock==='timer'}
  get levels(){return this.field||this.rules.series?seriesLevels:levels}
  get big(){return this.rules.tournament?this.levels[this.level]:stakes[this.rules.stake]}
  get pot(){return sum(this.players,p=>p.paid)}
  get hero(){return this.players[0]}
  get live(){return this.players.filter(p=>p.hole.length&&!p.fold)}
  get active(){return this.live.filter(p=>p.stack>0)}
  get finished(){return this.ended&&this.rules.tournament&&(!this.hero.stack||(this.field?this.field.remaining===1:this.players.filter(p=>p.stack>0).length===1))}
  get street(){return this.ended?(this.showdown?'Showdown':'Hand over'):['Pre-flop','','','Flop','Turn','River'][this.board.length]}
  get acting(){return this.players[this.actor]}
  get headsUp(){
    return !this.runLimit&&!this.ended&&!this.cashedOut&&!this.hero.fold&&this.hero.hole.length===2&&this.live.length===2
  }
  get oddsPrice(){
    return this.rules.tournament||this.oddsPaid?0:revealPrice(this.pot,this.big)
  }
  get revealOffer(){
    if(!this.ended||this.showdown||this.revealed||this.finished||this.cashedOut)return null
    const winner=this.live[0]
    if(!winner?.id||!winner.won||winner.shown)return null
    // Price is based on the awarded pot, after unmatched chips are returned.
    const price=revealPrice(this.pot,this.big)
    if(this.hero.stack<=price)return null
    return {winner,price}
  }
  reveal(){
    const offer=this.revealOffer
    if(!offer)return false
    const {winner,price}=offer
    this.hero.stack-=price
    winner.stack+=price
    // The next seating has already been drawn. The two players may
    // now be at different tables, so transfer by permanent identity.
    if(this.field)for(const t of this.field.tables)for(const p of t.seats){
      if(p.uid===0)p.stack=this.hero.stack
      if(p.uid===winner.uid)p.stack=winner.stack
    }
    this.revealed={id:winner.id,price}
    this.log.push('You paid '+winner.name+' '+money(price)+' to show · '+winner.hole.map(face).join(' '))
    return true
  }
  get winningHands(){return this.handsForRun(0)}
  handsForRun(index){
    if(!this.ended||!this.showdown)return []
    const run=this.runouts?.[index],board=run?.board??this.board
    const awards=run?.pots.flat()
    return this.live.map(player=>({
      player,amount:run?sum(awards,a=>a.id===player.id?a.amount:0):player.won
    })).filter(w=>w.amount>0).sort((a,b)=>b.amount-a.amount).map(w=>({
      ...w,cards:bestFive(w.player.hole,board),score:score(w.player.hole.concat(board))
    }))
  }
  get limits(){
    const p=this.acting
    const call=Math.min(this.current-p.round,p.stack)
    const max=p.round+p.stack
    const min=Math.min(max,this.current+this.increment)
    const raise=max>this.current&&(p.faced<0||this.current-p.faced>=this.increment)&&
      this.active.some(q=>q!==p&&q.round+q.stack>this.current)
    return {call,min,max,raise,current:this.current}
  }
  next(i,options){
    return (options.find(p=>p.id>i)||options[0]).id
  }
  deal(){
    if(this.finished||this.hand&&!this.ended)return
    const r=this.rules
    if(this.field){
      const {table,tables}=this.field
      this.tableNumber=table
      this.reachedFinal=tables.length===1
      const seats=tables[table-1].seats
      const start=seats.findIndex(p=>!p.uid),n=seats.length
      this.players=seats.map((_,id)=>({...seats[(start+id)%n],id}))
      this.dealer=(2*n-start-(n===2?1:2))%n
    }
    if(r.tournament&&!this.virtual)this.level=Math.min(this.levels.length-1,Math.floor((this.timed?this.elapsed:this.hand)/this.duration))
    this.hand++
    this.board=[]
    this.runLimit=null
    this.runouts=null
    this.sharedCount=0
    this.deck=shuffled()
    this.log=this.field?[this.field.note,`Table ${this.tableNumber} · ${this.field.remaining} players left`].filter(Boolean):[]
    this.lastAction=null
    this.preflopRaiser=null
    this.streetRaises=0
    this.revealed=null
    this.oddsPaid=0
    this.result=''
    this.ended=false
    this.showdown=false
    for(const p of this.players){
      if(!p.stack&&!r.tournament){
        p.stack=this.buy
        if(!p.id)this.invested+=this.buy
        this.log.push(p.name+' · Rebuy '+money(this.buy))
      }
      Object.assign(p,{shown:null,botBet:null,foldStreet:null,round:0,paid:0,faced:-1,fold:false,won:0,status:p.stack?'':'Out',
        hole:p.stack?[this.deck.pop(),this.deck.pop()]:[]})
    }
    if(!this.field&&this.hand>1)this.dealer=this.next(this.dealer,this.live)
    // On the transition to heads-up the previous BB must not post twice.
    if(!this.field&&this.live.length===2&&this.live.some(p=>p.id===this.bb))this.dealer=this.bb
    this.sb=this.live.length===2?this.dealer:this.next(this.dealer,this.live)
    this.bb=this.next(this.sb,this.live)
    this.current=this.increment=this.big
    this.pay(this.sb,this.big/2,'SB')
    this.pay(this.bb,this.big,'BB')
    // A live entry blind counts toward calling, but does not count as having
    // acted, change the minimum raise, or move the first action away from UTG.
    if(!r.tournament&&this.hand===1&&this.bb!==0){
      this.pay(0,this.big-this.hero.round,'Post')
    }
    this.advance(this.bb)
  }
  pay(i,amount,label){
    const p=this.players[i]
    const cost=Math.min(p.stack,amount)
    p.round+=cost;p.paid+=cost;p.stack-=cost
    p.status=p.stack?label:'All in'
    if(label!=='SB'&&label!=='BB'&&label!=='Post'){
      // Capture the amount actually added before the next street clears round totals.
      this.lastAction={id:i,label,amount:cost,total:p.round,allIn:!p.stack}
    }
    this.log.push(p.name+' · '+label+(cost?' '+money(label==='Raise to'?p.round:cost):'')+(!p.stack?' (all in)':''))
  }
  decision(){
    const l=this.limits,p=this.acting
    const others=this.live.filter(q=>q!==p)
    const order=q=>(q.id-this.dealer-1+this.players.length)%this.players.length
    // Only the acting seat's cards and public information leave the dealer.
    return {...l,hole:[...p.hole],board:[...this.board],skill:p.skill,
      style:p.style,big:this.big,raises:this.streetRaises??Number(this.current>(this.board.length?0:this.big)),
      inPosition:others.every(q=>!q.stack||order(q)<order(p)),
      allInRival:others.some(q=>!q.stack),cap:Math.max(...others.map(q=>q.stack+q.round)),
      rivals:others.length,pot:sum(this.players,q=>Math.min(p.paid+l.call,q.paid))}
  }
  coachView(){
    if(this.ended||this.actor!==0||this.cashedOut)return null
    const h=this.hero,others=this.live.filter(p=>p.id!==0)
    const order=p=>(p.id-this.dealer-1+this.players.length)%this.players.length
    const dealt=this.players.filter(p=>p.hole.length)
    const seats=dealt.length
    const seat=dealt.filter(p=>order(p)<order(h)).length
    const behind=others.filter(p=>p.stack>0&&p.faced<0).length
    const position=this.bb===0?'Big blind':this.sb===0?(this.dealer===0?'Button / SB':'Small blind'):
      this.dealer===0?'Button':seat===seats-2?'Cutoff':seat<=2?'Early':'Middle'
    // Only the same public state a seated player sees, plus their own cards.
    const {skill,style,cap,...info}=this.decision()
    return {...info,stack:h.stack,posted:h.round,position,behind,
      tournament:this.rules.tournament,series:!!this.rules.series,remaining:this.field?.remaining??seats,
      effective:Math.min(info.max,cap),
      limpers:others.filter(p=>p.round===this.big&&p.faced>=0).length,
      initiative:this.preflopRaiser===0,raisedBefore:this.preflopRaiser!=null
    }
  }
  bot(){
    if(this.ended||!this.actor)return
    const {move,intent}=decide(this.decision())
    if(intent)this.acting.botBet={intent,street:this.board.length}
    this.act(move)
  }
  act(move){
    if(this.ended||this.runLimit)return
    const {call,min,max,raise}=this.limits
    const i=this.actor
    if(move==='check'&&call!==0)return
    if(move==='fold'){
      this.acting.fold=true
      this.acting.foldStreet=this.board.length
      this.pay(i,0,'Fold')
    }else if(move==='call'||move==='check'){
      this.pay(i,call,call?'Call':'Check')
    }else{
      if(!Number.isInteger(move)||!raise||move<min||move>max)throw Error('Invalid bet')
      this.pay(i,move-this.acting.round,this.current?'Raise to':'Bet')
      this.increment=Math.max(this.increment,move-this.current)
      if(!this.board.length)this.preflopRaiser=i
      this.streetRaises=(this.streetRaises??0)+1
      this.current=move
    }
    this.acting.faced=this.current
    this.advance(i)
  }
  advance(last){
    for(;;){
      if(this.live.length===1)return this.settle()
      const active=this.active
      if(active.length===1){
        this.current=Math.max(...this.live.map(p=>p.round))
        if(active[0].round<this.current){this.actor=active[0].id;return}
      }else if(active.length>1){
        const need=active.filter(p=>p.faced<0||p.round<this.current)
        if(need.length){this.actor=this.next(last,need);return}
      }
      if(this.board.length===5)return this.settle()
      // With two stacks still able to bet, side-pot action must continue.
      // A lone stack facing a call has already been given its turn above.
      if(!this.rules.tournament&&active.length<=1){
        this.returnUncalled()
        this.actor=null
        const requests=this.live.filter(p=>p.id).map(p=>{
          const count=requestedRuns(p.style)
          this.log.push(p.name+' · Requests '+count+' runs')
          return count
        })
        this.runLimit=Math.min(...requests)
        if(this.hero.fold)this.chooseRuns(this.runLimit)
        return
      }
      this.dealStreet(this.board)
      this.log.push(this.street+' · '+this.board.map(face).join(' '))
      this.streetRaises=0
      this.current=0; this.increment=this.big
      last=this.dealer
      for(const p of this.players){
        p.round=0;p.faced=-1
        if(!p.fold&&p.stack)p.status=''
      }
    }
  }
  dealStreet(board){
    board.push(...this.deck.splice(board.length?-1:-3))
  }
  chooseRuns(count){
    if(!this.runLimit||this.ended||this.cashedOut||!Number.isInteger(count)||count<1||count>this.runLimit)return false
    this.runLimit=null
    this.sharedCount=this.board.length
    this.log.push(count===1?'Run it once':'Run it '+count+' times')
    const boards=Array.from({length:count},()=>{
      const board=this.board.slice()
      while(board.length<5)this.dealStreet(board)
      return board
    })
    this.board=boards[0]
    if(count===1)this.log.push('Board · '+this.board.map(face).join(' '))
    this.settle(boards)
    return true
  }
  returnUncalled(){
    const [first,second]=[...this.players].sort((a,b)=>b.paid-a.paid)
    const excess=first.paid-second.paid
    if(excess>0){
      first.stack+=excess
      first.paid-=excess
      first.round=Math.max(0,first.round-excess)
      this.log.push(first.name+' · Returned '+money(excess))
    }
  }
  sidePots(){
    const pots=[]
    let floor=0
    for(const level of [...new Set(this.players.map(p=>p.paid))].filter(Boolean).sort((a,b)=>a-b)){
      const contributors=this.players.filter(p=>p.paid>=level)
      const chips=contributors.length*(level-floor)
      floor=level
      const eligible=contributors.filter(p=>!p.fold)
      // A folded contribution adds dead money, not a new eligibility tier.
      const prior=pots.at(-1)
      if(prior&&prior.eligible.length===eligible.length)prior.chips+=chips
      else pots.push({chips,eligible})
    }
    return pots
  }
  voluntaryShows(){
    if(!this.ended)return
    const publicBest=this.showdown?Math.max(...this.live.map(p=>p.score)):null
    for(const p of this.players){
      if(!p.id||p.hole.length!==2||(!p.fold&&this.showdown))continue
      p.shown=volunteer({hole:p.hole,board:this.board,showmanship:p.showmanship,
        bet:p.botBet,foldStreet:p.foldStreet,won:p.won>0,publicBest})
      if(p.shown){
        const hand=describe(score([...p.hole,...this.board]))
        this.log.push(p.name+' shows '+p.hole.map(face).join(' ')+' · '+p.shown.tag+' · '+hand+' · '+p.shown.reason)
      }
    }
  }
  settle(boards){
    // For an all-in offer, the pot was already corrected before the choice.
    if(!boards){
      this.returnUncalled()
      boards=[this.board]
    }
    this.ended=true
    this.showdown=this.live.length>1
    const pots=this.sidePots()
    const order=p=>(p.id-this.dealer-1+this.players.length)%this.players.length
    const share=(chips,n,i)=>Math.floor(chips/n)+Number(i<chips%n)
    this.runouts=boards.length>1?[]:null
    boards.forEach((board,index)=>{
      if(this.runouts)this.log.push('Run '+(index+1)+' · '+board.map(face).join(' '))
      const scores=[]
      if(this.showdown)for(const p of this.live){
        scores[p.id]=score(p.hole.concat(board))
        if(!index)p.score=scores[p.id]
        this.log.push(p.name+' · '+p.hole.map(face).join(' ')+' · '+describe(scores[p.id]))
      }
      const payouts=pots.map(({chips,eligible},potIndex)=>{
        // Divide each pot across boards first, then split that share among
        // its winners. Odd chips go to earlier boards, then left of dealer.
        const portion=share(chips,boards.length,index)
        const best=Math.max(...eligible.map(p=>scores[p.id]))
        const winners=this.showdown?eligible.filter(p=>scores[p.id]===best):this.live
        return winners.sort((a,b)=>order(a)-order(b)).map((p,i)=>{
          const amount=share(portion,winners.length,i)
          p.stack+=amount
          p.won+=amount
          if(this.runouts&&amount)this.log.push((potIndex?'Side pot '+potIndex:'Main pot')+' · '+p.name+' +'+money(amount))
          return {id:p.id,amount}
        }).filter(a=>a.amount)
      })
      if(this.runouts)this.runouts.push({board,pots:payouts})
    })
    const winners=this.live.filter(p=>p.won)
    for(const p of winners)this.log.push(p.name+' · Won '+money(p.won))
    if(!this.virtual&&!this.runouts)this.voluntaryShows()
    const first=winners[0]
    this.result=this.runouts?boards.length+' runs · '+money(this.pot):winners.length>1?'Split pot · '+money(this.pot):
      (first.id?first.name+' wins ':'You win ')+money(first.won)+(this.showdown?' · '+describe(first.score):'')
    if(this.field){
      finishRound(this.field,this.players,seats=>simulateTable(seats,this.level))
      const count=this.field.tables.length
      this.log.push(this.field.remaining+' left · '+count+(count===1?' table':' tables'))
      if(this.field.note)this.log.push(this.field.note)
    }
  }
}

// Off-screen tables use the same betting, blind and showdown rules.
// They use smaller odds samples to keep the whole field playable on mobile.
export function simulateTable(seats,level){
  const table=Game.restore({
    virtual:true,rules:{tournament:true,series:true,clock:'hands',pace:0},
    level,hand:0,dealer:seats.length-(seats.length===2?1:2),
    players:seats.map((p,id)=>({...p,id}))
  })
  table.deal()
  while(!table.ended)table.act(choose(table.decision(),true))
  return table.players
}
