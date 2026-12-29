import assert from 'node:assert/strict'
import { test } from 'node:test'
import { finishSnapshot, ownedSnapshotKey } from '../web/app/server/common/presentationSnapshot.mjs'

const base = 'https://assets.example.invalid/assets'
const key = '2026/11/18/present_V1_run2.png'

// Restated: the generation is not asked for any more. A version whose look changed has a new generation while it still shows
// the picture before.
test('cleanup accepts only this presentation\'s own picture, of whichever generation, on its asset origin', () => {
  assert.equal(ownedSnapshotKey(base + '/' + key, base + '/', 'V1'), key)
  for (const [url, id] of [
    [base + '/' + key, 'V2'],
    [base + '/' + key, 'V'],
    [base + '/2026/11/18/present_V1_two_run2.png', 'V1'],
    [base + '/' + key + '?cache=1', 'V1'],
    [base + '/other/' + key, 'V1'],
    ['https://elsewhere.example.invalid/' + key, 'V1'],
    // (an address as long as ours, so what follows it reads as a file of ours)
    [base.replace('//assets.', '//copies.') + '/' + key, 'V1'],
  ]) assert.equal(ownedSnapshotKey(url, base, id), null)
  for (const legacy of ['present_V1.png', '2026/09/12/present_V1.png']) {
    assert.equal(ownedSnapshotKey(base + '/' + legacy, base, 'V1'), legacy)
  }
})

test('withdraw and republish while rendering discard only the old image', async () => {
  const stored = new Set()
  let current = 'before'
  let imageUrl = null
  let resume
  const held = new Promise(resolve => { resume = resolve })
  const render = async (generation, wait) => finishSnapshot(async () => {
    await wait
    stored.add(generation)
    return { url: generation }
  }, image => {
    if (current !== generation) return 0
    imageUrl = image.url
    return 1
  }, url => stored.delete(url))

  const old = render('before', held)
  current = 'after'
  await render('after')
  resume()
  await old
  assert.equal(imageUrl, 'after')
  assert.deepEqual([...stored], ['after'])

  const withdrawn = render('withdrawn')
  current = null
  await withdrawn
  assert.deepEqual([...stored], ['after'])
})
