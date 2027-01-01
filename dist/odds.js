import {score,ranks} from './rank.js'

// Every combination is weighted equally within the chosen guess. Only the
// player's two cards and the public board are removed from the 52-card deck.
const sequences=[4111,...Array.from({length:9},(_,i)=>31<<i)]
const counts=mask=>{
  let n=0
  for(;mask;mask&=mask-1)n++
  return n
}
const rankMask=cards=>cards.reduce((m,c)=>m|(1<<(c%13)),0)
const suitCount=(cards,suit)=>cards.reduce((n,c)=>n+Number(Math.floor(c/13)===suit),0)
const pairName=i=>'Pocket '+ranks[i]+ranks[i]
export function guesses(hole,board){
  const known=new Set(hole.concat(board))
  const unseen=Array.from({length:52},(_,i)=>i).filter(c=>!known.has(c))
  const pre=!board.length,draws=board.length===3||board.length===4
  const boardRanks=rankMask(board), high=31-Math.clz32(boardRanks)
  const boardSuits=[0,1,2,3].map(s=>suitCount(board,s))
  const groups={}
  function add(id,label,detail){
    groups[id]={id,label,detail,pairs:[]}
  }
  add('any','Any hand','Any two unseen cards.')
  add('pair','Pocket pair','Two hole cards of the same rank.')
  if(pre){
    add('big','Big pair','A pocket pair of jacks or higher.')
    add('ace','Suited ace','An ace with another card of the same suit.')
    add('broad','Broadway','Two different ranks, both ten or higher.')
    add('suited','Suited connectors','Consecutive ranks of the same suit, including A–2.')
    add('ak','Ace-king','Ace and king, suited or offsuit.')
  }else{
    add('top','Top pair','One pair made by matching the highest board card.')
    add('over','Overpair','A pocket pair higher than every board card.')
    if(draws){
      add('straightDraw','Straight draw','One rank short of a straight, using a hole card. Includes gutshots.')
      add('flushDraw','Flush draw','Four of a suit including a hole card, without a made flush or better.')
    }
    add('two','Two pair','Exactly two pair as their best hand.')
    add('trips','Three of a kind','Exactly three of a kind, including sets.')
    add('straight','Straight','A made straight as their best hand.')
    add('flush','Flush','A made flush as their best hand.')
    add('full','Full house +','A full house, four of a kind or a straight flush.')
    add('air','High card','No pair or better. May still have a draw.')
  }
  for(let r=12;r>=0;r--)add('p'+r,pairName(r),'Two '+ranks[r]+' cards in the hole.')
  for(let i=0;i<unseen.length;i++)for(let j=i+1;j<unseen.length;j++){
    const cards=[unseen[i],unseen[j]]
    const a=cards[0]%13,b=cards[1]%13,s1=Math.floor(cards[0]/13),s2=Math.floor(cards[1]/13)
    const put=id=>groups[id].pairs.push(cards)
    put('any')
    if(a===b){put('pair');put('p'+a)}
    if(pre){
      if(a===b&&a>=9)put('big')
      if(s1===s2&&(a===12||b===12))put('ace')
      if(a!==b&&Math.min(a,b)>=8)put('broad')
      if(s1===s2&&[1,12].includes(Math.abs(a-b)))put('suited')
      if(a+b===23)put('ak')
      continue
    }
    const category=score(board.concat(cards))>>20
    if(category===1&&(a===high||b===high)&&a!==b)put('top')
    if(a===b&&a>high)put('over')
    if(category===0)put('air')
    if(category>=2)put(['two','trips','straight','flush','full'][Math.min(category,6)-2])
    if(draws){
      const all=boardRanks|(1<<a)|(1<<b)
      if(category<4&&sequences.some(seq=>counts(seq&all)===4&&(seq&all&~boardRanks)))put('straightDraw')
      if(category<5&&(boardSuits[s1]+1+Number(s1===s2)===4||boardSuits[s2]+1+Number(s1===s2)===4))put('flushDraw')
    }
  }
  return {groups,unseen}
}

// Preflop there are billions of possible outcomes. Sample without replacement
// within each deal, using a stable stream so reopening the panel doesn't move the odds.
function simulations(hole,pairs,tally){
  let state=17+hole[0]*52+hole[1]
  const random=n=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return Math.floor(n*state/4294967296)
  }
  const samples=50000
  for(let i=0;i<samples;i++){
    const pair=pairs[random(pairs.length)],community=[]
    while(community.length<5){
      const card=random(52)
      if(!pair.includes(card)&&!hole.includes(card)&&!community.includes(card))community.push(card)
    }
    tally(score(community.concat(hole)),score(community.concat(pair)))
  }
}

export async function compare(hole,board,guess,unseen,stillOpen=()=>true){
  const {pairs}=guess
  if(!pairs.length)return null
  let wins=0,losses=0,ties=0
  function tally(hero,theirs){
    if(hero>theirs)wins++
    else if(hero<theirs)losses++
    else ties++
  }
  if(!board.length)simulations(hole,pairs,tally)
  else {
    // Every board completion has the same weight for a fixed opponent hand.
    // Score our hand once per board and skip blocked combinations.
    function run(a,b){
      const community=board.slice()
      if(a!==undefined)community.push(a)
      if(b!==undefined)community.push(b)
      const mine=score(community.concat(hole))
      for(const pair of pairs){
        if(pair[0]===a||pair[0]===b||pair[1]===a||pair[1]===b)continue
        tally(mine,score(community.concat(pair)))
      }
    }
    if(board.length===5)run()
    else if(board.length===4)for(const card of unseen)run(card)
    else if(board.length===3){
      let work=0
      for(let i=0;i<unseen.length;i++)for(let j=i+1;j<unseen.length;j++){
        run(unseen[i],unseen[j])
        work+=pairs.length
        if(work>=70000){
          await new Promise(resolve=>setTimeout(resolve,0))
          if(!stillOpen())return null
          work=0
        }
      }
    }
  }
  return {wins,losses,ties,total:wins+losses+ties,exact:board.length>0}
}
