// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipes runtime's records, as MongoDB driver collections (meteor.js passes each Mongo
// collection's rawCollection(); tests pass scripts/fakes/mongo-memory.mjs). Every multi-pod
// guarantee is a single atomic command on one of these (findOneAndUpdate, a unique _id), so the
// runtime needs no lock service. Never published: every read goes through an action.
//   instances   RecipeInstance     one recipe in one project, owned by one person
//   runs        RecipeRun          one run (TTL 90 days after it finishes)
//   notes       RecipeNote         which notes on which slate a recipe keeps (and which became a person's)
//   grants      RecipeGrant        standing permissions to change things outside Slatebox
//   hooks       RecipeHook         outbound, inbound and intercept webhooks (secrets sealed)
//   deliveries  RecipeDelivery     each outbound send and its retries (TTL 14 days)
//   ledger      RecipeLedgerRow    what a recipe remembers between runs (TTL by retention)
//   inbox       RecipeInboxRow     vendor events waiting to fold, and replay keys (TTL 2 days)
//   cards       RecipeCard         a change outside Slatebox waiting for a person's approval
//   settings    { _id: 'install' } the install switch and limit overrides
//   installs    RecipeInstall      one person's install wizard in progress (install.mjs; TTL 7 days after its last change)

export const COLLECTIONS = Object.freeze({
  instances: 'recipeInstances',
  runs: 'recipeRuns',
  notes: 'recipeNotes',
  grants: 'recipeGrants',
  hooks: 'recipeHooks',
  deliveries: 'recipeDeliveries',
  ledger: 'recipeLedger',
  inbox: 'recipeInbox',
  cards: 'recipeCards',
  settings: 'recipeSettings',
  installs: 'recipeInstalls',
})

export const RETENTION = Object.freeze({ runsDays: 90, deliveriesDays: 14, ledgerDays: 180, inboxDays: 2, replayHours: 1, installDays: 7 })

/** findOneAndUpdate's answer across driver versions (the document, or { value }). */
export const docOf = (result) => (result && Object.hasOwn(result, 'value') && Object.hasOwn(result, 'ok') ? result.value : result) ?? null

export const isDuplicate = (error) => error?.code === 11000 || /E11000/.test(String(error?.message || ''))

/**
 * @param {(name: string) => object} collection  a driver collection by name
 */
export function createRecipeStore(collection) {
  const store = {}
  for (const [key, name] of Object.entries(COLLECTIONS)) store[key] = collection(name)
  // The indexes are declared in enterprise/server/indexes/recipes.mjs (made once per build, never per server start).
  return store
}

/**
 * An account is gone: the runs made for them by recipes that are gone too (their own projects' recipes went before
 * this). A run is only ever read through its recipe, so nobody else could open these; a recipe of theirs still in
 * someone's project keeps its runs.
 */
export async function forgetRunsOf({ runs, instances }, userId) {
  if (typeof userId !== 'string' || !userId) return 0
  const ids = [...new Set((await runs.find({ ownerId: userId }, { projection: { instanceId: 1 } }).toArray()).map((run) => run.instanceId))]
  if (!ids.length) return 0
  const there = (await instances.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((instance) => instance._id)
  return (await runs.deleteMany({ ownerId: userId, instanceId: { $nin: there } })).deletedCount
}

/**
 * An account is gone: the copies the recipe updates kept of its recipes (migrations/: recipeMigrationBackups, { collection,
 * rowId, row }), with their permissions, notes, cards and ledger rows. Only undoing an update by hand reads them, and a
 * recipe whose person is gone has nothing to go back to.
 */
export async function forgetBackupsOf(backups, userId) {
  if (typeof userId !== 'string' || !userId) return 0
  const ids = (await backups.find({ collection: 'instances', 'row.ownerId': userId }, { projection: { rowId: 1 } }).toArray()).map((copy) => copy.rowId)
  return (await backups.deleteMany({ $or: [{ 'row.ownerId': userId }, { 'row.grantedBy': userId }, { 'row.instanceId': { $in: ids } }] })).deletedCount
}
