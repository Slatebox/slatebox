/* eslint-disable no-underscore-dangle */
// Who else opens a slate through its project (slateAccess.projectReach), for the Share window's words on a private slate:
// whether the project has other people, and the right the project's link gives. Asked by the slate's owner only; anyone else,
// a manager of the project too, gets null. Never the link's key, a name or an address of a person. Reads, never writes.
// No Meteor: injected stores (MongoDB driver collections) and the one rule for a role in a project (project-access.mjs).
//   slates, projects, projectAccess   findOne, find().toArray()
//   driveOf(projectId), roleFor(user, projectId, { linkKey })   createProjectAccess's
import { projectRoleToSlateRole } from '../../imports/api/common/project-roles.mjs'

export function createProjectReach({ slates, projects, projectAccess, driveOf, roleFor }) {
  /** → { name, people, link: 'READ' | 'COMMENT' | 'EDIT' | null }, or null. name: null where the owner cannot open the project. */
  return async function projectReach(userId, slateId) {
    if (!userId || typeof slateId !== 'string' || !slateId) return null
    const board = await slates.findOne({ _id: slateId, userId }, { projection: { projectId: 1 } })
    const drive = board?.projectId ? await driveOf(board.projectId) : null
    if (!drive) return null
    const rows = await projectAccess.find({ projectId: drive._id }, { projection: { kind: 1, userId: 1, role: 1, accessKey: 1 } }).toArray()
    const open = rows.filter((row) => row.role && row.role !== 'none')
    const people = drive.ownerId !== userId || open.some((row) => row.kind === 'team' || (row.kind === 'user' && row.userId !== userId))
    const link = open.find((row) => row.kind === 'link' && row.accessKey)
    const named = (await roleFor({ _id: userId }, drive._id)) ? await projects.findOne({ _id: drive._id }, { projection: { name: 1 } }) : null
    return {
      name: named?.name || null,
      people,
      link: link ? projectRoleToSlateRole(await roleFor(null, drive._id, { linkKey: link.accessKey })) || null : null,
    }
  }
}
