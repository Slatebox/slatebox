// Slatebox Live's ledger (enterprise/live/ledger.mjs): typed rows with stable keys across windows,
// a topic that is a branch only from its second mention, rows a person deleted never added again,
// and at most 6 new rows a window. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { isBranch, ledgerKey, ledgerLines, LEDGER_LIMITS, merge, slugOf, tombstone } from '../enterprise/live/ledger.mjs'

const at = (n) => ({ at: { startMs: n * 10000, endMs: n * 10000 + 9000 }, seq: n })

test('keys are stable: a slug of the subject, the same in every window', () => {
  assert.equal(slugOf('Book the Lake House!'), 'book-the-lake-house')
  assert.equal(ledgerKey('decision', 'Book the lake house'), 'point:book-the-lake-house')
  assert.equal(ledgerKey('topic', 'Venue'), 'topic:venue')
  let rows = merge([], [{ kind: 'idea', key: 'lake-house', text: 'Lake house for the offsite', speaker: 'Ana' }], at(1)).rows
  const key = rows[0].key
  assert.equal(key, 'point:lake-house')
  // the next window names it again by its key, now decided: the same row (and note), its kind follows
  const second = merge(rows, [{ kind: 'decision', key: 'lake-house', text: 'Lake house booked for offsite', speaker: 'Ben' }], at(2))
  rows = second.rows
  assert.equal(rows.length, 1)
  assert.equal(rows[0].key, key)
  assert.equal(rows[0].kind, 'decision')
  assert.deepEqual(rows[0].speakers, ['Ana', 'Ben'])
  assert.equal(rows[0].mentions, 2)
  assert.equal(rows[0].firstAt, 10000)
  assert.equal(rows[0].lastAt, 29000)
  // without the key, the same words still find it
  rows = merge(rows, [{ kind: 'decision', text: 'Lake house booked for offsite' }], at(3)).rows
  assert.equal(rows.length, 1)
  assert.equal(rows[0].mentions, 3)
  // named twice in one window: one mention
  rows = merge(rows, [{ kind: 'decision', key: 'lake-house', text: 'Lake house booked for offsite' }, { kind: 'decision', key: 'lake-house', text: 'Lake house booked for offsite' }], at(4)).rows
  assert.equal(rows[0].mentions, 4)
})

test('a topic is a branch only once it comes up a second time', () => {
  let rows = merge([], [{ kind: 'topic', key: 'venue', text: 'Offsite venue' }], at(1)).rows
  assert.equal(isBranch(rows[0]), false)
  // a point about the topic in a later window is the topic coming up again
  rows = merge(rows, [{ kind: 'idea', key: 'lake', text: 'Lake house option', topic: 'venue' }], at(2)).rows
  const topic = rows.find((r) => r.key === 'topic:venue')
  assert.equal(topic.mentions, 2)
  assert.equal(isBranch(topic), true)
  assert.equal(rows.find((r) => r.key === 'point:lake').data.topic, 'topic:venue')
  assert.equal(LEDGER_LIMITS.branchAt, 2)
})

test('a row whose note a person deleted is tombstoned and never added again', () => {
  let rows = merge([], [{ kind: 'idea', key: 'boat', text: 'Rent a boat' }, { kind: 'idea', key: 'lake', text: 'Lake house option' }], at(1)).rows
  const gone = tombstone(rows, ['point:boat'])
  assert.equal(gone.upserts.length, 1)
  assert.equal(gone.upserts[0].deletedByPerson, true)
  rows = gone.rows
  const again = merge(rows, [{ kind: 'decision', key: 'boat', text: 'Rent a boat after all' }, { kind: 'idea', text: 'Rent a boat' }], at(2))
  assert.equal(again.upserts.length, 0)
  assert.equal(again.stats.tombstoned, 2)
  assert.equal(again.rows.find((r) => r.key === 'point:boat').state, 'tombstoned')
  assert.ok(!ledgerLines(again.rows).some((l) => /boat/.test(l)), 'the model is not shown it again either')
})

test('at most 6 new rows a window; a new branch counts as one of them', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ kind: 'idea', key: `idea-${i}`, text: `Idea number ${i} for the plan` }))
  const first = merge([], many, at(1))
  assert.equal(first.added.length, 6)
  assert.equal(first.rows.length, 6)
  assert.equal(first.stats.capped, 4)
  // a later window may add the rest
  const second = merge(first.rows, many, at(2))
  assert.equal(second.added.length, 4)
  // a topic reaching its second mention takes one of the six
  let rows = merge([], [{ kind: 'topic', key: 'venue', text: 'Venue' }], at(1)).rows
  const third = merge(rows, [{ kind: 'topic', key: 'venue', text: 'Venue' }, ...many], at(2))
  assert.equal(isBranch(third.rows.find((r) => r.key === 'topic:venue')), true)
  assert.equal(third.added.length, 5)
})

test('the ledger lines the model reads are open rows, kind, key and text', () => {
  const rows = merge([], [{ kind: 'topic', key: 'venue', text: 'Venue' }, { kind: 'action', key: 'contract', text: 'Send the contract', topic: 'venue', owner: 'Ana', due: '2026-12-04' }], at(1)).rows
  const lines = ledgerLines(rows)
  assert.ok(lines.includes('- action contract (topic venue): Send the contract'))
  assert.ok(lines.includes('- topic venue: Venue'))
  assert.deepEqual(rows.find((r) => r.kind === 'action').data, { text: 'Send the contract', topic: 'topic:venue', owner: 'Ana', due: '2026-12-04' })
})
