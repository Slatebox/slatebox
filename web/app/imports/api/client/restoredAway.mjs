// An earlier version of the slate was put back while this person did not have it open. Their browser keeps, by slate, the number
// of the last restore it showed (slate-save-patch.mjs restoreOf); a slate opened with a later one says so once: who and when,
// never any words of the slate. A browser that keeps nothing cannot know, and says nothing. MIT, no Meteor, no React
// (scripts/restored-away.test.mjs).
import { restoreOf } from '../common/slate-save-patch.mjs'

const KEY = 'slatebox:restores'
const MOST = 300
const LOOK_MS = 2000

function read(storage) {
  try {
    const kept = JSON.parse(storage?.getItem(KEY) ?? 'null')
    return Array.isArray(kept) ? kept.filter((row) => Array.isArray(row) && typeof row[0] === 'string' && Number.isFinite(row[1])) : []
  } catch {
    return []
  }
}

/** The last restore this browser showed `person` of the slate; undefined where it does not know the slate. */
export const lastSeen = (storage, person, slateId) => read(storage).find(([key]) => key === `${person ?? ''} ${slateId}`)?.[1]

/** This page shows the slate as it is after restore `marker` (options.collabBaseline), or after none. */
export function showsRestore(storage, person, slateId, marker) {
  const key = `${person ?? ''} ${slateId}`
  const all = Math.max(restoreOf(marker), lastSeen(storage, person, slateId) ?? 0)
  try {
    storage?.setItem(KEY, JSON.stringify([[key, all], ...read(storage).filter(([one]) => one !== key)].slice(0, MOST)))
  } catch { /* Storage is optional. */ }
}

/** What is said of it. putBack: { at, name, agent, kept } (server/slate-versions/restored.mjs putBackBy), name '' where they see none; `kept`: words of theirs it replaced are in Versions. */
export function awayNotice({ at, name, agent, kept = false }) {
  const who = agent ? (name ? `An agent of ${name}` : 'An agent') : name || 'Someone' // eslint-disable-line no-nested-ternary
  const day = new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const missing = name ? `If something of yours is missing, ask ${name}.` : 'Something of yours may be missing.'
  return { visible: true, severity: 'info', stay: true, text: `${who} restored an earlier version of this slate on ${day}.`, line2: kept ? 'Your words that were replaced are in Versions.' : missing }
}

/**
 *   mayEdit      whether they may edit it (the server asks again)
 *   ask(number)  slates.open `putBackSince`: { putBack } or null
 *   show(notice) shows it, or answers false while another message is up
 *   gone()       the page has left the slate
 * What was not shown is not kept as seen: the next opening says it.
 */
export async function restoredAway({ storage, person, slateId, marker, mayEdit, ask, show, gone = () => false, wait = (ms) => new Promise((done) => { setTimeout(done, ms) }) }) {
  const had = lastSeen(storage, person, slateId)
  if (mayEdit && had !== undefined && restoreOf(marker) > had) {
    const putBack = (await ask(had))?.putBack
    while (putBack && !gone() && !show(awayNotice(putBack))) await wait(LOOK_MS) // eslint-disable-line no-await-in-loop
  }
  if (!gone()) showsRestore(storage, person, slateId, marker)
}
