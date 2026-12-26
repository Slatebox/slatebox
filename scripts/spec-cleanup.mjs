// Disposable accounts never outlive the browser spec that made them, on a local app or on staging
// (test.slatebox.com, which has no job that removes old guests). Same rules as the engine's
// tests/e2e/app-cleanup.shared.ts.
//
// Call deleteDisposableAccounts(test) once at the top of a *.spec.mjs. Every page the spec opens,
// through the page fixture or browser.newContext() / browser.newPage(), deletes its signed-in
// account (users.delete) before it closes, and again after each test. Only a disposable account is
// ever deleted: a guest (isAnonymous) or an address on the reserved .invalid top-level domain.
// An account another open window is signed in with stays until the last of them closes (2026-12-23: a walk closed the
// owner's second device, the owner was deleted, and their first page was signed out in the middle of the test).
// SLATEBOX_CLEANUP_LOG=<file> records each one, for a later check that none is left.
//
// users.delete answers false, not an error, for an account still in a team (server/methods/users.js): only its answer
// true is a deletion. On false the account's teams go first (removeAccount): one it owns by organizations.deleteTeam, one
// it is only a member of by teams.leave, and users.delete is asked again. On 2026-12-18 six comment-drawer owners were
// left on test.slatebox.com with their teams while the log said deleted:true, because any answer counted.
import { appendFileSync, writeFileSync } from 'node:fs'

const cleaned = new WeakSet()
// Every context a spec opened, so the accounts in one a failed test never closed are deleted too.
const opened = new Set()

/** What a page answers to `asked`, or `late` once `ms` are over: a page that never answers must not hold up a walk. */
function within(ms, asked, late = null) {
  let timer
  const over = new Promise(resolve => { timer = setTimeout(() => resolve(late), ms) })
  return Promise.race([asked, over]).finally(() => clearTimeout(timer))
}

// A page whose team has just gone loads itself again (InitSubscriptions.jsx), which ends whatever was being asked of it.
const LOADED_ANEW = /Execution context was destroyed|because of a navigation/i
const readyAgain = (page) => page.waitForFunction(() => Boolean(window.Meteor?.userId && window.Meteor.status().connected && !window.Meteor.loggingIn()), null, { timeout: 20000 })

/** ask(), and once more on the page that has loaded when the page loaded itself again meanwhile (three times at most). */
export async function askedOfThePage(page, ask) {
  for (let left = 3; ; left -= 1) {
    try { return await ask() } catch (error) {
      if (!left || !LOADED_ANEW.test(error?.message)) throw error
      await readyAgain(page)
    }
  }
}

/**
 * organizations.deleteTeam as the owner signed in on `page`: the team goes, the account stays (its own users.delete comes
 * after). Back once the page has loaded itself again without the team. → the server's answer, { thrown, error, reason }
 * when it refused, or, when the load took the answer with it, { success } as teams.mine says.
 */
export async function deleteTeamOn(page) {
  const orgId = await page.evaluate(() => { window.__teamStillHere = true; return window.Meteor.user()?.orgId ?? null })
  const answer = await page.evaluate(async (team) => {
    const ask = async (...args) => { try { return await window.Meteor.callAsync(...args) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } } }
    const named = await ask('organizations.deleteTeam', team)
    // (a server from before this name does not know it)
    return named?.error === 404 ? ask('organizations.delete') : named
  }, orgId).catch((error) => { if (LOADED_ANEW.test(error?.message)) return null; throw error })
  if (answer && !answer.success) return answer
  // (a page that does not load itself again goes on after 8 seconds)
  await page.waitForFunction(() => !window.__teamStillHere, null, { timeout: 8000 }).catch(() => null)
  await readyAgain(page)
  if (answer) return answer
  const mine = await askedOfThePage(page, () => page.evaluate(() => window.Meteor.callAsync('teams.mine')))
  return { success: !mine.teams.some((team) => team.orgId === orgId), answerLost: true }
}

/**
 * The account signed in on `page`, made by the walk itself, goes: first the team it owns, then the account. For walks
 * whose accounts are not on .invalid addresses. Never throws; an account that stays is named (`name`: its address).
 * → { deleted, why }
 */
export async function deleteOwnAccount(page, name) {
  let why = ''
  try {
    const owner = await askedOfThePage(page, () => page.evaluate(() => { const user = window.Meteor.user(); return Boolean(user?.orgId && user.isOrgOwner) }))
    const team = owner ? await deleteTeamOn(page) : null
    if (team && !team.success) why = `its team was not deleted: ${team.reason || team.error}`
    const gone = await askedOfThePage(page, () => page.evaluate(() => window.Meteor.callAsync('users.delete').catch((e) => String(e?.reason || e?.message || e))))
    if (gone !== true) why ||= `users.delete answered ${gone}`
  } catch (error) { why ||= firstLine(error) }
  if (why) console.log(`clean-up: account ${name} left behind: ${why}`)
  return { deleted: !why, why }
}
const firstLine = (error) => String(error?.message || error).split('\n')[0].slice(0, 160)

export function deleteDisposableAccounts(test) {
  test.beforeEach(async ({ browser }) => patchBrowser(browser))
  test.afterEach(async ({ page, context, browser }, testInfo) => {
    // Deleting the account signs the page out: keep what a failed test saw first. Playwright's own error-context.md
    // reads the page after this clean-up, when an owner's deleted account has taken their slate with it: on
    // 2026-12-17 its 'This slate is private' on My slates was read as the join's fault. before-cleanup-<i>.md is
    // each page's address and accessibility tree as the test left it.
    if (testInfo.status !== testInfo.expectedStatus)
      for (const [i, open] of [...context.pages(), ...[...opened].flatMap(other => other.pages())].entries()) {
        await open.screenshot({ path: testInfo.outputPath(`before-cleanup-${i}.png`) }).catch(() => null)
        const tree = await open.locator('body').ariaSnapshot({ timeout: 3000 }).catch(() => null)
        if (tree !== null) writeFileSync(testInfo.outputPath(`before-cleanup-${i}.md`), `${open.url()}\n\n\`\`\`yaml\n${tree}\n\`\`\`\n`)
      }
    for (const open of context.pages()) await deleteAccountOn(open)
    await deleteAccountOn(page)
    for (const other of opened) {
      for (const open of other.pages()) await deleteAccountOn(open)
      opened.delete(other)
    }
    for (const [id, how] of remembered) await deleteAfterwards(browser, id, how)
    remembered.clear()
  })
}

// Accounts still there though a window of theirs has closed (another window had them) or could not reach the server:
// id → where, and the sign-in. After the test a fresh window deletes them; the last one of theirs may be offline.
const remembered = new Map()
async function remember(page, id) {
  const token = await within(5000, page.evaluate(() => window.localStorage.getItem('Meteor.loginToken')).catch(() => null))
  if (token) remembered.set(id, { origin: new URL(page.url()).origin, token })
}

/** Sign in once more as an account remembered above, and delete it. Never throws; an account that stays is named. */
async function deleteAfterwards(browser, id, { origin, token }) {
  let context, result = null, why = 'the page did not answer'
  try {
    context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(`${origin}/login?probe=1`, { timeout: 20000 })
    await page.waitForFunction(() => window.Meteor?.loginWithToken && window.Meteor.status().connected, null, { timeout: 20000 })
    // (refused also when the account went meanwhile in a way this page never saw)
    const refused = await within(20000, page.evaluate((resume) => new Promise(done => { window.Meteor.loginWithToken(resume, (error) => done(error ? error.reason || error.message : '')) }), token), 'no answer in 20 s')
    if (refused) why = `already deleted, or left behind: no new sign-in (${refused})`
    else result = await deleteAccountOn(page)
  } catch (error) { why = String(error.message).split('\n')[0].slice(0, 120) }
  if (!result?.deleted && !GONE.test(result?.kept)) console.log(`clean-up: account ${id} not deleted after the test: ${result?.kept ?? why}`)
  await context?.close().catch(() => null)
}

/** Delete the disposable account signed in on `page`, if there is one; its answer (null: none). Never throws. */
export async function deleteAccountOn(page) {
  if (page.isClosed() || cleaned.has(page)) return null
  cleaned.add(page)
  // who it is, asked first and not waited for (the 45 s are for both): an account that stays is named
  const who = userOn(page)
  let result = await within(45000, askedOfThePage(page, () => page.evaluate(inBrowser(removeAccount))).catch(async (error) => {
    const id = await who
    return id ? { id, deleted: false, kept: `the page ended while it was asked (${firstLine(error)})` } : null
  }), { id: null, deleted: false, kept: 'the page gave no answer in 45 s' })
  if (result) result.id ??= await who
  else {
    // somebody was signed in, and nobody was any more when the page was asked: it loaded itself again as the team went,
    // whose sign-on had signed them in (the account stays then), or users.delete went through and only its answer was lost
    const id = await who
    if (id && !deletedHere.has(id)) result = { id, deleted: false, kept: SIGNED_OUT }
  }
  if (result?.id === null) console.log(`clean-up: ${page.url()}: ${result.kept}, an account may be left behind`)
  else if (/offline|no answer|the page ended/.test(result?.kept)) await remember(page, result.id)
  // (one remembered is tried again after the test, and named then; one that is not disposable is kept on purpose)
  if (result?.id && !result.deleted && !remembered.has(result.id) && !GONE.test(result.kept) && result.kept !== 'not disposable') console.log(result.kept === SIGNED_OUT ? `clean-up: account ${result.id}: ${SIGNED_OUT}` : `clean-up: account ${result.id} left behind: ${result.kept}`)
  if (result?.deleted) deletedHere.add(result.id)
  if (result?.deleted || GONE.test(result?.kept)) remembered.delete(result.id)
  if (result && process.env.SLATEBOX_CLEANUP_LOG) appendFileSync(process.env.SLATEBOX_CLEANUP_LOG, JSON.stringify(result) + '\n')
  return result
}

const GONE = /already deleted/
const SIGNED_OUT = 'signed out before users.delete answered, may be left behind'
// the accounts these clean-ups deleted: another page that had one has nothing left to say of it
const deletedHere = new Set()

// Pages on their way out: two that close at the same moment do not keep the account for each other.
const leaving = new WeakSet()

/** Who is signed in on `page`: null for nobody, for a page that is not the app, and for one that does not answer in 3 s. */
async function userOn(page) {
  if (page.isClosed()) return null
  return within(3000, page.evaluate(() => window.Meteor?.userId?.() ?? null).catch(() => null))
}

/** As a page closes: delete its disposable account, unless another open window is signed in with it. */
async function deleteAsItCloses(page) {
  const id = cleaned.has(page) ? null : await userOn(page)
  if (id) {
    const contexts = new Set([...(page.context().browser()?.contexts() ?? []), page.context(), ...opened])
    const others = [...contexts].flatMap(context => context.pages()).filter(other => other !== page && !leaving.has(other))
    if ((await Promise.all(others.map(userOn))).includes(id)) {
      await remember(page, id)
      return { id, deleted: false, kept: 'another window is signed in with it' }
    }
  }
  return deleteAccountOn(page)
}

/** The page's script: find the signed-in account, and remove it only when it is disposable. */
export function inBrowser(remove) {
  return `(${async (removeFn) => {
    const meteor = window.Meteor
    if (!meteor?.userId?.()) return null
    const id = meteor.userId()
    const pause = () => new Promise(resolve => { setTimeout(resolve, 100) })
    // An offline tab's question waits for a connection that may never come, and the walk with it: 5 s offline is the
    // end of it. A connected page has 20 s for each answer (a busy server deletes slowly, and the account must go).
    const offline = () => window.navigator?.onLine === false || meteor.status?.().connected === false
    for (let i = 0; i < 50 && offline(); i++) await pause()
    if (offline()) return { id, deleted: false, kept: 'offline for 5 s' }
    const ask = (name, ...args) => new Promise((resolve, reject) => {
      let over = false
      meteor.callAsync(name, ...args).then(resolve, reject).finally(() => { over = true })
      ;(async () => {
        for (let i = 0, away = 0; i < 200 && !over; i++) {
          await pause()
          away = offline() ? away + 1 : 0
          if (away >= 50) return reject({ error: 'offline for 5 s' })
        }
        reject({ error: 'no answer in 20 s' })
      })()
    })
    // The account's own fields (isAnonymous, emails) arrive with the 'me' publication.
    // (onReady can come before subscribe has given the handle back: a page that has 'me' already)
    let me
    await new Promise(resolve => {
      me = meteor.subscribe('me', { onReady: resolve, onStop: resolve })
      setTimeout(resolve, 5000)
    })
    // The address comes with the sign-in itself: on a page just opened, 'me' can be ready before it, and an account with
    // no address yet looks like a person's ('not disposable', left behind: 2026-12-18). 5 s at most, then it is kept.
    const known = (user) => user?.isAnonymous === true || Boolean(user?.emails?.length)
    for (let i = 0; i < 50 && (meteor.loggingIn?.() || (meteor.user?.() && !known(meteor.user()))); i++) await pause()
    const user = meteor.user?.()
    me?.stop()
    if (!user) return { id, deleted: false, kept: 'no account (already deleted)' }
    const address = user?.emails?.[0]?.address || ''
    if (user?.isAnonymous !== true && !/\.invalid$/i.test(address)) return { id, deleted: false, kept: 'not disposable' }
    // its team has just gone or changed: the page loads itself again within moments (InitSubscriptions.jsx), which ends
    // this script, and it is asked once more on the new page (askedOfThePage). Asked at once, users.delete went through and
    // that load took its answer (2026-12-24: five accounts named as maybe left). A page that stays goes on after 3 s.
    const settled = () => new Promise(resolve => { setTimeout(resolve, 3000) })
    return { id, ...(await removeFn(ask, settled)) }
  }})(${remove})`
}

/**
 * Remove the signed-in account through `call(method, ...args)` (Meteor.callAsync). Deleted only when users.delete
 * answers true (or, on a server from before 1225, when organizations.delete removed the account with its team: teams.mine
 * then refuses with not-signed-in). On false, each team goes first and users.delete is asked
 * again, once the page has `settled` after the change of team. Runs in the page (inBrowser), so it uses nothing from this
 * module. Never throws.
 * @returns {Promise<{ deleted: boolean, via?: string, kept?: string, steps: string[] }>}
 */
export async function removeAccount(call, settled = async () => {}) {
  const steps = []
  const answer = (promise) => promise.then((value) => ({ value }), (error) => ({ error: error?.error || error?.reason || error?.message || String(error) }))
  const signedOut = async () => (await answer(call('teams.mine'))).error === 'not-signed-in'
  // each pass deletes one team at most; a disposable account is in a few at most (MAX_TEAMS is 25)
  for (let pass = 0; pass < 30; pass++) {
    const asked = await answer(call('users.delete'))
    if (asked.error) { steps.push(`users.delete refused: ${asked.error}`); return { deleted: false, kept: `users.delete refused: ${asked.error}`, steps } }
    if (asked.value === true) { steps.push('users.delete: true'); return { deleted: true, via: 'users.delete', steps } }
    steps.push(`users.delete: ${JSON.stringify(asked.value)}`)
    const mine = await answer(call('teams.mine'))
    const teams = mine.value?.teams || []
    if (!teams.length) return { deleted: false, kept: `users.delete answered ${JSON.stringify(asked.value)} with no team to leave`, steps }
    const owned = teams.find((team) => team.owner)
    if (!owned) {
      const team = teams[0]
      const left = await answer(call('teams.leave', team.orgId))
      steps.push(`teams.leave ${team.orgId}: ${left.error || 'left'}`)
      if (left.error) return { deleted: false, kept: `still a member of ${team.orgId}: ${left.error}`, steps }
      await settled()
      continue
    }
    if (!owned.current) {
      const switched = await answer(call('teams.switch', owned.orgId))
      steps.push(`teams.switch ${owned.orgId}: ${switched.error || 'current'}`)
      if (switched.error) return { deleted: false, kept: `owns ${owned.orgId}, not switched to it: ${switched.error}`, steps }
      await settled()
    }
    // (a server from before this name does not know it)
    let gone = await answer(call('organizations.deleteTeam', owned.orgId))
    if (gone.error === 404) gone = await answer(call('organizations.delete'))
    steps.push(`organizations.deleteTeam ${owned.orgId}: ${gone.error || JSON.stringify(gone.value)}`)
    if (gone.error || gone.value?.success !== true) return { deleted: false, kept: `owns ${owned.orgId}: ${gone.error || gone.value?.reason || 'not deleted'}`, steps }
    // the team only (the owner is in other teams too): ask again; otherwise the account went with it
    if (!gone.value.teamOnly && await signedOut()) return { deleted: true, via: 'organizations.delete', steps }
    await settled()
  }
  return { deleted: false, kept: 'still in a team after 30 passes', steps }
}

function patchBrowser(browser) {
  if (browser.__disposable) return
  browser.__disposable = true
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (...args) => patchContext(await newContext(...args))
  const newPage = browser.newPage.bind(browser)
  browser.newPage = async (...args) => {
    const page = await newPage(...args)
    patchContext(page.context())
    return patchPage(page)
  }
}

function patchContext(context) {
  if (context.__disposable) return context
  context.__disposable = true
  opened.add(context)
  context.on('close', () => opened.delete(context))
  const close = context.close.bind(context)
  context.close = async (...args) => {
    const pages = context.pages()
    for (const page of pages) leaving.add(page)
    for (const page of pages) await deleteAsItCloses(page)
    return close(...args)
  }
  const newPage = context.newPage.bind(context)
  context.newPage = async () => patchPage(await newPage())
  return context
}

function patchPage(page) {
  if (page.__disposable) return page
  page.__disposable = true
  const close = page.close.bind(page)
  page.close = async (...args) => {
    leaving.add(page)
    await deleteAsItCloses(page)
    return close(...args)
  }
  return page
}
