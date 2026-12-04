// chatActions.run: a chat card's button runs a registry action as the person who pressed it (run.mjs).
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { SlateAccess, Slates } from '../../imports/api/common/models'
import { CARD_ACTIONS } from '../../imports/api/common/chat-intents/share-present-cards.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { toActionError } from '../actions/errors.mjs'
import { withAuditContext } from '../audit/recorder.mjs'
import { registry } from '../actions/mount'
import { createChatActionRunner } from './run.mjs'

async function currentInvite(shareId, userId) {
  if (typeof shareId !== 'string') return null
  const slate = await Slates.rawCollection().findOne({ shareId, userId }, { projection: { _id: 1, options: 1 } })
  if (!slate) return null
  if (slate.options?.isPublic) return { public: true }
  const grant = await SlateAccess.rawCollection().findOne({ slateId: slate._id, type: 'unlisted', userId: null, inviteId: { $type: 'string' } }, { projection: { inviteId: 1 } })
  return grant ? { inviteId: grant.inviteId } : null
}

const run = createChatActionRunner({ registry, allowed: CARD_ACTIONS, scopes: API_TOKEN_SCOPES, currentInvite, newKey: () => 'chat-' + Random.id(20) })

Meteor.methods({
  async 'chatActions.run'(actionId, input, options = {}) {
    const user = this.userId ? await Meteor.users.findOneAsync(this.userId, { fields: { _id: 1, isAnonymous: 1 } }) : null
    try {
      return await withAuditContext({ via: 'app', address: this.connection?.clientAddress || null }, () =>
        run({ user, connectionId: this.connection?.id, actionId, input, idempotencyKey: options?.idempotencyKey }))
    } catch (error) {
      const failure = toActionError(error)
      throw new Meteor.Error(failure.code, failure.message, { status: failure.status, ...(failure.details !== undefined && { details: failure.details }), ...(failure.retryAfter !== undefined && { retryAfter: failure.retryAfter }) })
    }
  },
})
