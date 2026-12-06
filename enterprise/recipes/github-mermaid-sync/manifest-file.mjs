// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub's <folder>manifest.json: what one recipe keeps in its folder, written the same way
// every time (keys sorted, no timestamps), so a run that changes no file changes no byte of it.
// revision is the slate's revision when its file last changed: moving notes changes nothing.
export const MANIFEST_SCHEMA = 'slatebox.repo-sync/1'
export const KEPT_BY = 'Kept by Slatebox'

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted(value[k])]))
  return value
}

/**
 * The file's text. recipe: { instanceId, recipeId, name }; files: [{ path, page?, shareId, role, key?,
 * kind, revision?, contentHash? }], listed by path.
 */
export function manifestFileText({ recipe, folder, files }) {
  const doc = {
    // first key on its own line, so the "Kept by Slatebox" mark is in the file's first lines
    keptBy: KEPT_BY,
    schema: MANIFEST_SCHEMA,
    recipe: { instanceId: String(recipe?.instanceId ?? ''), recipeId: String(recipe?.recipeId ?? ''), name: String(recipe?.name ?? '') },
    folder,
    files: [...(files || [])]
      .map((f) => ({ path: f.path, page: f.page ?? null, shareId: f.shareId ?? null, role: f.role ?? null, key: f.key ?? null, kind: f.kind ?? null, revision: Number.isInteger(f.revision) ? f.revision : null, contentHash: f.contentHash ?? null }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  }
  const { keptBy, ...rest } = doc
  const body = JSON.stringify(sorted(rest), null, 2)
  // keptBy first, the rest sorted
  return `{\n  "keptBy": ${JSON.stringify(keptBy)},\n${body.slice(2)}\n`
}
