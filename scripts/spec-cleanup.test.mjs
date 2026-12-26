// Browser specs delete their disposable accounts (spec-cleanup.mjs), and say so only when the account is gone.
// 2026-12-18, test.slatebox.com: six comment-drawer owners were left with their teams while the cleanup log said
// deleted:true. users.delete answers false (not an error) for an account in a team, and any answer counted.
// These cases run removeAccount against a small stand-in for the server's rules (server/methods/users.js
// users.delete, server/methods/organizations.js organizations.delete, server/teams teams.mine/leave/switch).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import { deleteAccountOn, deleteDisposableAccounts, deleteOwnAccount, deleteTeamOn, inBrowser, removeAccount } from './spec-cleanup.mjs'

class MethodError extends Error {
  constructor(error, reason) { super(reason); this.error = error; this.reason = reason }
}

/** One signed-in account and its teams, with the server's answers. `others` = members a team still has. */
function server({ teams = [], others = {}, older = false } = {}) {
  const state = { signedIn: true, exists: true, teams: teams.map((t) => ({ ...t })), orgs: new Set(teams.map((t) => t.orgId)), calls: [] }
  state.current = state.teams[0]?.orgId || null
  const call = async (name, ...args) => {
    state.calls.push([name, ...args].join(' '))
    if (!state.signedIn) {
      if (name === 'users.delete') return false
      throw new MethodError('not-signed-in', 'Sign in first.')
    }
    switch (name) {
      case 'users.delete':
        if (state.teams.length) return false
        state.exists = false
        state.signedIn = false
        return true
      case 'teams.mine':
        return { current: state.current, teams: state.teams.map((t) => ({ orgId: t.orgId, owner: t.owner, current: t.orgId === state.current })) }
      case 'teams.leave': {
        const team = state.teams.find((t) => t.orgId === args[0])
        if (!team) throw new MethodError('not-in-team', 'You are not in that team.')
        if (team.owner) throw new MethodError('owner-stays', 'The owner stays.')
        state.teams = state.teams.filter((t) => t !== team)
        state.current = state.teams[0]?.orgId || null
        return { current: state.current }
      }
      case 'teams.switch':
        if (!state.teams.some((t) => t.orgId === args[0])) throw new MethodError('not-in-team', 'You are not in that team.')
        state.current = args[0]
        return { orgId: args[0], changed: true }
      case 'organizations.deleteTeam':
        // a server from before this name; since it, the caller names the team, and only the current one goes
        if (older) throw new MethodError(404, "Method 'organizations.deleteTeam' not found")
        if (args[0] !== state.current) return { success: false, reason: 'This is not the team you are in now' }
      // falls through
      case 'organizations.delete': {
        const team = state.teams.find((t) => t.orgId === state.current)
        if (!team?.owner) return { success: false, reason: 'Only team owners are allowed to remove teams' }
        if (others[team.orgId]) return { success: false, reason: `You still have ${others[team.orgId]} team members` }
        state.orgs.delete(team.orgId)
        state.teams = state.teams.filter((t) => t !== team)
        state.current = state.teams[0]?.orgId || null
        // the team only, always: the account stays (organizations.js deleteTeamOnly, 1224)
        return { success: true, teamOnly: true }
      }
      default:
        throw new Error(`unexpected method ${name}`)
    }
  }
  return { state, call }
}

test('an account in no team: users.delete answers true, deleted', async () => {
  const { state, call } = server()
  const out = await removeAccount(call)
  assert.equal(out.deleted, true)
  assert.equal(out.via, 'users.delete')
  assert.equal(state.exists, false)
})

test('the owner of a team (comment-drawer): users.delete answers false, the team goes, then the account by users.delete', async () => {
  const { state, call } = server({ teams: [{ orgId: 'team-a', owner: true }] })
  const out = await removeAccount(call)
  assert.equal(out.deleted, true, JSON.stringify(out))
  assert.equal(out.via, 'users.delete')
  assert.equal(state.exists, false)
  assert.equal(state.orgs.size, 0, 'the team is deleted')
  assert.deepEqual(state.calls, ['users.delete', 'teams.mine', 'organizations.deleteTeam team-a', 'users.delete'])
})

test('two teams of their own, one after the other, each by its name; a server from before the name is asked the old way', async () => {
  for (const older of [false, true]) {
    const { state, call } = server({ teams: [{ orgId: 'team-a', owner: true }, { orgId: 'team-b', owner: true }], older })
    const out = await removeAccount(call)
    assert.deepEqual([out.deleted, state.exists, state.orgs.size], [true, false, 0], JSON.stringify(out))
    const old = (team) => (older ? [`organizations.deleteTeam ${team}`, 'organizations.delete'] : [`organizations.deleteTeam ${team}`])
    assert.deepEqual(state.calls.filter((one) => one.startsWith('organizations.')), [...old('team-a'), ...old('team-b')])
  }
})

test('false is never a deletion: a team the owner cannot delete keeps the account, and says why', async () => {
  const { state, call } = server({ teams: [{ orgId: 'team-a', owner: true }], others: { 'team-a': 1 } })
  const out = await removeAccount(call)
  assert.equal(out.deleted, false)
  assert.match(out.kept, /team-a: You still have 1 team members/)
  assert.ok(out.steps.includes('users.delete: false'))
  assert.equal(state.exists, true)
})

test('users.delete false and nothing to leave: not deleted', async () => {
  const call = async (name) => (name === 'users.delete' ? false : { teams: [] })
  const out = await removeAccount(call)
  assert.equal(out.deleted, false)
  assert.match(out.kept, /answered false with no team to leave/)
})

test('a refusal (an error) is not a deletion either', async () => {
  const call = async () => { throw new MethodError('refund-failed', 'The refund failed.') }
  const out = await removeAccount(call)
  assert.deepEqual([out.deleted, out.kept], [false, 'users.delete refused: refund-failed'])
})

test('several teams: a member leaves the team it is only in, the owner switches to and deletes each it owns, then users.delete', async () => {
  const { state, call } = server({ teams: [{ orgId: 'theirs', owner: false }, { orgId: 'mine-1', owner: true }, { orgId: 'mine-2', owner: true }] })
  const out = await removeAccount(call)
  assert.equal(out.deleted, true, JSON.stringify(out))
  assert.equal(state.exists, false)
  assert.deepEqual([...state.orgs], ['theirs'], 'only the teams it owns are deleted')
  assert.ok(state.calls.includes('teams.switch mine-1'))
  assert.ok(state.calls.includes('teams.leave theirs'))
})

test('the page script is self-contained: a guest is removed through Meteor.callAsync, a kept address is not', async () => {
  const run = async (user) => {
    const { state, call } = server({ teams: user.teams || [] })
    const meteor = {
      userId: () => (state.signedIn ? 'u1' : null),
      user: () => (state.exists ? (user.late ? { ...user, emails: user.late() } : user) : null),
      subscribe: (_name, { onReady }) => { setTimeout(onReady, 0); return { stop() {} } },
      callAsync: call,
    }
    const out = await vm.runInNewContext(inBrowser(removeAccount), { window: { Meteor: meteor }, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)), Promise, JSON, String })
    // a value of the page's realm, compared as data
    return { out: JSON.parse(JSON.stringify(out)), state }
  }
  const guest = await run({ isAnonymous: true, teams: [{ orgId: 'g', owner: true }] })
  assert.equal(guest.out.deleted, true, JSON.stringify(guest.out))
  assert.equal(guest.out.id, 'u1')
  assert.equal(guest.state.exists, false)
  // a page just opened: the sign-in, then the address, arrive after 'me' is ready (2026-12-18: left behind as 'not disposable')
  let asked = 0
  const late = await run({ late: () => { asked += 1; return asked > 4 ? [{ address: 'probe@slatebox.invalid' }] : undefined } })
  assert.equal(late.out.deleted, true, JSON.stringify(late.out))
  const unnamed = await run({})
  assert.deepEqual(unnamed.out, { id: 'u1', deleted: false, kept: 'not disposable' }, 'no address ever: kept')
  const real = await run({ emails: [{ address: 'person@example.com' }] })
  assert.deepEqual(real.out, { id: 'u1', deleted: false, kept: 'not disposable' })
  assert.equal(real.state.calls.length, 0, 'nothing is called for a kept account')
})

test('a tab that is offline, goes offline while it asks, or gets no answer: the clean-up ends, and says the account stayed', { timeout: 30000 }, async () => {
  const run = async ({ onLine = true, connected = true, during = () => {}, answers = false }) => {
    const calls = [], navigator = { onLine }, status = { connected }
    const Meteor = {
      userId: () => 'u1', user: () => ({ isAnonymous: true }), status: () => status,
      subscribe: (_name, { onReady }) => { setTimeout(onReady, 0); return { stop() {} } },
      callAsync: (name) => { calls.push(name); during(navigator, status); return answers ? Promise.resolve(true) : new Promise(() => {}) },
    }
    const out = await vm.runInNewContext(inBrowser(removeAccount), { window: { Meteor, navigator }, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 2)), Promise, JSON, String })
    return [out.deleted, out.kept, calls]
  }
  assert.deepEqual(await run({ onLine: false }), [false, 'offline for 5 s', []])
  assert.deepEqual(await run({ connected: false }), [false, 'offline for 5 s', []])
  assert.deepEqual(await run({ during: (navigator) => { navigator.onLine = false } }), [false, 'users.delete refused: offline for 5 s', ['users.delete']])
  assert.deepEqual(await run({}), [false, 'users.delete refused: no answer in 20 s', ['users.delete']])
  assert.deepEqual(await run({ answers: true }), [true, undefined, ['users.delete']])
})

test('no spec counts an answered users.delete as a deletion without reading the answer', () => {
  const dir = new URL('./', import.meta.url)
  const offenders = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.spec.mjs'))) {
    const lines = readFileSync(new URL(file, dir), 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (!line.includes("'users.delete'")) return
      // `.then(() => true` and `await …('users.delete'); return 'deleted'` both ignore a false answer
      if (/users\.delete'\)?\)?\s*\.then\(\(\)\s*=>\s*true/.test(line) || /users\.delete'\);?\s*return\s*'deleted'/.test(line)) offenders.push(`${file}:${i + 1}`)
    })
  }
  assert.deepEqual(offenders, [])
})

test('a spec that makes a team deletes it: organizations.deleteTeam itself, deleteTeamOn or deleteOwnAccount, or deleteAccountOn (which deletes owned teams first)', () => {
  const dir = new URL('./', import.meta.url)
  const missing = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.spec.mjs'))) {
    const source = readFileSync(new URL(file, dir), 'utf8')
    if (!source.includes("'organizations.create'")) continue
    if (!/\bcall(Async)?\([^)]*'organizations\.deleteTeam'/.test(source) && !/\bdelete(?:AccountOn|TeamOn|OwnAccount)\(/.test(source)) missing.push(file)
  }
  assert.deepEqual(missing, [])
})

test('a spec under deleteDisposableAccounts never deletes an account in a finally: a failed test keeps what its pages showed first', () => {
  // afterEach saves before-cleanup-<i>.png/.md for a failed test, then deletes every account itself (removeAccount takes
  // owned teams too). A deleteAccountOn in the test's own finally runs earlier and leaves a signed-out page to save.
  const dir = new URL('./', import.meta.url)
  const early = []
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.spec.mjs'))) {
    const source = readFileSync(new URL(file, dir), 'utf8')
    if (source.includes('deleteDisposableAccounts(test)') && /finally\s*\{[^}]*\bdeleteAccountOn\(/.test(source)) early.push(file)
  }
  assert.deepEqual(early, [])
})

/** A stand-in for Playwright's browser: windows signed in as somebody, and what was deleted, in order. */
async function windows() {
  const deleted = [], contexts = [], hooks = {}, visited = [], revoked = new Set()
  const browser = {
    contexts: () => contexts.filter((one) => one.live),
    newContext: async () => {
      const pages = []
      const context = {
        live: true, browser: () => browser, on() {}, pages: () => pages.filter((one) => !one.isClosed()),
        close: async () => { context.live = false; for (const page of pages) page.gone = true },
        newPage: async () => {
          const page = {
            user: null, gone: false, isClosed: () => page.gone, context: () => context, close: async () => { page.gone = true },
            // the clean-up's own script is text; a question to the page is a function
            url: () => 'https://app.example/canvas/x', goto: async (address) => { visited.push(address) }, waitForFunction: async () => {},
            evaluate: async (asked, given) => {
              if (page.silent) return new Promise(() => {})
              if (/loginWithToken/.test(asked)) {
                if (revoked.has(given)) return 'You have been signed out'
                page.user = given.slice(6)
                return ''
              }
              if (/loginToken/.test(asked)) return page.user && `token-${page.user}`
              if (typeof asked === 'function') return page.user
              if (!page.user) return null
              if (page.emptied) return { id: page.user, deleted: false, kept: 'no account (already deleted)' }
              if (page.offline) return { id: page.user, deleted: false, kept: 'offline for 5 s' }
              const id = page.user
              deleted.push(id)
              for (const one of contexts.flatMap((each) => each.pages())) if (one.user === id) one.user = null
              return { id, deleted: true }
            }
          }
          pages.push(page)
          return page
        }
      }
      contexts.push(context)
      return context
    },
    newPage: async () => (await browser.newContext()).newPage()
  }
  deleteDisposableAccounts({ beforeEach: (run) => { hooks.before = run }, afterEach: (run) => { hooks.after = run } })
  await hooks.before({ browser })
  const open = async (user, context) => { const page = await (context ?? await browser.newContext()).newPage(); page.user = user; return page }
  const end = async () => { const page = await open(null); await hooks.after({ page, context: page.context(), browser }, { status: 'passed', expectedStatus: 'passed' }) }
  return { deleted, open, end, visited, revoked }
}

/** A page that loads itself again as its team goes, as the app's does; `lost`: the load takes the answer with it. */
function reloading({ lost, others, signsOut = false, id = 'u1' }) {
  const { state, call } = server({ teams: [{ orgId: 'g', owner: true }], others })
  let loads = 0
  const load = () => { loads += 1; window = fresh() }
  const fresh = () => ({ Meteor: {
    userId: () => (state.signedIn ? id : null), user: () => (state.exists ? { isAnonymous: true, orgId: state.current, isOrgOwner: Boolean(state.current) } : null),
    status: () => ({ connected: true }), loggingIn: () => false, subscribe: (_name, { onReady }) => { setTimeout(onReady, 0); return { stop() {} } }, callAsync: call,
  } })
  let window = fresh()
  const run = (asked, given) => vm.runInNewContext(typeof asked === 'string' ? asked : `(${asked})(given)`, { window, given, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)), Promise, JSON, String })
  const page = {
    isClosed: () => false, url: () => 'https://app.example/',
    evaluate: async (asked, given) => {
      const here = window, before = state.teams.length
      const value = await run(asked, given)
      if (here === window && state.teams.length < before) { if (signsOut) state.signedIn = false; load(); if (!lost) return JSON.parse(JSON.stringify(value)) }
      if (here !== window) throw new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation.')
      return value === undefined ? value : JSON.parse(JSON.stringify(value))
    },
    waitForFunction: async (asked) => { assert.ok(run(asked), 'the page is as awaited') },
  }
  return { page, state, loads: () => loads }
}

test('a team deleted by hand: the page loads itself again, and only then goes on, also when the answer went with the load', async () => {
  for (const lost of [false, true]) {
    const { page, state, loads } = reloading({ lost })
    const out = await deleteTeamOn(page)
    assert.deepEqual([out.success, Boolean(out.answerLost), loads(), state.exists, state.teams.length], [true, lost, 1, true, 0])
    assert.equal(await page.evaluate(() => window.Meteor.callAsync('users.delete')), true, 'the account by itself, on the new page')
  }
})

const saidBy = async (t, work) => {
  const said = []
  const log = t.mock.method(console, 'log', (line) => said.push(line))
  try { await work() } finally { log.mock.restore() }
  return said
}

test('an account of the walk\'s own: team and account go; one that stays is named, with why', async (t) => {
  const { page, state } = reloading({ lost: false })
  assert.deepEqual(await saidBy(t, async () => assert.deepEqual(await deleteOwnAccount(page, 'owner@example.com'), { deleted: true, why: '' })), [])
  assert.equal(state.exists, false)
  const kept = reloading({ lost: false, others: { g: 2 } })
  const why = 'its team was not deleted: You still have 2 team members'
  assert.deepEqual(await saidBy(t, async () => assert.deepEqual(await deleteOwnAccount(kept.page, 'owner@example.com'), { deleted: false, why })), [`clean-up: account owner@example.com left behind: ${why}`])
  const ended = { evaluate: async () => { throw new Error('page.evaluate: Target page, context or browser has been closed\nCall log') }, waitForFunction: async () => {} }
  assert.deepEqual(await saidBy(t, () => deleteOwnAccount(ended, 'a@example.com')), ['clean-up: account a@example.com left behind: page.evaluate: Target page, context or browser has been closed'])
})

test('a page that ends while its account is deleted: the account is named, never passed over in silence', async (t) => {
  const page = { isClosed: () => false, url: () => 'https://app.example/', evaluate: async (asked) => {
    if (typeof asked === 'string') throw new Error('page.evaluate: Target page, context or browser has been closed')
    return /loginToken/.test(asked) ? null : 'u7'
  } }
  assert.deepEqual(await saidBy(t, () => deleteAccountOn(page)), ['clean-up: account u7 left behind: the page ended while it was asked (page.evaluate: Target page, context or browser has been closed)'])
})

/** reloading, with the clean-up's script cut off right after the team went (it asks everything in one go). */
function cutOff(options) {
  const one = reloading({ lost: true, ...options })
  const kept = one.page.evaluate
  one.page.evaluate = async (asked, given) => {
    if (one.loads() || typeof asked !== 'string') return kept(asked, given)
    // (a server takes a moment: the page has answered who is signed in by then)
    await new Promise((resolve) => { setTimeout(resolve, 5) })
    await kept(() => window.Meteor.callAsync('organizations.delete')).catch(() => null)
    throw new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation.')
  }
  return one
}

test("a page that has 'me' already says so before subscribe gives its handle back: the account goes all the same", async () => {
  const { state, call } = server()
  let stopped = 0
  const window = { Meteor: { userId: () => (state.signedIn ? 'u7' : null), user: () => (state.exists ? { isAnonymous: true } : null), status: () => ({ connected: true }), loggingIn: () => false,
    subscribe: (_name, { onReady }) => { onReady(); return { stop() { stopped += 1 } } }, callAsync: call } }
  const out = await vm.runInNewContext(inBrowser(removeAccount), { window, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 10)), Promise, JSON, String })
  assert.equal(out.deleted, true)
  assert.equal(stopped, 1)
})

test('the page loads itself again a moment after its team went: the account is asked for on the new page, and the answer heard', async (t) => {
  const { state, call } = server({ teams: [{ orgId: 'g', owner: true }] })
  let cut = () => {}, window
  const fresh = () => {
    let here = true
    return { leave: () => { here = false }, Meteor: {
      userId: () => (state.signedIn ? 'u9' : null), user: () => (state.exists ? { isAnonymous: true, orgId: state.current } : null),
      status: () => ({ connected: true }), loggingIn: () => false, subscribe: (_name, { onReady }) => { setTimeout(onReady, 0); return { stop() {} } },
      callAsync: async (...asked) => {
        // a page that is gone asks nothing more, and hears nothing
        if (!here) return new Promise(() => {})
        const answer = await call(...asked)
        // the account is gone first, and the answer comes a moment later
        if (asked[0] === 'users.delete') await new Promise((resolve) => { setTimeout(resolve, 10) })
        if (asked[0] === 'organizations.deleteTeam') setTimeout(() => { window.leave(); window = fresh(); cut() }, 5)
        return answer
      },
    } }
  }
  window = fresh()
  const page = {
    isClosed: () => false, url: () => 'https://app.example/',
    evaluate: (asked, given) => new Promise((resolve, reject) => {
      cut = () => reject(new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation.'))
      // (3 s of a page are 20 ms here)
      Promise.resolve(vm.runInNewContext(typeof asked === 'string' ? asked : `(${asked})(given)`, { window, given, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 20)), Promise, JSON, String }))
        .then((value) => resolve(value === undefined ? value : JSON.parse(JSON.stringify(value))), reject)
    }),
    waitForFunction: async () => {},
  }
  let out
  const said = await saidBy(t, async () => { out = await deleteAccountOn(page) })
  assert.deepEqual({ id: out?.id, deleted: out?.deleted, via: out?.via }, { id: 'u9', deleted: true, via: 'users.delete' })
  assert.equal(state.exists, false)
  assert.deepEqual(said, [])
})

test('signed out as the team went, before the account was deleted: the account is named, as one that may still be there', async (t) => {
  const { page, state } = cutOff({ signsOut: true, id: 'u8' })
  let out
  // (the team's own sign-on had signed them in: the session ends with the team, the account stays)
  const said = await saidBy(t, async () => { out = await deleteAccountOn(page) })
  assert.equal(state.exists, true)
  assert.deepEqual(out, { id: 'u8', deleted: false, kept: 'signed out before users.delete answered, may be left behind' })
  assert.deepEqual(said, ['clean-up: account u8: signed out before users.delete answered, may be left behind'])
})

test('the clean-up asks once more when the page loads itself again as the team goes: no account is left behind', async () => {
  const { page, state, loads } = cutOff({})
  const out = await deleteAccountOn(page)
  assert.deepEqual([out?.deleted, out?.via, state.exists, loads()], [true, 'users.delete', false, 1])
})

test('closing one window keeps an account another window is signed in with; the last one takes it along', async () => {
  const { deleted, open } = await windows()
  const desk = await open('ada'), phone = await open('ada'), ben = await open('ben')
  await phone.context().close()
  assert.deepEqual([deleted, desk.user], [[], 'ada'])
  await ben.context().close()
  assert.deepEqual(deleted, ['ben'], 'an account nobody else uses goes at once, as before')
  await desk.context().close()
  assert.deepEqual(deleted, ['ben', 'ada'])
})

test('two tabs of one window: closing one keeps the account, closing the window deletes it once', async () => {
  const { deleted, open } = await windows()
  const one = await open('ada'), two = await open('ada', one.context()), three = await open('ada', one.context())
  await two.close()
  assert.deepEqual([deleted, one.user], [[], 'ada'])
  await one.context().close()
  assert.deepEqual([deleted, three.isClosed()], [['ada'], true])
})

test('windows of one account closed at the same moment do not keep it for each other', async () => {
  const { deleted, open } = await windows()
  const pages = [await open('ada'), await open('ada')]
  await Promise.all(pages.map((page) => page.context().close()))
  assert.deepEqual([...new Set(deleted)], ['ada'])
})

test('a window left open: the account goes after the test, though its other window was closed before', async () => {
  const { deleted, open, end } = await windows()
  await open('ada')
  await (await open('ada')).context().close()
  assert.deepEqual(deleted, [])
  await end()
  assert.deepEqual(deleted, ['ada'])
})

test('another window that never answers does not hold up a close', { timeout: 10000 }, async () => {
  const { deleted, open } = await windows()
  const stuck = await open('ben'), page = await open('ada')
  stuck.silent = true
  await page.context().close()
  assert.deepEqual(deleted, ['ada'])
  stuck.silent = false
  await stuck.context().close()
})

test('a window that never answers does not hold up the end of a test: 45 s, then the others are cleaned up', { timeout: 30000 }, async (t) => {
  const { deleted, open, end } = await windows()
  const said = []
  t.mock.method(console, 'log', (line) => { said.push(line) })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  ;(await open('ben')).silent = true
  await open('ada')
  let over = false, waited = 0
  const ending = end().finally(() => { over = true })
  while (!over && waited < 120) {
    for (let i = 0; i < 20; i++) await new Promise(setImmediate)
    if (!over) { t.mock.timers.tick(1000); waited += 1 }
  }
  assert.ok(over && waited <= 46, `${waited} s`)
  await ending
  assert.deepEqual([deleted, said], [['ada'], ['clean-up: https://app.example/canvas/x: the page gave no answer in 45 s, an account may be left behind']])
})

test('an account that went another way is not looked for after the test', async (t) => {
  const { deleted, open, end, visited } = await windows()
  const said = []
  t.mock.method(console, 'log', (line) => { said.push(line) })
  const desk = await open('ada')
  await (await open('ada')).context().close()
  desk.emptied = true
  await end()
  assert.deepEqual([deleted, visited, said], [[], [], []])
})

test('a kept account whose last window is offline at the end goes after the test, from a fresh window', async () => {
  const { deleted, open, end, visited } = await windows()
  const tab = await open('ada')
  await (await open('ada')).context().close()
  tab.offline = true
  await tab.context().close()
  assert.deepEqual(deleted, [])
  await end()
  assert.deepEqual([deleted, visited], [['ada'], ['https://app.example/login?probe=1']])
})

test('nothing is opened again for an account that went; one that cannot be signed in again is named, and the test ends', async (t) => {
  const { deleted, open, end, visited, revoked } = await windows()
  const desk = await open('ada')
  await (await open('ada')).context().close()
  await desk.context().close()
  await end()
  assert.deepEqual([deleted, visited], [['ada'], []])
  const said = []
  t.mock.method(console, 'log', (line) => { said.push(line) })
  const tab = await open('ben')
  await (await open('ben')).context().close()
  revoked.add('token-ben')
  tab.user = null // signed out in its own window
  await end()
  assert.deepEqual([deleted, said], [['ada'], ['clean-up: account ben not deleted after the test: already deleted, or left behind: no new sign-in (You have been signed out)']])
})
