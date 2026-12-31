// What people say to a finished design after it opened, by rule and with no agent: everyday sentences on sixteen designs. For each one:
// what changed is what was named, on every page that says it; nothing else has moved unless the reply says so; no words end up on others
// or off the page; the reply is true; and one Undo brings all of it back.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boxOf, optionsOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { loadStarter, pagedPlans, startersFit, toldOf, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { createDesignTalk } from '../web/app/imports/ui/components/design/talk.mjs'
import { doorAsk } from '../web/app/imports/api/common/design/say.mjs'
import { contrast } from '../web/app/imports/api/common/note-style.mjs'
import { lettersBox, pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'
import { wordFaults } from './make-pages.mjs'

const NOW = new Date(2026, 11, 24)
const WEDDING = 'Wren and Otis, September 18, 6 to 8 pm, in the orchard, reply to 555 0142 by May 1'
const DESIGNS = {
  'reef-knot': ['invitation', WEDDING], 'full-bloom': ['invitation', WEDDING], 'two-brushes': ['invitation', WEDDING], 'quiet-frame': ['invitation', WEDDING], 'one-stem': ['invitation', WEDDING], evening: ['invitation', WEDDING],
  toasted: ['invitation', 'June is turning forty, March 7 at 8 pm, 31 Alder Street, RSVP to 555 0142 by May 1'],
  'hat-dinosaur': ['invitation', 'Theo is turning six, March 7, 2 to 4 pm, 31 Alder Street, RSVP to 555 0142 by May 1'],
  'one-more-peg': ['invitation', 'Baby shower for Priya, May 9 at 2 pm, at Lou’s house, reply to 555 0142 by May 1'],
  unzipped: ['flyer', 'Open day at Alder & Finch, October 8, four to eight, 22 Canal Street'],
  'gym-planets': ['poster', 'Space night at Maple Hill School, January 22, 6 to 8 pm, telescopes'],
  'big-words': ['flyer', 'Bake sale, May 9, 9 am to 2 pm, St Mary’s Church, cakes and pies'], 'paper-shapes': ['poster', 'Bake sale, May 9, 9 am to 2 pm, St Mary’s Church, cakes and pies'],
  'one-skewer': ['menu', 'Rosie: soup 9, bread 4, lamb 22'], 'wont-forget': ['card', 'Thank you card for Beatriz, for the sofa, from Leo'], 'long-leash': ['business-card', 'Ana Ruiz, dog walker, 555 0142, 12 Mill Lane'],
  // (a second word after a design's name: the same design, told something else)
  'long-leash mail': ['business-card', 'Ana Ruiz, dog walker, 555 0142, ana@ruizdogs.test, 12 Mill Lane'], 'evening mail': ['invitation', 'Dinner party for Lou, October 3 at 7 pm, 14 Quince Lane, RSVP to lou@quince.test'],
  // (said the way people do, read by somebody who had not written the reader)
  'reef-knot bare': ['invitation', 'Wren and Otis, September 18, in the orchard'], 'big-words yard': ['flyer', 'Yard sale, Saturday 9 to 2, 14 Elm Street'], 'paper-shapes kai': ['invitation', 'Kai is 1! Sat 6 March, 10-12, Parish Hall'],
  'big-words cat': ['flyer', 'Lost cat, orange tabby, answers to Biscuit, call 555 0123'], 'big-words mic': ['poster', 'Open mic Thursday 8pm The Blue Door'], 'big-words taco': ['flyer', 'Taco Tuesday at El Sol, 5 to 9'],
  'one-more-peg zoom': ['invitation', 'Zoom baby shower for Dana, Sunday Feb 21, 1 pm EST, link: zoom.example/j/88'], 'big-words job': ['post', 'Hiring a barista. Email jobs@finch.example'],
  'house-number': ['business-card', 'Sam Ortiz, electrician, 555 0142, 9 Mill Lane'], 'big-words sale': ['story', 'Studio sale this Friday, 10 to 4, 20% off prints'], 'big-words play': ['poster', 'School play: Annie, May 14 and 15, 7 pm, Lincoln School gym'],
  'big-words hours': ['post', 'instagram post: new hours mon-fri 7-5, sat 8-3, closed sunday'], 'paper-shapes chairs': ['invitation', 'Launch party, Friday 29 January, rooftop, bring a chair'], 'big-words office': ['post', 'post announcing our new office at 77 Bridge Street'], 'big-words yards': ['flyer', 'flyer for yard sale, Sat May 1, 9am, 1420 Maple Ave, Minneapolis, MN 55407'], 'paper-shapes rooftop': ['invitation', 'launch party, Friday 29 January, 4:30 pm, rooftop'], 'toasted maya': ['invitation', 'invite for Maya\'s 5th bday, unicorn theme, Sunday 1/17 11am-1pm, our place 42 Elm St'],
  'paper-shapes raj': ['invitation', 'farewell drinks for Raj, thurs from 5, The Anchor'], 'toasted leo': ['invitation', 'birthday party for my son Leo, turning 7, sat jan 16 2-4pm at Bounce House on Route 9'], 'big-words fair': ['flyer', '4th grade science fair, Thursday March 11, 6 to 7:30 pm, gym. Projects due March 9'],
  'paper-shapes zones': ['invitation', 'All hands Thursday 10am PT / 1pm ET, Zoom link in calendar'], 'big-words bakery': ['flyer', 'Grand opening! Bluebird Bakery, 210 Main St, Sat Feb 13, 7am. Free coffee for the first 50'], 'toasted swim': ['invitation', 'birthday party for Max, turning 6, April 3 at 2, 14 Oak St, bring a swimsuit'],
  'paper-shapes card': ['business-card', 'Priya Nair, architect, 555 0142, priya@nair.example'], 'empty-seat': ['flyer', 'We’re hiring! Two dishwashers, $18/hr, apply at Rosie’s Diner, 200 Main St'],
}
Object.assign(DESIGNS, {
  'big-words list': ['poster', 'poster for the drama club play Romeo and Juliet, May 6, 7, 8 at 7pm'], 'big-words camp': ['flyer', 'flyer summer camp June 7-11, 14-18, 9am to 3pm, Pine Hall'],
  'big-words year': ['flyer', 'flyer: sale Saturday, March 4, 2028 at 9am, 14 Oak St'],
  'big-words sunday': ['flyer', 'flyer: sale Sunday the 14th 9am, 14 Oak St'],
  'big-words yoga': ['flyer', 'flyer: yoga, Mon Wed Fri at 6am, 12 Oak St, Dayton, OH 45402'], 'big-words maple': ['flyer', 'flyer yard sale at 1420 Maple Ave, Minneapolis, MN 55407, Saturday 9am'],
})
async function opened(starter, said = DESIGNS[starter]?.[1], make = DESIGNS[starter][0], host = {}) {
  await pageWords()
  const one = wordStarter(await loadStarter(starter.split(' ')[0]), make, startersFit(make, said, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const page = `${one.page}_page`, made = { make, starter: starter.split(' ')[0], text: said, told: toldOf(one) }
  return { ...world({ nodes: slate.nodes, host: { pageInView: () => page, made: () => made, now: () => NOW, ...(host.held && { selected: () => [page] }) } }), page }
}
const flat = (text) => String(text).replace(/\s+/g, ' ').trim()
const byPart = (page) => Object.fromEntries(page.parts.filter(wordsOf).map((o) => [o.partName, flat(o.text)]))
const drawnAs = (nodes, page) => ({ at: { id: page.id, ...page.box }, notes: optionsOf(nodes).filter((o) => o.id === page.id || o.pageId === page.id).map((o) => ({ ...o, xPos: boxOf(o).x, yPos: boxOf(o).y })) })
const ROOM = /I (?:moved the other lines a little|set the other lines a little smaller and closer) to make room\./

/**
 * One sentence on one design. want: { Part: its words now } on every page that has the part; { add: words } a new line; { gone: a page's
 * name }; { copy: name }; {} nothing at all. says: what the reply has to say.
 */
async function check(starter, ask, want, says = null, how = {}) {
  const w = await opened(starter), at = `${starter} “${ask}”`
  for (const first of how.first ?? []) await w.ask(first)
  const was = structuredClone(w.nodes()), before = readPages(was), out = await w.ask(ask, how.on ?? null)
  assert.ok(out?.reply, `${at}: nothing answered it`)
  if (says) assert.match(out.reply, says, at)
  const after = readPages(w.nodes()), about = `${at} → ${out.reply}`
  if (want.gone) {
    assert.deepEqual(before.filter(({ id }) => !after.some((one) => one.id === id)).map(({ name }) => name), [want.gone], about)
    assert.match(out.reply, new RegExp(`^The ${want.gone} is gone`, 'i'))
  } else if (want.copy) assert.deepEqual(after.filter(({ id }) => !before.some((one) => one.id === id)).map(({ name }) => name), [want.copy], about)
  const { add, gone, copy, only, ...parts } = want
  for (const page of after) {
    const old = before.find(({ id }) => id === page.id)
    if (!old) continue
    assert.deepEqual(page.box, old.box, `${about}: the page itself moved`)
    const now = byPart(page), then = byPart(old), held = only && page.id !== w.page
    for (const [part, text] of Object.entries(then)) assert.equal(now[part], !held && parts[part] ? parts[part] : text, `${about}: ${page.name}, ${part}`)
    const fresh = page.parts.filter((o) => wordsOf(o) && !old.parts.some(({ id }) => id === o.id)).map((o) => flat(o.text))
    assert.deepEqual(fresh, add && !held && Object.keys(then).length ? [].concat(add) : [], `${about}: ${page.name} has new lines`)
    // nothing else has moved, but for what the reply owns up to
    const moved = page.parts.filter((o) => { const one = old.parts.find(({ id }) => id === o.id), [a, b] = [boxOf(o), one && boxOf(one)]; return one && one.text === o.text && (['x', 'y', 'width', 'height'].some((key) => Math.abs(a[key] - b[key]) > 0.6) || one.fontSize !== o.fontSize || one.foregroundColor !== o.foregroundColor) }).map((o) => o.partName)
    if (!ROOM.test(out.reply)) assert.deepEqual(moved, [], `${about}: ${page.name}, moved without a word`)
    assert.ok(page.parts.filter((o) => moved.includes(o.partName)).every(wordsOf), `${about}: a picture moved`)
    const faults = wordFaults(drawnAs(w.nodes(), page)), had = wordFaults(drawnAs(was, old))
    assert.ok(faults.length <= had.length, `${about}: ${page.name}: ${faults.join('; ')}`)
  }
  // what the reply quotes as it is now stands on the page it is about
  const all = after.flatMap((page) => page.parts.map((o) => flat(o.text).toLowerCase())).join(' | ')
  for (const [, words] of out.reply.matchAll(/ is “([^”]+)” now/g)) assert.ok(all.includes(words.toLowerCase().replace(/, (?=\d)/, ' ')) || all.includes(words.toLowerCase()), `${about}: not there`)
  for (const [, page] of out.reply.matchAll(/The (invitation|story|poster|letter|A4) (?:says so|has it) too/g)) assert.ok(JSON.stringify(byPart(after.find(({ name }) => name === page || name.toLowerCase() === page))) !== JSON.stringify(byPart(before.find(({ name }) => name === page || name.toLowerCase() === page))), `${about}: the ${page} does not`)
  if (JSON.stringify(was) === JSON.stringify(w.nodes())) return out
  await w.talk.undo()
  assert.deepEqual(w.nodes(), was, `${about}: Undo leaves something`)
  return out
}
let rows = 0
const table = (name, list) => test(name, async (t) => { const wrong = []; for (const row of list) { rows += 1; try { await check(...row) } catch (error) { wrong.push(error.message.split('\n').slice(0, 12).join('\n')) } } t.diagnostic(`${list.length} sentences`); assert.equal(wrong.length, 0, `${wrong.length} of ${list.length} wrong:\n${wrong.join('\n---\n')}`) })
const WED = ['reef-knot', 'full-bloom', 'two-brushes', 'quiet-frame', 'one-stem', 'evening'], PARTY = ['toasted', 'hat-dinosaur', 'one-more-peg'], OPEN = ['unzipped', 'gym-planets', 'big-words', 'paper-shapes'], DATED = [...WED, ...PARTY, ...OPEN]
const each = (starters, asks) => starters.flatMap((starter) => asks.map((row) => [starter, ...row]))

table('the date, however it is said, with its own weekday', [
  ...each(DATED, [['change the date to June 12', { Day: 'Saturday, June 12' }, /is Saturday, June 12 now/], ['move it to June 12', { Day: 'Saturday, June 12' }]]),
  ...each(['reef-knot', 'toasted', 'unzipped', 'quiet-frame'], [['the date is June 12', { Day: 'Saturday, June 12' }], ['it’s on June 12 now', { Day: 'Saturday, June 12' }], ['June 12', { Day: 'Saturday, June 12' }], ['the 12th of June', { Day: 'Saturday, June 12' }],
    ['it is on Friday, June 12', { Day: 'June 12' }, /June 12 is a Saturday, not a Friday\./], ['the date is June 12, 2027', { Day: 'Saturday, June 12, 2027' }], ['change the date to June 31', {}, /^There is no June 31/], ['change the date to Friday', {}, /^It says .*Which Friday\?/]]),
  ['reef-knot', 'change September 18 to September 19', { Day: 'Sunday, September 19' }], ['reef-knot', 'move the wedding to June 12', { Day: 'Saturday, June 12' }],
])
table('the time: a start, an end, or both, and the rest stays', [
  ...each([...WED, 'gym-planets'], [['it starts at 7', { Time: '7 to 8 pm' }, /^6 to 8 pm is 7 to 8 pm now\./], ['it ends at 9', { Time: '6 to 9 pm' }]]),
  ...each(['reef-knot', 'gym-planets', 'quiet-frame'], [['it starts at seven', { Time: '7 to 8 pm' }], ['we start at 5:30', { Time: '5:30 to 8 pm' }], ['it goes until 10', { Time: '6 to 10 pm' }], ['until 9 pm', { Time: '6 to 9 pm' }], ['7 to 9 pm', { Time: '7 to 9 pm' }], ['it is from 7 to 9 pm', { Time: '7 to 9 pm' }], ['the time is 5 to 7 pm', { Time: '5 to 7 pm' }], ['it starts at 5 and ends at 7 pm', { Time: '5 to 7 pm' }],
    ['it starts at 9', {}, /ends at 8 pm, so 9 does not fit/], ['3 pm', {}, /^It says 6 to 8 pm\./], ['it starts at noon', { Time: 'noon to 8 pm' }], ['it starts at 6', {}, /^It says 6 to 8 pm already\./]]),
  ['toasted', 'it starts at 7', { Time: 'at 7 pm' }, /^8 pm is 7 pm now\./], ['toasted', 'change the time to 7:30 pm', { Time: 'at 7:30 pm' }], ['toasted', 'it ends at 11', { Time: '8 to 11 pm' }], ['toasted', 'make it 9', { Time: 'at 9 pm' }], ['toasted', 'it starts at 11 am', { Time: 'at 11 am' }],
  ['one-more-peg', '3 pm', { Time: 'at 3 pm' }], ['one-more-peg', 'at noon', { Time: 'at noon' }], ['one-more-peg', 'it starts at 11', {}, /^11 am or 11 pm\?/], ['one-more-peg', 'the shower is at 4', { Time: 'at 4 pm' }], ['hat-dinosaur', 'it starts at 3', { Time: '3 to 4 pm' }], ['hat-dinosaur', 'the party ends at 5', { Time: '2 to 5 pm' }],
  ['unzipped', 'it starts at 3', { Time: 'three to eight' }], ['unzipped', 'we open at 3 pm', { Time: '3 to 8 pm' }], ['unzipped', 'it ends at nine', { Time: 'four to nine' }], ['big-words', 'it starts at 10', { Time: '10 am to 2 pm' }], ['big-words', 'we close at 3', { Time: '9 am to 3 pm' }], ['paper-shapes', 'it starts at 10:30', { Time: '10:30 am to 2 pm' }],
  ['reef-knot', 'dinner is at 7', {}, /^The page does not say when dinner is\./],
])
table('the place and who to reply to: theirs, whole', [
  ...each([...WED, 'one-more-peg'], [['change the place to The Mill', { Place: 'The Mill' }, /is “The Mill” now\./], ['the place is The Mill', { Place: 'The Mill' }]]),
  ...each(['reef-knot', 'toasted', 'big-words', 'one-stem'], [['it’s at The Mill', { Place: 'The Mill' }], ['in the barn', { Place: 'The barn' }], ['at Ana’s house', { Place: 'Ana’s house' }], ['the address is 5 Main Street, Hudson', { Place: '5 Main Street, Hudson' }], ['move it to the community garden', { Place: 'The community garden' }]]),
  ...each(['full-bloom', 'evening', 'one-more-peg', 'one-stem'], [['reply to 555 0199', { Reply: 'Reply to 555 0199 by May 1' }], ['reply by June 1', { Reply: 'Reply to 555 0142 by June 1' }], ['555 0199', { Reply: 'Reply to 555 0199 by May 1' }], ['RSVP to Mrs. Green by May 2', { Reply: 'RSVP to Mrs. Green by May 2' }], ['reply to wren@example.com', { Reply: 'Reply to wren@example.com by May 1' }], ['the phone number is 555 0199', { Reply: 'Reply to 555 0199 by May 1' }]]),
  ['reef-knot', 'June 12 at 7 to 9 pm in the barn', { Day: 'Saturday, June 12', Time: '7 to 9 pm', Place: 'The barn' }],
])
table('names and other words, on every page they stand', [
  ...each(['reef-knot', 'full-bloom', 'two-brushes'], [['the names are Asha and Dev', { First: 'Asha', Second: null }]]).map(([starter, ask]) => [starter, ask, { First: 'Asha', Second: starter === 'full-bloom' ? 'and Dev' : '& Dev' }, /^It is Asha and Dev now\. The story says so too\./]),
  ...each(['reef-knot', 'two-brushes'], [['change Otis to Bo', { Second: '& Bo' }]]), ['full-bloom', 'change Wren to Robin', { First: 'Robin' }], ['quiet-frame', 'the couple is Asha and Dev', { Title: 'Asha and Dev' }], ['quiet-frame', 'change Otis to Bo', { Title: 'Wren and Bo' }],
  ['toasted', 'change June to Jude', { Name: 'Jude' }], ['hat-dinosaur', 'change Theo to Teo', { Name: 'Teo' }], ['one-more-peg', 'change Priya to Pia', { Name: 'for Pia' }], ['reef-knot', 'change orchard to barn', { Place: 'The barn' }],
  ['wont-forget', 'change Beatriz to Bea', { To: 'Dear Bea,' }, /on the inside right/], ['wont-forget', 'change Leo to Leo and Mia', { From: 'Leo and Mia' }], ['wont-forget', 'change sofa to lamp', { Why: 'For the lamp.' }], ['one-skewer', 'change soup to stew', { 'Dish 1': 'Stew' }], ['one-skewer', 'change Rosie to Rose’s', { Name: 'Rose’s' }],
  ['long-leash', 'change Ana Ruiz to Ana Diaz', { Name: 'Ana Diaz' }], ['long-leash', 'the phone number is 555 0199', { Phone: '555 0199' }], ['big-words', 'change the title to Pie sale', { Title: 'Pie sale' }], ['paper-shapes', 'change cakes and pies to cookies', { About: 'Cookies' }], ['unzipped', 'change Alder & Finch to Oak & Co', { Team: 'Oak & Co', Place: 'Oak & Co 22 Canal Street' }],
])
table('a line of theirs, with quotation marks and without, on every page and never on other words', [
  ...each(DATED, [['add Black tie', { add: 'Black tie' }, /^Added “Black tie”\./], ['add “Free parking behind the barn”', { add: 'Free parking behind the barn' }]]),
  ...each(['reef-knot', 'toasted', 'unzipped', 'quiet-frame'], [['put Kids welcome on it', { add: 'Kids welcome' }], ['add bring a chair', { add: 'Bring a chair' }], ['please add no gifts', { add: 'No gifts' }], ['add “Dinner at 9” under the date', { add: 'Dinner at 9' }]]),
  ['one-skewer', 'add “Cash only”', { add: 'Cash only' }], ['reef-knot', 'add Black tie to the invitation', { add: 'Black tie', only: true }, /on the invitation only/],
])
table('pages by their names, and answers that are no', [
  ...each([...WED, ...PARTY], [['delete the story', { gone: 'Story' }]]), ...each(['reef-knot', 'toasted'], [['copy the story', { copy: 'Story' }], ['remove the invitation', { gone: 'Invitation' }], ['delete the poster', {}, /^There is no poster here/], ['make it a story', {}, /^There is a story of it already/, {}]]),
  ['reef-knot', 'delete the story', { gone: 'Story' }, null, { on: ['invitation_page'] }], ['reef-knot', 'delete it', { gone: 'Story' }, null, { on: ['story_page'] }], ['gym-planets', 'delete the poster', { gone: 'Poster' }], ['gym-planets', 'copy the poster', { copy: 'Poster' }], ['wont-forget', 'delete the back', { gone: 'Back' }],
  ...each(['reef-knot', 'unzipped', 'quiet-frame'], [['no date yet', {}, /^All right, it stays off\./], ['skip', {}, /^All right/], ['later', {}, /^All right/], ['not yet', {}, /^All right/], ['we don’t know yet', {}, /^All right/]]),
])
table('what is said of one thing never touches the one beside it', [
  // a name changes, an e-mail address with the name in it does not
  ...[['rename Lou to Lou Ann', 'Lou Ann'], ['change Lou to Lu', 'Lu'], ['Lou should be spelled Lu', 'Lu']].map(([ask, name]) => ['evening mail', ask, { Title: `Dinner party for ${name}` }]), ['long-leash mail', 'change Ana to Anna', { Name: 'Anna Ruiz' }], ['reef-knot', 'Otis is spelled Ottis', { Second: '& Ottis' }],
  // an address and an e-mail address share a line on a card, a number has its own
  ['long-leash mail', 'the address is 14 Mill Lane', { Place: '14 Mill Lane ana@ruizdogs.test' }], ['long-leash mail', 'my email is hi@ruiz.test', { Place: '12 Mill Lane hi@ruiz.test' }], ['long-leash mail', 'my phone is 555 0199', { Phone: '555 0199' }],
  ['long-leash mail', 'remove the address', { Place: 'ana@ruizdogs.test' }, /^“12 Mill Lane” is gone\. .* on the back\./], ['long-leash mail', 'remove the email', { Place: '12 Mill Lane' }], ['long-leash mail', 'change dog walker to cat sitter', { Work: 'cat sitter' }],
  // a dish's price is a price, not a size and not a time
  ['one-skewer', 'make the lamb 24', { 'Price 3': '24' }, /^“Lamb” is 24 now\./], ['one-skewer', 'the soup is 10', { 'Price 1': '10' }], ['one-skewer', 'the bread costs $5', { 'Price 2': '$5' }], ['one-skewer', 'soup 11', { 'Price 1': '11' }], ['one-skewer', 'it starts at 10', { add: 'at 10' }],
  // and a dish more is one more row of the list
  ['one-skewer', 'add salad 8', { add: ['Salad', '8'] }, /^Added “Salad” at 8\. The A4 has it too\.$/], ['one-skewer', 'add “Plum cake $7”', { add: ['Plum cake', '$7'] }],
  ['unzipped', 'change the date from October 8 to October 9', { Day: 'Saturday, October 9' }], ['unzipped', 'change the time from four to five', { Time: 'five to eight' }], ['unzipped', 'change open day to open house', { Title: 'Open house', What: 'Open house' }, /^“Open day” is “Open house” now/],
  // an apostrophe however it is typed
  ...['change “Lou’s house” to “The Mill”', 'change "Lou\'s house" to "The Mill"'].map((ask) => ['one-more-peg', ask, { Place: 'The Mill' }]),
  // as a note to somebody says it
  ...[['date: May 2', { Day: 'Sunday, May 2' }], ['new time 4 pm', { Time: 'at 4 pm' }], ['where: The barn', { Place: 'The barn' }], ['when: May 2 at 3 pm', { Day: 'Sunday, May 2', Time: 'at 3 pm' }], ['postponed to May 2', { Day: 'Sunday, May 2' }], ['it’s been moved to the barn', { Place: 'The barn' }], ['near the river', { Place: 'Near the river' }], ['new address 5 Main Street', { Place: '5 Main Street' }]].map((row) => ['one-more-peg', ...row]),
  ['hat-dinosaur', 'add a line that says bring socks', { add: 'Bring socks' }], ['hat-dinosaur', 'move the party to next Saturday', {}, /Which next Saturday\?/],
  // what is wrong, and what it is instead
  ['one-stem', 'the address is wrong, it’s 41 Canal Street', { Place: '41 Canal Street' }], ['toasted', 'the time is wrong, it’s 9 pm', { Time: 'at 9 pm' }], ['toasted', 'can you change the time to 9?', { Time: 'at 9 pm' }], ['toasted', 'could you move the date to June 12?', { Day: 'Saturday, June 12' }], ['one-more-peg', 'it’s at Mia’s house now', { Place: 'Mia’s house' }],
  ['reef-knot', 'the wedding is at noon', {}, /^It says 6 to 8 pm\. Is noon when it starts/], ['unzipped', 'delete the story', {}, /^There is no story here/], ['reef-knot', 'add “bring a friend” at the bottom', { add: 'bring a friend' }], ['reef-knot', 'add the price $15', { add: '$15' }],
])
table('short sentences people say, on pages in their own words', [
  // a weekday is the day, and the colors of that name only when colors are said
  ['big-words yard', 'make it Sunday', { Day: 'Sunday' }], ['reef-knot', 'make it Sunday', {}, /^It says Saturday, September 18\. Which Sunday\?/],
  // an email never takes the place of a phone number, nor a number that of an address
  ['paper-shapes card', 'change the email to hello@nair.example', { Place: 'hello@nair.example' }], ['paper-shapes card', 'new number 555 0143', { Reply: '555 0143' }], ['reef-knot', 'add wrenandotis.example', { add: 'wrenandotis.example' }],
  ['reef-knot', 'the email is wren@otis.example', { add: 'wren@otis.example' }], ['reef-knot', 'can you add our website wrenandotis.example', { add: 'wrenandotis.example' }], ['empty-seat', 'call 555 0133', { add: 'Call 555 0133' }],
  ['empty-seat', 'apply by June 1', { Reply: 'Apply at Rosie’s Diner, 200 Main St by June 1' }],
  // a short weekday beside a date goes with it: never "Sat March 7", which is a Sunday
  ['paper-shapes kai', 'the date is March 7', { Day: 'Sunday, March 7' }], ['paper-shapes kai', 'change March 6 to March 7', { Day: 'Sunday, March 7' }], ['paper-shapes kai', 'move it to Sat 13 March', { Day: 'Saturday, 13 March' }],
  // a time in their own words
  ['reef-knot bare', 'half past three', { add: 'at half past three' }], ['reef-knot bare', 'half past three, and reply to Mia on 555 0142', { add: ['at half past three', 'Reply to Mia on 555 0142'] }], ['toasted', 'starts 5:30', { Time: 'at 5:30 pm' }],
  ['reef-knot', 'we changed the venue to Oak Barn', { Place: 'Oak Barn' }],
  ['big-words cat', 'call 555 0124 instead', { Reply: 'Call 555 0124' }], ['big-words cat', 'add $50 reward', { add: '$50 reward' }], ['big-words mic', 'every Thursday', { Title: 'Open mic every Thursday 8pm The Blue Door' }],
  ['big-words taco', 'make it Wednesday', { Title: 'Taco Wednesday', Day: 'Wednesday' }, /^Tuesday is Wednesday now\. The A4 says so too\.$/], ['big-words yard', 'open 10 to 3', { Time: '10 to 3' }],
  // the big number on the front is the one of the address, and a headline is the same line wherever it breaks
  ['house-number', 'the address is 11 Mill Lane', { Number: '11', Place: '11 Mill Lane' }], ['house-number', 'change 9 Mill Lane to 12 Mill Lane', { Number: '12', Place: '12 Mill Lane' }],
  // a time keeps its zone, and a number to call stands beside an e-mail address
  ['one-more-peg zoom', 'it’s at 2 pm EST', { Time: '2 pm EST' }], ['one-more-peg zoom', 'make it 3', { Time: '3 pm EST' }], ['one-more-peg zoom', '1 pm PT', { Time: '1 pm PT' }], ['big-words job', 'call 555 0101', { About: 'Email jobs@finch.example', add: 'Call 555 0101' }],
  // the label before a colon, as people type it
  ['big-words yard', 'Where: Town Hall', { Place: 'Town Hall' }], ['reef-knot', 'time: 7 to 9 pm', { Time: '7 to 9 pm' }], ['reef-knot bare', 'RSVP: 555 0142', { add: 'RSVP: 555 0142' }], ['reef-knot bare', 'add dress code: black tie', { add: 'Dress code: black tie' }], ['reef-knot bare', 'add Note: bring a coat', { add: 'Note: bring a coat' }],
  ['big-words sale', 'it’s Saturday', { Title: 'Studio sale Saturday, 10 to 4, 20% off prints' }, /The post and the wide page say so too\./], ['big-words play', 'May 21 and 22', { Day: 'May 21 and 22' }],
])
test('one piece of a line is taken out alone, and what is left of it still reads', async () => {
  const where = (w) => readPages(w.nodes()).map((page) => flat(page.parts.find((o) => /Tannery/.test(o.text ?? '')).text))
  for (const [ask, left] of [['take out the time', 'June 4 22 Tannery Row'], ['take out the date', 'from 11 22 Tannery Row'], ['it starts at 12', 'June 4, from 12 22 Tannery Row'], ['the date is June 5', 'June 5, from 11 22 Tannery Row']]) {
    const w = await opened('first-bowls', '', 'post'), was = structuredClone(w.nodes()), out = await w.ask(ask)
    assert.deepEqual([...new Set(where(w))], [left], `${ask} → ${out.reply}`)
    assert.match(out.reply, /The story and the wide page say so too\.$/)
    await w.talk.undo()
    assert.deepEqual(w.nodes(), was)
  }
  // a line of its own goes whole, once it is kept, and the reply says who still has it
  const w = await opened('reef-knot')
  assert.match((await w.ask('take out the time')).reply, /^“6 to 8 pm”: take that out\? The story still has it\. It waits for your Keep\.$/)
  assert.match((await w.ask('do it')).reply, /^“6 to 8 pm” is gone\. The story still has it\.$/)
  // with nothing of it left behind: no "at", no price without its dish
  const party = await opened('toasted')
  assert.match((await party.ask('remove the time')).reply, /^“at 8 pm”: take that out\?/)
  const menu = await opened('one-skewer')
  assert.match((await menu.ask('remove the bread')).reply, /^“Bread” with its price: take that out\? The A4 still has it\./)
  await menu.ask('do it')
  assert.ok(!readPages(menu.nodes())[0].parts.some((o) => /^(?:dish|price) 2$/i.test(o.partName ?? '')))
  // an age is no time, and "under" is no "behind" for a line of words
  const under = await opened('hat-dinosaur'), stood = structuredClone(under.nodes())
  assert.equal((await under.ask('put the address under the date')).reply, 'There is no room for “31 Alder Street” there, so nothing moved. Make some words smaller, or drag it where you want it.')
  assert.deepEqual(under.nodes(), stood)
  const older = await opened('hat-dinosaur'), at = byPart(older.page ? readPages(older.nodes()).find(({ id }) => id === older.page) : readPages(older.nodes())[0]).Time
  assert.match((await older.ask('Theo is seven')).reply, /^“is six” is “is seven” now\./)
  for (const page of readPages(older.nodes())) assert.equal(byPart(page).Time ?? at, at)
  // no number there: nothing is taken instead of it
  const mail = await opened('evening mail'), said = structuredClone(mail.nodes())
  assert.equal((await mail.ask('remove the phone number')).reply, 'There is no phone number on it.')
  assert.deepEqual(mail.nodes(), said)
  // a bare hour that is new is said as one
  const bare = await opened('one-stem', 'Wren and Otis, September 18, in the orchard')
  await bare.ask('it starts at 7')
  assert.ok(readPages(bare.nodes()).every((page) => page.parts.some((o) => o.text === 'at 7')))
})
const OFF = { error: 'ai-unavailable' }
table('one more day is one more line, and what it is not is what it was', [
  ...[['also Sunday May 2', 'Sunday May 2'], ['also on May 8', 'May 8'], ['and Saturday 30 January', 'Saturday 30 January'], ['add Sunday May 2 too', 'Sunday May 2']].flatMap(([ask, add]) => [['big-words yards', ask, { add }, /^Added “/], ['paper-shapes rooftop', ask, { add }, /^Added “/]]),
  ['big-words yards', 'it’s May 8 not May 1', { Day: 'Saturday, May 8' }], ['big-words yards', 'its the 8th not the 1st', { Day: 'Saturday, May 8' }], ['big-words yards', 'it’s at 10am not 9am', { Time: '10am' }],
  ['toasted maya', 'its at the park now, not our place', { Place: 'The park' }], ['toasted maya', 'it’s at the park now not our place', { Place: 'The park' }], ['paper-shapes raj', 'it’s at The Crown not the anchor', { Place: 'The Crown' }],
  ['reef-knot bare', 'not the orchard, the barn', { Place: 'The barn' }], ['reef-knot bare', 'not Otis, Otto', { Second: '& Otto' }], ['reef-knot bare', 'it moved to Oak Barn', { Place: 'Oak Barn' }], ['paper-shapes raj', 'it’s Mon/Wed now', { Day: 'Mon/Wed' }],
  ['toasted leo', 'the party is for Leah not Leo', { Name: 'Leah' }], ['reef-knot bare', 'it’s with Otto not Otis', { Second: '& Otto' }], ['reef-knot bare', 'its otto not otis', { Second: '& Otto' }], ['reef-knot bare', 'its Ottis not Otis', { Second: '& Ottis' }],
  ['big-words fair', 'its in the cafeteria now', { Place: 'The cafeteria' }], ['big-words fair', 'its in the cafeteria instead of the gym', { Place: 'The cafeteria' }], ['paper-shapes rooftop', 'its at the library, not the rooftop', { Place: 'The library' }], ['paper-shapes rooftop', 'its the Crown not the rooftop', { Place: 'The Crown' }],
  // (a line with the hours of several days: only the piece they name, and it is offered to them whole)
  ['big-words hours', 'saturday 9-2', {}, /^That line says more than one day, so I left it\. You can say: change “sat 8-3” to “Saturday 9 to 2”\.$/], ['big-words hours', 'change “sat 8-3” to “Saturday 9 to 2”', { Title: 'New hours mon-fri 7-5, Saturday 9 to 2, closed sunday' }], ['paper-shapes zones', 'make it 11am PT', { Time: '11am PT' }],
])
table('a website is itself, never who to reply to and never the words of the request', [
  ...['add our website bluebird.example', 'add our website, bluebird.example', 'put our website on it: bluebird.example', 'website: bluebird.example', 'our website is bluebird.example', 'add bluebird.example'].flatMap((ask) => [['big-words bakery', ask, { add: 'bluebird.example' }, /^(?:Added )?“bluebird\.example”(?: is on it now)?\./], ['reef-knot bare', ask, { add: 'bluebird.example' }]]),
  ['big-words bakery', 'add www.bluebird.example', { add: 'www.bluebird.example' }], ['reef-knot bare', 'rsvp by May 1', { add: 'RSVP by May 1' }, null, { first: ['add our website bluebird.example'] }], ['reef-knot bare', 'our website is wren.example', { Reply: 'wren.example' }, /is “wren\.example” now/, { first: ['add our website bluebird.example'] }],
])
test('a line more never stands on the stripes of an awning, and never takes another one onto them', async () => {
  for (const starter of ['big-words', 'big-words cat', 'big-words bakery', 'big-words yards', 'big-words job', 'big-words mic', 'big-words office']) for (const ask of ['add rsvp to 555 0101', 'also add $100 reward', 'add our website bluebird.example', 'add free parking', 'add “Bring a friend, a chair and something to share”']) {
    const w = await opened(starter), out = await w.ask(ask), at = `${starter} “${ask}” → ${out?.reply}`
    assert.ok(out?.reply, at)
    for (const page of readPages(w.nodes())) {
      const { at: sheet, notes } = drawnAs(w.nodes(), page), awning = notes.find((o) => /_awning$/.test(o.id)), [from, to] = [awning.yPos - sheet.y, awning.yPos - sheet.y + awning.height]
      for (const o of notes.filter((one) => String(one.text ?? '').trim())) { const box = lettersBox(o, sheet); assert.ok(box.bottom <= from || box.top >= to, `${at}: ${page.name}, “${flat(o.text)}” on the stripes`) }
      assert.deepEqual(wordFaults({ at: sheet, notes }), [], at)
    }
  }
})
test('a band that is there for facts and has none yet takes the line, in letters that read on it', async () => {
  const w = await opened('big-words office'), out = await w.ask('add free parking'), page = readPages(w.nodes()).find(({ id }) => id === w.page), line = page.parts.find((o) => o.text === 'Free parking'), band = page.parts.find((o) => /_band$/.test(o.id))
  assert.match(out.reply, /^Added “Free parking”/)
  assert.ok(line && boxOf(line).y >= boxOf(band).y && line.fontSize < 60, JSON.stringify(line))
  assert.ok(contrast(line.fontColor ?? line.foregroundColor, band.backgroundColor) >= 4.5)
})
test('one line of several goes by a sentence, with no agent, and waits for Keep', async () => {
  for (const [starter, ask, gone] of [['toasted swim', 'remove the swimsuit line', 'Bring a swimsuit.'], ['toasted swim', 'take out “Bring a swimsuit.”', 'Bring a swimsuit.'], ['toasted swim', 'remove the line about the swimsuit', 'Bring a swimsuit.']]) {
    const w = await opened(starter), page = () => readPages(w.nodes()).find(({ id }) => id === w.page), before = Object.values(byPart(page())), out = await w.ask(ask)
    assert.match(out?.reply ?? '', /take that out\?/, `${starter} “${ask}”`)
    await w.ask('do it')
    assert.deepEqual(Object.values(byPart(page())), before.filter((text) => text !== gone), `${starter} “${ask}”`)
  }
})
test('the reply to more facts names what is new, and not what the page said before', async () => {
  const w = await opened('paper-shapes chairs'), out = await w.ask('6 pm. Free parking')
  assert.match(out.reply, /^“Free parking” and “6 pm” are on it now\./)
  assert.match(JSON.stringify(byPart(readPages(w.nodes())[0])), /Bring a chair\. Free parking/)
})
test('what is said about a design is never offered as a line of it', async () => {
  for (const ask of ['he’s turning 8 not 7', 'its $14', 'title: Launch night', 'why does it say rooftop', 'don’t change the time', 'its not in the garden']) {
    const w = await opened('paper-shapes rooftop')
    assert.equal(await w.ask(ask), null, ask)
    const { reply } = await w.talk.refused(OFF, ask, { turn: 't' })
    assert.match(reply, /You can say /, ask)
    assert.doesNotMatch(reply, /add “/, ask)
  }
})
test('what nobody read changes nothing, says what can be said, and goes back in the box', async () => {
  for (const starter of ['reef-knot', 'unzipped', 'one-skewer', 'wont-forget', 'long-leash']) for (const ask of ['Weekends', 'we moved it because of the rain', 'Mia, Leo and Ana', 'hmm', 'what is this?']) {
    // (a menu has a place for the days it is served on)
    if (starter === 'one-skewer' && ask === 'Weekends') continue
    const w = await opened(starter), was = structuredClone(w.nodes()), at = `${starter} “${ask}”`
    assert.equal(await w.ask(ask), null, `${at}: not the page’s to answer`)
    const out = await w.talk.refused(OFF, ask, { turn: 't' })
    assert.match(out.reply, /^I did not understand that, so nothing changed\. You can say /, at)
    assert.ok(out.keep && out.reply.length < 240 && !/\n/.test(out.reply), at)
    assert.deepEqual(w.nodes(), was, at)
    // every one of the sentences it offers is understood here
    const offered = out.reply.split('You can say ')[1]
    for (const [, sentence] of offered.matchAll(/“((?:it starts|change the|make it)[^”]*)”/g)) assert.ok((await (await opened(starter)).ask(sentence))?.reply, `${at}: ${sentence}`)
    if (/add “/.test(offered)) assert.match((await (await opened(starter)).ask(/add “[^”]+”/.exec(offered)[0])).reply, /^Added/, at)
    // a guest is told the same, with Save your work under it
    assert.equal((await w.talk.refused({ error: 'guest' }, ask, { turn: 't' })).reply, out.reply, at)
  }
})
test('said while some wait to be chosen, a change is for the page they were made from, not the one whose edge is in sight', async () => {
  const w = await opened('full-bloom'), pages = readPages(w.nodes()), other = pages.find(({ id }) => id !== w.page), sizes = (id) => readPages(w.nodes()).find((one) => one.id === id).parts.filter(wordsOf).map(({ fontSize }) => fontSize)
  assert.ok(other, 'two pages')
  await w.ask('make it warmer')
  w.host.pageInView = () => other.id // the view is on the three, with a strip of the other page at its edge
  const was = [sizes(w.page), sizes(other.id)]
  await w.ask('make the names smaller')
  assert.notDeepEqual(sizes(w.page), was[0])
  assert.deepEqual(sizes(other.id), was[1])
})

test('two people at once: each one’s change lands on the slate as it is by then, and neither loses the other’s', async () => {
  const w = await opened('reef-knot'), other = createDesignTalk({ ...w.host, memory: {} })
  await Promise.all([w.ask('it starts at 7'), other.answer('change the place to The Mill', { turn: 'o1' })])
  for (const page of readPages(w.nodes())) { const now = byPart(page); assert.equal(now.Time, '7 to 8 pm'); assert.equal(now.Place, 'The Mill') }
  // the same line, one after the other: the second reads what the first left
  await w.ask('it starts at 5')
  assert.match((await other.answer('it ends at 9', { turn: 'o2' })).reply, /^5 to 8 pm is 5 to 9 pm now\./)
  // words a teammate took out are not brought back, and the reply is about what stands there
  await w.ask('delete the story')
  assert.doesNotMatch((await other.answer('add Black tie', { turn: 'o3' })).reply, /story/)
  assert.equal(readPages(w.nodes()).length, 1)
})
test('Undo says it is back as it was only when it is: a teammate’s later date stays, and is owned up to', async () => {
  const w = await opened('reef-knot'), day = readPages(w.nodes()).find(({ id }) => id === w.page).parts.find((o) => o.partName === 'Day').id, { undo } = w.host
  await w.ask('change the date to October 4')
  assert.equal((await w.talk.undo()).reply, 'Back as it was.')
  // (it comes in while this person's own step is still settling)
  w.host.settled = async () => { w.host.settled = async () => {}; w.edit(day, { text: 'Sunday, October 10' }) }
  await w.ask('change the date to October 4')
  w.host.undo = async () => { await undo(); w.edit(day, { text: 'Sunday, October 10' }) }
  assert.equal((await w.talk.undo()).reply, 'Your change is undone. What somebody else changed since is still there.')
})
/** Three finished designs shown to somebody with no agent: a message on an empty slate, and what is said after it. */
async function three(words) {
  let page = null
  const w = world({ nodes: [], host: { pageInView: () => page, choose: (id) => { page = id }, now: () => NOW } })
  await pageWords()
  const out = await w.talk.refused(OFF, words, { turn: 't0' }), items = () => w.state().choice?.items ?? []
  return { ...w, out, items, says: () => items().map(({ nodes }) => optionsOf(nodes).map((o) => flat(o.text ?? '')).filter(Boolean).join(' | ')), page: () => page }
}
test('a card or a business card chosen from the three has all its sides, with every word that is said to be on it', async () => {
  const w = await three('business card for Dana Whitlock, owner, Whitlock Plumbing, 555-0162, dana@whitlockplumbing.example, whitlockplumbing.example')
  assert.match(w.out.reply, /You see the front\. The back comes with it\.$/)
  for (const nth of [0, 1, 2]) {
    const one = await three('business card for Dana Whitlock, owner, Whitlock Plumbing, 555-0162, dana@whitlockplumbing.example, whitlockplumbing.example')
    const { reply } = await one.talk.pick(one.items()[nth].key), pages = readPages(one.nodes())
    assert.match(reply, /Every word you gave me is on it\.$/)
    assert.deepEqual(pages.slice(0, 2).map(({ name }) => name), ['Front', 'Back'])
    for (const said of ['Dana Whitlock', 'Whitlock Plumbing', '555-0162', 'dana@whitlockplumbing.example', 'whitlockplumbing.example']) assert.ok(JSON.stringify(byPart(pages[1])).includes(said) || JSON.stringify(byPart(pages[0])).includes(said), `${nth}: ${said}`)
    assert.match((await one.ask('the email is hello@whitlockplumbing.example', [one.page()])).reply, /“hello@whitlockplumbing\.example” now, on the back\./)
    await one.talk.undo(); await one.talk.undo()
  }
  const thanks = await three('Need a thank you card for Coach Rivera from the U10 girls')
  assert.match(thanks.out.reply, /The other sides come with it\.$/)
  const { reply } = await thanks.talk.pick(thanks.items()[0].key), all = readPages(thanks.nodes()).map(byPart)
  assert.equal(all.length, 4)
  assert.match(JSON.stringify(all), /Coach Rivera.*U10 girls/)
  for (const [, words] of reply.matchAll(/I kept “([^”]+)”/g)) assert.ok(JSON.stringify(all).includes(words), reply)
})
test('what is said while the three wait is done on all three, by a guest too, and stays when one is chosen', async () => {
  const w = await three('a wedding invitation for Wren and Otis, September 18, in the orchard')
  for (const [ask, says] of [['3 pm', /3 pm/], ['move it to the barn', /The barn/], ['add no early birds', /No early birds/], ['it’s September 25', /Saturday, September 25/]]) {
    const out = await w.ask(ask)
    assert.match(out?.reply ?? 'nothing', / All three have it\. Which one\?$/, ask)
    assert.equal(w.items().length, 3, ask)
    for (const one of w.says()) assert.match(one, says, ask)
    assert.equal(w.nodes().length, 0, 'nothing is on the slate before one is chosen')
    assert.equal(w.state().choice.turn, w.seen.at(-1).choice.turn)
  }
  const was = w.items().map(({ nodes }) => nodes[0].options.backgroundColor)
  assert.match((await w.ask('make it warmer')).reply, /^Done\. All three have it\./)
  assert.notDeepEqual(w.items().map(({ nodes }) => nodes[0].options.backgroundColor), was)
  assert.match((await w.ask('undo')).reply, /^Back as it was\./)
  assert.deepEqual(w.items().map(({ nodes }) => nodes[0].options.backgroundColor), was)
  // what nobody reads leaves them there, and goes back in the box
  const odd = await w.ask('bigger names')
  assert.match(odd.reply, /^I did not understand that, so nothing changed\./)
  assert.ok(odd.keep && w.items().length === 3)
  // what another part of Slatebox answers is not taken from it
  for (const ask of ['import from Canva', 'how do I share this?']) { assert.equal(await w.ask(ask), null, ask); assert.equal(w.items().length, 3, ask) }
  // ... but nothing else is started over them
  assert.match((await w.ask('make a retro for the team')).reply, /^One thing at a time, so nothing changed\. The three still wait: say “you choose”/)
  assert.equal(w.items().length, 3)
  const kept = w.says()[1], { reply } = await w.talk.pick(w.items()[1].key), now = readPages(w.nodes())[0]
  assert.equal(reply, 'Done, and on your slate. Say what else to change.')
  assert.equal(now.parts.filter(wordsOf).map((o) => flat(o.text)).join(' | '), kept)
  assert.deepEqual(wordFaults(drawnAs(w.nodes(), now)), [])
  await w.talk.undo()
  assert.equal(w.nodes().length, 0)
})
test('a design says which words of theirs it leaves off before anybody chooses it, until they add them', async () => {
  const w = await three('invite for Maya\'s 5th bday, unicorn theme, Sunday 1/17 11am-1pm, our place 42 Elm St')
  const short = w.items().filter((one) => one.short)
  assert.ok(short.length > 0)
  for (const one of w.items()) assert.equal(/unicorn theme/i.test(optionsOf(one.nodes).map((o) => o.text ?? '').join(' ')), !one.short, one.name)
  assert.match(short[0].short, /^Not on this one: “unicorn theme”\.$/i)
  await w.ask('add unicorn theme')
  assert.deepEqual(w.items().filter((one) => one.short), [])
})
test('an agent that did not finish leaves the ready-made designs in their words', async () => {
  const server = { call: async (name) => (name === 'designProgress' ? { state: 'failed', reason: 'late', running: false, n: 0, takes: [] } : null) }
  const w = world({ nodes: [], server, host: { pageInView: () => null } })
  const out = await w.talk.take({ run: true, id: 'r1', title: 'invitation' }, { turn: 't1', message: 'a wedding invitation for Wren and Otis, September 18, in the orchard' })
  assert.match(out.reply, /^The agent did not make one just now\. These are ready-made, and cost nothing\./)
  assert.ok(!out.failed)
  assert.equal(w.state().choice.items.length, 3)
  assert.match(JSON.stringify(w.state().choice.items.map(({ nodes }) => nodes)), /Wren/)
})
test('on an empty slate what the front door reads as a design is met with its designs', async () => {
  for (const [ask, kind] of [['Wren and Otis are getting married September 18', 'invitation'], ['back to school night flyer, September 9, 6 pm, Maple Hill School', 'flyer'], ['christmas party invitation Dec 20 at Joe’s', 'invitation'], ['lost cat poster, call 555 0177', 'poster'], ['a card for my mom', 'card']]) {
    assert.equal(doorAsk(ask)?.id, kind, ask)
    const w = world({ nodes: [], host: { pageInView: () => null } })
    await w.talk.refused(OFF, ask, { turn: 't' })
    assert.equal(w.state().choice?.items.length, 3, ask)
  }
  for (const ask of ['plan a menu for the week', 'post it notes for the retro', 'a story map for our app', 'make a retro', 'an invitation list', 'plan my wedding']) assert.equal(doorAsk(ask), null, ask)
})
test('two toothbrushes are two in any other colors: neither like the other, nor like the page', async () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), apart = (a, b) => Math.hypot(...rgb(a).map((value, i) => value - rgb(b)[i]))
  for (const ask of ['make it warmer', 'make it cooler', 'make it calmer', 'make it brighter', 'other colors']) {
    const w = await opened('two-brushes'), out = await w.ask(ask)
    if (!w.state().choice) continue
    for (const item of w.state().choice.items) {
      const [page] = readPages(item.nodes), { main, accent } = page.parts.find((o) => o.artwork?.tokens?.main).artwork.tokens, paper = page.options.backgroundColor
      for (const [a, b] of [[main, accent], [main, paper], [accent, paper]]) assert.ok(apart(a, b) > 40, `${ask}, ${item.name}: ${a} and ${b}, ${out.reply}`)
    }
  }
})
test('the table is as long as it says', () => assert.ok(rows >= 200, String(rows)))

table('a list of days is one day of the page, and only what they say is wrong of an address is changed', [
  ['big-words list', 'it’s May 13-15 now', { Day: 'May 13-15' }], ['big-words list', 'it’s May 13, 14, 15 now', { Day: 'May 13, 14, 15' }], ['big-words list', 'it’s May 13', { Day: 'May 13' }], ['big-words list', 'it’s at 8pm now', { Time: 'at 8pm' }],
  ['big-words camp', 'change June 7-11 to June 8-11', { Day: 'June 8-11, 14-18' }], ['big-words camp', 'it’s June 14-18 now', { Day: 'June 14-18' }], ['big-words yoga', 'make it Mon/Wed', { Day: 'Mon/Wed' }], ['big-words yoga', 'its tue thu now', { Day: 'Tue Thu' }],
  ['big-words maple', 'it’s 1422 Maple Ave not 1420', { Place: '1422 Maple Ave Minneapolis, MN 55407' }], ['big-words maple', 'it’s in St. Paul not Minneapolis', { Place: '1420 Maple Ave St. Paul, MN 55407' }], ['big-words maple', 'it’s at The Mill not 1420 Maple Ave', { Place: 'The Mill' }],
])
table('"the 4th" is of the month the page says, and the ceremony is not the whole party', [
  ['toasted swim', 'its on the 4th', { Day: 'Sunday, April 4' }], ['toasted swim', 'it’s Saturday the 10th', { Day: 'Saturday, April 10' }], ['big-words bakery', 'it’s now Sunday the 14th', { Day: 'Sunday, February 14' }], ['big-words list', 'it’s the 7th', { Day: 'May 7' }],
  ['toasted swim', 'make it the 28th', {}, /The 28th of which month\? .*April 28.* March 28/], ['reef-knot bare', 'the date moved to October 2', { Day: 'Saturday, October 2' }], ['reef-knot bare', 'it’s going to be September 25', { Day: 'Saturday, September 25' }],
  ['big-words maple', 'it’s now Sunday the 14th', { Day: 'Sunday the 14th' }], ['big-words sunday', 'make it Feb 13 and 14', { Day: 'Feb 13 and 14' }], ['big-words year', 'it’s on the 11th', { Day: 'Saturday, March 11, 2028' }],
])
test('when the ceremony starts is changed where the page says it, and the time of the day stays', async () => {
  const w = await opened('reef-knot'), page = () => byPart(readPages(w.nodes()).find(({ id }) => id === w.page)), time = page().Time
  await w.ask('add ceremony at 4, dinner at 6'); await w.ask('the ceremony starts at 4:30')
  assert.equal(page().Time, time)
  assert.ok(Object.values(page()).includes('Ceremony at 4:30, dinner at 6'), JSON.stringify(page()))
})
test('"X not Y" finds the word on another side of the card, and without its "the"', async () => {
  // ("Use this one" leaves the front selected)
  for (const held of [false, true]) for (const [starter, said, ask, from, to] of [['wont-forget', undefined, 'it’s for Bea not Beatriz', 'Beatriz', 'Bea'], ['wont-forget', undefined, 'for the couch not the sofa', 'sofa', 'couch'], ['paper-shapes card', undefined, 'she’s the designer not the architect', 'Architect', 'Designer'], ['toasted swim', undefined, 'he’s turning 7 not 6', 'is 6', 'is 7']]) {
    const w = await opened(starter, said, undefined, { held }), all = () => readPages(w.nodes()).flatMap(({ parts }) => parts.map(wordsOf)).join(' | ')
    assert.match(all(), new RegExp(from), ask)
    const { reply } = await w.ask(ask)
    assert.match(reply, / now/, `${ask}, front selected ${held}: ${reply}`)
    assert.doesNotMatch(all(), new RegExp(from), ask); assert.match(all(), new RegExp(to), ask)
  }
})
test('"delete the story" never takes the page that is selected, where there is no story', async () => {
  // ("Use this one" leaves the page selected)
  for (const held of [false, true]) for (const starter of ['unzipped', 'big-words maple', 'wont-forget', 'long-leash mail']) for (const ask of ['delete the story', 'remove the story', 'delete our story']) {
    const w = await opened(starter, undefined, undefined, { held }), was = JSON.stringify(w.nodes()), { reply } = await w.ask(ask)
    assert.equal(JSON.stringify(w.nodes()), was, `${starter}, selected ${held}: ${ask}: ${reply}`)
    assert.match(reply, /There is no story here/, `${starter}, selected ${held}: ${ask}`)
  }
})

test('our brand, on a page that shows another team than the one open now: that is said, and nothing changes', async () => {
  const said = 'You switched to another team. Load this page again.'
  const w = await opened('reef-knot'), was = structuredClone(w.nodes()), talk = createDesignTalk({ ...w.host, memory: {}, kit: async () => ({ refused: said }) })
  assert.equal((await talk.answer('use our brand', { turn: 'b1' })).reply, said)
  assert.deepEqual(w.nodes(), was)
})
test('a drawing a visitor asks for gets one answer: the agent draws it, and nothing says it was not understood', async () => {
  const guest = async (text) => (await opened('two-brushes')).talk.refused({ error: 'guest' }, text, { turn: 't' })
  for (const text of ['draw two chairs under the tree', 'can you draw two chairs under the tree', 'please sketch little birds around the names', 'paint the barn behind it']) assert.equal(await guest(text), null, text)
  // (about the page, and no drawing)
  for (const text of ['draw attention to the date', 'draw more attention to the names']) assert.match((await guest(text))?.reply ?? '', /^I did not understand that/, text)
})
