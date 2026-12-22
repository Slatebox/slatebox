// The unlisted slate an address opens for anyone who holds it, or null, with only what the canvas shell and the header say
// of it: its name and who may see it (canvas-shell.mjs canvasShellTitle; never a note). Two addresses: the slate's own,
// and the one the share dialog copies (/canvas/<the link's key>).
//
// The canvas's own answer decides (common/slate-open-role.mjs, what slates.open asks), for someone with no account and no
// drive's link: an address it turns them away from names nothing. On top of it, only an unlisted slate whose link has no
// password and no end date, so a name is never in a page that a minute later would not open.
//
// MIT, runs without Meteor (scripts/canvas-cold.test.mjs); server/startup.js gives it the canvas's stores.
import { openSlateRole } from '../common/slate-open-role.mjs'
import { isGuarded } from '../link-protection/guard.mjs'
import { COURSE_MARK_FIELDS } from '../learn/course-mark.mjs'
import { linkOnlySlate } from './canvas-shell.mjs'

/** What is read of a slate: what the rule asks of it and its name, never its notes. */
export const LINK_ONLY_FIELDS = Object.freeze({
  _id: 1, userId: 1, orgId: 1, projectId: 1, 'options.name': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1, 'options.isPublic': 1, ...COURSE_MARK_FIELDS,
})

/** stores: slateOpenStores, its findSlate(query, fields) reading only those fields. → (address) → the slate, or null */
export const createLinkOnlySlate = (stores) => async (address) => {
  let guarded = false
  const opened = await openSlateRole({
    ...stores,
    projectRoleOf: null, // nobody with no drive's link has a role in its project
    findSlate: (query) => stores.findSlate(query, LINK_ONLY_FIELDS),
    listGrants: async (query) => {
      const rows = await stores.listGrants(query)
      guarded = rows.some(isGuarded)
      return rows
    },
  }, address, null)
  return opened?.slate && linkOnlySlate(opened.slate, { openLink: !guarded }) ? opened.slate : null
}
