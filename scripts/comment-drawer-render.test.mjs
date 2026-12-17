// The comment drawer, rendered (the app's own CommentDrawer.jsx, React and MUI, in jsdom): its "@" list is the team's
// names (an array, never a promise: the drawer's tracker was async, so the list was a promise and stayed empty), the
// writer and guest accounts left out; a visitor asks for the slate's team's names (orgUsersForGuest), a teammate does
// not; the comments are listed newest first; the resolve switch resolves through comments.resolve.
// The rules: comment-members.test.mjs. The guard on every tracker: no-async-trackers.test.mjs.
// The browser proof: comment-drawer.spec.mjs.
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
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
  callAsync: (n, a) => h().call(n, a), isClient: true, isServer: false, startup: (f) => f() }`,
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
export const Mention = ({ data }) => React.createElement('output', { 'data-mention-list': Array.isArray(data) ? JSON.stringify(data) : 'not a list: ' + Object.prototype.toString.call(data) })`,
      }
    }
    return next(url, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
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
  call: async (name, args) => { world.calls.push({ name, args }); return { 'comments.resolve': { resolved: 2 }, 'comments.add': { commentId: 'k9' } }[name] ?? false },
  collections: { comments: () => COMMENTS.slice().sort((a, b) => b.timestamp - a.timestamp) },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider } = await import('app:jotai')
const { default: CommentDrawer } = await import('../web/app/imports/ui/components/CommentDrawer.jsx')
// the author's own write of whom the comment names (Comments.allow update)
const { Comments } = await import('../web/app/imports/api/common/models.js')
Comments.updateAsync = async (selector, modifier) => { world.calls.push({ name: 'Comments.update', args: { selector, modifier } }); return 1 }

const host = document.getElementById('root')
const root = createRoot(host)
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)))
const props = { shareId: 'share1', orgId: 'org1', slateId: 's1', slateName: 'Plan', nodeId: 'n1', open: true, closeDrawer() {} }
async function draw(extra = {}) {
  await act(async () => root.render(React.createElement(Provider, null, React.createElement(CommentDrawer, { ...props, ...extra }))))
  await wait(30)
}
const mentionList = () => document.querySelector('[data-mention-list]')?.getAttribute('data-mention-list')

test('a teammate: "@" offers the team by name (a list, not a promise), never the writer or a guest; comments newest first', async () => {
  world.me = { ...PEOPLE[0], orgId: 'org1' }
  world.subs = []
  await draw()
  const list = mentionList()
  assert.ok(list && !list.startsWith('not a list'), `the drawer gives its mention input a list (got ${list})`)
  assert.deepEqual(JSON.parse(list), [{ id: 'max', display: 'Max Lee' }, { id: 'zed', display: 'zed' }])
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
  assert.deepEqual(world.calls.map((c) => c.name), ['comments.add', 'Comments.update', 'messages.recreateMessagesForComment'])
  assert.deepEqual(world.calls[0].args, { shareId: 'share1', noteId: 'n1', text: 'Thanks @[Max Lee](max) for this' })
  assert.deepEqual(world.calls[1].args, { selector: { _id: 'k9' }, modifier: { $set: { mentionedTeamMembers: ['max'] } } })
  assert.equal(world.calls[2].args.commentId, 'k9')
})

test('a guest on a shared slate: the drawer asks for the slate\'s team\'s names, and "@" lists them', async () => {
  world.me = { _id: 'g1', isAnonymous: true }
  world.subs = []
  await draw()
  assert.deepEqual(world.subs.filter((s) => s.name === 'orgUsersForGuest').at(-1)?.args, { orgId: 'org1', slateId: 's1' })
  assert.deepEqual(JSON.parse(mentionList()).map((m) => m.id), ['ana', 'max', 'zed'])
  assert.match(document.body.textContent, /A later one.*First thought/)
})

test('a reader of the slate (no comment role) sees the comments and whether they are resolved, never the input', async () => {
  world.me = { _id: 'g1', isAnonymous: true }
  await draw({ canComment: false })
  assert.equal(document.querySelectorAll('textarea').length, 0, 'no input')
  assert.equal(document.querySelectorAll('input[type="checkbox"]').length, 0, 'no resolve switch')
  assert.match(document.body.textContent, /Not Resolved/)
  assert.match(document.body.textContent, /You can read the comments here/)
})
