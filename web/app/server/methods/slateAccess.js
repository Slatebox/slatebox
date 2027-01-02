import { configureGeneralLink } from './general-slate-link.mjs'
import { growthStep } from '../growth/meteor'
import { stepSource } from '../../imports/api/common/growth.mjs'
// methods.js
import CONSTANTS from '../../imports/api/common/constants'
import AuthManager from '../../imports/api/common/AuthManager'
import { ProjectAccess, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { Random } from 'meteor/random'
import { MongoInternals } from 'meteor/mongo'
import { Meteor } from 'meteor/meteor'
import { audit } from '../audit/recorder.mjs'
import { projectAccess, slateInArchive } from '../projects/access-meteor'
import { ENDED_CLASS_SHARING, WENT_WITH_CLASS } from '../sharing/ended-class.mjs'
import { goesWithEndedClass } from '../sharing/ended-class-meteor'
import { SlateLinkSecrets } from '../link-protection/meteor'
import { slatePictures } from '../slate-own-picture-meteor'
import { withMembers } from '../teams/memberships.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { linkOwnerFor } from '../sharing/link-owner'
import { createShareRecipients } from '../sharing/share-recipients.mjs'
import { createProjectReach } from '../sharing/project-reach.mjs'

const method = {}

method[CONSTANTS.methods.slateAccess.get] = async (opts) => {
  if (typeof opts?.id !== 'string') throw new Meteor.Error('invalid-argument', 'A slate is named by its id.')
  const user = await Meteor.userAsync()
  if (user && await linkOwnerFor(opts.id, user._id)) {
    const access = await SlateAccess.find({ slateId: opts.id, endedAt: null }).fetchAsync()
    return access
  }
  return []
}

// The owner's teammates; a student account sees only its teachers and classmates (sharing/share-recipients.mjs).
const rosterCollection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const shareRecipients = createShareRecipients({
  users: Meteor.users.rawCollection(),
  slates: Slates.rawCollection(),
  get identities() { return rosterCollection('rosterIdentities') },
  get classes() { return rosterCollection('rosterClasses') },
  grants: SlateAccess.rawCollection(),
  seesAddresses: (userId, orgId) => AuthManager.userHasClaim(userId, [CONSTANTS.claims.canViewUsers._id], undefined, { inTeam: orgId }),
})
method[CONSTANTS.methods.slateAccess.recipients] = async function (slateId) {
  return shareRecipients(this.userId, slateId)
}

// Who else opens the slate through its project, for the Share window's words: the slate's owner's only, never the link's key.
const projectReach = createProjectReach({
  slates: Slates.rawCollection(),
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  driveOf: projectAccess.driveOf,
  roleFor: projectAccess.roleFor,
})
method[CONSTANTS.methods.slateAccess.projectReach] = async function (slateId) {
  return projectReach(this.userId, slateId)
}

// Whether Share has a line about the slate's stored picture: for whoever may change its link.
method[CONSTANTS.methods.slateAccess.pictureGoes] = async function (slateId) {
  return Boolean(await linkOwnerFor(slateId, this.userId)) && slatePictures.goes(slateId)
}

// The activity log's entry for a sharing change, after it is saved: the slate by its share id.
const CAN = { READ: 'view', COMMENT: 'comment', EDIT: 'edit' }
const ACCESS = { READ: 'can view', COMMENT: 'can comment', EDIT: 'can edit', NONE: 'no access' }
async function logSharing(slateId, entry) {
  const board = await Slates.findOneAsync({ _id: slateId }, { fields: { shareId: 1, orgId: 1, 'options.name': 1 } })
  if (!board?.shareId) return
  await audit.record({
    ...entry,
    target: { type: 'slate', id: board.shareId, name: board.options?.name || 'Untitled slate' },
    slateId: board.shareId,
    ...(board.orgId && { orgId: board.orgId }),
  })
}

// Opening a slate to anyone new asks the one sharing rule (sharing/sharing-refusal.mjs): last term's class is a
// read-only archive (its owner included), and a student account (Slatebox Classes) makes no links and invites nobody.
// Sharing may always be taken away.
async function refuseSharing(slateId, userId, kind) {
  const refusal = await sharingRefusalFor(slateId, userId, kind)
  if (refusal) throw new Meteor.Error(refusal.code, refusal.message)
}
async function sharingRefusalFor(slateId, userId, kind) {
  const board = await Slates.findOneAsync({ _id: slateId }, { fields: { _id: 1, projectId: 1 } })
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { classroom: 1 } })
  return sharingRefusal({ user, board, inArchive: Boolean(board?.projectId) && await slateInArchive(board), endedClass: Boolean(board) && await goesWithEndedClass(board._id), kind })
}

async function changeSharing(slateId, userId, change) {
  const boards = Slates.rawCollection()
  const grants = SlateAccess.rawCollection()
  const client = MongoInternals.defaultRemoteCollectionDriver().mongo.client
  await client.withSession(session => session.withTransaction(async () => {
    // Serialize changes across owner tabs, including first-time link initialization.
    const owner = { _id: slateId, userId }
    const board = await boards.findOneAndUpdate(owner, { $inc: { sharingRevision: 1 } }, {
      session, includeResultMetadata: false, projection: { orgId: 1, options: 1, pictureFor: 1, [WENT_WITH_CLASS]: 1 },
    })
    if (!board) throw new Meteor.Error('unavailable', 'Only the owner can change sharing.')
    // A link made public or private loses its protection, and its password hash goes with it.
    await change({ board, boards, grants, owner, session, secrets: SlateLinkSecrets.rawCollection() })
  }))
}

// source: which control asked (growth.mjs SHARE_SOURCES), kept with a first share; any other value is ignored.
// Answers { accessKey } for a link opened to others (the owner's own link, for the page to copy or send), else nothing.
method[CONSTANTS.methods.slateAccess.configureLink] = async function ({ slateId, type, permission, initialize = false, source = null }) {
  if (!this.userId || typeof slateId !== 'string' || !['private', 'unlisted', 'public'].includes(type) ||
      !['READ', 'COMMENT', 'EDIT'].includes(permission)) throw new Meteor.Error('invalid-link', 'Choose a valid sharing option.')
  // The owner, or the owner or a manager of the slate's project (as the owner's change).
  const ownerId = await linkOwnerFor(slateId, this.userId)
  if (!ownerId) throw new Meteor.Error('unavailable', 'Only the owner can change sharing.')
  if (!initialize && type !== 'private') await refuseSharing(slateId, this.userId, type === 'public' ? 'publish' : 'publicLink')
  // The panel's first-open setup writes a link row (and hands back its key) for a slate already unlisted or public:
  // where the sharing rule refuses this person, it does nothing and hands back nothing, so no key reaches them.
  if (initialize && type !== 'private' && await sharingRefusalFor(slateId, this.userId, type === 'public' ? 'publish' : 'publicLink')) return undefined
  let link = null
  let was = null
  await changeSharing(slateId, ownerId, async store => {
    // (asked above; the class may have ended since)
    if (type !== 'private' && store.board[WENT_WITH_CLASS]) throw new Meteor.Error('class_ended', ENDED_CLASS_SHARING)
    if (!initialize && type !== 'public') await slatePictures.leaving(was = store.board)
    link = await configureGeneralLink(store, { type, permission, initialize, generateKey: () => Random.id(8) })
  })
  if (was) await slatePictures.left(was)
  // a link opened to others is a first share in the growth funnel (Slatebox Cloud only), with the control it came from
  if (!initialize && type !== 'private') growthStep(this.userId, 'share', stepSource('share', source))
  // A link set up the first time the panel opens is not a person's choice.
  if (!initialize) await logSharing(slateId, { action: 'sharing.linkChanged', details: { mode: type, role: CAN[permission] || permission } })
  return type !== 'private' && typeof link?.accessKey === 'string' ? { accessKey: link.accessKey } : undefined
}

// Whether people who only view the slate (a public slate's visitors) may make their own copy of it: options.allowCopy,
// false when the owner turned it off (viewer-copy.mjs copyAllowed; slates.copy refuses them then). On by default. The
// owner, or a manager of the slate's project, as for the link; a page's save never writes it (native-slate-save.mjs).
method[CONSTANTS.methods.slateAccess.setCopy] = async function ({ slateId, allowCopy } = {}) {
  if (!this.userId || typeof slateId !== 'string' || typeof allowCopy !== 'boolean') throw new Meteor.Error('invalid-copy', 'Choose whether viewers may copy this slate.')
  const ownerId = await linkOwnerFor(slateId, this.userId)
  if (!ownerId) throw new Meteor.Error('unavailable', 'Only the owner can change sharing.')
  await changeSharing(slateId, ownerId, async ({ boards, owner, session }) => {
    await boards.updateOne(owner, allowCopy ? { $unset: { 'options.allowCopy': '' } } : { $set: { 'options.allowCopy': false } }, { session })
  })
  await logSharing(slateId, { action: 'sharing.copyChanged', details: { mode: allowCopy ? 'on' : 'off' } })
  return { allowCopy }
}

method[CONSTANTS.methods.slateAccess.configureMember] = async function ({ slateId, memberId, permission }) {
  const ownerId = this.userId
  if (!ownerId || typeof slateId !== 'string' || typeof memberId !== 'string' || memberId === ownerId ||
      !Object.values(CONSTANTS.slateAccessPermissions).some(entry => entry.id === permission)) {
    throw new Meteor.Error('invalid-member', 'Choose a teammate and an access level.')
  }
  if (permission !== 'NONE') await refuseSharing(slateId, ownerId, 'outsideInvite')
  await changeSharing(slateId, ownerId, async ({ board, grants, session }) => {
    const identity = { slateId, type: 'private', userId: memberId }
    const ended = { endedAt: '', endedWhy: '', endedRole: '', endedUntil: '' }
    // someone named here is taken off whichever team the owner is in now, or none
    if (permission === 'NONE' && (await grants.updateOne(identity, { $set: { slateAccessPermissionId: permission }, $unset: ended }, { session })).matchedCount) return
    const users = Meteor.users.rawCollection()
    const account = await users.findOne({ _id: ownerId }, { projection: { orgId: 1 }, session })
    const orgId = account?.orgId
    if (!orgId || (board.orgId && board.orgId !== orgId) ||
        !await users.findOne(withMembers(orgId, { _id: memberId }), { projection: { _id: 1 }, session })) {
      throw new Meteor.Error('unavailable', 'Choose a member of your team.')
    }
    await grants.updateOne(identity, {
      // orgId: the team they are named through now; the name counts while they are in it (sharing/named-access.mjs)
      $set: { slateAccessPermissionId: permission, orgId },
      $unset: ended,
      $setOnInsert: { _id: 'private_' + memberId + '_' + slateId, owningUserId: ownerId, accessKey: Random.id(8) },
    }, { upsert: true, session })
  })
  if (permission !== 'NONE') growthStep(ownerId, 'share', 'dialog-member')
  await logSharing(slateId, { action: 'sharing.memberChanged', details: { role: ACCESS[permission] || String(permission).toLowerCase() } })
}

/** The owner makes their slate private: its link goes, and so does everyone it was shared with (server/account-review). */
export async function makeSlatePrivate(slateId, ownerId) {
  let was = null
  await changeSharing(slateId, ownerId, async store => {
    await slatePictures.leaving(was = store.board)
    await configureGeneralLink(store, { type: 'private', permission: 'READ', generateKey: () => Random.id(8) })
    await store.grants.deleteMany({ slateId, type: 'private', userId: { $nin: [null, ownerId] } }, { session: store.session })
  })
  await slatePictures.left(was)
  await logSharing(slateId, { action: 'sharing.linkChanged', details: { mode: 'private', role: CAN.READ } })
}

Meteor.methods(method)
