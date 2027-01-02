import { readStoredWorkshop, storedWorkshopLimit } from '../../imports/api/common/legacy-workshop-entry.mjs'
import { slateAdmin } from '../common/slate-access'
import { readAll, readOne } from '../common/known-read'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { commandLiveSession, visibleLiveSession } from './live-presentation.mjs'
import { Meteor } from 'meteor/meteor'
import { rememberJoinedSlate, rememberInvitedEdit } from './joined-slates'
import { getSlatesForUser, slateOpenStores } from './slates'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { isLinkUnlocked } from '../link-protection/meteor'
import { apart } from '../blocks/meteor'
import { guardedRole } from '../link-protection/guard.mjs'
import { createGuestAccount, guestLoginToken } from '../common/accounts'
import { takeLinkGuest } from '../common/link-guests-meteor'
import { canEditNativeSlate, sharedSaveConditions } from './native-slate-save.mjs'
import { projectAccess, slateInArchive, slateProjectRoleOf } from '../projects/access-meteor'
import { DRIVE_FIELDS } from '../projects/project-access.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates, SlateAccess, Permissions, GuestViews, Projects, ProjectAccess } from '../../imports/api/common/models'
import { deletedSlates } from '../deleted-slates/meteor'
import { creativeSlates, nativeSlateStarters } from '../../imports/api/common/creativeSlates.mjs'
import { maxWorkshopFragmentLength } from '../../imports/api/common/portableWorkshopSlate.mjs'
import { pastedLayout } from '../pasted-layout.mjs'
import { slateSaveCore, fencedSlateSaveCore } from '../slate-save'
import { playWorkshopChanges, readWorkshopChanges, drawingAfter, tradeKey, tradesAfter, isRuleChange } from './workshop-play.mjs'
import { splitAnswerKeys } from '../../imports/api/common/learn/quiz.mjs'
import { readQuizKey, studioBoard } from 'slateboxjs/workshops/model'
import { learn } from '../learn/meteor'
import { storeTradePictures, storeWorkshopPictures } from './workshop-pictures.mjs'
import { recordedUndo, replaceWorkshop } from './workshop-replace.mjs'
import { undoWithMoves } from './board-moves.mjs'
import { reshapeBoard } from '../../imports/api/common/board-reshape.mjs'
import { rulesSetBy } from '../../imports/api/common/workshop-marks.mjs'
import { storeFile } from '../common/fileStore'
import { decksWithoutHidden } from './hidden-decks.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { MAIN_BOARD, recordsGone, boardIdPattern, boardRecordId, boardSaveWrite, boardRecords, boardsCounter, boardsCounterRecordId, slateAsBoard, slateAsCreative, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { GRANT_FIELDS, PERSON_FIELDS } from '../sharing/named-access.mjs'
import { standingIn } from '../teams/memberships.mjs'
import { ownTeam } from '../teams/own-team-meteor.js'
import { actingIn } from '../teams/own-team.mjs'
import { forgetNameShown, nameOnBoard, nameShownOnBoard } from '../roster/board-names-meteor'
import { followReading } from '../link-protection/live-recheck-meteor'
import { followSlate } from '../link-protection/slate-marks-meteor'

// The slate's picture store: the file store (the S3 bucket when one is set, else the database).
const pictureStore = () => storeFile

// An interactive slate is named and described from its model. The save core builds the search
// fields from that name and description.
function namedFrom(config, model) {
  return { name: config.name?.(model) ?? config.title, description: config.describe(model) }
}

/**
 * A new private slate for `user` holding `content` (its notes, and a board as `creative`), stored once
 * under `id` through the save core: a retried request names the same id and gets the same slate.
 * `source` is the writer the save log names. Answers the slate's share id.
 * A request retried after its slate was deleted for good (server/deleted-slates) is refused, never makes it again.
 */
export async function createWorkshopSlate(user, content, id, source = 'create') {
  if (await deletedSlates.holds({ id })) throw new Meteor.Error('save-denied', 'This slate was deleted.')
  const shareId = await Meteor.callAsync(CONSTANTS.methods.slates.generateShareId)
  const row = privateSlateDocument({ content, id, user, shareId, now: Date.now() })
  await slateSaveCore.create({ row, actor: { kind: user.isAnonymous ? 'guest' : 'person', userId: user._id }, source })
  return (await Slates.findOneAsync({ _id: id, userId: user._id }, { fields: { shareId: 1 } })).shareId
}

const unavailable = () => new Meteor.Error('unavailable', 'This slate is unavailable.')
const validKey = value => typeof value === 'string' && /^[A-Za-z0-9]{1,40}$/.test(value)
// Which of the slate's boards a save or a move is for: its first board ("main") when the page names none.
const readBoardId = value => value === undefined || value === null ? MAIN_BOARD : typeof value === 'string' && boardIdPattern.test(value) ? value : null
const edit = CONSTANTS.slateAccessPermissions.edit.id

// projectKey, inPage: how the person came (resolvePresentationSlate, below)
const mayEdit = async (user, accessLevel, slate, shareId, { projectKey: key, inPage }) => Boolean(user && accessLevel === edit && await canEditNativeSlate({
  access: SlateAccess.rawCollection(),
  // a team admin's right on the slate, the one way every door works it out (roster/staff-reach.mjs)
  slateAdmin,
  projectRoleOf: slateProjectRoleOf,
  inArchive: slateInArchive,
  isLinkUnlocked,
  apart,
}, user, slate, undefined, shareId, { projectKey: key, inPage }))

// The team of the project a slate is in, else the slate's own.
async function teamOfSlate(shareId) {
  const slate = await Slates.findOneAsync({ shareId }, { fields: { orgId: 1, projectId: 1 } })
  const drive = slate?.projectId ? await projectAccess.driveOf(slate.projectId) : null
  return drive?.orgId || slate?.orgId || null
}

/**
 * Whether resolvePresentationSlate opens the slate for a person, without the slate's notes: for what is open and asks again
 * (link-protection/live-recheck-meteor.js), asked as the person came (projectKey, inPage: resolvePresentationSlate). → { opens }
 */
export async function presentationRights(shareId, userId, { projectKey = null, inPage = false } = {}) {
  const user = userId ? await readOne(Meteor.users, { _id: userId }, { ...PERSON_FIELDS, isMasterUser: 1 }) : null
  const opened = await openSlateRole({
    ...slateOpenStores,
    findSlate: query => readOne(Slates, query, { userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 }),
    findGrant: query => readOne(SlateAccess, query),
    listGrants: query => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 }),
  }, shareId, user, { projectKey, inPage })
  return { opens: Boolean(opened?.slate && opened.accessLevel) }
}

// projectKey: a drive link's key the canvas was opened with (?p=<key>): a slate of a project shared by its
// link opens for the link's holder at the link's role (server/common/slate-open-role.mjs). inPage: a person's own page
// asks, so the link they came by before counts too (projects/arrivals.mjs).
// inItsTeam: work that goes on by itself (a recipe's run): the person in the slate's own team while they are in it, whichever
// of their teams they have open.
export async function resolvePresentationSlate(shareId, userId, includeNative = true, projectKey = null, { inPage = false, inItsTeam = false } = {}) {
  const person = userId && await Meteor.users.findOneAsync(userId, { fields: { ...PERSON_FIELDS, isMasterUser: 1 } })
  // a token's call: the person in the token's team, and nothing of another of theirs (teams/own-team.mjs)
  const team = person ? ownTeam.runningTeam(userId) : undefined
  const user = team !== undefined ? actingIn(person, team) : person && inItsTeam ? standingIn(person, await teamOfSlate(shareId)) : person
  if (person && !user) return null
  const key = typeof projectKey === 'string' && projectKey.length <= 128 ? projectKey : null
  const access = await getSlatesForUser({ shareId, ...(key && { projectKey: key }) }, user, { inPage })
  if (!access?.slateBase || (!includeNative && !access.slateBase.creative) || !access.accessLevel) return null
  if (team !== undefined) {
    const place = await ownTeam.place(access.slateBase, userId, team, person)
    if (place === 'public') return resolvePresentationSlate(shareId, null, includeNative, projectKey, { inPage })
    if (place !== 'own') return null
  }
  const canEdit = await mayEdit(user, access.accessLevel, access.slateBase, shareId, { projectKey: key, inPage })
  let canJoin = false
  if (!userId && access.accessLevel === edit) {
    const board = access.slateBase
    const type = board.options.isPublic ? 'public' : board.options.isUnlisted ? 'unlisted' : null
    if (type) {
      // Offer a guest session only for the edit link the owner actually shared.
      // A link with an end date offers it until that date (guardedRole, server/link-protection).
      const link = await SlateAccess.findOneAsync({ slateId: board._id, accessKey: shareId, type, userId: null },
        { fields: { _id: 1, userId: 1, slateAccessPermissionId: 1, guard: 1 } })
      canJoin = Boolean(link && guardedRole(link, { now: Date.now() }) === edit)
    }
  }
  return { ...access, canEdit, canJoin }
}

export const resolveCreativeSlate = (shareId, userId, { inPage = false } = {}) => resolvePresentationSlate(shareId, userId, false, null, { inPage })

// Led from the slate's page: an edit link of the slate's project lets them lead, as an edit link of the slate does.
const liveSession = (principal, shareId, command, args) => commandLiveSession({
  boards: Slates.rawCollection(), resolve: (id, userId) => resolvePresentationSlate(id, userId, true, null, { inPage: true }), fail: (code, message) => new Meteor.Error(code, message),
}, principal, shareId, command, args)

Meteor.methods({
  // Presenting to everyone on a slate: the presenter's deck, and the step everyone is on.
  'creativeSlates.startPresentation'(shareId, deck) {
    return liveSession(this.userId, shareId, 'start', { deck })
  },
  'creativeSlates.movePresentation'(shareId, sessionId, controlKey, revision, step) {
    return liveSession(this.userId, shareId, 'move', { sessionId, controlKey, revision, step })
  },
  'creativeSlates.endPresentation'(shareId, sessionId, controlKey, revision) {
    return liveSession(this.userId, shareId, 'end', { sessionId, controlKey, revision })
  },
  async 'creativeSlates.createGuest'(shareId) {
    const admission = this.connection?.slateboxGuestAdmission
    if (this.userId || !validKey(shareId) || !admission) throw unavailable()
    const access = await resolveCreativeSlate(shareId, null)
    if (!access?.canJoin || access.slateBase._id !== admission.slateId) throw unavailable()
    const receipt = await GuestViews.findOneAsync({
      slateId: admission.slateId, guestCollaboratorId: admission.visitor,
      userId: null, actualGuest: true, joinedUserId: null,
      $expr: { $gt: [{ $ifNull: ['$passStartedAt', '$timestamp'] }, Date.now() - 86400000] },
    }, { fields: { _id: 1 } })
    if (!receipt) throw unavailable()
    // counted with the other guests who start from a link (link-guests.mjs)
    await takeLinkGuest(this.connection)
    const { userId: guestId, email } = await createGuestAccount()
    const guest = { _id: guestId }
    // Only the guest generated in this verified Join inherits this admission.
    const linked = await GuestViews.updateAsync(
      { _id: receipt._id, joinedUserId: null },
      { $set: { joinedUserId: guest._id } }
    )
    if (!linked) {
      await Meteor.users.removeAsync({ _id: guest._id, isAnonymous: true })
      throw unavailable()
    }
    // Admission already succeeded. A history write must never strand the new account.
    await rememberJoinedSlate(guest._id, admission.slateId, shareId).catch(() =>
      console.warn('Could not remember the joined slate for the new guest.'))
    return { email, token: await guestLoginToken(guest._id) }
  },

  async 'creativeSlates.create'(kind, query, requestId) {
    const user = await Meteor.userAsync()
    const config = creativeSlates.get(kind)
    const starter = nativeSlateStarters.get(kind)
    const localWorkshop = kind === 'workshop' && typeof query === 'string' && query.startsWith('draft:')
    const maxLength = localWorkshop ? storedWorkshopLimit + 6 : starter?.maxLength ?? (kind === 'workshop' ? maxWorkshopFragmentLength : 1024)
    if (!user || !(config || starter) || typeof query !== 'string' || query.length > maxLength || typeof requestId !== 'string' || !/^[a-zA-Z0-9]{17}$/.test(requestId)) throw unavailable()
    let content = starter?.source
    if (starter?.readFragment) {
      try { content = await starter.readFragment(query, { layOut: pastedLayout((await import('../actions/mount')).deps.layOutDiagram, user._id) }) }
      catch (error) { throw new Meteor.Error('invalid-model', error.code?.startsWith?.('diagram-') ? error.message : 'This slate link contains invalid notes.') }
    }
    if (config) {
      let model
      if (localWorkshop) {
        try { model = config.normalize({kind,version:1,workshop:readStoredWorkshop(query)}) }
        catch { throw new Meteor.Error('invalid-model','This workshop draft could not be opened.') }
      } else {
        try { model = config.initial(kind === 'workshop' ? query : new URLSearchParams(query)) }
        catch { throw new Meteor.Error('invalid-model', 'This workshop link contains an invalid model.') }
      }
      if (model?.kind !== kind) throw unavailable()
      if (localWorkshop) model = { ...model, workshop: rulesSetBy(model.workshop, await nameOnBoard(user._id, { userId: user._id, orgId: user.orgId })) }
      // a new board of the person's own (Workshop.look)
      if (model.workshop) model = { ...model, workshop: studioBoard(model.workshop) }
      content = { options: namedFrom(config, model), nodes: [], creative: { model, revision: 0 } }
    }
    return createWorkshopSlate(user, content, 'creative-' + user._id + '-' + requestId)
  },

  // `boardId`: which board of the slate (its first, "main", when not given); `revision` is that board's own.
  // `how` ({ undo: true }): the page takes back (or makes again) a step of this person's own; the server's record says whether.
  // ({ waited: ms }): it waited so long for a connection.
  async 'creativeSlates.save'(shareId, revision, draft, boardId, how) {
    const board = readBoardId(boardId)
    if (!this.userId || !validKey(shareId) || !Number.isSafeInteger(revision) || revision < 0 || !board) throw unavailable()
    const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })
    if (!access?.canEdit) throw unavailable()
    // The slate as this board sees it: creative is the board's own record. Another creative kind (a moon
    // gallery, a listening room…) is the slate's one record (slateAsCreative), never a board.
    const slate = slateAsCreative(access.slateBase, board)
    if (!slate) throw unavailable()
    const config = creativeSlates.get(slate.creative.model.kind)
    if (!config || draft?.kind !== config.kind) throw unavailable()
    let model
    try { model = config.normalize(draft) }
    catch { throw new Meteor.Error('invalid-model', 'That change could not be saved.') }
    if (model?.kind !== config.kind) throw new Meteor.Error('invalid-model', 'That change could not be saved.')
    // A workshop keeps its kind and what its kind keeps, whole saves included. A launch plan, pipeline
    // or budget takes a whole board only as the Undo recorded for this person's last change, or as
    // the edits it amounts to, made here by its rules (workshop-replace.mjs). A picture held in the
    // page is stored with the slate's pictures first.
    let undo = null
    if (model.kind === 'workshop') {
      const before = slate.creative.model?.workshop
      if (!before) throw unavailable()
      try { model = { ...model, workshop: await storeWorkshopPictures(model.workshop, { slateId: shareId, store: pictureStore() }) } } catch (error) {
        throw new Meteor.Error('refused', error?.refused?.reason ?? 'That change could not be saved.', { laneId: error?.refused?.laneId ?? null })
      }
      let replaced
      // Who changes a rule, as the rule's audit line says it (the server stamps it, never the page).
      const actor = { by: await nameOnBoard(this.userId, access.slateBase) }
      try { replaced = replaceWorkshop(before, model.workshop, { undo: slate.creative.undo ?? null, revision, current: slate.creative.revision, userId: this.userId, actor, undoing: how?.undo === true }) }
      catch { throw new Meteor.Error('invalid-model', 'That change could not be saved.') }
      // Made on an older revision: a teammate's change came first (before anything else is said of it).
      if (replaced.stale) throw stale()
      if (replaced.refused) {
        const { reason, laneId, limits } = replaced.refused
        throw new Meteor.Error('refused', reason, { revision: slate.creative.revision, model: slate.creative.model, ...(laneId && { laneId }), ...(limits && { limits }) })
      }
      model = { ...model, workshop: replaced.workshop }
      // An Undo of a reshape (another structure or kind, creativeSlates.reshape) records the reshaped board in turn, so Redo
      // puts it back the same way: a whole save could not make it (the board keeps its kind and its lanes otherwise).
      undo = replaced.undone ? (reshapedBetween(before, replaced.workshop) ? { revision: revision + 1, by: this.userId, workshop: before } : null)
        : recordedUndo(before, revision + 1, this.userId)
    }
    if (!await storeModel(slate, config, model, revision, this.userId, null, null, undo, access.slateBase, how?.undo === true, waitedOf(how))) throw stale()
    await rememberInvitedEdit(this.userId, slate, shareId)
    return revision + 1
  },

  // The board reshaped in place, kept from its chat's preview (reshapeSave).
  'creativeSlates.reshape'(shareId, revision, input, boardId, how) {
    return reshapeSave({ userId: this.userId, shareId, boardId, revision, input, inPage: true, late: waitedOf(how) })
  },

  // A workshop played on its canvas: moves and renames, made here on the workshop as it stands
  // (server/methods/workshop-play.mjs). A note and a card trading places changes the slate's
  // drawing too, and both halves are saved in the same write: a page closed or reloaded the
  // moment after the trade keeps the note or the card, never both and never neither. Answers
  // with the saved model, its revision, and the model it replaced (what "Undo last change" puts
  // back). A refusal names the change refused (`at`), and `taken` when someone else made that
  // same trade first.
  // `boardId`: which board of the slate (its first, "main", when not given).
  // `how`: { waited: ms } of changes that waited for a connection before they were sent.
  async 'creativeSlates.play'(shareId, input, boardId, how) {
    const boardKey = readBoardId(boardId)
    if (!this.userId || !validKey(shareId) || !boardKey) throw unavailable()
    const invalid = () => new Meteor.Error('invalid-model', 'That change could not be saved.')
    let changes
    try { changes = readWorkshopChanges(input) } catch { throw invalid() }
    // A rule control's (or the board chat's) answer rule may carry a knowledge check's answers: they go to the key
    // store, never on the board (server/learn).
    let answerKeys = {}
    changes = changes.map(change => {
      if (!change.edits) return change
      const { edits, keys } = splitAnswerKeys(change.edits)
      answerKeys = { ...answerKeys, ...keys }
      return { ...change, edits }
    })
    // A picture held in the page goes with its card: it is stored with the slate's pictures first.
    try { changes = await storeTradePictures(changes, { slateId: shareId, store: pictureStore() }) } catch (error) {
      if (error?.refused) throw new Meteor.Error('refused', error.refused.reason, { laneId: error.refused.laneId ?? null, at: error.at })
      throw invalid()
    }
    const config = creativeSlates.get('workshop')
    // Someone else's save can land between reading the workshop and writing it. Then the changes
    // are made again on what they saved.
    for (let attempt = 0; attempt < 5; attempt++) {
      const access = await resolveCreativeSlate(shareId, this.userId, { inPage: true })
      if (!access?.canEdit) throw unavailable()
      const slate = slateAsBoard(access.slateBase, boardKey)
      if (!slate) throw unavailable()
      const before = slate.creative.model
      if (before?.kind !== config.kind) throw unavailable()
      const revision = slate.creative.revision
      // The revision a trade is recorded at: the slate's counter for all its boards (slate-boards.mjs).
      const counter = boardsCounter(access.slateBase)
      // The drawing as saved now, for a request that trades notes and cards.
      const drawn = changes.some(change => change.noteToCard || change.cardToNote)
        ? await Slates.findOneAsync({ _id: slate._id }, { fields: { nodes: 1, lastSaved: 1 } }) : null
      const noteIds = drawn ? (drawn.nodes ?? []).map(node => node?.options?.id).filter(id => typeof id === 'string') : undefined
      let played
      // Who moves a card anyway, as the card says it (the server stamps it, never the page); a rule control's
      // change is stamped with who set it too (its audit line says 'canvas').
      const actor = changes.some(change => change.override || isRuleChange(change)) ? { by: await nameOnBoard(this.userId, access.slateBase) } : null
      try { played = playWorkshopChanges(before.workshop, changes, noteIds, slate.creative.trades, actor) } catch { throw invalid() }
      if (played.refused) {
        throw new Meteor.Error('refused', played.refused.reason, { laneId: played.refused.laneId, revision, model: before, at: played.at, ...(played.taken ? { taken: true } : {}),
          ...(played.refused.overridable && { overridable: true }),
          ...(played.refused.limits && { limits: played.refused.limits }) })
      }
      let model
      try { model = config.normalize({ kind: config.kind, version: 1, workshop: played.workshop }) } catch { throw invalid() }
      let keys = null
      if (Object.keys(answerKeys).length) {
        try { keys = readQuizKey(played.workshop, answerKeys) } catch (error) { throw new Meteor.Error('refused', String(error?.message || 'That answer does not fit its question.').slice(0, 300), { revision }) }
      }
      const nodes = drawn ? drawingAfter(drawn.nodes, played.drawing) : null
      const drawing = nodes && JSON.stringify(nodes) !== JSON.stringify(drawn.nodes ?? []) ? { nodes, lastSaved: drawn.lastSaved ?? null } : null
      // Answers alone (the board's rule already reads as it should): they are kept, and the board stays as it is.
      if (keys && !drawing && JSON.stringify(model.workshop) === JSON.stringify(before.workshop)) await learn.keys.set(slate._id, boardKey, keys, { by: this.userId })
      if (!drawing && JSON.stringify(model.workshop) === JSON.stringify(before.workshop)) return { revision, through: counter, model: before, previous: null, trades: slate.creative.trades ?? {}, ...(played.warnings?.length && { warnings: played.warnings }) }
      // The trades are recorded in the same write, with the revision they make: every screen, and
      // the room through the next to load the slate, follow this record (see tradesAfter).
      const traded = drawn ? played.drawing : { remove: [], add: [] }
      const trades = tradesAfter(slate.creative.trades, traded, counter + 1)
      const recorded = Object.fromEntries([...traded.remove, ...traded.add.map(note => note.options.id)].map(id => [tradeKey(id), trades[tradeKey(id)]]))
      // What "Undo last change" may put back on a launch plan, pipeline or budget: this board, for this
      // person, while nothing has changed since. A trade of a note and a card is undone on the canvas.
      const undo = drawing ? null : recordedUndo(before.workshop, revision + 1, this.userId)
      if (await storeModel(slate, config, model, revision, this.userId, drawing, recorded, undo, access.slateBase, false, waitedOf(how))) {
        if (keys) await learn.keys.set(slate._id, boardKey, keys, { by: this.userId })
        await rememberInvitedEdit(this.userId, slate, shareId)
        // A warn rule let a card land: its sentence, for the board and the chat to say.
        return { revision: revision + 1, through: counter + 1, model, previous: before, trades, ...(played.warnings?.length && { warnings: played.warnings }) }
      }
    }
    throw stale()
  },
})

// what the board's history keeps of a save that waited for a connection (server/board-changes)
const waitedOf = how => (Number.isFinite(how?.waited) ? { waited: how.waited } : null)

const stale = () => new Meteor.Error('stale', 'A teammate changed this slate. Try your change on the latest version.')

// Two boards of different structure: another kind, or other lanes (a reshape and its Undo).
const reshapedBetween = (a, b) => (a?.kind ?? null) !== (b?.kind ?? null) || (a?.lanes ?? []).map(lane => lane.id).join() !== (b?.lanes ?? []).map(lane => lane.id).join()

/**
 * A board reshaped in place (board-reshape.mjs): the board's chat proposed new columns for THIS board with every card
 * moved into them, and the person kept it (an agent's reshape is slates.applyOperations reshape_workshop, and smartComponents.refine). It is made
 * again here from what was asked (`input`: { spec, commands }) on the board as stored, so the page never sends a board:
 * every card is kept, and the rules of the columns that stay hold. Another structure or kind is not a change a whole save
 * makes, so it is stored as it is, with the board before it recorded as this person's Undo (and Redo: see save). The
 * notes beside it stay as they are. → { revision, model, said }
 */
export async function reshapeSave({ userId, shareId, boardId, revision, input, inPage = false, late = null }) {
  const boardKey = readBoardId(boardId)
  if (!userId || !validKey(shareId) || !Number.isSafeInteger(revision) || revision < 0 || !boardKey) throw unavailable()
  const commands = input?.commands ?? []
  if (!input || typeof input !== 'object' || !input.spec || !Array.isArray(commands) || commands.length > 12 ||
      commands.some(command => typeof command !== 'string' || !command.trim() || command.length > 1000)) throw new Meteor.Error('invalid-model', 'That change could not be saved.')
  const access = await resolveCreativeSlate(shareId, userId, { inPage })
  if (!access?.canEdit) throw unavailable()
  const slate = slateAsBoard(access.slateBase, boardKey)
  if (!slate || slate.creative?.model?.kind !== 'workshop') throw unavailable()
  if (slate.creative.revision !== revision) throw stale()
  const before = slate.creative.model.workshop
  const by = await nameOnBoard(userId, access.slateBase)
  let made
  try { made = reshapeBoard(before, input.spec, commands, { by }) } catch (error) {
    throw new Meteor.Error('refused', String(error?.message || 'That change could not be saved.').slice(0, 300))
  }
  const config = creativeSlates.get('workshop')
  let model
  try { model = config.normalize({ kind: 'workshop', version: 1, workshop: made.workshop }) } catch { throw new Meteor.Error('invalid-model', 'That change could not be saved.') }
  const undo = { revision: revision + 1, by: userId, workshop: before }
  if (!await storeModel(slate, config, model, revision, userId, null, null, undo, access.slateBase, false, late)) throw stale()
  await rememberInvitedEdit(userId, slate, shareId)
  return { revision: revision + 1, model, said: made.said }
}

// Store a model on the revision it was made on, through the save core. False when the slate has
// moved on, or the person's access has changed since it was read. `slate` is the slate as the board
// sees it (slateAsBoard: creative is the board's record, `boardId` which board); `stored` the slate as
// stored. `drawing`: the slate's notes to save with it, read when the drawing was last saved; false as
// well when the drawing has been saved since. `trades`: the note and card trades this write makes, by
// note id (see tradesAfter). `undo`: the Undo this change records (workshop-replace.mjs), or null for none.
// `undoing`: the change is itself an undo or a redo (board-moves.mjs).
// On a slate of many boards the slate's counter for all of them goes up in the same write (slate-boards.mjs).
async function storeModel(slate, config, model, revision, userId, drawing = null, trades = null, undo = null, stored = slate, undoing = false, made = null) {
  const moved = model.kind === 'workshop' ? undoWithMoves(undo, slate.creative.undo?.moves, slate.creative.model?.workshop, model.workshop, userId, undoing) : undo
  const write = boardSaveWrite(slate, stored, { model, revision, drawing, trades, undo: moved })
  const conditions = { ...write.conditions, ...sharedSaveConditions(slate, userId) }
  // The first board names its slate (a slate of one board); a further board never renames it.
  const names = (slate.boardId ?? MAIN_BOARD) === MAIN_BOARD && !slate.nativeCanvasDrawing && config.name
  const set = { ...write.set, ...(names && Object.fromEntries(Object.entries(namedFrom(config, model)).map(([key, value]) => ['options.' + key, value]))) }
  try {
    const account = await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } })
    await fencedSlateSaveCore.save({ slateId: slate._id, actor: { kind: account?.isAnonymous ? 'guest' : 'person', userId }, source: 'workshop', conditions,
      build: () => ({ set, inc: write.inc, ...(made && { made }) }) })
    return true
  } catch (error) {
    if (error?.code === 'save_refused') return false
    throw error
  }
}

export { boardRecordId, boardsCounterRecordId }

const keptDrawing = ({ lastNativeCanvasProposal: last, nativeConversationRevision: now }) =>
  (Number.isInteger(last?.at) && last.at === now && Array.isArray(last.revisions) ? { at: last.at, revisions: last.revisions } : null)

// What made a slate's live state answer "unavailable" other than the rule: its message alone, never the key or the slate.
const feedStopped = (error) => console.error(`slate state feed stopped: ${error?.message ?? error}`)
async function publishPresentationState(shareId, native, opts = null) {
  const collection = native ? 'nativePresentationStates' : 'creativeSlateStates'
  const projectKey = typeof opts?.projectKey === 'string' ? opts.projectKey : null
  const resolve = async () => {
    // Every slate drawn on the canvas, a workshop slate included, can be presented live.
    return resolvePresentationSlate(shareId, this.userId, native, projectKey)
  }
  if (!validKey(shareId)) { this.ready(); return }
  const userId = this.userId
  // Read using the caller's native access rules, including access keys and unlisted links.
  const initial = await resolve()
  if (!initial) { this.ready(); return }
  const id = initial.slateBase._id
  let stopped = false, initialized = false, running = false, sequence = 0
  // What each record last said (by its id): a board's record is sent again only when it changed, so
  // a card moved on one board resends that board alone.
  const shown = new Map()
  const handles = []
  let expiryTimer
  // (the name a board keeps of them goes with it: board-names.mjs)
  const personChanged = () => { if (userId) forgetNameShown(userId); return refresh() }
  this.onStop(() => { stopped = true; clearTimeout(expiryTimer); handles.forEach(handle => handle.stop()) })
  const show = (records) => {
    for (const [id, fields] of records) {
      const said = JSON.stringify(fields)
      if (shown.get(id) === said) continue
      if (shown.has(id)) this.changed(collection, id, fields)
      else this.added(collection, id, fields)
      shown.set(id, said)
    }
    for (const id of recordsGone(shown.keys(), new Set(records.map(([id]) => id)), shareId)) { this.removed(collection, id); shown.delete(id) }
  }
  const refresh = async () => {
    sequence++
    if (!initialized || running || stopped) return
    running = true
    try {
      while (!stopped) {
        const pass = sequence
        const state = await resolve()
        // (a quiz: as everybody starts it, never with the chips where its author left them)
        if (state && !state.canEdit) state.slateBase = await checkCopies.start(state.slateBase)
        // the name a board keeps of this person here: their page draws a move anyway before the server has stored it
        const nameHere = !native && userId && state?.canEdit ? await nameShownOnBoard(userId, state.slateBase) : null
        if (stopped) return
        if (pass !== sequence) continue
        clearTimeout(expiryTimer)
        if (state) {
          const live = native ? visibleLiveSession(state.slateBase) : null
          if (live) expiryTimer = setTimeout(refresh, Math.max(1, live.expiresAt - Date.now()))
          // The live presentation goes to everyone who may read the slate. Its deck is a field of
          // its own: it is the same for the whole session, so it is sent once, not with every step.
          const { deck: given, ...livePresentation } = live ?? {}
          // whoever only follows gets it without the lines that give away a note its board hides now (hidden-decks.mjs)
          const [deck] = given && !state.canEdit ? decksWithoutHidden([given], state.slateBase) : [given]
          const boards = slateBoards(state.slateBase)
          show(native ? [[shareId, {
            livePresentation: live ? livePresentation : null,
            liveDeck: live ? { sessionId: live.sessionId, ...deck } : null,
            canEdit: state.canEdit,
            nativeConversationRevision: state.slateBase.nativeConversationRevision ?? 0,
            // The newest Keep in Ask Slatebox, when it only drew notes: open pages draw them as runs and are then up to
            // date (api/client/keptElsewhere.mjs).
            kept: keptDrawing(state.slateBase),
            // A board added to the slate (from the chat, the library or an agent): open pages draw it
            // where it was placed, live, with no reload.
            holdsBoard: state.slateBase.creative?.model?.kind === 'workshop',
            workshopOrigin: state.slateBase.creative && Number.isFinite(state.slateBase.options?.workshopOrigin?.x) && Number.isFinite(state.slateBase.options?.workshopOrigin?.y)
              ? { x: state.slateBase.options.workshopOrigin.x, y: state.slateBase.options.workshopOrigin.y } : null,
            // Every board on the slate, by id, where it sits.
            boards: boards.map(board => ({ id: board.id, origin: board.origin })),
          }]] : boardRecords({ ...state, nameHere }, shareId))
        } else show([])
        this.ready()
        break
      }
    } catch (error) { if (!stopped) { feedStopped(error); this.error(unavailable()) } }
    finally { running = false }
  }
  // A native slate's state moves with its live session, its conversation, and a board added to it (or moved).
  // sharingRevision marks what may change who sees it (its project, a class, a grant), projectId where it is.
  const fields = [...(native ? ['livePresentation', 'nativeConversationRevision', 'creative.model.kind', 'options.workshopOrigin', 'boardSeq']
    : ['creative', 'boards', 'boardsRevision', 'options.workshopOrigin']), 'userId', 'orgId', 'projectId', 'sharingRevision', 'options.isPrivate', 'options.isUnlisted', 'options.isPublic']
  const cursors = [
    SlateAccess.find({ slateId: id }, { fields: { userId: 1, type: 1, accessKey: 1, slateAccessPermissionId: 1, guard: 1, endedAt: 1 } })]
  if (userId) cursors.push(Meteor.users.find(userId, { fields: { ...PERSON_FIELDS, isMasterUser: 1 } }), Permissions.find({ userId }, { fields: { claimId: 1 } }))
  // Opened by a project's link: the rule is asked again whenever what it reads of the project, or the project's sharing, changes,
  // so a link switched off or a project no longer shared ends what this page reads. A slate moved to another project or out of
  // one is asked again at once, and so is a link or team change of the project it is in now: each counts up the slate's own
  // sharingRevision. What does not (the new project's owner, roster or archive) is noticed at the slate's or the talk's next change.
  const driveId = projectKey && initial.slateBase.projectId ? (await projectAccess.driveOf(initial.slateBase.projectId).catch(() => null))?._id : null
  if (driveId) {
    cursors.push(Projects.find({ _id: driveId }, { fields: DRIVE_FIELDS }), ProjectAccess.find({ projectId: driveId }, { fields: { kind: 1, role: 1, userId: 1, orgId: 1, accessKey: 1 } }))
  }
  try {
    for (const cursor of cursors) {
      if (stopped) return
      const handle = await cursor.observeChangesAsync({ added: personChanged, changed: personChanged, removed: personChanged })
      if (stopped) { await handle.stop(); return }
      handles.push(handle)
    }
    // (a link's end date, and a link its recipe opened, mark nothing on the slate when they end)
    const reading = followReading(this, initial.slateBase, refresh, { projectKey })
    const slate = await followSlate(initial.slateBase, fields, async () => { await refresh(); if (shown.size) reading.again() }, { userId, every: () => shown.size > 0 && !reading.open() })
    if (stopped) { slate.stop(); return }
    handles.push(slate)
    reading.again()
    initialized = true
    await refresh()
  } catch (error) { if (!stopped) { feedStopped(error); this.error(unavailable()) } }
}

// opts.projectKey: the drive link the canvas was opened with (?p=<key>), so a project link's holder reads its boards
Meteor.publish('creativeSlates.state', function (shareId, opts) { return publishPresentationState.call(this, shareId, false, opts) })
// opts.projectKey the same: a project link's holder follows a live talk on the slate by the rule that opens it
Meteor.publish('slates.presentationState', function (shareId, opts) { return publishPresentationState.call(this, shareId, true, opts) })
