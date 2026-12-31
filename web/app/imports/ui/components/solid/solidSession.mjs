// One stay in 3D: the 3D view over the canvas, on the same slate. The notes on the canvas are the only copy; this reads
// them, sends each finished change as one of the slate's own plans (one step to undo), and says who is doing what in 3D.
//
// The move between 2D and 3D is the camera's alone. The first 3D frame is the 2D view exactly, so it covers the canvas
// unseen and then tilts; going back it settles flat on the frame the canvas is given, and only then is it taken away.
// Nothing of the page is laid out or drawn while it moves: <html data-sb-solid> says where it is (solid.css).
import { changedIds, learn, peersOf, sizeOf } from '../../../api/common/solids/page.mjs'
import { suggestionOf, touchedBy } from '../../../api/common/solids/suggested.mjs'
import { asShown, liveSlate } from './liveSlate.mjs'
import { artworkPreview, combinePreview } from './designPreview.mjs'
import { freeRoom, noteView } from './noteView.mjs'

/** How long the way in takes (the engine's view.ts), and the way back. */
export const OPEN_MS = 450, BACK_MS = 450
/** The way back to a note that is opened: it also crosses the slate. */
export const NOTE_MS = 600
/** Someone else sees a drag of ours at most this often. */
export const TELL_MS = 50
/** A drag someone let go of stays drawn until the note itself has changed, and no longer than this. */
export const LET_GO_MS = 700
/** A kept suggestion stays shown until the canvas has drawn what was saved, and no longer than this. */
export const KEEP_SEEN_MS = 5000
/** A suggestion that is not drawn after this may be kept all the same, and the card says that it is not shown. */
export const DRAW_MS = 6000
const MOVED_ON = 'It could not be kept: the slate has changed since. Ask your agent to look again.'
/** What the 2D canvas can be zoomed to. */
const ZOOM = { min: 0.1, max: 10 }

const frames = (count) => new Promise((done) => { const next = () => (count-- > 0 ? requestAnimationFrame(next) : done()); next() })
const mark = (state) => { const { dataset } = document.documentElement; if (state) dataset.sbSolid = state; else delete dataset.sbSolid }

/**
 * slate: the page's slate (its v2 is the engine). run(slate, plan): carries out a plan on it (here.mjs carryOut).
 * hear: { onSettled(), onKnown(known), onProblem(code, error), onSelect(ids), onOpenIn2D(id), onRefused(error),
 *   onArtworkPreview(), onSuggestion(offer: { id, label, sets, yes, says, more, shown, keep: 'ready', 'drawing' or 'unshown', size, space } or null) }
 */
export function openSession({ host, slate, mount, engine, run, editable, phone, grid = false, chosen = [], hear = {}, drawMs = DRAW_MS }) {
  const v2 = slate.v2 ?? slate
  const live = liveSlate(v2), shownAs = asShown(v2.element)
  // dark: the view has no graphics to draw with, so there is no camera to bring back either.
  let shown = false, moved = false, settled = false, dark = false
  let known = null, gone = false, users = [], own = null, pending = [], waiting = 0
  // What an agent suggests is shown as it would be kept: the view is given that slate in place of this one (seen), marked
  // where it differs. Nothing is changed there: whoever chooses a note, or changes one, is on the slate as it is.
  let actions = [], offer = null, seen = null, kept = null, fitNext = false
  // A Keep is about the picture on screen, however much newer the list is by then. drawn: the suggestion on screen, with the
  // list it was drawn from; the view shows each slate it has built, also one that a newer has overtaken meanwhile. While the agent's newer version is being drawn there is no Keep; unshown: the version that
  // could not be drawn, or not in time (drawMs): it may be kept unseen, and is said to be.
  let drawn = null, unshown = null, slow = null, slowOf = null, saidKeep = null
  /** The marks of what this suggestion holds in a list (suggestions-publication.js): another version has others. */
  const version = (list) => String(list.find(({ actionId }) => actionId === offer.id)?.prints)
  const keepNow = () => (drawn?.id === offer.id && version(drawn.list) === version(actions) ? 'ready' : unshown === version(actions) ? 'unshown' : 'drawing')
  const stopClock = () => { clearTimeout(slow); slow = null }
  const notShown = () => { stopClock(); if (gone || !offer || !seen || kept || keepNow() === 'ready') return; unshown = version(actions); say() }
  /** How long this suggestion has been waiting to be drawn, from its own beginning. */
  const clock = () => {
    if (!seen || slowOf !== offer.id || keepNow() !== 'drawing') stopClock()
    if (seen && keepNow() === 'drawing') { slowOf = offer.id; slow ??= setTimeout(notShown, drawMs) }
  }
  /** The view has this suggestion a moment from now (null: the slate as it is). */
  const onScreen = (what) => setTimeout(() => {
    if (gone) return
    drawn = what
    if (!seen || kept) return
    clock()
    if (keepNow() !== saidKeep) say()
  })
  /** Suggestions met here, those looked at as the slate is now, and those answered. */
  const met = new Set(), putAway = new Set(), answered = new Set(), suggestedSlates = new WeakMap() // each with the suggestion it shows and the list that came from

  // The view asks the engine; what the answers say of the slate is kept for the cards beside it.
  let trouble = null
  let asked = 0
  let toldAboutArt = false
  let lastRefusal = null
  const ask = async (request) => {
    // The engine sends what differs from the slate it built last. If that was another (a suggestion's, or one the
    // export dialog asked for), all of this one is wanted.
    const { changed: some, ...whole } = request
    const all = !some || engine.builds !== asked
    // Opening the view can ask twice with fresh copies of the same notes. Match the exact JSON the
    // worker would see. Reuse just the reason, never an old mesh, revision or set of removed IDs.
    const current = !gone && !suggestedSlates.has(request.slate)
    const repeat = current && lastRefusal && lastRefusal.input === JSON.stringify(whole)
    let build = repeat && lastRefusal.reason
    let preview = build && artworkPreview(request.slate, build)
    if (!preview) {
      if (current) lastRefusal = null
      const building = engine.build(all ? whole : request)
      asked = engine.builds
      build = await building
      preview = current && !gone && artworkPreview(request.slate, build)
      if (!preview) return { build, changed: all ? undefined : some }
    }
    // Retry once with a whole build in the same worker. No change to the engine's work limit.
    const retry = engine.build({ ...whole, slate: preview })
    asked = engine.builds
    const drawn = await retry
    if (!gone && (drawn.parts.length || drawn.flats.length)) {
      if (!repeat) {
        const input = JSON.stringify(whole)
        // At most one key, local to this view. Larger designs still get the same retry.
        if (input.length <= 1024 * 1024) lastRefusal = { input, reason: { issues: build.issues, removed: [] } }
      }
      if (!toldAboutArt) {
        toldAboutArt = true
        hear.onArtworkPreview?.()
      }
    }
    return { build: combinePreview(build, drawn), changed: undefined }
  }
  const learned = ({ build, changed: some }) => { if (gone) return; known = learn(some ? known : null, build); hear.onKnown?.(known); arrived(some) }
  const listening = { ...engine, build: async (request) => {
    let answer
    try { answer = await ask(request) } catch (error) { trouble = error; if (request.slate === seen?.shown) notShown(); throw error }
    if (gone) return answer.build
    // 2D's own tools step aside now, before the first frame of 3D: nothing of the page is styled again as it moves.
    if (!shown) mark('moving')
    // A suggestion's build is of another slate: it is not what this one is.
    const suggested = suggestedSlates.get(request.slate)
    if (!suggested) { learned(answer); onScreen(null) }
    else {
      const { parts, flats, issues } = answer.build
      if (!parts.length && !flats.length && issues?.some(({ code }) => code === 'too_complex')) { if (request.slate === seen?.shown) notShown() }
      else {
        onScreen(suggested)
        if (request.slate === seen?.shown && !seen.known) seenBuilt(answer.build)
      }
    }
    // (the view has this build a moment from now)
    if (fitNext && !kept) { fitNext = false; setTimeout(() => { if (!gone) view.fit() }) }
    return answer.build
  } }

  const collab = () => v2.collab
  let told = 0, telling = null
  /** What the others in the room see of us: that we are in 3D, and what we drag. */
  const tell = (data, now = false) => {
    clearTimeout(telling)
    const send = () => { told = performance.now(); try { collab()?.updateUserData?.(data) } catch { /* not in a room */ } }
    const wait = TELL_MS - (performance.now() - told)
    if (now || wait <= 0) send()
    else telling = setTimeout(send, wait)
  }

  const box = v2.canvas.viewbox()
  const startView = { x: box.x, y: box.y, width: box.width, height: box.height }
  const sizeNow = () => ({ width: v2.element?.clientWidth || 0, height: v2.element?.clientHeight || 0 }), from = sizeNow()
  /** 2D's view as it was left, however the camera has moved since; in a window of another size, as near about the same middle. */
  const asLeft = () => {
    const now = sizeNow(), width = startView.width * (from.width && now.width ? now.width / from.width : 1), height = startView.height * (from.height && now.height ? now.height / from.height : 1)
    return { x: startView.x + (startView.width - width) / 2, y: startView.y + (startView.height - height) / 2, width, height }
  }
  /** What 3D shows now, as near as 2D goes. */
  const asSeen = () => {
    const seen = view.frame2d(), wide = v2.element?.clientWidth || seen.width, zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, wide / seen.width)), k = wide / zoom / seen.width
    return { x: seen.x + (seen.width * (1 - k)) / 2, y: seen.y + (seen.height * (1 - k)) / 2, width: seen.width * k, height: seen.height * k }
  }
  /** 2D with this note in the middle of the free room; what 3D shows if the canvas has no such note. */
  const onNote = (id, writes) => {
    const seen = asSeen(), note = v2.getNode?.(id)?.options, now = sizeNow()
    if (!note || !now.width || !now.height) return seen
    return noteView({ note, seen: now.width / seen.width, left: from.width / startView.width || 1, size: { w: now.width, h: now.height }, ...freeRoom(v2.element, { writes }) })
  }
  const place = (frame) => { v2.canvas.viewbox(frame.x, frame.y, frame.width, frame.height); v2.frameViewChanged?.() }
  /** While 3D glides to a note, a press on it does not take the keyboard from the note's words (a finger's tap sends a mouse press after it). */
  const PRESSES = ['pointerdown', 'mousedown', 'wheel'], pass = (event) => { event.preventDefault(); event.stopPropagation() }
  // (with less motion the page is 2D before that press comes, and solid.css then lets it through to the canvas)
  const holdKeyboard = () => { host.style.pointerEvents = 'auto'; for (const type of PRESSES) host.addEventListener(type, pass, { capture: true, passive: false }) }
  const view = mount(host, {
    get slate() { return seen ? seen.shown : shownAs(live.get()) },
    get readOnly() { return !editable || Boolean(seen) },
    engine: listening, phone, grid, startView,
    onSelect: (ids) => { choose(ids); hear.onSelect?.(ids) },
    onEdit: (plan) => edit(plan),
    onOpenIn2D: (id) => hear.onOpenIn2D?.(id),
    onProblem: (code) => { if (code === 'no_webgl' || code === 'context_lost') dark = true; if (!gone) hear.onProblem?.(code, trouble) },
    onPointer: (at) => { if (at) try { collab()?.updateCursor?.(at.x, at.y) } catch { /* not in a room */ } },
    onDrag: (drag) => tell({ drag }, !drag),
  })
  if (chosen.length) view.select(chosen)

  // The view shows itself with its first frame, which stands still and flat, and then moves; its root says which. The
  // page draws nothing of its own until it rests (with less motion asked for it does not move at all).
  const root = host.querySelector(':scope > .sbv')
  const settle = () => { if (settled || gone) return; settled = true; mark('open'); hear.onSettled?.() }
  const watch = root && new MutationObserver(() => {
    if (root.style.visibility) return
    const still = root.dataset.state === 'still'
    if (!shown) {
      shown = true
      frames(2).then(() => { if (root.dataset.state === 'still') settle() })
      // Someone else's pointer keeps the view drawing, so it may never say it is still: the camera is there by now.
      setTimeout(settle, OPEN_MS + 150)
    }
    else if (!still) moved = true
    else if (moved) settle()
  })
  watch?.observe(root, { attributes: true, attributeFilter: ['data-state', 'style'] })
  tell({ view: '3d' }, true)

  /** The canvas's own selection follows, so chat, the menus and 2D are about the same notes. */
  let held = chosen.length
  function choose(ids) {
    held = ids.length
    if (held) asItIs()
    const nodes = ids.map((id) => v2.getNode(id)).filter(Boolean)
    if (nodes.length) v2.selectNodes(nodes)
    else v2.clearSelection?.()
  }

  // ── Changes, gathered into one look a frame ──────────────────────
  const say = () => { saidKeep = offer && !kept ? keepNow() : null; hear.onSuggestion?.(offer && !kept ? { id: offer.id, label: offer.label, sets: offer.sets, yes: offer.yes, says: offer.says, more: offer.more, shown: Boolean(seen), keep: saidKeep, size: seen?.known ? sizeOf(seen.known) : null, space: seen?.known?.space ?? null } : null) }
  /** Which suggestion is offered, and whether it is on screen, once the slate or the suggestions changed. → whether the view needs a whole other slate */
  const suggest = () => {
    if (kept) return false
    const was = seen
    offer = suggestionOf(live.get(), actions.filter((action) => !answered.has(action.actionId)))
    // One that comes while someone has a note in hand, or to a person who only looks, waits to be asked for.
    if (offer && !met.has(offer.id)) { met.add(offer.id); if (!editable || held) putAway.add(offer.id) }
    seen = offer && !putAway.has(offer.id) ? { ...offer, shown: shownAs(offer.slate), known: null, again: was?.id === offer.id } : null
    if (seen) suggestedSlates.set(seen.shown, { id: offer.id, list: actions })
    clock()
    if (was) view.setGhosts([])
    say()
    return Boolean(was || seen)
  }
  /** Whether the first box has a part outside the second, a unit let go. */
  const reachesPast = (a, b) => Boolean(a && b) && [0, 1, 2].some((i) => a.min[i] < b.min[i] - 1 || a.max[i] > b.max[i] + 1)
  /**
   * What the slate would be is worked out: its size is said, what differs is marked, and all of it is in view if it grew
   * or has a note more: one in a corner nothing stood in is out of view though the size stays the same.
   */
  function seenBuilt(build) {
    const mine = seen
    mine.known = learn(null, build)
    const now = known?.bounds, then = mine.known.bounds
    const here = new Set(live.get().nodes.map((node) => node.options.id))
    if (reachesPast(then, now) || (!mine.again && mine.noteIds.some((id) => !here.has(id)))) fitNext = true
    setTimeout(() => { if (!gone && seen === mine) view.setGhosts([{ id: mine.id, label: mine.label, slate: mine.shown, noteIds: touchedBy(mine, mine.known, known) }]) })
    say()
  }
  const redraw = (ids) => { view.refresh(ids); api.onChange?.() }
  function asItIs() { if (!seen || kept) return; putAway.add(seen.id); suggest(); redraw() }
  /**
   * What was kept is on the canvas: the slate itself from here, with all of it in view. The canvas chooses a note as it
   * is added, and the view fits what is chosen: a kept suggestion with a new note in it showed that note alone.
   */
  const landed = () => { if (!kept) return; clearTimeout(kept); kept = null; choose([]); view.select([]); fitNext = true }
  const look = () => {
    waiting = 0
    if (gone) return
    const ids = pending
    pending = []
    const revealed = live.changed(ids)
    if (ids === null) landed()
    if (kept) return
    const other = suggest() || revealed
    // The cards beside it are about the slate as it is, whatever is on screen.
    if (seen) ask({ slate: shownAs(live.get()) }).then(learned, () => {})
    redraw(other ? undefined : ids ?? undefined)
  }
  const changed = (ids) => {
    if (gone || (ids && !ids.length)) return
    pending = ids && pending ? [...pending, ...ids] : null
    waiting ||= requestAnimationFrame(look)
  }

  /** One finished change: a plan of the slate's own operations, saved, shared and undone as any other. */
  function edit(plan) {
    asItIs()
    const done = Promise.resolve().then(() => run(slate, plan))
    const about = plan.operations.flatMap((one) => (one.kind === 'update_nodes' ? one.target.ids : [null]))
    const then = () => changed(about.includes(null) ? null : about)
    return done.then(() => { then(); return true }, (error) => { hear.onRefused?.(error); changed(null); return false })
  }

  // What others drag is drawn over the note until the note they changed has arrived: not before, or it would jump back.
  const drags = new Map(), spent = new WeakSet()
  const showPeers = () => { if (!gone) view.setPeers([...peersOf(users).map((peer, i) => ({ ...peer, drag: drags.get(users[i].clientID)?.drag ?? null })), ...(own ? [own] : [])]) }
  function arrived(ids) {
    let any = false
    for (const [who, { drag, timer }] of drags) if (!ids || drag.ids.some((id) => ids.includes(id))) { clearTimeout(timer); spent.add(drag); drags.delete(who); any = true }
    // The view has the new build first.
    if (any) setTimeout(showPeers)
  }
  const others = (list) => {
    users = list ?? []
    for (const { clientID: who, drag } of users) {
      const last = drags.get(who)
      if (Array.isArray(drag?.ids) && !spent.has(drag)) { clearTimeout(last?.timer); drags.set(who, { drag }) }
      else if (last && !last.timer) last.timer = setTimeout(() => { drags.delete(who); showPeers() }, LET_GO_MS)
    }
    showPeers()
  }
  const stopUndo = slate.onUndoRedo?.(() => changed(null))
  // A note a board shows only once it is answered stands here the moment it is on the canvas.
  const stopHidden = live.watch(() => changed(null))

  let leaving = null
  async function goBack({ still = false, note = null, write = null } = {}) {
    if (gone) return
    asItIs()
    const writes = Boolean(note && write && editable && v2.getNode?.(note)?.canEditTextInline?.())
    const frame = note ? onNote(note, writes) : asLeft()
    if (note) { holdKeyboard(); place(frame); if (writes) try { write(note) } catch (error) { console.warn('The words of the note did not open.', error) } }
    if (root && shown && !dark) {
      // A camera that cannot be moved (the graphics are lost on the way) must not keep anyone in 3D.
      try { await view.shot({ frame, turn: 0, tilt: 0, rise: 0, lens: 0, spread: 0 }, { ms: still ? 0 : note ? NOTE_MS : BACK_MS }) } catch { /* 2D is drawn at the same place all the same */ }
      if (!note) v2.canvas.viewbox(frame.x, frame.y, frame.width, frame.height)
    }
    mark(null)
    // The canvas is drawn again under the 3D view, which shows the same picture and stands still.
    await frames(2)
    api.destroy()
  }

  const api = {
    /** Called after a change was read, for a page with no view to draw it (SolidPicture). */
    onChange: null,
    view, edit, choose,
    slate: () => live.get(),
    /** Whether a board on the canvas still hides this note from this person. */
    hides: live.hides,
    /** The slate on screen: a suggestion's while one is shown (SolidPicture draws it). */
    onScreen: () => (seen ? seen.shown : live.get()),
    known: () => known,
    changed,
    /** A package that reached the canvas, from here or from the room. */
    heard: (pkg) => changed(changedIds(pkg)),
    select: (ids) => { if (kept && ids.length) return; held = ids.length; if (held) asItIs(); view.select(ids) },
    setUsers: others,
    setSuggestions(list) {
      if (gone || list === actions || (!list.length && !actions.length)) return
      actions = list
      if (suggest()) redraw()
    },
    /** Shows the waiting suggestion as it would be kept, or the slate as it is. */
    showSuggestion(on) {
      if (!offer || on === Boolean(seen)) return
      // asked for, not come about because a note was picked up: then the view stays where the hand is
      if (!on) { if (seen && (!known || seen.removed.length || reachesPast(known.bounds, seen.known?.bounds))) fitNext = true; asItIs(); return }
      putAway.delete(offer.id)
      choose([])
      view.select([])
      suggest()
      redraw()
    },
    /** answer: 'keep' or 'discard'; decide(id, list: what the picture on screen was drawn from) → a promise of it saved. What was kept stays on screen until the canvas has it. */
    async answer(answer, decide) {
      if (!offer || kept || (answer === 'keep' && (!seen || keepNow() === 'drawing'))) return
      const { id } = offer, list = keepNow() === 'ready' ? drawn.list : actions
      answered.add(id)
      if (answer === 'keep') { kept = setTimeout(() => changed(null), KEEP_SEEN_MS); say() }
      else if (suggest()) redraw()
      try {
        const done = await decide(id, list)
        if (answer === 'keep' && done?.kept && !done.kept.length) throw Object.assign(new Error(MOVED_ON), { reason: MOVED_ON })
      } catch (error) {
        answered.delete(id)
        clearTimeout(kept)
        kept = null
        if (!gone && suggest()) redraw()
        throw error
      }
    },
    /** A slider's number while it is held: shown here as it moves and to the others, and stored when it is let go. */
    hold(ids, change) {
      own = ids ? { id: 'held', name: '', color: '#2f6fed', drag: { ids, ...change } } : null
      showPeers()
      tell({ drag: ids ? { ids, ...change } : null }, !ids)
    },
    /**
     * Back to 2D: settles flat on the view the person left, then steps aside. `note`: a note opened from 3D, in the
     * middle of what is free. 2D has its place at once, unseen under 3D, and `write(id)` opens its words there before the
     * glide, if this person may write in it: in the press itself, as a phone's keyboard asks, and so every letter typed on
     * the way is in them. Asked twice, it goes once.
     */
    leave: (how) => (leaving ??= goBack(how)),
    destroy() {
      if (gone) return
      gone = true
      cancelAnimationFrame(waiting)
      clearTimeout(kept)
      clearTimeout(slow)
      watch?.disconnect()
      for (const type of PRESSES) host.removeEventListener(type, pass, true)
      host.style.pointerEvents = ''
      if (typeof stopUndo === 'function') stopUndo()
      stopHidden()
      tell({ view: '2d', drag: null }, true)
      mark(null)
      view.destroy()
    },
  }
  return api
}
