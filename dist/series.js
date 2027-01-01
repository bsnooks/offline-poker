import {assignTraits} from './opponent.js'

// Seats are clockwise, starting with the next big blind. Only persistent
// player attributes cross hand boundaries. Each deal gets its own deck.
export const fieldSize=500
export const capacity=8
export const tournamentSizes=[4,8,16,32,64,100]
export const buyIns=[10,25,50,100,250,500,1000]
export const seriesEntry=1000
export const seriesPool=fieldSize*seriesEntry
// Last place in each tier and the award per player.
export const prizes=[
  [1,100000],[2,65000],[3,45000],[4,32000],[5,24000],[6,18000],[7,14000],[8,12000],
  [10,10000],[15,8000],[20,6000],[30,5000],[40,3000],[50,2000]
]
export function seriesPrize(place,tied=1){
  // Equal stacks split the awards across the places they occupy.
  let total=0
  for(let n=place;n<place+tied;n++)total+=prizes.find(([end])=>n<=end)?.[1]??0
  return Math.floor(total/tied)
}
export const tournamentPrize=(players,buyIn)=>2*players*buyIn
const first='Al Bo Ca De El Fi Ga Ha Iz Jo Ki Lu Mo Na Or Pa Qi Ro Sa Ti Ul Vi Wa Xe Yo'.split(' ')
const last='na ra li an el yo en ri ka ta ve ma si do in ko mi le sa ni'.split(' ')
const pick=list=>list[Math.floor(Math.random()*list.length)]
function shuffle(list){
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[list[i],list[j]]=[list[j],list[i]]
  }
  return list
}
export function createField(stack,size=fieldSize){
  const players=shuffle(Array.from({length:size},(_,uid)=>({
    uid,stack,name:uid?first[Math.floor(uid/last.length)]+last[uid%last.length]:'You',
    skill:uid?Math.floor(Math.random()*3):null
  })))
  assignTraits(players)
  const tables=Array.from({length:Math.ceil(size/capacity)},(_,i)=>({number:i+1,seats:[]}))
  players.forEach((p,i)=>tables[i%tables.length].seats.push(p))
  const table=tables.find(t=>t.seats.some(p=>!p.uid)).number
  return {tables,table,remaining:size,place:null,note:''}
}
function extreme(tables,select){
  const size=select(...tables.map(t=>t.seats.length))
  return pick(tables.filter(t=>t.seats.length===size))
}

export function consolidate(tables,remaining){
  const needed=Math.ceil(remaining/capacity)
  if(needed===1&&tables.length>1){
    const seats=shuffle(tables.flatMap(t=>t.seats))
    tables.splice(0,tables.length,{number:1,seats})
    return
  }
  // Break in fixed reverse table order. Randomly draw destinations among
  // available short tables, then draw seats for the displaced players.
  const displaced=shuffle(tables.splice(needed).flatMap(t=>t.seats))
  for(const player of displaced){
    const {seats}=extreme(tables,Math.min)
    seats.splice(Math.floor(Math.random()*(seats.length+1)),0,player)
  }
  // A balancing move takes the next BB to the BB, never the small blind.
  for(;;){
    const long=extreme(tables,Math.max),short=extreme(tables,Math.min)
    if(long.seats.length-short.seats.length<=1)break
    short.seats.unshift(long.seats.shift())
  }
}

export function finishRound(field,players,simulate){
  const before=field.tables.length
  const heroStart=field.tables[field.table-1].seats.find(p=>!p.uid).stack
  let remaining=0,largerBusts=0,tied=0
  for(const table of field.tables){
    const seats=table.seats
    const result=table.number===field.table?players:simulate(seats)
    for(const p of seats){
      const stack=result.find(q=>q.uid===p.uid).stack
      if(stack)remaining++
      else if(p.stack>heroStart)largerBusts++
      else if(p.stack===heroStart)tied++
      p.stack=stack
    }
    // Advance clockwise past the previous BB before removing empty seats.
    seats.push(seats.shift())
    table.seats=seats.filter(p=>p.stack>0)
  }
  field.remaining=remaining
  // Same-hand knockouts are ranked by the chips at the start of the
  // hand. Equal starting stacks share a place.
  if(!players[0].stack){
    field.place=remaining+largerBusts+1
    field.tied=tied
  }
  else if(remaining===1)field.place=1
  consolidate(field.tables,remaining)
  field.note=''
  if(!field.place){
    const next=field.tables.find(t=>t.seats.some(p=>!p.uid)).number
    if(before>1&&field.tables.length===1)field.note='Final table · Seats redrawn'
    else if(field.table!==next)field.note='Moving to table '+next
    field.table=next
  }
}
