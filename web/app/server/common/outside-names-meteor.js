// The accounts behind outside-names.mjs: comments, suggestions, authors and invited agents as one person may read them.
import { Meteor } from 'meteor/meteor'
import { Comments, Projects, Slates } from '../../imports/api/common/models'
import { createOutsideChat, createOutsideComments, createOutsideSuggestions, createOutsideTasks, givenFirstName, NAME_FIELDS, outsideAuthor } from './outside-names.mjs'
import { followNames } from './names-follow.mjs'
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

// One answer, asked once: async (slate, readerId) → how this reader reads, or null for someone in the slate's team, who reads
// the rows as they are. A page left open follows it instead (followReader).
const askedOnce = (outside) => Object.assign(
  async (slate, readerId) => (await readsAsTeam(slate, readerId) ? null : outside(slate, readerId ?? null)), { outside })

/** → shown(rows) for this reader, or null in the team. */
export const commentsReader = askedOnce(outsideComments)

/** → shown(rows) for this reader of the slate's chat (createOutsideChat), or null in the team. */
export const chatReader = askedOnce((slate, viewerId) => createOutsideChat({ slate, viewerId, findUsers }))

/** → shown(docs) for this reader of the slate's agent tasks (createOutsideTasks), or null in the team. */
export const tasksReader = askedOnce((slate, viewerId) => createOutsideTasks({ slate, viewerId, findUsers }))

/** → { actions(docs), controls(row) } for this reader (createOutsideSuggestions), or null in the team. */
export const suggestionsReader = askedOnce((slate, viewerId) => createOutsideSuggestions({ slate, viewerId, findUsers }))

/** → async (userId) → the first name that account gave itself, or null; null itself for a reader in the slate's team. */
export const firstNamesReader = askedOnce(() => async (userId) => givenFirstName(typeof userId === 'string' ? (await findUsers([userId]))[0] : null))

const watchAccount = (sub) => (tell) => Meteor.users.find({ _id: sub.userId }, { fields: { ...VIEWER_FIELDS } })
  .observeAsync({ added: tell, changed: tell, removed: () => tell(null) })

/**
 * One of the readers above for a publication: kept up while the page is open (names-follow.mjs followNames). changed():
 * the page is to be told again. A list that reads everything afresh each time gives no reader, only changed.
 */
export const followReader = (sub, slate, reader, changed) => followNames(sub, {
  slate, outside: reader?.outside, changed,
  watchViewer: watchAccount(sub),
  watchSlate: (tell) => Slates.find({ _id: slate._id }, { fields: { userId: 1, orgId: 1 } }).observeAsync({ added: tell, changed: tell }),
})

/**
 * → nameOf(userId): how this reader is told whom the recipes of a project (or of a slate) run for. In its team, and of
 * oneself, as firstName(userId) says; anyone else is told no name (null). place: { orgId, ownerId }
 */
export async function recipeOwnerNames(place, readerId, firstName) {
  const team = await readsAsTeam({ orgId: place?.orgId ?? null, userId: place?.ownerId }, readerId)
  return async (userId) => (team || (userId && userId === readerId) ? firstName(userId) : null)
}

/**
 * The same for a publication, kept up while the page is open → nameOf(userId, send): send(name) gets the name as this reader
 * may be told it then. changed(): the names on the page are to be told again.
 */
export async function followRecipeOwners(sub, project, firstName, changed) {
  const names = await followNames(sub, {
    slate: { _id: project._id, orgId: project.orgId, userId: project.ownerId }, changed,
    outside: (_place, readerId) => (userId) => (userId && userId === readerId ? firstName(userId) : null),
    watchViewer: watchAccount(sub),
    watchSlate: (tell) => Projects.find({ _id: project._id }, { fields: { ownerId: 1, orgId: 1 } })
      .observeAsync({ added: (row) => tell({ userId: row.ownerId, orgId: row.orgId }), changed: (row) => tell({ userId: row.ownerId, orgId: row.orgId }) }),
  })
  return (userId, send) => names.read((outside) => (outside ?? firstName)(userId), send)
}

/** A presentation with its author as this reader may know them: no reader (a public page) is someone outside. */
export async function withShownAuthor(presentation, slate, readerId = null) {
  if (!presentation || (readerId && presentation.userId === readerId) || await readsAsTeam(slate, readerId)) return presentation
  const account = typeof presentation.userId === 'string' ? (await findUsers([presentation.userId]))[0] : null
  return { ...presentation, author: outsideAuthor(account, slate) }
}
