// Whether this server can still answer a page of the previous release (scripts/previous-page.mjs), and that the check sees
// what it is there to see. Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/previous-page.test.mjs
import { spawnSync } from 'node:child_process'
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { ROOT, acceptedHere, check, compare, definedCalls, judged, pageWords, previousRelease, stricter } from './previous-page.mjs'
import { acceptedAfter } from './release.mjs'

/** A small tree of its own: { path: code }. */
function tree(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'previous-page-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const [path, code] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), code) }
  return dir
}
const CONSTANTS = "const CONSTANTS = { methods: { users: { update: 'users.update' } }, publications: { tags: 'tags' } }\nexport default CONSTANTS\n"
const SERVER = `import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { NOTES as N } from './names.mjs'
const method = {}
method[CONSTANTS.methods.users.update] = async function update(opts) { check(opts, { userId: String }) }
const more = { 'slates.open': open }
async function open(opts) { check(opts, Object) }
Meteor.methods(method)
Meteor.methods(made(1))
function made(n) {
  const call = () => n
  return { 'made.here': call }
}
Meteor.methods({ ...more, [N.add]() {}, 'slates.close': async (id) => { check(id, String) } })
Meteor.publish(CONSTANTS.publications.tags, function tags() {})
`
const NAMES = "export * from './deeper.mjs'\n"
const base = { 'web/app/imports/api/common/constants.js': CONSTANTS, 'web/app/server/methods/all.js': SERVER, 'web/app/server/methods/names.mjs': NAMES, 'web/app/server/methods/deeper.mjs': "export const NOTES = Object.freeze({ add: `notes.add` })\n", 'web/app/client/main.jsx': "call('slates.open'); call(\"notes.add\")\n" }
const none = { components: {}, actions: {} }
const all = (dir) => ({ ...definedCalls(dir), actions: none })

test('every way the server names a call is read, constants and spreads followed; what cannot be read is said', (t) => {
  const { calls, unread } = definedCalls(tree(t, base))
  assert.deepEqual([...calls.keys()].sort(), ['method made.here', 'method notes.add', 'method slates.close', 'method slates.open', 'method users.update', 'subscription tags'])
  assert.equal(calls.get('method slates.open').checks, 'check(opts, Object)', 'a function named elsewhere in the file')
  assert.deepEqual(unread, [])
  const odd = definedCalls(tree(t, { ...base, 'web/app/server/odd.js': "Meteor.methods({ [nameOf('x')]() {} })\nMeteor.publish(from(), fn)\n" }))
  assert.equal(odd.unread.length, 2)
})

test('methods run as work on their slate (onSlates of teams/working-on.mjs) are read as before; the name alone is not believed', (t) => {
  const at = (from, take = 'String') => tree(t, { ...base, 'web/app/server/teams/working-on.mjs': 'export const onSlates = (methods) => Object.fromEntries(Object.entries(methods))\n',
    'web/app/server/methods/slates.js': `import { onSlates as on } from '${from}'\nMeteor.methods(on({ 'slates.redraw': async (id) => { check(id, ${take}) } }))\n` })
  const { calls, unread } = definedCalls(at('../teams/working-on.mjs'))
  assert.equal(calls.get('method slates.redraw')?.checks, 'check(id, String)')
  assert.deepEqual(unread, [])
  const other = definedCalls(at('./another.mjs'))
  assert.equal(other.calls.has('method slates.redraw'), false)
  assert.equal(other.unread.length, 1)
  // and what such a method takes is still compared
  const words = new Set(['slates.redraw'])
  assert.deepEqual(compare(all(at('../teams/working-on.mjs')), all(at('../teams/working-on.mjs', 'Number')), words).map((one) => `${one.kind} ${one.name}`), ['look slates.redraw'])
})

test('a call the page has and the server lost, or whose check changed, is found; one the page never makes is not', (t) => {
  const old = tree(t, base)
  const words = pageWords(old)
  assert.deepEqual(compare(all(old), all(old), words), [])
  const next = tree(t, { ...base, 'web/app/server/methods/all.js': SERVER.replace('...more, ', '').replace("'slates.close': async (id) => { check(id, String) }", '').replace('{ userId: String }', '{ userId: String, orgId: String }').replace(/Meteor\.publish.*\n/, '') })
  assert.deepEqual(compare(all(old), all(next), words).map((one) => `${one.kind} ${one.name}`).sort(), ['gone slates.open', 'gone tags', 'look users.update'])
  // the same method, made an action
  const action = { ...all(next), actions: { components: {}, actions: { 'slates.open': { type: 'object' } } } }
  assert.match(compare(all(old), action, words).find((one) => one.name === 'slates.open').why, /an action now/)
  const lost = compare({ ...all(old), actions: action.actions }, { ...all(old), calls: new Map(), actions: none }, words)
  assert.ok(lost.some((one) => one.kind === 'gone' && one.name === 'slates.open'))
})

test('an action that takes less than it did, and only that', () => {
  const was = { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', maxLength: 40 }, kind: { type: 'string', enum: ['a', 'b'] }, n: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } }, to: { $ref: '#/components/schemas/To' } } }
  const old = { schemas: { To: { type: 'object', properties: { email: { type: 'string' } } } } }
  const with_ = (change, now = old) => stricter(was, { ...was, ...change }, { old, now })
  const property = (name, schema) => with_({ properties: { ...was.properties, [name]: schema } })
  assert.deepEqual(with_({}), [])
  assert.deepEqual(with_({ required: [], properties: { ...was.properties, more: { type: 'string' } } }), [], 'an optional field more')
  assert.deepEqual(property('kind', { type: 'string', enum: ['a', 'b', 'c'] }), [])
  assert.deepEqual(property('n', { type: 'number' }), [])
  assert.deepEqual(property('id', { anyOf: [{ type: 'number' }, { type: 'string', maxLength: 40 }] }), [])
  for (const [name, found, schema] of [['id', /maxLength is 20, was 40/, { type: 'string', maxLength: 20 }], ['id', /pattern/, { type: 'string', maxLength: 40, pattern: '^x' }], ['kind', /no longer takes b/, { type: 'string', enum: ['a'] }], ['n', /takes string, took integer/, { type: 'string' }], ['tags', /tags\[\]: takes number/, { type: 'array', items: { type: 'number' } }], ['tags', /minItems is 1, was none/, { type: 'array', items: { type: 'string' }, minItems: 1 }]]) {
    const [first, ...more] = property(name, schema)
    assert.match(first, found); assert.deepEqual(more, [])
  }
  assert.match(with_({ required: ['id', 'n'] })[0], /input\.n: needed now/)
  const { kind, ...rest } = was.properties
  assert.match(with_({ properties: rest })[0], /input\.kind: no longer taken/)
  assert.match(with_({}, { schemas: { To: { type: 'object', required: ['email'], properties: { email: { type: 'string' } } } } })[0], /to\.email: needed now/, 'behind a $ref')
  assert.match(stricter({ type: 'object' }, { type: 'object', additionalProperties: false })[0], /refuses fields/)
})

test('the methods enterprise code adds as it loads are among those read', async () => {
  const { createEnterpriseHost, loadEnterprise } = await import('../web/app/server/enterprise-loader.mjs')
  const enterprise = await import('../enterprise/server/index.js')
  const host = createEnterpriseHost()
  loadEnterprise({ settings: { public: { edition: 'cloud' }, live: { enabled: true, on: true } }, access: () => ({ unlocked: true, via: 'cloud', reason: 'key' }), load: () => enterprise, host })
  const added = Object.keys(host.methods)
  assert.ok(added.length > 5)
  const { calls } = definedCalls(ROOT)
  assert.deepEqual(added.filter((name) => !calls.has(`method ${name}`)), [])
})

test('an accepted finding lasts from its change to the release that carries it, and the next release takes it out', () => {
  const found = [{ kind: 'look', name: 'teams.accept', why: 'x' }]
  const judge = (accepted, from, all) => { const { findings, stale } = judged(all, acceptedHere(accepted, from)); return [findings.length, stale] }
  // while it is being made, 2.88.0 live
  const written = { 'teams.accept': 'a key more, left out by an older page' }
  assert.deepEqual(judge(written, '2.88.0', found), [0, []])
  assert.deepEqual(judge(written, '2.88.0', []), [0, ['teams.accept']], 'an entry that finds nothing still fails')
  // 2.89.0 carries it: its own commit is compared with the release before
  const carried = acceptedAfter(written, '2.89.0')
  assert.deepEqual(carried, { 'teams.accept': { release: '2.89.0', why: written['teams.accept'] } })
  assert.deepEqual(judge(carried, '2.88.0', found), [0, []])
  assert.deepEqual(judge(carried, '2.88.0', []), [0, ['teams.accept']])
  // what comes after it is compared with 2.89.0: the entry is no longer in the way, and excuses no new change of that call
  assert.deepEqual(judge(carried, '2.89.0', []), [0, []])
  assert.deepEqual(judge(carried, '2.89.0', found), [1, []])
  // the next release takes it out and stamps what was written since
  assert.deepEqual(acceptedAfter({ ...carried, 'slates.open': 'why' }, '2.90.0'), { 'slates.open': { release: '2.90.0', why: 'why' } })
  assert.deepEqual(acceptedAfter(carried, '2.89.0'), carried, 'the same release again')
  assert.deepEqual(acceptedAfter({}, '2.90.0'), {})
})

test('this server answers every call a page of the previous release makes', (t) => {
  let from = null
  try { from = previousRelease(); execFileSync('git', ['cat-file', '-e', `${from}^{commit}`], { cwd: ROOT, stdio: 'ignore' }) } catch { t.skip('no release tag here (a shallow copy of the repository)'); return }
  const { calls, findings, stale, unread } = check({ from })
  assert.ok(calls > 500, `${calls} calls read`)
  assert.deepEqual({ findings, stale, unread }, { findings: [], stale: [], unread: [] }, `a page of ${from} may be open for hours: keep taking what it sends, or say in scripts/previous-page-accepted.json why it is fine`)
})

test('a release that is not here, or not named, fails and says so: never a pass, never another release', () => {
  const run = (...args) => spawnSync(process.execPath, ['--no-warnings', '--import', './scripts/enterprise-resolve.mjs', 'scripts/previous-page.mjs', ...args], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  for (const [args, says] of [[['--from', '0123456789'.repeat(4)], /is not in this clone, so nothing was compared/], [['--from'], /--from needs/], [['--from', ''], /--from needs/], [['--from', '--json'], /--from needs/]]) {
    const { status, stdout, stderr } = run(...args)
    assert.deepEqual([status, stdout], [2, ''])
    assert.match(stderr, says)
  }
})
