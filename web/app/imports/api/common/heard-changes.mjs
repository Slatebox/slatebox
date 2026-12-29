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
import { followStamps, newer, stampsOf } from './last-said.mjs'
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

/** What a change says of the slate, by name: { notes: id -> its properties, or EVERYTHING; settings }. Null: it does not say. */
export function saidBy({ type, data }) {
  if (type === REPLACED) {
    if (!data?.did) return null
    const notes = new Map(list(data.did.changed).map(({ id, keys, lines }) => [id, [...list(keys).map(pathOf), ...(list(lines).length ? [LINES] : [])]]))
    for (const id of [...list(data.did.added), ...list(data.did.removed)]) notes.set(id, [EVERYTHING])
    return { notes, settings: list(data.did.options) }
  }
  if (type.startsWith('onSlate')) return { notes: new Map(), settings: setOnSlate(type, data) }
  const paths = setOnNote(type, data).map((path) => path.replace(/^~/, ''))
  return { notes: new Map([...notesNamed(data), ...[data?.parentId, data?.childId].filter(isText)].map((id) => [id, paths])), settings: [] }
}

/** The same as names to look in (id -> its paths, a note that came or went with '*'), of a whole slate that doesn't say when what was done. */
export function namesOf({ type, data }) {
  if (type !== REPLACED || (data?.at && !data.did)) return undefined
  return new Map([...saidBy({ type, data })?.notes ?? []].map(([id, paths]) => [id, new Set(paths)]))
}

/** What one message changed itself, with when, as `at` says it (last-said.mjs). */
function ownStepOf(pkg) {
  const { notes, settings } = saidBy(pkg) ?? { notes: [], settings: [] }
  const stamps = (keys) => Object.fromEntries(keys.map((key) => [key, [pkg.timestamp, pkg.clientID]]))
  return { notes: Object.fromEntries([...notes].map(([id, paths]) => [id, stamps(paths)])), settings: stamps(settings), ...(pkg.data?.did?.order && { order: true }) }
}
/**
 * When each thing on a whole slate was last changed, as its page says; what an undo changed itself: with the undo. Null: it doesn't say.
 * (`step`: what that undo changed itself, of a page that was away from the room. Its `did` is all since then, and a version it took back
 * may be in neither: slateboxjs src/core/ownSteps.ts awayStep)
 */
export function toldBy(pkg) {
  const at = pkg?.data?.at
  if (!at || !pkg.data.did) return at ?? null
  const step = ownStepOf(pkg)
  if (pkg.data.step) {
    const own = ownStepOf({ ...pkg, data: { ...pkg.data, did: pkg.data.step } })
    for (const [id, map] of Object.entries(own.notes)) step.notes[id] = { ...step.notes[id], ...map }
    Object.assign(step.settings, own.settings)
  }
  const notes = Object.entries(step.notes).map(([id, map]) => [id, Object.hasOwn(map, EVERYTHING) ? map : { ...at.notes?.[id], ...map }])
  return { ...step, notes: { ...at.notes, ...Object.fromEntries(notes) }, settings: { ...at.settings, ...step.settings } }
}
// What is newer in a teammate's whole slate (`at`, last-said.mjs) than on this page (`has`), by name. The rest is as the page had it.
function newerOf(at, has) {
  const said = stampsOf(at)
  const paths = Object.entries(at.notes ?? {}).map(([id, map]) => [id, Object.keys(map).filter((path) => newer(said.note(id, path), has.note(id, path)))])
  return {
    changed: paths.map(([id, all]) => ({ id, keys: all.filter((path) => path.startsWith('options.')).map((path) => path.slice(8)), lines: all.filter((path) => path === LINES) })),
    added: paths.filter(([, all]) => all.includes(EVERYTHING)).map(([id]) => id), options: Object.keys(at.settings ?? {}).filter((key) => newer(said.setting(key), has.setting(key))),
  }
}


/** Follows the changes one page draws, in order. `drawn`: (id) → the options of that note as the page has them now. */
export function followHeard(drawn = null) {
  let count = 0
  let from = 0 // what is up to here was in a save that was answered
  let sent = 0 // ... in a save at all
  let before = 0 // ... that the server took before it put back a version this page doesn't have
  let on = 0 // the version put back that this page's saves were stored on, though it doesn't have it (saved)
  let stored = true // whether what they stored there (KEPT) counts as this person's still
  // notes: id -> what was changed of it, property -> when last (`any`: of any note, where the change names none); settings:
  // the same of the slate; order: when that last changed
  // (`ever`: when each of these was last changed, saved or not; `done`: the same, less what the room only gave back: again)
  const side = () => ({ notes: new Map(), any: {}, settings: {}, order: 0, ever: { notes: new Map(), settings: {}, all: 0 }, done: { notes: new Map(), settings: {} } })
  const [own, others] = [side(), side()]
  const stamps = followStamps()
  const at = (keys) => Object.fromEntries(keys.map((key) => [key, count]))
  const left = new Map() // id -> sizes and letter colors as the last who set them left them, of others
  // 'id path' -> the values this had here as text, the last one last: an old whole slate brings one of them, a change this page never heard of does not (`named`: when the last one came)
  const past = {}
  const had = (id, path, value, older) => {
    const { named = count, ...was } = past[`${id} ${path}`] ?? {}
    if (older && Object.values(was).includes(value)) return
    const all = Object.values(was).filter((one) => one !== value)
    past[`${id} ${path}`] = Object.assign((older ? [value, ...all] : [...all, value]).slice(-20), { named: older ? named : count })
  }
  // 'id path' -> the newest word of it, { stamp, value }, where an older one that crossed it was drawn over it
  const tops = new Map()
  const crossed = (id, path) => {
    const [name, stamp] = [`${id} ${path}`, stamps.over(id, path)]
    if (!stamp) tops.delete(name)
    else if (newer(stamp, tops.get(name)?.stamp)) tops.set(name, { stamp, value: Object.entries(past[name] ?? {}).filter(([key]) => key !== 'named').at(-1)?.[1] })
  }
  const mark = (who, id, paths) => {
    if (!paths.length) return
    paths.forEach((path) => crossed(id, path))
    who.notes.set(id, { ...who.notes.get(id), ...at(paths) })
    for (const { notes } of [who.ever, who.done]) notes.set(id, { ...notes.get(id), ...at(paths) })
    paths.forEach((path) => had(id, path, JSON.stringify(drawn?.(id)?.[path.slice(8)] ?? null)))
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
    if (who === others && !did) who.ever.all = count
    for (const { id, keys, lines } of list(did?.changed)) mark(who, id, [...list(keys).map(pathOf), ...(list(lines).length ? [LINES] : [])])
    for (const id of [...list(did?.added), ...list(did?.removed)]) mark(who, id, [EVERYTHING])
    if (list(did?.removed).length) who.any[LINES] = count
    if (did?.order) who.order = count
    for (const one of [who.settings, who.ever.settings, who.done.settings]) Object.assign(one, at(list(did?.options)))
  }
  // `again`: the room gives this page's own change back to it, on top of a whole slate. It is what its person did last, as
  // they did it then, and nothing new to save.
  const laid = new WeakMap() // a teammate's whole slate -> what it changed here
  const add = (who, pkg, again = false) => {
    if (again) {
      const saved = { notes: new Map(who.notes), any: { ...who.any }, settings: { ...who.settings }, order: who.order, done: { notes: new Map(who.done.notes), settings: { ...who.done.settings } } }
      add(who, pkg)
      Object.assign(who, saved)
      return
    }
    let old = false
    for (const { type, data } of packages(pkg)) {
      count += 1
      // (a teammate's page that has a version put back passes on what others did as well: `at` says when each was done)
      const told = type === REPLACED && !(who === own && data?.did) && toldBy({ ...pkg, data })
      const before = told ? stampsOf(stamps.at()) : null
      if (told) old = stamps.told(told, count, sent) || old
      // (with nothing said of it, one's own is the engine asking for one more save: slateboxjs src/core/collabRoom.ts rebuildFrom)
      else if (who === others || data?.action !== 'superseded') stamps.said(saidBy({ type, data }), [pkg.timestamp ?? Date.now(), pkg.clientID ?? 0], count, pkg.away)
      if (who === own && pkg.away && type === REPLACED && data?.did) stamps.together([pkg.timestamp, pkg.clientID])
      if (type === REPLACED) {
        const did = told ? newerOf(told, before) : data?.did
        if (data && who === others) laid.set(data, did)
        replaced(who, did)
        continue
      }
      if (type.startsWith('onSlate')) { for (const one of [who.settings, who.ever.settings, who.done.settings]) Object.assign(one, at(setOnSlate(type, data))); continue }
      if (type === 'onLineColorChanged') { Object.assign(who.any, at([LINES, 'options.lineColor'])); who.settings.defaultLineColor = count; continue }
      if (ORDERS.has(type)) { who.order = count; continue }
      // (a line names the notes it joins)
      const ids = /^(add|remove)Relationship$/.test(type) ? new Set([data?.parentId, data?.childId].filter((id) => typeof id === 'string')) : notesNamed(data)
      for (const id of ids) mark(who, id, setOnNote(type, data))
      if (!ids.size) { who.any[EVERYTHING] = count; if (who === others) who.ever.all = count }
      // (any note's lines to it go with it)
      if (type === 'onNodeDeleted') who.any[LINES] = count
    }
    return old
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
    /** ... which the room brought back to the page it was made on. */
    again: (pkg) => add(own, pkg, true),
    /** ... by anyone else, as the page drew it. Answers whether a save of this page's said something older of what it is told. */
    theirs: (pkg) => add(others, pkg),
    /** ... a teammate's whole slate, told as its drawing began, is drawn: a save made meanwhile does not have it. Who was the last to change what stays. */
    drew({ data }) {
      if (!laid.has(data)) return
      const kept = [others.ever, others.done].map(({ notes, settings, ...more }) => ({ ...more, notes: new Map(notes), settings: { ...settings } }))
      count += 1
      replaced(others, laid.get(data))
      ;[others.ever, others.done] = kept
    },
    /** A value this had here (`older`: before those known already), and all of them. */
    had,
    past,
    /** What came up to here was in a save that was answered. */
    from: () => from,
    /** What each side changed, and when last (mineAfter and theirsAfter in keepNewer.mjs). */
    own,
    others,
    /**
     * What its person was the last to change since the page opened, saved or not, as it is now (later changes don't move it):
     * note(id, path), the note's own coming or going with no path; any(id): anything of it; setting(key).
     */
    theirOwn() {
      const [mine, not] = [own, others].map(({ ever }) => ({ notes: new Map(ever.notes), settings: { ...ever.settings }, all: ever.all }))
      const last = (one, path) => Math.max(one?.[path] ?? 0, one?.[EVERYTHING] ?? 0)
      const note = (id, path = EVERYTHING) => last(mine.notes.get(id), path) > Math.max(last(not.notes.get(id), path), not.all)
      return { note, any: (id) => Object.keys(mine.notes.get(id) ?? {}).some((path) => !path.startsWith(along('')) && note(id, path)), setting: (key) => last(mine.settings, key) > Math.max(last(not.settings, key), not.all) }
    },
    /** What was changed after that point (`now`), and not only given back by the room: the same questions. `anyone`: by whomever; else by its person, whatever anyone did to it since. */
    since(at, anyone = false) {
      const all = anyone ? [own, others] : [own]
      const after = (one, key) => Math.max(one?.[key] ?? 0, one?.[EVERYTHING] ?? 0) > at
      return {
        note: (id, path = EVERYTHING) => all.some(({ done }) => after(done.notes.get(id), path)),
        any: (id) => all.some(({ done }) => Object.values(done.notes.get(id) ?? {}).some((when) => when > at)),
        setting: (key) => all.some(({ done }) => after(done.settings, key)),
      }
    },
    /**
     * An earlier version was drawn over these notes and settings (null: over all): what was done to them up to that point
     * (`now`) is over. What this person changed elsewhere and has not saved is theirs as before, and so is what the version left
     * as they had it (`stays(id, path)`, id null: a setting): a later one may take it.
     */
    restored(at, notes = null, settings = null, page = undefined, of = () => null, begun = at, stays = () => false) {
      const later = (one) => Object.fromEntries(Object.entries(one).filter(([, when]) => when > at && when !== KEPT))
      const over = (map) => {
        for (const [id, one] of map) if (!notes || notes.has(id)) { const rest = later(one); if (Object.keys(rest).length) map.set(id, rest); else map.delete(id) }
      }
      const unset = (one) => { for (const [key, when] of Object.entries(one)) if ((!settings || settings.includes(key)) && (when <= at || when === KEPT)) delete one[key] }
      const theirs = { notes: [...own.ever.notes].map(([id, one]) => [id, Object.entries(one).filter(([path]) => stays(id, path))]), settings: Object.entries(own.ever.settings).filter(([key]) => stays(null, key)) }
      for (const who of [own, others]) for (const one of [who, who.ever, who.done]) { over(one.notes); unset(one.settings) }
      for (const [id, one] of theirs.notes) if (one.length) own.ever.notes.set(id, { ...Object.fromEntries(one), ...own.ever.notes.get(id) })
      Object.assign(own.ever.settings, { ...Object.fromEntries(theirs.settings), ...own.ever.settings })
      return stamps.restored(at, notes, settings, page, of, before, begun)
    },
    /** When each thing on the page was last changed, by the room's stamps (last-said.mjs). */
    stamps: () => stamps.at(),
    /** The newest word of this of a note, { stamp, value as text }, where the page shows an older one that crossed it; undefined elsewhere. */
    newest: (id, path) => tops.get(`${id} ${path}`),
    /** Where a save made now (`sending`) stands: for `saved`, once it is answered. */
    now: (sending = false) => { if (sending) sent = count; return count },
    /**
     * That save was answered. `behind`: the version put back that it was stored on and this page does not have. What it said
     * is stored there now, so what anyone changes of the same after it is no older than that version: until the next one is
     * put back, this page saves it as ever. `leftOut`: what of it the server did not take, as heard() said it: that is still
     * someone else's (its marks go on, just past this save).
     */
    saved(upTo, behind = 0, leftOut = null) {
      const turn = (which, to) => {
        for (const one of [...own.notes.values(), own.any, own.settings, own]) for (const key of Object.keys(one)) if (which(one[key])) one[key] = to
      }
      if (behind && behind !== on) { turn((when) => when === KEPT, 0); on = behind }
      if (behind) turn((when) => when > from && when <= upTo, KEPT)
      from = Math.max(from, upTo)
      if (!behind) before = from
      if (leftOut) {
        const still = from + 0.5
        const again = (id, keys) => others.notes.set(id, { ...others.notes.get(id), ...Object.fromEntries(keys.map((key) => [key, Math.max(others.notes.get(id)?.[key] ?? 0, still)])) })
        for (const id of leftOut.notes) again(id, [EVERYTHING])
        for (const { id, paths } of leftOut.paths) again(id, paths)
        for (const key of leftOut.settings ?? []) others.settings[key] = Math.max(others.settings[key] ?? 0, still)
        if (leftOut.order) others.order = Math.max(others.order, still)
      }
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

export { ownPatch } from './own-patch.mjs'
