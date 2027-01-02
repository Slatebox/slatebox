/* eslint-disable no-restricted-syntax */
/* eslint-disable no-await-in-loop */
/* eslint-disable no-underscore-dangle */
// methods
import { staffReach } from '../roster/staff-reach-meteor'
import { canEditSlate, canReadComments, slateAdmin } from '../common/slate-access'
import { sameTime } from '../actions/same-time.mjs'
import { Random } from 'meteor/random'
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { SVGPathData } from 'svg-pathdata'

import slateFilter from '../../imports/api/common/slateFilter'
import rawMongoSearch from '../common/rawMongoSearch'
import { slateWithoutServerFields } from '../../imports/api/common/presentation-private.mjs'

import {
  Slates,
  SlateAccess,
  GuestViews,
  SlateSnapshots,
} from '../../imports/api/common/models'
import { readCreativeState } from '../../imports/api/common/creativeSlates.mjs'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { onlyKnown } from '../common/known-answer.mjs'
import { readAll, readOne } from '../common/known-read'
import { rememberInvitedEdit } from './joined-slates'
import { guestIdOf } from '../common/guest-id.mjs'
import { recordNativeGuestEdit } from './kept-native-slate'
import { canEditNativeSlate, projection as savedBy, saveNativeSlate } from './native-slate-save.mjs'
import { slateSaveCore } from '../slate-save'
import { replacedValues } from '../replaced-values-meteor'
import { readableVersions, restoredVersions, slateVersions, toldOfEmptied } from '../slate-versions/meteor'
import { putBackBy, restoredBetween } from '../slate-versions/restored.mjs'
import { restoreOf } from '../../imports/api/common/slate-save-patch.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { classCopyMark, classSlate, markClassCopy, outsideSearchOffered, pictureSearchOffered } from '../classroom/outside-search-meteor.js'
import { asksQuestions } from '../../imports/api/common/learn/check-taking.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { pictureSwitches } from '../pictures/choice.mjs'
import { proNeededHere } from '../metering/context.mjs'
import { createNotesArrive } from '../classroom/notes-arrive.mjs'
import { outsideAppsOffered } from '../classroom/outside-apps-meteor.js'
import { boardEmbed } from '../../imports/api/common/slate-embed.mjs'
import { BEFORE, VERSION_LIMITS, versionsOf } from '../slate-versions/core.mjs'
import { emptyOver, keepVersion } from '../slate-versions/keep.mjs'
import { openAnswerFor } from '../../imports/api/common/makers-words.mjs'
import { withoutAnswers } from '../slate-versions/erased.mjs'
import { cardIds } from '../../imports/api/common/notes-back.mjs'
import { hasWorkshop } from '../../imports/api/common/workshop-notes.mjs'
import { audit, withAuditContext } from '../audit/recorder.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../api-token-core.mjs'
import { removeSlates } from './slates-remove.mjs'
import { projectAccess, slateInArchive, slateLinkRoleOf, slateProjectRoleOf } from '../projects/access-meteor'
import { checkPlacement } from '../projects/place.mjs'
import { slateSort, slatesByOwnerName } from '../projects/core.mjs'
import { looksAfter } from '../slate-versions/looks-after.mjs'
import { withAuthorNames } from '../common/slate-authors.mjs'
import { whoOpens } from '../sharing/who-opens-meteor'
import { createNamedOnLinks } from '../sharing/named-on-links.mjs'
import { isLinkUnlocked } from '../link-protection/meteor'
import { apart, apartFrom as blockedFrom } from '../blocks/meteor'
import { GRANT_FIELDS } from '../sharing/named-access.mjs'
import { SlateTrash, trash } from '../trash/meteor'
import { deletedSlates } from '../deleted-slates/meteor'
import { withoutHidden } from '../slates-opened/hidden.mjs'
import { hiddenIds } from '../slates-opened/meteor'
import { unsavedKeys } from '../../imports/api/common/unsaved-here.mjs'
import { openedRows } from '../slates-opened/store'
import { createShareIdGenerator, givenShareId } from './share-id.mjs'
import { rowForCard } from '../common/slate-for-reader.mjs'
import { searchForReader } from '../common/search-for-reader.mjs'
import { alsoByName } from '../common/search-by-name.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { slateKinds } from '../slate-kinds/meteor.js'
import { cleanChoice, hasChoice } from '../../imports/api/common/slate-kinds.mjs'

// Where published board pictures are served from: the instance itself when self-hosted.
export const embedViewerOrigin = () =>
  Meteor.settings.public.env === 'selfhost' ? Meteor.settings.public.baseUrl : 'https://api.slatebox.com'

// A share id (or a new slate's id, asId) nothing has: no slate, sharing link, slate in the trash (it
// may come back) or slate deleted for good (a page still open on it may save) (share-id.mjs).
const attempt = createShareIdGenerator({
  random: () => Random.hexString(10),
  async taken(shareId, asId) {
    if (await Slates.findOneAsync(asId ? { 'options.id': shareId } : { shareId }, { fields: { _id: 1 } })) return true
    if (await SlateAccess.findOneAsync({ accessKey: shareId }, { fields: { _id: 1 } })) return true
    if (await SlateTrash.findOneAsync(asId ? { _id: shareId } : { shareId }, { fields: { _id: 1 } })) return true
    return deletedSlates.holds(asId ? { id: shareId } : { shareId })
  },
})

export const generateSlateShareId = () => attempt()

// The collections the open rule reads (slate-open-role.mjs), shared with collaborators.init. The rows of who it is shared
// with are known or the read fails: the slate is not opened, and its address is not taken for one with nothing at it.
export const slateOpenStores = {
  findSlate: query => Slates.findOneAsync(query),
  findGrant: query => onlyKnown(() => readOne(SlateAccess, query)),
  listGrants: query => onlyKnown(() => readAll(SlateAccess, query, { ...GRANT_FIELDS, guard: 1 })),
  // A link with a password opens for whoever entered it (server/link-protection).
  isLinkUnlocked,
  // a team admin's right on the slate, the one way every door works it out (roster/staff-reach.mjs)
  slateAdmin,
  // A slate in a project: the project's people get its role (server/projects).
  projectRoleOf: slateProjectRoleOf,
  // last term's class: its slates open read-only for everyone (projects/project-access.mjs slateInArchive)
  inArchive: slateInArchive,
  // someone kept apart from its owner (server/blocks) opens none of their slates
  apart,
}
/** The slates shared with a person by name whose link is on, that they can open now: for their Team slates. */
export const namedOnLinks = createNamedOnLinks({ slates: Slates.rawCollection(), stores: slateOpenStores })

const text = (value) => (typeof value === 'string' && value.length > 0 && value.length <= 128 ? value : null)

const shortText = Match.Where((value) => text(value) !== null)

const method = {}

method[CONSTANTS.methods.slates.scale] = async (opts) => {
  check(opts, Match.ObjectIncluding({ path: String, width: Number, height: Number }))
  if (opts.path.length <= 200000 && opts.width && opts.height) {
    const p = new SVGPathData(opts.path).scale(opts.width, opts.height).encode()
    return p
  }
  return null
}

method[CONSTANTS.methods.slates.translate] = async (opts) => {
  check(opts, Match.ObjectIncluding({ path: String, x: Number, y: Number }))
  const user = await Meteor.userAsync()
  if (user && opts.path.length <= 200000) {
    const p = new SVGPathData(opts.path).translate(opts.x, opts.y).encode()
    return p
  }
  return null
}

// Deletes one slate the caller owns: it goes to the trash (server/trash), with its sharing, comments
// and messages waiting there, and is deleted for good after 30 days unless it is restored. The
// Slates page's Delete (below), the API's slates.delete and a project's delete all delete through here.
export async function deleteOwnedSlate(slate) {
  const row = await trash.put(slate, { by: currentUserId() })
  if (!row) return { deleted: false }
  await audit.record({
    action: 'slate.deleted',
    target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || row.name || 'Untitled slate' },
    slateId: slate.shareId || slate._id,
    ...((slate.orgId || row.orgId) && { orgId: slate.orgId || row.orgId }),
  })
  return { deleted: true }
}

// Who is deleting, when a person's call is running (the API's token, or no one for a server job).
function currentUserId() {
  try {
    return Meteor.userId() || null
  } catch {
    return null
  }
}

// The Slates page's Delete and the menus' Delete: the slates.delete action once per slate (slates-remove.mjs),
// so the web deletes by the rule every other surface deletes by. Nothing deleted is a 403, never a success.
method[CONSTANTS.methods.slates.remove] = async function removeSlatesMethod(opts) {
  if (!Array.isArray(opts?.slateIds) || !opts.slateIds.every((id) => typeof id === 'string')) throw new Meteor.Error('invalid-argument', 'Slates are named by their ids.')
  const user = this.userId ? await Meteor.users.findOneAsync(this.userId, { fields: { _id: 1, isAnonymous: 1 } }) : null
  // the registry is built from this file's own exports (actions/mount.js), so it is read when called
  const { registry } = await import('../actions/mount')
  try {
    return await withAuditContext({ via: 'app', address: this.connection?.clientAddress || null }, () => removeSlates({
      registry,
      slateRows: ids => Slates.find({ _id: { $in: ids } }, { fields: { _id: 1, shareId: 1 } }).fetchAsync(),
    }, principalFromUser(user, API_TOKEN_SCOPES), opts?.slateIds))
  } catch (error) {
    if (error?.status === 403) throw new Meteor.Error(403, error.message)
    throw error
  }
}

method[CONSTANTS.methods.slates.update] = async function updateSlate(sent) {
  // a visitor with no account by their id, which counts only with its secret (common/guest-id.mjs)
  const { guestSecret, ...rest } = sent ?? {}
  const request = sent && { ...rest, guestCollaboratorId: guestIdOf(rest.guestCollaboratorId, guestSecret) ?? undefined }
  return saveNativeSlate({
    slates: Slates.rawCollection(),
    saveCore: slateSaveCore,
    replaced: replacedValues,
    restored: restoredVersions,
    keepFor: slateVersions.keepFor,
    rememberInvitedEdit,
    recordGuestEdit: (...args) => recordNativeGuestEdit(this.connection, ...args),
    access: SlateAccess.rawCollection(),
    guestViews: GuestViews.rawCollection(),
    // a team admin's right on the slate, the one way every door works it out (roster/staff-reach.mjs)
  slateAdmin,
    projectRoleOf: slateProjectRoleOf,
    inArchive: slateInArchive,
    isLinkUnlocked,
    apart,
    // a first save never takes the id or the share id of a slate in the trash
    isTrashed: trash.holds,
    // ... nor those of a slate deleted for good (a page still open when it went)
    wasDeleted: deletedSlates.holds,
    // /new?projectId=: the first save puts the slate in that project, for an editor of it
    placeSlate: (user, projectId) => checkPlacement({ access: projectAccess }, user, projectId),
    denied: () => new Meteor.Error('save-denied', 'You do not have permission to save this slate.'),
  }, await Meteor.userAsync(), request)
}

const notesArrive = createNotesArrive({
  slates: Slates.rawCollection(), projection: savedBy, copyMark: classCopyMark, mark: markClassCopy,
  // (as a save has it: a slate with a board takes none from a visitor who has not joined)
  mayEdit: async (user, slate, { visitor, routeKey, projectKey }) => Boolean(user || !hasWorkshop(slate)) && canEditNativeSlate({
    access: SlateAccess.rawCollection(), guestViews: GuestViews.rawCollection(), slateAdmin, projectRoleOf: slateProjectRoleOf, inArchive: slateInArchive, isLinkUnlocked,
  }, user, slate, visitor, routeKey, { projectKey: projectKey ?? null, inPage: true }),
  gone: async (one) => await trash.holds(one) || deletedSlates.holds(one),
  denied: () => new Meteor.Error('save-denied', 'You do not have permission to change this slate.'),
})
const SLATE_ID = Match.Where((value) => typeof value === 'string' && value.length > 0 && value.length <= 200)
/** Notes of the slate `from` are about to be pasted on the slate `slateId`, both by their ids (classroom/notes-arrive.mjs). It answers nothing. */
method['classroom.notesArrive'] = async function notesArriveHere(sent) {
  check(sent, { slateId: SLATE_ID, from: SLATE_ID, routeKey: Match.Maybe(String), projectKey: Match.Maybe(String), guestCollaboratorId: Match.Maybe(Match.OneOf(String, Number)), guestSecret: Match.Maybe(String) })
  const { guestCollaboratorId, guestSecret, ...rest } = sent // (the page of somebody signed in sends its number in the room there, as with a save)
  try {
    await notesArrive(await Meteor.userAsync(), { ...rest, visitor: guestIdOf(guestCollaboratorId, guestSecret) ?? undefined })
  } catch (error) {
    throw error instanceof Meteor.Error ? error : new Meteor.Error('try-again', 'This slate could not be read just now. Try again in a moment.')
  }
}

// getSlatesForUser answers the server's own callers with the stored slate; a page gets what its person may have of it
// (makers-words.mjs: the words its maker started from are not a viewer's).
method[CONSTANTS.methods.slates.open] = async function openSlates(opts) {
  const began = performance.now()
  const user = await Meteor.userAsync()
  // Its owner's header asks who else opens a private slate: a word (sharing/who-opens.mjs), and nothing of the slate.
  if (opts?.openTo !== undefined) {
    const own = user && typeof opts.shareId === 'string' ? await Slates.findOneAsync({ shareId: opts.shareId, userId: user._id }, { fields: { userId: 1, orgId: 1, projectId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1 } }) : null
    return { openTo: own ? (await whoOpens([own], user._id)).get(own._id) ?? null : null }
  }
  let answer = await getSlatesForUser(opts, user, { inPage: true })
  if (opts?.shareId && !answer) await sameTime(began)
  // Whoever only reads gets each quiz as everybody starts it, answered already or not, and whoever takes a knowledge check
  // has it without the notes its board keeps back, and changes nothing on it (learn/check-copy.mjs). opts.learn: the course
  // it was opened from.
  if (opts?.shareId && answer?.slateBase) {
    const { slate, copy } = await checkCopies.open(answer.slateBase, user, { canEdit: answer.accessLevel === 'EDIT', learn: text(opts.learn) })
    answer = { ...answer, slateBase: slate, ...(copy && { checkCopy: copy }), ...(copy?.mayEdit && { accessLevel: 'COMMENT' }) }
  }
  // A page that has it open asks which of the values its live room drew an agent's edit had replaced (replaced-values.mjs):
  // the same rule for who may ask, and only what is stored now for an answer.
  // `since`: an agent's edit came to it late, and it asks what of that is still the newest.
  if (opts?.roomSays !== undefined) return answer?.slateBase ? replacedValues.answer(answer.slateBase, opts.roomSays, opts.since === true, { mayEdit: answer.accessLevel === CONSTANTS.slateAccessPermissions.edit.id }) : null
  // A page just opened asks who put a version back since it last showed the slate: for whoever may edit it, and never any words.
  if (opts?.putBackSince !== undefined) {
    if (!answer?.slateBase || answer.accessLevel !== CONSTANTS.slateAccessPermissions.edit.id || !Number.isFinite(opts.putBackSince)) return null
    return { putBack: await putBackBy({ ...restoredVersions, keptSince: (viewer, slate, since) => slateVersions.keptSince({ kind: 'person', userId: viewer._id }, slate, since).catch(() => false) }, answer.slateBase, user, opts.putBackSince) }
  }
  // opened with its project's link: remembered, so the page's other doors know how this person came (projects/arrivals.mjs)
  if (answer?.accessLevel && opts.projectKey) await projectAccess.arrive(user, answer.slateBase?.projectId, opts.projectKey)
  const theirs = openAnswerFor(answer, user?._id)
  // A page that has it open says which restored version it stands on: what was put back since, by name, for those who may
  // edit it (restored-notes.mjs). A reader's page takes the slate as it is.
  if (Number.isFinite(opts?.standsOn) && theirs?.slateBase && theirs.accessLevel === CONSTANTS.slateAccessPermissions.edit.id) {
    const restored = await restoredBetween(restoredVersions, theirs.slateBase._id ?? theirs.slateBase.options?.id, opts.standsOn, restoreOf(theirs.slateBase.options?.collabBaseline))
    if (restored) theirs.restored = restored
  }
  // Words of this person's that went under somebody else's save, for whoever may edit it: said with the slate, and to a page that has it
  // open and asks (client/offlineCanvas.js wordsWent)
  // (`said`: they have answered about these)
  if (opts?.page || opts?.wordsGone) {
    const [who, mayEdit] = [{ kind: 'person', userId: user?._id }, user && theirs?.slateBase && theirs.accessLevel === CONSTANTS.slateAccessPermissions.edit.id]
    if (mayEdit && opts.wordsGone?.said) await slateVersions.wordsSaid(who, answer.slateBase, opts.wordsGone.said)
    const wordsGone = mayEdit && !opts.wordsGone?.said ? await slateVersions.wordsGone(who, answer.slateBase).catch(() => []) : []
    if (opts.wordsGone) return { wordsGone }
    if (wordsGone.length) theirs.wordsGone = wordsGone
  }
  // whether this page has the picture and icon searches, and outside apps, to show, with its first answer, so none shows and then goes
  if (!opts?.shareId || !(theirs?.slateBase || theirs?.exists === false)) return theirs
  // from where this page follows the slate's saved edits (common/opening-note.mjs)
  const opening = theirs.slateBase ? await (await import('../common/opening-note-meteor')).giveOpening(this, answer.slateBase, opts.page) : null
  // someone in the slate's project by their own right, never by its link: at home here, as its team is (made-with.mjs)
  const slate = answer.accessLevel ? answer.slateBase : null
  const inProject = Boolean(slate?.projectId && user && !user.isAnonymous && await slateProjectRoleOf(slate, user, { publicView: false }))
  const who = { userId: user?._id, shareId: opts.shareId }
  const { museums } = pictureSwitches({ settings: Meteor.settings, env: process.env })
  const [outsideSearch, makePictures, freePictures, outsideApps, picturesNeedPro] = await Promise.all([outsideSearchOffered(who), outsideSearchOffered({ ...who, making: true }), museums && pictureSearchOffered(who), outsideAppsOffered(who), proNeededHere()])
  // guestAnswers: whether someone signed out may answer this slate's quiz as a guest. Not on a class's slate, where the teacher
  // must see whose answers they are, nor on a server that signs in with single sign-on only.
  const guestAnswers = !user && theirs.slateBase && asksQuestions(slateBoards(answer.slateBase))
    ? !(await import('../sso')).ssoOnlyServer() && !(await classSlate(opts.shareId)) : null
  // freePictures: the chat's picture card, only where this server has the open collections on (pictures/choice.mjs); else the agent answers
  // picturesNeedPro: what a guest is told an account brings (common/picture-words.mjs guestPictures)
  return { ...theirs, ...(opening && { opening }), ...(inProject && { inProject }), outsideSearch, makePictures, freePictures, outsideApps, picturesNeedPro, ...(guestAnswers !== null && { guestAnswers }) }
}

const findSlates = (parts, projection) => Slates.rawCollection().find({ $and: parts }, { projection }).toArray()
// The query of a list of slates (My slates, Team slates, a project's), held to what this person may see: its parts, for
// { $and }, or null when there is nothing to list. Every answer about a list starts here: its slates, how many there are,
// its tags and the slates of a tag, so none of them tells of a slate the list would not show.
// onLinked: told which of them are there because their link is on and this person is named (id -> what they may do).
async function listQuery(opts, user, { inPage = false, onLinked = null } = {}) {
  // A project's slates (its page): the project, or with nested its folders too, for anyone with a
  // role in it, a drive link's holder included: the project page sends the link's key as linkKey
  // (DisplaySlates, as projects.get takes it), a canvas address as projectKey (?p=<key>). No role:
  // an empty list, as for a project that does not exist.
  let projectIds
  let shut = []
  if (opts.type === 'project') {
    projectIds = await projectAccess.listableProjectIds(user, opts.projectId, {
      linkKey: opts.linkKey || opts.projectKey || null,
      nested: opts.nested === true,
    })
    if (!projectIds.length) return null
    // the project's slates this person may not open are not listed (project-access.mjs shutSlates)
    shut = await projectAccess.shutSlates(user, projectIds, { linkKey: opts.linkKey || opts.projectKey || null, inPage: true })
  }
  const sFilter = await slateFilter({
    type: opts.type,
    orgId: user?.orgId ?? null,
    namedOnLinks: async (ids) => {
      const linked = await namedOnLinks(user, ids, { inPage })
      onLinked?.(linked)
      return [...linked.keys()]
    },
    // a school student's slates show to a team admin only while they are present staff on that student's roster
    adminExclusion: opts.type === 'team' && user?.orgId ? await staffReach.teamListExclusion(user._id, user.orgId) : null,
    projectIds,
    apartFrom: opts.type === 'project' ? await blockedFrom(user._id) : null,
    filterString: opts.filterString,
    private: opts.private,
    aiSuitable: opts.aiSuitable,
    useFullText: true,
    // My slates: course slates hidden (hide) or alone (only), as the page asks; anything else lists every slate
    courseSlates: opts.type === 'mine' && ['hide', 'only'].includes(opts.courseSlates) ? opts.courseSlates : null,
  })
  if (!sFilter.length) return null
  if (shut.length) sFilter.push({ _id: { $nin: shut } })
  // A search finds nothing by a note a board still keeps back, for somebody who may not edit that slate (their own always).
  const searched = opts.type === 'mine' ? sFilter : await searchForReader({
    query: sFilter, asked: opts.filterString, userId: user._id, find: findSlates, start: checkCopies.start,
    mayEdit: (row) => canEditSlate(user._id, row, { projectKey: opts.linkKey || opts.projectKey || null, inPage: true }),
  })
  const query = await alsoByName({ query: sFilter, searched, asked: opts.filterString, find: findSlates })
  if (!query.length) return null
  // My slates leaves out a slate made by just opening a new-slate page, until something is done on it (slates-opened)
  if (opts.type === 'mine') query.push(...withoutHidden(await hiddenIds(user._id, { unsaved: unsavedKeys(opts.unsaved) })))
  return query
}

const inOrder = (rows, ids) => { const at = new Map(rows.map((row) => [row._id, row])); return ids.map((id) => at.get(id)).filter(Boolean) }
// My slates keeps course slates out until they are asked for (course-slates.mjs).
const apartFrom = (opts) => (opts.type === 'mine' && opts.courseSlates === 'hide' ? ['course'] : [])

// What the address of a slate that is being checked answers (server/slate-reports closed): { state, yours } or null. Handed
// over by that service at start, which reads this file's own rule.
let checkingAt = async () => null
export const setCheckingReader = (reader) => { checkingAt = reader }

// inPage: a person asks from a page, so the project link they came by before counts too (projects/arrivals.mjs).
export async function getSlatesForUser(opts, user, { inPage = false } = {}) {
  // A share id, a url name or an access key is a string; anything else would make the lookups
  // below a search ({ $regex }, { $ne: null }).
  if (!opts || (opts.shareId !== undefined && opts.shareId !== null && typeof opts.shareId !== 'string')) {
    throw new Meteor.Error('invalid-argument', 'A slate is opened by its share id.')
  }
  // A drive link's key (/canvas/<id>?p=<key>) and a project list's project are strings too.
  for (const key of ['projectKey', 'linkKey', 'projectId']) {
    if (opts[key] !== undefined && opts[key] !== null && (typeof opts[key] !== 'string' || opts[key].length > 128)) {
      throw new Meteor.Error('invalid-argument', `${key} is a string.`)
    }
  }
  if (opts.shareId) {
    // Who may open it, and as what: the same rule the collaboration relay's room token follows
    // (slate-open-role.mjs, collaborators.init).
    const opened = await openSlateRole(slateOpenStores, opts.shareId, user, { projectKey: opts.projectKey || null, inPage })
    // a slate that is being checked is out of the slates: its address says so, to whoever could open it
    if (!opened?.slate) {
      const checking = await checkingAt(user ? { userId: user._id } : null, { key: opts.shareId, projectKey: opts.projectKey || null, inPage })
      if (checking) return { checking: checking.state }
    }
    if (!opened) return null
    const { slate, accessLevel } = opened
    if (slate?.creative) slate.creative = readCreativeState(slate.creative)

    // always ensure this is copied over for compatibility
    if (slate?.options) {
      slate.options.id = slate._id
    }

    if (slate) {
      // The slate as it was before its first style is for those who may edit it (Revert to original):
      // it may hold notes its author deleted since.
      if (accessLevel !== 'EDIT' && slate.options) delete slate.options.styleOriginal
      // Someone with no session holds a project's link for commenting or editing as a viewer (project-access.mjs
      // slateProjectRole): the page then says that an account is all they need to comment.
      const accountMayComment = !user && accessLevel === 'READ' && Boolean(opts.projectKey) &&
        ['COMMENT', 'EDIT'].includes(await slateLinkRoleOf(slate, null, { projectKey: opts.projectKey })) && !(await slateInArchive(slate))
      // A project's link for viewing shows no comments; the page says so instead of an empty list.
      const commentsHidden = Boolean(opts.projectKey || inPage) && accessLevel === 'READ' && !(await canReadComments(user?._id ?? null, slate, { projectKey: opts.projectKey, inPage }))
      return { isMU: user?.isMasterUser, accessLevel, slateBase: slate, ...(accountMayComment && { accountMayComment }), ...(commentsHidden && { commentsHidden }) }
    } else if (user && !/^[a-zA-Z0-9]{8}$/.test(opts.shareId)) {
      // A slate in the trash keeps its address: never a new slate there. Whoever may restore it
      // is told where it is; anyone else is turned away as from any slate they may not open.
      const trashed = await trash.lookup({ userId: user._id, kind: 'user' }, opts.shareId)
      if (trashed) return trashed.mayRestore ? { inTrash: true, shareId: trashed.entry.shareId, name: trashed.entry.name } : null
      // A slate deleted for good keeps its address from a new slate too: turned away like any slate gone.
      if (await deletedSlates.holds({ shareId: opts.shareId })) return null
      // Retired 8-character invitations must never become new boards on reload.
      // The native creator opens a freshly generated 10-character share ID; any other address with no slate is
      // answered like a slate this person may not open.
      if (!givenShareId(opts.shareId)) return null
      const newId = await attempt(true)
      return { exists: false, id: newId }
    } else {
      // no access
      return null
    }
  } else if (user?._id) {
    let linked = new Map()
    // Tags chosen (slate-kinds.mjs)? Then course slates are told by their tag, not kept out by the query.
    const choice = cleanChoice(opts)
    const queryable = await listQuery(hasChoice(choice) ? { ...opts, courseSlates: null } : opts, user, { inPage, onLinked: (found) => { linked = found } })
    if (!queryable) return { slates: [], counts: { total: 0 } }
    // A project page sorts as its person chose (projects.view.set): updated, name, created or owner.
    const order = opts.type === 'project' ? slateSort(opts.sort, opts.dir) : null
    const collation = order?.key === 'name' ? { locale: 'en', strength: 2 } : null
    // The slates of the tags, over the whole list, then this page of them.
    const picked = hasChoice(choice)
      ? await slateKinds.pick({ query: { $and: queryable }, userId: user._id, ...choice, apart: apartFrom(opts), sort: order && order.key !== 'owner' ? order.sort : undefined, collation })
      : null
    const cnt = picked ? picked.ids.length : await rawMongoSearch(Slates, { $and: queryable }, 'count')
    const onPage = picked && order?.key !== 'owner' ? picked.ids.slice(opts.skip || 0, opts.limit ? (opts.skip || 0) + opts.limit : undefined) : null
    // Owner: by the owner's name, not their id (slatesByOwnerName)
    const found = onPage
      ? inOrder(await Slates.rawCollection().find({ _id: { $in: onPage } }).toArray(), onPage)
      : order?.key === 'owner'
      ? await slatesByOwnerName({ slates: Slates.rawCollection(), users: Meteor.users.rawCollection() }, picked ? { _id: { $in: picked.ids } } : { $and: queryable }, { dir: order.dir, skip: opts.skip || 0, limit: opts.limit || Number.MAX_SAFE_INTEGER })
      : await rawMongoSearch(
        Slates,
        { $and: queryable },
        'toArray',
        order ? order.sort : 'lastSaved',
        opts.skip,
        opts.limit,
        { collation }
      )
    // console.log('duration to get both', (new Date().valueOf() - start) / 1000)
    const tagged = await slateKinds.forCards(found, user._id)
    // Somebody else's slate: its card draws no words of a note its board still keeps back.
    const slates = await Promise.all(tagged.map(async (row) => (row.userId === user._id ? row : rowForCard(await checkCopies.start(row)))))
    // Each card names the slate's owner, not the viewer (a shared project lists other people's slates).
    const named = await withAuthorNames(slates, {
      viewerId: user._id,
      viewer: user,
      findUsers: (ids, fields) => Meteor.users.find({ _id: { $in: ids } }, { fields }).fetchAsync(),
    })
    // With course slates kept out, how many there are: a list with nothing else in it says where they are
    let courseSlates
    if (opts.type === 'mine' && opts.courseSlates === 'hide') {
      const only = await alsoByName({ query: await slateFilter({ type: 'mine', filterString: opts.filterString, private: opts.private, useFullText: true, courseSlates: 'only' }), asked: opts.filterString, find: findSlates })
      courseSlates = only.length ? await rawMongoSearch(Slates, { $and: only }, 'count') : 0
    }
    // as the slate opens for them: what it was before its first style is for those who may edit it
    for (const slate of named) if (linked.has(slate._id) && linked.get(slate._id) !== 'EDIT' && slate.options) delete slate.options.styleOriginal
    // read raw above: the server's own fields come off before the list goes to the browser
    // Each private card says whether anyone besides its owner opens it (ui/common/slateVisibility.mjs)
    const openTo = await whoOpens(slates, user._id)
    return { slates: named.map((slate) => ({ ...slateWithoutServerFields(slate), ...(openTo.get(slate._id) && { openTo: openTo.get(slate._id) }) })), counts: { total: cnt, ...(courseSlates !== undefined && { courseSlates }), ...(picked?.left && { left: picked.left }) } }
  }
  return null
}

// The tags of a list of slates, each with how many slates it has: { tags: [{ id, label, count, apart? }], total, left }
// (server/slate-kinds). Of the whole list, whatever is chosen or searched for, so the tags stand still as they are pressed.
method[CONSTANTS.methods.slates.kinds] = async function slatesKinds(asked) {
  this.unblock?.()
  check(asked, { type: Match.OneOf('mine', 'team', 'project'), projectId: Match.Maybe(shortText), linkKey: Match.Maybe(shortText), nested: Match.Maybe(Boolean), unsaved: Match.Maybe([String]) })
  const user = await Meteor.userAsync()
  const none = { tags: [], total: 0, left: 0 }
  if (!user) return none
  // (the whole list, course slates among them: their tag says how many there are)
  const query = await listQuery({ ...asked, courseSlates: null }, user, { inPage: true })
  if (!query) return none
  return slateKinds.tags({ query: { $and: query }, userId: user._id, apart: asked.type === 'mine' ? ['course'] : [] })
}

method[CONSTANTS.methods.slates.getEmbedCode] = async (opts) => {
  if (!Meteor.userId() || typeof opts?.slateId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(opts.slateId)) return null

  const { code: iframe } = boardEmbed(embedViewerOrigin(), opts.slateId)
  // In the activity log of the slate's team, for its owner and its team's people only.
  const user = await Meteor.userAsync()
  const own = user && await Slates.findOneAsync({ shareId: opts.slateId, $or: [{ userId: user._id }, ...(user.orgId ? [{ orgId: user.orgId }] : [])] }, { fields: { _id: 1 } })
  if (own) audit.record({ action: 'sharing.embedOpened', target: { type: 'slate', id: opts.slateId }, slateId: opts.slateId }, { coalesce: true })
  return { iframe_share: iframe, iframe_noshare: iframe, non_share: iframe, non_noshare: iframe }
}

// opened: a new-slate page that was just opened asks (GetStarted.jsx); no other caller says so
method[CONSTANTS.methods.slates.generateShareId] = async (opts) => {
  const user = await Meteor.userAsync()
  if (user) {
    const shareId = await attempt()
    if (shareId && opts?.opened === true) await openedRows.mark(shareId, user._id)
    return shareId
  }
  return null
}

// A message to Ask Slatebox on a new slate is work on it, whatever comes of it, and the conversation stays in that browser. So
// the slate shows from then on, on every device (server/slates-opened). The address only, never the words.
method[CONSTANTS.methods.slates.workedOn] = async (shareId) => {
  check(shareId, String)
  return Meteor.userId() ? openedRows.workedOn(shareId, Meteor.userId()) : true
}

// Who keeps versions of a slate, and reads their own of it: its owner, and a manager or the owner of its project.
const keepsVersions = (slate, user) => looksAfter(slate, user?._id, () => slateProjectRoleOf(slate, user))

method[CONSTANTS.methods.slates.createSnapshot] = async (opts) => {
  check(opts, Match.ObjectIncluding({ slateId: String, snapshot: String }))
  if (Meteor?.userId()) {
    const slate = await Slates.findOneAsync(opts.slateId)
    // a slate not saved yet (undefined) keeps none
    if (!await keepsVersions(slate, await Meteor.userAsync())) return false
    const snapshot = withoutAnswers(opts.snapshot)
    if (emptyOver(snapshot, slate)) return false
    await keepVersion(opts.slateId, snapshot, {
      last: async () => (await SlateSnapshots.findOneAsync({ slateId: opts.slateId, kept: { $in: [null, BEFORE] } }, { sort: { created: -1 } }))?.snapshot,
      insert: () => SlateSnapshots.insertAsync({
        slateId: opts.slateId,
        userId: Meteor.userId(),
        snapshot,
        created: new Date(),
      }),
    })
    return true
  }

  return false
}

method[CONSTANTS.methods.slates.getSnapshots] = async (opts) => {
  check(opts, Match.ObjectIncluding({ slateId: String, skip: Match.Maybe(Match.Integer), limit: Match.Maybe(Match.Integer) }))
  const user = await Meteor.userAsync()
  const slate = user && await Slates.findOneAsync(opts.slateId)
  // Someone who may only edit the slate has the versions of it as it was right before each restore of theirs, no others.
  // And whoever is in its team and may edit it, words of theirs that a teammate's save went over (`words`; `versionId`: one of these
  // with the slate as it was).
  const all = await keepsVersions(slate, user)
  const canEdit = Boolean(slate) && await canEditSlate(user._id, slate, { projectKey: opts.projectKey || null, inPage: true })
  const person = { kind: user?.isAnonymous ? 'guest' : 'person', userId: user?._id }
  if (typeof opts.versionId === 'string') return { version: await slateVersions.withWords(person, slate, opts.versionId, canEdit) }
  // (who has changed the slate since one of these versions: asked as it is looked at, before it is put back)
  if (typeof opts.changedSince === 'string') return { since: slate ? await slateVersions.changedSince(person, slate, opts.changedSince, canEdit).catch(() => null) : null }
  const board = Boolean(slate) && hasWorkshop(slate)
  if (all || (canEdit && !board)) {
    const emptied = all && await toldOfEmptied(user._id, slate)
    const q = all ? versionsOf(user._id, slate, emptied) : { slateId: opts.slateId, userId: user._id, kept: BEFORE }
    const cnt = await rawMongoSearch(SlateSnapshots, q, 'count')
    const snaps = await rawMongoSearch(
      SlateSnapshots,
      q,
      'toArray',
      'created',
      Math.max(0, opts.skip ?? 0),
      Math.min(Math.max(0, opts.limit ?? 0) || VERSION_LIMITS.whole, VERSION_LIMITS.whole) // (each with its text: never all at once)
    )
    // (`board`, `cards`: the page may not have its boards yet: a note that is a card now does not come back)
    const cards = board ? [...cardIds(slateBoards(slate).map((one) => one.model.workshop))] : []
    return { count: cnt, snaps: (await readableVersions(snaps)).map(({ ownerId: _owner, projectId: _project, print: _print, rev: _rev, ...snap }) => snap), words: await slateVersions.wordsOf(person, slate, canEdit), emptied, board, cards }
  }
  return []
}

Meteor.methods(method)
DDPRateLimiter.addRule({ type: 'method', name: 'classroom.notesArrive', connectionId: () => true }, 120, 60000)
