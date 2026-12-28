import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { SITE_TITLE, pageTitle } from '../web/app/imports/ui/common/pageTitle.mjs'

// Every tab said the same words (design walk 2026-12-21): each page says which one it is.

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('each page says which one it is', () => {
  for (const [path, title] of [['/', 'My slates'], ['/projects', 'Projects'], ['/projects/a/b', 'Projects'], ['/team/slates', 'Team slates'], ['/team', 'Team'],
    ['/team/settings', 'Team settings'], ['/profile', 'Profile'], ['/integrations/', 'Integrations'], ['/library/mine', 'My library'], ['/new', 'New slate'], ['/login', 'Sign in']]) {
    assert.equal(pageTitle(path), `${title} · Slatebox`, path)
  }
  assert.equal(pageTitle('/somewhere'), 'Slatebox')
  assert.equal(pageTitle('/teamwork'), 'Slatebox', 'whole parts of an address only')
})

test('a page that names itself keeps its name', () => {
  for (const path of ['/library', '/library/retro', '/library/retro/play', '/courses', '/courses/new', '/draw']) assert.equal(pageTitle(path), null, path)
})

test("a slate's name shows only once the slate is open, never from its address or the server", () => {
  assert.equal(pageTitle('/canvas/abc123'), 'Slate · Slatebox')
  assert.equal(pageTitle('/canvas/abc123', { slate: 'Salaries 2027' }), 'Salaries 2027 · Slatebox')
  assert.equal(pageTitle('/projects', { slate: 'Salaries 2027' }), 'Projects · Slatebox')
  const canvas = app('imports/ui/pages/Canvas.jsx')
  // set from the slate the canvas holds, and cleared as it goes
  assert.match(canvas, /setSlateName\(slate\.current\?\.options\?\.name\)/)
  assert.match(canvas, /setSlateName\(''\)/)
  // the page the server sends for a slate's address names none
  assert.ok(app('client/main.html').includes(`<title>${SITE_TITLE}</title>`))
  const writers = readdirSync(new URL('../web/app/server/first-load/', import.meta.url)).filter((f) => /\.m?js$/.test(f)).filter((f) => /<title>\$\{[^}]*(slate|name)/i.test(app('server/first-load/' + f)))
  assert.deepEqual(writers, [])
})

test('it is there on every page, and a page being left never puts an old title back', () => {
  assert.match(app('client/main.jsx'), /<Suspense fallback=\{null\}><PageTitle \/>/)
  for (const f of readdirSync(new URL('../web/app/imports/ui/pages/', import.meta.url), { recursive: true }).filter((name) => /\.jsx$/.test(name))) assert.doesNotMatch(app('imports/ui/pages/' + f), /document\.title = before/, f)
})

test("a slate's name leaves the tab with the slate, before the next page has named itself", async () => {
  const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
  const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
  const dom = new JSDOM('<!doctype html><title>x</title><div id="root"></div>', { url: 'http://localhost/canvas/aaaa', pretendToBeVisual: true })
  for (const k of ['window', 'document', 'navigator', 'location', 'HTMLElement', 'Element', 'Node', 'Event', 'PopStateEvent']) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const React = (await import('app:react')).default
  const { act } = await import('app:react')
  const { createRoot } = await import('app:react-dom/client')
  const { Provider, createStore } = await import('app:jotai')
  const { default: PageTitle } = await import('../web/app/imports/ui/components/PageTitle.jsx')
  const { currentSlateName } = await import('../web/app/imports/ui/jotai/atoms.js')
  const { BrowserRouter, useNavigate } = await import('../web/app/imports/ui/router.js')
  const store = createStore()
  store.set(currentSlateName, 'Secret plan')
  let go = null
  const Go = () => { go = useNavigate(); return null }
  const root = createRoot(document.getElementById('root'))
  await act(async () => root.render(React.createElement(Provider, { store }, React.createElement(BrowserRouter, null, React.createElement(PageTitle), React.createElement(Go)))))
  assert.equal(document.title, 'Secret plan · Slatebox')
  await act(async () => { go('/library/not-there') })
  assert.equal(document.title, 'Slatebox')
  document.title = 'Retro · Slatebox library'
  await act(async () => { go('/library/not-there?copy=1') })
  assert.equal(document.title, 'Retro · Slatebox library', "a page's own title stands")
  await act(async () => root.unmount())
  dom.window.close()
})

test('what the first page can do without comes after it', () => {
  const eager = (path) => [...app(path).matchAll(/^import [^\n]*?'([^']+)'$/gm)].map((one) => one[1].replace(/^.*\//, ''))
  for (const [path, later] of [['client/main.jsx', ['PageTitle']], ['imports/ui/common/guarded.jsx', ['PageStopped']], ['imports/ui/components/EmptyState.jsx', ['BlankPicture']]]) {
    assert.deepEqual(eager(path).filter((name) => later.includes(name)), [], path)
  }
})
