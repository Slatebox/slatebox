// The page of a student whose two accounts are put together (imports/api/common/together.mjs), and the words about it on the
// class's and the roster's card (imports/ui/classes/school-signin.mjs). The server's side: roster-same-after-all.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/together.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { TOGETHER_PATH, afterLogout } from '../web/app/imports/api/common/sign-out.mjs'
import { JOINING_WORDS, togetherWelcome } from '../web/app/imports/api/common/together.mjs'
import { bringAlong, bringDrafts } from '../web/app/imports/api/client/bring-along.mjs'
import { draftKey, forgetDrafts, keepDraft, readDraft } from '../web/app/imports/ui/components/comment-drafts.mjs'
import { bothTookNote, saidNewNote } from '../web/app/imports/ui/classes/school-signin.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const day = () => 'January 24'

test('the page whose session ends says why on the sign-in page', () => {
  const url = new URL(TOGETHER_PATH, 'https://app.example.test')
  assert.equal(url.pathname, '/login')
  assert.equal(togetherWelcome(url.searchParams).lede, JOINING_WORDS)
  for (const search of ['', '?class=else', '?oauth=1']) assert.equal(togetherWelcome(new URLSearchParams(search)), null)
  assert.equal(togetherWelcome(null), null)
  // a page that leaves for the sign-in page when its session ends leaves for this one
  assert.equal(afterLogout({ memberInPage: true, path: '/canvas/x' }).go, '/login')
  assert.match(app('imports/api/client/signOut.js'), /leave\(together && next\.go === SIGN_IN_PATH \? TOGETHER_PATH : next\.go\)/)
  // and says so to whatever would load it again (sso.jsx; still-you-render.test.mjs has that)
  assert.match(app('imports/api/client/signOut.js'), /export const leavesTogether = \(\) => leaving && together/)
  assert.match(app('imports/ui/pages/Login.jsx'), /useState\(\(\) => togetherWelcome\(query\) \|\| loginWelcome\(/)
})

test('what waits on the device from the other account comes along before anything is swept', () => {
  const sweep = /const sweep = async \(\) => \{([\s\S]*?)\n {2}\}/.exec(app('imports/api/client/offlineDevice.js'))[1]
  const [along, swept] = [sweep.indexOf('.bringAlong(had, user._id, deviceSlates)'), sweep.indexOf('deviceSlates.keepOnlyFor(')]
  assert.ok(along > 0 && swept > along)
  assert.match(sweep, /const had = user\?\._id === deviceUserId\(\) && user\?\.classroom\?\.had\n/)
  assert.match(sweep, /catch \{ return \}/)
})

test('everything of each account a student had comes along, one that fails not in the way of the next', async () => {
  const did = []
  const slates = { handOver: async (from, to) => { did.push([from, to]); if (from === 'second') throw new Error('storage is blocked') } }
  const key = (userId, nodeId) => draftKey({ userId, slateId: 'along', nodeId })
  keepDraft(key('second', 'a'), 'typed in the second', null)
  keepDraft(key('third', 'b'), 'typed in the third', null)
  await bringAlong(['second', 'third'], 'first', slates, null)
  assert.deepEqual(did, [['second', 'first'], ['third', 'first']])
  assert.deepEqual([readDraft(key('first', 'a'), null), readDraft(key('first', 'b'), null)], ['typed in the second', 'typed in the third'])
  forgetDrafts(null)
})

test('a comment typed in the other account and not posted yet comes along, after one already typed here', () => {
  const kept = new Map()
  const tab = { get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null, getItem: (key) => kept.get(key) ?? null, setItem: (key, text) => kept.set(key, text), removeItem: (key) => kept.delete(key) }
  const key = (userId, nodeId) => draftKey({ userId, slateId: 's', nodeId })
  keepDraft(key('second', 'a'), 'half a sentence', tab)
  keepDraft(key('second', 'b'), 'more', tab)
  keepDraft(key('first', 'b'), 'before', tab)
  keepDraft(key('else', 'a'), 'somebody else', tab)
  keepDraft(key('second2', 'a'), 'an id that starts alike', tab)
  const all = () => ['first', 'second', 'else'].flatMap((id) => ['a', 'b'].map((node) => readDraft(key(id, node), tab)))
  for (let i = 0; i < 2; i += 1) {
    bringDrafts('second', 'first', tab)
    assert.deepEqual(all(), ['half a sentence', 'before\nmore', '', '', 'somebody else', ''])
  }
  assert.deepEqual([...kept.keys()].filter((one) => one.includes(':second:')), [])
  assert.equal(readDraft(key('second2', 'a'), tab), 'an id that starts alike')
  forgetDrafts(tab)
})

test('one student: the line, and the question with what does not come back', () => {
  const note = saidNewNote({ on: '2027-01-24T12:00:00Z', people: [{ now: 'Ben I.', was: 'Ana L.' }] }, day)
  assert.equal(note.text, 'Ben I. is here as a new student. Ana L.\'s work is deleted after January 24.')
  assert.equal(note.action, 'They are the same student')
  assert.match(note.sure, /^Ben I\. gets Ana L\.'s account and work\. Only do this if they are the same student\. /)
  assert.match(note.sure, /outside the class don't come back\.$/)
  assert.deepEqual(note.names, [])
  assert.doesNotMatch(saidNewNote({ people: [{ now: 'Ben I.', was: 'Ana L.' }] }, day).text, /deleted/)
})

test('many: every name is there to read before the one press', () => {
  const people = Array.from({ length: 40 }, (_, i) => ({ now: `New ${i}`, was: `Old ${i}` }))
  const note = saidNewNote({ on: '2027-01-24T12:00:00Z', people }, day)
  assert.equal(note.text, '40 students are here as new students. The work from before is deleted after January 24.')
  assert.equal(note.names.length, 40)
  assert.equal(note.names[39], 'New 39 gets Old 39\'s account')
})

test('the question opens with Cancel in focus, and only its own button answers', () => {
  const page = app('imports/ui/pages/Classes.jsx')
  const said = page.slice(page.indexOf('function SaidNew('), page.indexOf('function ClassCard('))
  assert.match(said, /<Button autoFocus onClick=\{\(\) => setAsking\(false\)\}>Cancel<\/Button>/)
  assert.equal(said.match(/onAnswer\(\)/g).length, 1)
})

test('a course answered in both accounts: which answers are there now', () => {
  assert.equal(bothTookNote('Ben I.', { on: '2027-01-24T12:00:00Z', courses: [{ title: 'Tides', kept: 'before' }] }, day),
    'Ben I. had answered a course in both accounts. We kept the answers with more done: "Tides" from the first account. The other answers are deleted after January 24.')
  assert.match(bothTookNote('Ben I.', { on: 0, courses: [{ title: 'A', kept: 'before' }, { title: 'B', kept: 'now' }] }, day), /2 courses.*"A" from the first account, "B" from the new account/)
})
