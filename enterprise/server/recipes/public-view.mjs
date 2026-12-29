// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture open to anyone with the link (owner 2026-12-02; Living architecture: infrastructure
// too, with the same setting, owner 2026-12-06: INFRA_PUBLIC_ROLES): a developer on GitHub clicks
// "Open in Slatebox ›" on a page of docs/architecture/ and the view opens read-only, signed in or not,
// with its Up and Drill links working. Only for:
//   - a slate the recipe keeps for one repository's architecture (PUBLIC_ROLES: System context,
//     Containers, Components, Data, Modules, API surface), never its status slate, What changed or the
//     service map across repositories;
//   - a recipe that is on or paused (a draft or a deleted one opens nothing);
//   - a repository GitHub said is public at a recent run (cursor.repos[repo].private === false, checked
//     within VISIBILITY_MAX_AGE_MS: the nightly run and every push read it again), unless the owner chose
//     otherwise in its setting (publicView: 'none' keeps everything with the team; 'all' opens private
//     repositories too). A repository whose visibility is not known, or not checked lately (a paused
//     recipe, the App's access to it gone, runs failing), stays private: a repository made private
//     while nothing reads it again never stays open.
// The app asks here when nobody shared the project with the person (server/projects/project-access.mjs
// slateProjectRole, through recipes-hooks.mjs publicView): the answer is a viewer's role at most, so
// nobody edits, comments or runs an agent on the team's slates this way.
// Pure, apart from the instances store handed in.
import { INFRA_PUBLIC_ROLES, PUBLIC_ROLES, publicViewMode, repoOpensByLink } from '/imports/api/common/architecture-public.mjs'
import { byRoleKey } from './role-keys.mjs'

export const ARCHITECTURE_RECIPE = 'github-architecture'
// Living architecture: infrastructure has the same setting, on its own per-repository slates (owner 2026-12-06)
export const INFRASTRUCTURE_RECIPE = 'github-infrastructure'
/** The recipes whose slates may open by link, each with the slate roles that may. */
export const LINK_ROLES = Object.freeze({ [ARCHITECTURE_RECIPE]: PUBLIC_ROLES, [INFRASTRUCTURE_RECIPE]: INFRA_PUBLIC_ROLES })
const ALL_LINK_ROLES = Object.freeze([...PUBLIC_ROLES, ...INFRA_PUBLIC_ROLES])
const OPEN_STATES = new Set(['active', 'paused'])
/** How long what GitHub said of a repository's visibility holds (the nightly run reads it each day). */
export const VISIBILITY_MAX_AGE_MS = 36 * 3600 * 1000

/** A slateMap key ('arch-context/acme/api', 'arch-components/ctr:acme/api:web') as { role, key }. */
export function roleKeyParts(roleKey) {
  const text = typeof roleKey === 'string' ? roleKey : ''
  const at = text.indexOf('/')
  return at < 0 ? { role: text, key: null } : { role: text.slice(0, at), key: text.slice(at + 1) }
}

/** The repository a role key draws (owner/name), or null. */
export function repoOfRoleKey(roleKey) {
  const { role, key } = roleKeyParts(roleKey)
  if (!ALL_LINK_ROLES.includes(role) || !key) return null
  // a part's key names its repository: ctr:<repo>:<name>, cmp:<repo>:<container>:<name>; an
  // infrastructure cluster's cl:<repo>:<name>
  const repo = /^(?:ctr|cmp|store|sys|cl):/.test(key) ? key.split(':')[1] : key
  return /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo || '') ? repo : null
}

/**
 * What GitHub said of a repository at a recent run: true (private), false (public) or null (not known, or
 * last checked more than VISIBILITY_MAX_AGE_MS ago: treated as private).
 */
export function repoIsPrivate(instance, repo, now = Date.now()) {
  const kept = instance?.cursor?.repos?.[repo]
  const seen = kept?.private
  if (typeof seen !== 'boolean') return null
  const at = Number(kept.visibilityAt)
  if (!Number.isFinite(at) || at > now + 5 * 60 * 1000 || now - at > VISIBILITY_MAX_AGE_MS) return null
  return seen
}

/**
 * Whether one instance opens this slate to anyone with its link.
 * → { repo, role, instanceId, ownerId, indexable } or null.
 */
export function publicViewOf(instance, slateId, now = Date.now()) {
  const roles = LINK_ROLES[instance?.recipeId]
  if (!instance || !roles || !OPEN_STATES.has(instance.state)) return null
  if (typeof slateId !== 'string' || !slateId) return null
  const entry = Object.entries(byRoleKey(instance.slateMap)).find(([, id]) => id === slateId)
  if (!entry || !roles.includes(roleKeyParts(entry[0]).role)) return null
  const repo = repoOfRoleKey(entry[0])
  if (!repo || !(instance.config?.repos || []).includes(repo)) return null
  if (!repoOpensByLink(publicViewMode(instance.config), repoIsPrivate(instance, repo, now))) return null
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
export function createPublicView({ instances, now = () => Date.now() }) {
  return async function publicView(board, drive = null) {
    if (!board?._id || !board.projectId) return null
    const projectIds = [...new Set([drive?._id, board.projectId].filter((id) => typeof id === 'string' && id))]
    const rows = await instances.find(
      { projectId: { $in: projectIds }, recipeId: { $in: Object.keys(LINK_ROLES) }, state: { $in: [...OPEN_STATES] } },
      { projection: { _id: 1, recipeId: 1, state: 1, ownerId: 1, slateMap: 1, config: 1, 'cursor.repos': 1 }, limit: 20 },
    ).toArray()
    for (const row of rows) {
      const found = publicViewOf(row, board._id, now())
      if (found) return found
    }
    return null
  }
}

/**
 * What a run sets on the architecture's slates so their Share settings say what the recipe's setting
 * means (DOGFOOD 2026-12-06: "On for public repositories" was set and the run left every slate Private
 * in its Share dialog): [{ slateId, open }].
 *   open: true   the slate opens to anyone with its link: made Unlisted, can view (slates.setLinkSharing
 *                changes only a slate still Private: a person's own Public or Unlisted stays)
 *   open: false  a slate this recipe opened before (instance.linkOpened) no longer opens this way (the
 *                setting turned off, the repository made private): back to Private, unless a person
 *                changed its link since
 * Every slate the recipe keeps for a repository is asked on every run, so slates made before this
 * existed are set on their next run.
 */
export function linkSharingPlan(instance, now = Date.now()) {
  const roles = LINK_ROLES[instance?.recipeId]
  if (!instance || !roles) return []
  const opened = instance.linkOpened && typeof instance.linkOpened === 'object' ? instance.linkOpened : {}
  const plan = []
  const seen = new Set()
  for (const [roleKey, slateId] of Object.entries(byRoleKey(instance.slateMap))) {
    if (typeof slateId !== 'string' || !slateId || seen.has(slateId)) continue
    if (!roles.includes(roleKeyParts(roleKey).role)) continue
    seen.add(slateId)
    const open = Boolean(publicViewOf(instance, slateId, now))
    if (open) plan.push({ slateId, open: true })
    else if (opened[slateId]) plan.push({ slateId, open: false })
  }
  return plan
}
