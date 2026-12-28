// The rule the front door is held to: what is printed is what they said. More than 400 everyday sentences (fixtures/make-door/everyday.txt), each
// on every finished design it is offered, and nothing here knows how the reader reads. Every number, time, date and name stands on
// the page as it was written or is named in the reply as left off; nothing stands there that was not said; and the reply is true.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { hasStarters } from '../web/app/imports/api/common/make/kinds.mjs'
import { MAKE, makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { gap, readMake } from '../web/app/imports/api/common/make/read.mjs'
import { GREETINGS, saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { ALL_THERE, loadStarter, startersFit, toldOf, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { pagesMade, wordFaults } from './make-pages.mjs'

const now = new Date(2026, 11, 24)
await loadContent()
const MARK = /\[([a-z]) ([^\]]+)\]/g
export const CORPUS = readFileSync(new URL('./fixtures/make-door/everyday.txt', import.meta.url), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => {
  const [head, ...rest] = line.split(' | '), marked = rest.join(' | '), marks = {}
  for (const [, id, words] of marked.matchAll(MARK)) (marks[id] ??= []).push(words)
  return { read: head.startsWith('>'), kind: head.replace('>', ''), text: marked.replace(MARK, '$2'), toPrint: marked.replace(MARK, (all, id, words) => (id === 'x' ? '|' : words)), marks }
})
const flat = (words) => String(words).toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
const tokens = (words) => flat(words).split(/[\s|]+/).map((word) => word.replace(/^[^\p{L}\p{N}$£€₹+#@%&]+|[^\p{L}\p{N}%€₹]+$/gu, '')).filter((word) => /[\p{L}\p{N}]/u.test(word))
const bare = (word) => word.replace(/'s?$/, '')
// words a page may go without: they say nothing by themselves
const SMALL = new Set("a an the and or & of for to at in on by with from is are am be it it's its this that who our we my i you your so then also but as please her his their when where what will der die das den am um im au aux le la les el los en à i'm und bis open start starts".split(' '))
// what a drawn design says with its picture, so its page need not repeat it
const PICTURED = { 'reef-knot': /weds|we're|getting|marrying|married|wedding|tying|tie|knot|marriage|invites?|joyfully|celebration|celebrating|join|us|save|date/, 'full-bloom': /weds|we're|getting|marrying|married|wedding|tying|tie|knot|marriage|invites?|celebrating|join|us|save|date/, 'two-brushes': /weds|we're|getting|marrying|married|wedding|tying|tie|knot|marriage|invites?|celebrating|join|us|save|date/, toasted: /birthday|party|turning|turns|years?|old|celebrate|join|us|\d+th|\w+th|first|bday|you're|invited/, 'hat-dinosaur': /birthday|party|turning|turns|years?|old|celebrate|join|us|\d+th|\w+th|first|you're|invited/, 'one-more-peg': /baby|shower|honoring|join|us/, 'ruin-the-cloth': /dinner/, 'empty-seat': /hiring/, unzipped: /open|day|join|us/, 'gym-planets': /space|night/ }
const DAY_WORD = /^(?:mon|tues|wednes|thurs|fri|satur|sun)day$/
const has = (page, words) => { const all = ` ${flat(page).replace(/[,.;:!]+(?= |$)/g, '')} `, one = flat(words).replace(/[,.;:!]+(?= |$)/g, ''); for (let at = all.indexOf(one); one && at >= 0; at = all.indexOf(one, at + 1)) if (!/[\p{L}\p{N}]/u.test(all[at - 1]) && !/[\p{L}\p{N}]/u.test(all[at + one.length])) return true; return false }

const FIXED = new Map()
/** The words a design has of its own: all of its example that no part of it may change. */
async function fixedOf(name, kind) {
  const key = `${name} ${kind}`
  if (!FIXED.has(key)) { const one = await loadStarter(name), parts = one.plain ? [] : one.parts.map(({ ref }) => ref); FIXED.set(key, one.plain ? [] : one.pages.flatMap(({ notes }) => notes.filter(({ text, ref, id }) => text && !parts.includes(ref ?? id)).map(({ text }) => text))) }
  return FIXED.get(key)
}
/** What is wrong with one sentence on one design. */
export function faultsOf({ kind, text, toPrint, marks }, name, said, made, fixed) {
  const out = [], notes = made.starter.pages.filter(({ shape }) => kind === 'card' || shape.id === made.page || (kind === 'business-card' && shape.id === 'us_back')).flatMap(({ notes }) => notes.map(({ text: one }) => one).filter(Boolean))
  const page = notes.join(' | '), told = toldOf(made), off = made.left.join(' | '), on = new Set(tokens(page)), named = new Set(tokens(`${off} | ${(made.looks ?? []).join(' | ')}`))
  if (!made.filled) return ['no words of theirs are on it']
  const asked = new Set(tokens((marks.x ?? []).join(' | ')))
  for (const word of tokens(toPrint)) {
    if (on.has(word) || named.has(word) || on.has(bare(word)) || named.has(bare(word)) || (!/\d/.test(word) && SMALL.has(word))) continue
    if (new RegExp(`^(?:${PICTURED[name]?.source ?? '(?!)'})$`).test(word)) { if (told.includes(ALL_THERE)) out.push(`says every word is there, and “${word}” is not`); continue }
    if (said.parts.age && [`${said.parts.age}th`, 'years', 'old'].includes(word)) continue
    out.push(`“${word}” is neither on the page nor named`)
  }
  const may = new Set([...tokens(text), ...tokens(text).map(bare), ...fixed.flatMap(tokens), ...made.added.flatMap(tokens), ...(kind === 'card' ? GREETINGS.flatMap(tokens) : [])])
  // the small words a design sets a part in ("is five.", "A baby shower for Mei", "Dear Dr. Shah,"), and an age said as "fifth"
  for (const word of [...(['toasted', 'hat-dinosaur'].includes(name) ? ['is', ...tokens(said.parts.age ?? '')] : []), ...(name === 'one-more-peg' ? ['a', 'for'] : []), ...(name === 'wont-forget' ? ['dear'] : [])]) may.add(word)
  for (const word of on) if (!may.has(word) && !may.has(bare(word)) && !(DAY_WORD.test(word) && said.day) && !(said.day?.holiday && tokens(said.day.print).includes(word)) && !['and', '&', 'und', 'y'].includes(word) && !(word === 'love' && kind === 'card')) out.push(`“${word}” was not said`)
  for (const id of ['d', 't', 'p', 'r', 'n', 'h', 'c']) for (const words of marks[id] ?? []) {
    const lone = words.replace(/['’]s$/, '')
    if (!has(page, words) && !has(off, words) && !has(page, lone) && !has(off, lone) && !(id === 'd' && has(page, said.day?.print ?? '-'))) out.push(`${id} “${words}” is not whole on the page or in the reply`)
  }
  for (const line of made.left) if (line.length > 3 && has(page, line)) out.push(`says it left off “${line}”, which is there`)
  // an address is one letter for letter
  for (const [address] of page.matchAll(/\S*(?:@|www\.|\p{L}\.com)\S*/gu)) if (!text.includes(address.replace(/[.,|]+$/, ''))) out.push(`“${address}” is written another way`)
  const none = /You did not say (.*?), so /.exec(told)?.[1] ?? ''
  for (const [id, words] of [['d', /the day|when it is/], ['t', /what time/], ['p', /where/], ['r', /reply|to call/]]) if (marks[id] && words.test(none)) out.push(`says they did not say ${none}`)
  if (/what time/.test(none) && /\d ?[ap]\.?m|\d:\d\d|noon|doors|at \d/i.test(text)) out.push(`says they gave no time: ${none}`)
  if (told.includes(ALL_THERE) && (made.left.length || made.missing.length)) out.push('says every word is there')
  if (/ undefined|null|NaN|“”/.test(told + page)) out.push(`a hole: ${told}`)
  return out
}
test('the corpus is large enough and has every kind in it', () => {
  assert.ok(CORPUS.length >= 400, `${CORPUS.length}`)
  assert.equal(new Set(CORPUS.map(({ text }) => text)).size, CORPUS.length)
  assert.deepEqual([...new Set(CORPUS.map(({ kind }) => kind))].sort(), MAKE.map(({ id }) => id).filter(hasStarters).sort())
})
for (const one of CORPUS) test(`${one.kind}: ${one.text}`, async () => {
  const { kind, text, marks } = one, out = []
  if (one.read) assert.equal(readMake(text, { now }).kinds[0], kind, 'the kind it reads')
  const { said, names } = startersFit(kind, text, now)
  // who it is for: the two they named and nobody's parents, and the one whose day it is
  if (kind === 'invitation') {
    assert.deepEqual((said.parts.names ?? []).slice(0, 2).map(flat), (marks.c ?? []).map(flat), 'the couple')
    if (marks.h) assert.equal(String(said.parts.name).toLowerCase(), marks.h[0].replace(/['’]s$/, '').toLowerCase(), 'whose day it is')
  }
  const plain = (words) => flat(words ?? '').replace(/[,.]+(?= |$)/g, '')
  for (const [id, part] of [['t', 'time'], ['p', 'place']]) if (marks[id] && !['card', 'post', 'story', 'menu'].includes(kind)) assert.ok(has(plain(said.parts[part]), plain(marks[id][0])), `${part}: “${said.parts[part]}”, not “${marks[id][0]}”`)
  if (marks.r && kind !== 'business-card') assert.equal(plain(said.parts.reply), plain(marks.r[0]), 'the reply')
  if (marks.d && said.parts.day) assert.ok(marks.d.some((day) => has(said.parts.day, day)) || said.day?.holiday, `day: “${said.parts.day}”, not “${marks.d[0]}”`)
  assert.ok(!marks.d || said.parts.day, 'the day is found')
  assert.equal(names.length % 4, 3)
  for (const name of names) {
    const made = wordStarter(await loadStarter(name), kind, said)
    out.push(...faultsOf(one, name, said, made, await fixedOf(name, kind)).map((fault) => `${name}: ${fault}`))
    for (const page of await pagesMade({ name, ...made })) out.push(...wordFaults(page).map((fault) => `${name}: ${fault}`))
  }
  assert.deepEqual(out, [])
})

// ---- every way to say a time, a day and a phone, in every place a sentence has for it
const TIMES = ['4 pm', '4pm', '4 PM', '4 p.m.', '4:30 pm', '4.30 pm', '16:30', '16.30 Uhr', '19h30', 'at 5:30', 'at 5', 'noon', 'at noon', 'midnight', 'four to eight', '4 to 8', '4-8 pm', '4:30 to 6:30', '10 am to noon', '11:30 am - 1 pm', '6 to 8:30 pm', '9 pm to late', 'from 3 pm', 'half past four', "4 o'clock", 'at 7 sharp', '12:15', '9 to 1', '2 till 4 pm', '08:00']
const WHEN = ['June 5', '5 June', 'June 5th', 'Jun 5', '5/6', 'Saturday June 5', 'Sat June 5', 'Friday', 'June 5 2027', 'June 5, 2027', '2027-06-05', '5.6.2027', 'May 4 to May 6', 'June 5 to 7', 'June 5 and 6', 'every Monday', 'Mondays', 'first Friday of the month', 'the ninth of October', 'December 20', 'December 22', 'this weekend', 'Mondays and Thursdays']
const WAYS = [(day, time) => `Yoga, ${day}, ${time}, Town Hall`, (day, time) => `Yoga at Town Hall, ${day}, ${time}`, (day, time) => `Yoga. ${day}. ${time}. Town Hall.`, (day, time) => `Yoga on ${day} ${time}`, (day, time) => `Yoga, ${time}, ${day}, call 555 0142`]
test('a time and a day stand on the page as they were written, wherever in the sentence they are', async () => {
  const look = await loadStarter('big-words'), out = []
  for (const time of TIMES) for (const day of WHEN) for (const way of WAYS) {
    const text = way(day, time), { said } = startersFit('flyer', text, now), one = { kind: 'flyer', text, toPrint: text, marks: { d: [day], t: [time.replace(/^(?:at|from) /, '')] } }
    out.push(...faultsOf(one, 'big-words', said, wordStarter(look, 'flyer', said), []).map((fault) => `${text}: ${fault}`))
  }
  assert.deepEqual(out.slice(0, 20), [], `${out.length} of ${TIMES.length * WHEN.length * WAYS.length}`)
})
test('phones, prices, addresses and names of the web stand as they were written', async () => {
  const out = [], look = await loadStarter('quiet-frame')
  for (const fact of ['555 0142', '555-0142', '(555) 010-0142', '555.010.0142', '+1 415 555 0132', '+44 20 7946 0018', '07700 900123', '+91 98765 43210', '1-800-555-0142', 'ana@example.com', 'ana.ruiz+fair@example.co.uk', 'www.example.com', 'example.org/fair?x=1', '$1,204.50', '€9.50', '14,50 €', '£3', '$18/hr', '$25/visit', '50%', '1,000', '12 Mill Lane', '200 Main St, Suite 300', '1420 NW 5th Ave', 'Gartenstraße 12', '10x12 ft', 'WTU123X4567', '3.5 miles', 'No. 7', '#12', '4th & Pine', 'A-12', '2BR/1BA'])
    for (const text of [`Spring fair, June 5, 2 pm, ${fact}`, `Spring fair, ${fact}, June 5, 2 pm`, `Spring fair. ${fact}. June 5, 2 pm`, `Spring fair, June 5, 2 pm. Ask about ${fact}`]) {
      const { said } = startersFit('flyer', text, now)
      out.push(...faultsOf({ kind: 'flyer', text, toPrint: text, marks: { n: [fact], d: ['June 5'], t: ['2 pm'] } }, 'quiet-frame', said, wordStarter(look, 'flyer', said), []).map((fault) => `${text}: ${fault}`))
    }
  assert.deepEqual(out.slice(0, 20), [], `${out.length}`)
})
test('a lot of words still stand on the page, none cut, none on others, or are named', async () => {
  const out = []
  for (let i = 0; i < CORPUS.length; i += 3) for (const much of [2, 4]) {
    const { kind } = CORPUS[i], some = CORPUS.filter((one) => one.kind === kind), at = some.indexOf(CORPUS[i]), text = Array.from({ length: much }, (_, n) => some[(at + n * 7) % some.length].text.replace(/[.\s]+$/, '')).join('. ')
    const { said, names } = startersFit(kind, text, now)
    for (const name of names) {
      const made = wordStarter(await loadStarter(name), kind, said)
      out.push(...faultsOf({ kind, text, toPrint: `${CORPUS[i].toPrint}${text.slice(CORPUS[i].text.replace(/[.\s]+$/, '').length)}`, marks: {} }, name, said, made, await fixedOf(name, kind)).filter((fault) => /\d|not said/.test(fault)).map((fault) => `${kind} ${name} “${text}”: ${fault}`))
      for (const page of await pagesMade({ name, ...made })) out.push(...wordFaults(page).map((fault) => `${kind} ${name} “${text.slice(0, 90)}”: ${fault}`))
    }
  }
  assert.deepEqual(out.slice(0, 12), [], `${out.length}`)
})

// ---- what Enter does with it: the conversation reads the same thing the page has just read back
test('what the page reads back is what the conversation is asked for', () => {
  for (const { text, kind, read } of CORPUS.filter(({ text: one }) => !/https?:/.test(one))) {
    const row = makeOf(read ? readMake(text, { now }).kinds[0] : kind), message = makeMessage(row, text), asked = plainDesign(message) ?? startAsk(message)
    assert.ok(message.endsWith(text), `their words are sent whole: ${message}`)
    assert.equal(asked?.id, row.id, message)
    // and the kind's name put before them changes nothing of what is read in them
    const { x, ...before } = saidOf(text, now, kind).parts, { ...after } = saidOf(message, now, kind).parts
    if (message !== text) assert.deepEqual(after, x ? { x, ...before } : before, message)
  }
})
test('nobody is asked for the day of something that has none', () => {
  for (const text of ['a poster about recycling for my class', 'poster: Wash your hands', 'a flyer for my lost dog Coco, call 555 0142', 'a poster for our class rules', 'a flyer: room to rent, $700']) { const read = readMake(text, { now }); assert.equal(gap(makeOf(read.kinds[0]), read), null, text) }
  for (const text of ['a flyer for our bake sale', 'a poster for the spring concert']) { const read = readMake(text, { now }); assert.equal(gap(makeOf(read.kinds[0]), read)?.need, 'day', text) }
})
test('plain talk about work is no invitation', () => {
  for (const text of ['Plan the wedding of Ana and Luis, June 5: vendors, budget, tasks', 'birthday party checklist, June 5', 'When is the bake sale, March 5 or March 12?', 'Find a venue for the birthday party on June 5', 'Move the concert to June 5 at 7 pm', 'Retro for sprint 14, Friday at 2 pm', 'Lost deals in Q3, reasons and owners', 'We are hiring plan for 2027: roles, budget, timeline', 'Notes from the open house on March 5, 4 pm']) assert.ok(!readMake(text, { now }).kinds.some((id) => ['flyer', 'invitation', 'poster'].includes(id)), text)
})
test('a word before a colon says what stands behind it, and is not printed', () => {
  const parts = (text, kind = 'flyer') => { const { title, about, day, time, place, reply } = saidOf(text, now, kind).parts; return { title, about, day, time, place, reply } }
  const sale = { title: 'Bake sale', about: 'Price: $5.', day: 'Sunday, May 9', time: '9 to 2', place: 'Town Hall', reply: 'Info: 555 0142' }
  assert.deepEqual(parts('Bake sale. Date: May 9. Time: 9 to 2. Place: Town Hall. Price: $5. Info: 555 0142'), sale)
  assert.deepEqual(parts('What: Bake sale\nDate: May 9\nTime: 9 to 2\nPlace: Town Hall\nPrice: $5\nInfo: 555 0142'), sale)
  assert.equal(parts('Bake sale, location: 14 Elm Street, date: Saturday').place, '14 Elm Street')
  const { title, about, place } = parts('WHO: The Lees  WHAT: Housewarming  WHEN: May 2, 4pm  WHERE: 9 Birch Lane', 'invitation')
  assert.deepEqual([title, about, place], ['Housewarming', 'WHO: The Lees', '9 Birch Lane'])
  assert.match(Object.values(saidOf('New post. When: soon', now, 'post').parts).join(' | '), /When: soon/)
})
test('no text is slow, however strange, and a long one is cut at a word and said so', async () => {
  const strange = ['6 '.repeat(4000), 'Ana and '.repeat(2000), 'a,'.repeat(5000), `a${' '.repeat(9000)}b`, 'June 5 '.repeat(1500), 'at 5 '.repeat(2000), '5-'.repeat(5000), 'a'.repeat(9000), '"a '.repeat(3000), '555 '.repeat(2000), 'wedding of Ana to '.repeat(500), 'pie 4.50 '.repeat(900), "O'".repeat(4000), '🎉'.repeat(3000), 'a.co/'.repeat(1500), 'a@'.repeat(4000), 'the hall at '.repeat(900)]
  saidOf('warm, June 5', now)
  for (const text of strange) for (const kind of [null, 'invitation', 'flyer', 'menu', 'card', 'business-card', 'post']) {
    const from = performance.now()
    readMake(text, { now }); saidOf(text, now, kind)
    assert.ok(performance.now() - from < 500, `${JSON.stringify(text.slice(0, 20))} as ${kind}: ${Math.round(performance.now() - from)} ms`)
  }
  // (and drawn: a long text is set at many sizes, each word measured once)
  for (const text of ['6 '.repeat(600), 'the '.repeat(300), 'Mill '.repeat(240)]) for (const kind of ['invitation', 'flyer', 'card']) {
    const { said, names } = startersFit(kind, text, now), starters = await Promise.all(names.map(loadStarter)), from = performance.now()
    for (const starter of starters) wordStarter(starter, kind, said)
    assert.ok(performance.now() - from < 500, `${JSON.stringify(text.slice(0, 20))} drawn as ${kind}: ${Math.round(performance.now() - from)} ms`)
  }
  // Restated (6,000 characters, 2026-12-26)
  const long = `Spring fair, June 5, 2 pm, Town Hall. ${'We will have cakes and games for everybody. '.repeat(160)}Bring 40 chairs`
  const { said } = startersFit('flyer', long, now), made = wordStarter(await loadStarter('big-words'), 'flyer', said)
  assert.equal(said.cut, true)
  assert.match(toldOf(made), /I read the first 6,000 characters\. What comes after them is not on it\./)
  assert.doesNotMatch(toldOf(made), /Every word/)
})
