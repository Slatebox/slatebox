// The comment drawer, rendered (the app's own CommentDrawer.jsx, React and MUI, in jsdom): its "@" list is the team's
// names (an array, never a promise: the drawer's tracker was async, so the list was a promise and stayed empty), the
// writer and guest accounts left out; a visitor asks for the slate's team's names (orgUsersForGuest), a teammate does
// not; the comments are listed newest first; the resolve switch resolves through comments.resolve.
// The rules: comment-members.test.mjs. The guard on every tracker: no-async-trackers.test.mjs.
// The browser proof: comment-drawer.spec.mjs.
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// meteor/meteor with the client's users (Meteor.users), and react-mentions as a stand-in that shows what the drawer
// gives its Mention (data): the real input needs a caret, which jsdom does not lay out. AuthManager: no claims.
const STUB = 'comment-drawer-stub:'
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/meteor' || specifier === 'react-mentions') return { url: STUB + specifier, shortCircuit: true }
    // who may remove others' comments (a claim): the test says, through the call stand-in
    if (specifier === '../../api/common/AuthManager') return { url: STUB + 'auth', shortCircuit: true }
    // the stand-ins' own React: the app's, as the drawer's
    if ((context.parentURL || '').startsWith(STUB)) return next(`app:${specifier}`, context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === STUB + 'meteor/meteor') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `const h = () => globalThis.__paySheetTest
export const Meteor = { get settings() { return h().settings }, userId: () => h().userId(), user: () => h().user(),
  users: { find: (q) => ({ fetch: () => h().users(q) }) }, subscribe: (n, a) => h().subscribe(n, a),
  callAsync: (n, a, o) => h().call(n, a, o), isClient: true, isServer: false, startup: (f) => f() }`,
      }
    }
    if (url === STUB + 'auth') {
      return { format: 'module', shortCircuit: true, source: 'export default { userHasClaim: async () => false }' }
    }
    if (url === STUB + 'react-mentions') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `import React from 'react'
export const MentionsInput = ({ value, onChange, placeholder, children, className }) => React.createElement('div', { className },
  React.createElement('textarea', { value, placeholder, onChange: (e) => onChange({ target: { value: e.target.value } }) }), children)
export const Mention = ({ data, renderSuggestion }) => { globalThis.__paySheetTest.mention = { data, renderSuggestion }; return null }`,
      }
    }
    return next(url, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'sessionStorage', 'localStorage', 'location']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const PEOPLE = [
  { _id: 'ana', profile: { firstName: 'Ana', lastName: 'Diaz' } },
  { _id: 'max', profile: { firstName: 'Max', lastName: 'Lee' } },
  { _id: 'zed', emails: [{ address: 'zed@team.example' }] },
  { _id: 'g1', isAnonymous: true },
]
const COMMENTS = [
  { _id: 'c1', nodeId: 'n1', text: 'First thought', createdByUserId: 'max', createdByUserName: 'Max Lee', timestamp: 1000, resolved: false },
  { _id: 'c2', nodeId: 'n1', text: 'A later one? (v2.1) @[Max Lee](max)', createdByUserId: 'ana', createdByUserName: 'Ana Diaz', timestamp: 2000, resolved: false },
]
const world = { me: PEOPLE[0], subs: [], calls: [] }
globalThis.__paySheetTest = {
  settings: { public: {} },
  userId: () => world.me?._id ?? null,
  user: () => world.me,
  users: () => PEOPLE,
  subscribe: (name, args) => { world.subs.push({ name, args }); return { ready: () => true, stop() {} } },
  watch: () => () => {},
  call: async (name, args, options) => {
    world.calls.push({ name, args, ...(options && { options }) })
    if (world.refuse?.[name]) throw Object.assign(new Error('refused'), { reason: world.refuse[name] })
    return { 'comments.resolve': { resolved: 2 }, 'comments.add': { commentId: 'k9' }, 'comments.saveOwn': 1, 'messages.recreateMessagesForComment': { missed: world.missed ?? [] }, 'messages.mentionAccess': { cannot: world.cannot ?? [] } }[name] ?? false
  },
  collections: { comments: () => COMMENTS.slice().sort((a, b) => b.timestamp - a.timestamp) },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider } = await import('app:jotai')
const { default: CommentDrawer } = await import('../web/app/imports/ui/components/CommentDrawer.jsx')
const { registrationDetails, globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const { createStore } = await import('app:jotai')
const store = createStore()

const host = document.getElementById('root')
const root = createRoot(host)
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)))
const props = { shareId: 'share1', orgId: 'org1', slateId: 's1', slateName: 'Plan', nodeId: 'n1', open: true, closeDrawer() {} }
async function draw(extra = {}) {
  await act(async () => root.render(React.createElement(Provider, { store }, React.createElement(CommentDrawer, { ...props, ...extra }))))
  await wait(30)
}
// the "@" list as the input asks for it: what comes back for these letters
const mentionList = (letters = '') => new Promise((show) => { globalThis.__paySheetTest.mention.data(letters, show) })

test('a teammate: "@" offers the team by name (a list, not a promise), never the writer or a guest; comments newest first', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  world.subs = []
  await draw()
  assert.deepEqual(await mentionList(), [{ id: 'max', display: 'Max Lee', cannot: false }, { id: 'zed', display: 'zed', cannot: false }])
  assert.deepEqual((await mentionList('LE')).map((one) => one.id), ['max'])
  assert.deepEqual(world.subs.filter((s) => s.name === 'orgUsersForGuest'), [], 'a teammate has the team already')
  const text = document.body.textContent
  assert.ok(text.indexOf('A later one') > -1 && text.indexOf('A later one') < text.indexOf('First thought'), 'newest first')
  assert.match(text, /Max Lee/)
  assert.match(text, /A later one\? \(v2\.1\) @Max Lee/, 'punctuation kept, the mention as @name')
})

test('the resolve switch resolves the note\'s comments through comments.resolve', async () => {
  world.calls = []
  const sw = document.querySelector('input[type="checkbox"]')
  assert.ok(sw, 'a teammate sees the resolve switch')
  await act(async () => { sw.click() })
  await wait(10)
  assert.deepEqual(world.calls, [{ name: 'comments.resolve', args: { shareId: 'share1', noteId: 'n1', resolved: true } }])
})

test('a comment that names someone: posted on the server, then the server tells them (never a message from the browser)', async () => {
  world.calls = []
  const box = document.querySelector('textarea')
  const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set
  await act(async () => {
    setValue.call(box, 'Thanks @[Max Lee](max) for this')
    box.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  const go = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go')
  await act(async () => { go.click() })
  await wait(20)
  assert.deepEqual(world.calls.map((c) => c.name), ['comments.add', 'comments.saveOwn', 'messages.recreateMessagesForComment'])
  assert.deepEqual(world.calls[0].args, { shareId: 'share1', noteId: 'n1', text: 'Thanks @[Max Lee](max) for this' })
  assert.deepEqual(world.calls[1].args, { commentId: 'k9', mentionedTeamMembers: ['max'] })
  assert.equal(world.calls[2].args.commentId, 'k9')
})

test('a member of another team on a shared slate: the drawer asks for the slate\'s team\'s names, and "@" lists them', async () => {
  world.me = { _id: 'v1', orgId: 'org2', isAnonymous: false }
  world.subs = []
  await draw()
  assert.deepEqual(world.subs.filter((s) => s.name === 'orgUsersForGuest').at(-1)?.args, { orgId: 'org1', slateId: 's1' })
  assert.deepEqual((await mentionList()).map((m) => m.id), ['ana', 'max', 'zed'])
  assert.match(document.body.textContent, /A later one.*First thought/)
})

const KEY = 'K'.repeat(24)
const box = () => document.querySelector('textarea')
const button = (text) => [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim() === text)
async function type(text, into = box()) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(into, text)
    into.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
const press = async (el) => { await act(async () => { el.click() }); await wait(20) }

test('a guest who may comment sees one line and a button in the box\'s place, which makes an account over the same slate', async () => {
  world.me = { _id: 'g1', isAnonymous: true }
  await draw({ projectKey: KEY })
  none(box(), 'nothing to type in')
  assert.equal(document.querySelectorAll('input[type="checkbox"]').length, 0, 'no switch the server would refuse')
  assert.match(document.body.textContent, /Commenting needs a free account\./)
  assert.match(document.body.textContent, /A later one.*First thought/, 'the comments are read')
  await press(button('Create a free account'))
  const asked = store.get(registrationDetails)
  // the form opens over the slate and closes there; signing in to an account they already have comes back by the same link
  assert.deepEqual([asked.registrationOpen, asked.returnAfterSave, asked.signInReturn], [true, true, `/canvas/share1?p=${KEY}`])
  // the account made, the box is there with no reload
  world.me = { _id: 'g1', isAnonymous: false }
  await draw({ projectKey: KEY })
  assert.ok(box())
  assert.doesNotMatch(document.body.textContent, /needs a free account/)
  // on a slate of their own, signing in goes home, where the slate comes along
  world.me = { _id: 'g1', isAnonymous: true }
  await draw({ own: true })
  await press(button('Create a free account'))
  assert.equal(store.get(registrationDetails).signInReturn, undefined)
})

test('a visitor with no session at all gets the same line, and a sign-up page that names the slate and never the key', async () => {
  world.me = null
  await draw({ projectKey: KEY })
  none(box())
  assert.equal(button('Create a free account').getAttribute('href'), '/signup?slate=share1')
})

test('opened through a project link: every call carries the key, beside the input', async () => {
  world.me = { ...PEOPLE[1], orgId: 'org2', isAnonymous: false }
  world.calls = []
  await draw({ projectKey: KEY })
  await type('Hello @[Ana Diaz](ana)')
  await press(button('Go'))
  assert.deepEqual(world.calls, [
    { name: 'comments.add', args: { shareId: 'share1', noteId: 'n1', text: 'Hello @[Ana Diaz](ana)' }, options: { projectKey: KEY } },
    { name: 'comments.saveOwn', args: { commentId: 'k9', mentionedTeamMembers: ['ana'], projectKey: KEY } },
    { name: 'messages.recreateMessagesForComment', args: { commentId: 'k9', text: 'Hello @Ana Diaz', projectKey: KEY } },
  ])
  assert.equal(box().value, '', 'posted: the box is empty')
  assert.equal(store.get(globalMessage).text?.includes('told') ?? false, false, 'told: nothing is said')
  world.missed = ['ana']
  await type('Again @[Ana Diaz](ana)')
  await press(button('Go'))
  world.missed = undefined
  assert.equal(store.get(globalMessage).text, "Ana Diaz can't see the comments on this slate, so they weren't told. Share the slate with them first.")
})

test('the "@" list marks who cannot open the slate before anyone is picked, asked once a person', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  world.calls = []
  world.cannot = ['max']
  await draw({ projectKey: KEY, slateId: 's9' })
  assert.deepEqual((await mentionList()).map((one) => [one.id, one.cannot]), [['max', true], ['zed', false]])
  await mentionList('m')
  world.cannot = undefined
  assert.deepEqual(world.calls, [{ name: 'messages.mentionAccess', args: { slateId: 's9', ids: ['max', 'zed'], projectKey: KEY } }])
  const { renderToStaticMarkup } = await import('app:react-dom/server')
  const row = (cannot) => renderToStaticMarkup(globalThis.__paySheetTest.mention.renderSuggestion({ id: 'max', cannot }, '', 'Max Lee', 0, false)).replace(/<style.*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  assert.equal(row(true).replace('&#x27;', "'"), "Max Lee Can't see the comments here")
  assert.equal(row(false), 'Max Lee')
})

test('typed words are never lost: refused, on another note, after a reload, and when commenting is taken back', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  world.refuse = { 'comments.add': 'Your role on this slate does not include commenting.' }
  await draw()
  await type('Half a thought')
  await press(button('Go'))
  world.refuse = null
  assert.equal(box().value, 'Half a thought', 'refused: still in the box')
  await draw({ nodeId: 'n2' })
  assert.equal(box().value, '', 'another note\'s box is its own')
  await draw()
  assert.equal(box().value, 'Half a thought')
  const { readDraft, draftKey } = await import('../web/app/imports/ui/components/comment-drafts.mjs')
  const key = draftKey({ userId: 'ana', slateId: 's1', nodeId: 'n1' })
  assert.equal(dom.window.sessionStorage.getItem(key), 'Half a thought', 'kept in the tab, for a reload')
  assert.equal(readDraft(draftKey({ userId: 'max', slateId: 's1', nodeId: 'n1' })), '', 'and shown to nobody else')
  await draw({ canComment: false })
  none(box())
  assert.match(document.querySelector('[data-comment-kept]').textContent, /Half a thought/)
  await draw()
  await press(button('Go'))
  assert.equal(box().value, '')
  assert.equal(dom.window.sessionStorage.getItem(key), null)
})

test('an edit that is refused stays in its box and says why', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  world.refuse = { 'comments.saveOwn': 'You can no longer comment on this slate, so the comment was not changed.' }
  await draw()
  await press(document.querySelector('[data-testid="EditIcon"]').closest('button'))
  const edit = [...document.querySelectorAll('textarea')].at(-1)
  await type('Better words', edit)
  await press(document.querySelector('[data-testid="DoneIcon"]').closest('button'))
  world.refuse = null
  assert.equal([...document.querySelectorAll('textarea')].at(-1).value, 'Better words')
  assert.match(store.get(globalMessage).text, /was not changed/)
  await press(document.querySelector('[data-testid="CancelIcon"]').closest('button'))
})

test('a reader of the slate (no comment role) sees the comments and whether they are resolved, never the input', async () => {
  world.me = { _id: 'g1', isAnonymous: true }
  await draw({ canComment: false })
  assert.equal(document.querySelectorAll('textarea').length, 0, 'no input')
  assert.equal(document.querySelectorAll('input[type="checkbox"]').length, 0, 'no resolve switch')
  assert.match(document.body.textContent, /Not Resolved/)
  assert.match(document.body.textContent, /You can read the comments here/)
})

test('by a project link for viewing: no comments, one line that says how to get them, and typed words stay readable', async () => {
  world.me = { ...PEOPLE[1], orgId: 'org2', isAnonymous: false }
  await draw({ projectKey: KEY })
  await type('Almost sent')
  const shown = COMMENTS.splice(0)
  try {
    // the link was lowered while the drawer was open: the comments go (Canvas.jsx commentsStopped)
    await draw({ projectKey: KEY, canComment: false, commentsHidden: true })
    none(box())
    assert.match(document.body.textContent, /This link does not show comments\. To read and write them, ask for a link for commenting, or an invitation to the project\./)
    assert.doesNotMatch(document.body.textContent, /You can read the comments here/)
    assert.match(document.querySelector('[data-comment-kept]').textContent, /Almost sent/)
    // someone with a view role of their own, on a slate that has none: nothing is kept from them
    await draw({ projectKey: KEY, canComment: false })
    assert.doesNotMatch(document.body.textContent, /This link does not show comments/)
    assert.match(document.body.textContent, /You can read the comments here/)
  } finally { COMMENTS.push(...shown) }
})

test('signing out forgets the words typed and not posted, in the tab too, and nothing else', async () => {
  const { draftKey, forgetDrafts, keepDraft, readDraft } = await import('../web/app/imports/ui/components/comment-drafts.mjs')
  const keys = ['n1', 'n2', 'n3'].map((nodeId) => draftKey({ userId: 'ana', slateId: 's1', nodeId }))
  for (const key of keys) keepDraft(key, 'Private words')
  dom.window.sessionStorage.setItem('something-else', 'stays')
  forgetDrafts()
  assert.deepEqual(keys.map((key) => readDraft(key)), ['', '', ''])
  assert.deepEqual(keys.map((key) => dom.window.sessionStorage.getItem(key)), [null, null, null])
  assert.equal(dom.window.sessionStorage.getItem('something-else'), 'stays')
})

test('a comment being started: refused, its words stay; posted, the drawer goes on with its bubble; one press is one comment', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  sessionStorage.clear()
  const started = []
  const starting = { nodeId: null, draft: { x: 12, y: 34 }, onStarted: (id) => started.push(id) }
  const type = async (text) => {
    const box = document.querySelector('textarea')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(box, text)
      box.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
  }
  const go = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Go')
  await draw(starting)
  await type('Start here')
  world.calls = []
  world.refuse = { 'comments.start': 'Your role on this slate does not include commenting.' }
  await act(async () => go().click())
  await wait(20)
  assert.equal(document.querySelector('textarea').value, 'Start here')
  assert.equal(store.get(globalMessage).text, world.refuse['comments.start'])
  assert.deepEqual(started, [])
  world.refuse = null
  const answer = globalThis.__paySheetTest.call
  globalThis.__paySheetTest.call = async (...args) => { const said = await answer(...args); return args[0] === 'comments.start' ? { commentId: 'k1', noteId: 'b1' } : said }
  try {
    await act(async () => { go().click(); go().click() })
    await wait(20)
  } finally { globalThis.__paySheetTest.call = answer }
  const calls = world.calls.filter((c) => c.name === 'comments.start')
  assert.deepEqual(calls.map((c) => c.args), Array(2).fill({ shareId: 'share1', x: 12, y: 34, text: 'Start here' }), 'the refused one, and one more')
  assert.ok(calls[0].options.idempotencyKey)
  assert.equal(calls[1].options.idempotencyKey, calls[0].options.idempotencyKey, 'the same words are the same try')
  assert.deepEqual(started, ['b1'])
  assert.equal(document.querySelector('textarea').value, '')
})
