import {encodeSave,decodeSave,readSnapshot} from './transfer.js'
import {styles,showTypes} from './opponent.js'
import {coaches,recommend} from './coach.js'
import {fieldSize,tournamentSizes,buyIns,seriesEntry,seriesPool,prizes,tournamentPrize} from './series.js'
import {Account,cashGame,topUp,entryCost} from './account.js'
import {guesses,compare} from './odds.js'
import {Game,cashOpening,names,defaults,intervals,stakes,stakesInfo,stacks,money} from './engine.js'
import {face,ranks,suits,describe,score} from './rank.js'

// Report the loaded build even while a newer offline cache is taking over.
const version=14
let readyVersion=version
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal')
// Older installed versions can still write their old snapshot on pagehide.
// Keep account data in its own snapshot and import the older hand only once.
const key='river-club:session:3'
const backupKey='mojos-poker:before-transfer'
let incoming=null
const previousKey='river-club:session:2'
const legacyKey='river-club:session:1'
let account,config={...defaults}, game=null, inLobby=true, paused=false, offline=false
let screen='', target=0, botTimer, messageTimer, baseline=performance.now()
try{
  const save=JSON.parse(localStorage.getItem(key)??localStorage.getItem(previousKey)??localStorage.getItem(legacyKey))
  if(save){
    config={...defaults,...save.config}
    if(!tournamentSizes.includes(config.players))config.players=defaults.players
    if(!buyIns.includes(config.buyIn))config.buyIn=defaults.buyIn
    if(save.game)game=Game.restore(save.game)
    account=new Account(save.account,game)
    if(!save.account)config.stake=0
  }
}catch{}
account??=new Account()
if(!Object.hasOwn(coaches,account.coachStyle))account.coachStyle='balanced'
function notify(text){
  clearTimeout(messageTimer)
  $('#notice').textContent=text
  messageTimer=setTimeout(()=>$('#notice').textContent='',3500)
}
function save(){
  account.recordResult(game)
  try{localStorage.setItem(key,JSON.stringify({config,game,account}))}
  catch{notify('Storage unavailable. Progress may be lost when you close this game.')}
}
const icons={
  rock:'<path d="M12 2 3.5 5v6c0 5 4.5 9 8.5 11 4-2 8.5-6 8.5-11V5Z"/><path d="M12 6v11"/>',
  caller:'<circle cx="12" cy="5" r="3"/><path d="M12 8v13M7 11h10M2 14l2 4q8 7 16 0l2-4M2 14l4 1m16-1-4 1"/>',
  balanced:'<path d="M12 2 3 12l9 10 9-10Z"/><path d="M8 12h8"/>',
  pressure:'<path fill="currentColor" d="m14 2-10 12h7l-1 8 10-13h-7Z"/>',
  trickster:'<path d="M2 5q10 5 20 0v6q-2 11-10 5-8 6-10-5Z"/><path d="m6 10 3 2-3-1m12-1-3 2 3-1"/>',
  belt:'<path d="M7 8 1 9v6l6 1m10 0 6-1V9l-6-1M12 4l5 2 2 6-2 6-5 2-5-2-2-6 2-6Z"/><path d="m12 9-2 3 2 3 2-3Z"/>',
  chips:'<ellipse cx="9" cy="6" rx="7" ry="3"/><path d="M2 6v10c0 2 3 3 7 3m7-13v3M2 11c0 1.5 3 3 6 3"/><circle cx="16.5" cy="15.5" r="5.5"/><path d="M16.5 14v3m-1.5-1.5h3"/>',
  cup:'<path d="M6 3h12v4q0 8-6 8T6 7zM6 5H2c0 5 2 7 5 7m11-7h4q0 7-5 7m-5 3v5m-4 1h8"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3h.01"/>',
  menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',
  log:'<path d="M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4"/>',
  cards:'<rect x="9" y="4" width="12" height="17" rx="2" transform="rotate(12 15 12)"/><path d="M7 20 1 6q0-2 2-2l6-2m5 8 2 3-3 2-1-3Z"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>',
  shuffle:'<path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3"/>',
  save:'<path d="m4 12 5 5L20 6"/>'
}
const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`
const btn=(action,text,cls='',attrs='')=>`<button type="button" class="${cls}" data-do="${action}" ${attrs}>${text}</button>`
const toggle=(action,label,on)=>btn(action,label,on?'selected':'',`aria-pressed="${on}"`)
const circle=(action,label,img,disabled=false)=>btn(action,icon(img),'circle',`aria-label="${label}" title="${label}" ${disabled?'disabled':''}`)
const step=(name,value,min=false,max=false)=>`<div class="step">${circle(name+'-','Decrease '+name,'minus',min)}<b>${value}</b>${circle(name+'+','Increase '+name,'plus',max)}</div>`
const hint=()=>offline?'Ready offline':'Saved on this device'
const dollars=value=>'$'+money(value)
const costText=price=>game.rules.tournament?money(price)+(price===1?' chip':' chips'):dollars(price)
const dateText=at=>new Date(at).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
function recordsBar(){
  return `<nav class="records" aria-label="Local records">
    ${btn('bank',icon('chips')+`<span>Bank<b>${dollars(account.balance)}</b></span>`)}
    ${btn('results',icon('cup')+`<span>Tournaments<b>${account.wins}W · ${account.results.length-account.wins}L</b></span>`)}
    ${btn('belts',icon('belt')+`<span>Belts<b>${account.belts}</b></span>`)}
  </nav>`
}
function bankPanel(deposits){
  const entries=account.ledger.filter(e=>!deposits||e.label.toLowerCase().includes('deposit'))
  const stack=cashGame(game)?game.hero.stack:0
  const available=account.available(game)
  return heading('Cash bank')+`<div class="overview">
    <span>Available<b>${dollars(account.balance)}</b></span>
    <span>At table<b>${dollars(stack)}</b></span>
    <span>Bankroll<b>${dollars(available)}</b></span></div>
    <div class="bank-actions">${btn('deposit','Deposit '+dollars(topUp),'primary')}${btn('tiers','Table levels')}</div>
    ${inLobby?btn('transfer','Transfer progress'):''}
    <div class="options filters">${toggle('bank','All activity',!deposits)}${toggle('deposits','Deposits',deposits)}</div>
    <div class="entries">${entries.map(e=>`<div><span>${e.label}<small>${dateText(e.at)}</small></span>
      <span class="${e.amount<0?'debit':'credit'}">${e.amount<0?'−':'+'}${dollars(Math.abs(e.amount))}<small>Bank ${dollars(e.balance)}</small></span></div>`).join('')}</div>
    <p class="fine">Play money only · Saved on this device</p>`
}
function progressSummary({account:a,game:g}){
  return `<div class="overview">
    <span>Bankroll<b>${dollars(a.available(g))}</b></span>
    <span>Tournaments<b>${a.results.length}</b></span>
    <span>World Series<b>${a.seriesResults.length}</b></span>
  </div><p class="fine">${a.ledger.length} bank ${a.ledger.length===1?'entry':'entries'} · ${a.qualifiers} qualifying ${a.qualifiers===1?'chip':'chips'} · ${a.belts} ${a.belts===1?'belt':'belts'}${g&&!g.finished?' · Hand #'+g.hand:''}</p>`
}
function transferPanel(){
  let backups=''
  try{
    if(localStorage.getItem(backupKey))backups+=btn('undo-transfer','Review pre-transfer backup')
    if(localStorage.getItem(previousKey))backups+=btn('older-save','Review older local save')
  }catch{}
  return heading('Transfer progress')+progressSummary({account,game})+
    '<p>On the icon with your progress, copy the save. Open the other icon and paste it here. Keep the code private.</p>'+
    btn('copy-save','Copy save','primary')+
    '<label for="save-code">Save code</label><textarea id="save-code" rows="3" autocorrect="off" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Touch and hold here to paste"></textarea>'+
    '<p id="transfer-status" class="fine" role="status"></p>'+btn('preview-save','Review pasted save')+backups
}
async function copySave(){
  const field=$('#save-code'),status=$('#transfer-status')
  const code=encodeSave({config,account,game})
  try{
    await navigator.clipboard.writeText(code)
    status.textContent='Copied. Open the other icon and paste under Bank › Transfer progress.'
  }catch{
    field.value=code
    field.focus()
    field.select()
    status.textContent='Select all the text above and tap Copy.'
  }
}
function reviewSave(action){
  try{
    const pasted=action==='preview-save'
    const source=action==='undo-transfer'?backupKey:previousKey
    incoming=pasted?decodeSave($('#save-code').value):readSnapshot(localStorage.getItem(source))
  }catch{
    incoming=null
    $('#transfer-status').textContent=action==='preview-save'?'Couldn’t read this code. Copy the whole save and paste it again.':'This backup could not be read.'
    return
  }
  popup('confirm-transfer')
}
function restoreSave(){
  // Keep the destination intact until we can store both snapshots.
  try{
    const previous=localStorage.getItem(backupKey)
    localStorage.setItem(backupKey,JSON.stringify({config,game,account}))
    try{localStorage.setItem(key,JSON.stringify(incoming))}
    catch(error){
      if(previous!=null)localStorage.setItem(backupKey,previous)
      else localStorage.removeItem(backupKey)
      throw error
    }
  }catch{
    $('#restore-error').textContent='Couldn’t save both copies. Your current game is unchanged. Check device storage.'
    return
  }
  ;({config,account,game}=incoming)
  close()
  lobby()
  popup('bank')
}
function tiersPanel(){
  const available=account.available(game)
  return heading('Table levels')+`<p>Bankroll · ${dollars(available)}</p>
    <div class="entries tiers">${stakesInfo.map(tier=>{
      const bb=tier.big,open=available>=tier.required
      return `<div><span>${tier.name} · ${dollars(bb/2)}/${dollars(bb)}<small>${dollars(bb*100)} buy-in · ${Math.round((1-tier.medium)*100)}% hard</small></span>
        <span class="${open?'credit':''}">${open?'Open':'Locked'}<small>${dollars(tier.required)} minimum</small></span></div>`
    }).join('')}</div>
    <p class="fine">Higher blinds attract stronger players. Your bankroll includes chips still in your stack. A new cash table costs 100 big blinds.</p>`+btn('bank','Back to bank')
}
function rewardText(r){
  if(r.prize==null)return ''
  const entry=r.usedChip?'1 qualifying chip':dollars(r.buyIn)+' buy-in'
  return `<small>${entry} · ${dollars(r.prize)} prize</small>`
}
function prizePanel(){
  return heading('World Series payouts')+`<div class="overview">
    <span>Prize pool<b>${dollars(seriesPool)}</b></span><span>Paid places<b>${prizes.at(-1)[0]}</b></span></div>
    <div class="entries">${prizes.map(([end,amount],i)=>{
      const from=i?prizes[i-1][0]+1:1
      return `<div><span>#${from}${end===from?'':'–'+end}</span><span class="credit">${dollars(amount)}</span></div>`
    }).join('')}</div>
    <p class="fine">Amounts are per player. Tied finishes split the prizes for those places. First place also wins a belt.</p>`+btn('close','Close','primary')
}
function resultsPanel(){
  const results=account.results,wins=account.wins
  return heading('Tournaments')+`<div class="overview">
    <span>Wins<b>${wins}</b></span><span>Losses<b>${results.length-wins}</b></span>
    <span>Win rate<b>${results.length?Math.round(100*wins/results.length)+'%':'—'}</b></span></div>
    <div class="entries">${results.length?results.map(r=>`<div><span>${r.players} players · ${money(r.stack)} chips<small>${dateText(r.at)}</small>${rewardText(r)}<small>Levels every ${r.interval} ${r.clock==='timer'?'min':'hands'}</small></span><span class="${r.win?'credit':'debit'}">${r.win?'Win':'Loss'}<small>${r.hands} ${r.hands===1?'hand':'hands'}</small></span></div>`).join(''):
      '<p class="empty">Finish a tournament to see your first result here.</p>'}</div>
    <p class="fine">World Series qualifying chips · ${account.qualifiers}<br>Each tournament win earns one single-use chip.</p>`
}
function beltsPanel(){
  const results=account.seriesResults,count=account.belts
  const best=results.reduce((n,r)=>Math.min(n,r.place),Infinity)
  return heading('World Series belts')+`<div class="belt-case">
    <svg viewBox="0 0 180 84" aria-hidden="true">
      <defs><linearGradient id="brass" x2="0.4" y2="1"><stop stop-color="#ffecac"/><stop offset=".46" stop-color="#d99337"/><stop offset=".75" stop-color="#ffe5a1"/><stop offset="1" stop-color="#b76a26"/></linearGradient></defs>
      <path d="M5 25L52 20H128L175 25V59L128 64H52L5 59Z" fill="#2d211e" stroke="#bd8148" stroke-width="2"/>
      <path d="M15 30L46 27V57L15 54ZM165 30L134 27V57L165 54Z" fill="url(#brass)"/>
      <path d="M90 3L124 13L132 42L124 71L90 81L56 71L48 42L56 13Z" fill="url(#brass)" stroke="#ffe2a0" stroke-width="2"/>
      <circle cx="90" cy="42" r="30" fill="#112931" stroke="#77470d" stroke-width="2"/>
      <circle cx="90" cy="42" r="26" fill="none" stroke="#ebc778" stroke-dasharray="2 3"/>
      <path d="M90 21C85 28 73 34 73 43C73 52 83 55 88 48L84 60H96L92 48C97 55 107 52 107 43C107 34 95 28 90 21Z" fill="url(#brass)"/>
    </svg><b>${count} ${count===1?'belt':'belts'}</b>
    <p>${count?'Win again for belt #'+(count+1):'Finish first out of 500 to earn your first belt.'}</p></div>
    <div class="overview"><span>Completed<b>${results.length}</b></span><span>Final tables<b>${results.filter(r=>r.finalTable).length}</b></span>
    <span>Best finish<b>${results.length?'#'+best:'—'}</b></span></div>
    <div class="entries">${results.length?results.map(r=>`<div><span class="${r.win?'credit':''}">${r.win?'Belt won':'#'+r.place+' of '+r.players}${r.finalTable&&!r.win?' · Final table':''}<small>${dateText(r.at)}</small>${rewardText(r)}</span><span>${r.hands} ${r.hands===1?'hand':'hands'}<small>${money(r.stack)} start</small></span></div>`).join(''):
      '<p class="empty">Your World Series finishes will appear here.</p>'}</div>
    <p class="fine">Saved separately from regular tournaments on this device.</p>`
}

function standingsPanel(){
  const f=game.field
  const players=f.tables.flatMap(t=>t.seats.map(p=>({...p,number:t.number}))).sort((a,b)=>b.stack-a.stack)
  const hero=players.find(p=>!p.uid)
  const rank=f.place??(1+players.filter(p=>p.stack>hero.stack).length)
  let place=1
  return heading(game.rules.series?'World Series':'Tournament')+`<div class="overview">
    <span>${f.place?'Finish':'Your rank'}<b>#${rank}</b></span><span>Players left<b>${f.remaining}</b></span><span>Tables<b>${f.tables.length}</b></span></div>
    <p class="fine">Hand #${game.hand} · Average stack ${money(Math.round(game.buy*game.totalPlayers/f.remaining))}<br>
    ${game.ended?(f.note||'Standings after this hand'):'Stacks at the start of this hand'}</p>
    <div class="entries">${players.map((p,i)=>{
      if(i&&players[i-1].stack!==p.stack)place=i+1
      return `<div class="${p.uid?'':'credit'}"><span>#${place} · ${p.name}<small>Table ${p.number}</small></span><span>${money(p.stack)}<small>${(p.stack/game.big).toFixed(1)} BB</small></span></div>`
    }).join('')}</div>`+(game.rules.series?btn('prizes','World Series payouts'):btn('results','Tournament results'))
}
function seriesHeader(g){
  const f=g.field
  const label=f.place?'Finish #'+f.place:f.tables.length===1?'Final table':
    g.ended&&f.table!==g.tableNumber?'Next T'+f.table:'T'+g.tableNumber
  const line=label+(f.place?' / '+g.totalPlayers:' · '+f.remaining+' left')
  return btn('standings',`<b>${line} ›</b><span>${money(g.big/2)} / ${money(g.big)} · <span id="clock">${clockText()}</span></span>`,'series-header','aria-label="'+(g.rules.series?'World Series':'Tournament')+' standings, '+line+'"')
}


function exitText(){
  if(!cashGame(game))return 'This ends your unfinished tournament. Your entry won’t be refunded and your chips have no cash value.'
  const warning=!game.ended&&!game.hero.fold?' You’ll forfeit this hand and any chips already in the pot.':''
  return 'Your remaining '+dollars(game.hero.stack)+' will return to your bank.'+warning
}


let opening=null, comparison=null, calculation=0
function entryPanel(){
  const bb=stakes[config.stake],natural=opening.dealer===config.bots-1
  return heading('Join cash table')+`<div class="entry-info"><span>${dollars(bb/2)} / ${dollars(bb)} blinds</span><b>${dollars(bb*100)} buy-in</b></div>
    <div class="entries occupants">${opening.amounts.map((amount,i)=>`<div>
      <span>${names[i+1]}</span><span>${dollars(amount)} <small>${(amount/bb).toFixed(1)} BB</small></span>
    </div>`).join('')}</div>
    <p class="fine">${natural?'You’re in the big blind.':'Join now with one live big blind, or skip ahead to your big blind.'} Your post counts toward the first bet.</p>
    <div class="entry-actions">${btn('sit',(natural?'Big blind · ':'Post now · ')+dollars(bb),'primary')}
    ${natural?'':btn('waitBB','Wait for big blind')}</div>`
}
let advice=null
const coachName=()=>account.coachOn?coaches[account.coachStyle].name:'Off'
function coachTip(a){
  return btn('explain',`<span>Coach Says</span><b>${a.label}</b>${icon('help')}`,'coach-tip',
    `aria-label="Your turn. Coach Says ${a.label}. Tap for the reason." aria-haspopup="dialog"`)
}
function coachPanel(){
  return heading('Coach Says')+`<div class="guide">
    ${btn('coach-toggle',`Show advice on my turn <b>${account.coachOn?'On':'Off'}</b>`,'coach-switch',`role="switch" aria-checked="${account.coachOn}"`)}
    <h3>Choose your coach</h3>
    ${Object.entries(coaches).map(([id,c])=>btn('style-'+id,`<b>${c.name}</b><span>${c.bio}</span>`,'coach-choice',`aria-pressed="${id===account.coachStyle}"`)).join('')}
    <p class="fine">Choosing a style turns advice on. Your choice stays on this device and applies to all game types.</p>
    <details><summary>Strategy sources</summary>
      <p>These guides informed the coach’s rules. The recommendations and estimated ranges are specific to Mojo’s Poker.</p>
      <a target="_blank" rel="noreferrer" href="https://www.pokerstars.com/poker/learn/lesson/opening-the-pot/">PokerStars Learn · Position and opening hands</a>
      <a target="_blank" rel="noreferrer" href="https://www.pokerstars.com/poker/learn/lesson/entering-a-cash-game-pot/">PokerStars Learn · Cash raise sizes</a>
      <a target="_blank" rel="noreferrer" href="https://www.pokerstars.com/poker/learn/strategies/when-to-push-or-when-to-fold/">PokerStars Learn · Short tournament stacks</a>
      <a target="_blank" rel="noreferrer" href="https://upswingpoker.com/pot-odds-calculator/">Upswing Poker · Pot odds</a>
      <a target="_blank" rel="noreferrer" href="https://upswingpoker.com/slow-play-when/">Upswing Poker · Slow playing</a>
      <a target="_blank" rel="noreferrer" href="https://blog.gtowizard.com/10-tips-multiway-pots-in-poker/">GTO Wizard · Multiway pots</a>
      <a target="_blank" rel="noreferrer" href="https://blog.gtowizard.com/picking-the-right-semi-bluffs/">GTO Wizard · Semi-bluffs</a>
    </details></div>`+btn('close','Done','primary')
}
function explainPanel(a){
  const pct=x=>(100*x).toFixed(1)+'%'
  const math=a.call?`Calling ${money(a.call)} makes the pot you can win ${money(a.pot+a.call)}. You need ${pct(a.price)} equity to break even if betting ends here.`:
    'Checking costs nothing. You only need to invest chips if you want to bet or raise.'
  return heading('Coach Says')+`<div class="guide coach-notes">
    <section><small>${a.context}</small><h3>${a.label}</h3><p>${a.reason}</p></section>
    <h3>Stack and blinds</h3><p>${a.depthNote}</p>
    <h3>${a.call?'Price to call':'Your options'}</h3><p>${math}</p>
    ${a.equity==null?'':`<h3>Estimated equity · ${pct(a.equity)}</h3><p>This is your estimated share at showdown, including ties. The coach models likely hands from public bets and samples other opponents broadly. Future bets and side pots can change the result.</p>`}
    <p class="fine">The coach uses your cards and public information. It cannot see other hands or the deck.</p>
    </div><div class="bank-actions">${btn('coach',a.style+' ›')}${btn('close','Back to table','primary')}</div>`
}

function oddsButton(){
  if(!game.headsUp)return ''
  const price=game.oddsPrice
  return btn('odds',icon('help')+'Odds'+(price?' · '+dollars(price):''),'odds-button','aria-label="Heads-up odds help"')
}
function unlockPanel(){
  const price=game.oddsPrice,affordable=account.balance>=price
  return heading('Heads-up odds')+`<p>Guess your opponent’s hand and compare it with yours. Their actual cards stay hidden.</p>
    <div class="overview"><span>Bank<b>${dollars(account.balance)}</b></span><span>This hand<b>${dollars(price)}</b></span></div>
    <p class="fine">One charge from your play-money bank covers every guess through the river. Your stack and pot stay the same.</p>`+
    (affordable?btn('unlock','Unlock for '+dollars(price),'primary'):btn('bank','Add play money','primary'))+btn('close','Cancel')
}
function oddsPanel(){
  const hole=game.hero.hole.slice(),board=game.board.slice()
  const rival=game.live.find(p=>p.id!==0)
  if(!comparison||comparison.hand!==game.hand||comparison.board.length!==board.length){
    comparison={hand:game.hand,hole,board,name:rival.name,...guesses(hole,board),selection:'any',results:{}}
  }
  const {groups,selection}=comparison
  const picker=Object.values(groups).filter(g=>!/^p\d+$/.test(g.id)&&g.pairs.length)
  return heading('Heads-up odds')+`<div class="odds-body">
    <div class="odds-left">
      <div class="odds-board">${board.length?board.map(c=>card(c)).join(''):'Pre-flop'}</div>
      <div id="broadcast" aria-live="polite"></div>
      <p id="odds-note" class="fine"></p>
    </div>
    <div class="odds-right">
      <h3>What does ${rival.name} have?</h3>
      <div class="guess-grid">${picker.map(g=>toggle('guess-'+g.id,g.label,g.id===selection)).join('')}</div>
      <div id="pair-picker"></div>
      <p class="fine">${game.rules.tournament?'Free in tournaments':'Unlocked for this hand'} · Uses only your cards and the board.</p>
    </div></div>`+btn('close','Back to table','primary')
}
function matchGraphic(view,guess,result){
  const pct=n=>result?(100*n/result.total).toFixed(1)+'%':'…'
  const {wins=0,ties=0,losses=0}=result||{}
  return `<div class="matchup">
    <div class="your-side"><div>${view.hole.map(c=>card(c)).join('')}</div>
      <b>You</b><strong>${pct(wins)}</strong></div>
    <div class="split-side"><b>Tie</b><strong>${pct(ties)}</strong></div>
    <div class="their-side"><div><i>?</i><i>?</i></div>
      <b>${view.name}</b><strong>${pct(losses)}</strong></div>
    </div>
    <div class="chance-bar" aria-hidden="true"><i style="flex:${wins}"></i><i style="flex:${ties}"></i><i style="flex:${losses}"></i></div>
    <div class="guess-name">${guess.label} · ${money(guess.pairs.length)} ${guess.pairs.length===1?'combination':'combinations'}</div>
    <p class="fine">${guess.detail}</p>`
}
async function chooseGuess(id){
  const view=comparison,guess=view?.groups[id]
  if(!guess?.pairs.length||screen!=='odds')return
  const job=++calculation
  view.selection=id
  const pair=id==='pair'||/^p\d+$/.test(id)
  for(const b of modal.querySelectorAll('.guess-grid button')){
    const on=b.dataset.do==='guess-'+(pair?'pair':id)
    b.classList.toggle('selected',on)
    b.setAttribute('aria-pressed',String(on))
  }
  $('#pair-picker').innerHTML=pair?`<div class="pair-grid">
    ${toggle('guess-pair','All',id==='pair')}
    ${Object.values(view.groups).filter(g=>/^p\d+$/.test(g.id)&&g.pairs.length)
       .map(g=>toggle('guess-'+g.id,g.label.slice(7),id===g.id)).join('')}</div>`:''
  const current=()=>job===calculation&&screen==='odds'&&comparison===view
  if(!view.results[id]){
    $('#broadcast').innerHTML=matchGraphic(view,guess,null)
    $('#odds-note').textContent='Calculating…'
    await new Promise(resolve=>setTimeout(resolve,20))
    if(!current())return
    const result=await compare(view.hole,view.board,guess,view.unseen,current)
    if(!result||!current())return
    view.results[id]=result
  }
  const result=view.results[id]
  $('#broadcast').innerHTML=matchGraphic(view,guess,result)
  $('#odds-note').textContent=result.exact?'Exact · Every possible runout':'Estimate · '+money(result.total)+' simulated deals'
}


function tournamentFields(r){
  if(r.series)return `<div class="field">
    <div class="label"><b>${fieldSize} players</b><span>63 tables · 8 seats max</span></div>
    ${btn('prizes',icon('belt')+'Prize pool <strong>'+dollars(seriesPool)+' ›</strong>','belt-link')}
  </div>
  <div class="field">
    <div class="label"><b>World Series entry</b><span>${account.qualifiers} qualifying ${account.qualifiers===1?'chip':'chips'}</span></div>
    <div class="options payment">${toggle('pay-bank',dollars(seriesEntry)+' from bank',!r.useChip)}
    ${btn('pay-chip','Use 1 chip',r.useChip?'selected':'',`aria-pressed="${r.useChip}" ${account.qualifiers?'':'disabled'}`)}</div>
    <p class="fine">${account.qualifiers?'A chip covers one entry and is spent when you start.':'Win a tournament to earn a qualifying chip.'}</p>
  </div>`
  return `<div class="field">
    <div class="label"><b>Total players</b><span>Including you</span></div>
    <div class="options">${tournamentSizes.map(n=>toggle('size'+n,n,r.players===n)).join('')}</div>
  </div>
  <div class="entry-fields">
    <div><div class="label"><b>Buy-in</b></div>${step('buy-in',dollars(r.buyIn),r.buyIn===buyIns[0],r.buyIn===buyIns.at(-1))}</div>
    <div><div class="label"><b>Starting chips</b></div>${step('stack',money(stacks[r.stack]))}</div>
  </div>
  <div class="award">${icon('cup')}<span>Winner takes <strong>${dollars(tournamentPrize(r.players,r.buyIn))}</strong><small>Plus 1 World Series qualifying chip</small></span></div>`
}

function lobby(){
  clearTimeout(botTimer)
  inLobby=true
  opening=null;comparison=null
  const r=config,t=r.tournament,series=t&&r.series,bb=stakes[r.stake],tm=r.clock==='timer'
  const interval=intervals[r.clock][r.pace]+(tm?' min':' hands')
  const resume=game&&!game.finished
  if(!account.qualifiers)r.useChip=false
  const tier=stakesInfo[r.stake],locked=!account.canStart(r,game)
  const odds=tier.name+' · '+(r.stake<2?Math.round(tier.easy*100)+'% easy':Math.round((1-tier.medium)*100)+'% hard')
  const cost=series&&r.useChip?'1 chip':dollars(entryCost(r))
  const newLabel=locked?'Bank · '+cost+' required':t?(resume?'New · ':'Enter · ')+cost:resume?'New game':'Start game'
  app.innerHTML=`<section class="lobby">
    <header class="brand">
      <img src="./mojo.webp" width="800" height="800" alt="">
      <h1>Mojo’s <span>Poker</span></h1>
      <div class="subtitle">Texas Hold’em <span class="version" aria-label="Version ${version}">v${version}</span></div>
      <button id="update" data-do="update" type="button" ${readyVersion>version?'':'hidden'}>Reload for v${readyVersion}</button>
      ${recordsBar()}
    </header>
    <section class="config ${t?'tourney':''}" aria-label="Set up game">
      <div class="config-head"><h2>Set up game</h2>${circle('help','How to play and install','help')}</div>
      <div class="field">
        <div class="label"><b>Game type</b>${btn('coach','Coach Says · '+coachName()+' ›','coach-link')}</div>
        <div class="modes">${toggle('cash',icon('chips')+'Cash game',!t)}${toggle('tournament',icon('cup')+'Tournament',t&&!series)}${toggle('series',icon('belt')+'World Series',series)}</div>
      </div>
      ${t?tournamentFields(r):`<div class="field">
        <div class="label"><b>Opponents</b><span>${icon('shuffle')} ${odds}</span></div>
        <div class="options">${[2,3,4,5,6,7].map(i=>toggle('bots'+i,i,r.bots===i)).join('')}</div>
      </div>`}
      ${!t||series?`<div class="field">
        <div class="label"><b>${t?'Starting chips':'Blinds'}</b><span>${t?'Blinds start at 10 / 20':'Buy-in · '+dollars(bb*100)}</span></div>
        ${t?step('stack',money(stacks[r.stack])):step('stake',dollars(bb/2)+' / '+dollars(bb),r.stake===0,r.stake===stakes.length-1)}
      </div>`:''}
      ${t?`<div class="field"><div class="label"><b>Blinds rise every</b>${series?'':'<span>Start at 10 / 20</span>'}</div><div class="interval"><div class="options">${toggle('hands','Hands',!tm)}${toggle('timer','Timer',tm)}</div>${step('pace',interval)}</div></div>`:''}
      <div class="starts">${resume?btn('resume',`Resume · Hand #${game.hand}`,'primary'):''}
        ${btn(locked?'bank':'new',icon(locked?'chips':'cards')+newLabel,resume?'secondary':'primary')}</div>
      <div class="meta"><span>Play chips only</span><span id="ready">${hint()}</span></div>
    </section>
  </section>`
}
const card=(c,small=false,used=false)=>`<span class="card ${used?"used":""} ${[1,2].includes(Math.floor(c/13))?'red':''} ${small?'little':''}" aria-label="${face(c)}"><b>${ranks[c%13]}</b><span>${suits[Math.floor(c/13)]}</span></span>`
const coin='<i class="coin" aria-hidden="true"></i>'
const dealer='<span class="dealer">D</span>'
const skills=['Easy','Medium','Hard']
function badge(skill){
  const label=`Level ${skill+1} · ${skills[skill]}`
  return `<i class="skill tier${skill}" title="${label}" aria-label="${label}">${skill+1}</i>`
}
function emblem(style){
  return `<i class="persona ${style}" title="${styles[style].name}">${icon(style)}</i>`
}
function styleGuide(){
  return `<h3>Opponent styles</h3><p>Tap a player’s name for their profile. The number measures skill. The symbol shows how they play.</p>
    <div class="style-list">${Object.entries(styles).map(([id,s])=>`<section>${emblem(id)}<div><b>${s.name}</b><p>${s.note}</p></div></section>`).join('')}</div>
    <p>After the hand, a bot may show a bluff, a strong hand or a tough fold for free. Tap their name or open the hand log for details. Only the cards actually dealt count.</p>`
}
function sharedCards(p,includeName=false){
  if(!game.ended||!p.shown)return ''
  const tag=includeName?p.name+' · '+p.shown.tag:p.shown.tag
  return `<section class="voluntary"><div>${p.hole.map(c=>card(c)).join('')}</div>
    <div><b>${tag} · ${describe(score(p.hole.concat(game.board)))}</b><p>${p.shown.reason}</p></div></section>`
}
function profilePanel(p){
  const profile=styles[p.style]
  return heading(p.name)+`<div class="guide profile-body">
    <section class="profile-banner">${emblem(p.style)}<div><b>${profile.name}</b>
      <span>${badge(p.skill)} ${skills[p.skill]} · ${showTypes[p.showmanship]}</span></div></section>
    ${sharedCards(p)}
    <h3>Playing style</h3><p>${profile.note}</p>
    <h3>Bluff tendency · ${profile.bluff[p.skill]}% base</h3>
    <p>That’s the starting chance when a weak hand can bet or raise to win by making everyone fold. Position and draws raise it. More opponents and bets to call lower it.</p>
    <h3>Showing cards · ${showTypes[p.showmanship]}</h3>
    <p>${['Usually keeps both cards hidden.','Occasionally shows an interesting hand.','Likes to show a bluff or a big laydown.'][p.showmanship]} Voluntary reveals are free and only happen after betting ends.</p>
  </div>`+btn('close','Back to table','primary')
}

const runShare=run=>run.pots.flat().reduce((total,a)=>total+a.amount,0)
function runSummary(){
  const totals=game.live.filter(p=>p.won).map(p=>p.name+' +'+money(p.won)).join(' · ')
  return `<p class="run-totals">${totals}</p>`+game.runouts.map((run,i)=>{
    const {board,pots}=run,amount=runShare(run)
    return `<section class="run-result">
      <h3>Run ${i+1}<span>${money(amount)} chips</span></h3>
      <div class="run-board">${board.map(c=>card(c)).join('')}</div>
      ${amount?'':'<p>All whole chips went to earlier runs.</p>'}
      ${pots.map((awards,j)=>awards.length?`<p>${j?'Side pot '+j:'Main pot'} · ${awards.map(a=>game.players[a.id].name+' +'+money(a.amount)).join(' · ')}</p>`:'').join('')}
      ${game.handsForRun(i).map(({player,score,amount})=>
        btn('view-run-'+i+'-'+player.id,`<b>${player.name} +${money(amount)}</b><span>${describe(score)} ›</span>`,'view-run',
          `aria-label="Show ${player.name}’s winning cards on run ${i+1}"`)).join('')}
    </section>`
  }).join('')
}
function handSummary(){
  if(game.runouts)return runSummary()
  const hands=game.winningHands
  if(!hands.length)return ''
  return `<section class="summary"><h3>${hands.length===1?'Winning hand':'Winning hands'}</h3>
    ${hands.map(({player:p,cards})=>{
      const row=cards.map(c=>card(c,false,p.hole.includes(c))).join('')
      const source=cards.every(c=>game.board.includes(c))?'Plays the board':'Gold marks hole cards'
      return btn('show'+p.id,`<span class="payout"><b>${p.name} +${money(p.won)}</b><span>${describe(p.score)}</span></span>
        <span class="five">${row}</span><span class="source">${source} · View on table</span>`,'winner-row')
    }).join('')}</section>`
}
function actionCaption(){
  const a=game.lastAction
  if(!a)return ''
  const amount=a.label==='Raise to'?a.total:a.amount
  const text=game.players[a.id].name+' · '+a.label+(amount?' '+money(amount):'')+(a.allIn?' · All in':'')
  return `<span class="recent" role="status">${text}</span>`
}
function animateMove(){
  const a=game.lastAction
  if(!a||!app.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const source=$(a.id?'.s'+a.id+' .plaque':'.pocket')
  source.animate([{filter:'brightness(1.5)'},{filter:'brightness(1)'}],{duration:400})
  if(!a.amount)return
  const table=$('.table'),pot=$('.pot')
  const center=el=>{
    const r=el.getBoundingClientRect()
    return [r.left+r.width/2,r.top+r.height/2]
  }
  const [sx,sy]=center(source),[tx,ty]=center(pot)
  const rect=table.getBoundingClientRect()
  const stack=document.createElement('div')
  stack.className='flying'
  stack.setAttribute('aria-hidden','true')
  stack.innerHTML=coin+'<b>+'+money(a.amount)+'</b>'
  stack.style.left=sx-rect.left+'px'
  stack.style.top=sy-rect.top+'px'
  table.append(stack)
  const path=(t,lift,scale)=>`translate(-50%,-50%) translate(${(tx-sx)*t}px,${(ty-sy)*t-lift}px) scale(${scale})`
  const animation=stack.animate([
    {opacity:0,transform:path(0,0,.75)},
    {opacity:1,transform:path(.1,4,1),offset:.16},
    {opacity:1,transform:path(.6,13,1),offset:.66},
    {opacity:0,transform:path(1,0,.72)}
  ],{duration:480,easing:'ease-in-out',fill:'both'})
  animation.onfinish=()=>stack.remove()
  pot.animate([{transform:'scale(1)'},{transform:'scale(1.09)'},{transform:'scale(1)'}],{delay:360,duration:230})
}

function playbackChips(p,award){
  if(award)return '+'+money(award)
  const before=p.stack-p.won
  return before?money(before):'All in'
}
function opponent(p,focus,frame){
  const active=!game.ended&&game.actor===p.id
  const playing=p.hole.length&&!p.fold
  const shown=game.ended&&p.shown
  const reveal=shown||playing&&(game.showdown||game.revealed?.id===p.id)
  const bet=!game.ended&&playing&&p.round
  const won=frame?frame.awards[p.id]:p.won
  const chips=frame?playbackChips(p,won):money(p.stack)
  let tag=''
  if(!frame){
    if(shown)tag=shown.tag
    else if(game.ended&&playing)tag=won?'+'+money(won):p.stack?'':'Out'
    else tag=p.status.replace('Raise to','Raise')+(bet?' '+money(p.round):'')
  }
  const cards=reveal?p.hole.map(c=>card(c,true,focus?.cards.includes(c))).join(''):playing?'<i></i><i></i>':''
  return `<div class="seat s${p.id} ${active?'active':''} ${shown?'showing':playing?'':'dim'} ${won?'won':''}">
    <div class="backs">${cards}</div>
    ${btn('player-'+p.id,`${emblem(p.style)}<b>${badge(p.skill)}${p.name}</b><span>${chips}</span>`,'plaque',
      frame?'inert':`aria-haspopup="dialog" aria-label="${p.name}, ${chips} chips, ${skills[p.skill]}, ${styles[p.style].name}. View profile"`)}
    ${p.id===game.dealer?dealer:''}${tag?`<small>${tag}</small>`:''}
  </div>`
}
function clockText(){
  if(game.level===game.levels.length-1)return 'Final level'
  const left=(game.level+1)*game.duration-(game.timed?game.elapsed:game.hand)
  if(left<=0)return 'Up next deal'
  const s=Math.ceil(left/1000)
  return game.timed?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):left+' more hand'+(left===1?'':'s')
}
function tick(){
  const time=performance.now()
  if(!paused&&!inLobby&&game?.timed&&!game.finished){
    game.elapsed+=time-baseline
    const label=$('#clock')
    if(label)label.textContent=clockText()
  }
  baseline=time
}
function schedule(){
  clearTimeout(botTimer)
  if(!inLobby&&!paused&&!modal.open&&game&&!game.ended&&!game.runLimit&&game.actor!==0){
    botTimer=setTimeout(()=>{
      if(modal.open||paused||inLobby)return
      game.bot();table(true)
    },game.hero.fold||!game.hero.stack?(game.lastAction?.amount?540:300):720)
  }
}
function felt(board,focus,frame){
  const g=game,h=g.hero
  let caption
  if(focus)caption=`<span class="winner-label">${focus.player.name} · ${describe(focus.score)}</span>`
  else if(g.runLimit)caption=`<span class="winner-label">Table request · ${g.runLimit} runs</span>`
  else if(frame)caption=`<span>${frame.street}</span>`
  else caption=`<span>${g.street}</span>${g.ended?'':actionCaption()}`
  return `<div class="felt"></div>
      ${g.players.slice(1).map(p=>opponent(p,focus,frame)).join('')}
      <div class="center">
        <div class="pot">${coin}${frame&&!frame.splash?'Share '+money(frame.share):'Pot '+money(g.pot)}</div>
        ${frame?.splash?`<div class="run-splash">Run it <em>${g.runouts.length}</em> times</div>`:''}
        <div class="board${frame?.dealing?' deal-'+board.length:''}">${Array.from({length:5},(_,i)=>board.length>i?card(board[i],false,focus?.cards.includes(board[i])):'<i>♠</i>').join('')}</div>
        <div class="street">${caption}</div>
      </div>
      <div class="pocket ${h.fold?'dim':''}">${h.hole.map(c=>card(c,false,focus?.cards.includes(c))).join('')}
        ${!g.dealer?dealer:''}${h.round&&!g.ended?'<small>'+(['Post','BB','SB'].includes(h.status)?h.status+' ':'')+money(h.round)+'</small>':''}</div>`
}

// The hand is already saved and settled. Only the visible cards and this
// board's awards change during playback, even on a replay after a reload.
let playback=null
function* runFrames(g){
  const shared=g.sharedCount
  yield {index:0,count:shared,splash:true,street:'All in',delay:1350}
  for(const [index,run] of g.runouts.entries()){
    const base={index,share:runShare(run)}
    yield {...base,count:shared,street:'Run '+(index+1),delay:550}
    for(const [count,street] of [[3,'Flop'],[4,'Turn'],[5,'River']]){
      if(count>shared)yield {...base,count,street,dealing:true,delay:count===3?1150:950}
    }
    yield {...base,count:5,street:'Showdown',show:true,delay:1750}
  }
}
function playRuns(){
  clearTimeout(botTimer)
  advice=null
  const g=game
  playback={frames:runFrames(g)}
  app.innerHTML=`<section class="game playback">
    <header class="bar"><div><b class="run-number"></b><div class="run-track" aria-hidden="true"></div></div></header>
    <div class="table count${g.players.length-1}${g.big>=100?' series-table':''}"></div>
    <div class="hero"><b><img src="./mojo.webp" alt="" width="28" height="28">You ${coin} <strong></strong></b>
      <span></span></div>
    <section class="controls">
      <div class="play-line"><div class="status" role="status"></div></div>
      <div class="actions">${btn('skip-runs','Skip to results','review')}</div>
    </section>
  </section>`
  nextFrame()
}
function nextFrame(){
  const frame=playback.frames.next().value
  if(!frame)return finishRuns()
  playback.delay=frame.delay
  const {index,count,show,splash}=frame
  const g=game,h=g.hero,n=g.runouts.length
  const board=g.runouts[index].board.slice(0,count)
  const hands=show?g.handsForRun(index):[]
  frame.awards=Object.fromEntries(hands.map(w=>[w.player.id,w.amount]))
  $('.table').innerHTML=felt(board,hands[0],frame)
  $('.run-number').textContent=splash?'Cash game · #'+g.hand:'Run '+(index+1)+' of '+n
  $('.run-track').innerHTML=g.runouts.map((_,i)=>`<i class="${splash||i>index?'':i===index?'current':'done'}"></i>`).join('')
  $('.hero span').textContent=h.fold?'Folded':describe(score(h.hole.concat(board)))
  $('.hero strong').textContent=playbackChips(h,frame.awards[0])
  let status=g.live.length+' players · Pot '+money(g.pot)
  if(splash)status=g.live.length+' players remaining'
  if(show){
    if(!hands.length)status='No whole chips'
    else if(hands.length===1)status=hands[0].player.name+' +'+money(frame.share)
    else status='Split pot · '+money(frame.share)
  }
  $('.status').textContent=status
  scheduleFrame()
}
function scheduleFrame(){
  if(!playback)return
  clearTimeout(playback.timer)
  if(!paused)playback.timer=setTimeout(nextFrame,playback.delay)
}
function finishRuns(){
  clearTimeout(playback.timer)
  playback=null
  table(false,null,game.runouts.length-1)
  popup('runs')
}
function table(animate=false,selected=null,runIndex=0){
  if(inLobby)baseline=performance.now()
  inLobby=false
  tick();save()
  if(animate&&game.runouts)return playRuns()
  const g=game,h=g.hero,turn=!g.ended&&g.actor===0
  const board=g.runouts?.[runIndex]?.board??g.board
  const hands=g.handsForRun(runIndex)
  const focus=hands.find(w=>w.player.id===selected)||hands[0]
  const l=turn?g.limits:null
  advice=turn&&account.coachOn?recommend(g.coachView(),account.coachStyle):null
  const hand=describe(score(h.hole.concat(board)))
  let actions='',status=''
  if(g.ended){
    status=g.result
    if(g.finished){
      status=g.rules.series?(h.stack?'Belt #'+account.belts+' won!':'Finished #'+g.field.place+' of '+g.totalPlayers):
        h.stack?'Champion!':g.field?'Finished #'+g.field.place+' of '+g.totalPlayers:'Eliminated · '+g.result
      if(g.prize)status+=' · '+dollars(g.prize)
      if(!g.rules.series&&h.stack)status+=' + 1 qualifying chip'
      actions=g.rules.series?btn('belts','Belts','review')+btn('home','Lobby','primary'):btn('home','Back to lobby','primary')
    }else if(!h.stack&&account.balance<g.buy){
      actions=btn('bank','Bank · Rebuy '+dollars(g.buy),'primary')
    }else actions=btn('deal',h.stack?'Next hand':'Rebuy · '+dollars(g.buy),'primary')
    if(g.field?.note&&!g.finished)actions=btn('deal',g.field.tables.length===1?'Final table':'Join table '+g.field.table,'primary')
    const offer=account.offers&&g.revealOffer
    if(offer)actions=btn('peek','See cards · '+(g.rules.tournament?money(offer.price):dollars(offer.price)),'review')+actions
    if(g.revealed){
      const p=g.players[g.revealed.id]
      status=p.name+' shows '+p.hole.map(face).join(' ')+' · Paid '+costText(g.revealed.price)
    }
    if(!focus&&g.players.some(p=>p.shown))actions=btn('log','Shown cards','review')+actions
    if(g.runouts){
      status='Run '+(runIndex+1)+' of '+g.runouts.length+' · '+(h.won?'You won '+money(h.won)+' total':'Pot '+money(g.pot))
      actions=btn('runs','All runs','review')+actions
    }else if(focus)actions=btn('log',hands.length===1?'Best five':'Winners','review')+actions
  }else if(g.runLimit){
    status='All in · How many times?'
    actions=Array.from({length:g.runLimit},(_,i)=>
      btn('run-'+(i+1),['Once','Twice','3 times','4 times'][i],'run-choice')).join('')
  }else{
    status=turn?(l.call?'Your turn · '+money(l.call)+' to call':'Your turn'):g.acting.name+' is thinking…'
    const facingBet=g.current>h.round
    const left=facingBet?'fold':'check'
    actions=btn(left,facingBet?'Fold':'Check',left,turn?'':'disabled')+
      btn('call','Call','call',turn&&l.call>0?`data-price="${money(l.call)}" aria-label="Call ${money(l.call)}"`:'disabled')+
      btn('raise','Raise','primary',turn&&l.raise?'':'disabled')
  }
  app.innerHTML=`<section class="game">
    <header class="bar">${circle('menu','Game menu','menu')}
      ${g.field?seriesHeader(g):`<div><b>${g.rules.tournament?'Tournament':'Cash game'} · #${g.hand}</b>
      <span>${money(g.big/2)} / ${money(g.big)} ${g.rules.tournament?' · <span id="clock">'+clockText()+'</span>':'blinds'}</span></div>`}
      ${circle('log','Hand log','log')}</header>
    <div class="table count${g.players.length-1}${g.field||g.big>=100?' series-table':''}">
      ${felt(board,focus)}
    </div>
    <div class="hero"><b><img src="./mojo.webp" alt="" width="28" height="28">You ${coin} <strong>${money(h.stack)}</strong></b>
      <span>${h.fold?'Folded':hand}</span></div>
    <section class="controls">
      <div class="play-line" aria-live="polite">${advice?coachTip(advice):`<div role="status" class="status">${status}</div>`}${oddsButton()}</div>
      <div class="actions">${actions}</div>
    </section>
  </section>`
  if(animate)animateMove()
  schedule()
}
function heading(title){return `<header><h2 id="dialog-title">${title==='Mojo’s Poker'?'<img src="./mojo.webp" width="38" height="38" alt="">':''}${title}</h2>${circle('close','Close','close')}</header>`}
function popup(kind,seat){
  clearTimeout(botTimer)
  screen=kind
  let html=''
  if(kind==='profile'){
    html=profilePanel(game.players[seat])
  }else if(kind==='coach'){
    html=coachPanel()
  }else if(kind==='explain'){
    html=explainPanel(advice)
  }else if(kind==='belts'){
    html=beltsPanel()
  }else if(kind==='prizes'){
    html=prizePanel()
  }else if(kind==='standings'){
    html=standingsPanel()
  }else if(kind==='join'){
    html=entryPanel()
  }else if(kind==='unlock'){
    html=unlockPanel()
  }else if(kind==='odds'){
    html=oddsPanel()
  }else if(kind==='bank'||kind==='deposits'){
    html=bankPanel(kind==='deposits')
  }else if(kind==='transfer'){
    html=transferPanel()
  }else if(kind==='confirm-transfer'){
    html=heading('Restore progress?')+'<h3>Incoming save</h3>'+progressSummary(incoming)+
      '<h3>Current save</h3>'+progressSummary({account,game})+
      '<p>This replaces the game and history under this icon. Saves don’t merge. Your current save becomes the new pre-transfer backup.</p>'+
      '<p id="restore-error" class="fine" role="alert"></p>'+btn('restore-save','Restore save','primary')+btn('cancel-transfer','Cancel')
  }else if(kind==='tiers'){
    html=tiersPanel()
  }else if(kind==='results'){
    html=resultsPanel()
  }else if(kind==='deposit'){
    html=heading('Add play money?')+`<p>Add ${dollars(topUp)} to your local bank for free. This deposit will be recorded. No real money is involved.</p>`+
      btn('credit','Deposit '+dollars(topUp),'primary')+btn('bank','Cancel')
  }else if(kind==='cashout'){
    html=heading('Leave the table?')+'<p>'+exitText()+'</p>'+btn('leave','Cash out '+dollars(game.hero.stack),'primary')+btn('close','Cancel')
  }else if(kind==='peek'){
    const offer=game.revealOffer
    html=heading(offer.winner.name+' offers to show')+
      `<p>“Want to see my cards for ${costText(offer.price)}?”</p>
      <p class="fine">This comes from your stack. You’ll have ${money(game.hero.stack-offer.price)} chips left.</p>`+
      btn('pay','Pay '+costText(offer.price)+' & show','primary')+btn('close','No thanks')
  }else if(kind==='raise'){
    const l=game.limits
    target=l.min
    const increments=[1,game.big,game.big*5,game.big*10]
    const stepLabel=n=>n>=100000&&n%1000===0?money(n/1000)+'k':money(n)
    html=`<header><h2 id="dialog-title">${l.current?'Raise to':'Bet'}</h2><strong id="amount" aria-live="polite"></strong></header>
      <div class="four presets">${['½ Pot','Pot','2× Pot','All In'].map((name,i)=>btn('pot'+i,name)).join('')}</div>
      <div class="four steps">${[1,-1].map(sign=>increments.map(n=>btn('delta'+n*sign,(sign===1?'+':'−')+stepLabel(n))).join('')).join('')}</div>
      <div class="bounds">${btn('min','Min '+money(l.min))}${advice?.target?btn('suggested','Coach '+money(advice.target)):''}${btn('pot3','Max '+money(l.max))}</div>
      <div class="confirm">${btn('close','Cancel')}${btn('bet','Confirm','primary')}</div>`
  }else if(kind==='menu'){
    const net=game.hero.stack-game.invested
    html=heading('Mojo’s Poker')+`<p>${game.rules.tournament?'Level '+(game.level+1)+' · Blinds rise every '+intervals[game.rules.clock][game.rules.pace]+(game.timed?' min':' hands'):
      'Buy-ins '+dollars(game.invested)+(game.ended?' · Net '+(net>=0?'+':'−')+dollars(Math.abs(net)):'')}</p>`+
      (cashGame(game)?`<div class="bank-actions">${btn('bank','Bank '+dollars(account.balance))}${btn('cashout','Cash out')}</div>`:game.field?
        '<div class="bank-actions">'+btn('standings','Standings')+(game.rules.series?btn('prizes','Payouts'):btn('results','Results'))+'</div>':btn('results','Tournament results'))+
      (game.rules.series?btn('belts','World Series belts · '+account.belts):game.rules.tournament&&game.rules.buyIn?
        `<p class="fine">${game.totalPlayers} players · ${dollars(game.rules.buyIn)} buy-in · ${dollars(tournamentPrize(game.totalPlayers,game.rules.buyIn))} to win</p>`:'')+
      btn('coach','Coach Says · '+coachName()+' ›')+
      btn('offers','Show-card offers · '+(account.offers?'On':'Off'),'offer-toggle',`aria-pressed="${account.offers}"`)+
      btn('log','Hand log')+btn('help','How to play & install')+btn('home','Save & return to lobby')+btn('close','Resume','primary')
  }else if(kind==='runs'){
    html=heading('All '+game.runouts.length+' runs')+'<div class="guide">'+runSummary()+
      '</div><div class="bank-actions">'+btn('replay-runs','Replay')+btn('close','Back to table','primary')+'</div>'
  }else if(kind==='log'){
    html=heading('Hand #'+game.hand)+`<div class="history">${handSummary()}${game.players.map(p=>sharedCards(p,true)).join('')}${game.log.map(line=>`<div>${line}</div>`).join('')}</div>`+btn('close','Close','primary')
  }else if(kind==='replace'){
    html=heading('Start a new game?')+'<p>'+exitText()+'</p>'+btn('start',config.tournament?'Enter · '+(config.series&&config.useChip?'1 qualifying chip':dollars(entryCost(config))):'Start new game','primary')+btn('close','Cancel')
  }else if(kind==='help'){
    html=heading('Mojo’s Poker')+`<div class="guide">
      <h3>Texas Hold’em</h3><p>Make your best five-card hand using any combination of your two cards and the five shared cards. The last player standing or the best hand at showdown wins.</p>
      <h3>Opponent levels</h3><p class="legend">${skills.map((label,i)=>`<span>${badge(i)} ${label}</span>`).join('')}</p>
      ${styleGuide()}
      <h3>Run it more than once</h3><p>In cash games, once betting ends with an all-in before the river, choose one run or any number the remaining players agree to. Everyone accepts two. Aggressors and tricksters may request three or four. If you folded, the bots agree among themselves.</p>
      <p>Each run keeps the exposed cards and draws the rest from the same deck. Each pot splits separately across runs. Earlier runs receive any odd chips. Ties split clockwise starting left of the dealer. Use Skip to results to jump to the summary. Tap Replay to watch again or tap a winner to see their best five.</p>
      <h3>Showdown</h3><p>Raised community cards and gold outlines show the winning five. Open Best five or Winners to review every payout and tap a hand to highlight it on the table.</p>
      <h3>Coach Says</h3><p>Tap the suggestion on your turn to see why. Change styles or turn off advice in the game menu. To use a suggested bet size, open Raise and tap Coach, then confirm your bet. Coaching is free in all formats.</p>
      <h3>Betting</h3><p>The left button checks for free or folds when facing a bet. The middle button calls. Raise on the right opens the chip controls for bets and raises. Pot sizes use the pot after your call. Confirm the total to commit chips. Fold gives up this hand.</p>
      <h3>Game types</h3><p>Cash games have fixed blinds and rebuys. Use the blind controls to choose a table from $1/$2 to $500/$1,000. Tap Bank, then Table levels for buy-ins and bankroll minimums. Tournament blinds rise on the next deal after the selected interval. The timer pauses when you leave the table or hide the app.</p>
      <h3>Tournaments</h3><p>Your buy-in comes from the cash bank. Starting chips have no cash value. First place wins double all buy-ins plus one World Series qualifying chip. Resuming is free. Replacing a tournament forfeits the entry.</p>
      <h3>World Series</h3><p>Pay $1,000 or spend one qualifying chip. The top 50 of 500 share $500,000. Each table plays one hand per deal at the same blinds. Tap the player count for your rank and the chip standings.</p>
      <p>Tables close when everyone fits at fewer tables. Displaced players draw seats. To balance tables, the next big blind moves to the big blind at a shorter table. The last eight or fewer redraw for the final table. Win the event for a belt.</p>
      <h3>Joining a cash game</h3><p>Opponents have already been playing. Your 100 big blind buy-in includes one live big blind on entry. Post now, or skip ahead to your natural big blind. You only pay once and can check if nobody raises.</p>
      <h3>Heads-up odds</h3><p>Tap Odds when only you and one opponent are in the hand. Select a guess to see the chances of winning or tying at showdown. Matching hands are equally likely. Choose Pocket pair to test a specific rank. Draws are available on the flop and turn when possible.</p>
      <p>Cash games charge your bank once per hand at 3% of the pot rounded up, capped at one big blind. Further guesses in that hand and all tournament use are free.</p>
      <h3>Cash bank</h3><p>You start with $1,000 in play money. Tap Bank for deposits, transactions and table levels. Saving a game keeps your stack at the table. Cash out to return it to your bank. Tournament chips are separate.</p>
      <h3>Show-card offers</h3><p>After everyone else folds, a winning opponent may offer to show both cards. Pay 3% of the pot rounded up, capped at one big blind, from your table stack. Skip for free with Next hand. Turn offers off in the game menu.</p>
      <h3>Play on iPhone</h3><p>In Safari, tap Share, then Add to Home Screen. Choose Mojo’s Poker as the name and enable Open as Web App if shown. Launch once online and check for “Ready offline” in the lobby. Hands save automatically in this browser or installed app. A new Home Screen icon may start with a separate save. Use Bank › Transfer progress in the lobby before switching icons. Clearing site data removes the save.</p>
      </div>`+btn('close','Got it','primary')
  }
  modal.className=kind;modal.innerHTML=html
  if(!modal.open)modal.showModal()
  if(kind==='log')$('.history').scrollTop=0
  if(kind==='raise')setTarget(target)
  if(kind==='odds')chooseGuess(comparison.selection)
}
function setTarget(amount){
  const {min,max,current}=game.limits
  target=Math.max(min,Math.min(max,amount))
  $('#amount').textContent=money(target)
  $('[data-do=bet]').textContent=(target===max?'All in ':current?'Raise to ':'Bet ')+money(target)
}
function close(){
  calculation++
  screen=''
  incoming=null
  modal.close()
  schedule()
}
function dispatch(a){
  if(playback){
    if(a==='skip-runs')finishRuns()
    return
  }
  const r=config
  if(a==='update'&&inLobby&&readyVersion>version)return location.reload()
  if(a==='close')return close()
  if(inLobby){
    if(a==='transfer'||a==='cancel-transfer'){incoming=null;return popup('transfer')}
    if(screen==='transfer'&&a==='copy-save')return copySave()
    if(screen==='transfer'&&['preview-save','undo-transfer','older-save'].includes(a))return reviewSave(a)
    if(screen==='confirm-transfer'&&a==='restore-save'&&incoming)return restoreSave()
  }
  if(a.startsWith('player-')&&!inLobby){
    const seat=Number(a.slice(7))
    if(seat>0&&game.players[seat])return popup('profile',seat)
  }
  if(a==='coach')return popup('coach')
  if(a==='explain'&&advice&&!inLobby)return popup('explain')
  if(screen==='coach'&&(a==='coach-toggle'||a.startsWith('style-'))){
    if(a==='coach-toggle')account.coachOn=!account.coachOn
    else if(Object.hasOwn(coaches,a.slice(6))){
      account.coachStyle=a.slice(6)
      account.coachOn=true
    }
    if(inLobby){save();lobby()}
    else table()
    return popup('coach')
  }
  if(a==='suggested'&&screen==='raise'&&advice?.target)return setTarget(advice.target)
  if(a==='odds'&&!inLobby&&game?.headsUp)return popup(game.oddsPrice?'unlock':'odds')
  if(a==='unlock'&&screen==='unlock'&&account.unlockOdds(game)){
    save()
    table()
    return popup('odds')
  }
  if(a.startsWith('guess-')&&screen==='odds'&&game.headsUp&&!game.oddsPrice){
    chooseGuess(a.slice(6))
    return
  }
  if(['bank','deposits','tiers','deposit','results','belts','standings','prizes'].includes(a))return popup(a)
  if(a==='credit'&&screen==='deposit'){
    account.deposit()
    if(inLobby){save();lobby()}
    else table()
    return popup('bank')
  }
  if(a==='cashout'&&cashGame(game))return popup('cashout')
  if(a==='leave'&&screen==='cashout'&&account.cashOut(game)){
    game=null
    close();save();lobby();return
  }
  if(a==='offers'&&screen==='menu'){
    account.offers=!account.offers
    table()
    return popup('menu')
  }
  if(a==='peek'&&account.offers&&game?.revealOffer)return popup('peek')
  if(a==='pay'&&screen==='peek'&&account.offers&&game.reveal()){
    close();table();return
  }
  if(!inLobby&&game?.runLimit&&a.startsWith('run-')){
    if(!modal.open&&game.chooseRuns(Number(a.slice(4))))table(!!game.runouts)
    return
  }
  if(!inLobby&&game?.runouts){
    if(a==='runs')return popup('runs')
    if(a==='replay-runs'&&screen==='runs'){
      close()
      return playRuns()
    }
    if(a.startsWith('view-run-')){
      const [index,id]=a.slice(9).split('-').map(Number)
      if(!game.runouts[index])return
      close()
      return table(false,id,index)
    }
  }
  if(a==='raise'&&game?.runLimit)return
  if(a.startsWith('show')&&game?.showdown){
    close()
    table(false,Number(a.slice(4)))
    return
  }
  if(['log','menu','help','raise'].includes(a))return popup(a)
  if(a==='new'&&game&&!game.finished)return popup('replace')
  if((a==='new'||a==='start')&&!r.tournament){
    if(!account.canStart(r,game))return popup('bank')
    opening=cashOpening(r)
    return popup('join')
  }
  const joining=(a==='sit'||a==='waitBB')&&screen==='join'&&opening
  if(a==='new'||a==='start'||a==='resume'||joining){
    if(a!=='resume'){
      if(a==='waitBB')opening.dealer=r.bots-1
      const next=account.start(r,game,joining?opening:null)
      opening=null
      if(!next)return popup('bank')
      game=next
    }
    if(modal.open)close()
    table();return
  }
  if(a==='home'){tick();close();save();lobby();return}
  if(inLobby){
    if(['cash','tournament','series'].includes(a)){
      r.tournament=a!=='cash'
      r.series=a==='series'
    }
    if(a==='timer'||a==='hands')r.clock=a
    if(a.startsWith('size'))r.players=Number(a.slice(4))
    if(a==='pay-bank'||a==='pay-chip')r.useChip=a==='pay-chip'&&account.qualifiers>0
    if(a==='buy-in+'||a==='buy-in-'){
      const index=buyIns.indexOf(r.buyIn)+(a.endsWith('+')?1:-1)
      r.buyIn=buyIns[Math.max(0,Math.min(index,buyIns.length-1))]
    }
    if(a.startsWith('bots'))r.bots=Number(a.slice(4))
    const k=a.slice(0,-1)
    if(k==='stake'){
      const next=r.stake+(a.endsWith('+')?1:-1)
      r.stake=Math.max(0,Math.min(stakes.length-1,next))
    }
    if(k==='pace'||k==='stack'){
      const size=k==='pace'?intervals[r.clock].length:stacks.length
      r[k]=(r[k]+(a.endsWith('+')?1:-1)+size)%size
    }
    save();lobby();return
  }
  if(a==='deal'&&game.ended){
    tick()
    if(!account.next(game))return popup('bank')
    table();return
  }
  if(game.ended||game.actor!==0)return
  if(a.startsWith('delta'))return setTarget(target+Number(a.slice(5)))
  if(a==='min')return setTarget(game.limits.min)
  if(a.startsWith('pot')){
    const l=game.limits
    return setTarget(a==='pot3'?l.max:l.current+Math.floor((game.pot+l.call)*[.5,1,2][Number(a[3])]))
  }
  // Keep the tap's intent even when a new bet arrives during the gesture.
  if((a==='call'||a==='fold')&&game.limits.call===0)return
  if(['check','call','fold','bet'].includes(a)){
    if(a==='bet')close()
    game.act(a==='bet'?target:a)
    table(true)
  }
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button[data-do]')
  if(!button||button.disabled)return
  const a=button.dataset.do
  dispatch(a)
  if(inLobby&&!modal.open&&event.detail===0)document.querySelector('[data-do="'+a+'"]')?.focus()
})
modal.addEventListener('cancel',event=>{event.preventDefault();close()})
function suspend(){tick();paused=true;clearTimeout(botTimer);scheduleFrame();save()}
function wake(){baseline=performance.now();paused=false;schedule();scheduleFrame()}
document.addEventListener('visibilitychange',()=>document.hidden?suspend():wake())
window.addEventListener('pagehide',suspend)
window.addEventListener('pageshow',wake)
setInterval(()=>{if(game?.timed&&!paused&&!inLobby){tick();save()}},1000)
save()
lobby()
if('serviceWorker' in navigator){
  const workers=navigator.serviceWorker
  const checkVersion=()=>workers.controller?.postMessage('river-club-version')
  workers.addEventListener('controllerchange',checkVersion)
  workers.addEventListener('message',event=>{
    const current=event.data?.riverClubVersion
    if(event.source!==workers.controller||!Number.isSafeInteger(current))return
    readyVersion=current
    const update=$('#update')
    if(update){
      update.hidden=current<=version
      update.textContent='Reload for v'+current
    }
  })
  workers.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
    checkVersion()
    offline=true
    if($('#ready'))$('#ready').textContent=hint()
  }).catch(()=>{if($('#ready'))$('#ready').textContent='Online only'})
}
