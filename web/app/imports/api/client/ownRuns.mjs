// The runs a page caused itself: its person's Keep in Ask Slatebox, an import into this slate. The
// server saves them and every open canvas draws them (SlateOperationListener); on the page that
// caused them they are its person's own step, which they can undo, and on every other page they are
// someone else's change, which no undo there takes away.
const pages = new WeakMap()

function of(slate) {
  let own = pages.get(slate)
  if (!own) pages.set(slate, (own = { pending: new Set(), revisions: new Map(), versions: new Set() }))
  return own
}

/**
 * `answer` is the server's answer to a request that saves runs on this slate; `revisionsOf` reads the
 * revisions those runs were stored at from it (a number, a list, or nothing). Until it answers, runs
 * reaching the page wait to be told whose they are.
 */
export function expectOwnRuns(slate, answer, revisionsOf = (value) => value) {
  if (!slate || !answer || typeof answer.then !== 'function') return answer
  const own = of(slate)
  const at = (slate.v2 ?? slate).changesSoFar?.() ?? 0
  const add = (found) => { for (const revision of [].concat(found ?? [])) if (Number.isInteger(revision)) own.revisions.set(revision, at) }
  // A large Keep is saved in parts: one that failed after some of them names those in its error.
  const settled = Promise.resolve(answer).then((value) => add(revisionsOf(value)), (error) => add(error?.details?.details?.revisions))
  own.pending.add(settled)
  settled.finally(() => own.pending.delete(settled))
  return answer
}

// The slate each open canvas draws, by its share id: for a card or a window that asks for a run and holds no slate of its own.
const open = new Map()
/** The canvas showing `shareId` holds `slate`. Returns its end. */
export function canvasOpened(shareId, slate) {
  open.set(shareId, slate)
  return () => { if (open.get(shareId) === slate) open.delete(shareId) }
}
/** The slate drawn for `shareId` on this page, or null. */
export const openCanvas = (shareId) => open.get(shareId) ?? null

/** How far this page's changes went when its person asked for `run` (saveSlateLite.js drawnOn). */
export const askedAt = (slate, run) => pages.get(slate)?.revisions.get(run.revision) ?? 0

/** Whether `run` was saved by a request of this page's own (waits for any still unanswered). */
export async function isOwnRun(slate, run) {
  if (!slate || !run) return false
  const own = pages.get(slate)
  if (!own) return false
  while (own.pending.size) await Promise.all([...own.pending])
  return Number.isInteger(run.revision) && own.revisions.has(run.revision)
}

/** A version this page's person put back, by its number; and whether that one is (drawRestored.mjs). */
export const ownVersion = (slate, all) => { of(slate).versions.add(all) }
export const isOwnVersion = (slate, all) => Boolean(pages.get(slate)?.versions.has(all))
/** What the page showed right before that version was drawn on it, and right after: { all, before, after }; { all } where it was there already. */
export const ownVersionDrew = (slate, all) => (pages.get(slate)?.drew?.all === all ? pages.get(slate).drew : null)
/** ({ all } alone says nothing new of a version that was drawn here.) */
export const drewOwnVersion = (slate, drew) => { if (drew.before || !ownVersionDrew(slate, drew.all)) of(slate).drew = drew }
