// Whose the changes are that a page's next save holds. A page draws what everyone on the slate does, so its save patch
// (slate-save-patch.mjs) has a teammate's change too, until one of its saves was answered. That does no harm while the
// stored slate goes on from there. After an earlier version was put back, a page open since before it would write what a
// teammate did before the restore over the version. So each save says which of its changes its person did not make on a note
// themselves (request.heard), and the server leaves those out where the page does not have the stored version
// (server/common/older-page-saves.mjs patchOnto). A teammate's own page saves theirs.
//
// A person's own undo, redo or style sends the whole slate, with the names of what it changed (`did`, the engine's
// SlateChanges): those are that person's own changes, and those who have the version are shown them too (the engine's
// ownSteps.ts). A teammate's whole slate may change anything here.
//
// Two people's changes cross on their way: each page has its own first and then the other's. So who was last says nothing,
// and nothing a teammate does makes a change this page's person has not saved yet someone else's.
//
// MIT, runs without Meteor (scripts/heard-changes.test.mjs).
import { notesNamed } from './own-words.mjs'

const REPLACED = 'onSlateReplaced'
const ORDERS = new Set(['onNodeToFront', 'onNodeToBack'])
const list = (value) => (Array.isArray(value) ? value : [])
const packages = (pkg) => (Array.isArray(pkg) ? pkg : [pkg]).filter((one) => typeof one?.type === 'string')

// What a change sets, by its kind, as the canvas draws it (the engine's Invoker): properties of its note (LINES, or one
// of its options), or options of the slate. EVERYTHING: a change that doesn't say, a note that came or went.
const EVERYTHING = '*'
const LINES = 'relationships'
const PLACE = ['x', 'y', 'xPos', 'yPos']
const SIZE = ['width', 'height']
const LOCK = ['isLocked', 'allowDrag']
const NOTE = {
  onNodesMove: [...PLACE, 'groupId', ...LOCK], onNodePositioned: PLACE, onNodeResized: [...PLACE, ...SIZE],
  onNodeRotated: [...PLACE, ...SIZE, 'rotate', 'rotation', 'rotationAngle', 'textOffset'],
  onNodeLocked: LOCK, onNodeUnlocked: LOCK, onNodeLinkAdded: ['link'], onNodeLinkRemoved: ['link'], onNodeAITextChanged: ['ai'],
  onNodeEffectChanged: ['filters', 'animations'], onNodeImageChanged: ['image', 'imageOrigWidth', 'imageOrigHeight'],
  onNodeArtworkChanged: ['svgContent', 'svgString', 'artwork'], onLinePropertiesChanged: [LINES], addRelationship: [LINES], removeRelationship: [LINES],
}
// These name what they set themselves. ALIKE: the same under its other names.
const NAMING = new Set(['onNodeTextChanged', 'onNodeColorChanged', 'onNodeBorderPropertiesChanged', 'onNodeShapeChanged', 'onNodePaintChanged', 'onNodeTypeChanged', 'onNodeOptionsChanged'])
const [WORDS, SHAPE, INK] = [['text', 'textLines'], ['shape', 'vectorPath', 'shapeHint'], ['fontColor', 'foregroundColor']]
const ALIKE = { text: WORDS, textLines: WORDS, shape: SHAPE, vectorPath: SHAPE, fontColor: INK, color: ['backgroundColor'] }
// Some may set more on the way (`along`): a note grows with its words, and its words stay readable on a new color. That
// counts where nobody set it itself, and where it came after someone did and is not as they left it.
const ALONG = { text: SIZE, textLines: SIZE, fontSize: SIZE, fontFamily: SIZE, lineHeight: SIZE, color: INK, backgroundColor: INK, fillGradient: INK }
const along = (path) => `~${path}`
const ALONG_THE_WAY = new Set([...SIZE, ...INK].map((key) => `options.${key}`))
/** Whether a value is another one: a size is drawn and exported with rounding between. */
const another = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) >= 1 : a !== b)
const SLATE = {
  onSlateNameChanged: ['name'], onSlateDescriptionChanged: ['description'], onSlateBackgroundImageChanged: ['containerStyle'], onSlateBackgroundEffectChanged: ['containerStyle'],
  onSlateShowGridChanged: ['viewPort'], onSlateSnapToGridChanged: ['viewPort'], onSlateSnapToObjectsChanged: ['viewPort'], onSlateMindMapModeChanged: ['mindMapMode'],
  onSlateAutoResizeNodesBasedOnTextChanged: ['autoResizeNodesBasedOnText'], onSlateTagsAndTemplateMarkdownChanged: ['tags', 'templateMarkdown', 'templatePrompt'],
  onSlateTemplateChanged: ['isTemplate'], onSlateLayoutTypeChanged: ['layoutType', 'disableAutoLayoutOfManuallyPositionedNodes'], onSlateAISet: ['ai'],
  onSlateInfographicChanged: ['infographic'], onSlateSpace3dChanged: ['space3d'],
}
const KEPT = Infinity
const pathOf = (key) => (key === LINES || key === EVERYTHING ? key : `options.${key}`)
const of = (map, key) => (Object.hasOwn(map, key) ? map[key] : [])
/** The properties of a note a change sets, and those it may set along. */
function setOnNote(type, data) {
  if (Object.hasOwn(NOTE, type)) return NOTE[type].map(pathOf)
  const from = type === 'onNodeOptionsChanged' ? data?.options : data
  const keys = NAMING.has(type) ? Object.keys(from ?? {}).filter((key) => key !== 'id' && from[key] !== undefined).map((key) => (key === 'prop' ? String(from.prop) : key)) : []
  if (!keys.length) return [EVERYTHING]
  return [...keys, ...keys.flatMap((key) => of(ALIKE, key))].map(pathOf).concat(keys.flatMap((key) => of(ALONG, key)).map(pathOf).map(along))
}
const setOnSlate = (type, data) => (type === 'onSlateBackgroundColorChanged' ? ['containerStyle', ...(data?.style ? ['style'] : [])] : SLATE[type] ?? [EVERYTHING])

/** Follows the changes one page draws, in order. `drawn`: (id) → the options of that note as the page has them now. */
export function followHeard(drawn = null) {
  let count = 0
  let from = 0 // what is up to here was in a save that was answered
  let on = 0 // the version put back that this page's saves were stored on, though it doesn't have it (saved)
  let stored = true // whether what they stored there (KEPT) counts as this person's still
  // notes: id -> what was changed of it, property -> when last (`any`: of any note, where the change names none); settings:
  // the same of the slate; order: when that last changed
  const side = () => ({ notes: new Map(), any: {}, settings: {}, order: 0 })
  const [own, others] = [side(), side()]
  const at = (keys) => Object.fromEntries(keys.map((key) => [key, count]))
  const left = new Map() // id -> sizes and letter colors as the last who set them left them, of others
  const mark = (who, id, paths) => {
    if (!paths.length) return
    who.notes.set(id, { ...who.notes.get(id), ...at(paths) })
    const set = who === others && drawn ? paths.filter((path) => ALONG_THE_WAY.has(path)) : []
    if (!set.length) return
    const now = drawn(id) ?? {}
    left.set(id, { ...left.get(id), ...Object.fromEntries(set.map((path) => [path, now[path.slice(8)]])) })
  }
  const since = (when) => when > from && (stored || when !== KEPT)
  const lately = (one) => Object.values(one ?? {}).some(since)
  const sets = (one, path) => since(one?.[path]) || since(one?.[EVERYTHING])
  // A whole slate, by the names of what it changed itself.
  const replaced = (who, did) => {
    if (who === others) who.any[EVERYTHING] = count
    for (const { id, keys, lines } of list(did?.changed)) mark(who, id, [...list(keys).map(pathOf), ...(list(lines).length ? [LINES] : [])])
    for (const id of [...list(did?.added), ...list(did?.removed)]) mark(who, id, [EVERYTHING])
    if (list(did?.removed).length) who.any[LINES] = count
    if (did?.order) who.order = count
    Object.assign(who.settings, at(list(did?.options)))
  }
  const add = (who, pkg) => {
    for (const { type, data } of packages(pkg)) {
      count += 1
      if (type === REPLACED) { replaced(who, data?.did); continue }
      if (type.startsWith('onSlate')) { Object.assign(who.settings, at(setOnSlate(type, data))); continue }
      if (type === 'onLineColorChanged') { Object.assign(who.any, at([LINES, 'options.lineColor'])); who.settings.defaultLineColor = count; continue }
      if (ORDERS.has(type)) { who.order = count; continue }
      // (a line names the notes it joins)
      const ids = /^(add|remove)Relationship$/.test(type) ? new Set([data?.parentId, data?.childId].filter((id) => typeof id === 'string')) : notesNamed(data)
      for (const id of ids) mark(who, id, setOnNote(type, data))
      if (!ids.size) who.any[EVERYTHING] = count
      // (any note's lines to it go with it)
      if (type === 'onNodeDeleted') who.any[LINES] = count
    }
  }
  // whether someone may have changed any note, unnamed
  const whole = (who) => since(who.any[EVERYTHING])
  const touched = (who, id) => lately(who.notes.get(id))
  const ownNote = (id) => touched(own, id) || whole(own)
  /**
   * Whether this of a note (EVERYTHING: that it is there, or is not) is someone else's doing alone. What this person changed
   * and has not saved is theirs, whatever anyone does to it before or after: the other page may not have it, or not save it.
   */
  const isHeard = (id, path, note) => {
    const [mine, theirs] = [own.notes.get(id), others.notes.get(id)]
    if (sets(mine, path) || sets(own.any, path)) return false
    const way = mine?.[along(path)]
    // (what this page stored of it on that version, along with something else, is no older than that version either)
    if (stored && way === KEPT) return false
    if (since(others.any[path])) return true
    if (sets(theirs, path)) return !(since(way) && way > Math.max(...[path, EVERYTHING, along(path)].map((key) => theirs[key] ?? 0)) && Object.hasOwn(left.get(id) ?? {}, path) && another(left.get(id)[path], note?.options?.[path.slice(8)]))
    if (since(way)) return false
    if (since(theirs?.[along(path)])) return true
    return !touched(own, id) && (touched(others, id) || whole(others))
  }
  const heardSetting = (key) => !sets(own.settings, key) && (sets(others.settings, key) || (!lately(own.settings) && (lately(others.settings) || whole(others))))
  return {
    /** A change by this page's person. */
    mine: (pkg) => add(own, pkg),
    /** ... by anyone else, as the page drew it. */
    theirs: (pkg) => add(others, pkg),
    /** Where a save made now stands: for `saved`, once it is answered. */
    now: () => count,
    /**
     * That save was answered. `behind`: the version put back that it was stored on and this page does not have. What it said
     * is stored there now, so what anyone changes of the same after it is no older than that version: until the next one is
     * put back, this page saves it as ever.
     */
    saved(upTo, behind = 0) {
      const turn = (which, to) => {
        for (const one of [...own.notes.values(), own.any, own.settings, own]) for (const key of Object.keys(one)) if (which(one[key])) one[key] = to
      }
      if (behind && behind !== on) { turn((when) => when === KEPT, 0); on = behind }
      if (behind) turn((when) => when > from && when <= upTo, KEPT)
      from = Math.max(from, upTo)
      for (const { notes } of [own, others]) for (const [id, one] of notes) if (!lately(one)) notes.delete(id)
      for (const id of left.keys()) if (!others.notes.has(id)) left.delete(id)
    },
    /**
     * What of a save patch its person did not do: { notes: [id], paths: [{ id, paths }], order?, settings? }, or null when
     * all of it is theirs. `notes`: the whole note, changed, added, removed or back; `paths`: these properties of a changed
     * one; `settings`: these options of the slate. Where the page's saves were stored on a version it doesn't have (`on`),
     * `then` says the same for a slate that still stands on that one.
     */
    heard(patch) {
      const says = (counts) => {
        stored = counts
        try { return heardOf(patch) } finally { stored = true }
      }
      const all = says(false)
      const then = all && on ? says(true) ?? { notes: [], paths: [] } : null
      return then && JSON.stringify(then) !== JSON.stringify(all) ? { ...all, on, then } : all
    },
  }
  function heardOf(patch) {
    if (!lately(others.any) && !lately(others.settings) && !since(others.order) && ![...others.notes.values()].some(lately)) return null
    const notes = []
    const paths = []
    for (const one of patch.changed) {
      const not = one.paths.filter((path) => isHeard(one.id, path, one.note))
      if (not.length === one.paths.length) notes.push(one.id)
      else if (not.length) paths.push({ id: one.id, paths: not })
    }
    for (const { options: { id } } of patch.added) if (!ownNote(id) && isHeard(id, EVERYTHING)) notes.push(id)
    // (one this page stored something of on that version: its save may have put the note back there, after the save that took it off)
    for (const id of patch.removed) if (isHeard(id, EVERYTHING) && !(stored && Object.values(own.notes.get(id) ?? {}).includes(KEPT))) notes.push(id)
    // (gone and back since the last save: by this person's undo, or it is not theirs to put back)
    for (const { note: { options: { id } } } of patch.back ?? []) if (!ownNote(id)) notes.push(id)
    const order = Boolean(patch.order) && !since(own.order) && !whole(own) && (since(others.order) || whole(others))
    const settings = Object.keys(patch.options).filter(heardSetting)
    const said = settings.some((key) => key !== 'collabBaseline')
    return notes.length || paths.length || order || said ? { notes, paths, ...(order && { order }), ...(said && { settings }) } : null
  }
}

const isText = (value) => typeof value === 'string' && value.length > 0 && value.length <= 300
const isHeardOf = (heard, patch) => Boolean(heard) && typeof heard === 'object' && Array.isArray(heard.notes) && Array.isArray(heard.paths) &&
  heard.notes.length <= patch.changed.length + patch.added.length + patch.removed.length + (patch.back?.length ?? 0) && heard.paths.length <= patch.changed.length &&
  (heard.settings === undefined || (Array.isArray(heard.settings) && heard.settings.length <= Object.keys(patch.options).length && heard.settings.every(isText))) &&
  heard.notes.every(isText) && heard.paths.every((one) => isText(one?.id) && Array.isArray(one.paths) && one.paths.length <= 200 && one.paths.every(isText))
/** Whether a request's `heard` has the shape followHeard gives it, no longer than its patch. */
export const validHeard = (heard, patch) => isHeardOf(heard, patch) && (heard.then === undefined || (Number.isFinite(heard.on) && isHeardOf(heard.then, patch)))
/** What of it goes for a slate that stands on the version put back at `restore`. */
export const heardOn = (heard, restore) => (heard.then && heard.on === restore ? heard.then : heard)

/** The patch with only what its page's person did. The undo marker is the server's to judge (undoMarker). */
export function ownPatch(patch, heard) {
  const notes = new Set(heard.notes)
  const paths = new Map(heard.paths.map((one) => [one.id, new Set(one.paths)]))
  return {
    ...patch,
    changed: patch.changed.filter(({ id }) => !notes.has(id))
      .map((one) => (paths.has(one.id) ? { ...one, paths: one.paths.filter((path) => !paths.get(one.id).has(path)) } : one))
      .filter((one) => one.paths.length),
    added: patch.added.filter((note) => !notes.has(note.options.id)),
    removed: patch.removed.filter((id) => !notes.has(id)),
    ...(patch.back && { back: patch.back.filter(({ note }) => !notes.has(note.options.id)) }),
    order: heard.order ? null : patch.order,
    options: heard.settings ? Object.fromEntries(Object.entries(patch.options).filter(([key]) => !heard.settings.includes(key))) : patch.options,
  }
}
