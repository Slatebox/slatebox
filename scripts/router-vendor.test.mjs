// The browser's cut-down React Router (web/app/imports/ui/router.vendor.mjs, made by scripts/router-vendor.mjs) routes as
// the package does: the same pages for the same addresses, links, navigate(), search params, a redirect, back, and the
// navigation type, rendered under jsdom with the app's React, one router after the other on the same window.
// Run: node --test scripts/router-vendor.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'MouseEvent', 'PopStateEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = appRequire('react')
const { createRoot } = appRequire('react-dom/client')
const { act } = React
const h = React.createElement

const vendor = await import(new URL('../web/app/imports/ui/router.vendor.mjs', import.meta.url).href)
const pkg = await import(pathToFileURL(appRequire.resolve('react-router')).href)

// A small app over every name the app imports from the router.
function routes(R) {
  const Home = () => h('main', null, h('h1', null, 'home'), h(R.Link, { to: '/a/42?x=1', id: 'go' }, 'to a'))
  const Item = () => {
    const { id } = R.useParams()
    const [params, setParams] = R.useSearchParams()
    const location = R.useLocation()
    const type = R.useNavigationType()
    const navigate = R.useNavigate()
    return h('main', null,
      h('p', { id: 'state' }, `id=${id} x=${params.get('x')} path=${location.pathname}${location.search} type=${type}`),
      h('button', { id: 'more', onClick: () => setParams({ x: String(Number(params.get('x')) + 1) }) }, 'more'),
      h('button', { id: 'away', onClick: () => navigate('/b') }, 'away'),
      h('button', { id: 'back', onClick: () => navigate(-1) }, 'back'))
  }
  return h(R.BrowserRouter, null, h(R.Routes, null,
    h(R.Route, { path: '/', element: h(Home) }),
    h(R.Route, { path: '/a/:id', element: h(Item) }),
    h(R.Route, { path: '/b', element: h(R.Navigate, { to: '/a/7?x=5', replace: true }) }),
    h(R.Route, { path: '*', element: h('p', null, 'nothing here') })))
}

const click = (id) => act(async () => { document.getElementById(id).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })) })
// (going back is told by popstate, whenever that comes: the routers heard it first, having listened before this did)
const goBack = (go) => act(async () => {
  const popped = new Promise((resolve) => win.addEventListener('popstate', resolve, { once: true }))
  await go()
  await popped
})

/** What a person sees, step by step, with router R. */
async function walk(R) {
  win.history.replaceState(null, '', '/')
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const seen = []
  const look = () => seen.push(`${win.location.pathname}${win.location.search} | ${host.textContent}`)
  await act(async () => { root.render(routes(R)) }); look()
  await click('go'); look()
  await click('more'); look()
  await click('away'); look()
  await goBack(() => win.history.back()); look()
  await goBack(() => click('back')); look()
  await act(async () => { win.history.pushState(null, '', '/nowhere'); win.dispatchEvent(new win.PopStateEvent('popstate')) }); look()
  await act(async () => root.unmount())
  host.remove()
  return seen
}

test('the cut-down router routes as the package does', async () => {
  const want = await walk(pkg)
  const got = await walk(vendor)
  assert.deepEqual(got, want)
  // and the walk did what it says (the two agreeing on nothing would prove nothing)
  assert.deepEqual(want.map((line) => line.split(' | ')[0]), ['/', '/a/42?x=1', '/a/42?x=2', '/a/7?x=5', '/a/42?x=2', '/a/42?x=1', '/nowhere'])
  assert.match(want[1], /id=42 x=1 path=\/a\/42\?x=1 type=PUSH/)
  assert.match(want[3], /id=7 x=5 path=\/a\/7\?x=5 type=REPLACE/)
  assert.match(want[4], /id=42 x=2 .*type=POP/)
  assert.match(want[5], /id=42 x=1 .*type=POP/)
  assert.match(want[6], /nothing here/)
})
