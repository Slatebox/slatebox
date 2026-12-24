// The finished designs as pages, in the words people have (scripts/make-pages.mjs lays them out by the engine's own rules and the
// fonts the app serves): no words stand on other words, none leave the page and none are too long, whatever the name.
import assert from 'node:assert/strict'
import test from 'node:test'
import { MAKE } from '../web/app/imports/api/common/make/list.mjs'
import { loadStarter, starterNames, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { looksOf } from '../web/app/imports/api/common/make/your-words.mjs'
import { layoutWords } from './design-starters-still.mjs'
import { madeOf, pagesMade, wordFaults } from './make-pages.mjs'

const now = new Date(2026, 11, 22)
const all = async (kind, text) => { const out = []; for (const one of await madeOf(kind, text, now)) for (const page of await pagesMade(one)) out.push(...wordFaults(page).map((fault) => `${one.name} ${page.shape.id}: ${fault}`)); return out }

test('as they are made, on a page too: no words on words, and none smaller than they were drawn', async () => {
  for (const { id: kind } of MAKE) for (const name of starterNames(kind)) {
    const made = wordStarter(await loadStarter(name), kind, saidOf('', now)), found = []
    for (const page of await pagesMade(made)) found.push(...wordFaults(page), ...page.notes.filter((o) => String(o.text ?? '').trim() && layoutWords(o).scale < 0.985).map((o) => `${o.id} shrinks to ${layoutWords(o).scale.toFixed(2)}`))
    assert.deepEqual(found, [], name)
  }
})
const PAIRS = [['Jo', 'Al'], ['Wren', 'Otis'], ['Priya', 'Tom'], ['Peggy', 'Jörg'], ['Priya Shah', 'Tom Lee'], ['Bartholomew', 'Alexandria'], ['Maximiliana', 'Jo'], ['Jean-Philippe', 'Marie-Antoinette'], ['Bartholomew Montgomery', 'Alexandria Featherstone'], ['Dr. Guillermo de la Cruz', 'Svetlana Khodorkovskaya']]
for (const [a, b] of PAIRS) test(`${a} and ${b}: no words on words, whatever the names`, async () => {
  assert.deepEqual(await all('invitation', `A wedding invitation for ${a} and ${b}, September 18 at half past four, in the orchard, 12 Mill Lane, reply by August 1 to wren@example.com`), [])
})
for (const name of ['Al', 'Mina', 'Maximiliana', 'Jean-Philippe', 'Alexandria Featherstone', 'Åsgeir Qvigstad']) test(`${name}'s birthday, shower and dinner: no words on words`, async () => {
  for (const text of [`A birthday party for ${name}, turning six, on Saturday at 2, at our house, reply to 555 0142`, `Baby shower for ${name}, May 9 at noon at 44 Alder Street`, `Dinner at ${name}’s, November 13 at half past seven, 14 Harbor Street`]) assert.deepEqual(await all('invitation', text), [], text)
})
// what no drawn design is for: every look, at every size of its kind
const OTHERS = [['invitation', 'Ana Ruiz is retiring, June 5, 6 pm, at Harbor Hall, 14 Harbor Street, reply to ana@example.com by May 20'], ['invitation', 'A celebration of life for Joe Park, March 4 at 2 pm, Grace Chapel, no flowers please, bring a story to tell'], ['invitation', 'Halloween party'],
  ['invitation', 'Our wedding, Ana and Luis, June 5, 4 pm, St Mary’s Church, Riverton. RSVP by May 1 to ana@example.com. Black tie. Parking at the church. Dinner to follow at the Rex, with dancing until late'],
  ['flyer', 'Lost dog, brown, answers to Biscuit, call 555 0142'], ['flyer', 'Math tutoring, grades 6 to 9, $30 an hour, call 555 0142'], ['flyer', 'Recycling: glass on Mondays, paper on Wednesdays, everything else on Fridays, and please rinse the jars, flatten the boxes and leave the lids off'],
  ['poster', 'concert poster for The Loud Neighbors on Friday at 8, The Rex'], ['poster', 'Donaudampfschifffahrtsgesellschaft'], ['menu', 'Casa Lupe: birria tacos 14, elote 6, ceviche 16'], ['menu', `Ember Row, open Tuesday to Sunday, 5 to 10, 12 Mill Lane: ${Array.from({ length: 16 }, (_, i) => `dish with a longer name ${i + 4}`).join(', ')}`],
  ['card', 'a birthday card for my dad'], ['card', 'Congratulations Leo on graduating. We are so proud of you. Come home soon, there is cake. Love from Aunt May'], ['business-card', 'Ana Ruiz, photographer, 555 0142, ana@example.com, River North'], ['business-card', 'Alexandria Featherstone-Montgomery, consulting structural engineer, 555 0142, alexandria@featherstone.example.com, 1400 Featherstone Road'],
  ['post', 'We are open late on Fridays from May 2'], ['post', 'Our bakery has new sourdough on Saturday. Come early! The first loaves are out at seven, and last week they were gone by nine. Rye is back too.'], ['story', 'The new menu starts Monday'], ['invitation', 'Свадьба Анны и Ивана, 5 июня']]
for (const [kind, text] of OTHERS) test(`${kind}: ${text.slice(0, 60)}: every look holds it, words on nothing, nothing smaller than it can be read`, async () => {
  const said = saidOf(text, now, kind), faults = []
  for (const name of looksOf(kind)) for (const page of await pagesMade(wordStarter(await loadStarter(name), kind, said))) {
    faults.push(...wordFaults(page).map((fault) => `${name} ${page.shape.id}: ${fault}`), ...page.notes.filter((o) => String(o.text ?? '').trim() && layoutWords(o).scale < 0.8).map((o) => `${name} ${page.shape.id} ${o.id} shrinks to ${layoutWords(o).scale.toFixed(2)}`))
  }
  assert.deepEqual(faults, [])
})
