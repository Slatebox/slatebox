// What a person wrote on a slate that the server does not have yet, told apart from what others on
// the slate did meanwhile. A page holds both: its live room draws everyone's changes, and its next
// save would send all of them. When the person's access has changed (offlineCanvas.js accessEnded),
// what they are offered to keep is their own, and never what others wrote.
import { savePatch } from './slate-save-patch.mjs'

const isId = (value) => typeof value === 'string' && value.length > 0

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

/**
 * Follows who changed what on one page: mine(pkg) for the person's own changes, theirs(pkg) for everyone else's.
 * state: own, note id -> the words this person last typed on it (null: they changed it and typed nothing);
 *   others, the notes others changed; reworded, those others (may) have reworded since; labels and theirLabels, the words
 *   each side put on lines; all, someone replaced the whole slate; settings, someone changed the slate's own settings.
 */
export function followEdits() {
  const state = { own: new Map(), others: new Set(), reworded: new Set(), labels: new Set(), theirLabels: new Set(), all: false, settings: false }
  const { own, others, reworded, labels, theirLabels } = state
  const packages = (pkg) => (Array.isArray(pkg) ? pkg : [pkg]).filter((one) => one?.type)
  return {
    state,
    mine(pkg) {
      for (const one of packages(pkg)) {
        for (const id of notesNamed(one.data)) if (!own.has(id)) own.set(id, null)
        if (TYPES.has(one.type)) for (const [id, text] of textsIn(one.data)) { own.set(id, text); reworded.delete(id) }
        for (const label of labelsIn(one.data)) labels.add(label)
      }
    },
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
    /** Changes of this person's from before, which the page now draws: what they typed is theirs here too, and what others did is not. */
    drew(entry) {
      const was = entry?.edits
      // (kept before the page knew what of its live room was out of date: only the words it says they typed)
      if (!entry?.unchecked) for (const note of notesWritten(screened(entry))) own.set(note.options.id, note.options.text) // eslint-disable-line no-use-before-define
      if (!was) return
      for (const [id, text] of was.own) if (!own.has(id)) own.set(id, text)
      for (const name of ['others', 'reworded', 'labels', 'theirLabels']) for (const one of was[name]) state[name].add(one)
      if (was.all) state.all = true
      if (was.settings) state.settings = true
    },
  }
}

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

/** `entry` ({ slate, saveBase }) with this person's changes only: what others changed is as the server last held it. */
export function ownOnly(entry, state) {
  const { slate, saveBase } = entry
  const patch = savePatch(saveBase, slate)
  // (notes that cannot be named one by one: only those this person touched)
  if (!patch) return { ...entry, slate: { ...slate, nodes: (slate.nodes ?? []).filter((note) => state.own.has(note?.options?.id)).map((note) => ownNote(note, saveBase, state)) } }
  const isMine = (id) => state.own.has(id) || (!state.all && !state.others.has(id))
  const changed = new Set(patch.changed.map((one) => one.id))
  const added = new Set(patch.added.map((note) => note.options.id))
  const nodes = []
  for (const note of slate.nodes) {
    const { id } = note.options
    if (!isMine(id)) {
      if (changed.has(id)) nodes.push(noteOf(saveBase.notes.get(id)))
      else if (!added.has(id)) nodes.push(note)
      continue
    }
    nodes.push(ownNote(note, saveBase, state))
  }
  for (const id of patch.removed) if (!isMine(id)) nodes.push(noteOf(saveBase.notes.get(id)))
  const options = { ...slate.options }
  if (state.settings || state.all) for (const key of ['name', 'description']) if (Object.hasOwn(saveBase.options, key)) options[key] = JSON.parse(saveBase.options[key])
  return { ...entry, slate: { ...slate, nodes, options } }
}

/** A kept entry as it may be offered to its person: `edits`, kept with it, says what on it is not theirs. */
export const screened = (entry) => (entry?.edits ? ownOnly(entry, entry.edits) : entry)

const hasWords = (note) => Boolean(String(note?.options?.text ?? '').trim())

/** The notes an entry holds words of theirs in: added, or reworded. */
export function notesWritten(entry) {
  const patch = savePatch(entry.saveBase, entry.slate)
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
