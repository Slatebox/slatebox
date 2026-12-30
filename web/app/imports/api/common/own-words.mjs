// What a person wrote on a slate that the server does not have yet, told apart from what others on
// the slate did meanwhile. A page holds both: its live room draws everyone's changes, and its next
// save would send all of them. When the person's access has changed (offlineCanvas.js accessEnded),
// what they are offered to keep is their own, and never what others wrote.
import { changesOf } from './offline-slates.mjs'
import { CHECKED, checkedName, checkedOf, liveName } from './room-check.mjs'
import { baseCopy, drawnOf, foldsOf, goesOver, HAD_MOST, hadSome, nextStep, propertiesOf, saveBaseOf, savePatch, shortOf, WAITED_MS, WHERE_MOST, WHERE_VALUES } from './slate-save-patch.mjs'

const isId = (value) => typeof value === 'string' && value.length > 0
// Of a note or a value someone else's change took off, and of a note it brought (followEdits `drawn`).
const GONE = '\u0000gone'
const THERE = '\u0000there'
const brief = (value) => (value === GONE || value === THERE ? value : shortOf(value))
const ADDED = '\u0000added'

/** The notes a change names: { id }, { nodeId }, { nodeIds }, { nodes: [{ options: { id } }] }, or a list of these. */
export function notesNamed(data, found = new Set(), depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return found
  if (Array.isArray(data)) { data.forEach((item) => notesNamed(item, found, depth + 1)); return found }
  for (const [key, value] of Object.entries(data)) {
    if ((key === 'id' || key === 'nodeId') && isId(value)) found.add(value)
    else if (key === 'nodeIds' && Array.isArray(value)) value.filter(isId).forEach((id) => found.add(id))
    else if (value && typeof value === 'object') notesNamed(value, found, depth + 1)
  }
  return found
}

// The words a person puts on notes with one of their changes: [note id, text].
function textsIn(data, found = [], depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return found
  if (!Array.isArray(data) && isId(data.id) && typeof data.text === 'string') found.push([data.id, data.text])
  for (const value of Object.values(data)) textsIn(value, found, depth + 1)
  return found
}
// The words on lines a change names.
function labelsIn(data, found = [], depth = 0) {
  if (!data || typeof data !== 'object' || depth > 6) return found
  if (data.prop === 'label' && typeof data.val === 'string') found.push(data.val)
  if (typeof data.label === 'string') found.push(data.label)
  for (const value of Object.values(data)) labelsIn(value, found, depth + 1)
  return found
}
const TYPES = new Set(['onNodeTextChanged', 'onNodeAdded'])
// The notes one of a person's changes puts somewhere: a move, a new size or turn, and what an undo says it moved.
const MOVES = new Set(['onNodesMove', 'onNodePositioned', 'onNodeResized', 'onNodeRotated', 'onNodeAdded'])
const PLACED = new Set(['x', 'y', 'xPos', 'yPos'])
// (of one thing on a note, so many values this page's saves said are remembered)
const SAID_MOST = 8
const placedIn = ({ type, data }) => (MOVES.has(type) ? notesNamed(data)
  : [...[data?.did?.changed ?? []].flat().filter((one) => (one?.keys ?? []).some((key) => PLACED.has(key))).map((one) => one.id),
    ...(type === 'onNodeOptionsChanged' && Object.keys(data?.options ?? {}).some((key) => PLACED.has(key)) ? notesNamed(data) : [])].filter(isId))

/**
 * Follows who changed what on one page: mine(pkg) for the person's own changes, theirs(pkg) for everyone else's.
 * state: own, note id -> the words this person last typed on it (null: they changed it and typed nothing);
 *   others, the notes others changed; reworded, those others (may) have reworded since; labels and theirLabels, the words
 *   each side put on lines; all, someone replaced the whole slate; settings, someone changed the slate's own settings;
 *   drawn, drawnOptions, drawnOrder, what others' changes left on the page and no save of it holds yet (drewTheirs), and
 *   undone, what this person's undos took back (tookBack), marked, when they last replaced the whole slate, and took, the notes they took away (true) or brought (false):
 *   leftToThem goes by these. followed: the page has kept that record
 *   from the start (an older page did not, nor one that went on with what such a page kept: notOver).
 */
// How far ahead of this page's clock a change may be stamped by a clock that is right (ms).
const CLOCKS = 2000
// Several messages of one moment are stamped one after the other.
const TICKS = 50
const isMany = (value) => /^[[{]/.test(value)
const sameOrder = (a, b) => {
  const [here, there] = [new Set(a), new Set(b)]
  const [one, other] = [a.filter((id) => there.has(id)), b.filter((id) => here.has(id))]
  return one.every((id, index) => id === other[index])
}
export function followEdits() {
  const state = { own: new Map(), others: new Set(), reworded: new Set(), labels: new Set(), theirLabels: new Set(), all: false, settings: false, followed: true, drawn: new Map(), drawnOptions: new Map(), drawnOrder: null, marked: 0, took: new Map(), undone: new Map(), deleted: new Map(), told: new Map() }
  const { own, others, reworded, labels, theirLabels } = state
  const packages = (pkg) => (Array.isArray(pkg) ? pkg : [pkg]).filter((one) => one?.type)
  // The save base the record is told against, and when the save that made it was read off the page.
  let on = null
  let savedAt = 0
  // A save of this page stored something over what others had changed meanwhile (forget).
  let wroteOver = false
  // When this person last changed a note, by id.
  const ownAt = new Map()
  // Words of theirs from an earlier page, which the server had without that page hearing so (had): note id -> [words, when this page knew].
  const early = new Map()
  // What this page's saves said of each thing, in order, the slate's own value before them first: what an undo takes back of it.
  const said = new Map()
  const saidOf = (id, path) => said.get(id)?.get(path) ?? []
  // The words of each note that others' changes drew here last, and when.
  const shown = new Map()
  // Notes whose place this person set last, of all this page heard.
  const movedByMe = new Set()
  // What the save that was answered last said for this person, note id -> path -> value: it wrote that, also where the base had it before.
  let justSaid = new Map()
  const saidSo = (id, path, now) => justSaid.get(id)?.has(path) && justSaid.get(id).get(path) === (now?.[path] ?? GONE)
  // What this page's own saves wrote, note id -> path -> when the server answered, and the same for settings. Someone else's
  // change from before that, drawn only after it, was written over: the server has it no more, so this page has to say it.
  const wroteAt = { notes: new Map(), options: new Map() }
  // ... and what a save from before this page, delivered only now, wrote: note id -> path -> when
  const cameLate = new Map()
  const writes = (was = {}, now = {}, into, answered) => {
    for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) if (was[path] !== now[path]) into.set(path, answered)
  }
  // What others made of each thing on this page since it read the slate, one after the other (as short as shortOf has it), and how often:
  // 'note id path', a setting's 'options.key', and 'note id *' for a note that went or came (heardSince).
  const heardOf = (name, was = {}, now = {}) => {
    for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if ((was[path] ?? GONE) === (now[path] ?? GONE)) continue
      const { count = 0, made = [] } = state.told.get(name(path)) ?? {}
      state.told.set(name(path), { count: count + 1, made: [...made, brief(now[path] ?? GONE)].slice(-WHERE_VALUES) })
    }
  }
  // What agents' runs changed on the bases before this one, note id -> path -> when it was drawn here (slate-save-patch.mjs drawnOf).
  const ranAt = new Map()
  const ranOn = (id) => Math.max(0, ...(ranAt.get(id)?.values() ?? []), ...(drawnOf(on).get(id)?.values() ?? []))
  const ran = (id, path) => Math.max(ranAt.get(id)?.get(path) ?? 0, drawnOf(on).get(id)?.get(path) ?? 0)
  const forget = (upTo = Infinity, base = null) => {
    // (nor what was drawn while a save of this person's own value of the same was on its way: the server has theirs no more)
    const changed = (was, now, path) => (was?.[path] ?? GONE) !== (now?.[path] ?? GONE)
    for (const [id, paths] of state.drawn) {
      const [was, now] = [on.notes.get(id), base?.notes.get(id)]
      const wrote = (one, other, path) => changed(one, other, path) || Boolean(base && saidSo(id, path, other))
      const over = base && paths.has(GONE) && was && now && Object.keys({ ...was, ...now }).some((path) => wrote(was, now, path))
      // (a note this page's save has just brought, or brought back (`base.back`), that someone else deleted while it was on its way: their own save came before there
      // was anything to delete, so this page says it once more)
      const early = base && (!was || base.back?.has(id)) && now && paths.get(GONE)
      if (early && early[1] >= upTo && !early[6]) { paths.set(GONE, [...early.slice(0, 6), true]); wroteOver = true }
      for (const [path, [value, at, held, , , stale, , made = at]] of paths) {
        // (one the server did not take, and the page still shows: the base says what the server has, and it stays theirs)
        if (stale && now && path !== GONE && path !== ADDED && (now[path] ?? GONE) === value) { if (held === GONE) delete now[path]; else now[path] = held } else if (at >= upTo && !over && now && path !== GONE && path !== ADDED && wrote(was, now, path) && (now[path] ?? GONE) !== value) {
          // (theirs, drawn while a save of this page was on its way that stored something else there: made after this person's own,
          // it goes over that, once more. Made before, this person's stays stored. Words have one place in the room: whichever it kept is
          // what every page shows, whoever wrote first)
          const holds = now[path] ?? GONE
          const later = path === 'options.text' || (made > Math.max(ownAt.get(id) ?? 0, state.marked) && made <= Date.now() + CLOCKS)
          paths.set(path, [value, at, holds, nextStep(), [holds], !later, later])
          if (later) wroteOver = true
        } else if (at < upTo || over || wrote(was, now, path)) paths.delete(path)
      }
      if (!paths.size) state.drawn.delete(id)
    }
    for (const [key, [value, at, held, , , stale]] of state.drawnOptions) {
      if (stale && base && (base.options[key] ?? GONE) === value) { if (held === GONE) delete base.options[key]; else base.options[key] = held } // eslint-disable-line no-param-reassign
      else if (at < upTo || changed(on.options, base?.options, key)) state.drawnOptions.delete(key)
    }
    if (state.drawnOrder?.at < upTo) state.drawnOrder = null
    if (state.marked < upTo) state.marked = 0
  }
  // An agent's run was drawn over it and is in the base now: what was noted before that is not what the page shows.
  const overdrawn = () => {
    const { notes, options } = foldsOf(on)
    for (const [id, paths] of state.drawn) {
      for (const [path, [, , , step]] of paths) if (step < notes.get(id) || step < notes.get(`${id} ${path}`)) paths.delete(path)
      if (!paths.size) state.drawn.delete(id)
    }
    for (const [key, [, , , step]] of state.drawnOptions) if (step < options.get(key)) state.drawnOptions.delete(key)
  }
  // A save of the page holds what was drawn before it. A base that came another way (a slate read again) is a new start.
  const onto = (base, at = 0, answered = 0) => {
    if (on) overdrawn()
    if (base === on) return
    if (on && at > savedAt) forget(at, base)
    else if (on) forget()
    if (on && at > savedAt) {
      for (const [id, paths] of state.undone) { for (const [path, one] of paths) if (one.at <= at) paths.delete(path); if (!paths.size) state.undone.delete(id) }
      writes(on.options, base.options, wroteAt.options, answered)
      for (const [id, now] of base.notes) {
        const paths = wroteAt.notes.get(id) ?? new Map()
        writes(on.notes.get(id), now, paths, answered)
        for (const path of justSaid.get(id)?.keys() ?? []) if (saidSo(id, path, now)) paths.set(path, answered)
        if (paths.size) wroteAt.notes.set(id, paths)
      }
    } else { wroteAt.notes.clear(); wroteAt.options.clear(); state.told.clear() }
    if (on) for (const [id, paths] of drawnOf(on)) ranAt.set(id, new Map([...ranAt.get(id) ?? [], ...paths]))
    on = base
    savedAt = at
    justSaid = new Map()
    overdrawn()
  }
  // What one drawing changed of `was` (value by path), into `into`. A list or an object may hold this person's work beside
  // theirs: it is told only where nothing of this person's was in it before.
  const take = (into, was, now, held, over, older = () => false, made = undefined, from = {}) => {
    const at = Date.now()
    for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) {
      const [old, after] = [was[path] ?? GONE, now[path] ?? GONE]
      if (old === after) continue
      // (nor does the server have it: this page says it, soon)
      if (over(path)) { into.delete(path); wroteOver = true }
      else if (!(isMany(old) || isMany(after)) || old === (held?.[path] ?? GONE) || old === into.get(path)?.[0]) {
        // (what the server may hold where nobody changed it after them: what it held, and what they had made of it before)
        const [before, , , , stood = [held?.[path] ?? GONE]] = into.get(path) ?? []
        const stands = before === undefined || stood.includes(before) ? stood : [...stood.slice(0, 1), ...stood.slice(1).slice(2 - WHERE_VALUES), before]
        into.set(path, [after, at, held?.[path] ?? GONE, nextStep(), stands, older(path), false, made, from])
      }
      else into.delete(path)
    }
  }
  return {
    state,
    /**
     * Someone else's change was drawn: `before` and `after`, the page just before and just after ({ notes: note id -> its
     * properties as text, order: the ids of its notes, options: its settings as text }, the notes it touched only), and
     * `base`, `at`, `answered`: the page's save base, when the save that made it was read, and when the server answered it.
     * `made`: when they changed it. Where a save of this page answered since wrote over it, or stored a note again that they
     * had deleted, what the room now shows is not on the server: this page has to say it. So it does where their clock is
     * ahead, and `made` can't be told from it. `names`: what the change itself says it changed (id -> paths, a note that went or
     * came with '*'), of a whole slate; what else such a slate has older than an agent's change is no change of theirs, also
     * where their clock is ahead.
     */
    drewTheirs({ base, at, answered, made, by, since, names, before: from, after }) {
      onto(base, at, answered)
      const earlier = (when) => when !== undefined && (made < when || made > Date.now() + CLOCKS)
      // (from a clock ahead of this one, for nothing is made after it was heard: `made` says nothing then, and only what it names is new)
      const ahead = made > Date.now() + TICKS
      const unnamed = (id, path) => ahead && names && !(path ? ['*', path].some((one) => names.get(id)?.has(one)) : names.has(id))
      // (whoever changed it now could not know this person's words: the server did not have them yet, or `early`)
      const unheard = (id, had) => base.notes.get(id)?.['options.text'] !== had || earlier(wroteAt.notes.get(id)?.get('options.text')) || (early.get(id)?.[0] === own.get(id) && made < early.get(id)[1])
      const isHere = (id) => from.notes.get(id)?.['options.text'] === JSON.stringify(own.get(id))
      // (taken away before this person wrote in it, or before that could be heard: they are told, and their words are theirs to keep)
      const unknowing = [...from.notes.keys()].filter((id) => !after.notes.has(id) && own.get(id) && (made < ownAt.get(id) || (isHere(id) && unheard(id, from.notes.get(id)['options.text']))))
        .map((id) => ({ options: { id, text: own.get(id) }, relationships: { associations: [] } }))
      for (const id of new Set([...from.notes.keys(), ...after.notes.keys()])) {
        const [was, now] = [from.notes.get(id), after.notes.get(id)]
        if (Boolean(was) === Boolean(now)) heardOf((path) => `${id} ${path}`, was, now); else heardOf(() => `${id} *`, { '*': now ? GONE : THERE }, { '*': now ? THERE : GONE })
        if (now && was?.['options.text'] !== now['options.text']) shown.set(id, [shortOf(now['options.text'] ?? 'null'), Date.now()])
        const wrote = wroteAt.notes.get(id)
        if (was && !now && [...wrote?.values() ?? []].some(earlier)) { state.drawn.delete(id); continue }
        if (was && !now) { state.drawn.set(id, new Map([[GONE, [true, Date.now(), null, nextStep(), null, unnamed(id) ? ranOn(id) > 0 : made < ranOn(id)]]])); continue }
        if (!now) continue
        // (reworded before the server had this person's words: the same)
        const [mine, had, has] = [own.get(id), was?.['options.text'], now['options.text']]
        if (mine && had !== has && had === JSON.stringify(mine) && !has?.includes(had.slice(1, -1)) && unheard(id, had)) unknowing.push({ options: { id, text: mine }, relationships: { associations: [] } })
        if (['options.xPos', 'options.yPos'].some((path) => was?.[path] !== now[path])) movedByMe.delete(id)
        const paths = (was && state.drawn.get(id)) || new Map()
        take(paths, was ?? {}, now, base.notes.get(id) ?? (was ? null : {}), (path) => Boolean(was) && (earlier(wrote?.get(path)) || earlier(cameLate.get(id)?.get(path))), (path) => (unnamed(id, path) ? ran(id, path) > 0 : made < ran(id, path)), made, { by, since })
        if (!was && !own.has(id)) paths.set(ADDED, [true, Date.now(), null, nextStep(), null, false, false, made, { by, since }])
        if (paths.size) state.drawn.set(id, paths); else state.drawn.delete(id)
        for (const path of said.get(id)?.keys() ?? []) if ((was?.[path] ?? GONE) !== (now[path] ?? GONE)) said.get(id).delete(path)
      }
      if (from.options && after.options) heardOf((key) => `options.${key}`, from.options, after.options)
      if (from.options && after.options) take(state.drawnOptions, from.options, after.options, base.options, (key) => earlier(wroteAt.options.get(key)))
      if (!sameOrder(from.order, after.order)) state.drawnOrder = sameOrder(from.order, state.drawnOrder?.ids ?? base.order) ? { ids: after.order, at: Date.now() } : null
      return unknowing
    },
    /**
     * What the server did not take of what others changed on this page, with what it holds instead (`stood`, server/replaced-values.mjs
     * whereStands): the base says so, and what the page shows of it stays someone else's, not to be sent again as this person's.
     */
    notTaken(base, at, answered, stood) {
      const before = on
      onto(base, at, answered)
      const say = (to, records, path, holds) => {
        const [shown] = records.get(path) ?? [to[path] ?? GONE]
        records.set(path, [shown, Date.now(), holds, nextStep(), [holds], true])
        if (holds === GONE) delete to[path]; else to[path] = holds // eslint-disable-line no-param-reassign
      }
      for (const { id, path, value, cut } of stood) {
        // (`cut`: the server did not say what it has: until the page has read it, what this page knew before that save)
        const known = cut ? (id === null ? before?.options : path === '*' ? null : before?.notes.get(id))?.[path] ?? 'null' : value // eslint-disable-line no-nested-ternary
        const holds = known === 'null' ? GONE : known
        if (id === null) { say(base.options, state.drawnOptions, path, holds); continue }
        // (read in full after all: the slate has it)
        if (path === '*' && holds !== GONE && !base.notes.has(id)) { base.notes.set(id, {}); base.order.push(id); state.drawn.get(id)?.delete(ADDED) }
        const note = base.notes.get(id)
        if (!note) continue
        const records = state.drawn.get(id) ?? new Map()
        if (path === '*') {
          const has = holds === GONE ? {} : propertiesOf(JSON.parse(value))
          for (const one of new Set([...Object.keys(note), ...Object.keys(has)])) if (note[one] !== has[one]) say(note, records, one, has[one] ?? GONE)
          if (holds === GONE) {
            records.set(ADDED, [true, Date.now(), null, nextStep()])
            base.notes.delete(id)
            base.order.splice(base.order.indexOf(id), 1)
          }
        } else {
          // (a look goes by the name the page's note has it under)
          const names = [path, liveName(path)].filter((name) => name && note[name] !== undefined)
          for (const name of names.length ? names : [path]) say(note, records, name, holds)
        }
        if (records.size) state.drawn.set(id, records)
      }
    },
    /** The slate was read again and drawn with what others changed since on it (heardSince): that stays theirs against the new base. */
    drewAgain(base, at, answered, { drawn, options, order }) {
      onto(base, at, answered)
      const lay = (into, held, values) => { for (const [path, [value, , , , stands]] of values) into.set(path, [value, Date.now(), path === GONE || path === ADDED ? null : held?.[path] ?? GONE, nextStep(), stands]) }
      for (const [id, paths] of drawn) { const into = new Map(); lay(into, base.notes.get(id), paths); state.drawn.set(id, into) }
      lay(state.drawnOptions, base.options, options)
      if (order) state.drawnOrder = { ids: order, at: Date.now() }
    },
    /** A save was answered, and the base that follows from it comes next: what `patch` said for this person is what it wrote. */
    stored(patch) {
      const theirs = new Set((patch?.where ?? []).filter((one) => !one.own).map(({ id, path }) => `${id} ${path}`))
      justSaid = new Map((patch?.changed ?? []).map(({ id, paths, note }) => {
        const is = propertiesOf(note)
        return [id, new Map(paths.filter((path) => !theirs.has(`${id} ${path}`)).map((path) => [path, is[path] ?? GONE]))]
      }))
    },
    /** A save goes out: `patch`, against `base`. What it says of others' is theirs. */
    sent(patch, base) {
      const theirs = new Set((patch.where ?? []).filter((one) => !one.own).map(({ id, path }) => `${id} ${path}`))
      const note = (id, path, before, value) => {
        if (theirs.has(`${id} ${path}`)) return
        if (!said.has(id)) said.set(id, new Map())
        const all = saidOf(id, path)
        said.get(id).set(path, [...all, ...[before, value].map(shortOf).filter((one, i) => (i ? one !== all.at(-1) : !all.includes(one)))].slice(-SAID_MOST))
      }
      for (const { id, paths, note: now } of patch.changed) { const is = propertiesOf(now); for (const path of paths) note(id, path, base?.notes.get(id)?.[path] ?? 'null', is[path] ?? 'null') }
      for (const [key, value] of Object.entries(patch.options)) if (key !== 'collabBaseline') note(null, key, base?.options[key] ?? 'null', JSON.stringify(value ?? null))
    },
    /**
     * This person's Undo or Redo changed these (`steps`: [note id, or null for a setting, path, value before, value after]). Kept of
     * each until a save of it was answered: the values it took back that may have left the page, all of them where there were several
     * undos (one never saved is a change like any other: nobody else can have it). `since`: the revision this page knew then, `away`:
     * it did not have the room, so nobody there can have seen the step. `hadSaves`: the saves after `since` whose change it had all the same.
     * Answers what each page of the room has to show for the step to hold there: [{ id, path, was }], the last of `was` first said.
     */
    tookBack(steps, base, since, away = false, hadSaves = []) {
      return steps.map(([id, path, before, after]) => {
        const [had, to] = [shortOf(before), shortOf(after)]
        const all = saidOf(id, path)
        const from = all.lastIndexOf(to)
        const known = state.undone.get(id)?.get(path)
        // (what an earlier undo took back came later than this: the newest are the likeliest to be on the server)
        const first = shortOf((id === null ? base?.options : base?.notes.get(id))?.[path] ?? 'null')
        const left = [...(from >= 0 ? all.slice(from + 1) : all.filter((one) => one === had)), ...known?.was ?? []].filter((one) => one !== to)
        // (what the page showed just before was taken back as well: known to be on the slate, whoever put it there, a version they had
        // put back for one. Or where any of it left the page: the room had it, and a teammate's save may have said it)
        const back = (left.length || had === first) && had !== to && !left.includes(had) ? [...left, had] : left
        const was = back.filter((one, i) => !back.includes(one, i + 1)).slice(-WHERE_VALUES)
        if (was.length) state.undone.set(id, (state.undone.get(id) ?? new Map()).set(path, { to, was, since: known?.since ?? since ?? 0, had: [...new Set([...known?.had ?? [], ...hadSaves])].slice(-HAD_MOST), at: Date.now(), when: Date.now(), ...(away && { away }) }))
        else state.undone.get(id)?.delete(path)
        return { id, path, was: [...new Set([had, first, ...all.toReversed()])].slice(0, WHERE_VALUES) }
      })
    },
    /** Of what this person's undos took back, what someone else's change from before that (`made`), or by one who cannot have seen it, has just been drawn over. It is over with. */
    undoneOver({ made, before: from, after }) {
      const over = []
      for (const [id, paths] of state.undone) for (const [path, { to, when, away }] of paths) {
        const [was, now] = [from, after].map((all) => (id === null ? all.options : all.notes.get(id))?.[path])
        if (now === undefined || now === was || shortOf(was ?? 'null') !== to || (made > when && !away)) continue
        paths.delete(path)
        over.push({ id, path })
      }
      return over
    },
    /** A version put back was drawn. What this person had undone and the page (`look()`) shows no more, it has replaced: that is over with. */
    drewVersion(look) {
      if (!state.undone.size) return
      const now = look()
      for (const [id, paths] of state.undone) {
        const is = (id === null ? now.options : now.notes.get(id)) ?? {}
        for (const [path, { to }] of paths) if (shortOf(is[path] ?? 'null') !== to) paths.delete(path)
        if (!paths.size) state.undone.delete(id)
      }
    },
    /** Of what this person's step did (`steps`, as above), what someone else's change was drawn over while the step was (`after`: the page now). */
    overMeanwhile(steps, after) {
      const over = steps.filter(([id, path, , to]) => {
        const now = (id === null ? after.options : after.notes.get(id))?.[path]
        return now !== undefined && now !== to && (id === null ? state.drawnOptions : state.drawn.get(id))?.has(path)
      })
      for (const [id, path] of over) state.undone.get(id)?.delete(path)
      return over.map(([id, path]) => ({ id, path }))
    },
    /** What stands on the slate in place of what this person took back is drawn here now (`values`: [{ id, path }]): theirs, and the base has it. */
    drewStood(values) {
      for (const { id, path } of values) for (const name of [path, liveName(path)]) { if (id === null) state.drawnOptions.delete(name); else state.drawn.get(id)?.delete(name); said.get(id)?.delete(name) }
    },
    /** Whether this person was the last to move this note, of all the page heard. */
    movedLast: (id) => movedByMe.has(id),
    /**
     * This person takes over what a teammate changed (`values`: [{ id, path, value, was }], what it is from here, and what the page shows of it
     * now): theirs. Where the save base (`base`) has that value already, what stood in between is noted, or a save would have nothing to say of
     * it: a teammate's save may have put theirs on the slate since, and this page can't tell. (Noted
     * as of the moment before: a save made in this same one holds it.)
     */
    takesOver(values, base) {
      for (const { id, path, value, was } of values) {
        const paths = state.drawn.get(id)
        if (value !== undefined && was !== undefined && was !== value && base?.notes.get(id)?.[path] === value) state.drawn.set(id, (paths ?? new Map()).set(path, [was, Date.now() - 1, value, nextStep(), [value], false, false, Date.now()]))
        else paths?.delete(path)
        if (PLACE.includes(path)) movedByMe.add(id)
      }
    },
    /** Whether a save of this page was stored over a teammate's newer change since this was last asked: the page has to say theirs again. */
    wentOver() { const did = wroteOver; wroteOver = false; return did },
    /** `state` to keep, or send, with what the page holds against `base` (as it is now: the page goes on writing in its own). */
    stateFor(base, at, answered) {
      onto(base, at, answered)
      return { ...state, took: new Map(state.took), deleted: new Map(state.deleted), drawn: new Map([...state.drawn].map(([id, paths]) => [id, new Map(paths)])), drawnOptions: new Map(state.drawnOptions), undone: new Map([...state.undone].map(([id, paths]) => [id, new Map(paths)])) }
    },
    mine(pkg) {
      for (const one of packages(pkg)) {
        // (`superseded`: the engine's word that somebody else's whole slate stands here now, no step of this person's)
        if (one.type === 'onSlateReplaced' && one.data?.action !== 'superseded') {
          state.marked = Date.now()
          for (const id of [one.data?.removed].flat().filter(isId)) state.took.set(id, true)
          for (const id of [one.data?.did?.added].flat().filter(isId)) state.took.set(id, false)
          for (const id of [one.data?.removed, one.data?.did?.added].flat().filter(isId)) state.undone.delete(id)
        }
        // (a note that went, or came back, is that: what was undone in it before says nothing of it now)
        if (one.type === 'onNodeDeleted' || one.type === 'onNodeAdded') for (const id of notesNamed(one.data)) { state.took.set(id, one.type === 'onNodeDeleted'); state.undone.delete(id); state.deleted.delete(id) }
        for (const id of placedIn(one)) movedByMe.add(id)
        for (const id of notesNamed(one.data)) { ownAt.set(id, Date.now()); if (!own.has(id)) own.set(id, null) }
        if (TYPES.has(one.type)) for (const [id, text] of textsIn(one.data)) { own.set(id, text); reworded.delete(id) }
        for (const label of labelsIn(one.data)) labels.add(label)
      }
    },
    /**
     * This person deleted these notes (`at`: the room's time of that): how their page knew the words, as of revision `since`. A deletion that had to
     * wait gives way to new words of somebody else's (withUndone, server/replaced-values.mjs whereStands).
     */
    deleted(ids, base, since, at) {
      for (const id of ids) {
        const typed = own.get(id)
        const was = [...new Set([...this.knew(id, base), shortOf(base?.notes.get(id)?.['options.text'] ?? 'null'), ...(typeof typed === 'string' ? [shortOf(JSON.stringify(typed))] : [])])]
        state.deleted.set(id, { was: was.slice(0, WHERE_VALUES), since: Number.isSafeInteger(since) ? since : 0, at, when: Date.now() })
      }
    },
    /** This page can't save for now (no line, no right to edit): what this person deleted has to wait, however short that is. */
    waits() { for (const one of state.deleted.values()) one.waits = true },
    /** A note this person deleted stayed for somebody else's words. */
    stayed(id) { state.deleted.delete(id); state.took.delete(id) },
    theirs(pkg) {
      for (const one of packages(pkg)) {
        const ids = notesNamed(one.data)
        for (const label of labelsIn(one.data)) theirLabels.add(label)
        // the whole slate at once (an undo of theirs), or notes that are not named: any note may be changed, and reworded
        if (one.type === 'onSlateReplaced' || (!ids.size && one.type.startsWith('onNode'))) {
          state.all = true
          for (const id of own.keys()) reworded.add(id)
          continue
        }
        if (!ids.size) state.settings = true
        for (const id of ids) { others.add(id); if (TYPES.has(one.type)) reworded.add(id) }
      }
    },
    /** The server had this note no more, and the room gave it back with this person's words in it: it is theirs to save, as a note that is new. */
    cameBack(id) { if (own.has(id) && state.drawn.get(id)?.has(ADDED)) { state.drawn.delete(id); others.delete(id) } },
    /** The room was told only now that these words of theirs stand: what is made of the note until `until` was done without having read them. */
    stoodLate(id, text, until) { if (own.get(id) === text) early.set(id, [text, until]) },
    /** The words of a note this page knows, shortened: the last of others' it showed, and what it knows saved (`base`). */
    knew(id, base) {
      const [last, at] = shown.get(id) ?? []
      const saved = shortOf(base?.notes.get(id)?.['options.text'] ?? 'null')
      // (an agent's run drawn after it is in the base)
      if (last === undefined || at < ran(id, 'options.text')) return [saved]
      return at < savedAt ? [last, saved] : [last]
    },
    /** The server had this kept entry of theirs after all. Answers the notes with words of it that somebody else's change is drawn over here already. */
    had(entry) {
      // (of what it held, what the server stored of it; as it was delivered, however often this is asked)
      const stored = entry?.unchecked ? [] : entry.stored ?? savePatch(entry.saveBase, entry.slate)?.changed.map(({ id, paths }) => [id, paths]) ?? []
      for (const [id, paths] of stored) {
        const late = cameLate.get(id) ?? new Map()
        for (const path of paths) late.set(path, Math.max(late.get(path) ?? 0, entry.sent || Date.now()))
        cameLate.set(id, late)
      }
      return entry?.unchecked ? [] : notesWritten(screened(entry)).filter(({ options: { id, text } }) => { // eslint-disable-line no-use-before-define
        if (own.has(id)) return false
        own.set(id, text)
        early.set(id, [text, Date.now()])
        const [value, , , , , , , made] = state.drawn.get(id)?.get('options.text') ?? []
        return typeof value === 'string' && value !== JSON.stringify(text) && made < Date.now()
      })
    },
    /** Changes of this person's from before, which the page now draws: what they typed is theirs here too, and what others did is not. */
    drew(entry) {
      const was = entry?.edits
      if (!was?.followed) state.followed = false
      // (kept before the page knew what of its live room was out of date: only the words it says they typed)
      if (!entry?.unchecked) for (const note of notesWritten(screened(entry))) own.set(note.options.id, note.options.text) // eslint-disable-line no-use-before-define
      if (!was) return
      for (const [id, paths] of was.undone ?? []) for (const [path, one] of paths) if (!state.undone.get(id)?.has(path)) state.undone.set(id, (state.undone.get(id) ?? new Map()).set(path, { ...one, at: 0 }))
      for (const [id, one] of was.deleted ?? []) if (!state.deleted.has(id)) state.deleted.set(id, one)
      for (const [id, text] of was.own) if (!own.has(id)) own.set(id, text)
      for (const name of ['others', 'reworded', 'labels', 'theirLabels']) for (const one of was[name]) state[name].add(one)
      if (was.all) state.all = true
      if (was.settings) state.settings = true
    },
  }
}

/** What a page knew of the words this patch goes over, where only its save base is left of it. */
export const knewSaved = (patch, base) => goesOver(patch, (id) => [shortOf(base.notes.get(id)?.['options.text'] ?? 'null')])

// A note as the save base holds it (each property as text).
function noteOf(properties) {
  const note = { options: {} }
  for (const [path, value] of Object.entries(properties)) {
    if (path.startsWith('options.')) note.options[path.slice(8)] = JSON.parse(value)
    else note[path] = JSON.parse(value)
  }
  return note
}

const isLook = (key, value) => typeof value === 'number' || typeof value === 'boolean' ||
  (typeof value === 'string' && /colou?r|font|shape|path|style|align|weight/i.test(key))
const sameLine = (a, b) => (a?.id !== undefined && a.id === b?.id) || (a?.parentId !== undefined && a.parentId === b?.parentId && a.childId === b?.childId)

// A note of this person's with none of the others' words on it: words they did not type are the save base's.
function ownNote(note, saveBase, state) {
  const { id } = note.options
  const held = saveBase.notes.get(id)
  const was = held ? noteOf(held) : null
  let options = { ...note.options }
  if (state.all || state.others.has(id)) {
    const typed = state.own.get(id)
    const theirs = typeof typed !== 'string' || state.reworded.has(id)
    const words = !theirs ? options.text : typeof typed === 'string' ? typed : was?.options.text ?? ''
    // (what else others may have written on it: links, categories, anything but its place and look)
    options = Object.fromEntries(Object.entries(options).filter(([key, value]) => key === 'id' || isLook(key, value) || Object.hasOwn(was?.options ?? {}, key))
      .map(([key, value]) => [key, key === 'id' || isLook(key, value) ? value : was.options[key]]))
    if (words !== was?.options.text) delete options.textLines
    options.text = words
  }
  const lines = note.relationships?.associations
  if (!Array.isArray(lines) || !(state.all || state.theirLabels.size)) return { ...note, options }
  const associations = lines.map((line) => {
    const { label } = line
    if (typeof label !== 'string' || state.labels.has(label) || !(state.all || state.theirLabels.has(label))) return line
    const { label: gone, ...rest } = line // eslint-disable-line no-unused-vars
    const before = was?.relationships?.associations?.find?.((one) => sameLine(one, line))?.label
    return typeof before === 'string' ? { ...rest, label: before } : rest
  })
  return { ...note, options, relationships: { ...note.relationships, associations } }
}

/**
 * `entry` ({ slate, saveBase }) with this person's changes only: what others changed is as the server last held it. It holds
 * the whole slate always, also when a save cannot name its changes one by one: it may be saved as the slate.
 */
export function ownOnly(entry, state) {
  const { slate, saveBase } = entry
  const patch = changesOf(entry)
  const isMine = (id) => state.own.has(id) || (!patch.unnamed && !state.all && !state.others.has(id))
  const changed = new Set(patch.changed.map((one) => one.id))
  const nodes = []
  const theirs = new Set()
  for (const note of slate.nodes) {
    const id = note?.options?.id
    if (!isMine(id)) {
      if (theirs.has(id) || !saveBase.notes.has(id)) continue
      theirs.add(id)
      nodes.push(changed.has(id) ? noteOf(saveBase.notes.get(id)) : note)
      continue
    }
    nodes.push(ownNote(note, saveBase, state))
  }
  for (const id of patch.removed) if (!isMine(id)) nodes.push(noteOf(saveBase.notes.get(id)))
  const options = { ...slate.options }
  if (state.settings || state.all) for (const key of ['name', 'description']) if (Object.hasOwn(saveBase.options, key)) options[key] = JSON.parse(saveBase.options[key])
  return { ...entry, slate: { ...slate, nodes, options } }
}

/**
 * What is this person's at this moment, whatever is drawn after it. → (the page's save base by then) => their entry, without
 * what a save that was on its way has stored meanwhile.
 */
export function ownAt(slate, saveBase, state) {
  const held = { ...saveBase, notes: new Map([...saveBase.notes].map(([id, one]) => [id, { ...one }])), options: { ...saveBase.options } }
  const asIs = (one) => (one instanceof Map ? new Map([...one].map(([name, more]) => [name, asIs(more)])) : one instanceof Set ? new Set(one) : one)
  const whose = Object.fromEntries(Object.entries(state).map(([name, one]) => [name, asIs(one)]))
  const page = saveBaseOf(slate), at = Date.now()
  // (stored is what the base has now as the page had it then: what others stored since is no part of this)
  const take = (into, from, now) => { for (const [path, value] of Object.entries(now)) if (from[path] === value) into[path] = value }
  return (now) => {
    for (const [id, note] of now.notes) {
      if (!page.notes.has(id)) continue
      if (!held.notes.has(id)) { held.notes.set(id, {}); held.order = [...held.order, id] }
      take(held.notes.get(id), page.notes.get(id), note)
    }
    for (const id of [...held.notes.keys()]) if (!page.notes.has(id) && !now.notes.has(id)) held.notes.delete(id)
    take(held.options, page.options, now.options)
    return ownOnly({ slate, saveBase: { ...held, order: held.order.filter((id) => held.notes.has(id)) }, at }, whose)
  }
}

/** A kept entry as it may be offered to its person: `edits`, kept with it, says what on it is not theirs. */
export const screened = (entry) => (entry?.edits ? ownOnly(entry, entry.edits) : entry)

// Whether a note someone else added is still just as they made it.
const asTheyMadeIt = (note, paths) => { const now = propertiesOf(note); return [...paths].every(([path, [value]]) => path === ADDED || (now[path] ?? GONE) === value) && Object.keys(now).every((path) => paths.has(path)) }
/** The notes of `patch` with words of this person's own that the server did not take (`stood`): deleted meanwhile, or a redo over newer ones. */
export function wordsLeft(patch, stood) {
  const left = new Set(stood.map(({ id, path }) => `${id} ${path}`))
  const where = new Map((patch?.where ?? []).map((one) => [`${one.id} ${one.path}`, one]))
  return (patch?.changed ?? []).filter(({ id, paths, note }) => ['options.text', 'options.link', 'options.image'].some((path) => {
    if (!paths.includes(path)) return false
    const said = where.get(`${id} ${path}`)
    if (left.has(`${id} *`)) return !said || said.own
    return Boolean(said?.own && left.has(`${id} ${path}`) && said.was[0] !== shortOf(propertiesOf(note)[path] ?? 'null'))
  })).map(({ note }) => note)
}
/** Whether a note this person changed without a word (moved, restyled) was deleted meanwhile, and their change went with it. */
/**
 * What a page passed on of a teammate's (`patch`, passedOn) and the server did not take (`stood`), though the slate still holds what was
 * there before: it may have been saved and taken back, or never saved. [{ id, path, value, was }], for the person to use or leave.
 */
export function passedOver(patch, stood, edits) {
  if (!patch?.theirs) return []
  const where = new Map((patch.where ?? []).map((one) => [`${one.id} ${checkedName(one.path)}`, one]))
  const [notes, added] = [new Map(patch.changed.map((one) => [one.id, one.note])), new Map(patch.added.map((note) => [note.options.id, note]))]
  return stood.flatMap(({ id, path, value: was, cut }) => {
    if (cut || id === null) return []
    if (path !== '*') {
      const value = notes.has(id) ? checkedOf(propertiesOf(notes.get(id)))[path] ?? 'null' : was
      return value !== was && where.get(`${id} ${path}`)?.was.includes(shortOf(was)) ? [{ id, path, value, was }] : []
    }
    // (a note they added that is saved, and changed after that)
    if (was === 'null' || !added.has(id)) return []
    const [here, held] = [propertiesOf(added.get(id)), propertiesOf(JSON.parse(was))]
    return [...edits?.drawn?.get(id) ?? []].filter(([name, record]) => name !== ADDED && name !== GONE && name !== 'relationships' && here[name] === record[0] && here[name] !== held[name] && record[4]?.includes(held[name] ?? GONE))
      .map(([name]) => ({ id, path: name, value: here[name], was: held[name] ?? 'null' }))
  })
}
export const changeWent = (patch, stood) => {
  const theirs = new Set((patch?.where ?? []).filter((one) => !one.own).map(({ id, path }) => `${id} ${path}`))
  const gone = new Set(stood.filter(({ path, value }) => path === '*' && value === 'null').map(({ id }) => id))
  return (patch?.changed ?? []).filter(({ id, paths }) => gone.has(id) && paths.some((path) => !theirs.has(`${id} ${path}`))).map(({ id }) => id)
}
/** What the server holds of each thing it left unsaid (`cut`), off the slate as it answers it now. */
export function saidInFull(cut, stored) {
  const base = saveBaseOf(stored)
  const notes = new Map((stored?.nodes ?? []).map((note) => [note?.options?.id, note]))
  return cut.map(({ id, path }) => ({ id, path, value: (id === null ? base.options[path] : path === '*' ? notes.has(id) && JSON.stringify(notes.get(id)) : base.notes.get(id)?.[path]) || 'null' })) // eslint-disable-line no-nested-ternary
}

/**
 * A page writes what its person changed, field by field, and nothing else as theirs. What it holds of others goes along only
 * as "was this, became that", and is taken only where the slate still holds what was there before.
 * Of `patch`, what is someone else's (`edits.drawn`, followEdits) and what the server may hold where it is still to be taken:
 * [{ id, path, was }], a note they added with path '*', a setting with id null. The server takes no other (stillWhere).
 */
export function onlyWhere(patch, edits, { unnamed = false } = {}) {
  const where = []
  if (!edits?.drawn) return where
  // (`unnamed`: heard before the page was away, so also only where no save since named it: it may have been taken back)
  const more = unnamed ? { unnamed } : {}
  const sinceOf = (record) => (unnamed && Number.isInteger(record?.[8]?.since) ? { since: record[8].since } : {})
  const theirs = (id, path, is, record, first = null) => { if (record?.[4] && is === record[0] && path !== 'relationships') where.push({ id, path, was: [...new Set(record[4].flatMap((value) => (value === GONE ? first ?? [GONE] : [value])))].slice(0, WHERE_VALUES).map((value) => (value === GONE ? 'null' : shortOf(value))), ...(!record[6] && more), ...sinceOf(record) }) }
  for (const { id, paths, note } of patch.changed) {
    const drawn = edits.drawn.get(id)
    if (!drawn) continue
    // (a note they added, that this person changed: it is not brought back where it was deleted since)
    if (drawn.has(ADDED)) where.push({ id, path: '*', was: [] })
    const now = propertiesOf(note)
    // (a value a note may hold under two names, stored under one: without the canvas's own, what was there is what the stored one says)
    const stored = (path) => { const name = checkedName(path); return name === path ? null : drawn.get(name)?.[4] ?? [now[name] ?? GONE] }
    for (const path of paths) theirs(id, path, now[path] ?? GONE, drawn.get(path), stored(path))
  }
  for (const note of patch.added) { const paths = edits.drawn.get(note.options.id); if (paths?.has(ADDED) && asTheyMadeIt(note, paths)) where.push({ id: note.options.id, path: '*', was: [], ...more, ...sinceOf(paths.get(ADDED)) }) }
  for (const [key, value] of Object.entries(patch.options)) if (key !== 'collabBaseline') theirs(null, key, value === null && edits.drawnOptions.get(key)?.[0] === GONE ? GONE : JSON.stringify(value ?? null), edits.drawnOptions.get(key))
  return where.slice(0, WHERE_MOST)
}
const PLACE = ['options.xPos', 'options.yPos']
/**
 * `patch` with, in `where`, what it says of things this person's Undo or Redo changed (`edits.undone`, followEdits tookBack): that goes in
 * only over what their page had put there, or where nobody else has saved the same since (server/replaced-values.mjs whereStands).
 * A place goes as one, so a step that changed half of it says the other half too. `where`: what else is asked already.
 */
export function withUndone(patch, edits, where = []) {
  if (!patch || !(edits?.undone?.size || edits?.deleted?.size)) return patch && where.length ? { ...patch, where } : patch
  const has = new Set(where.map(({ id, path }) => `${id} ${path}`))
  const own = []
  const entry = (id, path, now) => { const one = edits.undone?.get(id)?.get(path); return one && one.to === shortOf(now) && !has.has(`${id} ${path}`) ? { id, path, was: one.was, own: true, since: one.since, ...hadSome(one) } : null }
  const changed = patch.changed.map((one) => {
    const now = propertiesOf(one.note)
    const asks = one.paths.map((path) => entry(one.id, path, now[path] ?? 'null')).filter(Boolean)
    const place = asks.find(({ path }) => PLACE.includes(path))
    for (const path of place ? PLACE : []) if (!asks.some((each) => each.path === path) && !has.has(`${one.id} ${path}`)) asks.push({ ...place, path, was: [shortOf(now[path] ?? 'null')] })
    own.push(...asks)
    return place ? { ...one, paths: [...new Set([...one.paths, ...PLACE])] } : one
  })
  for (const [key, value] of Object.entries(patch.options)) own.push(entry(null, key, JSON.stringify(value ?? null)))
  for (const id of patch.removed) {
    const one = edits.deleted?.get(id)
    if (one) own.push({ id, path: 'options.text', was: one.was, own: true, since: one.since, waited: Boolean(one.waits) || Date.now() - one.when > WAITED_MS })
  }
  const all = [...where, ...own.filter(Boolean)].slice(0, WHERE_MOST)
  return all.length ? { ...patch, changed, where: all } : patch
}
const isUndone = (one) => Boolean(one.own && one.since !== undefined)
/** Of what the server did not take of `patch` (`stood`), what its person's Undo had changed: [{ id, path, value, over }], `over` what they had gone back to. */
export function undoStood(patch, stood) {
  const asked = new Map((patch?.where ?? []).filter(isUndone).map((one) => [`${one.id} ${checkedName(one.path)}`, one]))
  const notes = new Map((patch?.changed ?? []).map(({ id, note }) => [id, propertiesOf(note)]))
  const all = stood.filter(({ id, path, cut }) => !cut && path !== '*' && asked.has(`${id} ${path}`)).map(({ id, path, value }) => {
    const name = asked.get(`${id} ${path}`).path
    return { id, path, value, over: (id === null ? JSON.stringify(patch.options[name] ?? null) : notes.get(id)?.[name]) ?? 'null' }
  })
  // (half a place that is the same goes with the other half)
  return all.filter((one) => one.value !== one.over || (PLACE.includes(one.path) && all.some((other) => other.id === one.id && PLACE.includes(other.path) && other.value !== other.over)))
}
/** ... and what of somebody else's change it passed on: [{ id, path, value }], `value` what this page shows there. */
export function othersStood(patch, stood) {
  const theirs = new Set((patch?.where ?? []).filter((one) => !one.own && one.id !== null).map(({ id, path }) => `${id} ${checkedName(path)}`))
  const notes = new Map((patch?.changed ?? []).map(({ id, note }) => [id, checkedOf(propertiesOf(note))]))
  return stood.filter(({ id, path, cut }) => !cut && CHECKED.test(path) && theirs.has(`${id} ${path}`) && notes.has(id)).map(({ id, path }) => ({ id, path, value: notes.get(id)[path] ?? 'null' }))
}
/** `patch` less what its person's Undo changed: the rest is what they did themselves. */
export function besidesUndone(patch) {
  const undone = new Set((patch?.where ?? []).filter(isUndone).map(({ id, path }) => `${id} ${path}`))
  return undone.size ? { ...patch, changed: patch.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => !undone.has(`${one.id} ${path}`)) })).filter(({ paths }) => paths.length) } : patch
}
/**
 * The page (`slate`, `saveBase`, `edits`) beside the same slate read again (`server`), while it is in the room: a teammate's change
 * can be on the page before their own save has stored it. It is the later word where the slate still holds what was there before
 * it (the rule above `onlyWhere`); anywhere else the slate's is. What the slate does not hold at all may be not stored yet, or
 * taken away since: the page goes on showing it, and the server says which when it is sent. `saveBase`: the page's base, so
 * that what goes on top of the slate is the page's and nothing else; `kept`: what of it is theirs, also once that is drawn
 * (followEdits drewAgain). The order of the notes has no "what was there before": the page's goes on top.
 * What the slate holds as the base has it may also be back: their change was stored, and taken back or replaced while this page did not
 * hear of it. Then two saves or more that this page does not know have named it (`recentTouches`, slate-save-core.mjs), the last of all
 * among them, and the slate's is the later word. It knows those up to revision `since`, `saves` (its own, and agents' edits it drew),
 * and, of what a version put back, those up to `drawnAt`: a note's id, or a setting's 'options.key' -> the revision it was drawn as.
 * Did it hear them change it back itself, and are the saves no more than the changes it heard, then what it shows came after those.
 */
export function heardSince({ slate, saveBase, edits }, server, { since, saves = new Set(), drawnAt = new Map() } = {}) {
  const touches = Number.isInteger(since) ? (server.recentTouches ?? []).filter((touch) => touch.revision > since) : []
  const back = (id, path, holds) => {
    // (a save names a setting as it stores it, `options.theme`; one of very many notes says `all`)
    const says = ({ properties = [], fields = [], all }) => (id === null
      ? fields.some((name) => name === `options.${path}` || name.startsWith(`options.${path}.`))
      : all || properties.some(([one, name]) => one === id && (name === '*' || checkedName(name) === checkedName(path))))
    const named = touches.filter((touch) => !(touch.revision <= drawnAt.get(id ?? `options.${path}`)) && says(touch))
    const unknown = named.filter(({ revision }) => !saves.has(revision)).length
    const told = edits.told?.get(id === null ? `options.${path}` : `${id} ${path}`)
    return unknown > 1 && !saves.has(named.at(-1).revision) && !(told?.made.includes(brief(holds)) && unknown <= told.count)
  }
  const base = { ...saveBase, notes: new Map(saveBase.notes), order: [...saveBase.order], options: { ...saveBase.options } }
  const kept = { drawn: new Map(), options: new Map(), order: null }
  const held = saveBaseOf(server)
  const here = saveBaseOf(slate)
  if (!edits?.drawn) return { saveBase, kept }
  const lay = (to, now, has, values, id, isNew = false) => {
    const theirs = new Map([...values].filter(([path, [value, , on]]) => path !== ADDED && path !== GONE && (isNew || (to[path] ?? GONE) === on) && (now[path] ?? GONE) === value && (has[path] ?? GONE) !== value))
    const goes = new Map([...theirs].filter(([path, [, , , , stands, stale]]) => !stale && stands?.includes(has[path] ?? GONE) && !(!isNew && (has[path] ?? GONE) === (to[path] ?? GONE) && back(id, path, has[path] ?? GONE))))
    if (PLACE.some((path) => theirs.has(path) && !goes.has(path))) PLACE.forEach((path) => goes.delete(path))
    for (const [path, [value]] of theirs) {
      const is = goes.has(path) ? has[path] ?? GONE : value
      if (is === GONE) delete to[path]; else to[path] = is // eslint-disable-line no-param-reassign
    }
    return goes
  }
  const drop = (id) => { base.notes.delete(id); base.order = base.order.filter((one) => one !== id) }
  for (const [id, paths] of edits.drawn) {
    const [now, has] = [here.notes.get(id), held.notes.get(id)]
    if (paths.has(GONE)) {
      if (now || !has || paths.get(GONE)[5]) continue
      // (taken away and brought back: the slate has it)
      if (base.notes.has(id) && back(id, '*', THERE)) { base.notes.delete(id); base.order = base.order.filter((one) => one !== id); continue }
      if (!base.notes.has(id)) base.order.push(id)
      base.notes.set(id, has)
      kept.drawn.set(id, paths)
    } else if (now && has) {
      const isNew = !base.notes.has(id)
      const note = { ...(isNew ? has : base.notes.get(id)) }
      const goes = lay(note, now, has, paths, id, isNew)
      if (isNew) base.order.push(id)
      base.notes.set(id, note)
      if (goes.size) kept.drawn.set(id, goes)
    } else if (now && paths.has(ADDED)) {
      drop(id)
      kept.drawn.set(id, paths)
    } else if (now && base.notes.has(id)) {
      // (the note is gone there: what they changed of it doesn't bring it back)
      const note = { ...base.notes.get(id) }
      for (const [path, [value, , on]] of paths) if ((note[path] ?? GONE) === on && (now[path] ?? GONE) === value) { if (value === GONE) delete note[path]; else note[path] = value }
      base.notes.set(id, note)
    } else if (!now && has && !base.notes.has(id) && paths.has(ADDED) && edits.took.get(id)) {
      // (a teammate's new note that this person took away: that it goes is theirs to say, of the note as they saw it)
      base.notes.set(id, Object.fromEntries([...paths].filter(([path, [value]]) => path !== ADDED && path !== GONE && value !== GONE).map(([path, [value]]) => [path, value])))
      base.order.push(id)
    }
  }
  kept.options = lay(base.options, here.options, held.options, edits.drawnOptions, null)
  if (edits.drawnOrder && sameOrder(here.order, edits.drawnOrder.ids)) {
    base.order = [...held.order.filter((id) => base.notes.has(id)), ...base.order.filter((id) => !held.notes.has(id))]
    kept.order = here.order
  }
  return { saveBase: base, kept }
}

/**
 * `entry` as it is sent and drawn: its save base with what others' changes left on the page (`edits.drawn`, followEdits), so
 * that only what this person changed counts as a change: a teammate's older words never go over what they did after. A value
 * this person set after them is this person's, on a teammate's new note too, and one that is the older base's again.
 * `all: false`, for a page that is in its room and up to date: theirs still go along with its saves, since their own page may
 * be gone before its own (onlyWhere says on what), and only what this person changed of theirs is measured from it. One they
 * made before an agent's change of the same that is on the server is older than that, and does not go. `along`: theirs go along
 * the same way with what else is this person's of a page that was away.
 */
export function leftToThem(entry, { all = true, along = !all } = {}) {
  const { edits, saveBase, slate } = entry ?? {}
  if (!edits?.drawn || !saveBase || !Array.isArray(slate?.nodes)) return entry
  const here = new Map(slate.nodes.map((note) => [note?.options?.id, note]))
  if (here.size !== slate.nodes.length || here.has(undefined)) return entry
  const base = { ...saveBase, notes: new Map(saveBase.notes), options: { ...saveBase.options } }
  const ids = [...here.keys()]
  const added = new Set()
  const lay = (to, now, values) => {
    for (const [path, [value, , on, , stands, stale, over]] of values) {
      // (`on`, what the base held as it was drawn. It holds something else since: what the server said later, and that stays)
      // (lines have no "only where", so a page that was away says nothing of theirs)
      // (`over`: this page's own save stored something over theirs, so it says theirs again, also after it was away)
      const goes = over || (along && stands && !stale && !(all && path === 'relationships'))
      // (what the server did not take, and the page shows what it holds instead by now: there is nothing to say)
      if (stale && (now[path] ?? GONE) === on) continue
      if (path === ADDED || path === GONE || (to[path] ?? GONE) !== on || (goes && (now[path] ?? GONE) === value)) continue
      if (value === GONE) delete to[path]; else to[path] = value // eslint-disable-line no-param-reassign
    }
  }
  for (const [id, paths] of edits.drawn) {
    const note = here.get(id)
    const held = base.notes.get(id)
    if (paths.has(GONE)) {
      // (and one this person brought back is one to add)
      // (a deletion from before an agent's change of the note is older than that, and is not said)
      if (!(paths.get(GONE)[6] && !note) && (all || (paths.get(GONE)[5] && !note)) && (!note || edits.took.get(id) === false)) base.notes.delete(id)
    } else if (held ? note : paths.has(ADDED) && ((note && (!along || !asTheyMadeIt(note, paths))) || (!note && edits.took.get(id)))) {
      const next = { ...held }
      lay(next, note ? propertiesOf(note) : {}, paths)
      base.notes.set(id, next)
      if (!held) added.add(id)
    }
  }
  base.order = saveBase.order.filter((id) => base.notes.has(id))
  if (all && edits.drawnOrder && sameOrder(ids, edits.drawnOrder.ids)) base.order = [...new Set([...ids, ...base.order, ...added])].filter((id) => base.notes.has(id))
  else {
    for (const id of added) {
      const before = ids.slice(0, Math.max(0, ids.indexOf(id))).findLast((one) => base.order.includes(one))
      base.order.splice(base.order.indexOf(before) + 1, 0, id)
    }
  }
  const settings = propertiesOf(slate.options)
  lay(base.options, settings, edits.drawnOptions)
  // (which whole slate the page was last built from, someone's undo for one, is this person's to say only of their own)
  if (all && !edits.marked && Object.hasOwn(settings, 'collabBaseline')) base.options.collabBaseline = settings.collabBaseline
  return { ...entry, saveBase: base }
}

const WRITTEN = ['options.text', 'options.xPos', 'options.yPos', 'options.backgroundColor', 'options.link', 'options.image']
const another = (a, b) => { const [one, other] = [Number(a), Number(b)]; return Number.isFinite(one) && Number.isFinite(other) ? Math.abs(one - other) >= 1 : a !== b }
/**
 * What an older page kept, onto the slate as the server holds it now (`stored`). Such an entry does not say for certain who
 * changed what: it never goes over what was changed on the server since, nor takes a note away there that its person is not
 * known to have. Answers { entry, kept, told }: what is sent; an entry of what is not, to offer to its person, or null; and
 * whether anything of theirs may have been left out.
 */
export function notOver(entry, stored) {
  if (entry.edits?.followed || entry.partial || !entry.saveBase) return { entry, kept: null, told: false }
  const own = screened(entry)
  const patch = savePatch(own.saveBase, own.slate)
  if (!patch || !stored) return { entry: patch ? own : entry, kept: null, told: false }
  const base = baseCopy(own.saveBase)
  const there = new Map((stored.nodes ?? []).map((note) => [note?.options?.id, propertiesOf(note)]))
  const kept = []
  let told = false
  const changedThere = (is, was, mine) => is !== undefined && another(is, was) && another(is, mine)
  for (const { id, paths, note } of patch.changed) {
    const is = there.get(id)
    const mine = propertiesOf(note)
    const over = is ? paths.filter((path) => changedThere(is[path], base.notes.get(id)[path], mine[path])) : paths
    if (!over.length) continue
    kept.push(note)
    for (const path of over) if (Object.hasOwn(mine, path)) base.notes.get(id)[path] = mine[path]; else delete base.notes.get(id)[path]
  }
  for (const note of patch.added) {
    const { id } = note.options
    const mine = propertiesOf(note)
    if (!there.has(id) || !WRITTEN.some((path) => changedThere(there.get(id)[path], undefined, mine[path]))) continue
    kept.push(note)
    base.notes.set(id, mine)
    base.order = own.slate.nodes.map((one) => one.options.id).filter((one) => base.notes.has(one))
  }
  for (const id of patch.removed) {
    const is = there.get(id)
    const known = !entry.edits || entry.edits.own.has(id)
    if (!is || (known && !WRITTEN.some((path) => changedThere(is[path], base.notes.get(id)[path])))) continue
    base.notes.delete(id)
    if (known) told = true
  }
  base.order = base.order.filter((id) => base.notes.has(id))
  if (patch.order && !sameOrder([...there.keys()], entry.saveBase.order)) base.order = [...new Set([...own.slate.nodes.map((note) => note.options.id), ...base.order])].filter((id) => base.notes.has(id))
  const [is, mine] = [propertiesOf(stored.options), propertiesOf(own.slate.options)]
  for (const key of Object.keys(patch.options)) if (changedThere(is[key], base.options[key], mine[key])) { if (Object.hasOwn(mine, key)) base.options[key] = mine[key]; else delete base.options[key] }
  const { name } = own.slate.options ?? {}
  return { entry: { ...own, saveBase: base }, told: told || kept.length > 0,
    kept: kept.length || told ? { ...own, slate: { options: name ? { name } : {}, nodes: kept }, partial: true } : null }
}

/** What of a patch the server stored for its person, [note id, paths]: not what went along of others' (`where`), nor what it left out (`stood`). */
export const storedOf = (patch, stood) => {
  const not = new Set([...(patch.where ?? []).filter((one) => !one.own), ...(Array.isArray(stood) ? stood : [])].map(({ id, path }) => `${id} ${checkedName(path)}`))
  return patch.changed.filter(({ id }) => !not.has(`${id} *`)).map(({ id, paths }) => [id, paths.filter((path) => !not.has(`${id} ${checkedName(path)}`))]).filter(([, paths]) => paths.length)
}

/** What a page kept with the changes of its person only: as it is sent, drawn again and settled with the room. `stored`: the slate as the server holds it now, if known. */
export const ownOf = (entry, stored = null) => leftToThem(notOver(entry, stored).entry)

const hasWords = (note) => Boolean(String(note?.options?.text ?? '').trim())

/** The notes an entry holds words of theirs in: added, or reworded. */
export function notesWritten(entry) {
  const patch = changesOf(entry)
  if (!patch) return (entry.slate.nodes ?? []).filter(hasWords)
  return [...patch.added, ...patch.changed.filter((one) => one.paths.includes('options.text')).map((one) => one.note)].filter(hasWords)
}

/** A new private slate with the notes a person wrote (their words, places and looks), and the lines between them. */
export function copyOfWords(entries, { id, shareId }) {
  const notes = new Map()
  for (const entry of entries) for (const note of notesWritten(entry)) notes.set(note.options.id, note)
  const known = (link) => notes.has(link?.childId ?? link?.id) && (link?.parentId === undefined || notes.has(link.parentId))
  const name = entries.at(-1)?.slate?.options?.name || 'Untitled slate'
  return {
    shareId,
    options: { id, name: `My changes to ${name}`.slice(0, 200), isPrivate: true, isPublic: false, isUnlisted: false },
    nodes: [...notes.values()].map((note) => ({
      ...structuredClone(note),
      relationships: { ...structuredClone(note.relationships ?? {}), associations: (note.relationships?.associations ?? []).filter(known).map((link) => structuredClone(link)) },
    })),
  }
}

/**
 * The save of a page whose person changed nothing, for a teammate whose page went before it had saved: { patch, by }, or null. Only what
 * the page saw them change of a note that is there, field by field with what it was before, or a note they added. Never a deletion, a
 * line, the order or the slate's settings. `patch.theirs` says so to the server. `by`: whose, by their pages in the room.
 */
export function passedOn(entry) {
  const { edits, slate, saveBase } = entry ?? {}
  if (!edits?.drawn?.size || !saveBase) return null
  const all = savePatch(leftToThem(entry, { along: true }).saveBase, slate)
  if (!all) return null
  const where = onlyWhere(all, edits, { unnamed: true }).filter((one) => one.id !== null && one.since !== undefined)
  const says = new Set(where.map(({ id, path }) => `${id} ${path}`))
  const changed = all.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => says.has(`${one.id} ${path}`)) })).filter((one) => one.paths.length && !edits.drawn.get(one.id).has(ADDED))
  const added = all.added.filter((note) => says.has(`${note.options.id} *`))
  if (!changed.length && !added.length) return null
  const records = [...changed.flatMap(({ id, paths }) => paths.map((path) => edits.drawn.get(id).get(path))), ...added.map((note) => edits.drawn.get(note.options.id).get(ADDED))]
  const goes = new Set([...changed.flatMap(({ id, paths }) => paths.map((path) => `${id} ${path}`)), ...added.map((note) => `${note.options.id} *`)])
  return {
    patch: { v: all.v, changed, added, removed: [], order: null, options: {}, theirs: true, where: where.filter(({ id, path }) => goes.has(`${id} ${path}`)) },
    by: [...new Set(records.map((record) => record[8]?.by))],
  }
}
