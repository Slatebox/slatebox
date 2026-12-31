// What people type about a design that is on their slate, small letters, slips and all (fixtures/design-typed.mjs: over 900 sentences on five
// pages just as a run leaves them kept): what each changes, that its reply says so, that one Undo takes it back whole, and that what has two
// readings, or is so already, changes nothing. No model, no words of a model: a sentence no rule reads is the agent's (null).
import test from 'node:test'
import assert from 'node:assert/strict'
import { MADE, made } from './fixtures/design-made.mjs'
import { TYPED, effectOf } from './fixtures/design-typed.mjs'
import { world } from './fixtures/design-world.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'

const NOW = new Date(2026, 11, 25, 12)
const opened = (which) => world({ nodes: made(which), host: { pageInView: () => 'design-page', now: () => NOW, made: () => null } })

let changing = 0, still = 0
for (const [which, rows] of Object.entries(TYPED)) {
  test(`${which}: ${rows.length} typed sentences`, async () => {
    const wrong = []
    for (const [said, reply, effect] of rows) {
      const w = opened(which), was = structuredClone(w.nodes()), out = await w.ask(said, ['design-page'])
      if (effect) changing += 1
      else still += 1
      const row = [out?.reply ?? null, effectOf(was, w.nodes())], say = (what) => wrong.push(`“${said}”: ${what}`)
      if (row[0] !== reply) say(`says ${JSON.stringify(row[0])}, not ${JSON.stringify(reply)}`)
      if (row[1] !== effect) say(`does ${JSON.stringify(row[1])}, not ${JSON.stringify(effect)}`)
      if (!effect) { assert.deepEqual(w.nodes(), was, said); continue }
      // a change is never without a word, and what the reply says a line reads now is on the page
      if (!row[0]) say('changed without a word')
      const on = optionsOf(w.nodes()).map((o) => String(o.text ?? '').replace(/\s+/g, ' ')).join(' | ')
      for (const [, now] of row[0]?.matchAll(/ is “([^”]+)” now/g) ?? []) if (!on.includes(now)) say(`${now} is not on it`)
      await w.talk.undo()
      try { assert.deepEqual(w.nodes(), was) } catch { say('Undo leaves something') }
    }
    assert.equal(wrong.length, 0, `${wrong.length} of ${rows.length}:\n${wrong.join('\n')}`)
  })
}
test('there are enough of them, and a third or more change nothing or ask', () => {
  assert.deepEqual(Object.keys(TYPED).sort(), [...MADE].sort())
  assert.ok(changing + still >= 120 && still * 3 >= changing + still, `${changing} change, ${still} do not`)
})

test('what a question offers to say does what it says, and is not asked about again', async () => {
  let offers = 0
  for (const [which, rows] of Object.entries(TYPED)) for (const [said, reply] of rows) {
    const list = /You can say: (.+)\.$/.exec(reply ?? '')?.[1]
    for (const one of list?.split(/, or (?=change|add|make|take|it starts)/) ?? []) {
      const w = opened(which), was = structuredClone(w.nodes()), out = await w.ask(one, ['design-page'])
      offers += 1
      assert.ok(out?.reply && !/You can say:/.test(out.reply), `${said} → ${one} → ${out?.reply}`)
      if (w.state().choice) await w.ask('do it')
      if (!/as big as this page/.test(out.reply)) assert.notEqual(effectOf(was, w.nodes()), '', `${said} → ${one} → ${out.reply}`)
    }
  }
  assert.ok(offers > 40, String(offers))
})
test('a line that grows stays in line with the ones over and under it', async () => {
  const starts = (o) => o.xPos + o.width * (o.textBox?.x ?? 0)
  for (const [which, said] of [['gloria', 'make the date bigger'], ['gloria', 'make the address bigger'], ['nora', 'make the date bigger'], ['chess', 'make the place bigger']]) {
    const w = opened(which), was = structuredClone(w.nodes())
    assert.match((await w.ask(said, ['design-page'])).reply, /bigger/, said)
    const grown = w.nodes().map((n) => n.options).filter((o) => o.fontSize > (was.find((n) => n.options.id === o.id)?.options.fontSize ?? Infinity))
    assert.ok(grown.length, said)
    for (const o of grown) assert.ok(Math.abs(starts(o) - starts(was.find((n) => n.options.id === o.id).options)) < 0.3, `${which}, ${said}: ${o.text}`)
  }
})
test('"a bit more", right after a line was made bigger, is that line again; without one it is nothing', async () => {
  const w = opened('pottery'), size = () => optionsOf(w.nodes()).find(({ id }) => id === 'design-page-w4').fontSize
  assert.equal(await w.ask('a bit more', ['design-page']), null)
  const sizes = [size()]
  for (const said of ['make the price bigger', 'a bit more', 'even bigger', 'a bit smaller']) { await w.ask(said, ['design-page']); sizes.push(size()) }
  assert.ok(sizes[0] < sizes[1] && sizes[1] < sizes[2] && sizes[2] < sizes[3] && sizes[3] > sizes[4], sizes.join(' '))
})
test('"it" right after a change of one line may be that line or the page: it is asked', async () => {
  const w = opened('pottery')
  await w.ask('make the title smaller')
  const was = structuredClone(w.nodes())
  assert.equal((await w.ask('make it pink')).reply, 'The page, or “Pottery for beginners”? You can say: make the page pink, or make “Pottery for beginners” pink.')
  assert.deepEqual(w.nodes(), was)
})
test('other colors that wait stay to choose from when the page itself is changed, worked out on it as it is now', async () => {
  const w = opened('pottery'), was = structuredClone(w.nodes())
  await w.ask('try other colors', ['design-page'])
  const names = w.state().choice.items.map(({ name }) => name)
  assert.equal((await w.ask('its at 2', ['design-page'])).reply, '1 to 3 pm is 2 to 3 pm now. The three still wait. Which one?')
  assert.deepEqual(w.state().choice.items.map(({ name }) => name), names)
  assert.match((await w.ask('make a retro for our sprint', ['design-page'])).reply, /^One thing at a time, so nothing changed\. The three still wait/)
  w.talk.mark(w.state().choice.items[1].key)
  assert.match((await w.ask('looks good', ['design-page'])).reply, new RegExp(`^“?${names[1]}`))
  assert.ok(optionsOf(w.nodes()).some(({ text }) => text === '2 to 3 pm'))
  await w.ask('undo', ['design-page'])
  await w.ask('undo', ['design-page'])
  assert.deepEqual(w.nodes(), was)
})
test('"sharp" adds its own word and nothing else: am or pm only where the same time without it has one', async () => {
  const flat = (text) => String(text ?? '').replace(/\s+/g, ' ')
  const hours = async (was, said) => {
    const nodes = structuredClone(made('pottery')), line = optionsOf(nodes).find(({ text }) => flat(text).includes('1 to 3 pm'))
    line.text = flat(line.text).replace('1 to 3 pm', was)
    const w = world({ nodes }), before = flat(line.text), id = line.id
    await w.ask(said, ['design-page'])
    const now = flat(optionsOf(w.nodes()).find((o) => o.id === id).text)
    return now === before ? null : now
  }
  for (const was of ['1 to 3 pm', '9 to 11 am', '10 am to 12 pm', '6 to 8 pm']) for (const said of ['it is 2 to 4', 'it is 10 to 12', 'it is 11 to 1', 'it is 9 to 2', 'it is 8 to 11', 'its 7 to 9', 'from 2 to 4', 'it starts at 5']) {
    const plain = await hours(was, said), sharp = await hours(was, `${said} sharp`)
    assert.equal(sharp?.replace(' sharp', '') ?? null, plain, `${was}: ${said}`)
    if (plain) assert.match(sharp, / sharp/, `${was}: ${said}`)
  }
  assert.match(await hours('9 to 11 am', 'it is 2 to 4 sharp'), /2 to 4 sharp$/)
  // said of the start alone, it stands behind the start
  assert.match(await hours('10 am to 12 pm', 'it starts at 10 sharp'), /10 am sharp to 12 pm$/)
})
