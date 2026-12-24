// The control bar of a published presentation (/present/<id>), rendered: Present.jsx with its own theme in jsdom, the deck
// from a stand-in presentations.forPlayer. The bar names the theme color shell.main; the page's theme had none, so the bar
// of a talk without a style stood without a color, white on a white slate, under its white arrows, title and link.
// Every word has 4.5 to 1 against what it stands on and every arrow 3 to 1 (Play is not read here: its color is a CSS
// variable, which this jsdom does not resolve, on a dark disc of its own). A styled talk's bar is a dark glass, deeper
// over a light slate, so its white words and arrows can be read there too.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
// (a deck on the slate's own notes: the stage is a stand-in, the bar is not; useCanvasTheme.js names a folder of MUI's,
// which is the one copy the .jsx files require)
const muiStyles = pathToFileURL(appRequire.resolve('@mui/material/styles')).href
registerHooks({
  resolve: (spec, context, next) => (spec.endsWith('/liveDeckStack.mjs') ? { url: 'stand-in:deck', shortCircuit: true, format: 'commonjs' }
    : spec === '@mui/material/styles' ? { url: muiStyles, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url === 'stand-in:deck' ? { format: 'commonjs', shortCircuit: true, source: 'exports.mountPresentation = async () => ({ setInset() {}, goTo: async () => {}, destroy() {}, resize() {} })' } : next(url, context)),
})

const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/present/abc12' })
let width = 1440
dom.window.matchMedia = (query) => {
  const most = /max-width:\s*([\d.]+)px/.exec(query), least = /min-width:\s*([\d.]+)px/.exec(query)
  return { matches: Boolean((most || least) && (!most || width <= Number(most[1])) && (!least || width >= Number(least[1]))), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }
}
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection', 'matchMedia']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { Meteor } = await import('meteor/meteor')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { MemoryRouter, Route, Routes } = await import('../web/app/imports/ui/router.js')
const { default: Present } = await import('../web/app/imports/ui/pages/Present.jsx')
const { STYLES } = await import('../web/app/imports/ui/components/presentations/presentationStyles.mjs')
const { isMobileOrTouchDevice } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

const ids = ['a', 'b', 'c']
const viewpoints = ids.map((id, k) => ({ nodeIds: [id], x: k * 300, y: 0, scale: 1, rotation: 0, narrative: `Step ${k + 1}` }))
const drawing = {
  name: 'How the shop works', background: '#ffffff', viewpoints,
  presentationData: { nodes: ids.map((id, k) => ({ nodeId: id, metrics: { bbox: { x: k * 300, y: 0, width: 200, height: 100 }, rotation: 0 } })) },
  svg: `<svg width="1000" height="200">${ids.map((id) => `<g data-node-id="${id}"><rect/></g>`).join('')}</svg>`,
}
const slate = (style) => JSON.stringify({
  options: { containerStyle: { backgroundColor: '#ffffff' }, ...(style && { style: { id: style } }) },
  nodes: ids.map((id, k) => ({ options: { id, text: id, xPos: k * 300, yPos: 0, width: 200, height: 100 }, relationships: { associations: [] } })),
})
const steps = viewpoints.map((point, k) => ({ ...point, layout: 'group', box: { x: k * 300, y: 0, width: 200, height: 100 }, lit: point.nodeIds, own: [], hide: [], camera: { fill: 0.86, roll: 0 }, reveal: 'fade', duration: 3000, kicker: '' }))
// (as published after Revert to original, or by the library: the camera over the slate, with a style or with none)
const onSlate = (style) => ({ name: drawing.name, background: '#ffffff', viewpoints: steps, slateJSON: slate(style), deck: { version: 5, style: style ? { id: style } : null, decor: [], steps } })

let row = null
Meteor.methods({ [CONSTANTS.methods.presentations.forPlayer]: () => ({ presentation: row }) })

async function open(presentation, at) {
  row = presentation
  width = at
  const store = createStore()
  store.set(isMobileOrTouchDevice, false)
  const host = document.getElementById('host')
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(MemoryRouter, { initialEntries: ['/present/abc12'] }, React.createElement(Routes, null, React.createElement(Route, { path: '/present/:slateShareId', element: React.createElement(Present) }))))) })
  for (let i = 0; i < 40 && !host.querySelector('[aria-label="Next"]'); i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 25) }) })
  const next = () => act(async () => { host.querySelector('[aria-label="Next"]').click() })
  return { bar: host.querySelector('.sb-presentation-controls'), host, next, close: () => act(async () => root.unmount()) }
}

const NAMED = { white: '#fff', black: '#000', transparent: 'rgba(0,0,0,0)' }
const rgba = (named) => { const text = NAMED[named] ?? named; const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1]; if (hex) return [...(hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)).map((c) => parseInt(c, 16)), 1]; const n = /^rgba?\(([^)]+)\)$/.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean).map(Number); return n ? [n[0], n[1], n[2], n[3] ?? 1] : null }
/** What an element stands on: the backgrounds from it up to the first whole one, over white. */
function ground(el) {
  const over = []
  for (let at = el; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).backgroundColor); if (c?.[3]) over.push(c); if (c?.[3] === 1) break }
  return over.reverse().reduce((under, [r, g, b, a]) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a)), [255, 255, 255])
}
const light = (rgb) => { const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** An element's own color, else the one it inherits (this jsdom inherits none itself). */
const ink = (el) => { for (let at = el; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).color); if (c) return c.slice(0, 3) } return [0, 0, 0] }
const contrast = (el) => { const [x, y] = [light(ink(el)), light(ground(el))].sort((a, b) => b - a); return (x + 0.05) / (y + 0.05) }

for (const [kind, presentation] of [['its drawing', drawing], ['its own notes, as after Revert to original', onSlate(null)]]) for (const at of [1440, 390]) {
  test(`a talk without a style, played over ${kind}, at ${at}: words 4.5 to 1, arrows 3 to 1`, async () => {
    const page = await open(presentation, at)
    try {
      const { bar } = page
      assert.ok(bar, 'the bar is there')
      await page.next() // both arrows
      const title = [...bar.querySelectorAll('h6')].find((el) => el.textContent === drawing.name)
      const link = [...bar.querySelectorAll('a')].find((el) => /Create your own/.test(el.textContent))
      const words = { title, count: bar.querySelector('.sb-presentation-steps'), ...(at === 1440 && { link }) }
      for (const [name, el] of Object.entries(words)) { assert.ok(el, `${name} is in the bar`); assert.ok(contrast(el) >= 4.5, `${name}: ${contrast(el).toFixed(1)} to 1`) }
      for (const name of ['Previous', 'Next']) { const el = bar.querySelector(`[aria-label="${name}"]`); assert.ok(el, name); assert.ok(contrast(el) >= 3, `${name}: ${contrast(el).toFixed(1)} to 1`) }
    } finally { await page.close() }
  })
}

// What the bar's glass stands on, which this jsdom has no picture of: the style's own ground, or a white note under it.
const over = (glass, under) => { const [r, g, b, a] = rgba(glass); return [r, g, b].map((v, i) => v * a + rgba(under)[i] * (1 - a)) }
const against = (one, two) => { const [x, y] = [light(one), light(two)].sort((a, b) => b - a); return (x + 0.05) / (y + 0.05) }
const DARK = ['voyage', 'stage', 'neon', 'blueprint'], LIGHT = ['editorial', 'sketch', 'journey', 'calm']

test('a styled talk: every word of its bar 4.5 to 1 and every arrow 3 to 1, on a dark style and on a light one', async () => {
  assert.deepEqual([...DARK, ...LIGHT].sort(), Object.keys(STYLES).sort(), 'every style is one of the two')
  for (const [id, style] of Object.entries(STYLES)) for (const at of [1440, 390]) {
    const page = await open(onSlate(id), at)
    try {
      await page.next()
      const glass = getComputedStyle(page.bar).backgroundColor
      const link = [...page.bar.querySelectorAll('a')].find((el) => /Create your own/.test(el.textContent))
      assert.equal(Boolean(link), at === 1440)
      const parts = { ...(link && { link: [link, 4.5] }), Previous: [page.bar.querySelector('[aria-label="Previous"]'), 3], Next: [page.bar.querySelector('[aria-label="Next"]'), 3], bar: [page.bar, 4.5] }
      // (a camera keeps a talk's notes above the bar; a light style's glass holds over a white one as well)
      for (const ground of [style.bg, ...(LIGHT.includes(id) ? ['#ffffff'] : [])]) for (const [name, [el, least]] of Object.entries(parts)) {
        const got = against(ink(el), over(glass, ground))
        assert.ok(got >= least, `${id} at ${at}, ${name} over ${ground}: ${got.toFixed(2)} to 1`)
      }
    } finally { await page.close() }
  }
})

test('the dark styles keep their bar as it was, the light ones their white arrows: only the glass is deeper', async () => {
  for (const [id, style] of Object.entries(STYLES)) for (const at of [1440, 390]) {
    const page = await open(onSlate(id), at)
    try {
      const look = getComputedStyle(page.bar)
      assert.deepEqual(rgba(look.backgroundColor), [0, 0, 0, DARK.includes(id) ? 0.38 : 0.64], `${id} at ${at}`)
      if (DARK.includes(id)) assert.deepEqual(rgba(look.color), rgba(style.chrome.ink), `${id} at ${at}`)
      assert.deepEqual(rgba(getComputedStyle(page.bar.querySelector('[aria-label="Next"]')).color), [255, 255, 255, 1], `${id} at ${at}`)
    } finally { await page.close() }
  }
})

test('a style on a ground of the person\'s own: the glass goes by that ground', async () => {
  for (const [id, bg, alpha] of [['voyage', '#fdf6e3', 0.64], ['sketch', '#101418', 0.38]]) {
    const deck = onSlate(id)
    const page = await open({ ...deck, deck: { ...deck.deck, style: { id, overrides: { bg } } } }, 1440)
    try { assert.equal(rgba(getComputedStyle(page.bar).backgroundColor)[3], alpha, `${id} on ${bg}`) } finally { await page.close() }
  }
})
