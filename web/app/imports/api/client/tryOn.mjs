// A look tried on the open slate while a color is picked: drawn on this canvas only. Nothing goes to the room or the save,
// nothing is a step of the undo history, and nothing counts as someone's edit, so what is kept afterwards is one change,
// and what is not leaves no trace. back() draws what was there, and has to come right before the change that is kept: that
// one is then worked out from the slate as it was, as every other edit is.
// Nor does the page believe that it is stored: what a save sends, and what is taken for stored as an agent's edit is drawn
// meanwhile, is the slate without it (`triedOn`, saveSlateLite.js exportForSave). The undo history reads it that way too.
import { SlateOperations } from 'slateboxjs'

// What a color changes on a note, by how it is drawn again.
const FILL = ['backgroundColor', 'opacity', 'fillGradient']
const TEXT = ['foregroundColor', 'fontColor', 'textOpacity']
const BORDER = ['borderColor', 'borderWidth', 'borderStyle', 'borderOpacity']
const ART = ['svgContent', 'artwork']
const KEYS = [...FILL, ...TEXT, ...BORDER, ...ART]
// What the engine writes under a second name too as it exports a note.
const TWICE = { fontColor: 'foregroundColor', svgContent: 'svgString' }
const copy = (value) => (value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value)
const same = (a, b) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))

/** What is tried on, while it shows: `without(the slate as JSON)` puts back in there what there was. (noteGone.js: a note that is here only.) */
export function showing(engine, without, on) {
  const { undoRedo } = engine
  if (!engine.triedOn) {
    engine.triedOn = new Set()
    // (the history takes the slate as it is for its last step once someone else's change is drawn: an undo went back to a color on the way)
    const read = undoRedo?.beforeRemote
    if (read) undoRedo.beforeRemote = () => { const now = read.call(undoRedo); if (now) engine.triedOn.forEach((each) => each(now)); return now }
  }
  engine.triedOn[on ? 'add' : 'delete'](without)
}
const put = (into, name, value) => { if (value === undefined) delete into[name]; else into[name] = copy(value) }

/** The slate's notes as they are now, a copy that stays as it is while the canvas shows other colors. */
export const notesNow = (slate) => ((slate?.v2 ?? slate)?.getAllNodes?.() ?? []).map(({ options }) => ({ options: copy(options) }))

export function tryOn(slate) {
  const engine = slate?.v2 ?? slate
  const noteOf = (id) => engine.nodes?.one?.(id)
  // an edit made just before the picker opened is a step of its own
  engine.undoRedo?.flushPending?.()
  const tried = new Map() // id, or id and line → { read, put, was: the values there were, left: as this left them }

  // As someone else's change is drawn (nothing sent, nothing recorded), without telling the page that it is one.
  function draw(pkg) {
    if (engine.screenGovernedPackage?.(pkg.type, pkg.data) === null || typeof engine.invoker?.[pkg.type] !== 'function') return
    engine.beginRemoteApply?.()
    try { engine.invoker[pkg.type](pkg) } finally { engine.endRemoteApply?.() }
  }
  const readNote = (id) => { const { options } = noteOf(id); return Object.fromEntries(KEYS.map((key) => [key, copy(options[key])])) }
  const lineOf = (id, line) => noteOf(id)?.relationships?.getAssociations?.().find((one) => one.id === line)
  function track({ type, data }) {
    const { id, associationId: line, prop } = data
    const key = line ? `${id} ${line}` : id
    if (!line) { if (!tried.has(key)) tried.set(key, { id, was: readNote(id), left: null }) }
    else {
      const one = tried.get(key) ?? { id, line, type, was: {}, left: {} }
      if (!(prop in one.was)) { one.was[prop] = copy(lineOf(id, line)?.[prop]); one.left[prop] = one.was[prop] }
      tried.set(key, one)
    }
  }
  const now = (one) => (one.line ? Object.fromEntries(Object.keys(one.was).map((prop) => [prop, copy(lineOf(one.id, one.line)?.[prop])])) : readNote(one.id))
  const here = (one) => (one.line ? Boolean(lineOf(one.id, one.line)) : Boolean(noteOf(one.id)))

  /** The values there were put on what was tried, and what has to be drawn again for it. A teammate's change meanwhile stays. */
  function putBack() {
    const again = []
    for (const [key, one] of tried) {
      if (!here(one)) { tried.delete(key); continue }
      const is = now(one)
      if (one.left) for (const name of Object.keys(is)) if (!same(is[name], one.left[name])) one.was[name] = is[name]
      const other = Object.keys(is).filter((name) => !same(is[name], one.was[name]))
      if (!one.line) {
        const { options } = noteOf(one.id)
        for (const name of other) put(options, name, one.was[name])
      }
      if (other.length) again.push({ one, other })
    }
    return again
  }
  function drawAgain({ one, other }, drawn = []) {
    const { id } = one
    if (one.line) {
      for (const prop of other.filter((name) => !drawn.includes(name))) {
        draw({ type: one.type, data: { id, associationId: one.line, prop, val: one.was[prop] ?? null } })
        if (one.was[prop] === undefined) delete lineOf(id, one.line)[prop] // it had none of its own
      }
      return
    }
    const has = (keys) => other.some((key) => keys.includes(key))
    const { options } = noteOf(id)
    if (has(ART) && !drawn.includes('onNodeArtworkChanged')) draw({ type: 'onNodeArtworkChanged', data: { id, svgContent: options.svgContent ?? null, artwork: options.artwork ?? null } })
    if (has(FILL) && !drawn.includes('onNodeColorChanged')) {
      const words = TEXT.map((key) => [key, options[key]])
      draw({ type: 'onNodeColorChanged', data: { id, color: options.backgroundColor, opacity: options.opacity ?? 1 } })
      // (a fill turns automatic letters dark or light; the ones there were are right)
      if (one.was.opacity === undefined) delete options.opacity
      for (const [key, value] of words) { if (value === undefined) delete options[key]; else options[key] = value }
    }
    if (has(BORDER) && !drawn.includes('onNodeBorderPropertiesChanged')) draw({ type: 'onNodeBorderPropertiesChanged', data: { id } })
    if ((has(TEXT) || has(FILL)) && !drawn.includes('onNodeTextChanged')) draw({ type: 'onNodeTextChanged', data: { id } })
  }
  /** Only what still is as this left it: a change someone made meanwhile is in the slate. */
  const without = ({ nodes = [] }) => {
    for (const one of tried.values()) {
      const note = nodes.find(({ options }) => options.id === one.id)
      const into = one.line ? note?.relationships?.associations?.find(({ id }) => id === one.line) : note?.options
      if (!into || !one.left || !here(one)) continue
      const is = now(one)
      for (const [name, was] of Object.entries(one.was)) {
        if (!same(is[name], one.left[name]) || same(is[name], was)) continue
        if (one.line || name !== TWICE.fontColor) put(into, name, was)
        if (!one.line && TWICE[name]) put(into, TWICE[name], was)
      }
    }
  }
  const settled = (on) => { for (const one of tried.values()) one.left = now(one); showing(engine, without, on); (slate.onRunDrawn ?? engine.onRunDrawn)?.() } // 3D, where it is open, reads the slate again

  /**
   * Packages as an edit sends them, each about one note (data.id) or one of its lines; or a function that makes them, which
   * reads the notes as they were.
   */
  function show(packages) {
    const again = putBack()
    const list = (typeof packages === 'function' ? packages() : packages).filter(({ data }) => noteOf(data?.id))
    list.forEach(track)
    list.forEach(draw)
    for (const row of again) drawAgain(row, list.filter(({ data }) => data.id === row.one.id && data.associationId === row.one.line).map(({ type, data }) => (row.one.line ? data.prop : type)))
    settled(true)
  }
  /** A plan's changes without the notes that are gone by now. */
  const still = (operations) => operations.map((op) => ({ ...op, target: { ids: op.target.ids.filter(noteOf) } })).filter((op) => op.target.ids.length)
  const back = () => { putBack().forEach((row) => drawAgain(row)); settled() }
  return {
    show,
    back,
    /** The same for a plan's changes of notes, worked out on `notes` (notesNow, as the pick began). */
    plan(operations, notes) {
      const changes = still((operations ?? []).filter((op) => op.kind === 'update_nodes')), packages = []
      const ids = new Set(changes.flatMap((op) => op.target.ids))
      const collab = { invoke: (made) => packages.push(...made), send() {} }
      const stands = { options: {}, nodes: notes.filter(({ options }) => ids.has(options.id)), collab }
      if (changes.length) SlateOperations.applySlateOperations(stands, { message: 'A color tried on', operations: changes }, { send: false })
      show(packages)
    },
    /** Nothing is kept. */
    leave: back,
    still,
    /** Whether any of these notes is still on the slate, open to a change. */
    open: (ids) => ids.some((id) => noteOf(id) && !noteOf(id).options.isLocked),
  }
}

/**
 * The same for the slate's background. restyle(slate as JSON, value) → the slate with it, as the change itself is made
 * (presentationBake setSlateBackground): what it does to words that stand on the background is shown too.
 */
export function tryBackground(slate, restyle) {
  const engine = slate?.v2 ?? slate, look = tryOn(slate)
  const doc = JSON.parse(slate.exportJSON()), wordsOf = (color) => new Map(restyle({ options: doc.options, nodes: doc.nodes }, { color }).nodes.map(({ options }) => [options.id, options.fontColor]))
  // only the words a dark or a light background would turn are looked at again at each move
  const dark = wordsOf('#000000'), light = wordsOf('#ffffff')
  const nodes = doc.nodes.filter(({ options: o }) => dark.get(o.id) !== o.fontColor || light.get(o.id) !== o.fontColor)
  let was = engine.options.containerStyle, left = was
  const without = ({ options }) => { if (options && engine.options.containerStyle === left) put(options, 'containerStyle', was) }
  const paint = (style) => { engine.options.containerStyle = left = style; engine.applyContainerStyle?.() }
  const back = () => { if (engine.options.containerStyle === left) paint(was); showing(engine, without, false); look.back() }
  return {
    show(value) {
      if (engine.options.containerStyle !== left) was = engine.options.containerStyle // a teammate's, meanwhile
      const next = restyle({ options: doc.options, nodes }, value)
      paint(next.options.containerStyle)
      showing(engine, without, true)
      look.show(next.nodes.filter(({ options: o }, i) => o.fontColor !== nodes[i].options.fontColor).map(({ options: o }) => ({ type: 'onNodeTextChanged', data: { id: o.id, fontColor: o.fontColor } })))
    },
    back,
    /** back(), for a change that is about to paint the same background: the old one is not seen for a moment. */
    rest() { if (engine.options.containerStyle === left) engine.options.containerStyle = left = was; showing(engine, without, false); look.back() },
    leave: back,
  }
}
