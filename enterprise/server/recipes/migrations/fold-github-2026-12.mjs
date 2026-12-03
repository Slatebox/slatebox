// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture in two (owner 2026-12-03): the three GitHub recipes become "Living architecture:
// code" (with pull request comments and Mermaid files as its switches) and "Living architecture:
// infrastructure". Run once at start (meteor.js, under a lease; marked done in recipeMigrations), and
// safe to run again: every step looks before it changes.
//   1. A Pull request impact folds into the Living architecture: code of the same person in the same
//      project that reads the same repositories: that recipe's "Comment on pull requests" goes on with
//      the same settings, it keeps editing the comments already posted (cursor.prMarker), and the
//      permission to comment moves with it. The Pull request impact is then removed (its slates stay in
//      the project as they are). One with no such recipe keeps running as it is (a code recipe reading
//      more repositories would start drawing and commenting on pull requests nobody asked for there, and
//      one reading fewer would quietly end comments on the rest).
//   2. Every other Living architecture: code gets the pull request trigger (it queues nothing while the
//      switch is off) and "Comment on pull requests" off, so no comment starts without the person turning
//      it on. Its "Service map" setting is dropped (that slate is the infrastructure recipe's now; the first
//      run of version 2 deletes it: manifest.retiredRoles).
//   3. Diagrams as code (Mermaid files): companions and slates mapped by hand keep running as they are.
// Reversible: before a row changes or goes, it is copied to backups (recipeMigrationBackups: one row per
// row copied, written once, so a second run never replaces the first copy), and undoFold puts every copy
// back as it was. Nothing else is deleted here; the Service map slates the first version 2 run deletes
// wait in their project's trash for 30 days.
// deps: { instances, grants, backups?, ledger?, notes?, runs?, cards?, migrations, clock, log }
export const MIGRATION_ID = 'fold-github-2026-12'
const PR_TRIGGER = Object.freeze({ kind: 'vendor', event: 'github.pull_request', debounceMs: 120000 })
const PR_FIELDS = ['mode', 'skipLabel', 'includeDrafts', 'minFiles', 'summary']
const LIVE = { $nin: ['deleted'] }

const withPrTrigger = (triggers) => (Array.isArray(triggers) && triggers.some((t) => t?.kind === 'vendor' && t.event === PR_TRIGGER.event) ? triggers : [...(triggers || []), { ...PR_TRIGGER }])

/** The steps, without the lease. → { folded: [{ from, into }], kept: [ids], updated: n } */
export async function foldGithubRecipes({ instances, grants, backups = null, ledger = null, notes = null, runs = null, cards = null, clock = Date.now, log = () => {} }) {
  const out = { folded: [], kept: [], updated: 0 }
  const now = new Date(clock())
  // a row as it was, copied once before it changes (a fixed id: a second run keeps the first copy)
  const keep = async (collection, row) => {
    if (!backups || !row) return
    await backups.insertOne({ _id: `${MIGRATION_ID}:${collection}:${row._id}`, migration: MIGRATION_ID, collection, rowId: row._id, row, at: now }).catch((error) => {
      if (error?.code !== 11000) throw error
    })
  }
  const keepAll = async (collection, store, query) => {
    if (store) for (const row of await store.find(query).toArray()) await keep(collection, row)
  }
  const sameRepos = (a, b) => a.length === b.length && a.every((r) => b.includes(r))
  const codes = await instances.find({ recipeId: 'github-architecture', state: LIVE }).toArray()
  for (const pr of await instances.find({ recipeId: 'github-pr-impact', state: LIVE }).toArray()) {
    const repos = pr.config?.repos || []
    // only into a code recipe that reads the same repositories (see above); else it keeps running as it is
    const into = repos.length ? codes.find((c) => c.projectId === pr.projectId && c.ownerId === pr.ownerId && !out.folded.some((f) => f.into === c._id) && sameRepos(repos, [...new Set(c.config?.repos || [])])) : null
    if (!into) {
      out.kept.push(pr._id)
      continue
    }
    await keep('instances', into)
    await keep('instances', pr)
    await keepAll('grants', grants, { instanceId: { $in: [pr._id, into._id] } })
    await keepAll('notes', notes, { instanceId: pr._id })
    await keepAll('cards', cards, { instanceId: pr._id })
    await keepAll('ledger', ledger, { instanceId: pr._id })
    const settings = Object.fromEntries(PR_FIELDS.filter((k) => pr.config?.[k] !== undefined).map((k) => [k, pr.config[k]]))
    const set = {
      'config.prComments': true,
      'config.pullRequests': { ...(into.config?.pullRequests || {}), ...settings },
      triggers: withPrTrigger(into.triggers),
      updated: now,
      ...(!into.cursor?.prMarker && { 'cursor.prMarker': pr._id }),
    }
    await instances.updateOne({ _id: into._id }, { $set: set, $unset: { 'config.views.serviceMap': '' } })
    into.config = { ...(into.config || {}), prComments: true }
    // the permission to comment goes with it (one live grant per kind: the folded one replaces none it already has)
    const own = await grants.findOne({ instanceId: into._id, kind: 'github.pr_comment', revokedAt: null })
    const theirs = await grants.findOne({ instanceId: pr._id, kind: 'github.pr_comment', revokedAt: null })
    if (theirs && !own) await grants.updateOne({ _id: theirs._id }, { $set: { instanceId: into._id, movedFrom: pr._id, movedAt: now } })
    // the Pull request impact itself goes (as Delete does: its rows, not its slates)
    if (runs) await runs.updateMany({ instanceId: pr._id, state: 'queued' }, { $set: { state: 'cancelled', finishedAt: now } })
    await grants.deleteMany({ instanceId: pr._id })
    if (notes) await notes.deleteMany({ instanceId: pr._id })
    if (cards) await cards.deleteMany({ instanceId: pr._id })
    if (ledger) await ledger.deleteMany({ instanceId: pr._id })
    await instances.deleteOne({ _id: pr._id })
    out.folded.push({ from: pr._id, into: into._id })
    log({ kind: 'migration', id: MIGRATION_ID, code: 'folded', msg: `${pr._id} into ${into._id}` })
  }
  for (const c of codes) {
    if (out.folded.some((f) => f.into === c._id)) continue
    const set = {}
    if (c.config?.prComments === undefined) set['config.prComments'] = false
    const triggers = withPrTrigger(c.triggers)
    if (triggers !== c.triggers) set.triggers = triggers
    const unset = c.config?.views && 'serviceMap' in c.config.views ? { 'config.views.serviceMap': '' } : null
    if (!Object.keys(set).length && !unset) continue
    await keep('instances', c)
    await instances.updateOne({ _id: c._id }, { ...(Object.keys(set).length && { $set: set }), ...(unset && { $unset: unset }) })
    out.updated += 1
  }
  return out
}

/**
 * Puts back every row the fold copied (backups): the code recipes as they were, each Pull request impact
 * with its permission, notes, cards and ledger rows. Run by hand (meteor shell), never at start; the
 * migration row stays done, so the fold does not run again by itself. → { restored: n }
 */
export async function undoFold({ backups, instances, grants, ledger = null, notes = null, cards = null, migrations = null, clock = Date.now }) {
  const stores = { instances, grants, ledger, notes, cards }
  let restored = 0
  for (const copy of await backups.find({ migration: MIGRATION_ID }).toArray()) {
    const store = stores[copy.collection]
    if (!store) continue
    await store.deleteOne({ _id: copy.rowId })
    await store.insertOne(copy.row)
    restored += 1
  }
  if (migrations) await migrations.updateOne({ _id: MIGRATION_ID }, { $set: { undoneAt: new Date(clock()), restored } })
  return { restored }
}

/** Once per database: a lease on the migrations row, the steps, then marked done. → the steps' answer, or null when done or another server holds it. */
export async function runFoldOnce({ migrations, clock = Date.now, leaseMs = 10 * 60 * 1000, ...deps }) {
  const now = clock()
  const row = await migrations.findOne({ _id: MIGRATION_ID })
  if (row?.done) return null
  const until = new Date(now + leaseMs)
  let held = false
  if (!row) held = await migrations.insertOne({ _id: MIGRATION_ID, leaseUntil: until, done: false }).then(() => true, () => false)
  else held = (await migrations.updateOne({ _id: MIGRATION_ID, done: { $ne: true }, leaseUntil: { $lt: new Date(now) } }, { $set: { leaseUntil: until } })).modifiedCount > 0
  if (!held) return null
  const out = await foldGithubRecipes({ clock, ...deps })
  await migrations.updateOne({ _id: MIGRATION_ID }, { $set: { done: true, doneAt: new Date(clock()), folded: out.folded.length, kept: out.kept.length, updated: out.updated } })
  return out
}
