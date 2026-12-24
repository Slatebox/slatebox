// The drive link a canvas was opened with: /canvas/<id>?p=<key> (a project shared by its link, the
// project page's slate list and a course's steps send it). The server opens every slate of that
// drive at the link's role (server/common/slate-open-role.mjs), so the canvas hands the key to each
// door: slates.open, the relay's room token (collaborators.init / refresh) and its saves.
//
// A course step opened from a shared project (/canvas/<id>?learn=<projectId>) may come without ?p=
// (a drill-in, a reload of an older address): the link kept for this tab with that course
// (rememberLearning in imports/api/client/learn.js) is used then, and only for the same project.
import { cleanProjectKey } from '../../api/common/project-link-key.mjs'

export { cleanProjectKey }

/**
 * @param {{ get(name: string): string|null }} params   the address's search params
 * @param {{ projectId?: string, linkKey?: string|null }|null} [recalled]   the course kept for this tab
 * @returns {string|null}
 */
export function canvasProjectKey(params, recalled = null) {
  const own = cleanProjectKey(params?.get?.('p'))
  if (own) return own
  const learn = params?.get?.('learn')
  if (learn && recalled && recalled.projectId === learn) return cleanProjectKey(recalled.linkKey)
  return null
}

/**
 * The extra argument of a slate's live state ('slates.presentationState') for a page opened with `projectKey`: none
 * without one, so every subscriber of the same slate on the page shares one subscription.
 * @param {string|null} projectKey   canvasProjectKey's answer
 * @returns {Array<{ projectKey: string }>}
 */
export const presentationStateOpts = (projectKey) => (projectKey ? [{ projectKey }] : [])
