// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Which slates recipes keep, for the tags a list of slates is filtered by (web/app/server/slate-kinds, through
// recipes-hooks.mjs keptSlates): the slates of each recipe set up in these projects, or run by this person wherever its
// slates were moved since. The caller labels only slates it already lists, so nothing is told of any other. A recipe is
// named as the catalog names it; one a person built from words is "Custom recipes", as its own name is its project's.
import { manifestFor } from '../../common/recipes/catalog.mjs'

export const CUSTOM_LABEL = 'Custom recipes'

/** instances: the recipeInstances collection. → keptSlates({ projectIds, userId }) → [{ slateId, recipeId, label }] */
export function createKeptSlates({ instances }) {
  return async function keptSlates({ projectIds = [], userId = null } = {}) {
    const whose = [...(projectIds.length ? [{ projectId: { $in: projectIds } }] : []), ...(userId ? [{ ownerId: userId }] : [])]
    if (!whose.length) return []
    const rows = await instances.find({ $or: whose }, { projection: { recipeId: 1, slateMap: 1 } }).toArray()
    return rows.flatMap(({ recipeId, slateMap }) => {
      const label = recipeId === 'custom' ? CUSTOM_LABEL : manifestFor(recipeId)?.label
      if (!label) return []
      return [...new Set(Object.values(slateMap || {}))].filter((id) => typeof id === 'string' && id).map((slateId) => ({ slateId, recipeId, label }))
    })
  }
}
