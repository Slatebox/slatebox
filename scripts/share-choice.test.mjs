// The Share window never lets a picked level, a typed password or an end date go without a word: Done applies it and then
// closes; Esc, a click outside and another part of the window stay and say so. What it shows is what is stored. The
// window's own components, React and MUI under jsdom, with the server's answers played here.
// Run: node --import ./scripts/one-engine.mjs --test scripts/share-choice.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'
import { CHOICE_WORDS, applyWords, leaveStep, openChoice, storedLinkWords } from '../web/app/imports/api/common/share-choice.mjs'

const STUB = 'share-window-stub:'
const QUIET = { PublishStatus: 1, ClassroomPostButton: 1 }
const SOURCES = {
  meteor: `const h = () => globalThis.__paySheetTest
export const Meteor = { get settings() { return h().settings }, userId: () => h().userId(), user: () => h().user(), status: () => ({ connected: h().connected() }),
  subscribe: (n) => ({ ready: () => h().ready(n), stop() {} }), callAsync: (n, a) => h().call(n, a), isClient: true, isServer: false, startup: (f) => f() }`,
  models: `const rows = (n) => globalThis.__paySheetTest.rows[n] ?? []
const fits = (q) => (row) => Object.entries(q ?? {}).every(([k, v]) => (v && typeof v === 'object' ? v.$in?.includes(row[k]) : v === undefined || row[k] === v))
const all = (n) => ({ find: (q) => ({ fetch: () => rows(n).filter(fits(q)) }), findOne: (q) => rows(n).find(fits(q)) })
export const Permissions = all('permissions'), SlateAccess = all('access'), Slates = all('slates'), Organizations = all('organizations')`,
  router: "import React from 'react'; export const Link = ({ to, children }) => React.createElement('a', { href: to }, children); export const useLocation = () => ({ search: '' }); export const useNavigate = () => () => {}",
  nudge: 'export const markShareAttempt = () => {}',
  phone: 'export default () => false',
  quiet: 'export default () => null',
}
const stubOf = (specifier) => {
  if (specifier === 'meteor/meteor') return 'meteor'
  if (/api\/common\/models$/.test(specifier)) return 'models'
  if (/^\.\.\/\.\.\/router$/.test(specifier)) return 'router'
  if (/\/GuestSaveNudge$/.test(specifier)) return 'nudge'
  if (/\/usePhoneView$/.test(specifier)) return 'phone'
  return QUIET[specifier.split('/').at(-1)] ? 'quiet' : null
}
registerHooks({
  resolve(specifier, context, next) {
    if ((context.parentURL || '').startsWith(STUB)) return next(`app:${specifier}`, context)
    const stub = (context.parentURL || '').includes('/web/app/imports/') || specifier === 'meteor/meteor' ? stubOf(specifier) : null
    if (stub) return { url: STUB + stub, shortCircuit: true }
    // the app's own absolute imports
    if (specifier.startsWith('/imports/')) return { url: new URL(`../web/app${specifier}`, import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
  load: (url, context, next) => (url.startsWith(STUB) ? { format: 'module', source: SOURCES[url.slice(STUB.length)], shortCircuit: true } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/canvas/s1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const world = { calls: [], watchers: new Set(), connected: true, answer: null }
const link = (permission, more = {}) => ({ _id: 's1', slateId: 's1', type: 'unlisted', userId: null, accessKey: 'key12345', slateAccessPermissionId: permission, ...more })
const set = (options, access) => { globalThis.__paySheetTest.rows = { slates: [{ _id: 's1', userId: 'ada', shareId: 'share1', options: { id: 's1', name: 'Plan', ...options } }], access, permissions: [] }; world.watchers.forEach((tell) => tell()) }
globalThis.__paySheetTest = {
  settings: { public: {} }, rows: {}, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { firstName: 'Ada' }, ...(world.team && { orgId: 'org1' }) }), connected: () => world.connected, ready: (name) => name !== world.waiting,
  watch: (tell) => { world.watchers.add(tell); return () => world.watchers.delete(tell) },
  call: async (name, input) => {
    if (name.startsWith('projects.')) { world.calls.push({ name, ...input }); return { grants: [] } }
    if (name === 'slateAccess.projectReach') return world.reach
    if (name === 'slateAccess.pictureGoes') { world.asked = (world.asked || 0) + 1; return world.pictureGoes === true }
    if (name !== 'slateAccess.configureLink' && name !== 'invites.protect') return name.endsWith('recipients') ? world.team ?? [] : null
    world.calls.push({ name, ...input })
    if (world.answer) await world.answer()
    if (name === 'invites.protect') return {}
    set({ isUnlisted: input.type === 'unlisted', isPublic: input.type === 'public' }, input.type === 'private' ? [] : [link(input.permission, { type: input.type })])
    return { accessKey: 'key12345' }
  },
}
const CONSTANTS = (await import('../web/app/imports/api/common/constants.js')).default
assert.equal(CONSTANTS.methods.slateAccess.configureLink, 'slateAccess.configureLink', "the name played above is the window's")
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { isShareDialogOpen, slatePrivacy } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: SlateSharing } = await import('../web/app/imports/ui/components/slate/SlateSharing.jsx')

let store, root
const settle = (ms = 5) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
const box = () => win.document.querySelector('[role="dialog"]')
const button = (name) => [...box().querySelectorAll('button')].find((one) => one.textContent.trim() === name && !one.hasAttribute('data-share-held-apply'))
const open = () => store.get(isShareDialogOpen)
const held = () => box().querySelector('[data-share-held]')
const press = async (element, times = 1) => { assert.ok(element, 'the button is there'); await act(async () => { for (let i = 0; i < times; i += 1) element.click() }); await settle() }
const pick = async (name) => {
  await act(async () => { box().querySelector('[role="combobox"]').dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
  await press([...win.document.querySelectorAll('[role="option"]')].find((one) => one.textContent === name))
}
const escape = async () => { await act(async () => { (box().contains(win.document.activeElement) ? win.document.activeElement : box()).dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) }); await settle() }
const outside = async () => {
  const around = win.document.querySelector('.MuiDialog-container')
  await act(async () => { around.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true })); around.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) }); await settle()
}
const type = async (selector, value) => {
  const field = box().querySelector(selector)
  await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, value); field.dispatchEvent(new win.Event('input', { bubbles: true })) })
}
/** The held window's own button, pressed after the pause that keeps a double press on Done out of it. */
const apply = async () => { await settle(650); await press(held().querySelector('[data-share-held-apply]')) }
const levels = () => world.calls.filter(({ name }) => name.endsWith('configureLink')).map(({ type, permission }) => `${type} ${permission}`)
async function show(options = { isUnlisted: true }, access = [link('EDIT')]) {
  if (root) await act(async () => root.unmount())
  set(options, access)
  store = createStore(); store.set(isShareDialogOpen, true)
  root = createRoot(win.document.getElementById('root'))
  await act(async () => root.render(React.createElement(Provider, { store }, React.createElement(SlateSharing, { slate: { shareId: 'share1', options: { id: 's1', name: 'Plan' } } }))))
  await settle()
}
beforeEach(() => { Object.assign(world, { calls: [], connected: true, answer: null, reach: null, waiting: null, team: null }) })
after(async () => { if (root) await act(async () => root.unmount()); win.close() })

test('the rule', () => {
  const stored = { visibility: 'unlisted', permission: 'EDIT' }
  assert.equal(openChoice({ choice: null, ...stored }), null)
  assert.equal(openChoice({ choice: { type: 'unlisted', permission: 'EDIT' }, ...stored }), null, 'picked back')
  const lower = openChoice({ choice: { type: 'unlisted', permission: 'READ' }, ...stored })
  assert.deepEqual(lower, { type: 'unlisted', permission: 'READ', make: false })
  const wider = openChoice({ choice: { type: 'public', permission: 'READ' }, ...stored })
  assert.equal(wider.make, true)
  assert.deepEqual([applyWords(lower), applyWords(wider), applyWords({ type: 'unlisted', make: true })], ['Apply access', 'Make public', 'Create link'])
  for (const how of ['done', 'away']) {
    assert.equal(leaveStep({ how }), 'close')
    assert.equal(leaveStep({ how, choice: lower, saving: true }), 'wait')
    assert.equal(leaveStep({ how, choice: wider }), 'hold', 'nobody is let in by leaving')
  }
  assert.deepEqual([leaveStep({ how: 'done', choice: lower }), leaveStep({ how: 'away', choice: lower }), leaveStep({ how: 'done', safety: true }), leaveStep({ how: 'away', safety: true })], ['apply', 'hold', 'apply', 'hold'])
  assert.equal(storedLinkWords({ visibility: 'unlisted', permission: 'COMMENT' }), 'Anyone with this link can comment on this slate.')
  assert.equal(storedLinkWords({ visibility: 'private', permission: 'READ' }), null)
})

for (const [from, to, name] of [['EDIT', 'READ', 'Can view'], ['READ', 'EDIT', 'Can edit'], ['COMMENT', 'READ', 'Can view']]) {
  test(`Done applies a level that was picked, ${from} to ${to}, then closes`, async () => {
    await show({ isUnlisted: true }, [link(from)])
    await pick(name)
    assert.deepEqual(levels(), [], 'picking alone changes nothing')
    await press(button('Done'))
    assert.deepEqual(levels(), [`unlisted ${to}`])
    assert.equal(open(), false)
    assert.deepEqual(store.get(slatePrivacy), { isPublic: false, isPrivate: false, isUnlisted: true })
  })
}

test('nothing picked, or picked back: every way out closes at once and changes nothing', async () => {
  for (const way of [() => press(button('Done')), escape, outside]) {
    await show(); await way()
    assert.equal(open(), false)
    await show(); await pick('Can view'); await pick('Can edit'); await way()
    assert.equal(open(), false)
  }
  assert.deepEqual(levels(), [])
})

test('Esc and a click outside stay and say so; the keyboard is on Apply access, and Esc again stays', async () => {
  for (const way of [escape, outside]) {
    await show(); await pick('Can view'); await way()
    assert.equal(open(), true)
    assert.match(held().textContent, new RegExp(CHOICE_WORDS.open))
    assert.equal(win.document.activeElement.textContent, 'Apply access')
    await escape()
    assert.equal(open(), true)
  }
  assert.deepEqual(levels(), [])
  await settle(650); await press(win.document.activeElement)
  assert.deepEqual([levels(), open()], [['unlisted READ'], false])
})

test('Discard leaves what is stored, and the next opening shows it', async () => {
  await show(); await pick('Can view'); await escape()
  await press(button('Discard'))
  assert.deepEqual([levels(), open()], [[], false])
  await act(async () => store.set(isShareDialogOpen, true)); await settle()
  assert.equal(box().querySelector('[role="combobox"]').textContent, 'Can edit')
  none(held())
})

test('while a level is only picked, the line and the link stay what is stored', async () => {
  await show(); await pick('Can view')
  assert.match(box().textContent, /Anyone with this link can edit this slate\./)
  assert.equal(box().querySelector('[aria-label="Invitation link"]').value, 'http://localhost/canvas/key12345')
  await press(button('Apply access'))
  assert.match(box().textContent, /Anyone with this link can view this slate\./)
  assert.equal(open(), true, 'its own button applies and stays, as before')
})

test('refused: the window stays and says why, and the choice is still there', async () => {
  world.answer = async () => { throw Object.assign(new Error('x'), { reason: 'Only the owner can change sharing.' }) }
  await show(); await pick('Can view'); await press(button('Done'))
  assert.equal(open(), true)
  assert.match(held().textContent, /Only the owner can change sharing\./)
  assert.match(held().textContent, new RegExp(CHOICE_WORDS.open))
  assert.equal(box().querySelectorAll('[role="alert"]').length, 1, 'said once')
  assert.match(box().textContent, /Anyone with this link can edit this slate\./)
  world.answer = null
  await apply()
  assert.equal(open(), false)
})

test('offline: it says so at once instead of waiting', async () => {
  await show(); await pick('Can view'); world.connected = false; await press(button('Done'))
  assert.deepEqual([levels(), open()], [[], true])
  assert.match(held().textContent, /You're offline/)
})

test('a slow answer: Done says it is applying, nothing closes meanwhile, and two presses are one change', async () => {
  let go; world.answer = () => new Promise((resolve) => { go = resolve })
  await show(); await pick('Can view')
  await press(button('Done'), 2)
  assert.equal(levels().length, 1)
  assert.ok(button(CHOICE_WORDS.applying).disabled)
  await escape(); await outside()
  assert.equal(open(), true)
  await act(async () => go()); await settle()
  assert.deepEqual([levels(), open()], [['unlisted READ'], false])
})

test('a private slate: a level picked for a link that is not made lets nobody in with Done', async () => {
  await show({}, [])
  await press([...box().querySelectorAll('button')].find((one) => /^Public/.test(one.textContent)))
  await pick('Can edit'); await press(button('Done'))
  assert.deepEqual([levels(), open()], [[], true])
  assert.match(held().textContent, new RegExp(CHOICE_WORDS.noLink))
  assert.equal(held().querySelector('[data-share-held-apply]').textContent, 'Make public')
  await press(held().querySelector('[data-share-held-apply]'))
  assert.deepEqual([levels(), open()], [[], true], 'the second press of a double one on Done makes nothing public')
  await press(button('Discard'))
  assert.deepEqual([levels(), open()], [[], false])
})

test('while a change is open the row is Discard, then the main action, and Done is back when it is not', async () => {
  await show(); await pick('Can view'); await escape()
  const row = () => [...box().querySelector('.MuiDialogActions-root').querySelectorAll('button')].map((one) => one.textContent)
  assert.deepEqual(row(), ['Discard', 'Apply access'])
  await pick('Can edit')
  assert.deepEqual(row(), ['Done'])
})

test('an Enter held down from Done is no press on the main button, however long; a new one is', async () => {
  await show({}, [])
  await press([...box().querySelectorAll('button')].find((one) => /^Public/.test(one.textContent)))
  await pick('Can edit'); await press(button('Done')); await settle(650)
  const key = async (repeat) => {
    const event = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat })
    await act(async () => { held().querySelector('[data-share-held-apply]').dispatchEvent(event) })
    return event.defaultPrevented // the browser makes no click of a key press that is refused
  }
  assert.deepEqual([await key(true), await key(false)], [true, false])
  assert.deepEqual([levels(), open()], [[], true])
})

test('Enter held down on Done with a new level for a link that exists: applied once, the window closes, and what opened it is not pressed again', async () => {
  await show(); await pick('Can view')
  const opener = win.document.body.appendChild(win.document.createElement('button'))
  let opened = 0
  // as a browser does: Enter presses the button it is on, held down again and again, unless the key press was refused
  const enter = async (element, repeat) => {
    const event = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat })
    await act(async () => { if (element.dispatchEvent(event)) element.click() }); await settle()
  }
  opener.addEventListener('click', () => { opened += 1 })
  await enter(button('Done'), false)
  assert.deepEqual([levels(), open()], [['unlisted READ'], false])
  await enter(opener, true); await enter(opener, true)
  assert.equal(opened, 0, 'the same press')
  opener.dispatchEvent(new win.KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  await enter(opener, false)
  assert.equal(opened, 1, 'a new press')
  opener.remove()
})

test('Enter held down on Done with Public picked for a slate that has a link: nobody more gets in', async () => {
  await show()
  await press([...box().querySelectorAll('button')].find((one) => /^Public/.test(one.textContent)))
  await pick('Can edit')
  const enter = async (element, repeat) => {
    const event = new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, repeat })
    await act(async () => { if (element.dispatchEvent(event)) element.click() }); await settle(150)
  }
  await enter(button('Done'), false)
  for (let i = 0; i < 6; i += 1) await enter(win.document.activeElement, true) // past the pause for a double press
  assert.deepEqual([levels(), open()], [[], true])
  assert.equal(win.document.activeElement.textContent, 'Make public')
})

test('while the window is held there is one button that applies, at its foot; saved, the keyboard is on Copy link', async () => {
  await show({}, [])
  await press([...box().querySelectorAll('button')].find((one) => /^Public/.test(one.textContent)))
  await pick('Can edit')
  const count = () => [...box().querySelectorAll('button')].filter((one) => one.textContent === 'Make public').length
  assert.deepEqual([count(), Boolean(held())], [1, false])
  await escape()
  assert.deepEqual([count(), Boolean(held())], [1, true])
  await apply()
  assert.deepEqual([levels(), open(), win.document.activeElement.textContent], [['public EDIT'], true, 'Copy link'])
})

test('under "Can view" it says that comments can be read too, also while it is only picked; under the others not', async () => {
  await show()
  const line = () => box().querySelector('[data-share-view-comments]')?.textContent ?? null
  assert.equal(line(), null)
  await pick('Can view')
  assert.equal(line(), 'People who can view can also read the comments.')
})

test("the header's word follows what is stored, wherever the link was made", async () => {
  await show({}, [])
  assert.deepEqual(store.get(slatePrivacy), { isPublic: false, isPrivate: true, isUnlisted: false })
  await act(async () => set({ isUnlisted: true }, [link('EDIT')])); await settle() // in the chat, or on another device
  assert.deepEqual(store.get(slatePrivacy), { isPublic: false, isPrivate: false, isUnlisted: true })
})

test('Esc, then the main button at once: it applies, without a pause', async () => {
  await show(); await pick('Can view'); await escape()
  await press(held().querySelector('[data-share-held-apply]'))
  assert.deepEqual([levels(), open()], [['unlisted READ'], false])
})

test('another part of the window: the choice is not lost on the way', async () => {
  await show(); await pick('Can view')
  const part = () => [...box().querySelectorAll('button')].find((one) => /^Public/.test(one.textContent))
  await press(part())
  assert.match(held().textContent, new RegExp(CHOICE_WORDS.open))
  await apply()
  assert.deepEqual([levels(), open()], [['unlisted READ'], true])
  assert.equal(part().getAttribute('aria-expanded'), 'true', 'and then they are where they were going')
})

test('a password or an end date typed and not set: Done sets it, a password too short stays and says why', async () => {
  await show(); await type('[data-link-password]', 'abc'); await press(button('Done'))
  assert.deepEqual([world.calls, open()], [[], true])
  assert.match(held().textContent, /at least 6 characters/)
  await type('[data-link-password]', 'orchard bees'); await apply()
  assert.deepEqual([world.calls, open()], [[{ name: 'invites.protect', shareId: 'share1', password: 'orchard bees' }], false])
  await show(); world.calls = []
  const day = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10)
  await type('[data-link-ends]', day); await escape()
  assert.equal(open(), true)
  await apply()
  assert.equal(world.calls[0].expiresAt.slice(0, 7), new Date(`${day}T23:59:59`).toISOString().slice(0, 7))
  assert.equal(open(), false)
})

test('an emptied end date takes no end date off', async () => {
  await show({ isUnlisted: true }, [link('NONE', { guard: { role: 'READ', expiresAt: new Date(Date.now() + 5 * 86400000) } })])
  await type('[data-link-ends]', ''); await press(button('Done'))
  assert.deepEqual([world.calls, open()], [[], false])
})

test('a private slate with an invited editor on it is never called kept to yourself', async () => {
  const ben = (permission) => ({ _id: 'private_ben_s1', slateId: 's1', type: 'private', userId: 'ben', accessKey: 'ben12345', slateAccessPermissionId: permission })
  const words = () => box().textContent
  await show({}, [ben('EDIT')])
  assert.match(words(), /Only you and people you add\./)
  assert.doesNotMatch(words(), /Keep this slate to yourself/)
  await show({}, [ben('NONE')])
  assert.match(words(), /Keep this slate to yourself/, 'taken off again')
  world.reach = { name: 'Spring flyer', people: true, link: null }
  await show({}, [])
  assert.match(words(), /Only you, people you add, and people in the project Spring flyer\./, 'invited to the project, not to the slate')
  assert.doesNotMatch(words(), /Keep this slate to yourself/)
})

test("a project's Share window: an address typed and not sent is not lost on the way out", async () => {
  const { default: ProjectShareDialog } = await import('../web/app/imports/ui/components/projects/ProjectShareDialog.jsx')
  let closed = 0
  const drive = { _id: 'p1', name: 'Field school' }
  await act(async () => root.unmount())
  root = createRoot(win.document.getElementById('root'))
  await act(async () => root.render(React.createElement(Provider, { store }, React.createElement(ProjectShareDialog, { open: true, drive, role: 'owner', onClose: () => { closed += 1 } }))))
  await settle()
  const words = /Send the invitation first, or clear the address\./
  for (const way of [() => press(button('Done')), escape, outside]) {
    await type('input[type="email"]', 'ben@school.example'); await way()
    assert.equal(closed, 0)
    assert.match(box().textContent, words)
    assert.equal(win.document.activeElement.type, 'email')
    await type('input[type="email"]', '')
    assert.doesNotMatch(box().textContent, words)
  }
  await type('input[type="email"]', 'ben@school.example'); await press(button('Invite'))
  assert.deepEqual(world.calls.filter(({ name }) => name === 'projects.share').map(({ email, role }) => `${email} ${role}`), ['ben@school.example editor'])
  await press(button('Done'))
  assert.equal(closed, 1, 'sent: it closes at once')
})

test('a private slate: nothing is said about who can open it before the people on it are known', async () => {
  world.waiting = CONSTANTS.publications.slateAccess
  const rows = [{ _id: 'private_ben_s1', slateId: 's1', type: 'private', userId: 'ben', accessKey: 'ben12345', slateAccessPermissionId: 'EDIT' }]
  await show({}, []) // the project's answer is in, the rows are not
  assert.match(box().textContent, /Private \(chosen\)/)
  assert.doesNotMatch(box().textContent, /Keep this slate to yourself|Only you/)
  world.waiting = null
  await act(async () => set({}, rows))
  assert.match(box().textContent, /Only you and people you add\./)
  assert.doesNotMatch(box().textContent, /Keep this slate to yourself/)
})

test("a project's Share window: a role picked for the team and not added is not lost either, and it can be cleared", async () => {
  const { default: ProjectShareDialog } = await import('../web/app/imports/ui/components/projects/ProjectShareDialog.jsx')
  let closed = 0
  const user = globalThis.__paySheetTest.user
  globalThis.__paySheetTest.user = () => ({ ...user(), orgId: 'o1' })
  globalThis.__paySheetTest.rows = { ...globalThis.__paySheetTest.rows, organizations: [{ _id: 'o1', name: 'Garden club' }] }
  await act(async () => root.unmount())
  root = createRoot(win.document.getElementById('root'))
  await act(async () => root.render(React.createElement(Provider, { store }, React.createElement(ProjectShareDialog, { open: true, drive: { _id: 'p1', name: 'Field school' }, role: 'owner', onClose: () => { closed += 1 } }))))
  await settle()
  const words = /Add the team first, or clear the choice\./
  const choose = async (role) => {
    const field = box().querySelector('[aria-label="Role for the team"]').closest('.MuiInputBase-root').querySelector('[role="combobox"]')
    await act(async () => { field.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
    await press([...win.document.querySelectorAll('[role="option"]')].find((one) => one.getAttribute('data-value') === role))
  }
  for (const way of [() => press(button('Done')), escape, outside]) {
    await choose('editor'); await way()
    assert.equal(closed, 0)
    assert.match(box().textContent, words)
    assert.equal(win.document.activeElement.textContent, 'Add team')
    await press(button('Clear'))
    assert.doesNotMatch(box().textContent, words)
  }
  await press(button('Done'))
  assert.equal(closed, 1, 'cleared: it closes at once')
  await choose('editor'); await press(button('Add team'))
  assert.deepEqual(world.calls.filter(({ name }) => name === 'projects.share').map(({ orgId, role }) => `${orgId} ${role}`), ['o1 editor'])
  await press(button('Done'))
  assert.equal(closed, 2, 'added: it closes at once')
  globalThis.__paySheetTest.user = user
})

test('the line about the stored picture stands in the private part and the unlisted one, and one press is still all', async () => {
  const LINE = 'The last picture its link showed goes too.', part = (name) => press(box().querySelector(`[id$="-${name}-header"]`)), said = () => [...box().querySelectorAll('[data-share-picture-goes]')].filter((one) => one.closest('.MuiAccordion-root').querySelector('[aria-expanded]').getAttribute('aria-expanded') === 'true').map((one) => one.textContent)
  const view = link('READ', { type: 'public' })
  try {
    world.pictureGoes = false
    await show({ isPublic: true }, [view])
    await part('private')
    assert.deepEqual(said(), [], 'none of its pictures goes')
    world.pictureGoes = true
    await show({ isPublic: true }, [view])
    assert.deepEqual(said(), [], 'nothing about it while it stays public')
    await part('unlisted')
    assert.deepEqual(said(), [LINE])
    await part('private')
    assert.deepEqual(said(), [LINE])
    world.calls.length = 0
    await press(button('Make private'))
    assert.deepEqual(levels().map((one) => one.split(' ')[0]), ['private'])
    assert.deepEqual(said(), [], 'and it is over')
    world.asked = 0
    await show({ isUnlisted: true })
    assert.equal(world.asked, 0, 'only a public slate is asked about')
  } finally { world.pictureGoes = false }
})

test('a teammate without a name has a row that says who it is, and so do its choices for a screen reader', async () => {
  world.team = [{ _id: 'ben', label: 'ben@print.example' }, { _id: 'eve', profile: {}, label: 'Teammate 2' }, { _id: 'dora', profile: { firstName: 'Dora', lastName: 'Dale' } }]
  await show({}, [])
  const names = ['ben@print.example', 'Teammate 2', 'Dora Dale']
  assert.deepEqual([...box().querySelectorAll('tr')].slice(0, 3).map((row) => row.querySelector('td').textContent.trim()), names)
  assert.deepEqual([...box().querySelectorAll('[role="radiogroup"]')].map((group) => group.getAttribute('aria-label')), names.map((name) => `Access for ${name}`))
})

test('a link that gives a member more than they were added with says so where the link is, and only then', async () => {
  const added = (userId, permission, more = {}) => ({ _id: `private_${userId}_s1`, slateId: 's1', type: 'private', userId, slateAccessPermissionId: permission, ...more })
  const note = () => box().querySelector('[data-share-link-more]')?.textContent ?? null
  world.team = [{ _id: 'dora', profile: { firstName: 'Dora', lastName: 'Dale' } }, { _id: 'ben', label: 'ben@print.example' }, { _id: 'eve', profile: { firstName: 'Eve' } }]
  await show({ isUnlisted: true }, [link('EDIT'), added('dora', 'READ')])
  assert.equal(note(), 'This link also lets Dora Dale edit. This person was added to view only.')
  assert.deepEqual(world.calls, [], 'said, nothing changed')
  await pick('Can view')
  assert.match(note(), /edit\./, 'what is stored, while another level is only picked')
  await show({ isUnlisted: true }, [link('EDIT'), added('dora', 'READ'), added('ben', 'READ')])
  assert.equal(note(), 'This link also lets Dora Dale and ben@print.example edit. They were added to view only.')
  await show({ isPublic: true }, [link('EDIT', { type: 'public' }), added('dora', 'READ'), added('ben', 'COMMENT'), added('eve', 'READ')])
  assert.equal(note(), 'This link also lets Dora Dale and 2 others edit. They were added to view or comment only.')
  for (const [why, options, access] of [
    ['the link gives no more', { isUnlisted: true }, [link('READ'), added('dora', 'READ'), added('ben', 'EDIT')]],
    ['taken off again', { isUnlisted: true }, [link('EDIT'), added('dora', 'NONE')]],
    ['added to edit', { isUnlisted: true }, [link('EDIT'), added('dora', 'EDIT')]],
    ['the link has ended', { isUnlisted: true }, [link('NONE', { guard: { role: 'EDIT', expiresAt: new Date(Date.now() - 1000) } }), added('dora', 'READ')]],
    ['a link of their own', { isUnlisted: true }, [link('EDIT'), added('dora', 'READ'), { ...added('dora', 'READ'), _id: 'own', type: 'unlisted', accessKey: 'dorakey1' }]],
    ['someone who left the team', { isUnlisted: true }, [link('EDIT'), added('gone', 'READ')]],
    ['a course\'s slate, only ever viewed', { isUnlisted: true, learn: { compiled: true } }, [link('EDIT'), added('dora', 'READ')]],
  ]) { await show(options, access); assert.equal(note(), null, why) }
  // an admin edits anyway
  await show({ isUnlisted: true }, [link('EDIT'), added('dora', 'READ')])
  await act(async () => { globalThis.__paySheetTest.rows.permissions = [{ orgId: 'org1', userId: 'dora', claimId: CONSTANTS.claims.admin._id }]; world.watchers.forEach((tell) => tell()) })
  assert.equal(note(), null)
})
