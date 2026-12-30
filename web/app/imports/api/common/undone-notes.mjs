// An Undo or Redo that takes a note away never takes a teammate's change of it along. The engine sees to that for all it has heard
// (slateboxjs src/core/UndoRedo.ts absorbRemote); a change on its way at that moment it can't know of. So such a step says, in
// the room and in its save, how its person's page knew the note (`saw`: note id -> path -> values): where somebody else has made it
// say anything else since, it stays, the rest of the step going through. (Another value alone says nothing: the server writes some
// values its own way, a drawing or a color, and a note can measure differently on two computers.)
//
// MIT, runs without Meteor (scripts/undone-notes.test.mjs).
import { hadSome, propertiesOf, shortOf, WHERE_MOST, WHERE_VALUES } from './slate-save-patch.mjs'
import { checkedOf, liveName, withValues } from './room-check.mjs'
import { notesNamed } from './own-words.mjs'

const NOTHING = 'null'
// (said also where the note had none: a teammate may have put the first ones there)
const WORDS = ['options.text', 'options.link', 'options.image']
/** As slateboxjs says it of a step (UndoRedo.ts OVERWRITTEN_SENTENCE). */
export const THEIRS_SENTENCE = 'Someone else changed that since, so there was nothing of yours to take back there.'

/** Of a deletion that had to wait, where somebody has written in the note meanwhile. */
export const STAYED_SENTENCE = 'A note you deleted stayed: someone else wrote in it meanwhile.'

/** Of an Undo or Redo made while a version was being drawn, where the version took it. */
export const VERSION_SENTENCE = 'An earlier version was being put back just then, so that step did not last.'

/** What an Undo could not take back, said once it is known (UndoRedoControls.jsx): its detail is { slate, text }. */
export const UNDO_LEFT = 'slatebox:undo-left'

/** Two values as text, for the same: a place or a size to within a point. */
export const nears = (a, b) => { const [one, other] = [a, b].map((said) => (/^-?\d/.test(said) ? Number(said) : NaN)); return Math.abs(one - other) < 1 }
const among = (now, was) => was.includes(shortOf(now)) || was.some((one) => nears(now, one))

/**
 * How a page knew the notes `ids` as its person's step took them away: as they were just before (`before`, the notes), as its save
 * base has them, and as its saves with no answer yet say them (`sent`, their patches).
 */
export function sawOf(ids, { before = [], base = null, sent = [] }) {
  const saw = {}
  for (const id of ids) {
    const known = [
      ...before.filter((note) => note?.options?.id === id).map(propertiesOf), ...(base?.notes.has(id) ? [base.notes.get(id)] : []),
      ...sent.flatMap((patch) => [...patch.changed.map(({ note }) => note), ...patch.added]).filter((note) => note.options.id === id).reverse().map(propertiesOf),
    ].map(checkedOf)
    if (!known.length) continue
    saw[id] = Object.fromEntries([...new Set([...WORDS, ...known.flatMap(Object.keys)])].map((path) => [path, [...new Set(known.map((one) => shortOf(one[path] ?? NOTHING)))].slice(0, WHERE_VALUES)]))
  }
  return saw
}

/** Whether `note` says anything its undoer's page had not seen (`saw`, of that note). `by(path)`: only what somebody is known to have changed. */
export function changedFrom(note, saw, by = () => true) {
  const now = checkedOf(propertiesOf(note))
  return Boolean(saw) && Object.entries(saw).some(([path, was]) => Array.isArray(was) && !among(now[path] ?? NOTHING, was) && by(path))
}

/**
 * Of a save's `patch`, how its person's page knew the notes an undo took away (`undone`: id -> { saw, since, had }): one stays where the
 * slate has it otherwise by somebody else's save after revision `since` that is none of `had`, the ones this page had
 * (replaced-values.mjs whereStands).
 */
export function undoneWhere(patch, undone, where = []) {
  const own = patch.removed.filter((id) => undone?.has(id)).flatMap((id) => { const { saw, since, had } = undone.get(id); return Object.entries(saw).map(([path, was]) => ({ id, path, was, own: true, ...(Number.isSafeInteger(since) && { since, ...hadSome({ had }) }) })) })
  return own.slice(0, Math.max(0, WHERE_MOST - where.length))
}

// What an Undo or Redo changes of a note or a setting goes the same way, thing by thing: it takes back what its person put there, and
// nothing somebody else has put there since. The step says in the room (`undone`) and in its save what its page knew of each
// (own-words.mjs tookBack, withUndone). A place is one thing, and so is a size.
const TOGETHER = [['options.xPos', 'options.yPos'], ['options.width', 'options.height'], ['options.text', 'options.textLines']]
const groupOf = (path) => TOGETHER.find((group) => group.includes(path)) ?? [path]
/** What a step changed (`did`, slateboxjs SlateChanges) between two slates: [note id, or null for a setting, path, before, after]. */
export function stepsOf(did, before, now) {
  const [was, is] = [before, now].map((slate) => new Map((slate?.nodes ?? []).map((note) => [note.options.id, note])))
  const [then, after] = [before, now].map((slate) => propertiesOf(slate?.options ?? {}))
  return [
    ...(did.changed ?? []).filter(({ id }) => was.has(id) && is.has(id)).flatMap(({ id, keys = [] }) => {
      const [one, other] = [propertiesOf(was.get(id)), propertiesOf(is.get(id))]
      return keys.map((key) => [id, `options.${key}`, one[`options.${key}`] ?? NOTHING, other[`options.${key}`] ?? NOTHING])
    }),
    ...(did.options ?? []).filter((key) => key !== 'collabBaseline').map((key) => [null, key, then[key] ?? NOTHING, after[key] ?? NOTHING]),
  ]
}
/**
 * What a change says its things are now: [note id, or null for a setting, path, value], for words, a place, a size and a whole slate
 * that names what it changed. Others say it in forms of their own.
 */
export function saidValues({ type, data }) {
  if (type === 'onSlateReplaced') {
    if (!data?.did || !data.snapshot) return []
    const slate = typeof data.snapshot === 'string' ? JSON.parse(data.snapshot) : data.snapshot
    return stepsOf(data.did, slate, slate).map(([id, path, , value]) => [id, path, value])
  }
  const place = ({ id, x, y }) => [[id, 'options.xPos', x], [id, 'options.yPos', y]]
  const said = type === 'onNodeTextChanged' ? [[data.id, 'options.text', data.text]]
    : type === 'onNodesMove' ? (data.nodes ?? []).flatMap(place)
      : type === 'onNodeResized' ? [...place(data), [data.id, 'options.width', data.width], [data.id, 'options.height', data.height]] : []
  return said.filter(([id, , value]) => id !== undefined && value !== undefined).map(([id, path, value]) => [id, path, JSON.stringify(value)])
}
/** Whether a value the page shows is the one that was said: a place and a size are drawn and exported with rounding between. */
export function asSaid(is, said) {
  const [one, other] = [Number(is), Number(said)]
  return is === said || (Number.isFinite(one) && Number.isFinite(other) && Math.abs(one - other) < 1)
}
/**
 * A teammate's step (`whole`, their slate after it; `undone`, what it says of each thing) is about to be drawn over `now`. Answers
 * { slate, kept }: their slate with what stays as it is here, and which things those are. A thing goes along where their page is known
 * to have changed it last (`by(id, path, is)`: which page left it as it is here; `them`: theirs), and where nobody is, if this page shows
 * what they had there.
 */
export function besidesNewer(whole, now, undone, by, them) {
  const [here, there] = [now, whole].map((slate) => new Map(slate.nodes.map((note) => [note.options.id, propertiesOf(note)])))
  const [mine, theirs] = [now, whole].map((slate) => propertiesOf(slate.options))
  const known = new Map()
  for (const { id, path, was } of undone) if (Array.isArray(was)) known.set(id, (known.get(id) ?? new Map()).set(path, was))
  const kept = []
  for (const [id, paths] of known) {
    const [has, says] = id === null ? [mine, theirs] : [here.get(id), there.get(id)]
    if (!has || !says) continue
    const stays = [...paths].filter(([path, was]) => {
      const is = has[path] ?? NOTHING
      const who = by(id, path, is)
      return is !== (says[path] ?? NOTHING) && !(who === undefined ? among(is, was) : who === them)
    })
    const names = new Set(stays.flatMap(([path]) => (id === null ? [path] : groupOf(path).filter((one) => paths.has(one)))))
    for (const path of names) kept.push({ id, path, value: has[path] ?? NOTHING })
  }
  return { kept, slate: kept.length ? withThese(whole, kept) : whole }
}
/** `slate` with these values ([{ id, path, value }], a setting with id null). */
export function withThese(slate, values) {
  const options = { ...slate.options }
  for (const { path, value } of values.filter(({ id }) => id === null)) { if (value === NOTHING) delete options[path]; else options[path] = JSON.parse(value) }
  return { ...withValues(slate, values.filter(({ id }) => id !== null)), options }
}
/** `did` less these things: who drew the step did not change them. */
export function didLess(did, kept) {
  if (!kept.length) return did
  const has = new Set(kept.map(({ id, path }) => `${id} ${path}`))
  return { ...did, changed: (did.changed ?? []).map((one) => ({ ...one, keys: (one.keys ?? []).filter((key) => !has.has(`${one.id} options.${key}`)) })).filter(({ keys, lines }) => keys.length || lines?.length), options: (did.options ?? []).filter((key) => !has.has(`null ${key}`)) }
}
/** Of `values` ([{ id, path, value, over }]), those `slate` still shows the undone value of (`over`): all of a place, or nothing of it. */
export function stillUndone(slate, values) {
  const notes = new Map(slate.nodes.map((note) => [note.options.id, propertiesOf(note)]))
  const options = propertiesOf(slate.options)
  const shows = ({ id, path, over }) => { const has = id === null ? options : notes.get(id); return Boolean(has) && among(has[path] ?? has[liveName(path)] ?? NOTHING, [shortOf(over)]) }
  return values.filter((one) => values.filter((other) => other.id === one.id && groupOf(one.path).includes(other.path)).every(shows))
}

/** A note without its lines to the notes `gone(id)` says are not there: a line needs both its ends. */
export function withoutLinesTo(note, gone) {
  const lines = note.relationships?.associations
  const stay = Array.isArray(lines) ? lines.filter((line) => ![line?.parentId, line?.childId].some((id) => id !== undefined && id !== note.options.id && gone(id))) : lines
  return !Array.isArray(lines) || stay.length === lines.length ? note : { ...note, relationships: { ...note.relationships, associations: stay } }
}

/** Whether a change the room holds is about the note `id`: of the note itself, or of a line to it. */
export const isAbout = (data, id) => notesNamed(data).has(id) || [data].flat().some((one) => one?.parentId === id || one?.childId === id)
