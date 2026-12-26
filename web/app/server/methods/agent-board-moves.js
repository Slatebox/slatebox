// An agent's change to the cards of a board, for the people who may edit the slate: who changed what (its receipt, kept
// with the change: workshop-operation-api.mjs), so their page can say it in one quiet line with an Undo, and the
// slate's activity can show it later that day; and the person's Undo itself, which takes back that very receipt while
// nothing on the board has changed since (createPersonWorkshopUndo). Readers who may not edit see none of it.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { MongoInternals } from 'meteor/mongo'
import { SlateOperationRuns } from '../../imports/api/common/models'
import { createPersonWorkshopUndo, WorkshopOperationError } from '../workshop-operation-api.mjs'
import { slateSaveCore } from '../slate-save'
import { resolveCreativeSlate } from './creative-slates'
import { AGENT_MOVE_FIELDS, agentMoveShown, agentMovesSelector } from '../../imports/api/common/agent-board-moves-shape.mjs'
import { canEditSlate, findSlate } from '../common/slate-access'
import { keepSlateReadable } from '../link-protection/live-recheck-meteor'
import { followReader } from '../common/outside-names-meteor'
import CONSTANTS from '../../imports/api/common/constants'

const undo = createPersonWorkshopUndo({
  slates: null,
  runs: SlateOperationRuns.rawCollection(),
  saveCore: slateSaveCore,
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session))),
})

const key = Match.Where((value) => typeof value === 'string' && value.length > 0 && value.length <= 128)

// The day's agent changes to the boards of a slate this person may edit: the receipts' public part only (who, what,
// when, whether taken back). Never the board kept for the undo, the token, or what the agent was asked. Someone who
// may only view or comment is sent nothing at all; outside the slate's team no person's name is sent (agentMoveShown).
Meteor.publish('agentBoardMoves', async function agentBoardMoves(shareId) {
  check(shareId, key)
  if (!this.userId) return this.ready()
  const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })
  const selector = agentMovesSelector(access)
  if (!selector) return this.ready()
  const slate = await findSlate({ shareId: access.slateBase.shareId })
  if (!slate) return this.ready()
  // it ends once they may not edit the slate any more (a viewer is sent none of it)
  await keepSlateReadable(this, slate, { inPage: true, may: canEditSlate })
  const names = await followReader(this, slate)
  const shown = (fields) => agentMoveShown(fields, { team: names.team() })
  const name = CONSTANTS.publications.slateOperationRuns
  const handle = await SlateOperationRuns.find(selector, { fields: AGENT_MOVE_FIELDS, sort: { createdAt: 1 }, limit: 200 }).observeChangesAsync({
    added: (id, fields) => this.added(name, id, shown(fields)),
    changed: (id, fields) => this.changed(name, id, shown(fields)),
    removed: (id) => this.removed(name, id),
  })
  this.onStop(() => handle.stop())
  this.ready()
  return undefined
})

Meteor.methods({
  // A person's Undo of an agent's change: only someone who may edit the slate, and only while nothing has changed on
  // the board since (a refusal says so plainly).
  async 'agentBoardMoves.undo'(shareId, receiptId) {
    check(shareId, key)
    check(receiptId, String)
    if (!this.userId) throw new Meteor.Error('unavailable', 'Sign in to change this board.')
    const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })
    if (!access?.canEdit) throw new Meteor.Error('unavailable', 'Only people who may edit this slate can undo an agent’s change.')
    try {
      return await undo({ slate: access.slateBase, userId: this.userId, receiptId })
    } catch (error) {
      if (error instanceof WorkshopOperationError) throw new Meteor.Error(error.code, error.message)
      throw error
    }
  },
})
