// Which of our drawings a request is about, and how sure that is: 290 requests as ordinary people write them, sorted by eye into
// right, near and wrong (design-match-requests.mjs). A wrong picture is worse than none, so what is not sure is left to a page
// that needs no drawing. The agent's own pick is not part of this: it can only do better.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { THINGS } from '../web/app/server/design/things/index.mjs'
import { LIKELY, matchOf, NEAR, NONE, SURE } from '../web/app/server/design/things/match.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { offer, orderOf } from '../web/app/server/design/ready/choose.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { readAnswer } from '../web/app/server/design/ready/guard.mjs'
import { kindById } from '../web/app/server/design/ready/kinds.mjs'
import { LATER, listOf, REQUESTS } from './design-match-requests.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
const asked = (label, ...turns) => designContext(designOf(label), designBrief(turns, designOf(label)), null, NOW)
function sorted(rows) {
  const out = { fits: [], near: [], none: [], wrong: [] }
  for (const [words, right, near] of rows) {
    const { thing, sure } = matchOf({ words }), shown = sure >= LIKELY ? thing : null, how = !shown ? (right ? 'none' : 'fits') : listOf(right).includes(shown) ? 'fits' : listOf(near).includes(shown) ? 'near' : 'wrong'
    out[how].push(`${words} → ${thing} (${sure})`)
  }
  return out
}

test('every drawing the requests name is one of ours', () => {
  for (const [words, right, near] of [...REQUESTS, ...LATER]) for (const key of [...listOf(right), ...listOf(near)]) assert.ok(THINGS[key], `${key} for ${words}`)
})
test('of 150 requests at least 140 get a drawing a person would call right, or none where we have none, and not one a wrong one', () => {
  const { fits, near, none, wrong } = sorted(REQUESTS)
  assert.equal(REQUESTS.length, 150)
  assert.deepEqual(wrong, [])
  assert.ok(fits.length >= 140, `${fits.length} fit\nnear: ${near.join('\n')}\nnone: ${none.join('\n')}`)
})
test('of the requests written later at least nine in ten fit, and two at the most are wrong', () => {
  const { fits, near, none, wrong } = sorted(LATER)
  assert.ok(wrong.length <= 2, wrong.join('\n'))
  assert.ok(fits.length >= LATER.length * 0.9, `${fits.length} of ${LATER.length}\nwrong: ${wrong.join('\n')}\nnear: ${near.join('\n')}\nnone: ${none.join('\n')}`)
})
test('it says how sure it is: named, called for by the day, named in passing, not at all', () => {
  assert.deepEqual(matchOf({ words: 'lawn mowing in Hollis' }), { thing: 'mower', sure: SURE })
  assert.equal(matchOf({ words: 'a birthday party for my nephew' }).sure, LIKELY)
  assert.equal(matchOf({ words: 'tenants meet on Monday, bring a chair' }).sure, NEAR)
  assert.deepEqual(matchOf({ words: 'tenants meet on Monday' }), { thing: null, sure: NONE })
})
test("the agent's pick stands where their words name nothing surely; what they named by its own name stands before it, and what they do not want is never shown", () => {
  assert.equal(matchOf({ words: 'tenants meet on Monday' }, 'house').thing, 'house')
  assert.equal(matchOf({ words: 'a birthday party, she loves the sea' }, 'shell').thing, 'shell')
  assert.equal(matchOf({ words: 'a flyer for our robot club' }, 'flower').thing, 'robot')
  assert.notEqual(matchOf({ words: 'a birthday party, no balloons please' }, 'balloons').thing, 'balloons')
  assert.equal(matchOf({ words: 'tenants meet on Monday' }, 'spaceship of doom').thing, null)
})
const NEEDS = ['event/one-big-thing', 'event/pattern-night', 'card/the-thing', 'event/photo-notice']
test('nothing sure: the pages that are nothing without a drawing come last, also where the agent named one; a sure one brings them back', () => {
  const kind = kindById('event-flyer'), unsure = asked('flyer', 'a flyer, tenants meet on Monday at 7'), sure = asked('flyer', 'a flyer for our bike repair day')
  const first = offer(TEMPLATES, { family: 'event', kind, design: unsure }).map(({ id }) => NEEDS.includes(id)), at = first.indexOf(true)
  assert.ok(first.length >= 2 && (at < 0 || (at > 0 && !first.slice(at).includes(false))), JSON.stringify(first))
  const all = offer(TEMPLATES, { family: 'event', kind, design: sure, most: 30 }), big = [{ template: 'event/one-big-thing' }]
  assert.equal(orderOf(all, big, true)[0].template.id, 'event/one-big-thing')
  assert.ok(!NEEDS.includes(orderOf(all, big, false)[0].template.id))
  assert.ok(NEEDS.includes(orderOf(all, big, false).at(-1).template.id))
  // (a lost dog's page keeps the place of its photo, drawing or not)
  const lost = offer(TEMPLATES, { family: 'event', kind: kindById('lost-pet-flyer'), design: asked('flyer', 'a flyer, our ferret Momo is lost, call 555-0100') })
  assert.equal(orderOf(lost, [{ template: 'event/photo-notice' }], false)[0].template.id, 'event/photo-notice')
})
test('a page whose request nothing of ours shows has no drawing named; a striped cat gets its stripes', () => {
  const of = (words, thing, id = 'event-flyer') => complete(readAnswer({ words: {}, thing }, 'event').content, { design: asked('flyer', words), kind: kindById(id), family: 'event', lang: 'en', now: NOW, lean: 0, spots: [] }).thing
  assert.equal(of('a flyer, tenants meet on Monday at 7', ''), null)
  assert.equal(of('a flyer for our bike repair day', ''), 'bike')
  assert.equal(of('lost cat, an orange tabby, call 555-0100', '', 'lost-pet-flyer'), 'stripedcat')
})
