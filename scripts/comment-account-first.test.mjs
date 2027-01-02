// Comment pressed on a shared slate by someone without an account: the account is asked for before any note is placed, and
// once it is there the comment they asked for starts by itself, on that slate only, once (useCommentStart.js,
// comment-account.mjs). Putting the form away forgets it. The page's own hook, rendered with React in jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/comment-account-first.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const GUEST = { _id: 'g1', isAnonymous: true }
const MEMBER = { _id: 'g1', isAnonymous: false }
const world = { me: null, changed: new Set() }
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => world.me?._id ?? null, user: () => world.me, subscribe: () => ({ ready: () => true }),
  watch: (fn) => { world.changed.add(fn); return () => world.changed.delete(fn) }, call: async () => null,
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { MemoryRouter, useLocation } = await import('app:react-router')
const { registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: useCommentStart } = await import('../web/app/imports/ui/components/useCommentStart.js')
const words = await import('../web/app/imports/ui/components/comment-account.mjs')
const h = React.createElement
after(() => dom.window.close())

// The page: a Comment button, and what the slate was given.
async function page({ me, ...props }) {
  world.me = me
  const store = createStore()
  const placed = []
  const at = { path: null }
  function Page(extra) {
    at.path = useLocation().pathname + useLocation().search
    const press = useCommentStart({ shareId: 'share1', ready: true, may: true, add: () => placed.push('comment'), ...extra })
    return h('button', { onClick: press }, 'Comment')
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const draw = (extra = {}) => act(async () => root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/share1'] }, h(Page, { ...props, ...extra })))))
  await draw()
  return {
    placed, at, draw,
    press: () => act(async () => host.querySelector('button').click()),
    form: () => store.get(registrationDetails),
    close: () => act(async () => store.set(registrationDetails, (now) => ({ ...now, registrationOpen: false }))),
    become: (user) => act(async () => { world.me = user; world.changed.forEach((fn) => fn()) }),
    wait: (ms) => act(() => new Promise((r) => setTimeout(r, ms))),
    leave: async () => { await act(async () => root.unmount()); host.remove() },
  }
}

test('someone with an account starts a comment at once', async () => {
  const p = await page({ me: MEMBER })
  await p.press()
  assert.deepEqual(p.placed, ['comment'])
  assert.notEqual(p.form()?.registrationOpen, true)
  await p.leave()
})

test('a guest is asked for the account first, with nothing placed; once it is there the comment starts, once', async () => {
  const p = await page({ me: GUEST })
  await p.press()
  assert.deepEqual(p.placed, [], 'no bubble before the account')
  assert.equal(p.form().registrationOpen, true)
  assert.equal(p.form().registrationMessage, words.COMMENT_ACCOUNT_WORDS.message)
  assert.equal(p.form().returnAfterSave, true)
  assert.equal(p.form().signInReturn, '/canvas/share1', 'signing in to an account they have comes back here')
  await p.become(MEMBER)
  assert.deepEqual(p.placed, [], 'not under the open form')
  await p.close()
  assert.deepEqual(p.placed, ['comment'])
  await p.leave()
  // the page again later: nothing starts by itself
  const again = await page({ me: MEMBER })
  assert.deepEqual(again.placed, [])
  await again.leave()
})

test('signed in to an account they have and back on the slate: the comment starts once it is drawn, for someone who may comment', async () => {
  const p = await page({ me: GUEST })
  await p.press()
  await p.close()
  await p.leave() // off to the sign-in page
  const other = await page({ me: MEMBER, shareId: 'share2' })
  assert.deepEqual(other.placed, [], 'another slate is not the one')
  await other.leave()
  const back = await page({ me: MEMBER, ready: false })
  assert.deepEqual(back.placed, [], 'the slate is not drawn yet')
  await back.draw({ ready: true })
  assert.deepEqual(back.placed, ['comment'])
  await back.leave()
  const again = await page({ me: GUEST })
  await again.press()
  await again.leave()
  const reader = await page({ me: MEMBER, may: false })
  assert.deepEqual(reader.placed, [], 'someone who may only look')
  await reader.draw({ may: true })
  assert.deepEqual(reader.placed, [])
  await reader.leave()
})

test('the form put away without an account: a later sign-up places no comment', async () => {
  const p = await page({ me: GUEST })
  await p.press()
  await p.close()
  await p.wait(1700)
  await p.become(MEMBER)
  assert.deepEqual(p.placed, [])
  await p.leave()
})

test('a visitor with no session at all goes to the sign-up page that comes back to the slate', async () => {
  const p = await page({ me: null })
  await p.press()
  assert.deepEqual(p.placed, [])
  assert.equal(p.at.path, '/signup?slate=share1')
  await p.leave()
  const back = await page({ me: MEMBER })
  assert.deepEqual(back.placed, ['comment'])
  await back.leave()
})

test('the wish lasts half an hour, and blocked or junk storage never starts a comment', () => {
  const kept = new Map()
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }
  words.keepCommentWish(storage, 's', 1000)
  assert.equal(words.takeCommentWish(storage, 's', 1000 + words.COMMENT_WISH_MS + 1), false)
  assert.equal(kept.size, 0)
  kept.set(words.COMMENT_WISH_KEY, '{oops')
  assert.equal(words.takeCommentWish(storage, 's'), false)
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  words.keepCommentWish(blocked, 's')
  assert.equal(words.takeCommentWish(blocked, 's'), false)
})

test('every Comment button of the canvas goes through it', () => {
  const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /comment=\{viewComment \? startComment : null\}/, 'the phone\'s bar')
  assert.match(canvas, /<AddTools [^\n]*onComment=\{startComment\}/, '+ Add')
  assert.match(canvas, /<QuickNodeActions\n[^>]*onComment=\{startComment\}/, 'the computer\'s dock')
  assert.equal(canvas.match(/key: 'comment'/g).length, 1, 'one place adds the note')
  for (const file of ['components/node/QuickNodeActions.jsx', 'components/stylebar/AddTools.jsx']) {
    assert.match(ui(file), /if \(shape\.key === 'comment'\) \{[\s\S]{0,120}onComment\??\.?\(\)\n\s*return\n/, file)
  }
})

test('Add Comment on a computer: its icon is drawn, it asks what the page gave it, and it ends before the zoom pill', async () => {
  const { default: AddCommentButton, ADD_COMMENT_WIDTH } = await import('../web/app/imports/ui/components/node/AddCommentButton.jsx')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  let presses = 0
  await act(async () => root.render(h(AddCommentButton, { onPress: () => { presses += 1 } })))
  const button = host.querySelector('button')
  assert.equal(button.getAttribute('aria-label'), 'Add Comment')
  assert.ok(button.querySelector('svg path'), 'the icon')
  assert.match(button.textContent, /^Comment$/)
  await act(async () => button.click())
  assert.equal(presses, 1)
  // the pill stands 76 px from the canvas's right edge (main.css), the button 8 px
  const css = readFileSync(new URL('../web/app/imports/ui/common/main.css', import.meta.url), 'utf8')
  const pill = Number(/#slateCanvas \.slatebox-zoom-slider\{left:auto!important;right:(\d+)px!important/.exec(css)[1])
  assert.ok(8 + ADD_COMMENT_WIDTH + 8 <= pill, 'room between them')
  assert.ok(ADD_COMMENT_WIDTH >= 44)
  const dock = readFileSync(new URL('../web/app/imports/ui/components/node/QuickNodeActions.jsx', import.meta.url), 'utf8')
  assert.match(dock, /if \(commentAccessOnly\) return <AddCommentButton onPress=\{onComment\} \/>/)
  await act(async () => root.unmount())
  host.remove()
})
