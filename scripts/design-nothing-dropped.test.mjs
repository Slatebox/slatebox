// With no agent, every fact a person typed for a design stands on it or is named in the reply as left off. And the ways of asking
// that put the facts right behind the kind ("coffee cart menu, espresso 3, ...") are read as the design they are.
import test from 'node:test'
import assert from 'node:assert/strict'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { loadStarter, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { world } from './fixtures/design-world.mjs'
import { REQUESTS } from './fixtures/typed-facts.mjs'

const now = () => new Date(2026, 11, 25, 12)
const asked = async (text) => { const w = world({ nodes: [], host: { pageInView: () => null, now, made: () => null } }); await w.talk.refused({ error: 'ai-unavailable' }, text, { turn: 't0' }); return w }
const flat = (text) => ` ${String(text ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()} `
/** Whether a fact is there as itself: "7" is not in "17" or "7:30". */
function has(text, fact) {
  const all = flat(text)
  return fact.toLowerCase().split('|').some((one) => {
    for (let at = all.indexOf(one); at >= 0; at = all.indexOf(one, at + 1)) if (!/[\p{L}\p{N}]/u.test(all[at - 1]) && !(/\p{N}$/u.test(one) && /^\p{N}|^[.:,]\p{N}/u.test(all.slice(at + one.length)))) return true
    return false
  })
}

for (const kind of [...new Set(REQUESTS.map(([is]) => is))].filter((is) => !['resume', 'certificate'].includes(is))) {
  const rows = REQUESTS.filter(([is]) => is === kind)
  test(`${kind}: every fact of ${rows.length} requests is on each design offered, or named as left off`, async () => {
    for (const [, text, facts] of rows) {
      const { choice } = (await asked(text)).state()
      assert.ok(choice?.items.length, `a design for: ${text}`)
      for (const { key, name, short } of choice.items) {
        const w = await asked(text), { reply } = await w.talk.pick(key), page = optionsOf(w.nodes()).map((one) => one.text ?? '').join('\n')
        const lost = facts.filter((fact) => !has(page, fact) && !has(reply, fact))
        assert.deepEqual(lost, [], `${name}: ${text}\n${reply}`)
        assert.ok(facts.every((fact) => has(page, fact)) || short, `${name} says so before it is chosen: ${text}`)
      }
    }
  })
}
test('words that belong together are named together, though one of them stands in another line', async () => {
  for (const [text, whole] of [['pizza menu: Margherita 12, Pepperoni 14, gluten free base +3, free delivery over $30', 'gluten free base +3'], ['coffee cart menu, espresso 3, oat latte 5, oat milk +0.75', 'oat milk +0.75']]) {
    const { said } = startersFit('menu', text, now()), { left } = wordStarter(await loadStarter('one-skewer'), 'menu', said)
    assert.ok(left.includes(whole), `${text}: ${left.join(' | ')}`)
  }
  // (Omar is on the card: only what is not is named)
  const { said, names } = startersFit('card', 'anniversary card for my husband Omar, 10 years', now())
  for (const name of names) assert.ok(!wordStarter(await loadStarter(name), 'card', said).left.some((words) => /Omar/.test(words)), name)
})
test('a design asked for with its facts right behind the kind is read, and work about designs is not', () => {
  for (const [text, kind] of [['coffee cart menu, espresso 3, cortado 3.75', 'menu'], ['hair salon price list Studio Nine: cut 35, kids cut 18', 'menu'], ['biz card for my lawn care, Greg Mills, 555-0166', 'business-card'], ['business card tutor math and physics, Ivy Chen, ivy@example.com', 'business-card'], ['apartment for rent flyer, 2 bed 1 bath, $1450 a month', 'flyer'], ['lost cat poster, call 555 0133', 'poster'], ['certificate of completion for Daniel Osei', 'certificate']]) assert.equal(startAsk(text)?.id, kind, text)
  for (const text of ['make the menu bigger, 20 pt, 2 columns', 'business card holder, black, $20', 'business card reader for the shop', 'flyer distribution plan, 3 routes, 2 people', 'menu of options, plan 1, plan 2', 'change the menu, soup 7, salad 9', 'price list ideas', 'plan the bake sale flyer, due May 3', 'certificate of insurance checklist', 'tasks for the flyer, 3 people', 'team menu tasks: soup 7, salad 9', 'compare business card printers, 555-0100', 'the budget for flyer printing, $300']) assert.equal(startAsk(text), null, text)
})
