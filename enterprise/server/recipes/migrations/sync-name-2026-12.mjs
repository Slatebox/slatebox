// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub, one name (owner 2026-12-07, common/recipes/sync-naming.mjs): a keeper (github-mermaid-sync)
// still carrying the old default name, "Diagrams as code · acme/api", becomes "Sync to GitHub · acme/api".
// Only that default form is renamed: a name a person gave is left as it is. Idempotent (an instance already
// renamed no longer matches), so it runs at every start, and the counts are logged. Copy only: nothing
// else about an instance changes. Each renamed row is copied to recipeMigrationBackups first (once).
// deps: { instances, backups?, clock }
import { KEEPER_RECIPE, OLD_LABEL, renamedKeeperName } from '../../../common/recipes/sync-naming.mjs'

export const MIGRATION_ID = 'sync-name-2026-12'
// the old default name, exactly, or followed by " · "
const OLD_NAME = new RegExp(`^${OLD_LABEL}(?: · |$)`)

/** → { seen, renamed } */
export async function migrateSyncName({ instances, backups = null, clock = Date.now }) {
  const out = { seen: 0, renamed: 0 }
  const now = new Date(clock())
  for (const row of await instances.find({ recipeId: KEEPER_RECIPE, name: { $regex: OLD_NAME.source } }).toArray()) {
    out.seen += 1
    const name = renamedKeeperName(row.name)
    if (!name || name === row.name) continue
    if (backups) {
      await backups.insertOne({ _id: `${MIGRATION_ID}:instances:${row._id}`, migration: MIGRATION_ID, collection: 'instances', rowId: row._id, row, at: now }).catch((error) => {
        if (error?.code !== 11000) throw error
      })
    }
    // the name it had, matched again: a person renaming it meanwhile keeps their name
    const done = await instances.updateOne({ _id: row._id, name: row.name }, { $set: { name } })
    if ((done?.modifiedCount ?? done?.matchedCount ?? 0) > 0) out.renamed += 1
  }
  return out
}
