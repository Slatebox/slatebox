// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Sync to GitHub" on every recipe (owner 2026-12-06): Living architecture: code's "Keep Mermaid files in
// the repository in step" (config.keepInRepo) becomes its repoSync, the same option every recipe has. Run
// once at start (meteor.js, under a lease, after the fold; marked done in recipeMigrations), and safe to
// run again: every step looks before it changes.
//   1. Each Living architecture: code with keepInRepo true gets repoSync { on, repo '@read', the folder,
//      branch and format its companion keeps (docs/architecture/, slatebox/architecture, mmd by default),
//      pull_request, no status slate, pages }; keepInRepo false gets repoSync { on: false }. keepInRepo
//      stays in its config (read by nothing once repoSync is there; removed in the next major).
//   2. Each companion (a Diagrams as code with companionOf) keeps its _id, recipe, branch, cursor and
//      files, so the same pull request goes on (Slatebox/slatebox #86, slateboxjs #17), and names its
//      Living architecture as its source: sourceIds [companionOf]. Its files stay its own top-level
//      followed, documents and pages (github-mermaid-sync/run.mjs reads them as Living architecture's
//      source, byte for byte as before); other recipes that sync to the same repository and branch join
//      it as config.sources.
//   3. Its grants name that source: grantedFor companionOf (scopes unchanged).
//   4. Diagrams as code mapped by hand (no companionOf) and paused ones are left as they are.
// Reversible: each row is copied to recipeMigrationBackups before it changes (once), and undoRepoSync
// puts every copy back.
// deps: { instances, grants, backups?, migrations, clock, log }
export const MIGRATION_ID = 'repo-sync-2026-12'
const LIVE = { $nin: ['deleted'] }

/** The steps, without the lease. → { architectures, companions, grants } */
export async function migrateRepoSync({ instances, grants, backups = null, clock = Date.now }) {
  const out = { architectures: 0, companions: 0, grants: 0 }
  const now = new Date(clock())
  const keep = async (collection, row) => {
    if (!backups || !row) return
    await backups.insertOne({ _id: `${MIGRATION_ID}:${collection}:${row._id}`, migration: MIGRATION_ID, collection, rowId: row._id, row, at: now }).catch((error) => {
      if (error?.code !== 11000) throw error
    })
  }
  for (const arch of await instances.find({ recipeId: 'github-architecture', state: LIVE }).toArray()) {
    if (arch.repoSync) continue
    const companion = (await instances.find({ companionOf: arch._id }).toArray())[0] || null
    const on = arch.config?.keepInRepo === true
    const folder = companion?.config?.folder || 'docs/architecture/'
    const repoSync = on
      ? { on: true, repo: '@read', folder: folder.endsWith('/') ? folder : `${folder}/`, mode: 'pull_request', branch: companion?.config?.branch || 'slatebox/architecture', include: { status: false, roles: null }, pages: true, diagramFormat: companion?.config?.format || 'mmd', reviewers: [], slug: 'architecture', keeperId: companion?._id ?? null, updated: now, updatedBy: 'migration', viaAgent: null }
      : { on: false, repo: null, folder: 'docs/architecture/', mode: 'pull_request', branch: 'slatebox/architecture', include: { status: false, roles: null }, pages: true, diagramFormat: 'mmd', reviewers: [], slug: 'architecture', keeperId: null, updated: now, updatedBy: 'migration', viaAgent: null }
    await keep('instances', arch)
    await instances.updateOne({ _id: arch._id }, { $set: { repoSync } })
    out.architectures += 1
  }
  for (const companion of await instances.find({ recipeId: 'github-mermaid-sync', companionOf: { $exists: true } }).toArray()) {
    if (!companion.companionOf) continue
    if (!(companion.sourceIds || []).includes(companion.companionOf)) {
      await keep('instances', companion)
      await instances.updateOne({ _id: companion._id }, { $set: { sourceIds: [...new Set([...(companion.sourceIds || []), companion.companionOf])] } })
      out.companions += 1
    }
    for (const g of await grants.find({ instanceId: companion._id }).toArray()) {
      if (g.grantedFor) continue
      await keep('grants', g)
      await grants.updateOne({ _id: g._id }, { $set: { grantedFor: companion.companionOf } })
      out.grants += 1
    }
  }
  return out
}

/** Puts back every row this migration copied. Run by hand (meteor shell), never at start. → { restored } */
export async function undoRepoSync({ backups, instances, grants, migrations = null, clock = Date.now }) {
  const stores = { instances, grants }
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

/** Once per database: a lease on the migrations row, the steps, then marked done. → the steps' answer, or null. */
export async function runRepoSyncOnce({ migrations, clock = Date.now, leaseMs = 10 * 60 * 1000, ...deps }) {
  const now = clock()
  const row = await migrations.findOne({ _id: MIGRATION_ID })
  if (row?.done) return null
  const until = new Date(now + leaseMs)
  let held = false
  if (!row) held = await migrations.insertOne({ _id: MIGRATION_ID, leaseUntil: until, done: false }).then(() => true, () => false)
  else held = (await migrations.updateOne({ _id: MIGRATION_ID, done: { $ne: true }, leaseUntil: { $lt: new Date(now) } }, { $set: { leaseUntil: until } })).modifiedCount > 0
  if (!held) return null
  const out = await migrateRepoSync({ clock, ...deps })
  await migrations.updateOne({ _id: MIGRATION_ID }, { $set: { done: true, doneAt: new Date(clock()), ...out } })
  return out
}
