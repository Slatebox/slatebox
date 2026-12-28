// The scores of our own that came after the first four: the four are as they were, and the new ones are not each other's twins
// (how loud they are, and that every note is at home, is sound-call.test.mjs's).
import assert from 'node:assert/strict'
import test from 'node:test'
import { drawNow, PARTS, SCORES } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { loadScore, SCORE_IDS } from '../web/app/imports/ui/components/presentations/sound/scores/index.mjs'
import { PIECES, standIn } from '../web/app/imports/api/common/bank-pieces.mjs'

/** What the first four sounded like when others were added: each part's strength, in millionths, bed bass beat top rise bloom end. */
const WAS = {
  'first-light': [63810, 52275, 52576, 50116, 45413, 40731, 25813],
  'low-tide': [66860, 55717, 34692, 49681, 45946, 49196, 43877],
  'morning-walk': [59351, 53903, 39952, 48350, 48112, 46511, 35937],
  'paper-lanterns': [65141, 54551, 49439, 43334, 46479, 37671, 29161],
}
const all = await Promise.all(SCORE_IDS.map(async (id) => [id, await loadScore(id)]))

test('the first four sound as they always did: people know them', () => {
  assert.deepEqual(Object.keys(SCORES), Object.keys(WAS))
  for (const [id, was] of Object.entries(WAS)) for (const [k, part] of PARTS.entries()) {
    const { left, right } = drawNow(SCORES[id], part, 24000)
    let sum = 0; for (let i = 0; i < left.length; i += 1) sum += left[i] ** 2 + 0.5 * right[i] ** 2
    const now = 1e6 * Math.sqrt(sum / left.length); assert.ok(Math.abs(now - was[k]) <= 2, `${id} ${part}: ${now}, was ${was[k]}`)
  }
})
test('no two are alike: another speed or key, other chords, other hands, another tune', () => {
  assert.equal(all.length, 14)
  const same = (of) => new Set(all.map(([, score]) => JSON.stringify(of(score)))).size
  assert.equal(same((score) => score.chords), 14); assert.equal(same((score) => score.top), 14); assert.equal(same((score) => [score.bpm, score.chords[0].bass % 12]), 14); assert.equal(same(({ name }) => name), 14)
  const later = all.filter(([id]) => !SCORES[id]); assert.ok(new Set(later.map(([, { voices }]) => [voices?.head, voices?.hand, voices?.top].map((one) => one?.name ?? '').join())).size >= 6, 'and not all on the same instrument')
  assert.ok(all.every(([, { bpm }]) => bpm >= 56 && bpm <= 108), 'nothing in a hurry')
})
test('no part is broken off, falls silent where it should sound, or clicks where it goes round', () => {
  for (const [id, score] of all) for (const part of ['bed', 'top']) {
    const rate = 24000, { left, right } = drawNow(score, part, rate), n = left.length, at = (i) => Math.abs(left[i % n]) + Math.abs(right[i % n])
    let quiet = 0, longest = 0; for (let i = 0; i < 2 * n; i += 1) { quiet = at(i) < 3e-5 ? quiet + 1 : 0; longest = Math.max(longest, quiet) }
    if (part === 'bed') assert.ok(longest < rate * 0.5, `${id}: ${longest / rate} s of nothing under it`)
    let step = 0; for (let i = 1; i < n; i += 1) step = Math.max(step, Math.abs(left[i] - left[i - 1]))
    assert.ok(Math.abs(left[0] - left[n - 1]) <= step, `${id} ${part}: a click where it goes round`)
  }
})
test('every made piece has one of ours beside it, and every score plays under its own name', async () => {
  for (const { id, by } of PIECES) if (by === 'made') assert.ok(SCORE_IDS.includes(standIn(id)), id)
  for (const [id, { name }] of all) assert.equal(PIECES.find((one) => one.id === id)?.name, name)
})
