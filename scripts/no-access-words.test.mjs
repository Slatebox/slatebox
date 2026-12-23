// A slate left because access ended: the comment typed there and not posted is shown with the message, this person's only.
// Run: node --test scripts/no-access-words.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { draftKey, draftsOn, forgetDrafts, keepDraft } from '../web/app/imports/ui/components/comment-drafts.mjs'
import { NO_ACCESS_MESSAGE, withUnposted } from '../web/app/imports/api/common/no-access.mjs'
import { leavesOnce } from '../web/app/imports/ui/pages/leaves-once.mjs'

const storage = (rows = {}) => {
  const map = new Map(Object.entries(rows))
  return { get length() { return map.size }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
}
const at = (userId, slateId, nodeId) => draftKey({ userId, slateId, nodeId })

test('the kept words of this person on this slate, and nobody else\'s', () => {
  const kept = storage({ [at('ben', 's1', 'n9')]: 'After a reload', 'something-else': 'x' })
  keepDraft(at('ben', 's1', 'n1'), 'Half a thought', kept)
  keepDraft(at('ben', 's1', 'n2'), '   ', kept)
  keepDraft(at('ben', 's10', 'n1'), 'Another slate', kept)
  keepDraft(at('ana', 's1', 'n1'), 'Someone else', kept)
  assert.deepEqual(draftsOn({ userId: 'ben', slateId: 's1' }, kept).sort(), ['After a reload', 'Half a thought'])
  assert.deepEqual(draftsOn({ userId: null, slateId: 's1' }, kept), [])
  assert.deepEqual(draftsOn({ userId: 'ben', slateId: undefined }, kept), [])
  forgetDrafts(kept)
  assert.deepEqual(draftsOn({ userId: 'ben', slateId: 's1' }, kept), [])
})

test('the message: as it was with nothing typed, with the words otherwise', () => {
  assert.equal(withUnposted(NO_ACCESS_MESSAGE, []), NO_ACCESS_MESSAGE)
  assert.equal(withUnposted('Gone.', ['Half a thought']), 'Gone.\n\nYour comment was not posted. Its words:\n\nHalf a thought')
  assert.equal(withUnposted('Gone.', ['One', 'Two']), 'Gone.\n\nYour comments were not posted. Their words:\n\nOne\n\nTwo')
})

test('the canvas leaves a viewer\'s page the way it leaves any other without access', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const gone = canvas.slice(canvas.indexOf('    onGone: (now) => {'), canvas.indexOf('    onLost: (now) => {'))
  assert.match(gone, /leavePageCall\(/)
  assert.match(gone, /leaveWithoutAccess\(\)/)
  assert.match(canvas, /message: withUnposted\(told\.message, unposted\)/)
})

test('a page leaves its slate once, whichever of its ways out is first; the next slate has its own', () => {
  const leaves = leavesOnce()
  assert.deepEqual([leaves('s1'), leaves('s1'), leaves('s2'), leaves('s2')], [true, false, true, false])
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const part = (from, to) => { const at = canvas.indexOf(from); return canvas.slice(at, canvas.indexOf(to, at)) }
  // each way asks before it goes anywhere
  for (const [way, text] of [
    ['leaveWithoutAccess', part('async function leaveWithoutAccess() {', 'const mayManageNow')],
    ['onLost', part('    onLost: (now) => {', 'const comments =')],
    ['the trash, from onGone', part("if (now?.inTrash) {", '}')],
  ]) {
    assert.ok(text.includes('leaves.current(id)'), way)
    assert.ok(text.indexOf('leaves.current(id)') < text.indexOf('history('), way)
  }
})

test('a workshop that is gone: the page leaves after the words written there are kept', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const lost = canvas.slice(canvas.indexOf('if (!lostWorkshop) return undefined'), canvas.indexOf('}, [lostWorkshop, id])'))
  assert.match(lost, /await wordsKept\(id\)\s+if \(active\) leaveWithoutAccess\(\)/)
})
