import {Account} from './account.js'
import {Game,defaults,stakes,stacks,intervals} from './engine.js'
import {fieldSize,buyIns,tournamentSizes} from './series.js'
import {coaches} from './coach.js'

const prefix='MOJO1.'
const whole=n=>Number.isSafeInteger(n)&&n>=0
function check(ok){
  if(!ok)throw new Error('Invalid Mojo’s Poker save')
}

// Copy a single snapshot, including any chips committed to a live game.
// The checksum catches partial copies and accidental edits.
function checksum(bytes){
  let sum=0
  for(const b of bytes)sum=(Math.imul(31,sum)+b)>>>0
  return sum.toString(16)
}
export function encodeSave(snapshot){
  const bytes=new TextEncoder().encode(JSON.stringify(snapshot))
  let binary=''
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return prefix+btoa(binary)+'.'+checksum(bytes)
}
export function decodeSave(text){
  const code=text.replace(/\s/g,'')
  check(code.startsWith(prefix))
  const parts=code.slice(prefix.length).split('.')
  check(parts.length===2)
  const bytes=Uint8Array.from(atob(parts[0]),c=>c.charCodeAt(0))
  check(checksum(bytes)===parts[1])
  return readSnapshot(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
}

function checkRules(r){
  check(r&&typeof r.tournament==='boolean'&&whole(r.stake)&&r.stake<stakes.length)
  check(whole(r.bots)&&r.bots>=2&&r.bots<=7&&whole(r.stack)&&r.stack<stacks.length)
  check(['hands','timer'].includes(r.clock)&&whole(r.pace)&&r.pace<intervals[r.clock].length)
}
function checkGame(g){
  checkRules(g.rules)
  check(whole(g.hand)&&g.hand>0&&whole(g.buy)&&g.buy>0&&Array.isArray(g.log))
  check(Array.isArray(g.players)&&g.players.length>=2&&g.players.length<=8)
  check(g.players.every((p,i)=>p.id===i&&whole(p.stack)&&whole(p.round)&&whole(p.paid)&&
    typeof p.name==='string'&&typeof p.status==='string'&&Array.isArray(p.hole)))
  if(g.runLimit!=null){
    check(!g.rules.tournament&&!g.ended&&g.actor===null&&[2,3,4].includes(g.runLimit))
    check(!g.players[0].fold&&[0,3,4].includes(g.board.length))
  }else check(g.ended||g.players[g.actor])
  const cards=[...g.deck,...g.board,...g.players.flatMap(p=>p.hole)]
  if(g.runouts!=null){
    check(g.ended&&g.showdown&&!g.rules.tournament&&Array.isArray(g.runouts))
    check([2,3,4].includes(g.runouts.length)&&[0,3,4].includes(g.sharedCount))
    const totals=g.players.map(()=>0)
    for(const [index,run] of g.runouts.entries()){
      check(Array.isArray(run.board)&&run.board.length===5)
      const shared=index?g.sharedCount:5
      check(run.board.slice(0,shared).every((c,i)=>c===g.board[i]))
      cards.push(...run.board.slice(shared))
      check(Array.isArray(run.pots)&&run.pots.every(Array.isArray))
      for(const award of run.pots.flat()){
        check(whole(award.id)&&g.players[award.id]&&!g.players[award.id].fold&&whole(award.amount))
        totals[award.id]+=award.amount
      }
    }
    check(g.players.every(p=>p.won===totals[p.id]))
    check(totals.reduce((sum,n)=>sum+n,0)===g.players.reduce((sum,p)=>sum+p.paid,0))
  }
  check(cards.length===52&&new Set(cards).size===52&&cards.every(c=>whole(c)&&c<52))
  if(g.field){
    const f=g.field
    check(f.place==null||(whole(f.place)&&f.place>=1&&f.place<=fieldSize))
    check(f.tied==null||(whole(f.tied)&&f.tied>0&&f.tied<=fieldSize))
    check(f.tables.flatMap(t=>t.seats).length===f.remaining)
    check(f.place||f.tables[f.table-1]?.seats.some(p=>p.uid===0))
  }
}

export function readSnapshot(raw){
  const data=JSON.parse(raw,(key,value)=>{
    // The UI renders game-generated labels, player names and logs as markup.
    check(!['__proto__','constructor','prototype'].includes(key))
    if(typeof value==='string')check(!/[<>"&]/.test(value))
    return value
  })
  const a=data.account
  check(a&&whole(a.balance)&&Array.isArray(a.ledger)&&Array.isArray(a.results))
  check(a.qualifiers==null||whole(a.qualifiers))
  check(Array.isArray(a.seriesResults??[]))
  check([...a.results,...(a.seriesResults??[])].every(r=>typeof r.win==='boolean'&&whole(r.players)&&whole(r.stack)&&whole(r.hands)))
  let balance=0
  for(let i=a.ledger.length-1;i>=0;i--){
    const entry=a.ledger[i]
    check(typeof entry.label==='string'&&Number.isSafeInteger(entry.amount)&&whole(entry.at))
    balance+=entry.amount
    check(whole(balance)&&entry.balance===balance)
  }
  check(balance===a.balance)
  const config={...defaults,...data.config}
  checkRules(config)
  check(tournamentSizes.includes(config.players)&&buyIns.includes(config.buyIn))
  const account=new Account(a)
  if(!Object.hasOwn(coaches,account.coachStyle))account.coachStyle='balanced'
  if(data.game)checkGame(data.game)
  const game=data.game?Game.restore(data.game):null
  account.recordResult(game)
  return {config,account,game}
}
