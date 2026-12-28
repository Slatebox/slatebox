// What somebody says of a line ("the address is hard to read", "the address should be bigger") is never printed in place of it: it
// changes how the line looks or where it stands, or nothing. A name, an address or a kind of place is printed as they said it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boxOf, optionsOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { readFacts } from '../web/app/imports/api/common/design/facts.mjs'
import { isRemark, isWritten, saysLook } from '../web/app/imports/api/common/design/remarks.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 24)
await pageWords()
const MADE = {
  party: ['invitation', 'toasted', 'Birthday party for Nora, turning 7, Sunday January 24, 1 pm to 4 pm, 88 Canal Road, RSVP to Dana 555 0188 by January 15'],
  sale: ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 210 Main Street, call 555 0142'],
}
async function opened(which) {
  const [make, look, text] = MADE[which], one = wordStarter(await loadStarter(look), make, startersFit(make, text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const page = `${one.page}_page`, w = world({ nodes: slate.nodes, host: { pageInView: () => page, made: () => ({ make, starter: look, text, told: '' }), now: () => NOW } })
  const pages = () => readPages(w.nodes()), note = (part) => pages().find(({ id }) => id === page).parts.find((o) => o.partName === part)
  return { ...w, note, lines: () => pages().flatMap(({ parts }) => parts.filter(wordsOf).map((o) => `${o.id}: ${wordsOf(o)}`)).sort(), box: (part) => boxOf(optionsOf(w.nodes()).find((o) => o.id === note(part).id)) }
}

const LOOKS = ['bigger', 'a bit bigger', 'much smaller', 'in bold', 'bold', 'in italics', 'two lines', 'on two lines', 'on one line', 'on its own line', 'the bottom', 'at the bottom', 'at the bottom of the page', 'on the left', 'the right side', 'in the top right corner', 'next to the drawing', 'on top of the picture', 'in the middle', 'under the title', 'above the time', 'red', 'dark green', 'in white', 'bold and red', 'centered', 'something shorter', 'a bigger font', 'in small letters', 'in capital letters', 'the same size as the date', 'further down', 'to the left', 'last', 'more to the right', 'bigger than the date']
const FOUND = ['hard to read', 'perfect', 'great', 'great where it is', 'lovely in that font', 'in the wrong place', 'the wrong size', 'wrong', 'a bit small', 'too close to the edge', 'too long', 'cut off', 'missing', 'old', 'out of date', 'covered by the cake', 'out of the way', 'the same', 'a mess', 'confusing', 'ugly', 'boring', 'fine now', 'not right', 'easier to read', 'unclear', 'spaced out', 'running over the edge', 'printed twice']
const PLACES = ['The Mill', 'the zoo', 'Jump City', "Grandma's", 'our house', 'The Bottom Line', 'the corner house', 'the back garden', 'White Hart', 'The Green', 'the village hall', 'Hard Rock Cafe', 'hard rock cafe', '14 Mill Lane', 'Hidden Valley', 'The Middle of Nowhere', 'the great hall', 'Bold Street 4', 'behind the church', 'Pink Palace', 'East Side', 'Right Bank Books', 'the side entrance']

test('how a line looks and how somebody finds it are remarks; a name, an address and a kind of place are not', () => {
  for (const said of LOOKS) assert.ok(isRemark(said), said)
  for (const said of FOUND) assert.ok(isRemark(said), said)
  for (const said of ['hard to read', 'perfect', 'great', 'wrong']) assert.ok(!saysLook(said), said)
  for (const said of PLACES) assert.ok(!isRemark(said) && isWritten(said), said)
  for (const said of ['Summer sale', 'Too good to miss', 'Big summer sale', 'The Bottom Line']) assert.ok(!saysLook(said), said)
})
test('no remark about the address, the reply line, the name or the headline is printed in its place', async () => {
  for (const [which, things] of [['party', ['the address', 'the place', 'the reply line', 'the rsvp', 'the phone number', 'her name', 'the name', 'the date']], ['sale', ['the address', 'the headline', 'the title', 'the location']]]) {
    const w = await opened(which), was = w.lines()
    for (const thing of things) for (const said of [...LOOKS, ...FOUND]) for (const ask of [`${thing} is ${said}`, `${thing} should be ${said}`, ...(LOOKS.includes(said) ? [`change ${thing} to ${said}`, `put ${thing} ${said}`, `make ${thing} ${said}`] : [])]) {
      // (a color, a size and a place are changed on the page and taken back: the words are what is looked at here)
      const out = await w.ask(ask)
      if (/^An? |^The .* page/.test(out?.reply ?? '')) assert.fail(`${ask} → ${out.reply}`)
      assert.deepEqual(w.lines(), was, `${ask} → ${out?.reply}`)
    }
  }
})
test('a wish about a line is done: its size, its letters, its color and where it stands', async () => {
  for (const [ask, part, looks] of [
    ['the address should be bigger', 'Place', (now, was) => now.fontSize > was.fontSize], ['change the address to a bigger font', 'Place', (now, was) => now.fontSize > was.fontSize], ['the address should be smaller', 'Place', (now, was) => now.fontSize < was.fontSize],
    ['the place should be in bold', 'Place', (now) => now.fontWeight === 700], ['change the address to italics', 'Place', (now) => now.fontStyle === 'italic'], ['change the address to capital letters', 'Place', (now) => now.textTransform === 'uppercase'],
    ['put the address in white', 'Place', (now) => now.foregroundColor === '#ffffff'], ['change Nora to pink', 'Name', (now, was) => now.foregroundColor !== was.foregroundColor], ['change the phone number to bold', 'Reply', (now) => now.fontWeight === 700],
  ]) {
    const w = await opened('party'), was = w.note(part), before = w.lines(), out = await w.ask(ask)
    assert.ok(looks(w.note(part), was), `${ask} → ${out?.reply}`)
    assert.deepEqual(w.lines(), before)
  }
  for (const ask of ['put the address at the bottom', 'the address should be at the bottom', 'put the phone number at the bottom']) {
    const w = await opened('party'), part = /phone/.test(ask) ? 'Reply' : 'Place', page = boxOf(readPages(w.nodes())[0].options)
    assert.match((await w.ask(ask)).reply, /^Moved/)
    assert.ok(w.box(part).y + w.box(part).height > page.y + page.height * 0.85, ask)
  }
})
test('a place they name is printed as they said it, and one that may be a remark is asked about first', async () => {
  for (const place of PLACES) {
    const w = await opened('party')
    await w.ask(`the place is ${place}`)
    assert.equal(wordsOf(w.note('Place')).replace(/\s+/g, ' ').toLowerCase(), place.toLowerCase(), place)
  }
  const w = await opened('party'), was = w.lines(), out = await w.ask('the place is jump city')
  assert.match(out.reply, /^Should the place say “Jump city”\?/)
  assert.deepEqual(w.lines(), was)
  await w.ask('change “88 Canal Road” to “Jump city”')
  assert.equal(wordsOf(w.note('Place')), 'Jump city')
  // (told to change it to those words, that is what is done)
  const told = await opened('party')
  await told.ask('change the place to jump city')
  assert.equal(wordsOf(told.note('Place')), 'Jump city')
})
test('a dividing line in what is asked is read past, and what stands around it as before', async () => {
  assert.equal(readFacts('the date is -- May 5 --', NOW)?.day?.bare, 'May 5')
  assert.equal(readFacts('make it 6 pm, please, now', NOW)?.time?.from, '6 pm')
  const w = await opened('party'), quick = async (said, read) => {
    const from = performance.now()
    await read()
    assert.ok(performance.now() - from < 600, `${said.length}, ${JSON.stringify(said.slice(0, 60))}: ${Math.round(performance.now() - from)} ms`)
  }
  for (const sign of ['-', '–', '—', '.', ',', ';', ':', '/', '*', '_', '=', '~', ' ', '\n', ', ', '- ', '-.', ' –']) for (const many of [10, 24, 40, 100, 200]) for (const [before, behind] of [['', ''], ['', ' May 5'], ['make the date May 5\n', '\nand the place the gym'], ['the date is ', ' x'], ['move it to Saturday ', '']]) {
    const said = `${before}${sign.repeat(many)}${behind}`
    await quick(said, () => { readFacts(said, NOW); isRemark(said); saysLook(said) })
  }
  for (const more of ['nicer ', 'handwritten ', 'much bigger ']) for (const many of [5, 29, 60]) await quick(more.repeat(many), () => saysLook(`in ${more.repeat(many)}x`))
  for (const [start, more] of [['the address should be ', 'nicer '], ['the headline in ', 'handwritten '], ['the entry', ' costs'], ['make the date May 5 ', '-']]) for (const many of [5, 14, 24, 40]) {
    const said = `${start}${more.repeat(many)}`.slice(0, 158)
    await quick(said, () => { readFacts(said, NOW); saysLook(said.slice(start.length)); return w.ask(`${said} x`) })
  }
})
