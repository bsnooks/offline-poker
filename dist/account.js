import {tournamentSizes,buyIns,seriesEntry,seriesPrize,tournamentPrize} from './series.js'
import {Game,stakes,stakesInfo,intervals} from './engine.js'

// The wallet only contains play money away from the table. Table chips
// return to the wallet once, on a confirmed cash-out or game replacement.
export const topUp=1000
export const cashGame=g=>Boolean(g&&!g.rules.tournament)
export function entryCost(rules){
  if(!rules.tournament)return stakesInfo[rules.stake].required
  if(rules.series)return rules.useChip?0:seriesEntry
  return rules.buyIn
}
export class Account {
  constructor(saved,legacyGame){
    this.coachOn=saved?.coachOn??true
    this.coachStyle=saved?.coachStyle??'balanced'
    this.seriesResults=saved?.seriesResults??[]
    if(saved){
      this.balance=saved.balance
      this.ledger=saved.ledger
      this.results=saved.results
      this.offers=saved.offers
      this.qualifiers=saved.qualifiers??this.wins
      return
    }
    this.qualifiers=0
    this.balance=0
    this.ledger=[]
    this.results=[]
    this.offers=true
    this.post('Opening deposit',topUp)
    if(cashGame(legacyGame)){
      // Existing games already have chips on the felt. Only reserve their
      // original buy-ins, leaving wins/losses in the existing stack.
      const committed=legacyGame.invested
      if(committed>this.balance)this.post('Previous game credit',committed-this.balance)
      this.post('Previous buy-ins',-committed)
    }
    this.recordResult(legacyGame)
  }
  post(label,amount){
    const next=this.balance+amount
    if(!Number.isSafeInteger(next)||next<0)throw new Error('Insufficient play money')
    this.balance=next
    this.ledger.unshift({at:Date.now(),label,amount,balance:next})
  }
  deposit(){this.post('Deposit',topUp)}
  available(game){
    return this.balance+(cashGame(game)&&!game.cashedOut?game.hero.stack:0)
  }
  canStart(rules,game){
    if(rules.tournament){
      if(rules.series&&rules.useChip)return this.qualifiers>0
      if(!rules.series&&(!tournamentSizes.includes(rules.players)||!buyIns.includes(rules.buyIn)))return false
    }
    return this.available(game)>=entryCost(rules)
  }
  cashOut(game){
    if(!cashGame(game)||game.cashedOut)return false
    this.post('Cash out',game.hero.stack)
    game.cashedOut=true
    return true
  }
  start(rules,previous,opening=null){
    if(!this.canStart(rules,previous))return null
    const game=new Game(rules,opening)
    this.cashOut(previous)
    if(!rules.tournament)this.post('Buy-in',-stakes[rules.stake]*100)
    else if(rules.series&&rules.useChip)this.qualifiers--
    else this.post(rules.series?'World Series buy-in':'Tournament buy-in',-entryCost(rules))
    return game
  }
  next(game){
    if(!game.ended||game.finished||game.cashedOut)return false
    if(cashGame(game)&&!game.hero.stack){
      if(this.balance<game.buy)return false
      this.post('Rebuy',-game.buy)
    }
    game.deal()
    return true
  }
  unlockOdds(game){
    if(!game.headsUp)return false
    const price=game.oddsPrice
    if(!price)return true
    if(this.balance<price)return false
    this.post('Odds · Hand #'+game.hand,-price)
    game.oddsPaid=price
    return true
  }
  recordResult(game){
    if(!game?.finished||game.resultRecorded)return
    const r=game.rules
    const result={at:Date.now(),hands:game.hand,stack:game.buy,clock:r.clock,interval:intervals[r.clock][r.pace]}
    const win=game.hero.stack>0
    const players=game.totalPlayers
    // Saved events from before paid entries keep their original free entry.
    const buyIn=r.buyIn==null?0:entryCost(r)
    if(r.series){
      const {place,tied}=game.field
      game.prize=seriesPrize(place,tied)
      this.seriesResults.unshift({...result,players,place,win,finalTable:game.reachedFinal,
        buyIn,usedChip:!!r.useChip,prize:game.prize})
      if(game.prize)this.post('World Series · #'+place,game.prize)
    }else{
      game.prize=win?tournamentPrize(players,buyIn):0
      if(win)this.qualifiers++
      this.results.unshift({...result,win,players,buyIn,prize:game.prize})
      if(game.prize)this.post('Tournament win · '+players+' players',game.prize)
    }
    game.resultRecorded=true
  }
  get belts(){return this.seriesResults.filter(r=>r.win).length}
  get wins(){return this.results.filter(r=>r.win).length}
}
