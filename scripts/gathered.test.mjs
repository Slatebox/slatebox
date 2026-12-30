// What others change comes one after another; the canvas page shows it once for all that comes together.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gathered } from '../web/app/imports/api/common/gathered.mjs'

test('a hundred changes in one go are shown once, and the panels too where one of them asked for it', () => {
  const ran = [], due = [], soon = gathered((more) => ran.push(more), { later: (go) => due.push(go) })
  for (let i = 0; i < 100; i += 1) soon(i === 40)
  assert.equal(due.length, 1, 'one run is waiting')
  assert.deepEqual(ran, [], 'and none has run yet')
  due.shift()()
  assert.deepEqual(ran, [true])
})

test('what comes after a run, or during it, gets a run of its own, and asks for no more than it did', () => {
  const ran = [], due = []
  const soon = gathered((more) => { ran.push(more); if (ran.length === 1) soon() }, { later: (go) => due.push(go) })
  soon(true); due.shift()()
  assert.equal(due.length, 1, 'the change during the run is not lost')
  due.shift()()
  assert.deepEqual(ran, [true, false])
  assert.equal(due.length, 0)
})

test('a run that failed does not hold up the next', () => {
  const due = []; let count = 0
  const soon = gathered(() => { count += 1; if (count === 1) throw new Error('no') }, { later: (go) => due.push(go) })
  soon(); assert.throws(due.shift())
  soon(); due.shift()()
  assert.equal(count, 2)
})
