// A private slate's name painted at once on its own person's device (2026-12-19): what is kept there and when it goes
// (imports/api/common/own-slate-names.mjs), and the page that reads it, the same for every address the server may not
// name (server/first-load/own-name-shell.mjs). scripts/own-name.spec.mjs does the same with the app and a real browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { NAME_CHARS, NAME_DAYS, NAME_LIMIT, OWN_NAMES_KEY, dropPaintedName, ownSlateNames, quietPaintedName, settlePaintedName } from '../web/app/imports/api/common/own-slate-names.mjs'
import { RECENT_LIMIT, memoryBackend, offlineSlates } from '../web/app/imports/api/common/offline-slates.mjs'
import { SIGNED_OUT_KEY, clearSession, signOutAndLeave } from '../web/app/imports/api/common/sign-out.mjs'
import { STILL_KEY } from '../web/app/imports/api/common/still-you.mjs'
import { serverShellHeader } from '../web/app/imports/api/client/shell-header.mjs'
import { OWN_NAME_ID, OWN_NAME_LINE, ownNameHtml } from '../web/app/server/first-load/own-name-shell.mjs'
import { BOOT_PATHS, CANVAS_PAGE_BUDGET, OWN_BOARD_BUDGET, SERVER_PAGES, overBudget } from './boot-tbt-budget.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const DAY = 24 * 60 * 60 * 1000
const opened = []
test.after(() => { for (const dom of opened) dom.window.close() })

/** A browser's storage; `fail`: setItem throws (full, or blocked). */
function storageOf(values = {}) {
  const map = new Map(Object.entries(values))
  return {
    fail: false, map,
    get length() { return map.size },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem(key, value) { if (this.fail) throw new Error('QuotaExceededError'); map.set(key, String(value)) },
    removeItem: (key) => { map.delete(key) },
  }
}
const signedIn = (userId = 'ada') => ({ 'Meteor.loginToken': 'token', 'Meteor.userId': userId })
const kept = (storage) => JSON.parse(storage.getItem(OWN_NAMES_KEY) || 'null')
const keysOf = (storage) => kept(storage)?.slates.map((entry) => entry.key) ?? []
function names({ values = signedIn(), enabled = true } = {}) {
  const storage = storageOf(values)
  const clock = { at: Date.now() }
  return { storage, clock, names: ownSlateNames({ storage: () => storage, enabled: () => enabled, now: () => clock.at }) }
}
const options = (name, more = {}) => ({ name, isPrivate: true, ...more })

/** The page as a browser gets it: the app's root, the splash, then what the server appends. */
function open(values = {}, { address = '/canvas/board1', html = ownNameHtml({}), before = null } = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body><div id="react-target"></div><div id="sb-boot" role="status"><p>Opening your slate…</p></div>${html}</body></html>`, {
    url: new URL(address, 'https://app.example').href,
    runScripts: 'dangerously',
    beforeParse(win) {
      for (const [key, value] of Object.entries(values)) win.localStorage.setItem(key, value)
      before?.(win)
    },
  })
  opened.push(dom)
  const doc = dom.window.document
  return { win: dom.window, doc, shell: () => doc.getElementById('sb-canvas'), title: () => doc.querySelector('#sb-canvas h1')?.textContent ?? null, boot: () => doc.getElementById('sb-boot').style.display !== 'none' }
}
const record = (slates, userId = 'ada') => JSON.stringify({ userId, slates })
const entry = (more = {}) => ({ key: 'board1', name: 'Q3 hiring plan', visibility: 'private', at: Date.now(), ...more })
const withName = (more = {}, userId = 'ada') => ({ ...signedIn(), [OWN_NAMES_KEY]: record([entry(more)], userId) })

// ---------- What is kept ----------

test('a slate kept on this device for its signed-in person keeps its name; nothing but the name and who may see it', async () => {
  const { storage, names: own, clock } = names()
  const slates = offlineSlates({ backend: memoryBackend(), names: own, now: () => clock.at })
  const slate = { options: options('  Q3 hiring\n plan ', { description: 'secret words' }), nodes: [{ options: { id: 'n', text: 'secret note' } }] }
  assert.equal(await slates.remember({ key: 'board1', userId: 'ada', slate, access: 'edit', named: true }), true)
  assert.deepEqual(kept(storage), { userId: 'ada', slates: [{ key: 'board1', name: 'Q3 hiring plan', visibility: 'private', at: clock.at }] })
  assert.doesNotMatch(storage.getItem(OWN_NAMES_KEY), /secret|token/)
  // a save under a new name is the name
  await slates.saved({ key: 'board1', userId: 'ada', slate: { options: { name: 'Q4 hiring plan' }, nodes: [] }, at: clock.at })
  assert.equal(kept(storage).slates[0].name, 'Q4 hiring plan')
  assert.equal(kept(storage).slates[0].visibility, 'private')
  // the copies go: so do the names
  await slates.forgetAll()
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
})

test('a name is never kept for a slate whose copy is not: a guest\'s, or a copy the browser refused', async () => {
  const { storage, names: own } = names()
  const slate = { options: options('Plan'), nodes: [] }
  await offlineSlates({ backend: memoryBackend(), names: own }).remember({ key: 'board1', userId: 'ada', slate, access: 'edit' })
  assert.equal(storage.getItem(OWN_NAMES_KEY), null, 'not named: a guest\'s')
  const full = { ...memoryBackend(), put: async () => { throw new Error('QuotaExceededError') } }
  await assert.rejects(offlineSlates({ backend: full, names: own }).remember({ key: 'board1', userId: 'ada', slate, access: 'edit', named: true }))
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  // the canvas says who is a guest, and only a slate that is kept (keepsOffline) gets that far
  const canvas = read('imports/api/client/offlineCanvas.js')
  assert.match(canvas, /if \(!keepsOffline\([^\n]*\)\) return Promise\.resolve\(false\)\n\s+return quietly\(deviceSlates\.remember\(\{[^\n]*named: Meteor\.user\(\)\?\.isAnonymous === false \}\)\)/)
})

test('at most 12 slates, the newest first, and as a copy goes its name goes', async () => {
  const { storage, names: own, clock } = names()
  assert.equal(NAME_LIMIT, 12)
  assert.equal(NAME_LIMIT, RECENT_LIMIT)
  for (let i = 0; i < 15; i += 1) { clock.at += 1; own.put({ key: `k${i}`, userId: 'ada', options: options(`Board ${i}`) }) }
  assert.deepEqual(keysOf(storage), Array.from({ length: 12 }, (_, i) => `k${14 - i}`))
  own.put({ key: 'k5', userId: 'ada', options: options('Board 5') })
  assert.equal(keysOf(storage)[0], 'k5')
  assert.equal(keysOf(storage).length, 12)
  own.clear()
  const slates = offlineSlates({ backend: memoryBackend(), names: own, now: () => clock.at })
  for (let i = 0; i < 14; i += 1) { clock.at += 1; await slates.remember({ key: `k${i}`, userId: 'ada', slate: { options: options(`Board ${i}`) }, access: 'edit', named: true }) } // eslint-disable-line no-await-in-loop
  assert.deepEqual(new Set(keysOf(storage)), new Set((await slates.recent('ada')).map((one) => one.key)))
  // k2 was opened first and saved last, so k3's copy is the next to go: k3's name goes with it
  clock.at += 1
  await slates.saved({ key: 'k2', userId: 'ada', slate: { options: { name: 'Board 2' } }, at: clock.at })
  clock.at += 1
  await slates.remember({ key: 'k14', userId: 'ada', slate: { options: options('Board 14') }, access: 'edit', named: true })
  const copies = (await slates.recent('ada')).map((one) => one.key)
  assert.ok(!copies.includes('k3'))
  assert.deepEqual(keysOf(storage).filter((key) => !copies.includes(key)), [])
})

test('30 days, and it is neither kept nor painted', () => {
  assert.equal(NAME_DAYS, 30)
  const { storage, names: own, clock } = names()
  own.put({ key: 'old', userId: 'ada', options: options('Old') })
  clock.at += 30 * DAY
  own.put({ key: 'new', userId: 'ada', options: options('New') })
  assert.deepEqual(keysOf(storage), ['new'])
  assert.equal(open(withName({ at: Date.now() - 29 * DAY })).title(), 'Q3 hiring plan')
  const late = open(withName({ at: Date.now() - 30 * DAY - 1000 }))
  assert.equal(late.shell(), null)
  assert.equal(late.boot(), true)
})

test('a clock that was ahead and is right again leaves no name for years', () => {
  const { storage, names: own, clock } = names()
  const right = clock.at
  clock.at = right + 400 * DAY
  own.put({ key: 'ahead', userId: 'ada', options: options('Ahead') })
  clock.at = right
  own.put({ key: 'board1', userId: 'ada', options: options('Plan') })
  assert.deepEqual(keysOf(storage), ['board1'])
  assert.equal(open(withName({ at: Date.now() + 400 * DAY })).shell(), null)
  assert.equal(open(withName({ at: 'soon' })).shell(), null)
  // an hour off, as computers are
  assert.equal(open(withName({ at: Date.now() + 60 * 60 * 1000 })).title(), 'Q3 hiring plan')
})

test('it is written only while that person is signed in here: not after a sign-out, not for who was here before', () => {
  for (const values of [{}, { 'Meteor.userId': 'ada' }, signedIn('bob')]) {
    const { storage, names: own } = names({ values })
    assert.equal(own.put({ key: 'board1', userId: 'ada', options: options('Plan') }), false)
    assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  }
  // a save that ends after the sign-out puts nothing back
  const { storage, names: own } = names()
  own.put({ key: 'board1', userId: 'ada', options: options('Plan') })
  clearSession(storage)
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  assert.equal(own.update({ key: 'board1', userId: 'ada', options: options('Plan 2') }), false)
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
})

test('where offline copies are off nothing is kept, what was kept goes, and the page carries nothing', () => {
  const { storage, names: own } = names({ values: withName(), enabled: false })
  assert.equal(own.put({ key: 'board2', userId: 'ada', options: options('Plan') }), false)
  assert.equal(own.update({ key: 'board1', userId: 'ada', options: options('Plan') }), false)
  own.keepOnlyFor('ada')
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  assert.equal(ownNameHtml({ public: { offline: false } }), '')
  const device = read('imports/api/client/offlineDevice.js')
  assert.match(device, /export function registerOffline\(\) \{\n\s+if \(!offlineOn\(\)\) ownNames\.clear\(\)/)
  assert.match(device, /enabled: \(\) => offlineOn\(\) && hasIndexedDB\(\)/)
})

test('storage full, blocked or damaged: no name and no error, and an old name is not left behind', () => {
  const { storage, names: own } = names()
  own.put({ key: 'board1', userId: 'ada', options: options('Plan') })
  storage.fail = true
  assert.equal(own.update({ key: 'board1', userId: 'ada', options: options('Renamed') }), false)
  assert.equal(storage.getItem(OWN_NAMES_KEY), null, 'the old name could not be replaced, so it goes')
  const blocked = ownSlateNames({ storage: () => { throw new Error('SecurityError') } })
  assert.equal(blocked.put({ key: 'board1', userId: 'ada', options: options('Plan') }), false)
  for (const call of [() => blocked.clear(), () => blocked.drop('board1'), () => blocked.keepOnlyFor('ada')]) assert.doesNotThrow(call)
  for (const damaged of ['{', 'null', '[]', '"x"', '42', '{"userId":"ada"}', '{"userId":"ada","slates":{"length":1}}', '{"userId":"ada","slates":[null,7,{"key":"board1"},{"key":"board1","name":{"a":1},"at":1}]}']) {
    const page = open({ ...signedIn(), [OWN_NAMES_KEY]: damaged })
    assert.equal(page.shell(), null, damaged)
    assert.equal(page.boot(), true, damaged)
    const again = names({ values: { ...signedIn(), [OWN_NAMES_KEY]: damaged } })
    assert.equal(again.names.put({ key: 'board2', userId: 'ada', options: options('Plan') }), true, damaged)
    assert.deepEqual(keysOf(again.storage), ['board2'], damaged)
  }
  const page = open({}, { before: (win) => Object.defineProperty(win, 'localStorage', { get() { throw new Error('SecurityError') } }) })
  assert.equal(page.shell(), null)
  assert.equal(page.boot(), true)
})

// ---------- When it goes ----------

test('signing out, in any of its ways, takes the names with the session', async () => {
  const storage = storageOf({ ...withName(), 'mui-mode': 'dark' })
  await signOutAndLeave({ logout: async () => {}, logoutHere: async () => {}, storage, leave: () => {} })
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  assert.equal(storage.getItem('mui-mode'), 'dark')
  // "forget this device" and every logout the browser is told of: another tab's, the server's, a quiet one
  const device = read('imports/api/client/offlineDevice.js')
  assert.match(device, /export function forgetNames\(\) \{\n\s+ownNames\.clear\(\)\n\s+dropPaintedName\(\)\n\}/)
  assert.match(device, /export async function forgetDevice\(\) \{\n\s+forgetNames\(\)/)
  const signOut = read('imports/api/client/signOut.js')
  // the menu's Sign out takes the names first, and asks the server for nothing when there is no connection (it would wait for one)
  const own = signOut.slice(signOut.indexOf('export async function signOut()'))
  assert.match(own, /!Meteor\.status\(\)\.connected && \{ timeoutMs: 0 \}/)
  assert.ok(own.indexOf('forgetNames()') > 0 && own.indexOf('forgetNames()') < own.indexOf('await '))
  assert.match(own, /if \(Meteor\.status\(\)\.connected\) \{[\s\S]{0,160}Promise\.race\(\[Meteor\.callAsync\('sso\.signOutUrl'\), late\]\)/)
  const onLogout = signOut.slice(signOut.indexOf('Accounts.onLogout('))
  assert.ok(onLogout.indexOf('forgetNames()') > 0 && onLogout.indexOf('forgetNames()') < onLogout.indexOf('afterLogout('), 'before what depends on who it was')
})

test('someone else signs in: the last person\'s names go; the same person\'s stay', () => {
  const { storage, names: own } = names({ values: withName() })
  own.keepOnlyFor('ada')
  assert.deepEqual(keysOf(storage), ['board1'])
  own.keepOnlyFor('bob')
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  assert.match(read('imports/api/client/signOut.js'), /Accounts\.onLogin\(\(\) => ownNames\.keepOnlyFor\(Meteor\.userId\(\)\)\)/)
  // and bob never adds his to hers
  const next = names({ values: { ...withName(), ...signedIn('bob') } })
  next.names.put({ key: 'his', userId: 'bob', options: options('His') })
  assert.deepEqual(kept(next.storage), { userId: 'bob', slates: [{ key: 'his', name: 'His', visibility: 'private', at: next.clock.at }] })
})

test('the server refuses or deletes the slate: its name goes, from the device and the page; the others stay', () => {
  const { storage, names: own } = names({ values: { ...signedIn(), [OWN_NAMES_KEY]: record([entry(), entry({ key: 'board2' })]) } })
  own.drop('board1')
  assert.deepEqual(keysOf(storage), ['board2'])
  // a save that was on its way does not bring it back
  assert.equal(own.update({ key: 'board1', userId: 'ada', options: options('Plan') }), false)
  assert.deepEqual(keysOf(storage), ['board2'])
  own.drop('board2')
  assert.equal(storage.getItem(OWN_NAMES_KEY), null)
  const page = open(withName())
  dropPaintedName(page.doc)
  assert.equal(page.shell(), null)
  assert.equal(page.boot(), true, 'the splash shows again')
  // the canvas asks before it does anything else with the answer, when it is refused, and when access goes while it is open
  const canvas = read('imports/ui/pages/Canvas.jsx')
  const prep = canvas.slice(canvas.indexOf('async function prep()'), canvas.indexOf('} // prep'))
  assert.ok(prep.indexOf('settleName(id, getSlate)') > 0 && prep.indexOf('settleName(id, getSlate)') < prep.indexOf('sendKept(id'))
  assert.match(canvas, /if \(refused\) settleName\(id, null\)/)
  assert.match(canvas, /async function leaveWithoutAccess\(\) \{\n\s+settleName\(id, null\)/)
  assert.match(read('imports/api/client/offlineCanvas.js'), /if \(answer\?\.accessLevel && answer\.slateBase\) settlePaintedName\(key, answer\.slateBase\.options\)\n\s+else forgetOwnName\(key\)/)
  // and the app's own ways to delete
  for (const file of ['CanvasToolbar', 'SlateMenu', 'DisplaySlates']) {
    const source = read(`imports/ui/components/${file}.jsx`)
    const at = source.indexOf('CONSTANTS.methods.slates.remove')
    assert.match(source.slice(at, at + 400), /forgetOwnName\(/, file)
  }
})

test('renamed elsewhere: the painted name is the new one as soon as the server answers', () => {
  const page = open(withName())
  settlePaintedName('board1', { name: 'Q3 <b>hiring</b>', isUnlisted: true }, page.doc)
  assert.equal(page.title(), 'Q3 <b>hiring</b>')
  assert.equal(page.doc.querySelector('#sb-canvas h1 b'), null)
  assert.deepEqual(serverShellHeader('/canvas/board1', { doc: page.doc }), { name: 'Q3 <b>hiring</b>', privacy: { isPrivate: false, isUnlisted: true, isPublic: false } })
  // the server's own shell is never touched
  const server = open({}, { html: '<main id="sb-canvas" data-share="board1" data-name="Public"><h1>Public</h1></main>' })
  settlePaintedName('board1', { name: 'Other' }, server.doc)
  quietPaintedName(server.doc)
  dropPaintedName(server.doc)
  assert.equal(server.title(), 'Public')
  assert.equal(server.shell().hasAttribute('aria-hidden'), false)
})

// ---------- The page ----------

test('the page is one constant: no address, no slate, no person in it, and the server asks nothing to make it', () => {
  const html = ownNameHtml({ public: {} })
  assert.equal(ownNameHtml({ public: { baseUrl: 'x' } }), html)
  assert.equal(ownNameHtml(undefined), html)
  assert.equal(ownNameHtml.length, 1)
  // inert until its own script finds a name: the title is empty
  assert.match(html, new RegExp(`^<template id="${OWN_NAME_ID}">`))
  assert.match(html, /<h1 id="sb-canvas-title"><\/h1>/)
  assert.doesNotMatch(read('server/first-load/own-name-shell.mjs'), /Slates|findOne|await|request/)
  // every address it may not name, whatever the reason, in one place; a named page never has it
  const startup = read('server/startup.js')
  assert.equal(startup.split('ownNameHtml(').length - 1, 1)
  assert.match(startup, /\} else if \(onCanvas\) \{\n(\s+\/\/[^\n]*\n)+\s+sink\.appendToBody\(ownNameHtml\(Meteor\.settings\)\)\n\s+\}/)
})

test('its own person sees the name at once, as text, with one page for the eye and for a screen reader', () => {
  const name = '<img src=x onerror=alert(1)> & "Q3"'
  const page = open(withName({ name }))
  assert.equal(page.title(), name)
  assert.equal(page.doc.querySelector('img'), null)
  assert.equal(page.shell().getAttribute('data-name'), name)
  assert.equal(page.boot(), false, 'the splash under it says nothing')
  assert.ok(page.shell().textContent.includes(OWN_NAME_LINE))
  assert.equal(page.shell().querySelectorAll('[role=status],[aria-live]').length, 0, 'the app\'s own loading mark says it')
  assert.equal(page.doc.querySelectorAll('h1').length, 1)
  // once the app's header names the slate, the header does
  quietPaintedName(page.doc)
  assert.equal(page.shell().getAttribute('aria-hidden'), 'true')
  assert.match(read('imports/ui/components/CanvasToolbar.jsx'), /useLayoutEffect\(\(\) => \{ quietPaintedName\(\) \}, \[\]\)/)
  // the header shows the same name and line from its first frame (nothing moves), and the hand-off is the server shell's
  assert.deepEqual(serverShellHeader('/canvas/board1', { doc: page.doc }), { name, privacy: { isPrivate: true, isUnlisted: false, isPublic: false } })
  assert.ok(SERVER_PAGES.includes(page.shell().id))
  assert.match(page.doc.querySelector('body > style').textContent, /html\.sb-drawn #sb-canvas\{display:none\}/)
  assert.equal(open({ ...withName(), 'mui-mode': 'dark' }).shell().className, 'sb-dark')
  assert.equal(open(withName(), { address: '/canvas/board1/note7' }).title(), 'Q3 hiring plan')
})

test('nobody else sees it: signed out, another person, an expired session, another address, a frame, an embed', () => {
  const cases = {
    'no session': [{ [OWN_NAMES_KEY]: record([entry()]) }],
    'no token': [{ ...withName(), 'Meteor.loginToken': '' }],
    'another person': [{ ...withName(), 'Meteor.userId': 'bob' }],
    'signed out here': [{ ...withName(), [SIGNED_OUT_KEY]: '1' }],
    'an expired session': [{ ...withName(), 'Meteor.loginTokenExpires': new Date(Date.now() - 1000).toString() }],
    'another slate': [withName(), { address: '/canvas/board2' }],
    'the new page': [withName({ key: 'new' }), { address: '/canvas/new' }],
    'an embed': [withName(), { address: '/canvas/board1/n/embed' }],
    'embedded by a parameter': [withName(), { address: '/canvas/board1?isEmbedded=true' }],
    'the page kept for offline use, at My slates': [withName(), { address: '/' }],
    'nothing kept': [signedIn()],
    'a class account, asked about': [{ ...withName(), [STILL_KEY]: JSON.stringify({ id: 'ada', name: 'Ada', asks: true, at: Date.now() }) }],
    'a class account nobody asks about, as far as this browser knows': [{ ...withName(), [STILL_KEY]: JSON.stringify({ id: 'ada', name: 'Ada', asks: false, at: Date.now() }) }],
  }
  for (const [label, args] of Object.entries(cases)) {
    const page = open(...args)
    assert.equal(page.shell(), null, label)
    assert.equal(page.boot(), true, label)
    assert.doesNotMatch(page.doc.body.textContent.replace(/<script[\s\S]*/, ''), /Q3 hiring plan/, label)
  }
  assert.equal(open({ ...withName(), 'Meteor.loginTokenExpires': new Date(Date.now() + DAY).toString() }).title(), 'Q3 hiring plan')
  assert.match(ownNameHtml({}), /w\.self!==w\.top/)
})

test('another tab signs out, or someone else signs in there, before the app here runs: the name goes at once', () => {
  const tell = (page, key, newValue = null) => page.win.dispatchEvent(new page.win.StorageEvent('storage', { key, newValue }))
  for (const change of [
    (page) => { page.win.localStorage.removeItem('Meteor.loginToken'); tell(page, 'Meteor.loginToken') },
    (page) => { page.win.localStorage.setItem('Meteor.userId', 'bob'); tell(page, 'Meteor.userId', 'bob') },
    (page) => { page.win.localStorage.removeItem(OWN_NAMES_KEY); tell(page, OWN_NAMES_KEY) },
    (page) => { page.win.localStorage.clear(); tell(page, null) },
  ]) {
    const page = open(withName())
    assert.equal(page.title(), 'Q3 hiring plan')
    tell(page, 'mui-mode', 'dark')
    assert.equal(page.title(), 'Q3 hiring plan', 'nothing to do with it')
    change(page)
    assert.equal(page.shell(), null)
    assert.equal(page.boot(), true)
  }
})

test('what the app writes is what the page reads: the key, the length, the age, the person', () => {
  const { storage, names: own } = names()
  own.put({ key: 'board1', userId: 'ada', options: options('x'.repeat(500)) })
  const page = open(Object.fromEntries(storage.map))
  assert.equal(page.title(), 'x'.repeat(NAME_CHARS))
})

test('the service worker\'s kept page holds no name: it keeps what the server sent, and never this record', () => {
  const worker = read('public/sw.js')
  assert.doesNotMatch(worker, /own-names|localStorage/)
  // offline, the same page at another slate's address names nothing of the first
  const page = open(withName(), { address: '/canvas/board9' })
  assert.equal(page.shell(), null)
})

test('the boot budget has a row for it: the server\'s other words\' time, and a layout shift where it was measured', () => {
  assert.ok(OWN_BOARD_BUDGET.lcpMs <= 600)
  assert.ok(OWN_BOARD_BUDGET.cls <= 0.005)
  assert.equal(OWN_BOARD_BUDGET.tbtMs, CANVAS_PAGE_BUDGET.tbtMs)
  assert.ok(overBudget({ tbtMs: 100, cls: 0, lcpMs: 1900 }, OWN_BOARD_BUDGET).length, 'the app\'s own paint of the name fails it')
  assert.ok(!BOOT_PATHS.some((path) => /canvas/.test(path)), 'it makes an account, so only when asked for (--private)')
  assert.match(readFileSync(new URL('./boot-tbt-budget.mjs', import.meta.url), 'utf8'), /if \(ownBoard\) failed \+= await ownBoardRow\(browser, origin\)/)
})
