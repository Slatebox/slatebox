// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a recipe holds about slates its reader may not open. A recipe runs for one person, and its settings, waiting
// changes and runs are read by everyone in its project: a slate that is not in that reader's list of the project's
// slates (projects.listSlates with their userId: the one rule, web/app/server/projects/project-access.mjs shutSlates)
// is not named to them here either, nor by a webhook of theirs.

/** The share ids a recipe's settings name: its maps, what it follows, what it syncs, the slates picked for its slots. */
export function slatesNamed({ config, spec, watchSlates } = {}) {
  const out = new Set((watchSlates || []).filter((id) => typeof id === 'string'))
  const walk = (value) => {
    if (!value || typeof value !== 'object') return
    if (typeof value.shareId === 'string') out.add(value.shareId)
    for (const part of Object.values(value)) walk(part)
  }
  walk(config)
  for (const [name, slot] of Object.entries(spec?.slots || {}))
    if (slot?.picker === 'slatemaps') for (const id of [config?.[name]].flat()) if (typeof id === 'string') out.add(id)
  return [...out]
}

/** A value without what names these slates: an entry with such a shareId, or the id itself in a list. */
export function withoutSlates(value, shut) {
  const names = (part) => shut.has(typeof part === 'string' ? part : part?.shareId)
  if (Array.isArray(value)) return value.filter((part) => !names(part)).map((part) => withoutSlates(part, shut))
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).filter(([, part]) => !names(part)).map(([key, part]) => [key, withoutSlates(part, shut)]))
}

/**
 * projects: context.projects; slateIdFor(principal, shareId) → { canRead, gone } | null: the slate's own door, and for one
 * deleted (gone) whether it would open for them were it still there; null: nothing is known of it.
 * → sightOf(userId): one reader's answers, its lists read once a project.
 */
export function createSight({ projects, slateIdFor = async () => null }) {
  return function sightOf(userId) {
    const lists = new Map()
    const once = (key, read) => {
      if (!lists.has(key)) lists.set(key, read().then((rows) => new Set(rows.map((row) => row.shareId))))
      return lists.get(key)
    }
    const theirs = (projectId) => once(`theirs ${projectId}`, () => projects.listSlates(projectId, { folders: true, userId }))
    const all = (projectId) => once(`all ${projectId}`, () => projects.listSlates(projectId, { folders: true }))
    /** Of these share ids, the ones this reader is not told of. One that is no longer in the project is asked at its own
     *  door. Being gone opens none: it stays with the person the recipe runs for, if it was open to them. */
    async function shutAmong(instance, shareIds) {
      const shut = new Set()
      if (!shareIds.length) return shut
      const given = await theirs(instance.projectId)
      const missing = shareIds.filter((id) => !given.has(id))
      if (!missing.length) return shut
      const inside = await all(instance.projectId)
      for (const id of missing) {
        const opened = inside.has(id) ? { canRead: false } : await slateIdFor({ kind: 'person', userId }, id) // eslint-disable-line no-await-in-loop
        if (!opened?.canRead || (opened.gone && instance.ownerId !== userId)) shut.add(id)
      }
      return shut
    }
    return {
      shutAmong,
      /** The slates in this recipe's settings this reader is not told of. */
      shutIn: (instance) => shutAmong(instance, slatesNamed(instance)),
      /**
       * Whether what a run or a waiting change of this recipe says may be told to this reader. row.slates: the slates its
       * settings named then; a row from before that was kept is told only where the project has none this reader may not open.
       */
      async tells(instance, row = null, { ofSlates = true } = {}) {
        const named = slatesNamed(instance)
        if (row && !row.slates && ofSlates) {
          const given = await theirs(instance.projectId)
          if ([...await all(instance.projectId)].some((id) => !given.has(id))) return false
        }
        return !(await shutAmong(instance, [...new Set([...named, ...(row?.slates || [])])])).size
      },
    }
  }
}

/** What a webhook's person is told (webhooks/outbound.mjs): (hook, instance, run) → boolean. */
export function createTeller({ projects, slateIdFor }) {
  const sightOf = createSight({ projects, slateIdFor })
  return async (hook, instance, run) => !(slatesNamed(instance).length || run?.slates?.length) || sightOf(hook.ownerId).tells(instance, run)
}
