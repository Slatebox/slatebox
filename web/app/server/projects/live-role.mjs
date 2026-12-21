// The open project page's own person: their role in the project, kept live, so the page offers what they
// may do now (Add a slate, Share, moving slates). One document, { _id: projectId, role } (null: none any
// more), sent when it changes. Asked with the rule every project door asks (project-access.mjs roleFor),
// whenever the project, its grants or the person's account change; nothing about anyone else is sent.
//
// Pure so it is tested in node (scripts/project-live-role.test.mjs); server/projects/meteor.js binds it.
import { PROJECT_ROLES_COLLECTION } from '../../imports/api/common/projectSlateChanges.mjs'

const isKey = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

/**
 * deps: roleOf(userId, projectId, { linkKey }) -> role or null; driveIdOf(projectId) -> id or null;
 *   observe({ driveId, userId }, onChange) -> Promise<{ stop() }>, calling onChange for each change after the first answer
 */
export function createLiveRolePublisher({ roleOf, driveIdOf, observe }) {
  return async function publish(context, projectId, input = {}) {
    if (!context.userId || !isKey(projectId)) return context.ready()
    const linkKey = isKey(input?.linkKey) ? input.linkKey : null
    const ask = () => roleOf(context.userId, projectId, { linkKey })
    let role = await ask()
    const driveId = role && await driveIdOf(projectId)
    if (!driveId) return context.ready()
    let stopped = false
    let handle = null
    let asking = Promise.resolve()
    context.onStop(() => { stopped = true; handle?.stop?.() })
    const again = () => {
      asking = asking.then(async () => {
        if (stopped) return
        const now = await ask()
        if (stopped || now === role) return
        role = now
        context.changed(PROJECT_ROLES_COLLECTION, projectId, { role })
      }).catch(() => { /* asked again at the next change */ })
      return asking
    }
    context.added(PROJECT_ROLES_COLLECTION, projectId, { role })
    handle = await observe({ driveId, userId: context.userId }, again)
    if (stopped) { handle?.stop?.(); return undefined }
    // what changed while the watch was set up
    await again()
    context.ready()
    return undefined
  }
}
