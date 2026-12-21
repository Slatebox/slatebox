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

/** Follows who changed what on one page: mine(pkg) for the person's own changes, theirs(pkg) for everyone else's. */
export function followEdits() {
  const own = new Map()
  const others = new Set()
  const reworded = new Set()
  const state = { own, others, reworded, all: false, settings: false }
  const packages = (pkg) => (Array.isArray(pkg) ? pkg : [pkg]).filter((one) => one?.type)
  return {
    state,
    mine(pkg) {
      for (const one of packages(pkg)) for (const id of notesNamed(one.data)) {
        const text = one.type === 'onNodeTextChanged' && typeof one.data?.text === 'string' ? one.data.text : own.get(id) ?? null
        own.set(id, text)
        if (one.type === 'onNodeTextChanged') reworded.delete(id)
      }
    },
    theirs(pkg) {
      for (const one of packages(pkg)) {
        // the whole slate at once (an undo of theirs): any note may be changed
        if (one.type === 'onSlateReplaced') { state.all = true; continue }
        const ids = notesNamed(one.data)
        if (!ids.size) state.settings = true
        for (const id of ids) { others.add(id); if (one.type === 'onNodeTextChanged') reworded.add(id) }
      }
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

/** `entry` ({ slate, saveBase }) with this person's changes only: what others changed is as the server last held it. */
export function ownOnly(entry, state) {
  const { slate, saveBase } = entry
  const patch = savePatch(saveBase, slate)
  // (notes that cannot be named one by one: only those this person touched)
  if (!patch) return { ...entry, slate: { ...slate, nodes: (slate.nodes ?? []).filter((note) => state.own.has(note?.options?.id)) } }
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
    // someone wrote over their words afterwards: theirs are the ones they typed
    const words = state.reworded.has(id) ? state.own.get(id) : null
    nodes.push(typeof words === 'string' ? { ...note, options: { ...note.options, text: words } } : note)
  }
  for (const id of patch.removed) if (!isMine(id)) nodes.push(noteOf(saveBase.notes.get(id)))
  const options = { ...slate.options }
  if (state.settings || state.all) for (const key of ['name', 'description']) if (Object.hasOwn(saveBase.options, key)) options[key] = JSON.parse(saveBase.options[key])
  return { ...entry, slate: { ...slate, nodes, options } }
}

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
