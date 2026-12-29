// Deleting a board from its slate, and Undo: the Meteor side (core.mjs is the rest). Everybody's page takes the board off, or
// draws it again, from the slate's live record.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Comments } from '../../imports/api/common/models'
import { BOARD_AWAY_WORDS as SAID } from '../../imports/api/common/board-away.mjs'
import { isStudentAccount, isStudentAnywhere } from '../../imports/api/common/classroom.mjs'
import { projectCan } from '../../imports/api/common/project-roles.mjs'
import { MAIN_BOARD, boardIdPattern, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { classSlates } from '../classroom/outside-search-meteor.js'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { rememberInvitedEdit } from '../methods/joined-slates'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { BoardChanges, slateSaveCore } from '../slate-save'
import { createBoardsAway, isRefusal } from './core.mjs'

export const BoardsAway = new Mongo.Collection('boardsAway')

export const boardsAway = createBoardsAway({
  rows: BoardsAway.rawCollection(),
  saveCore: slateSaveCore,
  newId: () => Random.id(),
  async standing(userId, slate) {
    const user = userId && await Meteor.users.findOneAsync({ _id: userId }, { fields: { ...VIEWER_FIELDS, classroom: 1, teams: 1 } })
    const ofClass = await classSlates.onClassSlate(slate)
    // (somebody in a class with an account of their own is a student on the class's slates only)
    const student = isStudentAccount(user) || (isStudentAnywhere(user) && (ofClass || Boolean(slate.classCopy)))
    const runs = Boolean(ofClass && user && slate.projectId && projectCan(await slateProjectRoleOf(slate, user, { inPage: true, publicView: false }), 'removeOthersSlates'))
    return { student, ofClass, runs }
  },
  // Somebody else's slate, a change somebody else made to this board that is still remembered, or a comment of theirs on its cards.
  async othersIn({ slate, board, userId, notes }) {
    if (slate.userId !== userId) return true
    const onBoard = { items: { $elemMatch: { board: board.id === MAIN_BOARD ? { $exists: false } : board.id } } }
    return Boolean(await BoardChanges.rawCollection().findOne({ slateId: slate._id, 'by.userId': { $nin: [userId, null] }, ...onBoard }, { projection: { _id: 1 } }) ||
      (notes.length && await Comments.rawCollection().findOne({ slateId: slate._id, nodeId: { $in: notes }, createdByUserId: { $nin: [userId, null] } }, { projection: { _id: 1 } })))
  },
})

// The slate at an address, for somebody whose page may change it.
async function resolve(shareId, userId) {
  const access = userId && typeof shareId === 'string' && /^[A-Za-z0-9]{1,40}$/.test(shareId) ? await resolvePresentationSlate(shareId, userId, true, null, { inPage: true }) : null
  if (!access?.canEdit) throw new Meteor.Error('unavailable', SAID.view)
  return access.slateBase
}
const conditionsOf = (slate, userId) => ({ userId: slate.userId ?? null, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, userId) })
const told = (error) => {
  if (isRefusal(error)) return new Meteor.Error(error.code, error.reason)
  if (error?.code === 'save_refused' || error?.code === 'slate_changed') return new Meteor.Error('stale', SAID.failed)
  return error
}
// What the page needs to go on with the slate as it is now.
async function after(shareId, userId) {
  const slate = await resolve(shareId, userId)
  return { nativeConversationRevision: slate.nativeConversationRevision ?? 0, name: slate.options?.name ?? null, origin: slate.options?.workshopOrigin ?? null, boardIds: slateBoards(slate).map(({ id }) => id) }
}

Meteor.methods({
  // Which boards this person may delete: { [boardId]: null, or the one sentence why not }.
  async 'boards.mayDelete'(shareId) {
    return boardsAway.whichMay(await resolve(shareId, this.userId), this.userId)
  },
  // sure: they were asked (others worked on it) and said yes. → { asks: { title, cards } } | { id, boardId, title, ...after }
  async 'boards.delete'(shareId, boardId, sure = false) {
    if (typeof boardId !== 'string' || !boardIdPattern.test(boardId) || typeof sure !== 'boolean') throw new Meteor.Error('invalid', SAID.failed)
    const slate = await resolve(shareId, this.userId)
    try {
      const out = await boardsAway.take({ slate, boardId, sure, actor: { kind: 'person', userId: this.userId }, conditions: conditionsOf(slate, this.userId) })
      if (out.asks) return out
      await rememberInvitedEdit(this.userId, slate, shareId)
      return { ...out, ...await after(shareId, this.userId) }
    } catch (error) { throw told(error) }
  },
  // Undo of it, for whoever deleted it. → { boardId, title, ...after }
  async 'boards.putBack'(shareId, id) {
    if (typeof id !== 'string' || id.length > 40) throw new Meteor.Error('late', SAID.late)
    const slate = await resolve(shareId, this.userId)
    try {
      const out = await boardsAway.back({ slate, id, actor: { kind: 'person', userId: this.userId }, conditions: conditionsOf(slate, this.userId) })
      return { ...out, ...await after(shareId, this.userId) }
    } catch (error) { throw told(error) }
  },
})
