// The start-up migrations, once per build on one server, and each finished one never read again (speed P1-1,
// 2026-12-14). MIT, runs without Meteor (scripts/startup-once.test.mjs); server/startup.js is its Meteor side.
//
// Why: four migrations ran beside the start on every server at every start, with no lease and no record that they
// had finished: normalizeSlateCreated and migrateInfographicSlates scanned the whole slates collection (no index
// leads with created or options.infographic.v), wearStyledDecks scanned slatePresentations, and the library move
// read its done flag on all 24 servers. A rollout was about 72 full scans of the largest collection on the one
// mongod, just as the new servers warmed up. Now:
//   - all of them run inside one seedOnce lease ('startup-migrations', startup-lease.mjs), once per build;
//   - a migration with a done flag (SystemSettings { _id: flag }) is skipped once the flag is there: a finished
//     migration costs one findOne. The flag is written only when the run finished with nothing failed, so a failure
//     is run again by the next build;
//   - a migration with no flag would look for work at each build, by an index (server/indexes). None does today: one
//     that wore a presentation's stored style on its slate took suggested styles for chosen ones, and is gone.
//   - a step that reads or writes a whole collection paces itself (common/paced.mjs: a pause after every batch and a
//     progress line), so a backfill never holds the one mongod in a tight loop while the app serves people.

/** The library move's done flag (its first run, 2026-11, wrote it under this _id). */
export const LIBRARY_MIGRATION = 'library-migration-2026-11'

/**
 * steps: [{ id, flag?, run: async () => report, finished?: (report) => boolean }] in order. flag: the SystemSettings
 *        _id that marks the step done (omit for a step that looks again every build). finished(report): whether to
 *        write the flag (default: always, once run resolves).
 * settings: { done(flag) → truthy when written, mark(flag, report) } (SystemSettings).
 * → { ok: true, complete, ran: [ids], skipped: [ids], failed: [ids] }. ok is the lease's answer and is always true once
 *   the run ends, so the lease records this build as done and the other servers of the rollout do not run the steps
 *   again one after another (a step that always fails would otherwise run on all 24). complete false when a step threw
 *   or did not finish: its flag is not written, so the next build runs it again.
 */
export async function runStartupMigrations({ steps, settings, log = console }) {
  const out = { ok: true, complete: true, ran: [], skipped: [], failed: [] }
  for (const step of steps) {
    try {
      if (step.flag && (await settings.done(step.flag))) {
        out.skipped.push(step.id)
        continue
      }
      const report = await step.run()
      out.ran.push(step.id)
      const finished = step.finished ? step.finished(report) : true
      if (!finished) {
        out.complete = false
        out.failed.push(step.id)
      } else if (step.flag) {
        await settings.mark(step.flag, report)
      }
    } catch (error) {
      out.complete = false
      out.failed.push(step.id)
      log.error?.(`[${step.id}] ${error?.message}`)
    }
  }
  return out
}

/** A report's size for the flag row: counts, never ids or text. */
export function reportCounts(report) {
  const counts = {}
  for (const [key, value] of Object.entries(report || {})) {
    if (Array.isArray(value)) counts[key] = value.length
    else if (typeof value === 'number') counts[key] = value
    else if (value && typeof value === 'object') counts[key] = reportCounts(value)
  }
  return counts
}
