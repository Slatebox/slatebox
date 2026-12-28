// A picture added from the conversation is seen: alone on the slate it stands in the middle of what is not covered, at 1440 and on a
// phone; beside notes the view goes to it only when it is out of sight. And who may not search for pictures is not offered one
// in a presentation's styles, and is told why.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { nothingOn, showAdded } from '../web/app/imports/ui/common/showAdded.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/s-class' })
const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((name) => /^[A-Z]/.test(name) && !(name in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')

/** A slate open on a screen `wide` by `high`, its canvas under a header of `top`; covered: what the conversation lies over. */
function open({ wide, high, top, covered = {}, view, notes = [] }) {
  Object.assign(window, { innerWidth: wide, innerHeight: high })
  for (const edge of ['right', 'bottom']) document.documentElement.style.setProperty(`--sb-canvas-${edge}`, `${covered[edge] ?? 0}px`)
  const tall = high - top, seen = { ...view, height: view.width * tall / wide }, zoom = () => wide / seen.width
  const element = { clientWidth: wide, clientHeight: tall, ownerDocument: document, getBoundingClientRect: () => ({ left: 0, top, right: wide, bottom: high, width: wide, height: tall }) }
  const v2 = {
    element, view: seen, getZoom: zoom, nodes: { allNodes: notes.map((options) => ({ options })) }, canvas: { viewbox: () => seen },
    worldToClient: ({ x, y }) => ({ x: (x - seen.x) * zoom(), y: top + (y - seen.y) * zoom() }),
    // as the engine's: the box's width across the canvas, never closer than `max`, a low box in the middle
    fitToWidth: (box, pad, max) => { const width = Math.max(wide / max, box.width), height = width * tall / wide; Object.assign(seen, { width, height, x: box.x + box.width / 2 - width / 2, y: box.height <= height ? box.y + box.height / 2 - height / 2 : box.y }) },
  }
  return { v2, on: (note) => { const a = v2.worldToClient(note), b = v2.worldToClient({ x: note.x + note.width, y: note.y + note.height }); return { left: a.x, top: a.y, right: b.x, bottom: b.y, middle: [(a.x + b.x) / 2, (a.y + b.y) / 2] } } }
}
const near = (a, b, by = 3) => a.every((n, i) => Math.abs(n - b[i]) <= by)
const picture = { id: 'pic', x: 10000, y: 10000, width: 320, height: 240 }

test('alone on the slate, the added picture stands in the middle of what is seen, at a size to look at', async () => {
  for (const [name, screen, middle] of [
    ['a computer, the conversation beside the canvas', { wide: 1440, high: 900, top: 60, covered: { right: 380 }, view: { x: 9900, y: 9990, width: 1440 } }, [530, 480]],
    ['a phone, the conversation over its foot', { wide: 390, high: 844, top: 64, covered: { bottom: 480 }, view: { x: 0, y: 0, width: 390 } }, [195, 214]],
  ]) {
    const slate = open({ ...screen, notes: [picture] })
    assert.equal(await showAdded(slate, 'pic', { alone: true }), true, name)
    const at = slate.on(picture)
    assert.ok(near(at.middle, middle, 12), `${name}: ${JSON.stringify(at)}`)
    assert.ok(at.right - at.left >= 180 && at.top >= screen.top, `${name}: ${JSON.stringify(at)}`)
  }
})

test('beside the notes the view stays where the picture is in sight, and goes to it where it is not or lies under the conversation', async () => {
  const note = { id: 'n', x: 0, y: 0, width: 200, height: 100 }, screen = { wide: 1440, high: 900, top: 60, view: { x: -100, y: -100, width: 1440 } }
  const inSight = { ...picture, x: 300, y: 0 }, still = open({ ...screen, notes: [note, inSight] }), was = { ...still.v2.view }
  assert.equal(await showAdded(still, 'pic'), false)
  assert.deepEqual(still.v2.view, was)
  const far = open({ ...screen, notes: [note, picture] })
  assert.equal(await showAdded(far, 'pic'), true)
  assert.ok(near(far.on(picture).middle, [720, 480], 12))
  const under = open({ ...screen, covered: { right: 380 }, notes: [note, { ...picture, x: 1000, y: 0 }] })
  assert.equal(await showAdded(under, 'pic'), true)
  assert.ok(under.on({ ...picture, x: 1000, y: 0 }).right <= 1060)
  // it may be drawn a moment after the answer; one that never comes moves nothing
  const late = open({ ...screen, notes: [note] })
  setTimeout(() => late.v2.nodes.allNodes.push({ options: picture }), 90)
  assert.equal(await showAdded(late, 'pic'), true)
  assert.equal(await showAdded(open({ ...screen, notes: [note] }), 'pic', { wait: 80 }), false)
  assert.deepEqual([nothingOn({ nodes: { allNodes: [] } }), nothingOn({ nodes: { allNodes: [note] } }), nothingOn(null)], [true, false, false])
})

test('a presentation\'s styles offer no picture to who may not search for one, and say so', async () => {
  const { default: StyleSheet } = await import('../web/app/imports/ui/components/presentations/StyleSheet.jsx')
  const { Meteor } = await import('meteor/meteor')
  const { createRoot } = appRequire('react-dom/client'), { act } = appRequire('react')
  let turn = 0
  const pictures = [{ slot: 0, url: 'https://files.example/a.jpg', why: 'Shows the boat', source: 'web' }]
  const shown = async (offered, list) => {
    // (one answer for each slate)
    const asked = []
    window.history.replaceState(null, '', `/canvas/slate-${turn += 1}`)
    Meteor.callAsync = async (...call) => { asked.push(call); return offered }
    const root = createRoot(document.getElementById('host'))
    await act(async () => { root.render(React.createElement(StyleSheet, { anchorEl: document.body, onClose() {}, onPick() {}, onRefine() {}, onRemix() {}, onPicture() {}, pictures: list })) })
    assert.deepEqual(asked, [['classroom.outsideSearch', { shareId: `slate-${turn}`, deck: true }]])
    const words = document.body.textContent
    await act(async () => { root.unmount() })
    return ['Add images', 'Another', 'Drawn art', 'Slatebox adds no pictures to presentations of this slate.', 'Sign in to add pictures. An account is free.'].map((said) => words.includes(said))
  }
  assert.deepEqual(await shown(true, pictures), [true, true, true, false, false])
  assert.deepEqual(await shown(false, []), [false, false, false, true, false])
  assert.deepEqual(await shown(false, pictures), [false, false, true, true, false], 'drawn art asks nobody')
  for (const list of [[], pictures]) assert.deepEqual(await shown('account', list), [false, false, list.length > 0, false, true], 'a guest')
})

test('the pictures\' credit stands clear of a styled presentation\'s floating bar, and Photos has an icon as its neighbors have', () => {
  const player = ui('components/presentations/BasePresent.jsx')
  assert.match(player, /bottom: \{ xs: 10, sm: 16 \}/)
  assert.match(player, /chrome && showControls && \{ '--sbp-bar-gap': '16px' \}/)
  assert.match(ui('components/presentations/livePresenter.mjs'), /\.sbp-credit\{[^}]*bottom:calc\(var\(--sbp-inset,0px\) \+ var\(--sbp-bar-gap,0px\) \+ var\(--sbp-words,0px\) \+ 8px\)/, 'and over the words of a step that stand at the foot')
  const dock = ui('components/node/QuickNodeActions.jsx')
  for (const [, action] of dock.matchAll(/customActions\.\w+\((\{[^}]*\})\)/g)) assert.match(action, /icon: \w+/, action)
})

test('a picture\'s credit is never cut off: on a phone it has the width of the screen, and as many rows as its words need', () => {
  const [, rule] = /\n\.sbp-credit\{([^}]*)\}/.exec(ui('components/presentations/livePresenter.mjs'))
  // before: two rows of 60% of the width, so "Art Institute of Chicago. CC0 1.0." ended at "Art Institute of" at 390
  assert.doesNotMatch(rule, /line-clamp|overflow:hidden|(?:^|;)(?:max-)?height:/)
  assert.match(rule, /overflow-wrap:anywhere/)
  // the widest it may be, on the presenter's own width (it can be narrower than the window)
  const [, share, side, most] = /(?:^|;)max-width:max\((\d+)%,min\(100% - (\d+)px,(\d+)px\)\)/.exec(rule) ?? []
  const widest = (w) => Math.max(w * share / 100, Math.min(w - side, most))
  assert.deepEqual([360, 390, 844, 1440].map(widest), [336, 366, 844 * 0.6, 864], 'a phone upright, on its side, and a wide screen as before')
})
