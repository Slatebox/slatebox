// The control bar of a published presentation (/present/<id>), rendered: Present.jsx with its own theme in jsdom, the deck
// from a stand-in presentations.forPlayer. The bar names the theme color shell.main; the page's theme had none, so the bar
// of a talk without a style stood without a color, white on a white slate, under its white arrows, title and link.
// Every word has 4.5 to 1 against what it stands on and every arrow 3 to 1 (Play is not read here: its color is a CSS
// variable, which this jsdom does not resolve, on a dark disc of its own). A styled talk's bar is a dark glass, deeper
// over a light slate, so its white words and arrows can be read there too.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { none } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
// (a deck on the slate's own notes: the stage is a stand-in, the bar is not; useCanvasTheme.js names a folder of MUI's,
// which is the one copy the .jsx files require)
const muiStyles = pathToFileURL(appRequire.resolve('@mui/material/styles')).href
registerHooks({
  resolve: (spec, context, next) => (spec.endsWith('/liveDeckStack.mjs') ? { url: 'stand-in:deck', shortCircuit: true, format: 'module' }
    : spec === '@mui/material/styles' ? { url: muiStyles, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url === 'stand-in:deck' ? { format: 'module', shortCircuit: true, source: 'export const mountPresentation = async ({ deck }) => { globalThis.playedDeck = deck; return { setInset() {}, setWords() {}, goTo: async (...asked) => { globalThis.went?.push(asked) }, byHand() { globalThis.went?.push("by hand") }, destroy() {}, resize() {} } }' } : next(url, context)),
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
const { emphasis } = await import('../web/app/imports/ui/components/presentations/livePresenter.mjs')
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
Meteor.methods({ [CONSTANTS.methods.presentations.forPlayer]: () => ({ presentation: row }), [CONSTANTS.methods.madeWith.status]: () => ({ enabled: true }) })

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

// ---- a published design (designPlay.mjs) ----
const page = (id, k, more = {}) => ({ options: { id, text: '', xPos: k * 900, yPos: 0, width: 816, height: 1056, page: { v: 1, unit: 'in', w: 8.5, h: 11 }, ...more }, relationships: { associations: [] } })
const words = (id, on, k, text) => ({ options: { id, text, xPos: k * 900 + 40, yPos: 200, width: 700, height: 100, ...(on && { pageId: on }) }, relationships: { associations: [] } })
const FLYER = [page('p1', 0), words('head', 'p1', 0, 'Lost cat'), words('call', 'p1', 0, 'Call 555-0142'), words('name', 'p1', 0, 'Biscuit')]
/** A design as it is published: a look, and the steps Present made of its notes. */
const design = (nodes, more = {}) => {
  const told = [nodes.map(({ options }) => options.id), ...nodes.slice(1).map(({ options }) => [options.id]), nodes.map(({ options }) => options.id)].map((nodeIds, k) => ({ nodeIds, narrative: `Words of the presenter ${k}`, duration: 3000 }))
  return { name: 'flyer — automatic', background: '#ffffff', showNarrative: true, viewpoints: told, direction: { style: { id: 'editorial' }, steps: told }, slateJSON: JSON.stringify({ options: { name: 'flyer', containerStyle: { backgroundColor: '#ffffff' } }, nodes }), ...more }
}
const settled = () => act(async () => { await new Promise((r) => { setTimeout(r, 60) }) })
const shown = (host) => host.textContent.replace(/\s+/g, ' ')

for (const at of [1440, 390]) for (const [kind, row] of [['', design(FLYER)], [', of one line', { ...design(FLYER.slice(0, 2)), direction: undefined, svg: drawing.svg }], [', set to play by itself', design(FLYER, { autoplayOnPublish: true })]]) {
  test(`a published design of one page${kind} is the page alone, at ${at}: no steps, no counter, no presenter's words, no "automatic"`, async () => {
    const got = await open(row, at)
    try {
      await settled()
      for (const label of ['Next', 'Previous', 'Restart', 'Play presentation', 'Pause presentation']) none(got.host.querySelector(`[aria-label="${label}"]`), label)
      none(got.host.querySelector('.sb-presentation-steps'), 'a counter')
      assert.doesNotMatch(shown(got.host), /automatic|\d \/ \d|Words of the presenter/)
      assert.match(shown(got.host), /Made with Slatebox/, 'whoever looks at it can make their own')
      assert.deepEqual(globalThis.playedDeck.steps.map((step) => [step.nodeIds, step.narrative]), [[JSON.parse(row.slateJSON).nodes.map(({ options }) => options.id), '']])
    } finally { await got.close() }
  })
}

test('a published design of several pages goes page by page and counts pages', async () => {
  const got = await open(design([page('back', 1), words('b', 'back', 1, 'Parking behind the barn'), ...FLYER, page('map', 2), words('m', 'map', 2, 'The way there')]), 1440)
  try {
    await settled()
    const count = () => got.host.querySelector('.sb-presentation-steps')?.textContent
    assert.equal(count(), '1 / 3')
    await got.next()
    assert.equal(count(), '2 / 3')
    await got.next()
    assert.equal(count(), '3 / 3')
    none(got.host.querySelector('[aria-label="Next"]'), 'Next on the last page')
    assert.doesNotMatch(shown(got.host), /automatic|Words of the presenter/)
    assert.deepEqual(globalThis.playedDeck.steps.map((step) => step.nodeIds[0]), ['p1', 'back', 'map'])
    // the page beside it is no part of what is looked at: on a wide screen it stood there, cut off and dimmed in parts
    const ids = ['p1', 'head', 'call', 'name', 'back', 'b', 'map', 'm'], floors = new Map(ids.map((id) => [id, 0.6]))
    const seen = globalThis.playedDeck.steps.map((_, k) => [...emphasis(globalThis.playedDeck, k, ids, { floors })].filter(([, level]) => level > 0).map(([id, level]) => `${id} ${level}`))
    assert.deepEqual(seen, [['p1 1', 'head 1', 'call 1', 'name 1'], ['back 1', 'b 1'], ['map 1', 'm 1']])
  } finally { await got.close() }
})

test('pages moved on an open slate play in the order they stand in now, not in the one stored before the move', async () => {
  // an open canvas moves x and y and lets xPos and yPos go stale: these say p1, back, map; on the slate it is map, p1, back
  const moved = [page('p1', 0, { x: 900, y: 0 }), ...FLYER.slice(1), page('back', 1, { x: 1800, y: 0 }), words('b', 'back', 1, 'Parking behind the barn'), page('map', 2, { x: 0, y: 0 }), words('m', 'map', 2, 'The way there')]
  const got = await open(design(moved), 1440)
  try {
    await settled()
    assert.deepEqual(globalThis.playedDeck.steps.map((step) => step.nodeIds[0]), ['map', 'p1', 'back'])
  } finally { await got.close() }
})

test('steps somebody made by hand, a step in 3D, and a slate with more on it than pages play as they were made', async () => {
  const lifted = design(FLYER)
  lifted.viewpoints = lifted.viewpoints.map((step, k) => (k === 1 ? { ...step, lift: { tilt: 40 } } : step))
  for (const [why, row] of [['by hand', design(FLYER, { viewpointsManuallyChanged: { updated: [1], deleted: [] } })], ['3D', lifted], ['a note beside the page', design([...FLYER, words('loose', null, 2, 'A plan')])]]) {
    const got = await open(row, 1440)
    try {
      await settled()
      assert.match(got.host.querySelector('.sb-presentation-steps')?.textContent ?? '', /^0 \/ [45]$/, why)
      assert.equal(globalThis.playedDeck.steps.length, row.viewpoints.length, why)
    } finally { await got.close() }
  }
})

test('a step that is back in 2D is no step in 3D: the design plays as the page it is', async () => {
  const flat = design(FLYER)
  flat.viewpoints = flat.viewpoints.map((step, k) => (k === 1 ? { ...step, lift: { off: true, chosen: '2d', tilt: 40 } } : step))
  const got = await open(flat, 1440)
  try {
    await settled()
    assert.equal(globalThis.playedDeck.pages, true)
    assert.equal(globalThis.playedDeck.steps.length, 1)
  } finally { await got.close() }
})

// ---- the words of its steps (server/methods/published-deck.mjs) ----
const BEFORE = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/published-rows/2.78.0.json.gz', import.meta.url))))
const linesOf = async (row, at) => {
  const got = await open({ ...row, showNarrative: row.showNarrative ?? true }, at), lines = []
  try {
    await settled()
    for (let k = 0; k < 4; k += 1) { lines.push([...got.host.querySelectorAll('.sb-presentation-narrative')].map((el) => el.textContent).join('|')); if (got.host.querySelector('[aria-label="Next"]')) await got.next() }
    return lines.filter(Boolean)
  } finally { await got.close() }
}
for (const at of [1440, 390]) test(`one published before its steps' words were shown shows its visitors none, in a style and without, at ${at}; published since, it does`, async () => {
  for (const [name, { row }] of Object.entries(BEFORE)) assert.deepEqual(await linesOf(row, at), [], name)
  const { row } = BEFORE['planned by the agent']
  assert.ok((await linesOf({ ...row, stepWords: true }, at)).some((line) => /What the agent says at 1/.test(line)))
  assert.deepEqual(await linesOf({ ...row, stepWords: true, showNarrative: false }, at), [], 'its owner turned them off')
  assert.deepEqual(await linesOf({ ...BEFORE['in stage'].row, stepWords: true }, at), [], 'a style has them on the slate')
})

test('playing by itself, each step is told how long it stays; by hand none is, and once it is stopped the stage hears of that', async () => {
  const page = await open(onSlate('stage'), 390), press = (name) => act(async () => { page.host.querySelector(`[aria-label="${name}"]`).click(); await new Promise((r) => { setTimeout(r, 80) }) })
  const moves = () => globalThis.went.filter((one) => one !== 'by hand').map(([index, how]) => [index, how?.time ?? null])
  try {
    globalThis.went = []
    await page.next()
    assert.deepEqual(moves(), [[1, null]])
    globalThis.went = []
    await press('Play presentation')
    assert.deepEqual(moves(), [[2, 3000]], 'the move that Play makes already')
    globalThis.went = []
    await press('Pause presentation')
    assert.ok(globalThis.went.includes('by hand'))
    globalThis.went = []
    await press('Play presentation')
    assert.deepEqual(moves(), [[0, 3000]], 'from the start again, after the last step')
  } finally { delete globalThis.went; await page.close() }
})
