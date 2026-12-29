// A deletion that had to wait (the line was down, the right to edit gone, the page asleep or closed), while somebody else wrote in that note:
// the deletion gives way, the note stays with the new words on every page, and whoever deleted it reads why. Without new words it counts, and
// one made with everybody connected is as it always was. The pages are the app's own, the saves the server's (undone-rounds-world.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { play, warm } = await import('./undone-rounds-world.mjs')
const { STAYED_SENTENCE } = await import('../web/app/imports/api/common/undone-notes.mjs')
const { WAITED_MS } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { whereStands } = await import('../web/app/server/replaced-values.mjs')

const s = (wait, who, does, more = {}) => ({ wait, who, do: does, ...more })
const calm = [s(8000, 'ben', 'look'), s(8000, 'ana', 'look'), s(8000, 'ben', 'look')]
// how it waits: [her deletion, and what keeps it; what ends that]
const WAYS = {
  'her line is down': [(on) => [s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', on)], [s(15000, 'ana', 'online')]],
  'her line is dead and still looks open': [(on) => [s(3000, 'ana', 'quiet'), s(1000, 'ana', 'deletes', on)], [s(15000, 'ana', 'online')]],
  'her right to edit is gone as her line comes back': [(on) => [s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', on), s(500, 'ana', 'loses'), s(500, 'ana', 'online')], [s(15000, 'ana', 'regains')]],
  'her line is down, and the room is back later than the server': [(on) => [s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', on), s(500, 'ana', 'room away')], [s(15000, 'ana', 'online'), s(6000, 'ana', 'room back')]],
  'her page sleeps': [(on) => [s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', on), s(500, 'ana', 'sleeps')], [s(15000, 'ana', 'wakes'), s(200, 'ana', 'online')]],
  'her page is closed, and opened again': [(on) => [s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', on), s(3000, 'ana', 'closes')], [s(15000, 'ana', 'online'), s(100, 'ana', 'open')]],
}
await warm(4)
await play({ seed: 1, start: ['ben', 'ana'], steps: [] })
const texts = (out, id) => Object.fromEntries(Object.entries(out.ends).map(([who, all]) => [who, all[`${id} text`] ?? null]))
const read = (out, who) => [...out.left.filter((one) => one.page === who && one.text === STAYED_SENTENCE), ...out.said.filter((one) => one.user === who && one.what === 'stayed')].length

for (const [way, [first, back]] of Object.entries(WAYS)) {
  for (const seed of [1, 2]) {
    test(`${way}. Ben writes in the note she deleted: it stays with his words on every page, and she reads that (${seed})`, { timeout: 120000 }, async () => {
      const out = await play({ seed, start: ['ben', 'ana', 'cy'], steps: [...first({ id: 'b' }), s(4000, 'ben', 'writes', { id: 'b', to: 'new words' }), ...back, ...calm] }, { diary: true })
      const all = texts(out, 'b')
      assert.ok(Object.keys(all).length >= 4, 'the store, their pages and one opened at the end')
      assert.deepEqual(all, Object.fromEntries(Object.keys(all).map((who) => [who, 'new words'])))
      assert.equal(read(out, 'ana'), 1, 'she reads it, once')
      assert.deepEqual(out.said.filter((one) => one.user === 'ben'), [], 'he is asked nothing')
      assert.equal(out.said.some((one) => one.user === 'ana' && one.words.includes('new words')), false, 'his words are not offered to her as hers')
    })
    test(`${way}. Ben only moves that note, or writes elsewhere: the deletion counts (${seed})`, { timeout: 120000 }, async () => {
      for (const meanwhile of [s(4000, 'ben', 'moves', { id: 'b', to: 640 }), s(4000, 'ben', 'writes', { id: 'a', to: 'elsewhere' })]) {
        const out = await play({ seed, start: ['ben', 'ana', 'cy'], steps: [...first({ id: 'b' }), meanwhile, ...back, ...calm] }, { diary: true }) // eslint-disable-line no-await-in-loop
        assert.equal(out.ends.store['b text'], undefined)
        assert.equal(read(out, 'ana'), 0)
      }
    })
  }
}
test('everybody connected: her deletion counts, though he wrote there just before, and nobody reads that it stayed', { timeout: 120000 }, async () => {
  const out = await play({ seed: 3, start: ['ben', 'ana', 'cy'], steps: [s(3000, 'ben', 'writes', { id: 'b', to: 'new words' }), s(1500, 'ana', 'deletes', { id: 'b' }), ...calm] }, { diary: true })
  assert.deepEqual([...new Set(Object.values(texts(out, 'b')))], [null])
  assert.equal(read(out, 'ana'), 0)
})
test('words she had read before she deleted it are no new words: the deletion counts, however long it waited', { timeout: 120000 }, async () => {
  const out = await play({ seed: 4, start: ['ben', 'ana', 'cy'], steps: [s(3000, 'ben', 'writes', { id: 'b', to: 'read by her' }), s(3000, 'ana', 'offline'), s(1000, 'ana', 'deletes', { id: 'b' }), s(15000, 'ana', 'online'), ...calm] }, { diary: true })
  assert.deepEqual([...new Set(Object.values(texts(out, 'b')))], [null])
  assert.equal(read(out, 'ana'), 0)
})
test('the server: a deletion says how its page knew the words. Late it gives way to new ones, on time it does not; and a save that lay in a dead line is late', () => {
  const slate = { revision: 4, nodes: [{ options: { id: 'b', text: 'new words' }, relationships: { associations: [] } }], recentTouches: [{ revision: 4, savesBy: 'ben', properties: [['b', 'options.text']] }] }
  const patch = (waited, was = ['"two"']) => ({ changed: [], added: [], removed: ['b'], order: null, options: {}, where: [{ id: 'b', path: 'options.text', was, own: true, since: 3, waited }] })
  const stays = (...given) => whereStands(...given).stood.length === 1
  assert.equal(stays(patch(true), slate, 'ana'), true)
  assert.equal(stays(patch(false), slate, 'ana'), false)
  assert.equal(stays(patch(false), slate, 'ana', true), true, 'the save itself was old')
  assert.equal(stays(patch(true, ['"new words"']), slate, 'ana', true), false, 'she knew them')
  assert.equal(stays(patch(true), slate, 'ben', true), false, 'they are her own person\'s')
  assert.equal(WAITED_MS, 5000)
})

// Random round 2777: Ana adds a note, Ben writes in it, his line falters for a moment, and she undoes the adding. An undo never takes away what somebody
// else wrote: the room gives the note back with his words. His save had come between, and the slate had the note no more, so nobody stored it until
// somebody's next save, days later perhaps. It is his to save, at once.
for (const seed of [1, 2, 3, 4, 5, 6]) test(`she undoes the note he was writing in while his line faltered: it is stored with his words, before anybody does anything else (${seed})`, { timeout: 120000 }, async () => {
  const out = await play({ seed, start: ['ben', 'ana'], steps: [s(3000, 'ana', 'adds', { id: 'n1', to: 'hers' }), s(8600, 'ben', 'writes', { id: 'n1', to: 'his' }), s(110, 'ben', 'quiet'), s(1033, 'ana', 'undo'), s(1335, 'ana', 'quiet'), s(6000, 'ben', 'online'), s(200, 'ana', 'online'), ...calm] }, { diary: true })
  const all = texts(out, 'n1')
  const said = out.said.some((one) => one.user === 'ben' && one.words.includes('his'))
  assert.equal(new Set(Object.values(all)).size, 1, `everybody has the same: ${JSON.stringify(all)}`)
  assert.ok(all.store === 'his' || said, 'his words are there, or offered to him')
})
