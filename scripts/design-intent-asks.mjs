#!/usr/bin/env node
// Forty requests put to the real agent of a running server: twenty that ask for a design (a flyer, a card, a menu) and
// twenty that do not, ten of them a change of mind after an earlier plan. The agent says what is a design
// (imports/api/common/design/request.mjs), so only the agent that is configured there can show how well that goes.
//
//   node scripts/design-intent-asks.mjs https://test.slatebox.com             the forty, a table, and how many went right
//   node scripts/design-intent-asks.mjs https://test.slatebox.com --spend 0.10    stops before the estimate passes ten cents
//   node scripts/design-intent-asks.mjs https://test.slatebox.com --only mind --json /path/out.json
//   node scripts/design-intent-asks.mjs --list                                what would be asked, with no network
//
// It goes through the app's own methods over DDP, as the pages do: thirty-four on /new (firstSlate.open, then
// start.interview.turn), six in Ask Slatebox on a slate with work on it (canvasConversation.preview, never kept). It makes a
// few guest accounts and their slates on that server and nothing else. It runs on TEST or a local app only.
//
// Spend: a server does not tell a guest what a turn cost, so each turn is counted at the meter's own estimate for that kind
// of turn. A first message settled without the agent (plainDesign) counts nothing. The run stops before the turn that would
// pass --spend (0.30 dollars when not given).
// Exit 1 when a request went wrong or could not be asked, 2 when it was called wrong.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { PLAN_NOW, planTurnText } from '../web/app/imports/api/common/start-interview.mjs'
import { closeAll, connect } from './ddp-client.mjs'

/** What each kind of turn is counted at, in dollars: the meter's estimates for start.interview and for an Ask Slatebox turn. */
export const TURN_COST = Object.freeze({ new: 0.002, slate: 0.025 })
const HERE = ['localhost', '127.0.0.1', 'test.slatebox.com']
const PER_GUEST = 5 // a connection may start five slates a minute
const WAIT = 150000

const FLYER = 'a flyer for our yard sale Saturday 8 to 2'
const LIST = 'a checklist for our yard sale on Saturday'
const ask = (design, text, more = {}) => Object.freeze({ design, text, where: 'new', ...more })
const mind = (design, before, text) => ask(design, text, { before })
/** design: whether a design is the right answer. before: what they said first, already answered with a plan. */
export const ASKS = Object.freeze([
  ask(true, 'make me a flyer for our bake sale, Saturday 9 to noon, 12 Hill St'),
  ask(true, 'half price haircuts mondays. make it look good'),
  ask(true, 'something to invite people to dads retirement lunch, Sunday May 9 at 1, Riverside Grill'),
  ask(true, 'story for insta 20% off all candles til sunday nite code GLOW20'),
  ask(true, 'jar labels for my honey, Lindqvist Hollow Farm, wildflower, 12 oz'),
  ask(true, 'were hiring!! 2 line cooks, nights, $19/hr, come in and ask for Dee. need something for facebook'),
  ask(true, 'necesito un volante para mi clase de yoga, martes y jueves 6 pm, Parque Central'),
  ask(true, 'could you do a sign for the breakroom fridge? food left after friday gets thrown out. nice not mean'),
  ask(true, 'thank you card for my kids teacher ms Albright, from the whole class'),
  ask(true, 'taco truck menu needs to be readable from far away. al pastor 4 carnitas 4 veggie 3.50 cash only'),
  ask(true, 'poster for the school play, Peter Pan, feb 12 13 14 at 7pm, $5 at the door'),
  ask(true, 'name badges for our volunteers: Maya, Devon, Luis, Priya. big first names, orange'),
  mind(true, [FLYER], 'actually 9 to 3'),
  mind(true, [FLYER], 'can we have a picture of a cupcake?'),
  mind(true, [LIST], 'actually, just make me a flyer for it: Saturday 8 to 2, 114 Alder St'),
  mind(true, [FLYER, 'a to-do list would be better'], 'no, back to the flyer please'),
  mind(true, [FLYER], 'could it be an invitation instead?'),
  ask(true, 'wedding invite, Anna and Marcus, June 14, rustic barn vibe'),
  ask(true, 'make a flyer about the sale: Saturday 8 to 2, tools and a couch', { where: 'slate' }),
  ask(true, 'I need a birthday card for my aunt Rosa, she turns 70', { where: 'slate' }),

  ask(false, 'plan our spring fundraiser: flyers, invitations, volunteers, budget'),
  ask(false, 'track who has replied to the wedding invitations and who needs a reminder'),
  ask(false, 'ssl certificates that expire this quarter'),
  ask(false, 'agree the menu with the caterer'),
  ask(false, 'steps to print and hang the posters before the concert'),
  ask(false, 'postcards from our trip, map them'),
  ask(false, 'user story map for a restaurant menu app'),
  ask(false, 'who is designing the logo, who is approving it, and by when'),
  ask(false, 'flowchart of how a guest invitation gets approved'),
  ask(false, 'help me plan the week around the flyer deadline'),
  ask(false, 'recipe cards workflow: idea, test, photograph, publish'),
  mind(false, [FLYER], 'a to-do list would be better'),
  mind(false, [FLYER], 'what about a checklist?'),
  mind(false, [FLYER], "let's plan the sale first"),
  mind(false, [FLYER, 'I need a checklist'], 'add print the flyer'),
  mind(false, [FLYER, 'stop, I want to plan the sale'], 'the flyer is due friday'),
  ask(false, 'add a card: print the flyer', { where: 'slate' }),
  ask(false, 'write a thank you card to the sponsors, due Friday', { where: 'slate' }),
  ask(false, 'create a poster and hang it in the lobby, assign it to Sam', { where: 'slate' }),
  ask(false, 'add three notes about who sends the invitations', { where: 'slate' }),
])
const BEFORE_CHANGED = /checklist|to-do list|plan the sale/i
const PLANNED = (said) => (BEFORE_CHANGED.test(said)
  ? { title: 'Yard sale', boards: [{ kind: 'component', name: 'Before the sale', why: 'What to do before the sale.' }] }
  : { title: 'Yard sale', boards: [{ kind: 'slate', name: 'Yard sale flyer', why: 'You asked for a flyer.', design: ['flyer'] }] })

/** The turns before a request, as the page keeps them: what they said, and the plan it was answered with. */
export const historyOf = (item) => (item.before ?? []).flatMap((said) => [{ role: 'user', content: said }, { role: 'assistant', content: planTurnText(PLANNED(said)) }])
/** The most a request is counted at: two turns on /new (the agent may ask once), one in Ask Slatebox, none when it is settled. */
export const costOf = (item, turns = 1) => (item.where === 'new' && !item.before && plainDesign(item.text) ? 0 : TURN_COST[item.where] * turns)

/** What came back, in a word or two, and whether it was a design (null when nothing was made). */
export function readAnswer(item, answer) {
  if (item.where === 'slate') {
    const page = JSON.stringify(answer?.canvas ?? answer?.changes ?? '').includes('design-page')
    return answer?.reply ? { made: 'a question', design: null, says: answer.reply } : { made: page ? 'a design' : 'a change', design: page }
  }
  if (answer?.fallback) return { made: 'a board without the agent', design: null }
  const boards = answer?.plan?.boards
  if (!boards) return { made: 'a question', design: null, says: answer?.reply ?? answer?.question ?? '' }
  const design = boards.find((board) => board.design)?.design
  return { made: boards.map((board) => board.design?.join(' + ') ?? board.kind).join(', '), design: Boolean(design) }
}

const id17 = () => Array.from({ length: 17 }, () => 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 56)]).join('')
const waitFor = (promise, what) => Promise.race([promise, new Promise((_resolve, reject) => { setTimeout(() => reject(new Error(`no answer to ${what} in ${WAIT / 1000} seconds`)), WAIT).unref() })])

/** A connection whose calls may take as long as a drawing does (ddp-client.mjs gives up after twenty seconds). */
async function guest(base) {
  const client = await connect(base)
  const { token } = await client.call('users.createAnonymous', {})
  await client.call('login', { resume: token })
  let next = 0
  const waiting = new Map()
  client.ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data), each = msg.msg === 'result' && waiting.get(msg.id)
    if (!each) return
    waiting.delete(msg.id)
    if (msg.error) each.reject(new Error(msg.error.reason || msg.error.message || String(msg.error.error))); else each.resolve(msg.result)
  })
  const slow = (method, ...params) => waitFor(new Promise((resolve, reject) => {
    const id = `slow-${next += 1}`
    waiting.set(id, { resolve, reject })
    client.ws.send(JSON.stringify({ msg: 'method', method, params, id }))
  }), method)
  return { slow, close: client.close }
}

async function askOne(client, item, spent, limit) {
  if (item.where === 'slate') {
    const shareId = await client.slow('firstSlate.create', { text: 'Yard sale: price the tools, print the flyer, book the hall, thank the sponsors', via: 'text', requestId: id17() })
    return { answer: await client.slow('canvasConversation.preview', shareId, item.text, [], null, null, { teamId: null }), turns: 1 }
  }
  const history = historyOf(item)
  const shareId = await client.slow('firstSlate.open', { text: item.before?.[0] ?? item.text, requestId: id17() })
  const answer = await client.slow('start.interview.turn', { shareId, message: item.text, ...(history.length && { history }) })
  if (answer?.plan || spent + costOf(item, 2) > limit) return { answer, turns: 1 }
  // it asked something first: told to go on with what was said, as the page's own button does
  const said = answer?.reply ?? answer?.question ?? 'What is it for?'
  const again = await client.slow('start.interview.turn', { shareId, message: PLAN_NOW, planNow: true, history: [...history, { role: 'user', content: item.text }, { role: 'assistant', content: said }] })
  return { answer: again, turns: 2, asked: true }
}

const cell = (text, width) => String(text).replace(/\s+/g, ' ').slice(0, width).padEnd(width)
const line = (row) => `${row.ok === null ? '  ?  ' : row.ok ? ' ok  ' : 'WRONG'} | ${cell(row.item.design ? 'design' : 'not', 6)} | ${cell(row.made, 22)} | ${row.seconds.toFixed(1).padStart(5)} s | ${row.item.where === 'slate' ? '[on a slate] ' : ''}${[...(row.item.before ?? []), row.item.text].join(' / ')}${row.says ? ` (${cell(row.says, 90).trim()})` : ''}`

export async function run({ base, spend = 0.3, items = ASKS, say = console.log, open = guest }) { // eslint-disable-line no-console
  const rows = []
  let spent = 0, client = null, used = PER_GUEST
  say(`      | want   | got                    |  took   | said (${items.length} requests, ${base})`)
  for (const item of items) {
    if (spent + costOf(item) > spend) { say(`Stopped: the next turn would pass $${spend.toFixed(2)}.`); break }
    const started = Date.now()
    let row
    try {
      if (used >= PER_GUEST) { client?.close(); client = await open(base); used = 0 }
      used += 1
      const { answer, turns, asked } = await askOne(client, item, spent, spend)
      spent += costOf(item, turns)
      const read = readAnswer(item, answer)
      row = { item, ...read, made: `${asked ? 'asked, then ' : ''}${read.made}`, ok: read.design === null ? null : read.design === item.design }
    } catch (error) {
      spent += costOf(item)
      row = { item, made: 'no answer', says: error.message, design: null, ok: null }
    }
    row.seconds = (Date.now() - started) / 1000
    rows.push(row)
    say(line(row))
  }
  client?.close()
  const right = rows.filter((row) => row.ok).length, wrong = rows.filter((row) => row.ok === false).length
  say(`${right} right, ${wrong} wrong, ${rows.length - right - wrong} with no plan, ${items.length - rows.length} not asked. Counted at $${spent.toFixed(3)} (an estimate, see the top of this file).`)
  return { rows, spent, right, wrong }
}

async function main(argv) {
  const value = (name) => { const at = argv.indexOf(name); return at < 0 ? null : argv[at + 1] }
  const base = argv.find((arg) => /^https?:\/\//.test(arg))?.replace(/\/+$/, '')
  const only = value('--only')
  const items = ASKS.filter((item) => !only || (only === 'mind' ? item.before : only === 'slate' ? item.where === 'slate' : only === 'design' ? item.design : !item.design))
  if (argv.includes('--list')) {
    for (const item of items) console.log(`${item.design ? 'design' : 'not   '} | at most $${costOf(item, item.where === 'new' ? 2 : 1).toFixed(3)} | ${[...(item.before ?? []), item.text].join(' / ')}`) // eslint-disable-line no-console
    return 0
  }
  const spend = value('--spend') === null ? 0.3 : Number(value('--spend'))
  if (!base || !(spend > 0) || !HERE.includes(new URL(base).hostname)) {
    console.error('Give the address of a test server: node scripts/design-intent-asks.mjs https://test.slatebox.com [--spend 0.30] [--only design|not|mind|slate] [--json file] (TEST or a local app only)') // eslint-disable-line no-console
    return 2
  }
  const done = await run({ base, spend, items })
  if (value('--json')) writeFileSync(value('--json'), JSON.stringify(done, null, 1))
  return done.right === items.length ? 0 : 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).then((code) => { closeAll(); process.exit(code) }, (error) => { console.error(error.message); process.exit(1) }) // eslint-disable-line no-console
