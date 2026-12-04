// A present-mode run of the live presenter, recorded: what the engine is asked to do (every viewbox, pan and zoom on
// or off), what the page gets (the stage's classes, what is focusable, the words for a screen reader, the credit) and
// what the host hears (onStep), over a deck with fills, a cover, rolls and a deep zoom, by flight and by cut, with a
// resize and an inset. scripts/learn-mode.test.mjs plays it on today's presenter and compares it with the run
// recorded on the presenter before learn mode existed (present-mode-baseline.json): learn mode must change nothing
// here. Regenerate the baseline only from a presenter known to be right (never to make a failing run pass).
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'

const note = (id, x, y, w = 200, h = 100, text = id) => ({ options: { id, text, xPos: x, yPos: y, width: w, height: h, vectorPath: 'rectangle' }, relationships: { associations: [] } })

export const PRESENT_SLATE = {
  options: { name: 'Launch plan', containerStyle: { backgroundColor: '#12211b' } },
  nodes: [note('a', 0, 0, 200, 100, 'Why now'), note('b', 400, 0, 200, 100, 'The plan'), note('c', 400, 300), note('d', -900, 1200, 600, 80), note('e', 2600, -500, 40, 30)],
}

const box = (x, y, width, height) => ({ x, y, width, height })
export const PRESENT_DECK = {
  version: 5,
  decor: [],
  steps: [
    { box: box(0, 0, 200, 100), lit: ['a'], camera: { fill: 0.86 }, credits: ['A. Painter'] },
    { box: box(400, 0, 200, 400), lit: ['b', 'c'], camera: { fill: 0.86, roll: 6 } },
    { box: box(-900, -500, 3540, 1780), lit: 'all', camera: { fill: 0.9, cover: true } },
    { box: box(2600, -500, 40, 30), lit: ['e'], deep: true, camera: { fill: 0.6, roll: -3 } },
    { box: box(-900, 1200, 600, 80), lit: ['d'], camera: { fill: 0.7 }, own: ['d'] },
  ],
}

/** The engine behind the stage: the real Camera over a canvas that records the viewboxes it is given. */
function engine(log) {
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: {
      viewbox(...args) {
        if (!args.length || args[0] == null) return { ...vb }
        const [x, y, width, height] = args
        vb = { x, y, width, height }
        log.push(['viewbox', ...[x, y, width, height].map((n) => Math.round(n * 1000) / 1000)])
        return this
      },
    },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => { log.push(['loadJSON']) },
    disablePanZoom() { log.push(['disablePanZoom']) },
    enablePanZoom() { log.push(['enablePanZoom']) },
    effect(id, kind) { log.push(['effect', id, kind]); return true },
    destroy() { log.push(['destroy']) },
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate, destroy: () => log.push(['facade.destroy']) }) } }
  return { Slatebox, slate }
}

/** Play the scenario on `mountLiveDeck` and return the record. */
export async function presentScenario(mountLiveDeck, { reduced = false, options = {} } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>', { pretendToBeVisual: false })
  const doc = dom.window.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  const log = []
  const listeners = []
  const add = dom.window.addEventListener.bind(dom.window)
  dom.window.addEventListener = (type, ...rest) => { listeners.push(type); return add(type, ...rest) }
  const { Slatebox } = engine(log)
  const steps = []
  const player = await mountLiveDeck({ host, Slatebox, slateJSON: PRESENT_SLATE, deck: PRESENT_DECK, reduced, name: 'Launch plan', onStep: (e) => steps.push([e.index, e.flying]), ...options })
  const root = host.querySelector('.sbp-host')
  const roll = host.querySelector('.sbp-roll')
  const spoken = () => host.querySelector('[data-presentation-spoken]')?.textContent ?? null
  const credit = () => host.querySelector('[data-presentation-credit]')?.textContent ?? null
  const said = []
  const at = async (i, opts) => { await player.goTo(i, opts); said.push([i, spoken(), credit()]) }
  await at(0, { instant: true })
  await at(1)
  await at(2)
  await at(3)
  await at(4, { instant: true })
  await at(0)
  player.setInset(96)
  player.resize()
  await at(3)
  // A key pressed on the page is the host's (BasePresent's), never the presenter's: nothing moves.
  doc.body.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 60))
  const record = {
    controller: Object.keys(player).sort(),
    index: player.index(),
    reduced: player.reduced,
    className: root?.className,
    rollInert: Boolean(roll?.inert || roll?.hasAttribute('inert')),
    chrome: [...root.children].map((el) => el.className),
    stageMarkup: [...root.children].filter((el) => el !== roll).map((el) => el.outerHTML.replace(/>[^<]*</g, '><')),
    windowListeners: listeners,
    log,
    steps,
    said,
  }
  player.destroy()
  record.afterDestroy = host.children.length
  return record
}
