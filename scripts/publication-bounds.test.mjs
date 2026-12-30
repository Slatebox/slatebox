// Publications are bounded (2026-12-11 posture audit, speed P1-6). Each subscription keeps an observer of every
// matching row in the server's memory; messages (on every signed-in page), comments and transcripts had no limit,
// and orgSlates sent every slate of a team, whole, to any team admin's connection (and no screen subscribed to it).
// Covered here:
//   - every .find( in server/publications.js has a limit, finds by _id, or says why it is bounded on its line
//     ("// bounded: <why>"); the checker itself is proven to catch a find without one;
//   - messages, comments and transcripts take their limit from publication-limits.mjs: newest first, a larger
//     `limit` asked for is capped (load more);
//   - orgSlates is gone, publication and name.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PUBLICATION_LIMITS, publicationLimit } from '../web/app/server/publication-limits.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const PUBLICATIONS = 'web/app/server/publications.js'

/** The text between the parentheses of the call that opens at `open` (the index of "("). */
function callArgs(source, open) {
  let depth = 0
  for (let at = open; at < source.length; at += 1) {
    const char = source[at]
    if (char === '(') depth += 1
    else if (char === ')') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, at)
    }
  }
  throw new Error(`unclosed call at ${open}`)
}

/** Every .find( of a publication source that is not bounded → [{ line, call }]. */
function unboundedFinds(source) {
  const lines = source.split('\n')
  const lineAt = (index) => source.slice(0, index).split('\n').length
  const out = []
  for (const match of source.matchAll(/\.find\(/g)) {
    const line = lineAt(match.index)
    const text = lines[line - 1]
    if (/^\s*\/\//.test(text)) continue // a comment
    const args = callArgs(source, match.index + '.find'.length)
    const byId = /^\s*\{\s*_id\s*:/.test(args)
    const limited = /\blimit\s*:/.test(args)
    const reason = /\/\/ bounded: \S/.test(text) || /^\s*\/\/ bounded: \S/.test(lines[line - 2] || '')
    if (!byId && !limited && !reason) out.push({ line, call: text.trim() })
  }
  return out
}

test('every find in the publications has a limit, finds by _id, or says why it is bounded', () => {
  const source = read(PUBLICATIONS)
  assert.ok((source.match(/\.find\(/g) || []).length >= 15, 'the checker reads the finds')
  assert.deepEqual(unboundedFinds(source), [])
})

test('the checker catches a find with no limit and no reason (it is not vacuous)', () => {
  const sample = [
    'Meteor.publish(\'a\', function () {',
    '  return Messages.find(msearch, { sort: { timestamp: -1 } })',
    '})',
    'Meteor.publish(\'b\', function () {',
    '  return Messages.find(msearch, { sort: { timestamp: -1 }, limit: publicationLimit(kind, opts.limit) })',
    '})',
    'Meteor.publish(\'c\', function () {',
    '  return Meteor.users.find({ _id: this.userId }, { fields: { a: 1 } })',
    '})',
    'Meteor.publish(\'d\', function () {',
    '  return Tags.find({ $or: kinds }) // bounded: the seeded tag catalog',
    '})',
    'Meteor.publish(\'e\', function () {',
    '  // bounded: one team\'s people',
    '  return Meteor.users.find(inTeam(orgId), { fields: { orgId: 1 } })',
    '})',
    'Meteor.publish(\'f\', function () {',
    '  return Tags.find({ $or: kinds }) // bounded:',
    '})',
  ].join('\n')
  assert.deepEqual(unboundedFinds(sample).map((f) => f.line), [2, 18])
  // the real file with one limit taken away fails
  const source = read(PUBLICATIONS)
  const broken = source.replace("limit: publicationLimit('comments', filter.limit) ", '')
  assert.notEqual(broken, source)
  assert.equal(unboundedFinds(broken).length, 1)
})

test('messages, comments and transcripts: newest first, with a limit from publication-limits', () => {
  const source = read(PUBLICATIONS)
  assert.match(source, /Messages\.find\(msearch, \{ sort: \{ timestamp: -1 \}, limit: publicationLimit\(kind, opts\.limit\) \}\)/)
  assert.match(source, /kind = 'messages\.chat'/)
  assert.match(source, /let kind = 'messages\.own'/)
  assert.match(source, /Comments\.find\(query, \{ fields: \{ noteWords: 0, noteWordsAt: 0 \}, sort: \{ timestamp: -1 \}, limit: publicationLimit\('comments', filter\.limit\) \}\)/)
  assert.match(source, /Transcripts\.find\(\{ slateShareId \}, \{ sort: \{ timestamp: -1 \}, limit: publicationLimit\('transcripts', asked\) \}\)/)
  // the limit a subscriber asks for is a whole number (anything else is refused by Match)
  assert.match(source, /limit: Match\.Maybe\(Match\.Integer\)/)
})

test('publicationLimit: the first page by default, a larger ask capped at the most', () => {
  assert.deepEqual(Object.keys(PUBLICATION_LIMITS).sort(), ['comments', 'messages.chat', 'messages.own', 'transcripts'])
  for (const [kind, { first, most }] of Object.entries(PUBLICATION_LIMITS)) {
    assert.ok(first >= 1 && most >= first, kind)
    assert.equal(publicationLimit(kind), first)
    assert.equal(publicationLimit(kind, undefined), first)
    assert.equal(publicationLimit(kind, 0), first)
    assert.equal(publicationLimit(kind, -5), first)
    assert.equal(publicationLimit(kind, 2.5), first)
    assert.equal(publicationLimit(kind, '1000'), first)
    assert.equal(publicationLimit(kind, 1), 1)
    assert.equal(publicationLimit(kind, most + 1), most)
    assert.equal(publicationLimit(kind, Number.MAX_SAFE_INTEGER), most)
  }
  assert.equal(publicationLimit('messages.own'), 50)
  assert.equal(publicationLimit('messages.chat'), 200)
  assert.equal(publicationLimit('comments'), 500)
  assert.equal(publicationLimit('transcripts'), 200)
  assert.throws(() => publicationLimit('slates'), /no limit for slates/)
})

test('orgSlates is gone: no publication sends a team\'s every slate', () => {
  assert.doesNotMatch(read(PUBLICATIONS), /orgSlates/)
  assert.doesNotMatch(read('web/app/imports/api/common/constants.js'), /orgSlates/)
  assert.doesNotMatch(read(PUBLICATIONS), /Slates\.find\(\{ orgId/)
})
