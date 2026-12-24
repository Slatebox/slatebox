// A header menu with submenus, rendered (HeaderMenu.jsx and HeaderSubmenu.jsx, the app's own React and MUI, under jsdom):
// the keyboard on both levels, hover and press, one layer for a screen reader, and the sheet, where the submenu takes the
// lines' place. In a browser, with the slate's own lines: slate-menu.spec.mjs. What stands where: slate-menu.test.mjs.
// Assert on booleans and words, never on an element (node prints it with React's links to the whole tree).
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { default: MenuItem } = await import('app:@mui/material/MenuItem')
const { default: ListItemText } = await import('app:@mui/material/ListItemText')
const { default: HeaderMenu } = await import('../web/app/imports/ui/components/HeaderMenu.jsx')
const { default: HeaderSubmenu } = await import('../web/app/imports/ui/components/HeaderSubmenu.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const LINES = [{ key: 'rename', label: 'Rename' }, 'divider', { key: 'session', label: 'Run a session', items: [{ key: 'vote', label: 'Vote and timer', off: true }, { key: 'ideas', label: 'Private ideas' }] },
  { key: 'files', label: 'Import and export', items: [{ key: 'export', label: 'Export' }, { key: 'embed', label: 'Embed' }] }, { key: 'delete', label: 'Delete slate…' }]
test.after(() => win.close())
const pause = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })

let openAgain, close
// (it ends with its test, red or green: a menu left open keeps node running)
async function mount(t, { sheet = false } = {}) {
  const host = document.body.appendChild(document.createElement('div'))
  const button = document.body.appendChild(document.createElement('button'))
  button.focus()
  const did = []
  function Page() {
    const [open, setOpen] = React.useState(true)
    const line = (item) => h(MenuItem, { key: item.key, 'aria-disabled': item.off || undefined, onClick: item.off ? undefined : () => { setOpen(false); did.push(item.key) } }, h(ListItemText, { primary: item.label }))
    openAgain = () => setOpen(true)
    close = () => setOpen(false)
    return h(HeaderMenu, { label: 'Slate', sheet, anchorEl: button, open, onClose: () => { setOpen(false); did.push('closed') }, footer: 'More tools' }, (list) => h(HeaderSubmenu, { ...list, menu: 'slate', sheet, lines: LINES, line }))
  }
  const root = createRoot(host)
  let ended = false
  const done = async () => { if (ended) return; ended = true; await act(async () => root.unmount()); host.remove(); button.remove() }
  t.after(done)
  await act(async () => root.render(h(Page)))
  await pause(20)
  return { did, button, done }
}
const menus = () => [...document.querySelectorAll('[role="menu"]')].map((el) => el.getAttribute('aria-label'))
const item = (words) => [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === words)
const at = () => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent
const key = async (name) => { await act(async () => { document.activeElement.dispatchEvent(new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) }); await pause(5) }
const press = async (el, detail = 1) => { await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail })) }); await pause(5) }
const point = (el, x, y, type = 'pointermove', pointerType = 'mouse') => act(async () => {
  const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, relatedTarget: type === 'pointerout' ? document.body : null })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  el.dispatchEvent(event)
})

test('the keyboard: Right goes in, also to a line that is off; Left and Escape come back; the second Escape closes', async (t) => {
  const page = await mount(t)
  assert.equal(at(), 'Rename')
  await key('ArrowDown')
  assert.equal(at(), 'Run a session')
  assert.equal(document.activeElement.getAttribute('aria-expanded'), 'false')
  assert.equal(document.activeElement.getAttribute('aria-haspopup'), 'menu')
  await key('ArrowRight')
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  assert.equal(at(), 'Vote and timer')
  assert.equal(item('Run a session').getAttribute('aria-expanded'), 'true')
  assert.equal(document.getElementById(item('Run a session').getAttribute('aria-controls'))?.getAttribute('aria-label'), 'Run a session')
  // the same layer as the menu, so it is not hidden with the page behind it
  const layer = document.querySelector('[role="presentation"]')
  assert.ok([...document.querySelectorAll('[role="menu"]')].every((el) => layer.contains(el) && !el.closest('[aria-hidden="true"], [role="tooltip"]')))
  await key('ArrowDown'); assert.equal(at(), 'Private ideas')
  await key('ArrowDown'); assert.equal(at(), 'Vote and timer')
  await key('ArrowLeft'); assert.equal(at(), 'Run a session')
  assert.deepEqual(menus(), ['Slate'])
  await key('ArrowLeft'); assert.equal(at(), 'Run a session')
  await key('ArrowRight'); await key('Escape')
  assert.equal(at(), 'Run a session')
  assert.deepEqual([menus(), page.did], [['Slate'], []])
  await key('Escape')
  assert.deepEqual(page.did, ['closed'])
  assert.ok(document.activeElement === page.button, 'the focus is back where the menu was opened')
})

test('letters and Enter; a line of the submenu closes all of it; Tab closes from inside', async (t) => {
  let page = await mount(t)
  await key('i'); assert.equal(at(), 'Import and export')
  await key('Enter'); assert.equal(at(), 'Export')
  await key('e'); assert.equal(at(), 'Embed')
  await key('Enter')
  assert.deepEqual(page.did, ['embed'])
  assert.ok(document.activeElement === page.button)
  await page.done()
  page = await mount(t)
  await key('r'); await key('ArrowRight'); assert.equal(at(), 'Vote and timer')
  await key('Tab')
  assert.deepEqual(page.did, ['closed'])
  // opened again: the first level, with the keyboard on its first line
  await act(async () => openAgain())
  await pause(20)
  assert.deepEqual([menus(), at()], [['Slate'], 'Rename'])
})

test('opened again before it has faded, the menu starts on its first level', async (t) => {
  await mount(t)
  await key('ArrowDown'); await key('ArrowRight')
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  // both in one go: here a menu fades in no time, and one that is gone starts anew anyhow
  await act(async () => { flushSync(close); flushSync(openAgain) })
  await pause(20)
  assert.deepEqual(menus(), ['Slate'])
  assert.equal(item('Run a session').getAttribute('aria-expanded'), 'false')
})

test('a slow way to the submenu, over another line, keeps it; the line where the pointer rests takes it', async (t) => {
  await mount(t)
  await press(item('Run a session'))
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  document.querySelector('[role="menu"][aria-label="Run a session"]').closest('.MuiPaper-root').getBoundingClientRect = () => ({ left: 260, right: 480, top: 40, bottom: 240 })
  await point(item('Run a session'), 20, 60)
  // longer over that line than a submenu waits to close (300 ms)
  for (let i = 1; i <= 9; i += 1) { await point(item('Import and export'), 20 + i * 20, 60 + i * 5); await pause(55) }
  assert.deepEqual(menus(), ['Slate', 'Run a session'], 'on its way')
  await pause(400)
  assert.deepEqual(menus(), ['Slate', 'Import and export'], 'at rest')
})

test('the mouse: a calm hover opens, a passing one does not, another line closes; a press opens at once', async (t) => {
  const page = await mount(t)
  await point(item('Run a session'), 20, 60)
  await pause(60)
  await point(item('Delete slate…'), 20, 160)
  await pause(260)
  assert.deepEqual(menus(), ['Slate'], 'passing over it')
  await point(item('Run a session'), 20, 60)
  await pause(260)
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  assert.equal(at(), 'Rename', 'the keyboard stays where it was')
  await point(item('Rename'), 20, 20)
  await pause(120)
  assert.deepEqual(menus(), ['Slate', 'Run a session'], 'time to come back')
  await point(item('Run a session'), 21, 60)
  await pause(400)
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  await point(item('Import and export'), 20, 90)
  await pause(360)
  assert.deepEqual(menus(), ['Slate', 'Import and export'])
  await press(item('Run a session'))
  assert.deepEqual(menus(), ['Slate', 'Run a session'])
  await press(item('Vote and timer'))
  assert.deepEqual([menus(), page.did], [['Slate', 'Run a session'], []], 'an off line does nothing')
  // the arrows on the first level take it away
  await act(async () => item('Rename').focus())
  await key('ArrowDown')
  assert.deepEqual(menus(), ['Slate'])
  // a press with no pointer (a screen reader) goes in
  await press(item('Import and export'), 0)
  assert.equal(at(), 'Export')
})

test('leaving the menu closes the submenu, and the keyboard in it comes back to its line; a finger never closes one', async (t) => {
  const page = await mount(t)
  await key('ArrowDown'); await key('ArrowRight')
  assert.equal(at(), 'Vote and timer')
  await point(item('Run a session'), 20, 60, 'pointerout', 'touch')
  await pause(360)
  assert.equal(at(), 'Vote and timer')
  await point(item('Run a session'), 20, 60, 'pointerout')
  await pause(360)
  assert.deepEqual(menus(), ['Slate'])
  assert.equal(at(), 'Run a session')
})

test('the sheet: the submenu takes the lines\' place, with a line back on top; the foot is the first level\'s', async (t) => {
  const page = await mount(t, { sheet: true })
  assert.deepEqual(menus(), ['Slate'])
  const foot = () => getComputedStyle(document.querySelector('[data-menu-footer]')).display
  assert.notEqual(foot(), 'none')
  await press(item('Run a session'))
  assert.deepEqual(menus(), ['Run a session'])
  assert.equal(at(), 'Run a session, back to the slate menu')
  assert.equal(foot(), 'none')
  assert.ok(!item('Rename'))
  await press(item('Run a session'))
  assert.deepEqual(menus(), ['Slate'])
  assert.equal(at(), 'Run a session')
  await key('ArrowRight'); await key('Escape')
  assert.deepEqual([menus(), at(), page.did], [['Slate'], 'Run a session', []])
  await press(item('Import and export'))
  await press(item('Export'))
  assert.deepEqual(page.did, ['export'])
  assert.ok(document.activeElement === page.button)
})
