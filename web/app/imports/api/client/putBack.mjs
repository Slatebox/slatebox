// Restore in the Versions panel. The page says which version, the server puts it back from what it holds and keeps the slate as
// it was right before (server/slate-versions/core.mjs), and the page draws it as every open page does (drawRestored.mjs), as one
// step of this person's own. MIT, runs without Meteor (scripts/restore-by-person.test.mjs).
import { KEPT_IN_VERSIONS, OTHERS_REPLACED } from '../common/left-out.mjs'
import { savePatch, saveBaseOf, standsOn } from '../common/slate-save-patch.mjs'
import { expectOwnRuns, ownVersion, ownVersionDrew } from './ownRuns.mjs'
import { ownStepsWait } from './replaceSlate.mjs'

const LATE_MS = 10_000
const DRAWN_MS = 15_000
const LOOK_MS = 100
const OWN_LOOKS = 50 // (five seconds)

export const PUT_BACK_WORDS = Object.freeze({
  offline: 'You are offline. Restore this version once you are back online.',
  notSaved: 'Your latest changes could not be saved, so the version was not restored. Try again in a moment.',
  stillDrawing: 'Your last change was still being drawn, so the version was not restored. Try again in a moment.',
  late: 'The connection was too slow, so the version was not restored. Try again.',
  unknown: 'The connection was lost while the version was being restored. If it was restored, the slate shows it once you are back online.',
  notDrawn: 'The version was restored, but this page could not show it. Reload the page to see it.',
})

/**
 * What whoever restored is told when the version replaced something someone else had just saved (`others` in the answer), or
 * something that changed on this page after they had pressed Restore (`replaced`): null for neither, and where only notes came back.
 */
export const replacedNotice = ({ others, replaced, notesBack }) => (!notesBack && (others || replaced)
  ? { visible: true, severity: 'info', stay: true, text: others ? OTHERS_REPLACED : 'Changes made just before were replaced.', line2: KEPT_IN_VERSIONS }
  : null)

export const failedWords = (error) => error?.reason || error?.message || 'This version could not be restored. Reload the page and try again.'

/**
 * The panel's one door to a restore: one at a time, false for a press while another is under way. waits(is): shown while it is.
 * A failure is thrown to where it was pressed; is that no longer on the screen (`where()` has changed: the panel closed, another tab
 * of it), nobody would read it there, so it is told as a notice.
 */
export function restoreDoor({ waits, where, tell }) {
  let under = false
  return async (work) => {
    if (under) return false
    under = true
    const from = where()
    waits(true)
    try {
      await work()
      return true
    } catch (error) {
      if (where() !== from) tell({ visible: true, severity: 'error', stay: true, text: failedWords(error) })
      throw error
    } finally {
      under = false
      waits(false)
    }
  }
}

/** The notes that look different here from the version, by id: only the ids go to the server. */
export function differsFrom(version, exported) {
  const patch = savePatch(saveBaseOf({ options: {}, nodes: version.nodes ?? [] }), { options: {}, nodes: exported.nodes ?? [] })
  if (!patch) return []
  return [...new Set([...patch.changed.map(({ id }) => id), ...patch.added.map((note) => note.options.id), ...patch.removed])].filter((id) => typeof id === 'string')
}

/** What is different between the two slates: [note, property], a note that came or went as [note, ''], a setting as ['', setting]. */
function namesOf(before, after) {
  const patch = savePatch(saveBaseOf(before), after)
  return patch && [...[...patch.added.map((note) => note.options.id), ...patch.removed].map((id) => [id, '']), ...patch.changed.flatMap(({ id, paths }) => paths.map((path) => [id, path])), ...Object.keys(patch.options).filter((key) => key !== 'collabBaseline').map((key) => ['', key])]
}

/** Whether anything of `did` is in `over`. A note that came or went is all of it: one that came back meanwhile, its words then the version's. */
function meets(did, over) {
  const paths = new Map()
  for (const [id, path] of over) paths.set(id, (paths.get(id) ?? new Set()).add(path))
  return did.some(([id, path]) => paths.has(id) && ((id && !path) || paths.get(id).has(path) || Boolean(id && paths.get(id).has(''))))
}

/**
 * which: { versionId } or { attestationId }. version: its slate, as the panel has it.
 *   save()        this page's own changes, first: they belong to the slate as it was right before
 *   send(input)   versions.putBack, asked once: never sent again by itself
 *   behind(all)   the page is to read that version, should its run not come (saveSlateLite.js readVersion)
 *   exported(), connected(), newId()
 * Resolves the server's answer once the version is on this page, with `replaced` (above); throws the words for the person.
 */
export async function putBack(slate, { which, version, save, send, behind = () => {}, exported, connected, newId, now = Date.now, wait = (ms) => new Promise((done) => { setTimeout(done, ms) }) }) {
  const engine = slate.v2 ?? slate
  const pressed = now()
  if (!connected()) throw new Error(PUT_BACK_WORDS.offline)
  // (an undo, or a style, they asked for before this and that is still being drawn belongs to the slate before the version: it is
  // finished and saved first. Said after the version, it would count as done on it, and go over it on every page)
  const then = exported()
  do {
    while (ownStepsWait(engine)) {
      if (now() - pressed > LATE_MS) throw new Error(PUT_BACK_WORDS.stillDrawing)
      await wait(LOOK_MS) // eslint-disable-line no-await-in-loop
    }
    try { await save() } catch { throw new Error(connected() ? PUT_BACK_WORDS.notSaved : PUT_BACK_WORDS.offline) } // eslint-disable-line no-await-in-loop
  } while (ownStepsWait(engine)) // (or asked for while that save was on its way)
  if (!connected()) throw new Error(PUT_BACK_WORDS.offline)
  // (what was asked for a while ago is asked again, not done late: by this page's own clock)
  if (now() - pressed > LATE_MS) throw new Error(PUT_BACK_WORDS.late)
  const asked = send({ shareId: slate.shareId, ...which, restoreId: newId(), differs: differsFrom(version, exported()) })
    .then((answer) => { ownVersion(slate, answer.all); return answer })
  // (its run may be here before the answer is: it waits to be told whose it is)
  const answer = await expectOwnRuns(slate, asked, ({ revision }) => revision)
    .catch((error) => { throw error?.error === 'invocation-failed' ? new Error(PUT_BACK_WORDS.unknown) : error })
  const last = exported()
  if (standsOn(engine) < answer.all) behind(answer.all)
  // (a teammate's page may have brought it here first: it is drawn once more then, as this person's own step, and the page shows
  // the slate as it was in between)
  const until = now() + DRAWN_MS
  for (let looks = 0; standsOn(engine) <= answer.all && !ownVersionDrew(slate, answer.all) && looks < OWN_LOOKS;) {
    if (standsOn(engine) === answer.all) looks += 1
    else if (now() > until) throw new Error(PUT_BACK_WORDS.notDrawn)
    await wait(LOOK_MS) // eslint-disable-line no-await-in-loop
  }
  await engine.whenBuilt?.()
  // (what its person can put back is said first: drawRestored.mjs settled, then replacedNotice)
  await wait(LOOK_MS)
  // (what changed here since the press and was drawn over, by name: they may have gone on with the same note right after)
  const drew = ownVersionDrew(slate, answer.all)
  const [did, over] = drew?.before ? [namesOf(then, drew.before), namesOf(drew.before, drew.after)] : []
  if (did && over) return { ...answer, replaced: meets(did, over) }
  // what changed here since the press, other than to what the version says, and now is as the version says
  const [since, unlike, still] = [differsFrom(then, last), new Set(differsFrom(version, last)), new Set(differsFrom(version, exported()))]
  return { ...answer, replaced: since.some((id) => unlike.has(id) && !still.has(id)) }
}
