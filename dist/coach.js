import {ranks,score,describe} from './rank.js'

export const coaches={
  balanced:{name:'Balanced',bio:'Mixes value bets, pot control and selective bluffs.',width:0,margin:.025,value:.66},
  patient:{name:'Patient',bio:'Plays fewer starting hands and waits for a clearer edge.',width:-1,margin:.055,value:.72},
  aggressive:{name:'Aggressive',bio:'Opens wider in position and bets more strong draws.',width:1,margin:.01,value:.61}
}
const fmt=n=>n.toLocaleString('en-US')
const rank=c=>c%13+2
const suit=c=>Math.floor(c/13)
const straights=[4111,...Array.from({length:9},(_,i)=>31<<i)]
const maskOf=cards=>cards.reduce((m,c)=>m|1<<(c%13),0)
function count(m){
  let n=0
  for(;m;m&=m-1)n++
  return n
}

// Nested opening groups, ordered from premium to late-position steals.
// Suited connectors and small pairs benefit most from deeper stacks.
function starting(a,b){
  const high=Math.max(rank(a),rank(b)),low=Math.min(rank(a),rank(b))
  const suited=suit(a)===suit(b),pair=high===low,gap=high-low
  const name=ranks[high-2]+ranks[low-2]+(pair?'':suited?'s':'o')
  let tier=6
  if(pair)tier=high>=12?0:high>=10?1:high>=7?2:high>=5?3:4
  else if(high===14&&low===13)tier=0
  else if(high===14&&(low>=12||suited&&low>=10)||suited&&high===13&&low===12)tier=1
  else if(high===14&&low===11||high===13&&low===12||suited&&low>=10)tier=2
  else if(suited&&high===14||low>=10&&high>=12||suited&&gap===1&&high>=8)tier=3
  else if(high===14&&low>=7||suited&&(high===13||low>=7&&gap<=3||gap===1&&high>=5)||low>=9&&gap<=4)tier=4
  else if(high===14||high===13&&low>=7||suited&&(high>=11||gap<=2)||gap===1&&high>=7)tier=5
  return {tier,name,high,low,pair,suited}
}

function texture(hole,board){
  const cards=hole.concat(board),mask=maskOf(cards),shared=maskOf(board)
  const value=score(cards),category=value>>20
  const suits=[0,1,2,3].map(s=>board.filter(c=>suit(c)===s).length)
  const wet=Math.max(...suits)>=2||straights.some(s=>count(shared&s)>=3)
  const ends=new Set()
  if(board.length<5&&category<4)for(const s of straights){
    if(count(mask&s)===4&&(s&mask&~shared))ends.add(s&~mask)
  }
  const flush=board.length<5&&category<5&&hole.some(c=>
    suits[suit(c)]+hole.filter(x=>suit(x)===suit(c)).length===4)
  const draw=flush&&ends.size?'straight and flush draws':flush?'a flush draw':
    ends.size>=2?'a two-way straight draw':ends.size?'an inside straight draw':''
  const top=Math.max(...board.map(rank))
  const topPair=category===1&&hole.some(c=>rank(c)===top)&&count(shared)===board.length
  const overpair=category===1&&rank(hole[0])===rank(hole[1])&&rank(hole[0])>top
  return {category,wet,draw,strongDraw:flush||ends.size>=2,topPair,overpair,
    name:overpair?'Overpair':topPair?'Top pair':describe(value)}
}

// An illustrative range model, not a read of anyone's cards. Give one
// opponent more strong holdings after a bet. The rest are sampled broadly.
function rangeWeight(v,a,b){
  if(!v.board.length){
    if(v.current<=v.big)return 1
    const group=starting(a,b).tier
    return (v.raises>1||v.current>=12*v.big?[1,.38,.11,.046,.02,.009,.004]:
      [1,.95,.8,.6,.32,.15,.045])[group]
  }
  if(!v.call)return v.raisedBefore&&!v.initiative?[1,1,.9,.75,.55,.35,.18][starting(a,b).tier]:1
  const category=(score([...v.board,a,b])>>20)-(score(v.board)>>20)
  const big=v.raises>1||v.call>v.pot*.42
  if(category>=2)return 1
  if(category===1)return big?.38:.73
  return v.board.length===5?(big?.065:.12):(big?.15:.27)
}
function estimate(v){
  const known=v.hole.concat(v.board)
  const pool=Array.from({length:52},(_,i)=>i).filter(c=>!known.includes(c))
  // A stable stream keeps a decision identical after closing the explanation
  // or restoring the hand. It never consumes randomness from the game.
  let seed=known.reduce((s,c)=>Math.imul(s,53)+c,91)>>>0
  let total=0,wins=0
  const missing=5-v.board.length
  if(!missing&&v.rivals===1){
    const mine=score(known)
    for(let i=0;i<pool.length;i++)for(let j=0;j<i;j++){
      const w=rangeWeight(v,pool[i],pool[j])
      const other=score([...v.board,pool[i],pool[j]])
      total+=w
      wins+=w*(mine>other?1:mine===other?.5:0)
    }
  }else{
    const trials=v.board.length?2600:6500
    for(let t=0;t<trials;t++){
      for(let i=0;i<missing+2*v.rivals;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        const j=i+Math.floor(seed/4294967296*(pool.length-i))
        ;[pool[i],pool[j]]=[pool[j],pool[i]]
      }
      const w=rangeWeight(v,pool[0],pool[1])
      const board=v.board.concat(pool.slice(2*v.rivals,2*v.rivals+missing))
      const mine=score(board.concat(v.hole))
      let split=1
      for(let i=0;i<2*v.rivals;i+=2){
        const other=score([...board,pool[i],pool[i+1]])
        if(other>mine){split=0;break}
        if(other===mine)split++
      }
      total+=w
      if(split)wins+=w/split
    }
  }
  return wins/total
}

export function recommend(v,style='balanced'){
  if(!v)return null
  const coach=coaches[style]??coaches.balanced
  const {big,call,pot,stack,current,max,min,position,rivals}=v
  const pre=!v.board.length,raised=pre&&current>big
  const depth=v.effective/big,short=v.tournament&&depth<=10
  const headsUp=rivals===1,river=v.board.length===5
  const price=call/(pot+call)
  const equity=pre&&!raised&&v.raise?null:estimate(v)
  const risk=v.tournament&&call>=stack*.5&&v.remaining>2 ? .025 : 0
  const buffer=coach.margin+risk+(rivals>1?.02:0)+(v.inPosition||river||call===stack?0:.02)
  const format=v.series?'World Series':v.tournament?'Tournament':'Cash'
  const unit=n=>(n/big<.01&&n>0?'under 0.01':fmt(Math.round(100*n/big)/100))+' BB'
  const context=`${format} · ${position} · ${rivals} ${headsUp?'opponent':'opponents'}`
  const depthNote=`Blinds ${fmt(big/2)} / ${fmt(big)}. You have ${fmt(stack)} (${unit(stack)}) behind. The effective stack this street is ${unit(v.effective)}, including bets already in. `+
    (short?'With ten big blinds or less in play, a small raise can leave little room to maneuver.':
      risk?'Calling risks at least half your remaining tournament chips.':
      v.tournament?'Rising blinds make winning chips before the next level valuable.':
      'Cash blinds stay fixed, so you can wait for profitable spots.')
  const result=(action,label,reason,target=null)=>({action,label,reason,target,context,depthNote,
    equity,price,call,pot,style:coach.name})
  const check=(why,slow=false)=>result('check',slow?'Check · Slow play':'Check',why)
  const pass=why=>call?result('fold','Fold',why):check(why)
  const match=why=>call?result('call',call===stack?'Call all in · '+fmt(call):'Call '+fmt(call),why):check(why)
  function raise(amount,why){
    // Avoid recommending chips that every opponent would have to return.
    const target=Math.min(max,Math.max(min,Math.min(v.effective,Math.round(amount))))
    const label=target===max?'All in · '+fmt(max):(current?'Raise to ':'Bet ')+fmt(target)
    return result('raise',label,why+' '+(current?'Raise to '+fmt(target)+' total':'Bet '+fmt(target))+
      ' using Raise. That adds '+fmt(target-v.posted)+' chips.',target)
  }

  if(pre){
    const {tier,name,pair,suited,high,low}=starting(...v.hole)
    const late=v.behind<=2,blind=position==='Big blind'
    const quality=pair?'a pocket pair':suited?'suited':'offsuit'
    const intro=`${name} is ${quality}. `
    if(!raised){
      if(!v.raise){
        if(!call)return check(intro+'There is nothing more to pay.')
        if(equity>=price)return match(intro+'No one can raise again. Your estimated share covers the price of seeing the remaining cards.')
        return pass(intro+'Even with no more betting, this hand falls short of the price.')
      }
      const base=v.behind>=6?2:v.behind>=3?3:v.behind===2?4:5
      const limit=Math.max(1,Math.min(5,base+coach.width-(v.limpers?1:0)))
      const pushable=pair||high===14&&(suited||low>=9||late)||tier<=2||late&&tier<=4
      if(short&&pushable&&(tier<=limit||pair||depth<=6)){
        return raise(max,intro+'Put the effective stack in play while you can still win the blinds uncontested. A smaller bet would leave little room to play the flop.')
      }
      if(tier<=limit&&(!short||pushable)&&(!blind||tier<=2)){
        const size=(v.tournament?(depth<=25?2:2.3):3)+v.limpers
        const sizing=size*big<=v.effective&&size*big>=min?
          ` Aim for ${unit(size*big)}${v.limpers?' including an extra blind per caller':''}.`:''
        return raise(size*big,intro+(v.limpers?'Size up over the callers to thin the field and build value.':
          tier<=1?'Build the pot while weaker hands can still call.':
          late?'Few players are left to act, so you can open a wider range and attack the blinds.':
          'This clears the tighter opening range with several players still to act.')+sizing)
      }
      if(!call)return check(intro+'Take a free flop. Raising here builds a bigger pot with little extra value.')
      if(v.limpers&&depth>=30&&price<.24&&(pair||suited&&tier<=4))
        return match(intro+'The callers give you a low price. There are enough chips behind to get paid if you connect strongly.')
      return pass(intro+(v.limpers?'Several opponents may see the flop. You need a hand that can make strong value against them.':
        'This falls outside the opening range for your position and stack. Save the chips for a stronger start.'))
    }
    const bigPair=pair&&high>=13
    const reraise=bigPair||tier===0&&(v.raises<2||depth<=25)||
      v.raises===1&&current<=5*big&&(pair&&high>=11||coach.width>0&&tier<=1)
    if(v.raise&&reraise){
      const size=current*(v.inPosition?3:3.6)
      return raise(short||size>=v.effective*.48?max:size,intro+'Re-raise for value against the opening range. Make weaker hands pay to see the flop.')
    }
    if(bigPair)return match(intro+'This premium pair can continue even against heavy action.')
    if(!v.raise&&equity>=price+buffer)
      return match(intro+'Betting is closed. Your estimated share of the pot clears the price of calling.')
    if(v.raise&&short&&tier<=2&&equity>price+buffer+.07)
      return raise(max,intro+'You have a strong short-stack hand. A raise puts pressure on the opener and may win the pot immediately.')
    if(equity<price+buffer&&!(pair&&depth>=30&&call<=v.effective*.05&&v.raises===1))
      return pass(intro+'The raise represents stronger hands. Your estimated share leaves too little margin at this price.')
    if(!pair&&((tier>=5&&call>=2*big&&!blind)||(tier>=4&&v.raises>1&&call>2*big)))
      return pass(intro+'A stronger kicker can cost you a large pot even if you make a pair. Avoid chasing this raise.')
    if(tier>=4&&call>=stack*.35&&equity<price+.10)
      return pass(intro+'Too much of your stack is at risk for a marginal hand against a large bet.')
    return match(intro+(pair&&call<=v.effective*.05?'The small call relative to the stacks leaves room for a payoff if you flop a set.':
      blind?'Your posted blind reduces the price. Defend without reopening the betting.':
      'You have enough estimated equity to continue. Raising would tend to keep stronger hands in.'))
  }

  const hand=texture(v.hole,v.board)
  const {category,wet,draw,strongDraw,topPair,overpair}=hand
  const intro=hand.name+(draw?' with '+draw:'')+'. '
  const connected=category>=2||topPair||overpair
  const share=coach.value+(headsUp?0:.045)
  const after=pot+call
  const betSize=fraction=>{
    const target=current+after*fraction
    return target>=v.effective*.74?Math.min(max,v.effective):target
  }
  if(river&&score(v.board)===(8<<20)+14){
    const why='The board itself is a royal flush. Every remaining player has the same best five cards.'
    return match(why+(call?' Call to claim your share of the pot.':' Check and take your share.'))
  }
  if(call){
    if(v.raise&&equity>=share+.11&&connected&&(category>=2||headsUp&&v.raises<2)){
      return raise(betSize(wet?.75:.58),intro+(wet&&!river?
        'Raise while draws can still pay. A straight or flush card could change the lead or stop the action.':
        'You are well ahead of many hands that can call a raise. Build the pot for value.'))
    }
    if(v.raise&&headsUp&&strongDraw&&coach.width>0&&v.raises===1&&equity>.44&&v.effective-current>after)
      return raise(betSize(.6),intro+'A semi-bluff can win now, and you still have strong ways to improve when called.')
    if(equity<price+buffer&&!(equity>=price&&(call===stack||river&&equity>=.5)))
      return pass(intro+(equity<price?'Your estimated share falls short of the price of a call.':
        'Your edge over the price is too small to rely on against this betting range.')+
        (!headsUp?' Be more selective with several players contesting the pot.':''))
    return match(intro+(draw?'The price gives you room to continue with this draw.':
      'Your estimated share justifies continuing.')+
      (v.raise?' Raising risks pushing out weaker hands and keeping stronger ones.':' There is no legal re-raise here.'))
  }
  if(!v.raise)return check(intro+'No further betting is available. Take the free action.')
  if(v.board.length===3&&headsUp&&!v.inPosition&&!wet&&category>=3&&equity>.87&&
    coach.width<=0&&v.effective>2*pot)
    return check(intro+'There are few immediate draws on this flop. Check first to invite a bluff or let a weaker hand catch up. If they check back, look to bet the turn.',true)
  if(equity>=share&&connected){
    const fraction=river?.67:wet?.7:.36
    return raise(betSize(fraction),intro+(river?'Value bet while weaker hands still have a chance to pay you.':
      wet?'Charge drawing hands now. A free card could cost you the lead.':
      'A smaller value bet keeps weaker pairs in on a board with few draws.'))
  }
  if(headsUp&&!v.allInRival&&v.effective>pot*.75){
    if(strongDraw&&(coach.width>0||coach.width===0&&(v.inPosition||v.initiative)))
      return raise(betSize(.5),intro+'Bet as a semi-bluff. Your opponent may fold now, and you have several ways to improve if called.')
    if(!wet&&!river&&v.initiative&&v.inPosition&&coach.width>=0&&category===0)
      return raise(betSize(.33),intro+'You raised before the flop. A small continuation bet on this dry board can fold out missed hands without risking a large bet.')
    if(coach.width>0&&v.inPosition&&v.board.length===3&&!wet&&category===0&&equity>.22)
      return raise(betSize(.33),intro+'With one opponent checking to you on a dry flop, a small bluff can win the pot now.')
  }
  return check(intro+(!headsUp?'Several players are still in. A bet has to get through all of them, so keep the pot small.':
    draw?'Take the chance to improve without investing more chips.':
    river?'There is little value in betting. A check can get you to showdown without paying more.':
    'Control the pot. A bet risks getting action mostly from stronger hands.'))
}
