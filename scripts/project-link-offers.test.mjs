// What a project's page offers someone who came by its link. The server takes the link's key for looking at the project and
// for its slates, and for nothing that changes the project itself, so a button for that would always fail for them
// (2026-12-22: Add a slate, New folder and Rename folder did, for a link that lets people edit). The app's own page
// (Project.jsx) under jsdom, with a server that knows who is a member of their own accord.
// Run: node --test scripts/project-link-offers.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const ANY = `const f = function () { return { stop() {}, depend() {}, changed() {}, get() {}, set() {} } }
const p = new Proxy(f, { get: (t, k) => (k === 'then' ? undefined : p) })
export default p
export const Accounts = p, Session = p, Tracker = p, ReactiveVar = p, Mongo = p, check = p, Match = p, Random = p, HTTP = p, EJSON = p, OAuth = p, ServiceConfiguration = p, WebApp = p, Roles = p, fetch = p
export const i18n = { __: (k) => k, getTranslation: (k) => k, createTranslator: () => (k) => k, getLocale: () => 'en-US', setLocale: async () => {}, onChangeLocale() {}, offChangeLocale() {} }`
const NOTHING = 'export default () => null; export const Nothing = () => null'
registerHooks({
  load(url, context, next) {
    if (url === 'offers-stub:any') return { format: 'module', source: ANY, shortCircuit: true }
    // nobody here is one of the server's admins
    if (url === 'offers-stub:claims') return { format: 'module', source: 'export default { userHasClaim: () => false }', shortCircuit: true }
    if (url === 'offers-stub:nothing') return { format: 'module', source: NOTHING, shortCircuit: true }
    return next(url, context)
  },
  resolve(specifier, context, next) {
    if (specifier.startsWith('stylis/dist/umd')) return { url: pathToFileURL(`${app}/node_modules/stylis/dist/umd/stylis.js`).href, shortCircuit: true }
    if (/\/AuthManager$/.test(specifier)) return { url: 'offers-stub:claims', shortCircuit: true }
    if (/\/SnapSlate$/.test(specifier)) return { url: 'offers-stub:nothing', shortCircuit: true }
    if (specifier.startsWith('meteor/') && !['meteor/meteor', 'meteor/react-meteor-data', 'meteor/mongo', 'meteor/random'].includes(specifier)) return { url: 'offers-stub:any', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) if (existsSync(app + specifier + ext) && statSync(app + specifier + ext).isFile()) return { url: pathToFileURL(app + specifier + ext).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(`${app}/package.json`).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'Event', 'MutationObserver', 'DocumentFragment', 'localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
class Watcher { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = win.ResizeObserver = Watcher
globalThis.IntersectionObserver = win.IntersectionObserver = Watcher
// a laptop's window: wide, with a mouse (one test makes it narrow)
let WIDE = 1440
Object.defineProperty(win, 'innerWidth', { get: () => WIDE, configurable: true })
Object.defineProperty(win, 'innerHeight', { value: 900, configurable: true })
win.matchMedia = globalThis.matchMedia = (query) => {
  const min = /min-width:\s*([\d.]+)px/.exec(query), max = /max-width:\s*([\d.]+)px/.exec(query)
  return { media: query, matches: Boolean((min || max) && (!min || WIDE >= Number(min[1])) && (!max || WIDE <= Number(max[1]))), addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }
}
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = win[k].bind(win)

const KEY = 'LinkKey0123456789abcdefg'
let world = null
const refuse = (error, reason) => Object.assign(new Error(reason), { error, reason })
const RANK = ['viewer', 'commenter', 'editor', 'manager', 'owner']
// as project-role.mjs has it: the higher of the person's own role and, with the key, the link's
const roleWith = (linkKey) => [world.own, linkKey === KEY ? world.link : null].filter(Boolean).sort((a, b) => RANK.indexOf(b) - RANK.indexOf(a))[0] || null
const course = (role) => ({ projectId: 'drive', title: 'Cells', summary: '', level: 'beginner', minutes: 0, minutesText: '', version: 1, rev: 1, path: [], badge: null, completion: {}, recertMonths: 0, role, canEdit: RANK.indexOf(role) >= 2, canPublish: RANK.indexOf(role) >= 3 })
const answers = {
  'projects.get': ({ projectId, linkKey }) => {
    if (!linkKey && world.failing?.length) throw refuse(world.failing.shift(), 'Busy.')
    const role = roleWith(linkKey)
    if (!role) throw refuse('not_found', 'Project not found or unavailable.')
    if (projectId === 'labs') return { projectId: 'labs', driveId: 'drive', kind: 'folder', parentId: 'drive', depth: 1, name: 'Labs', role, slateCount: 0 }
    return { projectId: 'drive', driveId: 'drive', kind: 'drive', parentId: null, depth: 0, name: 'Biology', role, slateCount: world.slates.length, totalCount: world.slates.length,
      course: world.course ? { title: 'Cells' } : null, view: { view: 'grid', sort: 'updated', dir: 'desc', tree: world.tree !== false }, ownerName: 'Sam', driveFolders: [{ projectId: 'labs', driveId: 'drive', kind: 'folder', parentId: 'drive', name: 'Labs', depth: 1, slateCount: 0, totalCount: 0 }] }
  },
  'slates.open': ({ projectId }) => { const here = world.slates.filter((s) => s.projectId === projectId); return { slates: here, counts: { total: here.length } } },
  'learn.progress': ({ linkKey }) => ({ course: course(roleWith(linkKey)), progress: { steps: [], done: 0, required: 0, percent: 0 } }),
}
answers['projects.list'] = () => ({ projects: ['drive', 'plans'].map((id) => ({ projectId: id, driveId: id, kind: 'drive', parentId: null, depth: 0, name: `Project ${id}`, ownerId: 'sam', role: 'editor' })) })
answers['projects.access'] = () => ({ projectId: 'drive', people: [], teams: [], invitations: [], link: { role: world.link, url: `http://localhost/p/${KEY}` } })
const answer = async (method, input) => structuredClone(answers[method]?.(input || {}) ?? {})
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'me', user: () => ({ _id: 'me', isAnonymous: world?.guest === true, profile: {} }),
  subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {}, call: answer,
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Meteor } = await import('meteor/meteor')
Object.assign(Meteor, { call: (method, input, done) => { answer(method, input).then((a) => done?.(null, a), (e) => done?.(e)) }, status: () => ({ connected: true }), defer: () => {}, absoluteUrl: (path = '') => `http://localhost/${path}`, users: { findOne: () => null, updateAsync: async () => {} } })
const { MemoryRouter, Route, Routes, useLocation, useParams } = await import('../web/app/imports/ui/router.js')
const { enterpriseSlots } = await import('../web/app/imports/api/client/enterprise-slots.mjs')
const { default: Project } = await import('../web/app/imports/ui/pages/Project.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const h = React.createElement
// enterprise code's places on the page: each says that it is there, and for whom
enterpriseSlots.api.fill('project.recipes', ({ role }) => h('p', null, `recipes for ${role}`))
enterpriseSlots.api.fill('project.recipesTab', ({ Tab, selected, onSelect }) => h(Tab, { id: 'recipes', selected, onSelect }, 'Recipes'))
enterpriseSlots.api.fill('project.addRecipe', ({ role }) => (RANK.indexOf(role) >= 2 ? h('button', { type: 'button' }, 'Add a recipe') : null))
enterpriseSlots.api.fill('slate.makeRecipe', ({ editor }) => (editor ? h('li', { role: 'menuitem' }, 'Make this a recipe') : null))

const slate = (id, over = {}, options = {}) => ({ _id: `_${id}`, shareId: id, userId: 'sam', projectId: 'drive', lastSaved: '2026-12-20T10:00:00.000Z', author: 'Sam', ...over, options: { id, name: `Slate ${id}`, isPublic: false, isUnlisted: false, ...options } })
const wait = (ms = 20) => act(async () => { await new Promise((done) => setTimeout(done, ms)) })
/** Opens the page; → its buttons' names, and each slate's menu. */
async function page(set, address = `/projects/drive?p=${KEY}`, { press = null } = {}) {
  world = { own: null, link: 'editor', slates: [slate('a')], ...set }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => { root.render(h(MemoryRouter, { initialEntries: [address] }, h(Routes, null, h(Route, { path: '/projects/:projectId/:folderId?', element: h(Project) })))) })
    const ready = () => host.querySelector('[data-project-header]') && !host.querySelector('.MuiSkeleton-root') && (world.course ? host.querySelector('#course-title') : /Slate |Nothing in/.test(host.textContent))
    for (let i = 0; i < 150 && !ready(); i += 1) await wait()
    assert.ok(ready(), `the page opened: ${host.textContent.slice(0, 300)}`)
    await wait(60)
    const nameOf = (el) => el.getAttribute('aria-label') || el.textContent.trim()
    const names = () => [...host.querySelectorAll('button, a, [role="tab"]')].map(nameOf)
    const first = press && { buttons: names(), said: host.textContent }
    if (press) {
      await act(async () => { [...host.querySelectorAll('button')].find((el) => nameOf(el) === press).click() })
      await wait(120)
    }
    const buttons = names()
    const menus = {}
    for (const one of world.course ? [] : world.slates) {
      const open = host.querySelector(`[aria-label="Options for ${one.options.name}"]`)
      if (!open) { menus[one.shareId] = null; continue }
      await act(async () => { open.click() })
      await wait()
      menus[one.shareId] = [...document.querySelectorAll('.MuiPopover-root:not([aria-hidden="true"]) [role="menuitem"]')].map((el) => el.textContent.trim())
      await act(async () => { document.querySelector('.MuiPopover-root:not([aria-hidden="true"]) .MuiBackdrop-root').click() })
      await wait(300)
    }
    return { buttons, menus, said: host.textContent, first }
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
  }
}
const CHANGES = ['Add a slate', 'Add from library', 'New folder', 'Share', 'Project options', 'Auto-organize with the agent', 'Recipes', 'Add a recipe', 'Options for the folder Labs', 'This folder…']
const offered = ({ buttons }) => CHANGES.filter((one) => buttons.includes(one))

for (const link of ['viewer', 'commenter', 'editor']) {
  test(`by a link for a ${link}: the page offers no change to the project`, async () => {
    for (const set of [{}, { guest: true }, { tree: false }, { slates: [] }]) assert.deepEqual(offered(await page({ link, ...set })), [], JSON.stringify(set))
    assert.deepEqual(offered(await page({ link }, `/projects/drive/labs?p=${KEY}`)), [], 'in a folder')
  })
}

test('by a link: a slate\'s menu has only what works for them', async () => {
  const slates = [slate('a'), slate('open', {}, { isPublic: true }), slate('kept', {}, { isPublic: true, allowCopy: false }), slate('mine', { userId: 'me' })]
  const { menus } = await page({ slates, link: 'commenter' })
  assert.equal(menus.a, null, 'a private slate they can only open: no menu')
  assert.deepEqual(menus.open, ['Make a copy', 'Make a course from this slate'])
  assert.deepEqual(menus.kept, ['Make a course from this slate'])
  assert.deepEqual(menus.mine, ['Make a copy', 'Move to project…', 'Make a course from this slate', 'Delete', 'Make public'])
  const guest = await page({ slates: [slate('a'), slate('open', {}, { isPublic: true }), slate('kept', {}, { isPublic: true, allowCopy: false })], guest: true, link: 'viewer' })
  assert.deepEqual(guest.menus, { a: null, open: ['Make a copy'], kept: null })
  // a link that lets them edit lets them copy, as a slate's own edit link does
  const edits = await page({ slates, link: 'editor' })
  assert.deepEqual(edits.menus, { a: ['Make a copy'], open: ['Make a copy', 'Make a course from this slate'], kept: ['Make a copy', 'Make a course from this slate'], mine: menus.mine })
  assert.deepEqual((await page({ slates: [slate('a')], guest: true, link: 'editor' })).menus, { a: ['Make a copy'] })
})

test('by a link: the project\'s course is there to take, not to change', async () => {
  const { buttons, said } = await page({ course: true })
  assert.match(said, /Cells/)
  assert.deepEqual(buttons.filter((one) => ['Edit the path', 'Title, badge and length', 'Publish'].includes(one)), [])
  assert.doesNotMatch(said, /add the project’s slates as steps/)
})

test('a member who follows the link keeps what they may do of their own accord', async () => {
  assert.deepEqual(offered(await page({ own: 'editor', link: 'viewer' })), ['Add a slate', 'New folder', 'Recipes'])
  assert.deepEqual(offered(await page({ own: 'owner', link: 'viewer' })), ['Add a slate', 'New folder', 'Share', 'Project options', 'Recipes'])
  // a viewer of their own accord on a link that lets people edit: the link opens slates to edit, the project stays as it is
  assert.deepEqual(offered(await page({ own: 'viewer', link: 'editor' })), ['Recipes'])
  const { buttons } = await page({ own: 'editor', course: true })
  assert.ok(buttons.includes('Edit the path'))
})

test('without the link nothing changes for a member', async () => {
  assert.deepEqual(offered(await page({ own: 'editor', link: null }, '/projects/drive')), ['Add a slate', 'Add from library', 'New folder', 'Project options', 'Auto-organize with the agent', 'Recipes'])
  assert.deepEqual((await page({ own: 'editor', link: null }, '/projects/drive')).menus.a, ['Make a copy', 'Move to folder…or drag it onto a folder', 'Make a course from this slate', 'Make this a recipe'])
})

test('the server could not say what they may do of their own accord: asked again, and never fewer buttons in silence', async () => {
  const NOTE = /could not load fully/
  const all = ['Add a slate', 'New folder', 'Recipes']
  // once busy: asked again by itself
  const once = await page({ own: 'editor', link: 'viewer', failing: ['too-many-requests'] })
  assert.deepEqual(offered(once), all)
  assert.doesNotMatch(once.said, NOTE)
  // no link makes anyone a manager or an owner, so theirs is known without asking
  const owner = await page({ own: 'owner', link: 'editor', failing: [500, 500] })
  assert.deepEqual(offered(owner), ['Add a slate', 'New folder', 'Share', 'Project options', 'Recipes'])
  assert.doesNotMatch(owner.said, NOTE)
  // an editor's could be the link's: said, and Try again brings them
  const editor = await page({ own: 'editor', link: 'editor', failing: [500, 500] }, undefined, { press: 'Try again' })
  assert.match(editor.first.said, NOTE)
  assert.deepEqual(offered(editor.first), [])
  assert.deepEqual(offered(editor), all)
  assert.doesNotMatch(editor.said, NOTE)
  // "not found" is an answer: they have no role of their own
  const visitor = await page({ link: 'editor' })
  assert.deepEqual(offered(visitor), [])
  assert.doesNotMatch(visitor.said, NOTE)
})

test('Share says what a link for editing gives, and what it does not', async () => {
  const { default: ProjectShareDialog } = await import('../web/app/imports/ui/components/projects/ProjectShareDialog.jsx')
  for (const [link, words, note] of [['editor', 'Anyone with the link can edit the slates in this project and read their comments, with or without an account', true], ['viewer', 'Anyone with the link can view the slates in this project, but not their comments, with or without an account', false]]) {
    world = { own: 'owner', link, slates: [] }
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    try {
      await act(async () => { root.render(h(ProjectShareDialog, { open: true, drive: { _id: 'drive', name: 'Biology', ownerId: 'me', ownerName: 'Sam' }, role: 'owner', onClose() {} })) })
      await wait(60)
      const said = document.querySelector('[role="dialog"]').textContent
      assert.ok(said.includes(words), said)
      assert.equal(said.includes('To add slates or folders, someone needs an invitation.'), note, said)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  }
})

// Where the key goes: every way on inside the project keeps it in the address, and no way out of the project takes it along.
const { default: ProjectsNav } = await import('../web/app/imports/ui/components/projects/ProjectsNav.jsx')
const Place = () => { const { pathname, search } = useLocation(); return h('output', { id: 'place' }, pathname + search) }
/** Opens the page beside the sidebar's projects; `steps` get the page and how to look at it. */
async function walk(address, steps, set = {}) {
  world = { own: null, link: 'editor', slates: [slate('a')], ...set }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const at = () => host.querySelector('#place').textContent
  // a folder opens afresh, as in SBRoutes ProjectFor
  const Fresh = () => { const { projectId, folderId } = useParams(); return h(Project, { key: `${projectId}/${folderId || ''}` }) }
  const until = async (what) => { for (let i = 0; i < 150 && !what(); i += 1) await wait(); assert.ok(what(), `${what}: ${host.textContent.slice(0, 200)}`) }
  const press = async (find) => { await until(find); await act(async () => { find().click() }); await wait() }
  try {
    await act(async () => { root.render(h(MemoryRouter, { initialEntries: [address] }, h(Place), h('ul', { id: 'side' }, h(ProjectsNav)), h(Routes, null, h(Route, { path: '/projects/:projectId/:folderId?', element: h(Fresh) }), h(Route, { path: '*', element: null })))) })
    await until(() => host.querySelector('[data-project-header]'))
    await steps({ host, at, press, until })
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
  }
}
const ROOT = `/projects/drive?p=${KEY}`, LABS = `/projects/drive/labs?p=${KEY}`
const inTree = (scope) => (id) => () => document.querySelector(`${scope} [data-tree-folder="${id}"]`)

test('the link\'s key goes along by the tree, the breadcrumbs and a slate', async () => {
  const row = inTree('[data-project-tree]')
  await walk(ROOT, async ({ host, at, press }) => {
    await press(row('labs'))
    assert.equal(at(), LABS, 'the tree, into a folder')
    await press(() => host.querySelector('a[data-crumb="drive"]'))
    assert.equal(at(), ROOT, 'the breadcrumb')
    await press(row('labs'))
    await press(row('drive'))
    assert.equal(at(), ROOT, 'the tree, back to the project')
    await press(() => host.querySelector('[data-slate-card="a"] [data-open-slate], [data-slate-card="a"] button[aria-label^="Open"]') || [...host.querySelectorAll('[data-slate-card="a"] *')].find((el) => el.children.length === 0 && el.textContent === 'Slate a'))
    assert.equal(at(), `/canvas/a?p=${KEY}`, 'a slate')
  })
})

test('the link\'s key goes along by the folders\' tiles, where the tree is hidden', () => walk(ROOT, async ({ host, at, press }) => {
  await press(() => host.querySelector('[data-folder-tile="labs"] a'))
  assert.equal(at(), LABS)
}, { tree: false }))

test('the link\'s key goes along by the folder panel of a narrow page', async () => {
  WIDE = 600
  try {
    const row = inTree('[data-project-folder-panel]')
    await walk(ROOT, async ({ host, at, press }) => {
      await press(() => host.querySelector('[data-project-folder-button]'))
      await press(row('labs'))
      assert.equal(at(), LABS)
    })
  } finally { WIDE = 1440 }
})

test('a member who came by the link and deletes the folder they are in is taken to the project with it', () => walk(LABS, async ({ host, at, press, until }) => {
  const item = (role, words) => () => [...document.querySelectorAll(role)].find((el) => el.textContent.trim() === words)
  await press(() => [...host.querySelectorAll('button')].find((el) => el.textContent.trim() === 'This folder…'))
  await press(item('[role="menuitem"]', 'Delete folder'))
  await press(() => document.querySelector('#btnyes'))
  await until(() => at() !== LABS)
  assert.equal(at(), ROOT)
}, { own: 'manager' }))

test('the sidebar\'s projects, this one too, open without it: they are the person\'s own', () => walk(ROOT, async ({ host, until }) => {
  const links = () => [...host.querySelectorAll('#side a[href^="/projects/"]')].map((el) => el.getAttribute('href'))
  await until(() => links().length === 2)
  assert.deepEqual(links().sort(), ['/projects/drive', '/projects/plans'])
}, { own: 'editor' }))

test('someone on the last page whose slates are gone reads the last page there is, not an empty one', async () => {
  const { getDefaultStore } = await import('app:jotai')
  const { slateFiltering } = await import('../web/app/imports/ui/jotai/atoms.js')
  const store = getDefaultStore(), was = answers['slates.open'], realNow = Date.now
  const fourteen = Array.from({ length: 14 }, (_, n) => slate(`p${n}`, {}, { name: `Slate p${n}.` }))
  const skips = []
  answers['slates.open'] = ({ skip, limit }) => { skips.push(skip); return { slates: world.slates.slice(skip, skip + limit), counts: { total: world.slates.length } } }
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  const shown = () => host.querySelectorAll('[data-slate-card]').length
  try {
    world = { own: 'editor', link: null, slates: fourteen }
    store.set(slateFiltering, { ...store.get(slateFiltering), type: 'project', slatePage: 2, filterString: '' })
    await act(async () => { root.render(h(MemoryRouter, { initialEntries: ['/projects/drive'] }, h(Routes, null, h(Route, { path: '/projects/:projectId/:folderId?', element: h(Project) })))) })
    for (let i = 0; i < 150 && !shown(); i += 1) await wait()
    assert.equal(shown(), 2, 'page 2 of 14')
    // away for a minute, and the two on this page are deleted meanwhile
    world.slates = fourteen.slice(0, 12)
    skips.length = 0
    Date.now = () => realNow() + 60_000
    await act(async () => { document.dispatchEvent(new win.Event('visibilitychange')) })
    await wait(80)
    assert.deepEqual(skips, [12, 0])
    assert.equal(shown(), 12)
    assert.equal(store.get(slateFiltering).slatePage, 1)
    // the same when the list is asked for in the ordinary way
    skips.length = 0
    store.set(slateFiltering, { ...store.get(slateFiltering), slatePage: 2 })
    const { slateRererender } = await import('../web/app/imports/ui/jotai/atoms.js')
    await act(async () => { store.set(slateRererender, 'again') })
    await wait(80)
    assert.deepEqual(skips, [12, 0])
    assert.equal(shown(), 12)
    assert.equal(host.querySelector('.MuiSkeleton-root'), null)
    assert.equal(store.get(slateFiltering).slatePage, 1)
  } finally {
    Date.now = realNow
    answers['slates.open'] = was
    await act(async () => { root.unmount() })
    host.remove()
    store.set(slateFiltering, { ...store.get(slateFiltering), slatePage: 1 })
  }
})
