import {score,describe} from './rank.js'

// No table or deck reference. Every trial draws from a new information set.
export function equity({hole,board,rivals,skill},quick=false){
  const known=hole.concat(board)
  const pool=Array.from({length:52},(_,i)=>i).filter(c=>!known.includes(c))
  let wins=0
  if(!quick&&skill===2&&board.length===5&&rivals===1){
    const mine=score(known)
    for(let i=0;i<44;i++)for(let j=i+1;j<45;j++){
      const opp=score([...board,pool[i],pool[j]])
      wins+=mine>opp?1:mine===opp?.5:0
    }
    return wins/990
  }
  const trials=(quick?[4,10,24]:[36,240,1800])[skill],missing=5-board.length
  for(let k=0;k<trials;k++){
    for(let a=0;a<missing+2*rivals;a++){
      const j=a+Math.floor(Math.random()*(pool.length-a))
      ;[pool[a],pool[j]]=[pool[j],pool[a]]
    }
    const community=board.concat(pool.slice(0,missing)),mine=score(community.concat(hole))
    let ties=1
    for(let i=0;i<rivals;i++){
      const pos=missing+2*i
      const opp=score([...community,pool[pos],pool[pos+1]])
      if(opp>mine){ties=0;break}
      if(opp===mine)ties++
    }
    if(ties)wins+=1/ties
  }
  return wins/trials
}

// Each style can appear at any skill level. Rates are percentages per
// eligible weak-hand opportunity, before board and betting adjustments.
export const styles={
  rock:{name:'Rock',bluff:[2,3,4],loose:-.045,edge:.05,attack:.60,size:.90,
    note:'Folds marginal hands and usually bets for value.'},
  caller:{name:'Calling station',bluff:[3,4,5],loose:.085,edge:.06,attack:.48,size:.80,
    note:'Calls light, rarely raises and is hard to bluff.'},
  balanced:{name:'Balanced',bluff:[7,10,13],loose:0,edge:0,attack:.72,size:1,
    note:'Mixes value bets with occasional bluffs and draw bets.'},
  pressure:{name:'Aggressor',bluff:[12,17,22],loose:.025,edge:-.035,attack:.87,size:1.15,
    note:'Bets bigger, raises thinner for value and puts draws to work.'},
  trickster:{name:'Trickster',bluff:[15,21,27],loose:.01,edge:.01,attack:.68,size:1,
    note:'Attacks weakness, bluffs often and sometimes checks a monster.'}
}
// Decide once when betting closes. No cards or outcomes inform the offer.
export function requestedRuns(style){
  if(style==='pressure'||style==='trickster')return Math.random()<.5?3:4
  return 2
}

export const showTypes=['Reserved','Selective','Showboat']
const keys=Object.keys(styles)
export function assignTraits(players){
  let previous
  for(const p of players){
    if(p.skill==null)continue
    // Give a new table at least two styles when it has two or more bots.
    if(!styles[p.style]){
      const pool=keys.filter(k=>k!==previous)
      p.style=pool[Math.floor(Math.random()*pool.length)]
    }
    previous=p.style
    p.showmanship??=Math.floor(Math.random()*showTypes.length)
  }
}

const runs=[4111,...Array.from({length:9},(_,i)=>31<<i)]
function bits(n){
  let size=0
  for(;n;n&=n-1)size++
  return size
}
function drawing(hole,board){
  if(board.length!==3&&board.length!==4)return false
  const cards=hole.concat(board)
  if(hole.some(c=>cards.filter(x=>Math.floor(x/13)===Math.floor(c/13)).length===4))return true
  const mask=list=>list.reduce((m,c)=>m|(1<<c%13),0)
  const all=mask(cards),shared=mask(board)
  return runs.some(s=>bits(all&s)===4&&(s&all&~shared))
}

// Do not treat every bet as a chance to bluff. A bluff has to be able
// to force a fold, and a second raise or a very short stack rules it out.
export function bluffSpot(v,strength){
  const {raise,call,rivals,pot,max,current,board,hole,skill}=v
  if(!raise||rivals>2||v.allInRival||v.raises>=2||call>pot*.55||
    Math.min(max,v.cap??max)-current<(pot+call)*.38)return null
  const pre=!board.length,pair=hole[0]%13===hole[1]%13
  const category=score(hole.concat(board))>>20
  if(category>=2||pair||(!pre&&category===1&&
    hole.some(c=>c%13===Math.max(...board.map(x=>x%13)))))return null
  const draw=drawing(hole,board)
  if(!draw&&strength>=1/(rivals+1))return null
  let chance=(styles[v.style]??styles.balanced).bluff[skill]/100
  if(pre)chance*=.45
  if(rivals===2)chance*=[.55,.44,.32][skill]
  if(call&&(!pre||current>v.big))chance*=[.68,.5,.34][skill]
  if(v.inPosition)chance*=[1.05,1.2,1.35][skill]
  if(draw)chance*=[1.2,1.45,1.7][skill]
  if(skill===2&&!pre){
    // An ace of the relevant suit blocks the nut flush on three-suit boards.
    const blocker=hole.some(c=>c%13===12&&board.filter(b=>Math.floor(b/13)===Math.floor(c/13)).length===3)
    if(blocker)chance*=1.4
    if(!draw&&!v.inPosition&&!blocker)chance*=.82
  }
  return {chance:Math.min(.6,chance),intent:draw?'semi':'bluff'}
}

export function planMove(info,strength,random=Math.random){
  const {skill,rivals,call,pot,current,min,max,raise}=info
  const style=styles[info.style]??styles.balanced
  const price=call/Math.max(pot+call,1),fair=1/(rivals+1)
  const value=strength>fair+(current?.17:.1)+style.edge
  let intent=null
  if(raise&&value){
    const trap=info.style==='trickster'&&!call&&rivals===1&&info.board.length===3&&strength>.87
    if(random()<(trap?.29:style.attack))intent='value'
  }else if(raise){
    const spot=bluffSpot(info,strength)
    if(spot&&random()<spot.chance)intent=spot.intent
  }
  if(intent){
    const size=Math.floor((pot+call)*style.size*[.35,.5,.67,.8][Math.floor(random()*4)])
    const target=Math.min(info.cap??max,current+size)
    return {move:Math.min(max,Math.max(min,target)),intent}
  }
  // Equity samples random hands. A bettor generally has a stronger
  // range than that, especially after a raise or a large river bet.
  const pressure=info.board.length||current>info.big
  const caution=pressure?Math.min(1,price*4)*([.025,.055,.08][skill]+
    (info.raises>=2?.04:0)+(info.board.length===5?.025:0)):0
  const margin=info.style==='caller'?caution*.45:caution
  const fold=call&&strength+[.09,.03,0][skill]+style.loose<price+margin
  return {move:fold?'fold':'call',intent:null}
}

export function decide(info,quick=false){
  const strength=equity(info,quick)+(2*Math.random()-1)*[.21,.08,0][info.skill]
  return planMove(info,strength)
}
export function choose(info,quick=false){
  return decide(info,quick).move
}

// Called once, after settlement. No opponent cards, undealt community
// cards, or private information about who folded what enter this decision.
export function volunteer({hole,board,showmanship,bet,foldStreet,won,publicBest},random=Math.random){
  const {tag,reason,chance}=showReason(hole,board,bet,foldStreet,won,publicBest)??{}
  if(!chance||random()>=Math.min(.9,chance*[.45,1,1.65][showmanship??1]))return null
  return {tag,reason}
}
function showReason(hole,board,bet,foldStreet,won,publicBest){
  const premium=hole[0]%13===hole[1]%13&&hole[0]%13>=10
  const final=score(hole.concat(board))
  const strong=(final>>20)>=3&&(final>>20)>(score(board)>>20)
  if(won){
    // A walk or a checked-down street isn't a successful bluff.
    if(!bet||bet.street!==board.length)return null
    if(bet.intent==='bluff')return {tag:'Bluff',reason:'Bluffed and took the pot without a showdown.',chance:.62}
    if(bet.intent==='semi')return {tag:'Semi-bluff',reason:'Bet a draw and won without needing to hit it.',chance:.49}
    if(strong||premium)return {tag:'Big hand',reason:'Showed a big hand after everyone folded.',chance:.42}
    return {tag:'Shown',reason:'Volunteered both cards after winning.',chance:.14}
  }
  if(foldStreet==null)return null
  const street=({0:'before the flop',3:'on the flop',4:'on the turn',5:'on the river'})[foldStreet]
  const then=board.slice(0,foldStreet)
  const atFold=score(hole.concat(then))
  const made=(atFold>>20)>(score(then)>>20)
  const overpair=hole[0]%13===hole[1]%13&&foldStreet>0&&then.every(c=>c%13<hole[0]%13)
  const tough=premium||overpair||made&&(atFold>>20)>=2
  const start='Folded '+street+'. '
  const hand=describe(final).toLowerCase()
  const beaten=publicBest&&final<publicBest
  const winning=beaten?describe(publicBest).toLowerCase():''
  if(board.length>foldStreet&&strong&&(foldStreet>=3||premium)&&(final>>20)>(atFold>>20)){
    if(publicBest&&final>publicBest)
      return {tag:'Missed win',reason:start+'Would have made '+hand+' and beaten every hand at showdown.',chance:.49}
    if(beaten)return {tag:'Good fold',reason:start+'Even making '+hand+' would have lost to '+winning+'.',chance:.47}
    return {tag:'Too late',reason:start+'Would have made '+hand+' on the later cards.',chance:.39}
  }
  if(tough&&beaten)
    return {tag:'Good fold',reason:start+'The winning hand at showdown was stronger ('+winning+').',chance:.47}
  if(tough)return {tag:'Tough fold',reason:start+'Let a strong holding go.',chance:.31}
  if(bet?.intent==='bluff')
    return {tag:'Bluff folded',reason:start+'Gave up after trying a bluff.',chance:.31}
  if(drawing(hole,then)&&!made)
    return {tag:'Draw',reason:start+'Chose to let a straight or flush draw go.',chance:.17}
  if(foldStreet===5&&drawing(hole,board.slice(0,4))&&(final>>20)<2)
    return {tag:'Missed',reason:'Gave up a draw that missed on the river.',chance:.22}
  if(foldStreet>=3&&made&&(atFold>>20)===1)
    return {tag:'Folded',reason:start+'Let a pair go.',chance:foldStreet===5?.18:.09}
  return null
}
