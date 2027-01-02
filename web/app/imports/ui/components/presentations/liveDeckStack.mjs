// Drill stops in the live presenter: a deck that moves between slates (presentationDrill.mjs) played as a stack of
// live presenters (livePresenter.mountLiveDeck), one engine instance per slate, stacked in the same host. No route
// change: the page stays where it is, only the stack changes.
//
// Into the slate a note opens (a drill in): the slate shown dives into the note (the engine's camera.drill 'dive'),
// the next slate (its JSON fetched ahead of time) mounts in an engine of its own over it and grows out of the box
// the note had on screen ('enter'); the slate above is hidden and kept alive. Back out (a drill out): the slate shown
// shrinks back into the note ('exit'), is destroyed, and the slate above pulls back from the note ('return'). Any other
// move between slates (a jump across the tree, a step that says via: 'cut', reduced motion) shows the next slate at
// once. Only the slates from the root down to the one shown stay mounted (a resume inside a child mounts only the
// child; its parent is mounted when the learner drills out), so a slate left behind is always destroyed: no engine
// instance outlives the move away from its branch.
//
//   mountPresentation(options)   the deck on one slate: mountLiveDeck as it always was (Present is unchanged); a deck
//                                on several slates: mountLiveDeckStack
//   mountLiveDeckStack({ host, Slatebox, slateJSON, deck, slateKey, loadSlate, start, onStep, onSlate, ...rest })
//     slateJSON  the root slate (slateKey's), when the host has it; loadSlate(key) → the JSON of any other slate
//     start      the step to mount on (a resume inside a child slate mounts that slate first, not the root)
//     onSlate({ key, slate, controller })  the slate shown changed (learn mode attaches the stop's boards to it)
//     ...rest    passed to every mountLiveDeck (name, reduced, and whatever a mode adds)
//   → controller { goTo, index, resize, setInset, setWords, setCovers, view(), look(box), destroy, slate, slateKey(), layers(), stats(), reduced }
//     view() and look(box) are the shown slate's own (a saved explore view is in that slate's units; slateKey() names it)
//   Learn mode (mode: 'learn', a course split over several slates): every slate's Next, Back and pill move the STACK (a
//   Next at a door drills into the next slate), and the controller adds the learner's own: next(), back(), resume(),
//   paused(), canNext(), board(id) (on whichever slate holds it), setGate(id, state) and setTop(px) (kept for slates
//   mounted later), settle(needed, { back }), fill(changes) and refresh(). Each slate attaches its own boards (learn.boards(slateJSON)).
import { mountLiveDeck } from './livePresenter.mjs'
import { isStacked, moveBetween, rootSlateOf, slateChain, slateTree, slatesAhead, stepSlates } from './presentationDrill.mjs'
import { screenBoxOf } from '../../../api/common/drill-zoom.mjs'

const STACK_CSS = `
.sbp-stack{position:absolute;inset:0;overflow:hidden;overflow:clip}
.sbp-layer{position:absolute;inset:0}
.sbp-layer[data-hidden]{visibility:hidden;pointer-events:none}
`

function ensureStackStyles(doc) {
  if (doc.getElementById?.('sbp-stack-css')) return
  const style = doc.createElement('style')
  style.id = 'sbp-stack-css'
  style.textContent = STACK_CSS
  doc.head.appendChild(style)
}

/** Play `deck`: on one slate as the live presenter always has, on several as a stack (drill stops). */
export function mountPresentation(options) {
  return isStacked(options.deck, options.slateKey) ? mountLiveDeckStack(options) : mountLiveDeck(options)
}

const noteIds = (json) => (json?.nodes || []).map((node) => node?.options?.id).filter((id) => id != null).map(String)
const quiet = (promise) => Promise.resolve(promise).catch(() => null)

export async function mountLiveDeckStack({ host, Slatebox, slateJSON = null, deck, slateKey = null, loadSlate = null, start = 0, reduced = null, onStep = null, onSlate = null, ...presenterOptions }) {
  const doc = host.ownerDocument
  ensureStackStyles(doc)
  const root = rootSlateOf(deck, slateKey)
  const tree = slateTree(deck)
  const keys = stepSlates(deck, root)
  const calm = reduced ?? Boolean(doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

  const stage = doc.createElement('div')
  stage.className = 'sbp-stack'
  stage.setAttribute('data-presentation-stack', '')
  host.appendChild(stage)

  // Each slate's JSON, fetched once (ahead of time where the deck says where it goes next). A failed fetch is
  // forgotten, so the move that needs it asks again.
  const fetched = new Map()
  function fetchSlate(key) {
    if (fetched.has(key)) return fetched.get(key)
    const made = key === root && slateJSON
      ? Promise.resolve(typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)
      : loadSlate
        ? Promise.resolve().then(() => loadSlate(key)).then((json) => {
          if (!json) throw new Error(`The slate ${key} could not be read.`)
          return typeof json === 'string' ? JSON.parse(json) : json
        })
        : Promise.reject(new Error(`No way to load the slate ${key}.`))
    fetched.set(key, made)
    made.catch(() => { if (fetched.get(key) === made) fetched.delete(key) })
    return made
  }
  const prefetch = (index) => slatesAhead(deck, index, { root, tree }).forEach((key) => quiet(fetchSlate(key)))

  // Learn mode: every slate's own Next and Back move the stack; what the host told the learner is kept for later slates.
  const learning = presenterOptions.mode === 'learn'
  // the button at the lower right (livePresenter api.setWay), kept for slates mounted later
  let way = null
  const layerOptions = learning ? { ...presenterOptions, learn: { ...(presenterOptions.learn || {}), go: (i, o) => goTo(i, o) } } : presenterOptions
  const gates = new Map()
  let barTop = 0

  let layers = [] // the slates mounted, the root side first; the last is the one shown
  const counts = { mounted: 0, destroyed: 0 }
  let inset = 0
  let words = []
  let covers = null
  let dead = false
  let current = -1
  const top = () => layers[layers.length - 1] || null

  function show(layer, on) {
    if (on) layer.el.removeAttribute?.('data-hidden')
    else layer.el.setAttribute('data-hidden', '')
    layer.el.style.visibility = on ? '' : 'hidden'
    layer.el.setAttribute('aria-hidden', on ? 'false' : 'true')
    layer.el.inert = !on
  }

  async function mountLayer(key) {
    const json = await fetchSlate(key)
    const el = doc.createElement('div')
    el.className = 'sbp-layer'
    el.setAttribute('data-slate-key', key)
    const layer = { key, el, ctl: null, ids: noteIds(json), muted: 0 }
    show(layer, false)
    stage.appendChild(el)
    try {
      layer.ctl = await mountLiveDeck({
        ...layerOptions, host: el, Slatebox, slateJSON: json, deck, reduced: calm,
        // a layer speaks for the stack only while it is the one shown, and not while the stack lands it itself
        onStep: (event) => { if (!dead && layer === top() && !layer.muted) onStep?.(event) },
      })
    } catch (error) {
      el.remove()
      throw error
    }
    counts.mounted += 1
    layer.ctl.setInset(inset)
    layer.ctl.setWords(...words)
    if (covers) layer.ctl.setCovers(covers)
    if (learning) {
      layer.ctl.setTop?.(barTop)
      for (const [id, known] of gates) layer.ctl.setGate?.(id, known)
      layer.ctl.setWay?.(way)
    }
    if (dead) { drop(layer); throw Object.assign(new Error('The presentation was closed.'), { name: 'AbortError' }) }
    return layer
  }

  function drop(layer) {
    try { layer.ctl?.destroy() } catch { /* gone */ }
    layer.el.remove()
    layer.ctl = null
    counts.destroyed += 1
  }

  // The stack lands a layer on a step at once (its camera at rest there), without speaking for the stack.
  async function land(layer, index) {
    layer.muted += 1
    try { await layer.ctl.goTo(index, { instant: true }) } finally { layer.muted -= 1 }
  }

  // After a failed move: the slate shown back on the step it was on, flown there, without speaking for the stack.
  async function restore(layer, index) {
    layer.muted += 1
    try { await layer.ctl.goTo(index, { instant: calm }) } finally { layer.muted -= 1 }
  }

  const announce = (index, flying) => onStep?.({ index, step: deck.steps[index], flying })
  let shownKey = null
  function shown() {
    const layer = top()
    if (!layer || layer.key === shownKey) return
    shownKey = layer.key
    onSlate?.({ key: layer.key, slate: layer.ctl.slate, controller: layer.ctl })
  }

  // Keep only the slates from the root down to `layer` (mounted already), `layer` last; destroy the rest.
  function settle(layer) {
    const chain = slateChain(tree, layer.key)
    const keep = layers.filter((l) => l !== layer && chain.indexOf(l.key) >= 0 && chain.indexOf(l.key) < chain.length - 1)
      .sort((a, b) => chain.indexOf(a.key) - chain.indexOf(b.key))
    layers.filter((l) => l !== layer && !keep.includes(l)).forEach(drop)
    layers = [...keep, layer]
    keep.forEach((l) => show(l, false))
    show(layer, true)
  }

  // A move to another slate at once: the slate of step `index` (mounted again only when it is not mounted).
  async function cut(index, { fade }) {
    const key = keys[index]
    const before = top()
    if (before && before.key !== key) await quiet(before.ctl.lower?.())
    if (dead) return
    const layer = layers.find((l) => l.key === key) || await mountLayer(key)
    await land(layer, index)
    if (dead) return
    settle(layer)
    if (fade) stage.animate?.([{ opacity: 0.15 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
  }

  async function drillIn(index, move) {
    const parent = top()
    // a step in 3D is flat again before its slate dives into the note, and its 3D view is gone: one on a page
    await quiet(parent.ctl.lower?.())
    if (dead) return
    const pcam = parent.ctl.slate.camera
    pcam.stop?.()
    const view = pcam.viewport()
    const rest = pcam.current?.()
    const box = move.note ? pcam.boxOf?.([move.note]) : null
    const screen = box && rest ? screenBoxOf(box, rest, view) : null
    // the next slate mounts (hidden) while the slate shown dives into the note
    const mounting = mountLayer(move.child)
    mounting.catch(() => null)
    if (box && rest) await quiet(pcam.drill({ kind: 'dive', box, rest }))
    const child = await mounting
    if (dead) return
    layers.push(child)
    await land(child, index)
    const ccam = child.ctl.slate.camera
    const crest = ccam.current?.()
    const cbox = ccam.boxOf?.(child.ids)
    show(child, true)
    show(parent, false)
    shown()
    if (cbox && crest) await quiet(ccam.drill({ kind: 'enter', box: cbox, screen, rest: crest }))
  }

  async function drillOut(index, move) {
    const child = top()
    await quiet(child.ctl.lower?.())
    if (dead) return
    let parent = layers[layers.length - 2]
    if (!parent || parent.key !== move.parent) {
      // a resume inside the child never drew the slate above: it mounts now (fetched ahead), hidden
      parent = await mountLayer(move.parent)
      if (dead) return
      layers.splice(layers.length - 1, 0, parent)
    }
    await land(parent, index)
    const pcam = parent.ctl.slate.camera
    const prest = pcam.current?.()
    const nbox = move.note ? pcam.boxOf?.([move.note]) : null
    const screen = nbox && prest ? screenBoxOf(nbox, prest, pcam.viewport()) : null
    const ccam = child.ctl.slate.camera
    ccam.stop?.()
    const crest = ccam.current?.()
    const cbox = ccam.boxOf?.(child.ids)
    if (cbox && crest) await quiet(ccam.drill({ kind: 'exit', box: cbox, screen, rest: crest }))
    if (dead) return
    show(parent, true)
    layers.pop()
    drop(child)
    shown()
    if (nbox && prest) await quiet(pcam.drill({ kind: 'return', box: nbox, rest: prest }))
  }

  let switching = Promise.resolve()
  let seq = 0
  async function goTo(index, { instant = false, beat = 'rest', time = 0 } = {}) {
    if (dead || !deck.steps[index]) return null
    seq += 1
    const ticket = seq
    await switching
    if (dead || ticket !== seq) return null
    const move = moveBetween(deck, current, index, { root, tree })
    const from = current
    current = index
    if (move.kind === 'pan') {
      prefetch(index)
      // a beat never leaves its stop's slate (camera journeys): the slate shown plays it
      return top().ctl.goTo(index, { instant, beat, ...(time > 0 && { time }) })
    }
    const run = (async () => {
      announce(index, true)
      const still = instant || calm || from < 0 || !top()
      try {
        if (move.kind === 'in' && !still) await drillIn(index, move)
        else if (move.kind === 'out' && !still) await drillOut(index, move)
        else await cut(index, { fade: !instant && from >= 0 })
      } catch (error) {
        // the next slate could not be drawn (it would not load): the slate shown stays, on the step it was on
        if (dead) return
        if (current === index) current = from
        // a drill in dives into the door before the next slate is known to be unreadable: the slate shown flies back to
        // the step it was on (at once under reduced motion), never left zoomed into the note
        if (from >= 0 && top() && current === from) await quiet(restore(top(), from))
        if (from >= 0) announce(from, false)
        throw error
      }
      if (dead) return
      shown()
      prefetch(index)
      if (current === index) announce(index, false)
    })()
    switching = run.catch((error) => {
      if (error?.name !== 'AbortError') console.error('The presentation could not move to the next slate:', error)
    })
    return run
  }

  function resize() { layers.forEach((l) => l.ctl.resize()) }
  function setInset(px) {
    inset = Math.max(0, Math.round(Number(px) || 0))
    layers.forEach((l) => l.ctl.setInset(inset))
  }
  function setWords(list = [], how = {}) {
    words = [list, how]
    layers.forEach((l) => l.ctl.setWords(list, how))
  }
  function setCovers(next = null) {
    covers = next
    layers.forEach((l) => l.ctl.setCovers(next))
  }
  function destroy() {
    if (dead) return
    dead = true
    seq += 1
    layers.forEach(drop)
    layers = []
    fetched.clear()
    stage.remove()
  }

  // The first slate: the one the start step plays on (a resume inside a child mounts the child, not the root).
  const first = Math.min(Math.max(0, Number(start) || 0), Math.max(0, deck.steps.length - 1))
  const layer = await mountLayer(keys[first] ?? root)
  layers = [layer]
  show(layer, true)
  shown()
  prefetch(first)

  return {
    goTo,
    index: () => current,
    beat: () => top()?.ctl.beat?.() ?? 0,
    resize,
    setInset,
    setWords,
    setCovers,
    view: () => top()?.ctl.view?.() ?? null,
    look: (box) => top()?.ctl.look?.(box),
    byHand: () => top()?.ctl.byHand?.(),
    destroy,
    get slate() { return top()?.ctl.slate || null },
    slateKey: () => top()?.key || null,
    ...(presenterOptions.lift && !learning && {
      setLifts: (list) => layers.forEach((l) => l.ctl?.setLifts?.(list)),
      lifted: () => Boolean(top()?.ctl.lifted?.()),
      canLift: () => top()?.ctl.canLift?.() ?? true,
      get scene() { return top()?.ctl.scene ?? null },
    }),
    layers: () => layers.map((l) => l.key),
    stats: () => ({ ...counts, alive: layers.length, fetched: [...fetched.keys()] }),
    reduced: calm,
    stacked: true,
    ...(learning && {
      mode: 'learn',
      next: () => top()?.ctl.next?.(),
      back: () => top()?.ctl.back?.(),
      resume: () => top()?.ctl.resume?.(),
      paused: () => Boolean(top()?.ctl.paused?.()),
      canNext: () => Boolean(top()?.ctl.canNext?.()),
      board(id) {
        for (let i = layers.length - 1; i >= 0; i -= 1) {
          const board = layers[i].ctl?.board?.(id)
          if (board) return board
        }
        return null
      },
      setGate(id, known = {}) {
        gates.set(String(id), { ...(gates.get(String(id)) || {}), ...known })
        layers.forEach((l) => l.ctl?.setGate?.(id, known))
      },
      setWay(next) {
        way = next
        layers.forEach((l) => l.ctl?.setWay?.(next))
      },
      takes: (id) => Boolean(top()?.ctl.takes?.(id)),
      fit: (id, less) => layers.some((l) => l.ctl?.fit?.(id, less)),
      setTop(px) {
        barTop = Math.max(0, Math.round(Number(px) || 0))
        layers.forEach((l) => l.ctl?.setTop?.(barTop))
      },
      settle: (needed, how) => top()?.ctl.settle?.(needed, how),
      fill: (changes) => layers.reduce((n, l) => n + (l.ctl?.fill?.(changes) || 0), 0),
      refresh: () => top()?.ctl.refresh?.(),
    }),
  }
}
