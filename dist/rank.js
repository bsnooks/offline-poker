export const suits=['♠','♥','♦','♣']
export const ranks=['2','3','4','5','6','7','8','9','10','J','Q','K','A']
export const face=c=>ranks[c%13]+suits[Math.floor(c/13)]
const categories=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush']
const high=m=>33-Math.clz32(m)
const top=(m,n)=>{
  let v=0
  while(n--){
    v*=16
    if(m){const r=high(m);v+=r;m^=1<<(r-2)}
  }
  return v
}
const straight=m=>{
  const t=m&(m>>1)&(m>>2), runs=t&(t>>2)
  return runs?high(runs)+4:(m&4111)===4111?5:0
}
// Category followed by up to five comparison ranks, including kickers.
export function score(cards){
  let seen=0,pairs=0,triples=0,quads=0
  const masks=[0,0,0,0],counts=[0,0,0,0]
  for(const card of cards){
    const b=1<<(card%13),s=Math.floor(card/13)
    quads|=triples&b;triples|=pairs&b;pairs|=seen&b;seen|=b
    masks[s]|=b;counts[s]++
  }
  for(let i=0;i<4;i++)if(counts[i]>=5){
    const v=straight(masks[i])
    return v?(8<<20)+v:(5<<20)+top(masks[i],5)
  }
  if(quads)return (7<<20)+high(quads)*16+top(seen^quads,1)
  if(triples&&pairs&(pairs-1))return (6<<20)+high(triples)*16+high(pairs^(1<<(high(triples)-2)))
  const run=straight(seen)
  if(run)return (4<<20)+run
  if(triples)return (3<<20)+high(triples)*256+top(seen^triples,2)
  if(pairs&(pairs-1)){
    const best=top(pairs,2)
    return (2<<20)+best*16+top(seen^(1<<((best>>4)-2))^(1<<((best&15)-2)),1)
  }
  if(pairs)return (1<<20)+high(pairs)*4096+top(seen^pairs,3)
  return top(seen,5)
}
export const describe=v=>v===(8<<20)+14?'Royal flush':v>>20?categories[v>>20]:ranks[(v>>16)-2]+' high'

// At showdown, enumerate all 21 selections. Discard hole cards first so
// interchangeable ranks use the board when it already makes the same hand.
export function bestFive(hole,board){
  const seven=hole.concat(board)
  if(hole.length!==2||board.length!==5)throw Error('Incomplete showdown')
  let winner,best=-1
  for(let i=0;i<6;i++)for(let j=i+1;j<7;j++){
    const five=seven.filter((_,k)=>k!==i&&k!==j)
    const value=score(five)
    if(value>best){best=value;winner=five}
  }
  const wheel=best===(4<<20)+5||best===(8<<20)+5
  const rank=c=>wheel&&c%13===12?-1:c%13
  const frequency=Array(13).fill(0)
  for(const c of winner)frequency[c%13]++
  return winner.sort((a,b)=>frequency[b%13]-frequency[a%13]||rank(b)-rank(a))
}
