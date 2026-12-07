// The course player's costs on a big slate (course-perf 2026-12-07: the owner took gpt-from-scratch, 1,072 notes, and
// it felt sluggish). Measured on PROD at 4x CPU: the view cull came on only after the whole slate had loaded (22-29 s),
// every flight frame read the host's size after its own writes (a forced style and layout pass a frame: 1,025 ms of a
// Next trace), and the tab order walked every element of the canvas whenever the engine redrew anything (434 ms). These
// tests hold the live presenter (livePresenter.mjs) to the fixes, on jsdom with the engine's real Camera over a recorded
// canvas and a stand-in view cull that marks what it sets aside as the engine does (data-sb-culled):
//   1. a big slate asks for the cull before it loads, the host's first stop pinned; the words are centred once the cull
//      applies: the notes laid out at once, the set-aside ones later, while the page is idle and no flight is under way,
//      and only if a font face came in after the notes were drawn;
//   2. a small slate loads, centres every note and culls as before (it never culls under CULL_MIN_NOTES);
//   3. the host's size is read once and kept until it changes (a ResizeObserver, resize()), not on every camera frame;
//   4. the tab order puts back only what a redraw touched, never a walk of the whole canvas per redraw.
// The browser side (frames a second, long tasks, on the real course) is course-player-perf.spec.mjs.
// Run: node --test scripts/course-player-perf.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import { centreLater, mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { CULLED, CULL_MIN_NOTES, pinBox } from '../web/app/imports/ui/common/viewCull.mjs'

const NS = 'http://www.w3.org/2000/svg'
const REACH = 'g[data-node-id], [tabindex], a[href]'
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))

/** A slate of `n` notes in a row, 200 apart; each note 160 x 80. */
function slateOf(n) {
  return {
    options: { containerStyle: { backgroundColor: '#10231c' } },
    nodes: Array.from({ length: n }, (_, i) => ({ options: { id: `n${i}`, text: `note ${i}`, x: i * 200, y: 0, width: 160, height: 80 } })),
  }
}
const DECK = {
  version: 5,
  steps: [
    { id: 's0', box: { x: 0, y: 0, width: 1000, height: 600 }, lit: 'all', own: [] },
    { id: 's1', box: { x: 20000, y: 0, width: 1000, height: 600 }, lit: 'all', own: [] },
    { id: 's2', box: { x: 40000, y: 0, width: 1000, height: 600 }, lit: 'all', own: [] },
  ],
}

/**
 * The page and a stand-in engine: the real Camera, notes drawn as <g data-node-id> in an <svg>, and a view cull that
 * (once on) sets aside every note far from the view and the pinned box, as core/viewCull.ts does, refreshed by loadJSON.
 */
function stage({ notes = 300, resizeObserver = true, faces = null, faceDuringLoad = false } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const doc = win.document
  // the page's font faces (document.fonts), when given: jsdom has none, and then every note is centred again
  if (faces) Object.defineProperty(doc, 'fonts', { value: { ready: Promise.resolve(), forEach: (fn) => faces.forEach(fn), load: async () => [] }, configurable: true })
  const host = doc.getElementById('host')
  const reads = { n: 0 }
  let width = 1440
  Object.defineProperty(host, 'clientWidth', { get: () => { reads.n += 1; return width }, configurable: true })
  Object.defineProperty(host, 'clientHeight', { get: () => { reads.n += 1; return 900 }, configurable: true })
  const observers = []
  if (resizeObserver) {
    win.ResizeObserver = class {
      constructor(fn) { this.fn = fn; this.els = []; observers.push(this) }
      observe(el) { this.els.push(el) }
      disconnect() { this.els = [] }
    }
  }
  const resizeTo = (w) => { width = w; for (const o of observers) if (o.els.includes(host)) o.fn([{ target: host }]) }
  const log = []
  let vb = { x: 0, y: 0, width: 1440, height: 900 }
  let svg = null
  let on = false
  let pinned = null
  const meets = (o, r) => r && o.x < r.x + r.width && o.x + o.width > r.x && o.y < r.y + r.height && o.y + o.height > r.y
  const slate = {
    canvas: {
      get node() { return svg },
      viewbox(...args) {
        if (!args.length || args[0] == null) return { ...vb }
        const [x, y, w, h] = args
        vb = { x, y, width: w, height: h }
        return this
      },
    },
    nodes: { allNodes: [], one: (id) => slate.nodes.allNodes.find((n) => n.options.id === id) || null },
    async loadJSON(json) {
      log.push('loadJSON')
      if (faceDuringLoad) faces.push({ status: 'loaded', family: 'late face' })
      for (const o of json.nodes) {
        const g = doc.createElementNS(NS, 'g')
        g.setAttribute('data-node-id', o.options.id)
        g.setAttribute('tabindex', '0')
        svg.appendChild(g)
        const node = { options: { ...o.options }, svgGroup: { node: g }, centred: 0, centredCulled: 0 }
        node.centerText = () => { node.centred += 1; if (g.hasAttribute(CULLED)) node.centredCulled += 1 }
        slate.nodes.allNodes.push(node)
      }
      slate.viewCull.refresh()
    },
    viewCull: {
      async enable() { log.push('enable'); on = true; this.refresh() },
      disable() { on = false; for (const n of slate.nodes.allNodes) n.svgGroup.node.removeAttribute(CULLED) },
      enabled: () => on,
      refresh() {
        if (!on) return
        for (const n of slate.nodes.allNodes) {
          if (meets(n.options, vb) || meets(n.options, pinned)) n.svgGroup.node.removeAttribute(CULLED)
          else n.svgGroup.node.setAttribute(CULLED, '')
        }
      },
      pin(box) { log.push(['pin', box]); pinned = box; this.refresh() },
      measure: (fn) => fn(),
      stats: () => ({ culled: slate.nodes.allNodes.filter((n) => n.svgGroup.node.hasAttribute(CULLED)).length, total: slate.nodes.allNodes.length }),
    },
    disablePanZoom() {},
    enablePanZoom() {},
    destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = {
    slate: function Facade(opts) {
      this.init = async () => {
        svg = doc.createElementNS(NS, 'svg')
        doc.getElementById(opts.container).appendChild(svg)
        return { v2: slate }
      }
    },
  }
  const mount = (options = {}) => mountLiveDeck({ host, Slatebox, slateJSON: slateOf(notes), deck: DECK, reduced: true, ...options })
  return { dom, win, doc, host, slate, log, reads, resizeTo, mount }
}

test('a big slate asks for the cull before it loads, the first stop pinned; laid-out notes are centred at once, set-aside ones while idle', async () => {
  const s = stage({ notes: 300 })
  const player = await s.mount({ start: 1 })
  const order = s.log.map((e) => (Array.isArray(e) ? e[0] : e))
  assert.ok(order.indexOf('pin') >= 0 && order.indexOf('pin') < order.indexOf('loadJSON'), `the first stop is pinned before the load (${order.join(', ')})`)
  assert.ok(order.indexOf('enable') >= 0 && order.indexOf('enable') < order.indexOf('loadJSON'), `the cull is asked for before the load (${order.join(', ')})`)
  assert.deepEqual(s.log.find((e) => Array.isArray(e) && e[0] === 'pin')[1], pinBox(DECK.steps[1].box), 'the host\'s first stop, with its margin')
  const all = s.slate.nodes.allNodes
  const set = all.filter((n) => n.svgGroup.node.hasAttribute(CULLED))
  const laid = all.filter((n) => !n.svgGroup.node.hasAttribute(CULLED))
  assert.ok(set.length > 200 && laid.length > 0, `most notes set aside as the load ends (${set.length} of ${all.length})`)
  assert.ok(laid.every((n) => n.centred === 1), 'every note laid out has its words centred before the presenter resolves')
  assert.ok(set.every((n) => n.centred === 0), 'no set-aside note is measured on the way to the first stop')
  for (let k = 0; k < 100 && all.some((n) => n.centred === 0); k++) await wait(20)
  assert.ok(all.every((n) => n.centred === 1), 'the set-aside notes are centred afterwards, once each')
  player.destroy()
})

test('the set-aside notes are centred again only when a font face came in after they were drawn', async () => {
  // every face in before the load (slateFaces.mjs loads the slate's own first): each note was centred in it as drawn
  const same = stage({ notes: 300, faces: [{ status: 'loaded', family: 'Inter' }, { status: 'unloaded', family: 'Lora' }] })
  const p1 = await same.mount({ start: 1 })
  await wait(200)
  const all1 = same.slate.nodes.allNodes
  assert.ok(all1.filter((n) => !n.svgGroup.node.hasAttribute(CULLED)).every((n) => n.centred === 1), 'the notes laid out are centred, as before')
  assert.ok(all1.filter((n) => n.svgGroup.node.hasAttribute(CULLED)).every((n) => n.centred === 0), 'no set-aside note is measured again for nothing')
  p1.destroy()
  // a face that came in while the notes were drawn: every note is centred again
  const late = stage({ notes: 300, faces: [{ status: 'loaded', family: 'Inter' }], faceDuringLoad: true })
  const p2 = await late.mount({ start: 1 })
  const all2 = late.slate.nodes.allNodes
  for (let k = 0; k < 100 && all2.some((n) => n.centred === 0); k++) await wait(20)
  assert.ok(all2.every((n) => n.centred === 1))
  p2.destroy()
})

test('the later centring waits out a camera flight (each set-aside note is a forced layout), then finishes; it can be stopped', async () => {
  const nodes = Array.from({ length: 30 }, () => ({ centred: 0, centerText() { this.centred += 1 } }))
  let flying = true
  const stop = centreLater(null, nodes, () => flying)
  await wait(200)
  assert.equal(nodes.filter((n) => n.centred).length, 0, 'nothing measured while the camera flies')
  flying = false
  for (let k = 0; k < 60 && nodes.some((n) => !n.centred); k++) await wait(20)
  assert.ok(nodes.every((n) => n.centred === 1), 'then every note, once')
  const more = Array.from({ length: 30 }, () => ({ centred: 0, centerText() { this.centred += 1 } }))
  const stopMore = centreLater(null, more)
  stopMore()
  await wait(150)
  assert.equal(more.filter((n) => n.centred).length, 0, 'a presenter destroyed first measures nothing')
  stop()
})

test('a slate under CULL_MIN_NOTES loads and centres every note as before, and never culls', async () => {
  const s = stage({ notes: CULL_MIN_NOTES - 1 })
  const player = await s.mount({ start: 1 })
  assert.deepEqual(s.log, ['loadJSON'], 'no pin, no cull')
  assert.ok(s.slate.nodes.allNodes.every((n) => n.centred === 1), 'every note centred before the presenter resolves')
  player.destroy()
})

test('the host size is read once and kept until it changes, not on every camera frame', async () => {
  const s = stage({ notes: 10 })
  const player = await s.mount()
  const afterMount = s.reads.n
  for (const i of [0, 1, 2, 1, 0, 2]) await player.goTo(i, { instant: true })
  assert.equal(s.reads.n, afterMount, `six cuts read the host's size ${s.reads.n - afterMount} more times`)
  s.resizeTo(1200)
  await player.goTo(1, { instant: true })
  await player.goTo(2, { instant: true })
  assert.equal(s.reads.n - afterMount, 2, 'a resize reads it once again (width and height)')
  player.resize()
  await wait(5)
  const afterResize = s.reads.n
  await player.goTo(0, { instant: true })
  assert.equal(s.reads.n, afterResize, 'resize() reads it once and keeps it')
  player.destroy()
  // without a ResizeObserver it is read each time, as before (never a stale size)
  const plain = stage({ notes: 10, resizeObserver: false })
  const p2 = await plain.mount()
  const before = plain.reads.n
  await p2.goTo(1, { instant: true })
  assert.ok(plain.reads.n > before)
  p2.destroy()
})

test('learn mode puts the tab order back for what a redraw touched, without walking the whole canvas', async () => {
  const s = stage({ notes: 40 })
  const player = await s.mount({ mode: 'learn', start: 0, learn: { boards: [], attach: () => null } })
  await player.goTo(0, { instant: true })
  await wait(10)
  const canvas = s.host.querySelector('.sbp-canvas')
  const svg = canvas.querySelector('svg')
  let scans = 0
  const own = canvas.querySelectorAll.bind(canvas)
  canvas.querySelectorAll = (sel) => { if (sel === REACH) scans += 1; return own(sel) }
  // the engine redrawing during a flight: notes drawn again and a link put back, a batch at a time
  const added = []
  for (let k = 0; k < 20; k++) {
    const g = s.doc.createElementNS(NS, 'g')
    g.setAttribute('data-node-id', `redrawn-${k}`)
    g.setAttribute('tabindex', '0')
    const a = s.doc.createElementNS(NS, 'a')
    a.setAttribute('href', 'https://example.com/')
    g.appendChild(a)
    svg.appendChild(g)
    added.push(g, a)
    await wait(1)
  }
  // and the engine setting a note's tabindex again as it redraws it
  const first = svg.querySelector('g[data-node-id="n30"]')
  first.setAttribute('tabindex', '0')
  await wait(10)
  assert.equal(scans, 0, `a redraw walked the whole canvas ${scans} times`)
  for (const el of added) assert.equal(el.getAttribute('tabindex'), '-1', 'what a redraw put back off the stop leaves the tab order')
  assert.equal(added[0].getAttribute('data-learn-tabindex'), '0', 'keeping the tabindex it had')
  assert.equal(first.getAttribute('tabindex'), '-1', 'a tabindex the engine sets again is put back too')
  player.destroy()
})
