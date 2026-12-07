// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The live dot beside a project (owner 2026-12-07: "something pulsing next to any projects that are
// recurring and automatically updated ... in the left hand menu for all projects"). One publication,
// recipes.liveProjects(driveIds) (enterprise/server/recipes/meteor.js), sends each recipe that is on in
// those drives (or their folders) as a small row: which drive, whether it runs by itself (on a schedule
// or on events, not only when someone asks), when it last ran and whether a run is under way. The
// browser folds the rows into one answer per drive. Pure, so both halves are tested in node
// (scripts/project-live-dot.test.mjs).

/** At most this many drives in one subscription (the sidebar lists 8 each way; /projects lists them all). */
export const LIVE_DRIVES_MAX = 200

/** Whether a recipe's triggers run it by itself: anything but "only when asked". */
export function runsByItself(triggers) {
  return Array.isArray(triggers) && triggers.some((t) => t && typeof t.kind === 'string' && t.kind !== 'manual')
}

const iso = (at) => {
  const t = at instanceof Date ? at.getTime() : typeof at === 'string' || typeof at === 'number' ? new Date(at).getTime() : NaN
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

/**
 * The published row for an instance's fields as observeChanges gives them (all of them when added, only
 * the changed ones after). driveOf maps a drive's id and each of its folders' ids to the drive's id.
 * Only the fields given are answered, so a change sends only what changed.
 */
export function liveRow(fields, driveOf) {
  const row = {}
  if (!fields || typeof fields !== 'object') return row
  if ('projectId' in fields) row.driveId = driveOf?.get?.(fields.projectId) ?? null
  if ('triggers' in fields) row.auto = runsByItself(fields.triggers)
  if ('lastRun' in fields) row.lastRunAt = iso(fields.lastRun?.at)
  if ('lock' in fields) row.running = Boolean(fields.lock?.runId)
  return row
}

/**
 * The browser's answer per drive from the published rows: a drive is live when one of its recipes runs
 * by itself; running when one of those is running now; lastRunAt the latest of their last runs.
 * @returns {Map<string, { running: boolean, lastRunAt: string|null }>}
 */
export function liveByDrive(rows) {
  const out = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.driveId || !row.auto) continue
    const had = out.get(row.driveId) || { running: false, lastRunAt: null }
    const at = iso(row.lastRunAt)
    out.set(row.driveId, {
      running: had.running || Boolean(row.running),
      lastRunAt: at && (!had.lastRunAt || at > had.lastRunAt) ? at : had.lastRunAt,
    })
  }
  return out
}

/** The drive ids to ask about, stable and capped: the same list in any order is one subscription. */
export function liveDriveIds(ids) {
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && id && id.length <= 64))].sort().slice(0, LIVE_DRIVES_MAX)
}
