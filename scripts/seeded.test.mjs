// The random numbers tests draw (seeded.mjs): the same for the same seed, no small circle, and a test that fails says its seed.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { apart, mulberry32, seeded } from './seeded.mjs'

const take = (random, count) => Array.from({ length: count }, random)

test('the same seed gives the same numbers, another seed others, all from 0 up to 1', () => {
  assert.deepEqual(take(mulberry32(7), 50), take(mulberry32(7), 50))
  assert.notDeepEqual(take(mulberry32(7), 50), take(mulberry32(8), 50))
  assert.deepEqual(take(apart(mulberry32(7)), 5), take(apart(mulberry32(7)), 5))
  assert.ok(take(mulberry32(7), 10000).every((one) => one >= 0 && one < 1))
})

test('no circle in 200,000 numbers, from any of the seeds tried', () => {
  for (const seed of [0, 1, 7, 13, 12112026, 20261221]) {
    const random = mulberry32(seed)
    const triples = new Set()
    for (let i = 0; i < 200000; i += 1) triples.add(`${random()} ${random()}`)
    assert.equal(triples.size, 200000, `seed ${seed}`)
  }
})

test('a test that fails says its seed; SEED gives another', async () => {
  const said = []
  const t = { diagnostic: (words) => said.push(words) }
  await assert.rejects(seeded(7, () => { throw new Error('broke') }, '')(t), /broke/)
  assert.deepEqual(said, ['it drew from seed 7: SEED=7 gives the same again'])
  let drawn
  await seeded(7, (random) => { drawn = random() }, '12')(t)
  assert.equal(drawn, mulberry32(12)())
  await assert.rejects(seeded(7, () => {}, 'x')(t), /whole number/)
  assert.equal(said.length, 1)
})

test('no script draws from a product too large for a number to hold', () => {
  const large = (source) => [...source.matchAll(/(\w+) = \(+(?:Math\.imul\()?\1(?: \*|,) (\d+)\)?[^;]*/g)].filter(([all, , by]) => (
    all.includes('Math.imul') ? />>> 0\) %/.test(all) : Number(by) > Number.MAX_SAFE_INTEGER / 4294967296)).map(([all]) => all)
  assert.equal(large('seed = (seed * 1103515245 + 12345) % 2147483648; n = (Math.imul(n, 48271) >>> 0) % 0x7fffffff').length, 2)
  assert.deepEqual(large('s = (s * 48271) % 2147483647; s = (s * 1664525 + 1013904223) >>> 0; n = (Math.imul(n, 1103515245) + 12345) >>> 0'), [])
  const folder = new URL('.', import.meta.url)
  const found = readdirSync(folder).filter((name) => name.endsWith('.mjs') && name !== 'seeded.test.mjs')
    .flatMap((name) => large(readFileSync(new URL(name, folder), 'utf8')).map((line) => `${name}: ${line}`))
  assert.deepEqual(found, [], 'draw with seeded.mjs')
})
