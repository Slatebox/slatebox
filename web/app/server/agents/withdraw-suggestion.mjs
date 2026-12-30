// slates.undo for an agent whose edits wait for a person: where a slate shows an agent's edits as suggestions (every
// slate of Slatebox Cloud), nothing the agent edits is saved, so its undo takes back its last edit still waiting.
//
// Only for a host that asks for it (principal.withdrawsSuggestions: the address for Google's products,
// server/mcp/google.mjs). Everywhere else such an undo is refused with 409 needs_direct_edit, as the contract says.
//
// Exactly the last edit goes, and the answer names it (takenBack). What it newly suggested is discarded, as a person's
// Discard would; a change it made to the agent's own waiting notes, which is folded into the suggestion that holds them,
// is put back from what suggestions.mjs kept of it (folds). When only something else can be taken back (a person decided
// the last edit, or part of it, or it is no longer kept step by step), slates.undo's peek says why and what would go, and
// the exec gate asks the person first. What a person kept is theirs and is never touched.
import { agentsOwn, noteChanges } from './suggestions.mjs'

const time = (date) => new Date(date ?? 0).getTime()
const waits = (item) => item.state === 'pending'

// ---- in words ---------------------------------------------------------------------------------
const NAMED = 20 // the most parts an answer names
const LOOKS = { text: 'words', shape: 'shape', x: 'position', y: 'position', width: 'size', height: 'size', backgroundColor: 'color', foregroundColor: 'color' }
const kindsOf = (keys) => {
  const kinds = [...new Set(keys.map((key) => LOOKS[key] || 'look'))]
  return kinds.length ? ` (${kinds.join(', ')})` : ''
}
const quoted = (text, id) => {
  const line = String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/[\p{Cc}\s]+/gu, ' ').trim()
  return `"${[...(line || String(id))].slice(0, 60).join('')}"`
}
const cut = (parts) => (parts.length > NAMED ? [...parts.slice(0, NAMED), `${parts.length - NAMED} more`] : parts)
const inWords = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)
const say = {
  add: (note) => `the new note ${note}`,
  update: (note, keys) => `the change to the note ${note}${kindsOf(keys)}`,
  remove: (note) => `the removal of the note ${note}`,
  link: (from, to) => `the new line from ${from} to ${to}`,
  unlink: (from, to) => `the removal of the line from ${from} to ${to}`,
}

/** What a saved undo took back, from the operations that did it: a note it deleted was one the edit had added. */
export function takenBackBy(operations = []) {
  const named = (target) => (target?.ids || []).map((id) => quoted(null, id))
  const again = new Set()
  return cut(operations.flatMap((op) => {
    if (op.kind === 'delete_nodes') return named(op.target).map(say.add)
    if (op.kind === 'add_nodes') {
      for (const id of op.ids || []) again.add(id)
      return (op.ids || []).map((id) => say.remove(quoted(op.text, id)))
    }
    if (op.kind === 'update_nodes') return (op.target?.ids || []).filter((id) => !again.has(id)).map((id) => say.update(quoted(null, id), Object.keys(op.changes || {})))
    if (op.kind === 'connect_nodes') return named(op.from).flatMap((from) => named(op.to).map((to) => say.unlink(from, to)))
    if (op.kind === 'disconnect_nodes') return (op.connectionIds || []).map(() => 'a new line')
    return []
  }))
}

// ---- the edit an undo takes back -----------------------------------------------------------------
/** An agent's edits, newest first: { edit, at, parts: [{ item, was? }] }; was: a waiting item as the edit found it. */
function editsOf(actions) {
  const edits = new Map()
  const of = (edit, at) => edits.get(edit) || edits.set(edit, { edit, at: time(at), parts: [] }).get(edit)
  for (const action of actions) {
    if (!action.takenBackAt) of(action._id, action.createdAt).parts.push(...action.items.map((item) => ({ item })))
    const items = new Map(action.items.map((item) => [item.id, item]))
    for (const fold of action.folds || []) of(fold.edit, fold.at).parts.push(...fold.items.map(({ id, was }) => ({ item: items.get(id), was })))
  }
  return [...edits.values()].sort((a, b) => b.at - a.at)
}
// When this agent last changed its own waiting notes with nothing kept of how they were (0: never).
const lostAt = (actions) => Math.max(0, ...actions.map((action) => (action.folds ? time(action.foldsLostAt) : action.rev ? time(action.updatedAt) : 0)))
const canGoBack = ({ item, was }) => (was ? agentsOwn(item) : waits(item))

/** The parts of an edit in words, from the notes on the slate and those the agent's suggestions hold. */
function partsInWords(parts, slate, actions) {
  const names = new Map()
  for (const node of [...actions.flatMap((action) => action.items.map((item) => item.node)), ...(slate.nodes || [])]) if (node?.options?.id) names.set(node.options.id, node.options.text)
  const name = (id) => quoted(names.get(id), id)
  const words = ({ item, was }) => {
    if (item.association) {
      const ends = [name(item.association.parentId ?? item.parentId), name(item.association.childId)]
      return (was || item.kind === 'unlink' ? say.unlink : say.link)(...ends)
    }
    if (was) return waits(item) ? say.update(quoted(was.node?.options?.text, item.nodeId), Object.keys(noteChanges(item.node, was.node).changes)) : say.remove(quoted(was.node?.options?.text, item.nodeId))
    return item.kind === 'update' ? say.update(name(item.nodeId), Object.keys(item.changes || {})) : say[item.kind](name(item.nodeId))
  }
  return cut([...new Set(parts.map(words))])
}

/**
 * What this agent's undo takes back here: { agentId, edit, count, words, stays, ask }, or null: nothing of its own waits,
 * an edit of its own was saved after it (saved() answers its newest), agents are paused here (slates.undo refuses that
 * itself), or it is not for this caller. ask: null when it is exactly the last edit, else why it is not, for the person.
 */
export async function suggestionToWithdraw(principal, slate, { deps }, saved) {
  const store = deps.suggestions
  if (principal.withdrawsSuggestions !== true || principal.kind !== 'agent' || !store || !deps.presence?.identify) return null
  if ((await store.controlsOf(slate._id)).paused) return null
  const { agentId } = await deps.presence.identify(principal, slate)
  const actions = await store.suggestedBy(slate._id, agentId)
  const edits = editsOf(actions)
  const target = edits.find(({ parts }) => parts.some(canGoBack))
  if (!target) return null
  const own = await saved()
  if (own && time(own.createdAt) > target.at) return null
  const parts = target.parts.filter(canGoBack)
  const stays = target.parts.filter((part) => !canGoBack(part))
  const words = partsInWords(parts, slate, actions)
  // Changes no longer kept step by step (lostAt): of what this edit first suggested, they go with it; of anything else, they
  // stay, whether they were made in this edit or after it.
  const lost = lostAt(actions)
  const why =
    edits[0] !== target ? 'Someone already kept or discarded the last edit, so that one stays as it is. This would take back an earlier edit:'
      : stays.length ? 'Someone already kept or discarded part of this edit, and that part stays. This would take back the rest:'
        : lost === target.at ? 'Part of this edit was changed too often since to be taken back, and that part stays. This would take back the rest:'
          : lost > target.at && lostAt(actions.filter((action) => action._id === target.edit)) > target.at ? 'The last edit cannot be taken back by itself. This would take back, with every later change to it:'
            : lost > target.at ? 'A later edit was changed too often since to be taken back, and it stays. This would take back an earlier edit:' : null
  return { agentId, edit: target.edit, count: parts.length, words, stays, ask: why && `${why} ${inWords(words)}.` }
}

/** Takes it back: slates.undo's answer, or null when nothing of this agent's waits (or a person decided it first). */
export async function withdrawSuggestion(principal, slate, ctx, saved) {
  for (let tries = 0; tries < 5; tries += 1) {
    const last = await suggestionToWithdraw(principal, slate, ctx, saved)
    if (!last) return null
    if (await ctx.deps.suggestions.takeBack(principal, slate, last))
      return {
        ok: true, shareId: slate.shareId, revision: slate.revision ?? 0,
        message: `Took back ${inWords(last.words)}. It was a suggestion, so nothing on the slate changed.`,
        operations: [],
        left: last.stays.map(({ item }) => ({ kind: item.association ? 'connection' : 'note', id: item.association?.id ?? item.nodeId, reason: 'Someone already kept or discarded it.' })),
        undone: last.edit, takenBack: last.words,
      }
  }
  return null
}
