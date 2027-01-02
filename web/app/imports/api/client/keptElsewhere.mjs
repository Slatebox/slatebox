// A drawing kept in Ask Slatebox on another page. Its notes reach this page as runs (SlateOperationListener), and the slate's
// conversation revision moves with it: a page that names an older one has its saves refused, so that a tab that never heard
// of the change cannot write over it. A page that drew those runs has the change: it takes the new revision and goes on
// saving, and its person is asked nothing. Anything else since (a board, a change whose runs it cannot draw) still is
// "A teammate updated this slate", with Reload. Pure.
const pages = new WeakMap()

function of(slate) {
  let page = pages.get(slate)
  if (!page) pages.set(slate, (page = { drawn: new Set(), own: new Set(), fetched: new Set(), parts: new Map(), keeps: new Map(), hear: null }))
  return page
}

/** This page drew every note of the run the server saved at `revision`. `own`: its person kept it in Ask Slatebox (a step of theirs here). */
export function runDrawn(slate, revision, own = false) {
  if (!slate || !Number.isInteger(revision)) return
  const page = of(slate)
  page.drawn.add(revision)
  if (own) page.own.add(revision)
  page.hear?.()
}

/**
 * A version put back at `revision` came to this page. A page that slept hears of several at once, with agents' edits between them. Each
 * is drawn as the slate is stored now, so the first would show the last, and an edit from between them would be drawn over that:
 * only the last is drawn, after those edits (`isOvertaken`: a later one has come).
 */
export function restoreCame(slate, revision) { const page = of(slate); page.version = Math.max(page.version ?? 0, revision ?? 0) }
export const isOvertaken = (slate, revision) => (of(slate).version ?? 0) > revision

/**
 * This page drew one run. A long edit comes as several of one revision (`parts`: how many, server/actions/slate-import-core.mjs):
 * whose it is counts from the first of them, that the page has the edit only once all of them are drawn. What was held back of a run
 * (keepNewer.mjs) comes later as one more, `from` that run: it is no part of its own.
 */
export function partDrawn(slate, run, own = false) {
  if (!slate || !Number.isInteger(run?.revision)) return
  const page = of(slate), drawn = (page.parts.get(run.revision) ?? new Set()).add(run.from ?? run._id)
  page.parts.set(run.revision, drawn)
  if (own) page.own.add(run.revision)
  if (drawn.size >= (run.parts ?? 1)) runDrawn(slate, run.revision, own)
}
/**
 * This page read the stored slate and drew what its person's own edit at `revision` made (standsHere.mjs). Kept apart from what came by
 * the feed: only this says that a run of it that comes later has nothing to draw.
 */
export function runFetched(slate, revision) { of(slate).fetched.add(revision); runDrawn(slate, revision, true) }
export const isFetched = (slate, revision) => of(slate).fetched.has(revision)

/** The revisions of the runs this page drew. */
export const runsDrawn = (slate) => of(slate).drawn
/** Those of them this page's person kept. Anybody else's may not be seen here yet: it can be held back, or come while an undo is drawn. */
export const ownRunsDrawn = (slate) => of(slate).own

/** `hear` is called after each run drawn. Returns its end. */
export function onRunsDrawn(slate, hear) {
  const page = of(slate)
  page.hear = hear
  return () => { if (page.hear === hear) page.hear = null }
}

/**
 * What a page that holds conversation revision `held` has of the slate's `now`:
 *   'same'     nothing changed
 *   'drawn'    only drawings were kept, and all of them are on this page
 *   'drawing'  only drawings were kept, and one is still on its way here
 *   'newer'    something else changed
 * kept: the newest Keep as the server says it, { at, revisions }: the conversation revision it made and the revisions its
 * notes were saved at. Each is remembered, for a page that is several behind. loaded: the revision this page's notes were
 * loaded at, which holds everything up to it.
 */
export function keptElsewhere(slate, { held = 0, now = 0, kept = null, loaded = 0 }) {
  if (!slate) return now > held ? 'newer' : 'same'
  const page = of(slate)
  if (Number.isInteger(kept?.at) && Array.isArray(kept.revisions)) page.keeps.set(kept.at, kept.revisions)
  if (now <= held) return 'same'
  let here = true
  for (let at = held + 1; at <= now; at += 1) {
    const revisions = page.keeps.get(at)
    if (!revisions?.length) return 'newer'
    if (!revisions.every((revision) => revision <= loaded || page.drawn.has(revision))) here = false
  }
  return here ? 'drawn' : 'drawing'
}
