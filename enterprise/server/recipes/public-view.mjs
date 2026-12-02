// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture open to anyone with the link (owner 2026-12-02): a developer on GitHub clicks
// "Open in Slatebox ›" on a page of docs/architecture/ and the view opens read-only, signed in or not,
// with its Up and Drill links working. Only for:
//   - a slate the recipe keeps for one repository's architecture (PUBLIC_ROLES: System context,
//     Containers, Components, Data, Modules, API surface), never its status slate, What changed or the
//     service map across repositories;
//   - a recipe that is on or paused (a draft or a deleted one opens nothing);
//   - a repository GitHub said is public at the last run (cursor.repos[repo].private === false), unless
//     the owner chose otherwise in its setting (publicView: 'none' keeps everything with the team; 'all'
//     opens private repositories too). A repository whose visibility is not known yet stays private.
// The app asks here when nobody shared the project with the person (server/projects/project-access.mjs
// slateProjectRole, through recipes-hooks.mjs publicView): the answer is a viewer's role at most, so
// nobody edits, comments or runs an agent on the team's slates this way.
// Pure, apart from the instances store handed in.
import { PUBLIC_ROLES, publicViewMode, repoOpensByLink } from '/imports/api/common/architecture-public.mjs'

export const ARCHITECTURE_RECIPE = 'github-architecture'
const OPEN_STATES = new Set(['active', 'paused'])

/** A slateMap key ('arch-context/acme/api', 'arch-components/ctr:acme/api:web') as { role, key }. */
export function roleKeyParts(roleKey) {
  const text = typeof roleKey === 'string' ? roleKey : ''
  const at = text.indexOf('/')
  return at < 0 ? { role: text, key: null } : { role: text.slice(0, at), key: text.slice(at + 1) }
}

/** The repository a role key draws (owner/name), or null. */
export function repoOfRoleKey(roleKey) {
  const { role, key } = roleKeyParts(roleKey)
  if (!PUBLIC_ROLES.includes(role) || !key) return null
  // a part's key names its repository: ctr:<repo>:<name>, cmp:<repo>:<container>:<name>
  const repo = /^(?:ctr|cmp|store|sys):/.test(key) ? key.split(':')[1] : key
  return /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo || '') ? repo : null
}

/** What GitHub said of a repository at the last run: true (private), false (public) or null (not known). */
export function repoIsPrivate(instance, repo) {
  const seen = instance?.cursor?.repos?.[repo]?.private
  return typeof seen === 'boolean' ? seen : null
}

/**
 * Whether one instance opens this slate to anyone with its link.
 * → { repo, role, instanceId, ownerId, indexable } or null.
 */
export function publicViewOf(instance, slateId) {
  if (!instance || instance.recipeId !== ARCHITECTURE_RECIPE || !OPEN_STATES.has(instance.state)) return null
  if (typeof slateId !== 'string' || !slateId) return null
  const entry = Object.entries(instance.slateMap || {}).find(([, id]) => id === slateId)
  if (!entry) return null
  const repo = repoOfRoleKey(entry[0])
  if (!repo || !(instance.config?.repos || []).includes(repo)) return null
  if (!repoOpensByLink(publicViewMode(instance.config), repoIsPrivate(instance, repo))) return null
  return {
    repo,
    role: roleKeyParts(entry[0]).role,
    instanceId: instance._id,
    ownerId: instance.ownerId,
    // search engines index it only when the owner allowed it (default: noindex)
    indexable: instance.config?.publicIndex === true,
  }
}

/**
 * The app's hook (recipes-hooks.mjs publicView): (board, drive) → publicViewOf(...) or null.
 *   instances   the recipeInstances collection (find(...).toArray())
 */
export function createPublicView({ instances }) {
  return async function publicView(board, drive = null) {
    if (!board?._id || !board.projectId) return null
    const projectIds = [...new Set([drive?._id, board.projectId].filter((id) => typeof id === 'string' && id))]
    const rows = await instances.find(
      { projectId: { $in: projectIds }, recipeId: ARCHITECTURE_RECIPE, state: { $in: [...OPEN_STATES] } },
      { projection: { _id: 1, recipeId: 1, state: 1, ownerId: 1, slateMap: 1, config: 1, 'cursor.repos': 1 }, limit: 20 },
    ).toArray()
    for (const row of rows) {
      const found = publicViewOf(row, board._id)
      if (found) return found
    }
    return null
  }
}
