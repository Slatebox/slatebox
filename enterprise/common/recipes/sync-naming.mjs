// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What people call the keeper (github-mermaid-sync): "Sync to GitHub", everywhere (owner 2026-12-07).
// It was "Diagrams as code" in projects and lists and "Diagram keeper" on a slate's panel: one thing with
// three names. Sync to GitHub is an option of the recipe it keeps (Living architecture's companion, or a
// recipe's own Sync to GitHub keeper), so it shows under that recipe: "GitHub architect · Sync to GitHub:
// acme/api", or, on a slate's panel, a sub-line of that recipe's row. A keeper with no one recipe behind it
// (mapped by hand, or shared by several) shows on its own: "Sync to GitHub · acme/api".
// The old words still find it in chat (SYNC_ALIASES, web/app/imports/api/common/sync-words.mjs), and the boot migration renames instances still
// carrying the old default name (migrations/sync-name-2026-12.mjs). Copy and grouping only: no behavior.
// Browser-safe: pure.

// The same words as the app's core (web/app/imports/api/common/sync-words.mjs, for chat): common/ imports only
// its own folder, so they are written twice, and scripts/sync-to-github-naming.test.mjs holds them equal.
export const SYNC_TO_GITHUB = 'Sync to GitHub'
export const KEEPER_RECIPE = 'github-mermaid-sync'
export const SYNC_ALIASES = /^(?:the\s+|my\s+|our\s+)?(?:diagram\s+keeper|diagrams?[\s-]+as[\s-]+code|sync(?:ing)?\s+to\s+git\s?hub|git\s?hub\s+sync)$/i
export const namesKeeper = (words) => SYNC_ALIASES.test(String(words ?? '').trim())
// the old default name, before " · <repo>" (service.mjs defaultName and companions took manifest.label)
export const OLD_LABEL = 'Diagrams as code'
const OLD_PREFIX = `${OLD_LABEL} · `

export const isKeeper = (instance) => instance?.recipeId === KEEPER_RECIPE

/** An instance name still in the old default form, renamed ("Diagrams as code · acme/api" → "Sync to GitHub · acme/api"), else null. */
export function renamedKeeperName(name) {
  const text = String(name ?? '')
  if (text === OLD_LABEL) return SYNC_TO_GITHUB
  if (text.startsWith(OLD_PREFIX) && text.length > OLD_PREFIX.length) return `${SYNC_TO_GITHUB} · ${text.slice(OLD_PREFIX.length)}`
  return null
}

/** A keeper's own name as shown: the old default mapped to the new one, a name a person gave kept. */
export const keeperName = (name) => renamedKeeperName(name) ?? (String(name ?? '') || SYNC_TO_GITHUB)

/**
 * The recipe a keeper belongs to: Living architecture's companion (companionOf), or the one recipe it
 * writes for (sourceIds, Sync to GitHub on that recipe). A keeper shared by several recipes, or mapped
 * by hand, belongs to none. Not a keeper: null.
 */
export function parentIdOf(instance) {
  if (!isKeeper(instance)) return null
  if (instance.companionOf) return String(instance.companionOf)
  const ids = [...new Set((Array.isArray(instance.sourceIds) ? instance.sourceIds : []).filter(Boolean))]
  return ids.length === 1 ? String(ids[0]) : null
}

/** The repository a keeper writes to: its config, the row's source, or the end of its name. */
export function keeperRepo(instance) {
  const repo = instance?.config?.repo || instance?.repoSync?.repo || instance?.source?.repo
  if (repo && repo !== '@read') return String(repo)
  const name = String(instance?.name ?? '')
  const at = name.lastIndexOf(' · ')
  return at >= 0 ? name.slice(at + 3) : ''
}

/** "Sync to GitHub: acme/api", the sub-line under the recipe it belongs to. */
export const syncLine = (repo) => (repo ? `${SYNC_TO_GITHUB}: ${repo}` : SYNC_TO_GITHUB)

/**
 * A recipe's name in a list. A keeper under its recipe: "GitHub architect · Sync to GitHub: acme/api";
 * on its own: its name ("Sync to GitHub · acme/api"). Any other recipe: its name.
 * parentAgentName: the agent name of the recipe it belongs to, when there is one.
 */
export function recipeListName(instance, parentAgentName = null) {
  if (!isKeeper(instance)) return String(instance?.name ?? '')
  if (parentAgentName) return `${parentAgentName} · ${syncLine(keeperRepo(instance))}`
  return keeperName(instance?.name)
}

/**
 * Rows in list order, each keeper right after the recipe it belongs to (when that recipe is in the list).
 * idOf, parentOf: how to read a row's id and its parent's id.
 */
export function nestUnderParents(rows, idOf = (r) => r?._id ?? r?.instanceId, parentOf = parentIdOf) {
  const list = Array.isArray(rows) ? rows : []
  const ids = new Set(list.map(idOf))
  const children = new Map()
  const top = []
  for (const row of list) {
    const parent = parentOf(row)
    if (parent && parent !== idOf(row) && ids.has(parent)) {
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(row)
    } else top.push(row)
  }
  return top.flatMap((row) => [row, ...(children.get(idOf(row)) || [])])
}
