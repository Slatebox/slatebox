// The accounts behind outside-names.mjs: comments, suggestions, authors and invited agents as one person may read them.
import { Meteor } from 'meteor/meteor'
import { Comments } from '../../imports/api/common/models'
import { createOutsideChat, createOutsideComments, createOutsideSuggestions, createOutsideTasks, givenFirstName, NAME_FIELDS, outsideAuthor } from './outside-names.mjs'
import { inSlateTeam, VIEWER_FIELDS } from './slate-people.mjs'

const findUsers = (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: NAME_FIELDS }).fetchAsync()

/** Whether this reader is in the slate's team (slate-people.mjs inSlateTeam). */
export const readsAsTeam = async (slate, readerId) =>
  inSlateTeam(readerId ? await Meteor.users.findOneAsync({ _id: readerId }, { fields: VIEWER_FIELDS }) : null, slate)

/** → shown(rows) for someone outside the slate's team (createOutsideComments). slate: { _id, userId, orgId } */
export const outsideComments = (slate, viewerId = null) => createOutsideComments({
  slate, viewerId, findUsers,
  wroteHere: async (ids) => (await Comments.find({ slateId: slate._id, createdByUserId: { $in: ids } }, { fields: { createdByUserId: 1 } }).fetchAsync()).map((row) => row.createdByUserId),
})

/** → shown(rows) for this reader, or null for someone in the slate's team, who reads the rows as they are. */
export const commentsReader = async (slate, readerId) =>
  (await readsAsTeam(slate, readerId) ? null : outsideComments(slate, readerId ?? null))

/** → shown(rows) for this reader of the slate's chat (createOutsideChat), or null in the team. */
export const chatReader = async (slate, readerId) =>
  (await readsAsTeam(slate, readerId) ? null : createOutsideChat({ slate, viewerId: readerId ?? null, findUsers }))

/** → shown(docs) for this reader of the slate's agent tasks (createOutsideTasks), or null in the team. */
export const tasksReader = async (slate, readerId) =>
  (await readsAsTeam(slate, readerId) ? null : createOutsideTasks({ slate, viewerId: readerId ?? null, findUsers }))

/** → { actions(docs), controls(row) } for this reader (createOutsideSuggestions), or null in the team. */
export const suggestionsReader = async (slate, readerId) =>
  (await readsAsTeam(slate, readerId) ? null : createOutsideSuggestions({ slate, viewerId: readerId ?? null, findUsers }))

/** → async (userId) → the first name that account gave itself, or null; null itself for a reader in the slate's team. */
export const firstNamesReader = async (slate, readerId) =>
  (await readsAsTeam(slate, readerId) ? null : async (userId) => givenFirstName(typeof userId === 'string' ? (await findUsers([userId]))[0] : null))

/**
 * → nameOf(userId): how this reader is told whom a project's recipes run for. In the project's team, and of oneself, as
 * firstName(userId) says; for anyone else the first name that account gave itself, or null.
 */
export async function projectFirstNames(project, readerId, firstName) {
  const outside = await firstNamesReader({ orgId: project?.orgId ?? null, userId: project?.ownerId }, readerId)
  return async (userId) => (outside && userId !== readerId ? outside : firstName)(userId)
}

/** A presentation with its author as this reader may know them: no reader (a public page) is someone outside. */
export async function withShownAuthor(presentation, slate, readerId = null) {
  if (!presentation || (readerId && presentation.userId === readerId) || await readsAsTeam(slate, readerId)) return presentation
  const account = typeof presentation.userId === 'string' ? (await findUsers([presentation.userId]))[0] : null
  return { ...presentation, author: outsideAuthor(account, slate) }
}
