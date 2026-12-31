/* eslint-disable no-underscore-dangle */
// Slates in a class project whose owner left the school's roster (departed.mjs leftRoster): the owner keeps no role on
// them by any door, so they are owned, while it lasts, by whoever has the class now. Every door reads the owner from the
// slate itself (userId), so changing it is what closes them all at once; the person's name is kept on the row to give it
// back exactly.
//
// A held slate: { userId: whoever has the class, heldOwnerId: the person who left, held: { classId, projectId (the class
// project), connectionId, at, options (isPublic, isUnlisted, isPrivate as they were; sharedLink: it had a link that
// stopped) } }. Held, it is private, and what opened it stops: the links and invitations its owner made (slateAccess rows
// without a person, theirs), its shared link, whoever made that (shared-links/core.mjs endHeld), and a published
// presentation of it. They could show the students' names. Names on it stay, as private ones. A held row of theirs in the
// trash (and its kept slate) is held the same way. Presentations are opened through their slate's owner and roles, so they
// follow it. What whoever had the class after them shared of it ends the same way once they leave the roster too, or their
// account goes (closeHolders).
//
// - Who owns it: the class's teacher now; a class still with the person who left (it waits for a teacher, or ended with
//   them) holds it with the roster's holder account (service.mjs holderAccount), nobody's. Never the person who left. Only
//   an account deleted under it leaves it, for a moment, with the roster's holder id (release), until the next sync.
// - The class is deleted at last (service.mjs sweep): a held slate the person who left made alone (every saved change
//   theirs, no student named on it) is theirs again first, so it goes to their own trash with the class, for the usual 30
//   days; every other one goes with the class, held, where they never see or restore it (trash/core.mjs).
// - Read once per sync (survey), not once per class.
// - One update per row, the record and the owner together: a stop leaves a row as it was or held whole, and the next
//   sync finishes.
// - Back: when the roster lists the person again and they have the class (its teacher, or a co-teacher), each row still
//   held and still in the class project is theirs again. Not its links or being public: whoever had the class decided
//   about sharing. Names added meanwhile stay. A slate moved out of the class or deleted stays as it was left.
// - A class that moves on: its held slates go on to its teacher now.
// - Comments, versions and every other record keep their real authors: only the owner changes.
// - The account of the person who left is deleted: heldOwnerId is null, and the slate is held for its class with nobody named
//   (forgetOwner). It goes on with the class as before; it is never given back, and goes with the class at last.
// Runs without Meteor.

import { HELD_DOWN } from '../methods/presentation-removal-core.mjs'
import { WENT_WITH_CLASS } from '../sharing/ended-class.mjs'
import { closing, PICTURED } from '../common/slate-own-picture.mjs'

// holdPresentations(selector): the published ones come down with their pictures (methods/presentation-removal.js). Not given:
// they come down alone.
export function createHeldSlates({ slates, slateTrash = null, slateAccess = null, presentations = null, projects, events = null, users = null, comments = null, endSharedLinks = null, linkSecrets = null, now = () => new Date(), holdPresentations = null }) {
  const takeDown = (selector) => (holdPresentations ? holdPresentations(selector) : presentations.updateMany({ ...selector, isPublished: true }, { $set: { ...HELD_DOWN } }))
  const PRIVATE = { 'options.isPublic': false, 'options.isUnlisted': false, 'options.isPrivate': true }

  /** The slates of ownerId in the class project go to `to`, held; then what links they made on them stop. */
  async function hold(row, tree, ownerId, to) {
    const at = now()
    const record = (options) => ({ classId: row._id, projectId: row.projectId, connectionId: row.connectionId, at, options })
    for (const one of await slates.find({ userId: ownerId, projectId: { $in: tree }, heldOwnerId: { $exists: false } }).toArray()) {
      const options = { isPublic: one.options?.isPublic === true, isUnlisted: one.options?.isUnlisted === true, isPrivate: one.options?.isPrivate === true }
      await closing(one, () => slates.updateOne({ _id: one._id, userId: ownerId, heldOwnerId: { $exists: false } }, { $set: { userId: to, heldOwnerId: ownerId, held: record(options), ...PRIVATE }, $inc: { sharingRevision: 1 } }))
    }
    if (slateTrash) {
      for (const one of await slateTrash.find({ userId: ownerId, projectId: { $in: tree }, heldOwnerId: { $exists: false } }).toArray()) {
        const options = { isPublic: one.slate?.options?.isPublic === true, isUnlisted: one.slate?.options?.isUnlisted === true, isPrivate: one.slate?.options?.isPrivate === true }
        await closing(one.slate, () => slateTrash.updateOne({ _id: one._id, userId: ownerId, heldOwnerId: { $exists: false } }, {
          $set: { userId: to, 'slate.userId': to, heldOwnerId: ownerId, held: record(options), 'slate.options.isPublic': false, 'slate.options.isUnlisted': false, 'slate.options.isPrivate': true },
        }), { inTrash: true })
      }
    }
  }

  /**
   * Links and invitations the person who left made on their held slates stop, their shared links and a deck of them they
   * published (again each run: a stop before is finished). held: their held rows in this class, { slates: [{ _id, shareId }],
   * trash: [_id], since: Map(_id → when it was held) }.
   */
  async function closeLinks(ownerId, held) {
    const all = [...held.slates.map((one) => one._id), ...held.trash]
    if (!all.length) return
    if (slateAccess) {
      await slateAccess.deleteMany({ slateId: { $in: all }, userId: null, owningUserId: ownerId })
      // a name counts under the slate's visibility (methods/slate-role.mjs): private now, so are the names on it
      await slateAccess.updateMany({ slateId: { $in: all }, userId: { $ne: null }, type: { $ne: 'private' } }, { $set: { type: 'private' } })
    }
    // (held.options.sharedLink: whoever has the class is told that a link of it stopped, service.mjs madePrivate)
    const over = (await endSharedLinks?.(all.map((slateId) => ({ slateId, ownerId, at: held.since.get(slateId) ?? null })))) || []
    if (over.length) await slates.updateMany({ _id: { $in: over }, heldOwnerId: ownerId }, { $set: { 'held.options.sharedLink': true } })
    const shareIds = held.slates.map((one) => one.shareId).filter(Boolean)
    if (presentations && shareIds.length) await takeDown({ slateShareId: { $in: shareIds }, userId: ownerId })
  }

  /**
   * Somebody had the class for a while and then left the roster too: what they shared of its held slates ends as the first
   * owner's does. The slate is private again, their links and invitations stop, and so does a deck of it they published.
   * (The first owner's own: closeLinks.) rows: held rows, { _id, shareId, userId, heldOwnerId, trash }. Asked of who shared
   * it, not of who has it now, so one that went on to another teacher in between is found too, and a stop is finished later.
   */
  async function closeHolders(rows, left) {
    if (!rows.length) return
    const byId = new Map(rows.map((one) => [one._id, one]))
    const ids = [...byId.keys()]
    const gone = async (userId, slateId) => Boolean(userId) && userId !== byId.get(slateId)?.heldOwnerId && (await left(userId))
    const grants = []
    if (slateAccess) {
      for (const one of await slateAccess.find({ slateId: { $in: ids }, userId: null }, { projection: { slateId: 1, owningUserId: 1 } }).toArray()) if (await gone(one.owningUserId, one.slateId)) grants.push(one)
    }
    const theirs = new Set(grants.map((one) => one.slateId))
    for (const one of rows) if (await gone(one.userId, one._id)) theirs.add(one._id)
    // private first, then the rows that opened it (what it was is kept: whoever has the class is told, service.mjs madePrivate)
    for (const [stored, at] of [[slates, 'options'], [slateTrash, 'slate.options']]) {
      if (!stored || !theirs.size) continue
      const open = await stored.find({ _id: { $in: [...theirs] }, heldOwnerId: { $exists: true }, $or: [{ [`${at}.isPublic`]: true }, { [`${at}.isUnlisted`]: true }] }, { projection: { heldOwnerId: 1, options: 1, pictureFor: 1, 'slate._id': 1, 'slate.options': 1, 'slate.pictureFor': 1 } }).toArray()
      for (const one of open) {
        const was = (stored === slates ? one.options : one.slate?.options) || {}
        await closing(stored === slates ? one : one.slate, () => stored.updateOne({ _id: one._id, heldOwnerId: one.heldOwnerId }, {
          $set: { [`${at}.isPublic`]: false, [`${at}.isUnlisted`]: false, [`${at}.isPrivate`]: true, ...(was.isPublic === true && { 'held.options.isPublic': true }), ...(was.isUnlisted === true && { 'held.options.isUnlisted': true }) },
          ...(stored === slates && { $inc: { sharingRevision: 1 } }),
        }), { inTrash: stored !== slates })
      }
    }
    if (slateAccess && theirs.size) await slateAccess.updateMany({ slateId: { $in: [...theirs] }, userId: { $ne: null }, type: { $ne: 'private' } }, { $set: { type: 'private' } })
    if (grants.length) await slateAccess.deleteMany({ _id: { $in: grants.map((one) => one._id) } })
    const over = (await endSharedLinks?.(ids.map((slateId) => ({ slateId, ownerId: null, at: null, left: (userId) => gone(userId, slateId) })))) || []
    if (over.length) await slates.updateMany({ _id: { $in: over }, heldOwnerId: { $exists: true } }, { $set: { 'held.options.sharedLink': true } })
    const shareIds = new Map(rows.filter((one) => one.shareId && !one.trash).map((one) => [one.shareId, one._id]))
    if (presentations && shareIds.size) {
      for (const deck of await presentations.find({ slateShareId: { $in: [...shareIds.keys()] }, isPublished: true }, { projection: { userId: 1, slateShareId: 1 } }).toArray()) {
        if (await gone(deck.userId, shareIds.get(deck.slateShareId))) await takeDown({ _id: deck._id })
      }
    }
  }

  /** The person is back with the class: each row of theirs still held and still in the class project is theirs again. */
  async function giveBack(ownerId, held) {
    for (const { _id } of held.slates) await slates.updateOne({ _id, heldOwnerId: ownerId }, { $set: { userId: ownerId }, $unset: { heldOwnerId: '', held: '' }, $inc: { sharingRevision: 1 } })
    if (slateTrash) for (const _id of held.trash) await slateTrash.updateOne({ _id, heldOwnerId: ownerId }, { $set: { userId: ownerId, 'slate.userId': ownerId }, $unset: { heldOwnerId: '', held: '' } })
    return held.slates.length
  }

  /**
   * What every class of one sync needs, read once (not once per class): each class project's tree, the slates in them of
   * the people given who left (leavers), and the rows held for each class. rows: the classes with a project.
   */
  async function survey(rows, leavers) {
    const projectIds = rows.map((row) => row.projectId)
    const trees = new Map(projectIds.map((id) => [id, []]))
    for (const one of await projects.find({ rootId: { $in: projectIds } }, { projection: { _id: 1, rootId: 1 } }).toArray()) trees.get(one.rootId)?.push(one._id)
    const rootOf = new Map()
    for (const [root, tree] of trees) for (const id of tree) rootOf.set(id, root)
    const inTrees = [...rootOf.keys()]
    // whose slates (and trash) are in each project, of the people who left
    const owned = new Map()
    const own = (one) => {
      const root = rootOf.get(one.projectId)
      if (!root) return
      if (!owned.has(root)) owned.set(root, new Set())
      owned.get(root).add(one.userId)
    }
    const people = [...leavers]
    if (people.length && inTrees.length) {
      const asked = { userId: { $in: people }, projectId: { $in: inTrees }, heldOwnerId: { $exists: false } }
      for (const one of await slates.find(asked, { projection: { userId: 1, projectId: 1 } }).toArray()) own(one)
      if (slateTrash) for (const one of await slateTrash.find(asked, { projection: { userId: 1, projectId: 1 } }).toArray()) own(one)
    }
    // what each class holds now
    const classIds = rows.map((row) => row._id)
    const held = new Map()
    const kept = (classId) => { if (!held.has(classId)) held.set(classId, []); return held.get(classId) }
    const shape = { heldOwnerId: 1, 'held.classId': 1, 'held.at': 1, projectId: 1, userId: 1, shareId: 1 }
    for (const one of await slates.find({ 'held.classId': { $in: classIds } }, { projection: shape }).toArray()) kept(one.held.classId).push({ ...one, trash: false })
    if (slateTrash) for (const one of await slateTrash.find({ 'held.classId': { $in: classIds } }, { projection: shape }).toArray()) kept(one.held.classId).push({ ...one, trash: true })
    return { trees, owned, held }
  }

  /**
   * One class: hold what its owners who left have in it, give back to whoever has it again, and keep the rest with whoever
   * has it now. to: who holds (the class's teacher now, else whoever oversees the roster, else its holder account).
   * left(userId): whether that person left this roster and was its staff (never a student, never someone it never listed).
   * hasClass(userId): their teacher or co-teacher place in the class now. seen: survey() of this sync.
   */
  async function settle(row, { to, left, hasClass, seen }) {
    if (!row?.projectId || !to) return
    const tree = seen.trees.get(row.projectId) || []
    if (!tree.length) return
    for (const ownerId of seen.owned.get(row.projectId) || []) if (ownerId !== to && (await left(ownerId))) await hold(row, tree, ownerId, to)
    // rows held for this class (as the survey found them, and any held just now)
    const inTree = new Set(tree)
    const rows = (seen.owned.get(row.projectId)?.size ? [
      ...(await slates.find({ 'held.classId': row._id }, { projection: { heldOwnerId: 1, 'held.at': 1, projectId: 1, userId: 1, shareId: 1 } }).toArray()).map((one) => ({ ...one, trash: false })),
      ...(slateTrash ? (await slateTrash.find({ 'held.classId': row._id }, { projection: { heldOwnerId: 1, 'held.at': 1, projectId: 1, userId: 1 } }).toArray()).map((one) => ({ ...one, trash: true })) : []),
    ] : seen.held.get(row._id) || []).filter((one) => inTree.has(one.projectId))
    // (before anything changes hands: it goes on, or back, without what they opened)
    await closeHolders(rows, left)
    const byOwner = new Map()
    for (const one of rows.filter((held) => held.heldOwnerId)) {
      if (!byOwner.has(one.heldOwnerId)) byOwner.set(one.heldOwnerId, { slates: [], trash: [], since: new Map() })
      byOwner.get(one.heldOwnerId).since.set(one._id, one.held?.at)
      if (one.trash) byOwner.get(one.heldOwnerId).trash.push(one._id)
      else byOwner.get(one.heldOwnerId).slates.push({ _id: one._id, shareId: one.shareId })
    }
    const back = new Set()
    for (const [ownerId, held] of byOwner) {
      if (!(await left(ownerId)) && (await hasClass(ownerId))) {
        await giveBack(ownerId, held)
        back.add(ownerId)
      } else await closeLinks(ownerId, held)
    }
    // held rows still in this class go on to whoever has it now (the class moved on, or an account went); one moved out stays
    for (const one of rows) {
      if (back.has(one.heldOwnerId) || one.userId === to) continue
      const still = { _id: one._id, 'held.classId': row._id, heldOwnerId: one.heldOwnerId ?? null }
      if (one.trash) await slateTrash.updateOne(still, { $set: { userId: to, 'slate.userId': to } })
      else await slates.updateOne(still, { $set: { userId: to }, $inc: { sharingRevision: 1 } })
    }
  }

  /**
   * An account is about to be deleted: the held slates it owns for a class are not its own, so they are not deleted with
   * it. They go to `placeholder(row)` (the roster's holder id) until the next sync gives them to whoever has the class.
   * What it shared of them ends first.
   */
  // orgId: only those in that team (its owner deletes the team and keeps the account: organizations.js deleteTeamOnly)
  async function release(userId, placeholder, { orgId } = {}) {
    const out = new Map()
    const inTeam = typeof orgId === 'string' && orgId ? { orgId } : {}
    const shape = { projection: { _id: 1, held: 1, heldOwnerId: 1, shareId: 1, userId: 1 } }
    const rows = await slates.find({ userId, heldOwnerId: { $exists: true }, ...inTeam }, shape).toArray()
    const trashed = slateTrash ? await slateTrash.find({ userId, heldOwnerId: { $exists: true }, ...inTeam }, shape).toArray() : []
    await closeHolders([...rows, ...trashed.map((one) => ({ ...one, trash: true }))], async (id) => id === userId)
    for (const one of rows) out.set(one._id, placeholder(one.held))
    for (const [_id, to] of out) await slates.updateOne({ _id, userId }, { $set: { userId: to }, $inc: { sharingRevision: 1 } })
    if (slateTrash) {
      for (const one of trashed) {
        const to = placeholder(one.held)
        await slateTrash.updateOne({ _id: one._id, userId }, { $set: { userId: to, 'slate.userId': to } })
      }
    }
    return out.size
  }

  /**
   * An account is deleted (account-data/private-rows.mjs): what was held for it stays held for its class, for nobody. The
   * links it made there stop first, as settle would have it. → how many rows. Again after a stop: the same.
   */
  async function forgetOwner(ownerId) {
    if (typeof ownerId !== 'string' || !ownerId) return 0
    const theirs = async (rows) => (rows ? rows.find({ heldOwnerId: ownerId }, { projection: { _id: 1, shareId: 1, 'held.at': 1 } }).toArray() : [])
    const [live, trashed] = [await theirs(slates), await theirs(slateTrash)]
    await closeLinks(ownerId, { slates: live, trash: trashed.map((one) => one._id), since: new Map([...live, ...trashed].map((one) => [one._id, one.held?.at])) })
    let cleared = 0
    // slates before and after the trash: one that goes in or comes out meanwhile (trash/core.mjs) is found on one side or the other
    for (const [rows, field] of [[slates, 'heldOwnerId'], [slateTrash, 'heldOwnerId'], [slateTrash, 'slate.heldOwnerId'], [slates, 'heldOwnerId']]) {
      if (rows) cleared += (await rows.updateMany({ [field]: ownerId }, { $set: { [field]: null } })).modifiedCount
    }
    return cleared
  }

  /**
   * Whether the person a slate is held for made it alone: every saved change of it is theirs (its history whole), and no
   * student is named on it. Unknown is no.
   */
  // marked: a student's account was deleted after they touched it (student-marks.mjs)
  async function madeAlone(slateId, ownerId, revision, marked = false, { orNamed = true } = {}) {
    if (marked || !ownerId || !events || !users || !comments) return false
    const changes = await events.find({ slateId }, { projection: { 'actor.userId': 1, 'actor.passedOn': 1 } }).toArray()
    if (changes.length < (revision || 0)) return false
    const others = new Set(changes.map((one) => (one.actor?.passedOn ? null : one.actor?.userId ?? null)).filter((id) => id !== ownerId))
    const named = slateAccess && orNamed ? (await slateAccess.find({ slateId, userId: { $ne: null } }, { projection: { userId: 1 } }).toArray()).map((one) => one.userId).filter((id) => id !== ownerId) : []
    const said = (await comments.find({ slateId }, { projection: { createdByUserId: 1 } }).toArray()).map((one) => one.createdByUserId ?? null).filter((id) => id !== ownerId)
    // a change or a comment by nobody we know (a guest) counts as a student's
    if (others.has(null) || said.includes(null)) return false
    const ids = [...new Set([...others, ...named, ...said])]
    if (!ids.length) return true
    // an account that is gone counts as a student's: unknown is touched
    const accounts = await users.find({ _id: { $in: ids } }, { projection: { 'classroom.student': 1 } }).toArray()
    return accounts.length === ids.length && !accounts.some((one) => one.classroom?.student === true)
  }

  /** Whether no student ever wrote on it, changes and comments: one only named on it wrote nothing. Unknown is no. */
  const noStudentWrote = (slateId, ownerId, revision, marked) => madeAlone(slateId, ownerId, revision, marked, { orNamed: false })

  /**
   * A class's project is about to be deleted, at the end (service.mjs sweep): its held slates (and trash rows) the person
   * who left made alone are theirs again, so they go to their own trash with it. → how many.
   */
  const treeOf = async (projectId) => [projectId, ...(await projects.find({ rootId: projectId }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)]

  /**
   * While a class waits or is closing (service.mjs sweep, each day until it is deleted): its held slates (and trash rows)
   * a student touched are marked so (held.touched), as the names on them end and go before the class does. → how many.
   */
  async function markTouched(projectId) {
    if (!projectId) return 0
    const tree = await treeOf(projectId)
    let marked = 0
    for (const one of await slates.find({ projectId: { $in: tree }, heldOwnerId: { $exists: true }, 'held.touched': { $ne: true } }, { projection: { heldOwnerId: 1, revision: 1, studentTouched: 1 } }).toArray()) {
      if (await madeAlone(one._id, one.heldOwnerId, one.revision, one.studentTouched === true)) continue
      await slates.updateOne({ _id: one._id, heldOwnerId: one.heldOwnerId }, { $set: { 'held.touched': true } })
      marked += 1
    }
    if (slateTrash) {
      for (const one of await slateTrash.find({ projectId: { $in: tree }, heldOwnerId: { $exists: true }, 'held.touched': { $ne: true } }, { projection: { heldOwnerId: 1, 'slate.revision': 1, 'slate.studentTouched': 1 } }).toArray()) {
        if (await madeAlone(one._id, one.heldOwnerId, one.slate?.revision, one.slate?.studentTouched === true)) continue
        await slateTrash.updateOne({ _id: one._id, heldOwnerId: one.heldOwnerId }, { $set: { 'held.touched': true } })
        marked += 1
      }
    }
    return marked
  }

  async function beforeClassDeleted(projectId) {
    if (!projectId) return 0
    const tree = await treeOf(projectId)
    let back = 0
    for (const one of await slates.find({ projectId: { $in: tree }, heldOwnerId: { $exists: true } }, { projection: { heldOwnerId: 1, revision: 1, studentTouched: 1, 'held.touched': 1 } }).toArray()) {
      if (one.held?.touched || !(await madeAlone(one._id, one.heldOwnerId, one.revision, one.studentTouched === true))) continue
      await slates.updateOne({ _id: one._id, heldOwnerId: one.heldOwnerId }, { $set: { userId: one.heldOwnerId }, $unset: { heldOwnerId: '', held: '' }, $inc: { sharingRevision: 1 } })
      back += 1
    }
    if (slateTrash) {
      for (const one of await slateTrash.find({ projectId: { $in: tree }, heldOwnerId: { $exists: true } }, { projection: { heldOwnerId: 1, 'slate.revision': 1, 'slate.studentTouched': 1, 'held.touched': 1 } }).toArray()) {
        if (one.held?.touched || !(await madeAlone(one._id, one.heldOwnerId, one.slate?.revision, one.slate?.studentTouched === true))) continue
        await slateTrash.updateOne({ _id: one._id, heldOwnerId: one.heldOwnerId }, { $set: { userId: one.heldOwnerId, 'slate.userId': one.heldOwnerId }, $unset: { heldOwnerId: '', held: '' } })
        back += 1
      }
    }
    return back
  }

  /**
   * These slates go with a class its teacher ended: each is marked so (sharing/ended-class.mjs) and private, and its link goes
   * with its key, so an old address opens nothing, whatever is done with the slate later. Who is named on it stays. The trash
   * on both sides of the slates: one that goes in or comes out meanwhile is found on one of them.
   */
  async function shut(ids, classId) {
    for (const [stored, at] of [[slateTrash, 'slate.'], [slates, ''], [slateTrash, 'slate.']]) {
      if (!stored) continue
      const still = [{ [at + WENT_WITH_CLASS]: { $exists: false } }, { [`${at}options.isPublic`]: true }, { [`${at}options.isUnlisted`]: true }]
      const open = await stored.find({ _id: { $in: ids }, [`${at}options.isPublic`]: true }, { projection: Object.fromEntries(['_id', ...Object.keys(PICTURED)].map((field) => [at + field, 1])) }).toArray()
      const close = () => stored.updateMany({ _id: { $in: ids }, $or: still }, {
        $set: { [at + WENT_WITH_CLASS]: classId, [`${at}options.isPublic`]: false, [`${at}options.isUnlisted`]: false, [`${at}options.isPrivate`]: true },
        ...(stored === slates && { $inc: { sharingRevision: 1 } }),
      })
      // (one change for all of them, inside every public one's own)
      await open.reduce((change, one) => () => closing(at ? one.slate : one, change, { inTrash: Boolean(at) }), close)()
    }
    if (linkSecrets) await linkSecrets.deleteMany({ slateId: { $in: ids } })
    if (slateAccess) await slateAccess.deleteMany({ slateId: { $in: ids }, userId: null })
  }

  return Object.freeze({ shut, survey, settle, release, forgetOwner, markTouched, beforeClassDeleted, noStudentWrote })
}
