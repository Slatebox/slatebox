// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where Living architecture keeps each slate in its project: a folder tree that mirrors the
// architecture, top to bottom. The project is the top level (owner 2026-12-02: no "Architecture"
// wrapper folder): each repository has a folder straight under the project, named after the
// repository (slatebox, slateboxjs: never the system name the architect drew), holding the System
// context, Containers, Data and API surface views; each container with components has a folder of its
// own there, holding its Components view. Pure: from a repository's spec, the folder path of each slate.
// Each folder has a stable key (repo:<owner/name>, repo:<owner/name>#<container>), so the recipe finds
// it again by key after a person renames it (projects ensureManagedFolder), never by its name.
// The repository's key is the one the earlier module tree used, so an install that had it keeps that
// folder (its id, links and any slates in it). The keys of the old layout (arch, arch:…) are no longer
// asked for: on the next run the recipe moves its slates into the new folders and its old folders,
// once empty, go (runner settlePlaces).
import { elementOf, slug } from '/imports/api/common/architecture/spec.mjs'

export const repoFolderName = (repo) => (String(repo || '').split('/').filter(Boolean).pop() || String(repo || 'repository')).slice(0, 120)

/**
 * The folders of one repository's slates.
 *   spec  the repository's spec: { repo, elements, views: { components: { [containerKey]: [...] } } }
 * → { product: [{ key, name }], container: Map(containerKey → [{ key, name }, …]) }  each a path from the project down
 */
export function specFolders(spec) {
  const product = [{ key: `repo:${spec.repo}`, name: repoFolderName(spec.repo) }]
  const container = new Map()
  for (const ctrKey of Object.keys(spec.views?.components || {}).sort()) {
    const ctr = elementOf(spec, ctrKey)
    if (!ctr) continue
    container.set(ctrKey, [...product, { key: `repo:${spec.repo}#${slug(ctr.name)}`, name: String(ctr.name).slice(0, 120) }])
  }
  return { product, container }
}
