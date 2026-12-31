// The Meteor side of the boards made for a person whose cards come from somewhere (core.mjs): its methods, their limits,
// and the collections. The boards themselves are opened by For you, the start page and smartComponents.draft.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { Comments } from '../../imports/api/common/models'
import { classCopyMark } from '../classroom/outside-search-meteor'
import { audienceOf } from '../exec/audience'
import { connectedTools } from '../profile/integration-hooks.mjs'
import { SlateVotes } from '../voting/meteor.js'
import { createToolBoards } from './core.mjs'
import { readToolItems } from './hooks.mjs'

const M = CONSTANTS.methods.boardSource
let service = null

async function mayRead(principal, slate) {
  const user = await Meteor.users.findOneAsync({ _id: principal.userId }, { fields: { isAnonymous: 1, 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } })
  // nothing of a person's own tools on a class's slate, one a student wrote on, or a copy of one
  if (!user || isStudentAnywhere(user) || (await classCopyMark({ slateId: slate._id })).classCopy) return false
  return user.isAnonymous ? 'guest' : true
}
/** What the agent of a conversation is told of the person's tools (own-facts.mjs): their names, never what is in them. */
export const toolsOf = (principal, slate) => ({ tools: () => connectedTools(principal.userId), may: async () => Boolean(await mayRead(principal, slate)) })

/** The service over the app's collections. `shared` is mount.js's deps. */
export function createAppToolBoards(shared) {
  service = createToolBoards({
    saveCore: shared.saveCore,
    resolveSlateForUser: shared.resolveSlateForUser,
    connectedTools: (userId) => connectedTools(userId),
    readItems: readToolItems,
    mayRead,
    async answeredOn(slate, notes) {
      const [comments, votes] = await Promise.all([Comments.rawCollection().distinct('nodeId', { slateId: slate._id, nodeId: { $in: notes } }), SlateVotes.rawCollection().findOne({ _id: slate._id }, { projection: { 'round.ballots': 1 } })])
      return new Set([...comments, ...Object.values(votes?.round?.ballots ?? {}).flatMap((ballot) => ballot.notes ?? [])].filter((note) => notes.includes(note)))
    },
    // a slate in a project is its people's too
    alone: async (slate) => !slate.projectId && await audienceOf(slate) === 'private',
  })
  return service
}

/**
 * Words typed where a new slate starts that ask for their own items from a tool ("a board of my open PRs"): on this slate,
 * made for them just now, as Ask Slatebox does it. Whoever they are: a guest's opens with its lanes, and says to sign up.
 */
export async function toolBoardOn(user, shareId, message) {
  if (!service) throw new Meteor.Error('unavailable', 'That could not be done just now. Try again.')
  return service.make(principalFromUser(user, API_TOKEN_SCOPES), { shareId, message })
}

/** The boards of a slate just kept, filled as every other door fills them: { sources, revision }, or null where they could not be. */
export const fillToolBoards = async (user, shareId) => (service && user ? service.fill(principalFromUser(user, API_TOKEN_SCOPES), { shareId }) : null)

const answering = (name) => async function answer(input) {
  const user = this.userId ? await Meteor.users.findOneAsync({ _id: this.userId }) : null
  if (!user || !service) throw new Meteor.Error('not_found', 'This slate is unavailable.')
  try { return await service[name](principalFromUser(user, API_TOKEN_SCOPES), input && typeof input === 'object' ? input : {}) } catch (error) {
    if (Number.isInteger(error?.status) && typeof error?.code === 'string') throw new Meteor.Error(error.code, error.message)
    console.error('[board-source]', error?.code || error?.name)
    throw new Meteor.Error('unavailable', 'That could not be done just now. Try again.')
  }
}
Meteor.methods({ [M.examples]: answering('examples'), [M.read]: answering('read'), [M.make]: answering('make') })
for (const name of [M.examples, M.read, M.make]) DDPRateLimiter.addRule({ type: 'method', name, userId: (userId) => Boolean(userId) }, 12, 60000)
