// An hour without am or pm is never put on a page by a guess: it has the page's own half where that is likely, what the words say where
// they say it, and otherwise there is one question with two ways on, and either of them settles it (fixtures/design-hours.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { made } from './fixtures/design-made.mjs'
import { HOURS, OF_ANOTHER } from './fixtures/design-hours.mjs'
import { world } from './fixtures/design-world.mjs'
import * as facts from '../web/app/imports/api/common/design/facts.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'

const flat = (text) => String(text ?? '').replace(/\s+/g, ' ')
/** The pottery flyer with another time and headline. ask(words): what its reply is; time(): what the page says of the time now. */
function flyer(was, headline) {
  const nodes = structuredClone(made('pottery')), line = optionsOf(nodes).find(({ text }) => flat(text).includes('1 to 3 pm')), before = flat(line.text).split('1 to 3 pm')[0]
  line.text = flat(line.text).replace('1 to 3 pm', was)
  if (headline) optionsOf(nodes).find(({ text }) => /Pottery/.test(flat(text))).text = headline
  const w = world({ nodes })
  return { ask: async (words) => (await w.ask(words, ['design-page']))?.reply ?? '', nodes: w.nodes, time: () => { const now = flat(optionsOf(w.nodes()).find(({ id }) => id === line.id).text); return now.startsWith(before) ? now.slice(before.length) : now.replace(/^.*\d{1,2} at /, '') } }
}
const waysOn = (reply) => /You can say: (.*)\.$/.exec(reply)?.[1].split(/, or /) ?? []
const TWO = /^(?:\d{1,2}(?::\d\d)? am or \d{1,2}(?::\d\d)? pm|Midnight or noon)\? It says /

for (const how of ['kept', 'words', 'asked']) test(`an hour without am or pm, ${how}: ${HOURS.filter((row) => row[4] === how).length} pages and sentences`, async () => {
  for (const [was, said, headline, now] of HOURS.filter((row) => row[4] === how)) {
    const about = `${was}${headline && ` (${headline})`}: ${said}`, page = flyer(was, headline), before = structuredClone(page.nodes()), reply = await page.ask(said)
    if (how !== 'asked') { assert.equal(page.time(), now, about); assert.doesNotMatch(reply, /\?/, about); continue }
    assert.match(reply, TWO, about)
    assert.deepEqual(page.nodes(), before, `${about}: nothing changes before they choose`)
    const ways = waysOn(reply), gives = []
    assert.equal(ways.length, 2, about)
    for (const way of ways) { const one = flyer(was, headline); await one.ask(said); assert.doesNotMatch(await one.ask(way), /\?/, `${about}: ${way}`); gives.push(one.time()) }
    assert.equal(gives.join(' / '), now, about)
  }
})
test('"5 am or 5 pm?" is answered with one word, as well as with the whole of it', async () => {
  for (const [was, said, answer, now] of [
    ['10 am', 'its at 5', 'pm', '5 pm'], ['10 am', 'its at 5', 'AM', '5 am'], ['10 am', 'its at 5', '5pm', '5 pm'], ['10 am', 'its at 5', 'in the evening', '5 pm'], ['10 am', 'its at 5', 'the second one', '5 pm'],
    ['10 am', 'its at 5 sharp', '5 p.m.', '5 pm sharp'], ['10 am', 'its at 12', 'noon', 'noon'], ['10 am to 12 pm', 'its at 5', '5 pm', '5 to 7 pm'],
    // at night is before midnight or after it, whichever the hour is
    ['10 am', 'its at 5', 'at night', '5 pm'], ['10 am', 'its at 1', 'at night', '1 am'], ['10 am', 'its at 12', 'at night', 'midnight'], ['10 am', 'its at 12', 'midnight', 'midnight'],
    // another hour is another time, and no answer to this
    ['10 am', 'its at 5', '6 pm', '6 pm'], ['10 am', 'its at 5', 'noon', 'noon'], ['10 am', 'its at 5', 'midnight', 'midnight'], ['10 am', 'its at 5', 'never mind', '10 am'],
    ['10 am', 'its at 5', '19:00', '19:00'], ['10 am', 'its at 5', 'no, 19:00', '19:00'], ['10 am', 'its at 5', 'make it noon', 'noon'],
  ]) {
    const page = flyer(was)
    await page.ask(said)
    assert.doesNotMatch(await page.ask(answer), /\?/, `${said}: ${answer}`)
    assert.equal(page.time(), now, `${said}: ${answer}`)
  }
})
test('a time of something else on the page is offered with am or pm where it would be asked for', async () => {
  for (const [was, said, ways, now] of OF_ANOTHER) {
    const page = flyer(was), reply = await page.ask(said)
    assert.deepEqual([page.time(), waysOn(reply)], [was, ways], `${was}: ${said}`)
    assert.doesNotMatch(await page.ask(ways[1]), /\?/)
    assert.equal(page.time(), now)
  }
})
test('which half of the day words say an hour is in', () => {
  for (const [text, hour, half] of [['Pancake breakfast', '9', 'a'], ['Dinner', '7', 'p'], ['doors at 5', '5', 'p'], ['the red doors on Main St', '5', null], ['Brunch', '11', 'a'], ['Brunch', '1', 'p'], ['Lunch', '12', 'p'], ['Movie night', '8', 'p'], ['Movie night', '1', null], ['Knight school', '7', null], ['Good morning, good night', '7', null], ['Bake sale', '10', null]]) assert.equal(facts.halfOf(text, hour), half, `${text}, ${hour}`)
})
