// Whether what the server says is on the slate stands on this page too (useLanded.jsx landNow). A kept drawing reaches the page by one
// road only, the slate's own feed (SlateOperationListener). Where it did not come that way the chat said "29 notes drawn" over an empty
// canvas, for good (2026-12-31). So the words wait for the notes; past a few seconds the slate is read as it is stored and what the page
// lacks is drawn; and where the server has none of it either, the same draft is put there once more, with nobody asked and nothing charged.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { SlateOperationRuns } from '../common/models'
import { foldRun } from '../common/slate-save-patch.mjs'
import { takenDown } from '../common/slate-closed.mjs'
import { runPlan } from '../common/slate-operation-runs.mjs'
import { exportForSave, ownMeanwhile } from './saveSlateLite'
import { drawStored, madeBy } from './drawStored.mjs'
import { runDrawn, runFetched } from './keptElsewhere.mjs'

/** How long the feed has, counted while the page is looked at and connected; and how long what was drawn here after that has. */
export const FEED_MS = 3000
// (once every note stands, its lines are a moment behind: two notes joined twice may be one line)
const LINES_MS = 600
const LOOK_MS = 50
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const idOf = (note) => note?.options?.id

/** Of the notes `ids` (null: any note): those that stand on this canvas, drawn, and the lines at them. A preview's own notes have other ids. */
export function standing(engine, ids = null) {
  const here = new Map((engine?.nodes?.allNodes ?? []).filter((node) => node?.relationships && !String(node.id).startsWith('preview-')).map((node) => [node.id, node]))
  const notes = ids ? ids.filter((id) => here.has(id)) : [...here.keys()]
  // (a line stands with the note it goes from, which may have been there before)
  const at = new Set(notes), lines = new Set([...here.values()].flatMap((node) => (node.relationships.associations ?? []).filter((line) => at.has(node.id) || at.has(line.childId) || at.has(line.parentId)).map((line) => line.id)))
  return { notes, lines: lines.size }
}

/** Until all of `want` stands, or nothing more of it has come for `ms`. → { all, whole: whether every note stood at some time, gone: whether what stood went again } */
async function untilThere(look, ms, closed = () => false) {
  let [waited, last, most, stood] = [0, '', 0, false]
  for (let at = Date.now(); ;) {
    const { all, whole, notes, lines } = look()
    most = Math.max(most, notes.length)
    stood ||= whole
    if (all) return { all, whole: stood }
    const now = `${notes.length}:${lines}`
    if (now !== last) { last = now; waited = 0 }
    if (closed() || waited >= (whole ? Math.min(LINES_MS, ms) : ms)) return { all, whole: stood, gone: most > 0 && !notes.length }
    await pause(LOOK_MS) // eslint-disable-line no-await-in-loop
    // (a tab nobody looks at draws nothing, and a page without its server hears nothing: neither says that it will not come)
    const [was, away] = [at, globalThis.document?.visibilityState === 'hidden' || Meteor.status?.().connected === false]
    at = Date.now()
    if (!away) waited += Math.min(at - was, LOOK_MS * 4)
  }
}

/**
 * slate: the page's (null: no canvas is shown). kept: what .land or .keep answered. ids: the notes it put there, or null where the page was not told which. lines: how many lines.
 * again(): the same draft put there once more → what .land answers, or null.
 * → { notes, lines } as they stand here (null: this page shows no canvas, or it was closed or made anew meanwhile, which reads the slate as
 *   it is stored: nothing is known of it here, and nothing went wrong), and how it went where the feed did not bring them:
 *   { how, end, waitedMs, kept } how: 'late' (the feed never came), 'refused' (it came and was not drawn), 'emptied' (it stood and went),
 *   'missing' (not stored either); end: 'came', 'drawn', 'again' or 'failed' (then nothing may be said to be here).
 */
export async function standsHere({ shareId, slate, kept, ids = null, lines = 0, again = null, ms = FEED_MS }) {
  if (!slate) return { notes: null, lines: null }
  const engine = slate.v2 ?? slate, from = Date.now()
  let want = ids?.length ? ids : null, held = kept, fetched = false
  const runs = () => (held?.revisions ?? []).flatMap((revision) => SlateOperationRuns.find({ slateShareId: shareId, revision }).fetch())
  // (a long edit comes in parts, and a Keep may be several edits, one after the other: what it made is known once the last of them is here)
  const isCut = (came) => came.length > 0 && held.revisions.some((revision) => {
    const its = came.filter((one) => one.revision === revision)
    return its.length < (its[0]?.parts ?? 1)
  })
  const did = ownMeanwhile(slate)
  const look = () => {
    // (what it made is what its own edit says, once that is here: an infographic's preview may be told as a blank page)
    const came = runs(), made = came.flatMap((run) => madeBy(runPlan(run))), cut = !fetched && isCut(came)
    if (made.length && !isCut(came)) want = made
    const now = standing(engine, want), whole = now.notes.length > 0 && (want ? now.notes.length === want.length : !cut)
    return { ...now, whole, all: whole && now.lines >= lines }
  }
  const first = await untilThere(look, ms, () => takenDown(slate))
  const told = () => { const { notes, lines: at } = look(); return { notes: notes.length, lines: at } }
  const whole = () => look().whole
  // (it stood, and then its person changed something: what is gone since is theirs to take away)
  const theirs = did().length > 0 && first.whole
  const left = { notes: null, lines: null }
  if (takenDown(slate)) return left
  if (first.all || whole() || theirs) return told()
  let [how, end] = ['late', 'failed']
  const came = runs().length > 0
  if (first.gone) how = 'emptied'
  else if (came) how = 'refused'
  // What the page lacks of the stored slate, drawn as one step its person can undo. It joins what the page's saves know to be stored: only
  // what stands here does, so no save of this page says that a note it never showed is gone.
  const draw = async () => {
    const before = new Map((exportForSave(slate).nodes ?? []).map((note) => [idOf(note), JSON.stringify(note)]))
    const stored = await drawStored(slate, { read: async () => (await Meteor.callAsync(CONSTANTS.methods.slates.open, { shareId }))?.slateBase ?? null, exported: exportForSave, anew: want ?? [], as: 'own' })
    if (takenDown(slate)) return null
    if (slate.saveBase) foldRun(slate.saveBase, { plan: null, before, after: exportForSave(slate).nodes ?? [] })
    return stored?.nodes ?? null
  }
  for (const last of [false, true]) {
    const stored = await draw().catch((error) => { console.warn('The saved drawing was not drawn.', error?.message ?? error); return null }) // eslint-disable-line no-await-in-loop, no-console
    if (takenDown(slate)) return left
    // (which notes it is, is what is stored: a plan may have made fewer than its preview showed)
    const names = (stored ?? []).map(idOf).filter((id) => !want || want.includes(id))
    if (names.length) {
      want = names
      fetched = true
      await untilThere(look, ms, () => takenDown(slate)) // eslint-disable-line no-await-in-loop
      if (takenDown(slate)) return left
      if (standing(engine, want).notes.length) end = last ? 'again' : 'drawn'
      break
    }
    if (!stored || last) break
    how = 'missing'
    const put = again && await again().catch(() => null) // eslint-disable-line no-await-in-loop
    if (!put) break
    held = put
    await untilThere(look, ms, () => takenDown(slate)) // eslint-disable-line no-await-in-loop
    if (takenDown(slate)) return left
    if (whole()) { end = 'again'; break }
  }
  if (takenDown(slate)) return left
  // (its edit is on this page, by this road too: a save says so, or the server takes the notes for somebody else's and an Undo is taken back)
  if (whole()) for (const revision of held?.revisions ?? []) (fetched ? runFetched : runDrawn)(slate, revision, true)
  const went = { how, end, waitedMs: Date.now() - from }
  // Numbers alone, for the server's own count (server/metrics/connection-metrics.mjs): which of these it was, and how long they waited.
  Meteor.callAsync(CONSTANTS.methods.connection.report, { landing: { ...went, notes: want?.length ?? 0, here: standing(engine, want).notes.length } }).catch(() => {})
  return { ...told(), ...went, kept: held }
}
