// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Ready to merge" (owner 2026-12-07, after merging Slatebox/slatebox#86: "how would a user know to do
// this?"). A Sync to GitHub keeper (github-mermaid-sync) opens one pull request and keeps it up to date;
// a person merges it on GitHub. This keeps that pull request's state on the keeper (pullRequest) and on
// each recipe it syncs for (syncPullRequest), so the recipe card, the slate's sync chip, the "Kept up to
// date by" panel and Ask Slatebox all say "Waiting for you: pull request #86", and tells the person:
//   - opened: one bell notification to the keeper's person ("Your architecture diagrams are ready to
//     merge: pull request #86 in Slatebox/slatebox"), its link the pull request, its second action the
//     recipe. Recipe notifications go to the person a recipe runs for (credits pauses do the same); the
//     project's editors see the call to action on the card and the slate instead.
//   - waiting: again only when new changes went to it since the last notification AND that was more than
//     REMIND_AFTER_MS ago (after a run, or the hourly sweep): never one per push.
//   - merged: GitHub's pull_request closed (merged) webhook, or found on the next run (the one told
//     about is not the one written to, or nothing was written while it was open): "Merged ✓ <date>",
//     its notifications marked read and resolved, and one line in the recipe's status-slate chat
//     ("Pull request #86 merged; diagrams are in main"). Closed without merging: the call to action
//     goes, the notifications are resolved, no notice.
// In-app only: no email (the pause mailer has no words for this, and nobody opted in to one).
import { mergedNoticeText, pullRequestUrl, readyToMergeText } from '/imports/api/common/pr-ready-words.mjs'
import { KEEPER } from './repo-sync.mjs'

export { KEEPER }
export const REMIND_AFTER_MS = 24 * 60 * 60 * 1000
export const PR_NOTICE_KIND = 'repo_sync_pr'

/** The pull request a keeper's run wrote to: { number, changed } (changed: a commit went to it), or null. */
export function pullRequestWrite(run) {
  const write = (run?.writes || []).find((w) => w?.kind === 'github.pull_request' && w.state === 'done' && Number(w.ref) > 0)
  if (!write) return null
  const all = run.writes.filter((w) => w?.kind === 'github.pull_request')
  const named = (key) => [...new Set(all.flatMap((w) => (Array.isArray(w[key]) ? w[key] : [])))].slice(0, 40)
  return { number: Number(write.ref), changed: Boolean(write.commit), ...(named('stuck').length && { stuck: named('stuck') }), ...(named('replaced').length && { replaced: named('replaced') }), ...(all.find((w) => w.onto) && { onto: all.find((w) => w.onto).onto }) }
}

/**
 * The record with what a person should look at: stuck, the files GitHub can't merge it for ('*' when it did not
 * say which), and replaced, somebody's edits on the base (onto) it puts Slatebox's newest text in place of.
 */
const withLook = ({ stuck: _s, replaced: _r, onto: _o, ...pr }, { stuck, replaced, onto } = {}) => ({ ...pr, ...(stuck?.length && { stuck }), ...(replaced?.length && { replaced }), ...((stuck?.length || replaced?.length) && onto && { onto }) })
const lookOf = (pr) => `${pr.stuck}|${pr.replaced}|${pr.onto}`

/** Whether a waiting pull request is due another notification now. */
export function reminderDue(pr, now) {
  if (!pr || pr.state !== 'open') return false
  return Number(pr.changedAt || 0) > Number(pr.toldChangeAt || 0) && now - Number(pr.toldAt || 0) >= REMIND_AFTER_MS
}

const sourcesOf = (keeper) => [...new Set([...(keeper.sourceIds || []), ...(keeper.companionOf ? [keeper.companionOf] : [])])].filter((id) => typeof id === 'string')
const keyOf = (pr) => `${pr.repo}#${pr.number}`

/**
 * deps: {
 *   instances, runs          the recipe collections (store.instances, store.runs)
 *   messages: { insert(doc), update(selector, set) }   the bell (Messages, type system)
 *   notice(instanceId, ownerId, text)   one line in a recipe's status-slate chat (meteor.js notify)
 *   pullState(keeper, number) → { state: 'open' | 'merged' | 'closed', base, mergedAt, mergeable } | null   (GitHub, read only)
 *   recipePath(instance) → the recipe in its project's Recipes tab
 *   canSee(userId, projectId) → whether the person may still see the keeper's project (projects.roleFor)
 *   clock
 * }
 */
export function createPrWaiting(deps) {
  const { instances, runs, messages, notice = async () => {}, pullState = async () => null, recipePath = () => null, canSee = async () => true, clock = Date.now, log = () => {} } = deps

  async function save(keeper, pr) {
    await instances.updateOne({ _id: keeper._id }, { $set: { pullRequest: pr } })
    const ids = sourcesOf(keeper)
    if (ids.length) await instances.updateMany({ _id: { $in: ids } }, { $set: { syncPullRequest: pr } })
  }

  // The recipe the person goes to: the one it syncs for (else the keeper itself).
  const recipeOf = (keeper) => ({ _id: sourcesOf(keeper)[0] || keeper._id, projectId: keeper.projectId })

  // This keeper's notifications about this pull request, whoever they went to (a take-over changes ownerId).
  const aboutIt = (keeper, pr) => ({ 'about.kind': PR_NOTICE_KIND, 'about.key': keyOf(pr), 'about.keeperId': keeper._id })

  async function tell(keeper, pr, why) {
    // only a person who can still see the project (a keeper stopped for lost access tells nobody)
    if (!keeper.ownerId || keeper.state === 'blocked_access' || keeper.state === 'deleted') return
    if (!(await Promise.resolve(canSee(keeper.ownerId, keeper.projectId)).catch(() => false))) return
    const now = clock()
    // a reminder takes the place of the one before it (one line in the bell per pull request)
    await messages.update({ ...aboutIt(keeper, pr), read: false }, { read: true })
    const open = recipePath(recipeOf(keeper))
    await messages.insert({
      userId: keeper.ownerId, timestamp: now, read: false, priority: 5, type: 'system',
      text: readyToMergeText(pr),
      action: { type: 'link', url: pullRequestUrl(pr.repo, pr.number), external: true, label: `Open pull request #${pr.number}` },
      ...(open && { secondary: { label: 'Open recipe', url: open } }),
      about: { kind: PR_NOTICE_KIND, key: keyOf(pr), keeperId: keeper._id, why },
    })
    log({ kind: 'notice', code: `repo_sync_pr_${why}`, instanceId: keeper._id })
  }

  /** Merged or closed (the webhook, or found on a run): the record, the bell, the notice. */
  async function settle(keeper, { merged, base = null, mergedAt = null }) {
    const pr = keeper.pullRequest
    if (!pr || pr.state !== 'open') return null
    const now = clock()
    const done = { ...pr, state: merged ? 'merged' : 'closed', base: base || pr.base || null, closedAt: now, ...(merged && { mergedAt: mergedAt ? new Date(mergedAt).getTime() : now }) }
    await save(keeper, done)
    await messages.update(aboutIt(keeper, pr), { read: true, resolved: done.state, resolvedAt: now, ...(merged && { details: mergedNoticeText(done) }) })
    if (merged) {
      const text = mergedNoticeText(done)
      for (const id of [keeper._id, ...sourcesOf(keeper)]) await notice(id, keeper.ownerId, text).catch(() => {})
    }
    return done
  }

  async function remindIfDue(keeper, pr) {
    const now = clock()
    if (!reminderDue(pr, now)) return pr
    const next = { ...pr, toldAt: now, toldChangeAt: pr.changedAt, tells: (pr.tells || 1) + 1 }
    await save(keeper, next)
    await tell(keeper, next, 'waiting')
    return next
  }

  /** After a keeper's run (runner.mjs onRunDone): what its pull request is now. */
  async function afterRun(keeper) {
    if (keeper?.recipeId !== KEEPER || !keeper.lastRun?.runId) return null
    const repo = keeper.config?.repo
    if (typeof repo !== 'string' || !repo) return null
    const run = await runs.findOne({ _id: keeper.lastRun.runId })
    const wrote = pullRequestWrite(run)
    const now = clock()
    let pr = keeper.pullRequest?.state === 'open' ? keeper.pullRequest : null
    // The one told about is not the one written to (or nothing was written): ask GitHub once whether it merged.
    if (pr && (!wrote || wrote.number !== pr.number)) {
      const got = await pullState(keeper, pr.number).catch(() => null)
      if (got && got.state !== 'open') {
        await settle(keeper, { merged: got.state === 'merged', base: got.base, mergedAt: got.mergedAt })
        pr = null
      } else if (!wrote) {
        // nothing to write: what GitHub says of it now (it may have been settled there, or got stuck since)
        const now_ = typeof got?.mergeable === 'boolean' ? withLook(pr, { ...pr, stuck: got.mergeable ? null : pr.stuck || ['*'], onto: got.base || pr.onto }) : pr
        if (lookOf(now_) !== lookOf(pr)) await save(keeper, now_)
        return remindIfDue(keeper, now_)
      }
    }
    if (!wrote) return null
    if (!pr || pr.number !== wrote.number) {
      const opened = { repo, number: wrote.number, state: 'open', openedAt: now, changedAt: now, toldAt: now, toldChangeAt: now, tells: 1, ...withLook({}, wrote) }
      await save(keeper, opened)
      await tell(keeper, opened, 'opened')
      return opened
    }
    const moved = withLook(wrote.changed ? { ...pr, changedAt: now } : pr, wrote)
    if (wrote.changed || lookOf(moved) !== lookOf(pr)) await save(keeper, moved)
    return remindIfDue(keeper, moved)
  }

  /** GitHub's pull_request closed webhook (selector: the keepers its installation may reach). */
  async function closed({ selector = {}, repo, number, merged = false, base = null, mergedAt = null }) {
    if (typeof repo !== 'string' || !(Number(number) > 0)) return 0
    const keepers = await instances.find({ $and: [selector, { recipeId: KEEPER, 'config.repo': repo, 'pullRequest.number': Number(number), 'pullRequest.state': 'open' }] }, { limit: 50 }).toArray()
    for (const keeper of keepers) await settle(keeper, { merged: Boolean(merged), base, mergedAt })
    return keepers.length
  }

  /** The hourly sweep: a pull request that got new changes and has waited a day since its last notification. */
  async function sweep() {
    const now = clock()
    const keepers = await instances.find({ recipeId: KEEPER, 'pullRequest.state': 'open', 'pullRequest.toldAt': { $lte: now - REMIND_AFTER_MS } }, { limit: 500 }).toArray()
    let told = 0
    for (const keeper of keepers) if ((await remindIfDue(keeper, keeper.pullRequest)) !== keeper.pullRequest) told += 1
    return told
  }

  /**
   * Keepers whose pull request was opened before this kept its state (no pullRequest yet): read it once from
   * GitHub and record it SILENTLY (no bell, no notice), so a pull request merged before this shipped shows
   * "Merged ✓" and one still open shows its call to action without a late "ready to merge" for it.
   * The pull request is the last run's, else the latest one a run wrote (a run after the merge writes none);
   * a keeper that never wrote one records none (null); one GitHub cannot answer for is tried again.
   */
  async function adopt({ limit = 100 } = {}) {
    const keepers = await instances.find({ recipeId: KEEPER, pullRequest: { $exists: false }, 'lastRun.runId': { $exists: true }, state: { $ne: 'deleted' } }, { limit }).toArray()
    let adopted = 0
    for (const keeper of keepers) {
      const repo = keeper.config?.repo
      // its last run, else the latest run that wrote a pull request (a run after the merge writes nothing)
      const last = await runs.findOne({ _id: keeper.lastRun.runId })
      let wrote = typeof repo === 'string' && repo ? pullRequestWrite(last) : null
      if (!wrote && typeof repo === 'string' && repo) {
        const earlier = await runs.find({ instanceId: keeper._id, 'writes.kind': 'github.pull_request' }, { sort: { created: -1 }, limit: 5 }).toArray()
        wrote = earlier.map(pullRequestWrite).find(Boolean) || null
      }
      if (!wrote) { await instances.updateOne({ _id: keeper._id }, { $set: { pullRequest: null } }); continue }
      const got = await pullState(keeper, wrote.number).catch(() => null)
      if (!got) continue
      const now = clock()
      const at = (v) => (v ? new Date(v).getTime() : null)
      const pr = got.state === 'open'
        // already open: its call to action shows; nobody is told late about it (tells 0: it was never told)
        ? { repo, number: wrote.number, state: 'open', openedAt: now, changedAt: now, toldAt: now, toldChangeAt: now, tells: 0 }
        : { repo, number: wrote.number, state: got.state === 'merged' ? 'merged' : 'closed', base: got.base || null, closedAt: now, ...(got.state === 'merged' && { mergedAt: at(got.mergedAt) || now }) }
      await save(keeper, pr)
      adopted += 1
    }
    return adopted
  }

  return { afterRun, closed, sweep, settle, adopt }
}
