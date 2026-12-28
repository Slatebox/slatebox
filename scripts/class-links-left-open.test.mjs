// Projects tells whoever got a teacher's class project that its link is open, and turns it off: the app's own component
// under jsdom. The server's half is in class-ends.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/class-links-left-open.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/projects', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'Event', 'MouseEvent'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = class { observe() {} disconnect() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let links = [], calls = [], refuse = null, user = { _id: 'sam' }
const server = async (name, input) => {
  calls.push([name, input])
  if (name === 'projects.openLinks') return links
  if (refuse) throw refuse
  return { projectId: input.projectId, owner: { userId: 'sam' }, link: { role: 'none', url: null }, grants: [] }
}
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => user?._id ?? null, user: () => user, subscribe: () => ({ ready: () => true }), watch: () => () => {}, collections: {}, call: server }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: ClassLinksLeftOpen } = await import('../web/app/imports/ui/components/projects/ClassLinksLeftOpen.jsx')

const wait = async () => { for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 10)) }) }
async function shown() {
  calls = []
  document.body.innerHTML = '<div id="root"></div>'
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(ClassLinksLeftOpen)))
  await wait()
  return { text: () => document.body.textContent, button: () => document.querySelector('button'), press: async () => { await act(async () => document.querySelector('button').click()); await wait() }, end: () => act(async () => root.unmount()) }
}

test('nothing is said to anyone with no such project, and a guest is not asked', async () => {
  let page = await shown()
  assert.equal(page.text(), '')
  await page.end()
  user = { _id: 'g', isAnonymous: true }
  page = await shown()
  assert.deepEqual([page.text(), calls], ['', []])
  await page.end()
  user = { _id: 'sam' }
})

test('the open link is named with what it lets people do; one press turns it off and says so', async () => {
  links = [{ projectId: 'p1', name: 'Algebra, period 2', role: 'editor' }]
  const page = await shown()
  assert.match(page.text(), /Anyone with the link can change “Algebra, period 2”/)
  assert.match(page.text(), /its teacher left the team\. It doesn't open for you, because you don't teach the class\./)
  assert.doesNotMatch(page.text(), /invitation/)
  assert.equal(page.button().getAttribute('aria-label'), 'Turn off link to “Algebra, period 2”')
  assert.equal(page.button().textContent, 'Turn off link', 'what is heard begins with what is read')
  refuse = Object.assign(new Error('x'), { error: 'too-many', reason: 'Wait a moment and try again.' })
  await page.press()
  assert.match(document.querySelector('[role="alert"]').textContent, /Wait a moment/)
  assert.ok(page.button(), 'it can be tried again')
  refuse = null
  await page.press()
  assert.deepEqual(calls.filter(([name]) => name === 'projects.share').at(-1)[1], { projectId: 'p1', link: 'none' })
  assert.equal(document.querySelector('[role="status"]').textContent, 'The link to “Algebra, period 2” is off.')
  assert.equal(page.button(), null)
  await page.end()
})

test('the invitations that end with the link are said by their number, before and after', async () => {
  for (const [invites, before, after] of [[1, /This also cancels 1 invitation nobody has used\./, 'The link to “Algebra” is off, and 1 invitation is canceled.'], [2, /This also cancels 2 invitations nobody has used\./, 'The link to “Algebra” is off, and 2 invitations are canceled.']]) {
    links = [{ projectId: 'p1', name: 'Algebra', role: 'viewer', invites }]
    const page = await shown()
    assert.match(page.text(), before)
    await page.press()
    assert.equal(document.querySelector('[role="status"]').textContent, after)
    await page.end()
  }
})

test('with the link off and invitations left, the notice is about them', async () => {
  for (const [invites, before, after] of [[1, '1 invitation to “Algebra” hasn\'t been used', 'The invitation to “Algebra” is canceled.'], [2, '2 invitations to “Algebra” haven\'t been used', 'The 2 invitations to “Algebra” are canceled.']]) {
    links = [{ projectId: 'p1', name: 'Algebra', role: null, invites }]
    const page = await shown()
    assert.ok(page.text().includes(before), page.text())
    assert.doesNotMatch(page.text(), /link/i)
    assert.equal(page.button().textContent, invites === 1 ? 'Cancel it' : 'Cancel them')
    assert.equal(page.button().getAttribute('aria-label'), invites === 1 ? 'Cancel it: the unused invitation to “Algebra”' : 'Cancel them: the unused invitations to “Algebra”')
    await page.press()
    assert.deepEqual(calls.filter(([name]) => name === 'projects.share').at(-1)[1], { projectId: 'p1', link: 'none' })
    assert.equal(document.querySelector('[role="status"]').textContent, after)
    await page.end()
  }
})
