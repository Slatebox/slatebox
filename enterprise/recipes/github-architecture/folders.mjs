// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where Living architecture keeps each slate in its project: a folder tree that mirrors the
// architecture, top to bottom (owner 2026-12-01): Architecture › <product> holds the System context,
// Containers and Data views; each container with components has a folder of its own there, holding
// its Components view. Pure: from a repository's spec, the folder path of each slate.
// Each folder has a stable key (arch, arch:<owner/name>, arch:<owner/name>/<container>), so the recipe
// finds it again by key after a person renames it (projects ensureManagedFolder), never by its name.
import { elementOf, keys, slug } from '/imports/api/common/architecture/spec.mjs'

export const ARCH_FOLDER = Object.freeze({ key: 'arch', name: 'Architecture' })

const shortName = (repo) => String(repo || '').split('/').filter(Boolean).pop() || String(repo || 'repository')

/**
 * The folders of one repository's slates.
 *   spec  the repository's spec: { repo, elements, views: { components: { [containerKey]: [...] } } }
 * → { product: [{ key, name }, …], container: Map(containerKey → [{ key, name }, …]) }  each a path from the project down
 */
export function specFolders(spec) {
  const name = (elementOf(spec, keys.system(spec.repo))?.name || shortName(spec.repo)).slice(0, 120)
  const product = [ARCH_FOLDER, { key: `arch:${spec.repo}`, name }]
  const container = new Map()
  for (const ctrKey of Object.keys(spec.views?.components || {}).sort()) {
    const ctr = elementOf(spec, ctrKey)
    if (!ctr) continue
    container.set(ctrKey, [...product, { key: `arch:${spec.repo}/${slug(ctr.name)}`, name: String(ctr.name).slice(0, 120) }])
  }
  return { product, container }
}
