// Ending every session of an account is waited for (web/app/server/common/session-wipe.mjs). Meteor starts that write
// and goes on, so a password reset could store the new session first and lose it to the late write, and the person was
// signed out as their new password was saved. The sessions are wiped here by a database that takes its time.
// Run: node --import ./scripts/one-engine.mjs --test scripts/session-wipe.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { UPSTREAM, waitForSessionWipes } from '../web/app/server/common/session-wipe.mjs'
import { SESSIONS_OPEN, SESSIONS_OPEN_REASON, resetFailure } from '../web/app/imports/api/common/reset-words.mjs'

const read = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8')
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const later = (ms) => new Promise((r) => { setTimeout(r, ms) })

/**
 * An account with two old sessions. The functions below are Meteor's, word for word (accounts-base 3.4.1
 * accounts_server.js; the two that UPSTREAM names are compared with the installed package further down).
 * The write that empties the list takes `slow` ms, or fails; every other write is at once.
 */
function world({ slow = 25, fails = false } = {}) {
  const row = { _id: 'ana', tokens: [{ hashedToken: 'old phone' }, { hashedToken: 'old laptop' }] }
  const connections = new Map([['c1', 'old laptop']])
  const log = []
  const accounts = {
    users: {
      async updateAsync(query, { $set, $addToSet }) {
        assert.equal(query._id ?? query, 'ana')
        if ($set) {
          await later(slow)
          if (fails) throw new Error('database down')
          row.tokens = [...$set['services.resume.loginTokens']]
        }
        if ($addToSet) row.tokens.push($addToSet['services.resume.loginTokens'])
        return 1
      },
    },
    _getLoginToken: (id) => connections.get(id),
    _setLoginToken(userId, connection, token) { connections.set(connection.id, token) },
    async _successfulLogout(connection, userId) { log.push(`signed out ${userId}`) },
    async _insertHashedLoginToken(userId, hashedToken, query) {
      query = query ? { ...query } : {}
      query._id = userId
      await this.users.updateAsync(query, { $addToSet: { 'services.resume.loginTokens': hashedToken } })
    },
    _clearAllLoginTokens(userId) {
      this.users.updateAsync(userId, {
        $set: {
          'services.resume.loginTokens': [],
        },
      }).catch(() => {}) // (the only words added: here an unheard failure would end the test run)
    },
  }
  const handlers = {
    async logoutAllClients() {
      const logoutUserId = this.userId
      accounts._setLoginToken(logoutUserId, this.connection, null)
      accounts._clearAllLoginTokens(logoutUserId)
      await accounts._successfulLogout(this.connection, logoutUserId)
      await this.setUserId(null)
    },
  }
  // what resetPassword does once the new password is stored (an enrollment is the same method)
  const reset = async () => {
    await accounts._clearAllLoginTokens('ana')
    await accounts._insertHashedLoginToken('ana', { hashedToken: 'new' })
  }
  const invocation = { userId: 'ana', connection: { id: 'c1' }, async setUserId(id) { this.userId = id } }
  return { accounts, handlers, reset, invocation, connections, log, sessions: () => row.tokens.map((t) => t.hashedToken), settled: () => later(slow + 15) }
}

test("the fault: with Meteor's own function, a slow wipe takes the new session of a password reset", async () => {
  const w = world()
  await w.reset()
  await w.settled()
  assert.deepEqual(w.sessions(), [], 'if this fails, the test no longer shows the fault')
})

test('a password reset ends every old session and keeps the new one, however long the wipe takes', async () => {
  for (const slow of [0, 1, 25, 80]) {
    const w = world({ slow })
    waitForSessionWipes(w.accounts, w.handlers)
    await w.reset()
    assert.deepEqual(w.sessions(), ['new'], `${slow} ms, as the answer is sent`)
    await w.settled()
    assert.deepEqual(w.sessions(), ['new'], `${slow} ms, later`)
  }
})

test('a wipe that fails is an error, and no new session is given: the old ones are still there', async () => {
  const w = world({ fails: true })
  waitForSessionWipes(w.accounts, w.handlers)
  await assert.rejects(w.reset(), /database down/)
  assert.deepEqual(w.sessions(), ['old phone', 'old laptop'])
})

test("the person is told in words, never the database's: the refusal the server gives stands in for the error", async () => {
  const seen = []
  const refusal = (error) => { seen.push(error.message); return Object.assign(new Error(SESSIONS_OPEN_REASON), { error: SESSIONS_OPEN, reason: SESSIONS_OPEN_REASON }) }
  for (const act of [(w) => w.reset(), (w) => w.handlers.logoutAllClients.call(w.invocation)]) {
    const w = world({ fails: true })
    waitForSessionWipes(w.accounts, w.handlers, { refusal })
    await assert.rejects(act(w), { error: SESSIONS_OPEN, reason: SESSIONS_OPEN_REASON })
    assert.deepEqual(w.sessions(), ['old phone', 'old laptop'], 'no new session either')
  }
  assert.deepEqual(seen, ['database down', 'database down'], 'the cause is for the server log')
  // a wipe that works is not touched by it
  const fine = world()
  waitForSessionWipes(fine.accounts, fine.handlers, { refusal })
  await fine.reset()
  assert.deepEqual(fine.sessions(), ['new'])
})

test('the reset page says what is done, what is not and how to finish; any other refusal keeps the form', () => {
  const open = resetFailure({ error: SESSIONS_OPEN, reason: SESSIONS_OPEN_REASON })
  assert.equal(open.used, true)
  assert.match(open.text, /new password is saved/)
  assert.match(open.text, /could not sign out the devices/)
  assert.match(open.text, /request a new reset link/)
  assert.deepEqual(resetFailure({ error: 403, reason: 'Token expired' }), { used: false, text: 'Token expired' })
  assert.deepEqual(resetFailure(null), { used: false, text: 'Your password could not be set. Please try again.' })
  const page = read('web/app/imports/ui/pages/ResetPassword.jsx')
  assert.match(page, /if \(failure\.used\) setUnfinished\(failure\.text\)/)
  // ahead of the form and of any other answer about the link, with the way to a new one
  assert.match(page, /\) : unfinished \|\| lookupError \? \(\s*<>\s*<Alert severity=\{unfinished \? 'warning' : 'error'\} data-reset-unfinished=\{unfinished \? '' : undefined\}>\{unfinished \|\| lookupError\}<\/Alert>\s*<Link component=\{RouterLink\} to=\{wayOn\.to\}>\{wayOn\.label\}<\/Link>/)
  assert.match(page, /if \(unfinished\) wayOn = \{ to: '\/recover', label: 'Request a new reset link' \}/)
  assert.ok(page.indexOf(') : unfinished || lookupError ? (') < page.indexOf('component="form"'))
})

test('signing out everywhere answers once every session has ended, and signing in again at once is kept', async () => {
  const before = world()
  await before.handlers.logoutAllClients.call(before.invocation)
  assert.deepEqual(before.sessions(), ['old phone', 'old laptop'], "the fault: Meteor's own answers first")

  const w = world()
  waitForSessionWipes(w.accounts, w.handlers)
  await w.handlers.logoutAllClients.call(w.invocation)
  assert.deepEqual(w.sessions(), [])
  assert.deepEqual([w.invocation.userId, w.connections.get('c1'), w.log], [null, null, ['signed out ana']])
  await w.accounts._insertHashedLoginToken('ana', { hashedToken: 'new' })
  await w.settled()
  assert.deepEqual(w.sessions(), ['new'])
})

test('signing out everywhere that fails says so, and this connection stays signed in', async () => {
  const w = world({ fails: true })
  waitForSessionWipes(w.accounts, w.handlers)
  await assert.rejects(w.handlers.logoutAllClients.call(w.invocation), /database down/)
  assert.deepEqual([w.invocation.userId, w.connections.get('c1'), w.log], ['ana', 'old laptop', []])
})

test('the server puts it in place before anything wraps the methods', () => {
  const main = read('web/app/server/main.js')
  const at = (line) => { const i = main.indexOf(`\nimport '${line}'`); assert.ok(i > 0, line); return i }
  assert.ok(at('./common/session-wipe-meteor') < at('./argument-guard'))
  assert.ok(at('./common/session-wipe-meteor') < at('./methods/users'))
  assert.match(read('web/app/server/common/session-wipe-meteor.js'), /^waitForSessionWipes\(Accounts, Meteor\.server\.method_handlers, \{\n  refusal\(error\) \{[\s\S]*console\.error\([^\n]*error\?\.message\)\n    return new Meteor\.Error\(SESSIONS_OPEN, SESSIONS_OPEN_REASON\)\n  \},\n\}\)$/m)
})

// ---------------------------------------------------------------- a Meteor update: read session-wipe.mjs again

test('these are the versions it was written for', () => {
  const versions = read('web/app/.meteor/versions')
  for (const name of ['accounts-base', 'accounts-password']) assert.match(versions, new RegExp(`^${name}@${UPSTREAM[name].replaceAll('.', '\\.')}$`, 'm'), `${name} changed: read server/common/session-wipe.mjs against it`)
})

const installed = (name, file) => join(homedir(), '.meteor/packages', name, UPSTREAM[name], 'os', file)
const base = installed('accounts-base', 'accounts_server.js')
const password = installed('accounts-password', 'password_server.js')
const none = existsSync(base) && existsSync(password) ? false : 'Meteor is not installed here'

test("Meteor's four functions are the ones that are replaced", { skip: none }, () => {
  const text = readFileSync(base, 'utf8')
  assert.equal(sha256(/^ {2}_clearAllLoginTokens\(.*?^ {2}\};?$/ms.exec(text)?.[0] ?? ''), UPSTREAM.texts.wipe)
  assert.equal(sha256(/^ {4}methods\.getNewToken = .*?^ {4}\};$/ms.exec(text)?.[0] ?? ''), UPSTREAM.texts.newToken)
  assert.equal(sha256(/^ {4}methods\.removeOtherTokens = .*?^ {4}\};$/ms.exec(text)?.[0] ?? ''), UPSTREAM.texts.removeOthers)
  assert.equal(sha256(/^ {4}methods\.logoutAllClients = .*?^ {4}\};$/ms.exec(text)?.[0] ?? ''), UPSTREAM.texts.logoutAll)
  assert.match(readFileSync(password, 'utf8'), /await Accounts\._clearAllLoginTokens\(user\._id\);/, 'a reset waits for what it is given')
})

test('no other write to an account in those packages goes unwaited', { skip: none }, () => {
  const unwaited = []
  for (const file of [base, password]) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/(users\.\w+Async|_clearAllLoginTokens|_insert(Hashed)?LoginToken|destroyToken|_successful\w+|setUserId)\(/.test(line) && !/await |return |^\s*(\/\/|\*)|^\s*async \w+\(/.test(line)) unwaited.push(line.trim())
    }
  }
  assert.deepEqual(unwaited, ['accounts._clearAllLoginTokens(logoutUserId);', '_clearAllLoginTokens(userId) {', 'this.users.updateAsync(userId, {'])
})
