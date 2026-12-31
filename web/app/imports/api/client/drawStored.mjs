// A saved edit this page could not draw: its engine refused the plan whole ("Operation 45 ids must be a list of different connector ids"),
// or drew only some of its notes. The same plan would be refused again, so the slate is read as it is stored and what this page lacks of it
// is drawn, on every page the edit came to: whose edit it was, a teammate's, one that comes back later. Until 2026-12-31 that page stayed
// as it was, an empty slate under "29 notes drawn", until somebody loaded it again.
import { optionsOfPlan, propertiesOf, readPath, writePath } from '../common/slate-save-patch.mjs'
import { takeDownPreviewsOf } from '../common/conversation-preview.mjs'
import { takenDown } from '../common/slate-closed.mjs'
import { inTurn } from './replaceSlate.mjs'
import { inHand } from './roomCheck.mjs'
import { readUpTo } from './saveSlateLite.js'

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const idOf = (note) => note?.options?.id
const linesOf = (note) => note?.relationships?.associations ?? []
const LOOK_MS = 100
const READS = 5

/** The notes a plan makes and does not take away again. */
export function madeBy(plan) {
  const made = new Set()
  for (const operation of plan?.operations ?? []) {
    if (operation?.kind === 'add_nodes' || operation?.kind === 'duplicate_nodes') (operation.ids ?? []).forEach((id) => made.add(id))
    if (operation?.kind === 'delete_nodes') (operation.target?.ids ?? []).forEach((id) => made.delete(id))
  }
  return [...made]
}

/** Whether a page that fetched the slate without this plan has all it made: notes, lines, and new values of what was there. */
export const fetchedWith = (plan) => (plan?.operations ?? []).every(({ kind }) => ['add_nodes', 'duplicate_nodes', 'connect_nodes', 'update_nodes', 'update_connections'].includes(kind))

/** How many of these notes the page's canvas holds. */
export const isHere = (slate, ids) => ids.filter((id) => (slate.v2 ?? slate).nodes?.one?.(id)).length

/**
 * The page's slate with what it lacks of the stored one, or null where it lacks nothing. here: as the page holds it; base: what its saves
 * know to be stored (slate-save-patch.mjs); plan: the edit that was not drawn, null where it never came (then of every note
 * whatever was saved since: its lines to the new ones, its new words); anew: notes that
 * belong here whatever this page last knew (what was just made, and went from the page with nobody taking it away). What this page's person changed and has not saved stays, and
 * a note they took away stays away: only what is as the page last knew it is taken from the store.
 * only: where the stored slate is older than the page, the notes that are taken from it, and nothing else is.
 */
export function withStored({ here, stored, base = null, plan = null, anew = [], only = null }) {
  const doc = structuredClone(here), on = new Map(doc.nodes.map((note) => [idOf(note), note])), words = JSON.stringify(plan ?? null)
  const held = new Map((stored.nodes ?? []).map((note) => [idOf(note), note]))
  let lacked = false
  for (const [id, note] of held) {
    const mine = on.get(id)
    if (!mine) {
      if ((only && !only.includes(id)) || (base?.notes.has(id) && !anew.includes(id))) continue
      doc.nodes.push(structuredClone(note))
      lacked = true
    } else if (!only && (!plan || words.includes(JSON.stringify(id)))) {
      const [was, now, is] = [base?.notes.get(id) ?? {}, propertiesOf(mine), propertiesOf(note)]
      for (const path of Object.keys(is)) {
        if (is[path] === now[path]) continue
        if (base && was[path] !== now[path]) {
          // (their own line at this note stays, and so does one they took away: a saved one that neither the page nor its base has comes to it)
          const known = path === 'relationships' ? new Set([...linesOf(mine), ...(JSON.parse(was[path] ?? 'null')?.associations ?? [])].map(({ id: line }) => line)) : null
          const more = known ? linesOf(note).filter(({ id: line }) => !known.has(line)) : []
          if (more.length) { mine.relationships.associations.push(...structuredClone(more)); lacked = true }
          continue
        }
        writePath(mine, path, structuredClone(readPath(note, path)))
        lacked = true
      }
    }
  }
  const deletes = new Set((plan?.operations ?? []).filter(({ kind }) => kind === 'delete_nodes').flatMap(({ target }) => target?.ids ?? []))
  const kept = doc.nodes.filter((note) => !(deletes.has(idOf(note)) && !held.has(idOf(note))))
  if (kept.length !== doc.nodes.length) { doc.nodes = kept; lacked = true }
  for (const key of optionsOfPlan(only ? null : plan)) {
    const [mine, theirs] = [doc.options?.[key], stored.options?.[key]].map((value) => JSON.stringify(value))
    if (mine === theirs || theirs === undefined || (base && base.options[key] !== undefined && base.options[key] !== mine)) continue
    doc.options[key] = structuredClone(stored.options[key])
    lacked = true
  }
  return lacked ? doc : null
}

// (a save of this page answered since it was read, or an edit drawn here: what was read would take that back, and the next save would store it so)
const isPast = (slate, { revision }) => { const { since, saves } = readUpTo(slate); return Number.isInteger(revision) && Math.max(since ?? 0, ...saves) > revision }

/**
 * Reads the slate and draws what this page lacks of it. read(): the stored slate, null where it can't be read now (asked again).
 * exported(slate): the page's slate as a save sends it. as: 'own' (one step its person can undo) or 'others'.
 * → the stored slate, or null when it could not be read. What was drawn joins the save base where the caller folds it (foldRun).
 */
export const drawStored = (slate, { read, exported, plan = null, anew = [], as = 'others', again = [1000, 3000, 10_000] }) => inTurn(slate, async () => {
  const engine = slate.v2 ?? slate
  let stored = null
  for (let tries = 0; ;) {
    stored = await read().catch(() => null) // eslint-disable-line no-await-in-loop
    if (stored || takenDown(slate) || tries >= again.length) break
    await pause(again[tries]) // eslint-disable-line no-await-in-loop
    tries += 1
  }
  // (every note is drawn anew: nothing they are writing or holding is taken out of their hands for it)
  while (inHand(engine) && !takenDown(slate)) await pause(LOOK_MS) // eslint-disable-line no-await-in-loop
  for (let reads = 0; stored && reads < READS && !takenDown(slate) && isPast(slate, stored); reads += 1) {
    stored = await read().catch(() => null) ?? stored // eslint-disable-line no-await-in-loop
    while (inHand(engine) && !takenDown(slate)) await pause(LOOK_MS) // eslint-disable-line no-await-in-loop
  }
  if (!stored || takenDown(slate)) return stored
  const doc = withStored({ here: exported(slate), stored, base: slate.saveBase, plan, anew, only: isPast(slate, stored) ? [...anew, ...madeBy(plan)] : null })
  if (!doc) return stored
  // its preview goes in the same moment as what it showed is drawn
  takeDownPreviewsOf(engine, { operations: [{ ids: doc.nodes.map(idOf) }] })
  await engine[as === 'own' ? 'ownStep' : 'othersChange'](() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(doc) } }))
  await engine.whenBuilt?.()
  return stored
})
