// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Shared links: one address for a slate that anyone can open without an account, in the forms its owner agreed to (a
// page, PNG, SVG, PDF, PowerPoint, the presentation). It shows the slate as it was when somebody who may share it said
// yes; sharing again puts the slate as it is now behind the same address. Turning it off ends every form at the next
// request, on every server: each open reads the link's row from the database, and nothing here keeps it.
//
// Collections (raw MongoDB driver collections, passed in):
//   sharedLinks         one row per link: { _id, slateId, shareId, ownerId, forms, in3d, copy, version, revision, deckKey,
//                       madeBy { userId, kind, name }, agentMade, createdAt, updatedAt, endsAt, opens, on, offAt, offBy }.
//                       One link that is on per slate (a unique index, server/indexes/shared-links.mjs). A link turned
//                       off keeps ids for OFF_KEEPS_MS, then only { _id, on: false }, so its address says so for good.
//   sharedLinkVersions  what a link shows, by link and version (versions.mjs), and its drawn files (files.mjs). gone: it is
//                       being removed, and takes no more files
// No Meteor: what it needs is passed in, so the tests run two servers over one database.
import { problem } from '../actions/errors.mjs'
import { ARCHIVE_SHARING, sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { projectCan } from '../../imports/api/common/project-roles.mjs'
import { copyAllowed } from '../../imports/api/common/viewer-copy.mjs'
import { AGENT_MADE_FIELD } from '../../imports/api/common/agent-made.mjs'
import { heldNotes } from '../../imports/api/common/waiting-notes.mjs'
import { LATE_FORMS, tooLargeIn } from './files.mjs'
import { askedCards, holdsQuiz } from './unanswered.mjs'
import { NO_DECK, deckKeyOf, hiddenNow, playerRow, shownRevision, versionContent } from './versions.mjs'

export const LINK_ID = /^[A-Za-z0-9]{22}$/
/** Every form a link can have, in the order they are told. present and pptx need a presentation. */
export const FORMS = Object.freeze(['view', 'png', 'svg', 'pdf', 'present', 'pptx'])
export const DECK_FORMS = Object.freeze(['present', 'pptx'])
const DAY = 24 * 60 * 60 * 1000
const CLAIM_MS = 10 * 60 * 1000 // how long a version's place stays taken by a server that stopped before its link showed it
const PAGE_HELD_MS = 5000
const PAGES_HELD = 100
const TOLD_HELD_MS = 10 * 60 * 1000
const TOLD_HELD = 200
const LATE_STATES = Object.fromEntries(LATE_FORMS.map((form) => [`files.${form}.state`, 1]))
const HOW_DRAWN = { leftOut: 1, 'files.png.app': 1, 'files.svg.app': 1 }
const FILE_NAMES = { png: 'PNG', svg: 'SVG', pdf: 'PDF', pptx: 'PowerPoint' }
const PAGE_FIELDS = Object.freeze({ name: 1, background: 1, page: 1, 'files.png': 1, ...LATE_STATES })
export const OFF_KEEPS_MS = 30 * DAY
export const MAX_ENDS_MS = 5 * 366 * DAY
export const MAX_LISTED = 200

export const LINK_WORDS = Object.freeze({
  off: 'This link was turned off.',
  ended: 'This link has ended.',
  unknown: "This link doesn't work. Check that you copied all of it.",
  unavailable: "This link isn't available.",
  paused: "This link isn't available.",
  notHere: 'Shared links are turned off on this server.',
  mayNot: "Only the slate's owner, or the owner or a manager of its project, can share it with a link.",
  course: 'This slate is part of a course. Share the course instead.',
  guest: 'Create an account to share a slate with a link.',
  copyOff: 'The owner of this slate turned off copying, so its link cannot offer a copy.',
  noCopies: 'Copying from a shared link is a part of Slatebox Cloud. This link can be shared without it.',
  no3d: "3D isn't on here.",
  noSvg: 'This slate is too large for an SVG. Share it without the SVG.',
  changed: 'The slate changed since this link was made or brought up to date.',
  meanwhile: 'This link changed while it was being updated. Look at the slate\'s links and try again.',
  gone: 'There is no link like that of yours to turn off. It may be off already.',
})

const FORM_WORDS = { view: 'a page with the drawing', png: 'a PNG', svg: 'an SVG', pdf: 'a PDF', present: 'the presentation', pptx: 'a PowerPoint file' }
const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
/** What stops when a link is turned off: its files and its presentation too, where it has them. */
const besidePage = (forms) => listed([...(forms.some((form) => !['view', 'present'].includes(form)) ? ['files'] : []), ...(forms.includes('present') ? ['presentation'] : [])])
const quoted = (name) => `"${String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled slate'}"`
/** What a yes to turning a link off agrees to; and the same for a published presentation (links.turnOff takes both). */
export const turnOffWords = ({ name, forms }) => {
  const more = besidePage(forms)
  return `The link to ${quoted(name)} stops working for everyone who has it${more && `, with its ${more}`}. The slate stays.`
}
export const unpublishWords = ({ name }) => `The published presentation ${quoted(name)} stops playing for everyone who has its link. The slate and the presentation stay.`
/** What is said once it is off: plain, and with no name from the slate, since agents pass it on as it is. */
export const turnedOffWords = ({ forms }) => {
  const more = besidePage(forms)
  return `The link is off: it no longer opens for anyone${more && `, and its ${more} went with it`}. The slate stays.`
}
export const UNPUBLISHED_WORDS = 'The presentation is no longer published: its link no longer plays it for anyone. The slate and the presentation stay.'
export const inOrder = (forms) => FORMS.filter((form) => forms.includes(form))
const day = (date) => new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })

/** What a yes agrees to, in words: what opens, for whom, whether they can copy it, and what is left out. */
export function agreementWords({ name, forms, copy, endsAt, photos, shortened = 0, missing = null, waiting = 0, cleared = false, untold = false, protectedInvite = false, update = false }) {
  const said = [
    `Anyone with the link can open ${quoted(name)} as it is now, without an account: ${listed(forms.map((form) => FORM_WORDS[form]))}.`,
    copy ? 'They can make their own copy.' : 'They cannot make a copy.',
    endsAt ? `It works until ${day(endsAt)} or until it is turned off.` : 'It works until it is turned off.',
  ]
  if (update) said.push('The address stays the same.')
  if (photos) said.push(photos === 1 ? "One note's photo is left out." : `The photos on ${photos} notes are left out.`)
  // (what the server draws; the copy and the presentation have every note: versions.mjs)
  const less = Object.entries(missing || {}).filter(([, { shown, of }]) => shown < of).map(([what, { shown, of }]) => `${shown.toLocaleString('en-US')} of ${of.toLocaleString('en-US')} ${what}`)
  if (less.length) said.push(`The drawing and its files show only ${listed(less)}: this slate is larger than one picture holds.`)
  if (shortened) said.push(`The presentation and any copy have only the beginning of the words on ${shortened === 1 ? '1 note' : `${shortened} notes`}, which are very long.`)
  // (left out whether the board is answered or not: it may be cleared tomorrow, and the link lasts)
  if (waiting) said.push(waiting === 1 ? '1 note that a board shows only once it is answered is left out.' : `${waiting} notes that a board shows only once it is answered are left out.`)
  if (cleared) said.push('A quiz on it is shown unanswered, whatever answers lie on it now.')
  if (untold) said.push('Steps, titles and captions made around a quiz on it that could give an answer away are left out.')
  if (protectedInvite) said.push('This link does not ask for the password or end date of the invite link.')
  return said.join(' ')
}

/**
 * slates, users: raw collections. projectRoleOf(board, { _id }, { token }) and inArchive(board): the sharing rule's own.
 * goesWithClass(board): whether it goes with a class its teacher ended (roster/service.mjs goesWithEndedClass).
 * deckOf(shareId, principal, slate): the presentation a reader would play, with steps, or null. plain(slate): its values
 * made plain. inviteOf(slate): { protected } of its invite link, or null. solids(): whether 3D is on here. copies():
 * whether visitors may be offered a copy here at all (a self-hosted server's guests are its company's own).
 * draw(principal, content, forms, keep): the files made at once, each given to keep({ form, bytes, width, height }) in turn;
 * → the forms that can never be made.
 * files: createLinkFiles (files.mjs). on(): whether shared links run here. count: { made, off }(link, principal), the counters (counting.mjs).
 */
export function createSharedLinks({
  links, versions, slates, users, files, draw,
  projectRoleOf = null, inArchive = async () => false, goesWithClass = async () => false, deckOf = async () => null, plain = async (slate) => slate, inviteOf = async () => null,
  solids = () => false, copies: offered = () => true, on = () => true, linksName = 'sharedLinks', newId, now = Date.now, count = {}, log = () => {},
}) {
  const versionId = (linkId, version) => `${linkId}:${version}`
  const tell = (what, ...args) => { try { count[what]?.(...args) } catch { /* a counter is never in the way */ } }

  // ---- who may ---------------------------------------------------------------------------------------------------------

  /** Whoever may change the slate's own link may share it: its owner, or the owner or a manager of its project. */
  async function mayShare(principal, board) {
    if (!principal?.userId || !board) return false
    if (board.userId === principal.userId) return true
    if (!board.projectId || !projectRoleOf) return false
    return projectCan(await projectRoleOf(board, { _id: principal.userId }, { token: principal.kind === 'agent' }), 'share')
  }

  const PERSON = { classroom: 1, isAnonymous: 1, isDisabled: 1 }
  const peopleOf = async (ids) => {
    const wanted = [...new Set(ids.filter((id) => typeof id === 'string' && id))]
    const found = wanted.length ? await users.find({ _id: { $in: wanted } }, { projection: PERSON }).toArray() : []
    return new Map(found.map((user) => [user._id, user]))
  }
  const refusalFor = (user, board, archived) => sharingRefusal({ user, board, inArchive: archived, kind: 'publicLink' })

  /** Why this may not be shared with a link by this person now, or null. The class and school rules come first. */
  async function refusal(principal, board) {
    if (!on()) return problem(501, 'not_available', LINK_WORDS.notHere)
    if (!(await mayShare(principal, board))) return problem(403, 'forbidden', LINK_WORDS.mayNot)
    const people = await peopleOf([principal.userId, board.userId])
    const [me, owner] = [people.get(principal.userId), people.get(board.userId)]
    if (!me || !owner || me.isAnonymous || owner.isAnonymous) return problem(403, 'registration_required', LINK_WORDS.guest)
    // (a slate that goes with an ended class is shared no more than one of a class of a past term)
    const archived = Boolean(board.projectId) && Boolean((await inArchive(board)) || (await goesWithClass(board)))
    for (const user of [me, owner]) {
      const said = refusalFor(user, board, archived)
      if (said) return problem(said.status, said.code, said.message)
    }
    if (board.options?.learn?.compiled) return problem(409, 'course_slate', LINK_WORDS.course)
    return null
  }

  // ---- reading a link --------------------------------------------------------------------------------------------------

  // A class slate held for a teacher who left the school's roster (roster/held-slates.mjs): what was shared before that is
  // over, whoever made the link. One that whoever has the class makes afterwards is theirs.
  const fromBefore = (link, held) => link.ownerId === held.ownerId || (Boolean(held.at) && +new Date(link.updatedAt) <= +new Date(held.at))
  const ended = (row) => Boolean(row.endsAt) && +new Date(row.endsAt) <= now()
  /** The slate's link that is on, or null. One that has ended still counts here (its row holds the slate's place). */
  const linkOf = (slateId) => links.findOne({ slateId, on: true })

  /**
   * One open of an address, asked of the database every time: → { state: 'on', link, slate }, or the state alone:
   * off, ended, unknown, paused (a board of the slate hides a note by now that the link still shows, or asks about a card that
   * the link shows as it lay before it was asked: it opens again once
   * the board is answered or the link brought up to date), unavailable (the slate is gone or in the trash, its owner's account doesn't stand, or a class
   * or school rule no longer lets this be public). Why it is unavailable or paused is never said to a visitor.
   */
  async function open(linkId) {
    if (typeof linkId !== 'string' || !LINK_ID.test(linkId)) return { state: 'unknown' }
    const link = await links.findOne({ _id: linkId })
    if (!link) return { state: 'unknown' }
    if (!link.on) return { state: link.ended ? 'ended' : 'off' }
    if (ended(link)) return { state: 'ended' }
    if (!on()) return { state: 'unavailable' }
    const slate = await slates.findOne({ _id: link.slateId }, { projection: { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, heldOwnerId: 1, 'held.at': 1, 'options.allowCopy': 1, 'options.learn': 1, 'creative.model': 1, boards: 1 } })
    // (held: from the moment the slate changes hands, before endHeld has closed the link)
    // (heldOwnerId null: the person it was held for deleted their account)
    if (!slate || (slate.heldOwnerId !== undefined && fromBefore(link, { ownerId: slate.heldOwnerId, at: slate.held?.at }))) return { state: 'unavailable' }
    const people = await peopleOf([slate.userId, link.madeBy?.userId])
    const owner = people.get(slate.userId)
    if (!owner || owner.isDisabled || owner.isAnonymous) return { state: 'unavailable' }
    const archived = Boolean(slate.projectId) && Boolean(await inArchive(slate))
    // the maker too, while their account exists: a student's link stops, whoever owns the slate
    for (const user of people.values()) if (refusalFor(user, slate, archived)) return { state: 'unavailable' }
    // (asked at every open, as the rest is: a board may be cleared, or made to hide a note, at any moment)
    const asked = askedCards(slate), untried = new Set(asked.length ? (await versionOf(link, { untried: 1 }))?.untried : [])
    const shut = [...hiddenNow(slate), ...asked.filter((id) => !untried.has(id))]
    if (shut.length && await versions.findOne({ _id: versionId(link._id, link.version), noteIds: { $in: shut } }, { projection: { _id: 1 } })) return { state: 'paused', link, slate }
    return { state: 'on', link, slate }
  }

  /** The version an open link shows. fields: a projection (a file's open reads no content). */
  const versionOf = (link, fields) => versions.findOne({ _id: versionId(link._id, link.version) }, fields ? { projection: fields } : {})
  /**
   * What an open link can't give, or not yet: { never, unsure, leftOut }. never: the forms that can never be made (the slate was too
   * large for them when somebody asked), offered nowhere. unsure: the SVG of a large slate that nobody asked for yet: only
   * then is it known whether it is too large to be a file.
   */
  const notMade = async (link) => {
    const version = await versionOf(link, { ...LATE_STATES, ...HOW_DRAWN })
    const never = tooLargeIn(version)
    return { never, unsure: ['svg'].filter((form) => link.forms.includes(form) && !never.includes(form) && version && version.files?.[form]?.state !== 'ready'), leftOut: leftOutOf(link, version) }
  }
  /** What the files the server draws leave out: of all of them, or named, where the app's own pictures stand for the others. */
  function leftOutOf(link, version) {
    const drawn = link.forms.filter((form) => FILE_NAMES[form] && !version?.files?.[form]?.app)
    const some = version?.files?.png?.app ? `${listed(drawn.map((form) => FILE_NAMES[form]))}: ` : ''
    return drawn.length || !version?.files?.png?.app ? (version?.leftOut || []).map((words) => some + words) : []
  }
  /**
   * What the link's page shows (versions.mjs page), and nothing of the slate itself: a page's open never reads the copy.
   * Visitors who come within a few seconds share one read; each has asked whether the link is on first (open).
   */
  const pages = new Map() // version id → { until, read }, the oldest first
  function pageVersionOf(link) {
    const id = versionId(link._id, link.version)
    const held = pages.get(id)
    if (held && held.until > now()) return held.read
    pages.delete(id)
    if (pages.size >= PAGES_HELD) pages.delete(pages.keys().next().value)
    const page = { until: now() + PAGE_HELD_MS, read: versionOf(link, PAGE_FIELDS) }
    const letGo = () => { if (pages.get(id) === page) pages.delete(id) }
    page.read.then((version) => { if (!version) letGo() }, letGo)
    pages.set(id, page)
    return page.read
  }
  /** Whether people may copy what an open link shows: agreed to with the link, and the owner's own switch still allows it. */
  const copyOf = ({ link, slate }) => link.copy === true && offered() && copyAllowed(slate.options)
  /** What the player plays for an address: { link, slate, presentation }, or null: off, or a link without its presentation. */
  async function playing(linkId) {
    const opened = await open(linkId)
    if (opened.state !== 'on' || !opened.link.forms.includes('present')) return null
    const presentation = playerRow(await versionOf(opened.link, { picture: 0, page: 0, slides: 0, files: 0 }))
    return presentation && { ...opened, presentation }
  }

  // ---- sharing ---------------------------------------------------------------------------------------------------------

  const wholeOf = async (slate, row) => await versionContent({ slate: await plain(slate), row })
  // What the question says of a slate takes all of it to work out, and is asked for more than once around one yes (the action's
  // check, its question, both again with the yes). Kept for a slate that was not saved since: a name and a few counts, never
  // its content. share() always reads the slate as it is.
  const told = new Map() // slate id → { key, until, words }, the oldest first
  async function toldOf(slate, row) {
    const key = Number.isFinite(slate.revision) ? JSON.stringify([slate.revision, slate.lastSaved ?? null, slate.options?.name ?? null, deckKeyOf(row)]) : null
    const held = told.get(slate._id)
    if (key && held?.key === key && held.until > now()) return held.words
    const { name, photos, shortened, missing, waiting, cleared, untold } = await wholeOf(slate, row)
    told.delete(slate._id)
    if (told.size >= TOLD_HELD) told.delete(told.keys().next().value)
    if (key) told.set(slate._id, { key, until: now() + TOLD_HELD_MS, words: { name, photos, shortened, missing, waiting, cleared, untold } })
    return { name, photos, shortened, missing, waiting, cleared, untold }
  }

  /**
   * What sharing would do now, before anything is made: the forms, the choices, the presentation, the words of the yes
   * and `edit`, which names exactly what was agreed to (the slate's revision, the presentation, the forms, the choices),
   * so a yes never covers a slate that changed after the question (shownRevision: a save that changes nothing a link shows is
   * not one). contentOf: what the link would show (wholeOf), or only what the words say of it (toldOf).
   */
  async function planned(contentOf, principal, slate, { forms, copy, in3d, endsAt } = {}) {
    const said = await refusal(principal, slate)
    if (said) throw said
    const kept = await linkOf(slate._id)
    const existing = kept && !ended(kept) ? kept : null
    const row = await deckOf(slate.shareId, principal, slate)
    const asked = Array.isArray(forms) && forms.length ? inOrder(['view', ...forms]) : (existing ? inOrder(existing.forms) : FORMS).filter((form) => row || !DECK_FORMS.includes(form))
    if (!row && asked.some((form) => DECK_FORMS.includes(form))) throw problem(409, 'no_presentation', NO_DECK)
    if (copy === true && !offered()) throw problem(409, 'copy_off', LINK_WORDS.noCopies)
    const allowed = offered() && copyAllowed(slate.options)
    if (copy === true && !allowed) throw problem(409, 'copy_off', LINK_WORDS.copyOff)
    const copies = allowed && (typeof copy === 'boolean' ? copy : existing ? existing.copy === true : slate.options?.isPublic === true)
    const flat = in3d === undefined ? existing?.in3d === true : in3d
    if (in3d === true && !solids()) throw problem(409, 'no_3d', LINK_WORDS.no3d)
    let ends = existing?.endsAt ? new Date(existing.endsAt) : null
    if (endsAt !== undefined) {
      ends = endsAt === null ? null : new Date(endsAt)
      if (ends && (Number.isNaN(+ends) || +ends <= now() || +ends > now() + MAX_ENDS_MS)) throw problem(400, 'invalid_request', 'Give an end date in the future, at most five years from now.')
    }
    const wantsDeck = asked.some((form) => DECK_FORMS.includes(form))
    const content = await contentOf(slate, wantsDeck ? row : null)
    const invite = await inviteOf(slate)
    const terms = { forms: asked, copy: copies, in3d: Boolean(flat) && solids(), endsAt: ends }
    return {
      ...terms, existing, content, stale: kept && !existing ? kept : null,
      deckKey: wantsDeck ? deckKeyOf(row) : null,
      revision: shownRevision(slate),
      edit: JSON.stringify([existing?._id ?? null, shownRevision(slate), wantsDeck ? deckKeyOf(row) : null, terms.forms, terms.copy, terms.in3d, ends ? ends.toISOString() : null]),
      say: agreementWords({ name: content.name, ...terms, photos: content.photos, shortened: content.shortened, missing: content.missing, waiting: content.waiting, cleared: content.cleared, untold: content.untold, protectedInvite: Boolean(invite?.protected), update: Boolean(existing) }),
    }
  }

  /** Everything about it, with the content. */
  const plan = (principal, slate, input) => planned(wholeOf, principal, slate, input)
  /** What the person is asked: { edit, say }, or the refusal. */
  const ask = async (principal, slate, input) => {
    const { edit, say } = await planned(toldOf, principal, slate, input)
    return { edit, say }
  }

  /** claim: only the row of that share (a later one may have taken its place). */
  const dropVersion = async (id, claim) => {
    const its = { _id: id, ...(claim && { claim }) }
    // closed first: from here on the row takes no file that is still being made (files.mjs start, putPictures), so what it
    // names now is all there is, and who made one finds it refused and removes it
    const row = await versions.findOneAndUpdate(its, { $set: { gone: true } }, { projection: { files: 1 }, returnDocument: 'after', includeResultMetadata: false })
    if (!row) return
    // the files before the row: a row still there names what is left to remove (sweep)
    await files.removeAll(row.files)
    await versions.deleteOne(its)
  }
  const dropOthers = async (linkId, keep = null) => {
    const rows = await versions.find({ linkId }, { projection: { _id: 1 } }).toArray()
    for (const row of rows) if (row._id !== keep) await dropVersion(row._id)
  }

  /**
   * A server that stopped between keeping a version and putting its link on it left the place taken, and nobody could bring the
   * link up to date before the sweep. After CLAIM_MS it is free: → whether it is now. The link shows its last whole version all the while.
   */
  async function freed(id, linkId, version) {
    const row = await versions.findOne({ _id: id }, { projection: { claim: 1, claimedAt: 1 } })
    if (!row) return true
    if (!row.claim || now() - +new Date(row.claimedAt) < CLAIM_MS) return false
    const link = await links.findOne({ _id: linkId }, { projection: { version: 1 } })
    if (!(link?.version < version)) return false
    await dropVersion(id, row.claim)
    return true
  }

  /**
   * Make the slate's link, or put the slate as it is now behind the one it has. Everything is drawn and kept before the
   * address shows it, so a failure on the way changes nothing. → the link's row.
   */
  async function share(principal, slate, input = {}) {
    const agreed = await plan(principal, slate, input)
    const { existing, content } = agreed
    const at = new Date(now())
    const linkId = existing?._id ?? newId()
    const stored = {}
    let leftOut = []
    let forms = agreed.forms
    // each file is in the store before the next is drawn, so a very large slate's are never held together. A row names them
    // until the version does: what a server that stops half way leaves is the sweep's
    const making = `${linkId}:making:${newId()}`
    await versions.insertOne({ _id: making, linkId, slateId: slate._id, madeAt: at, files: {} })
    try {
      const never = await draw(principal, content, forms, async (file) => {
        const kept = await files.keep(file)
        if (file.leftOut) ({ leftOut } = file)
        stored[file.form] = kept
        await versions.updateOne({ _id: making }, { $set: { [`files.${file.form}`]: kept } })
      })
      // a slate too large for an SVG: refused where somebody asked for one, else shared without it
      if (never.includes('svg')) {
        if (input.forms?.includes('svg')) throw problem(413, 'too_large', LINK_WORDS.noSvg)
        forms = forms.filter((form) => form !== 'svg')
      }
      if (agreed.stale) await close(agreed.stale, { by: null, ended: true })
      // before the version stands, never after: two rows naming one file would let the sweep take it from the link
      await versions.deleteOne({ _id: making })
    } catch (error) {
      await files.removeAll(stored).then(() => versions.deleteOne({ _id: making })).catch((failed) => log('[shared-links] files of a link that was not made are left for the sweep', failed?.message))
      throw error
    }
    const version = existing ? existing.version + 1 : 1
    const id = versionId(linkId, version)
    const { name, slate: copy, picture, page, deck, slides, background, photos, noteIds, untried } = content
    // the version's place is taken for as long as it takes to put the link on it, a moment: `claim` says by whom, `claimedAt` when
    const claim = newId(), claimedAt = new Date(now())
    const base = { _id: id, claim, claimedAt, linkId, version, slateId: slate._id, name, madeAt: at, slate: copy, picture, page, deck, slides, background, photos, noteIds, untried, ...(leftOut.length && { leftOut }) }
    const taking = () => versions.insertOne({ ...base, files: stored })
    try {
      await taking().catch(async (error) => {
        if (error?.code !== 11000 || !(await freed(id, linkId, version))) throw error
        await taking()
      })
    } catch (error) {
      await files.removeAll(stored)
      if (error?.code === 11000) throw problem(409, 'link_changed', LINK_WORDS.meanwhile)
      throw error
    }
    const agent = principal.kind === 'agent'
    const madeBy = { userId: principal.userId, kind: agent ? 'agent' : 'person', name: agent ? String(principal.tokenName || '').slice(0, 80) || null : null }
    const set = {
      forms, copy: agreed.copy, in3d: agreed.in3d, endsAt: agreed.endsAt, version, revision: agreed.revision, deckKey: agreed.deckKey,
      madeBy, agentMade: agent || Boolean(slate.options?.[AGENT_MADE_FIELD]), ownerId: slate.userId, updatedAt: at,
    }
    let row
    if (existing) {
      // only over the version it was planned on, and only while it is on: a link turned off meanwhile stays off
      // (and never by a server that stood still so long that its place may be another's by now)
      row = now() - +claimedAt > CLAIM_MS / 2 ? null : await links.findOneAndUpdate({ _id: linkId, on: true, version: existing.version }, { $set: set }, { returnDocument: 'after', includeResultMetadata: false })
      if (!row) {
        await dropVersion(id, claim)
        throw problem(409, 'link_changed', LINK_WORDS.meanwhile)
      }
    } else {
      row = { _id: linkId, slateId: slate._id, shareId: slate.shareId, ...set, createdAt: at, opens: 0, on: true }
      try {
        await links.insertOne(row)
      } catch (error) {
        await dropVersion(id)
        if (error?.code === 11000) throw problem(409, 'link_changed', LINK_WORDS.meanwhile)
        throw error
      }
      // the slate was deleted for good meanwhile: nobody else would remove what was just made
      const still = await slates.findOne({ _id: slate._id }, { projection: { _id: 1, projectId: 1 } })
      if (!still) {
        await close(row, { bare: true })
        throw problem(404, 'not_found', 'Slate not found or unavailable.')
      }
      // its class was ended meanwhile: the end may have looked for its links before this one stood
      if (still.projectId && (await goesWithClass(still))) {
        await close(row)
        throw problem(409, 'read_only', ARCHIVE_SHARING)
      }
    }
    // what the address showed before goes, once the new version stands behind it
    await dropOthers(linkId, id).catch((error) => log('[shared-links] an older version is left for the sweep', error?.message))
    if (!existing) tell('made', row, principal)
    return row
  }

  /** What somebody named to turn off: a link's id as it is, or a slate's share id → the link it has. */
  async function idFor(named) {
    if (typeof named !== 'string') return null
    if (LINK_ID.test(named) && (await links.findOne({ _id: named }, { projection: { _id: 1 } }))) return named
    const slate = await slates.findOne({ shareId: named }, { projection: { _id: 1 } })
    return (slate && (await linkOf(slate._id)))?._id ?? null
  }

  // ---- turning off -----------------------------------------------------------------------------------------------------

  const CONTENT = ['forms', 'copy', 'in3d', 'version', 'revision', 'deckKey', 'madeBy', 'agentMade', 'createdAt', 'updatedAt', 'endsAt', 'opens', 'shareId']
  /** The row says off first, so no server answers the address again; then what it showed goes. bare: no ids either. */
  async function close(row, { by = null, bare = false, ended: over = false } = {}) {
    const drop = bare ? [...CONTENT, 'slateId', 'ownerId', 'offAt', 'offBy'] : CONTENT
    const set = { on: false, ...(over && { ended: true }), ...(!bare && { offAt: new Date(now()), offBy: by }) }
    const { matchedCount } = await links.updateOne(bare ? { _id: row._id } : { _id: row._id, on: true }, { $set: set, $unset: Object.fromEntries(drop.map((key) => [key, ''])) })
    // the address is off already; a file the store could not remove now is the sweep's
    await dropOthers(row._id).catch((error) => log('[shared-links] files are left for the sweep', error?.message))
    return matchedCount > 0
  }

  /** The link that is on, by its id, for whoever may share its slate: { row, board }. Anybody else's reads as none. */
  async function theirs(principal, linkId) {
    const row = typeof linkId === 'string' && LINK_ID.test(linkId) ? await links.findOne({ _id: linkId, on: true }) : null
    const board = row && await slates.findOne({ _id: row.slateId }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, revision: 1, recentTouches: 1, 'options.id': 1, 'options.name': 1, 'options.learn.compiled': 1, 'creative.model': 1, boards: 1 } })
    if (!row || !board || !(await mayShare(principal, board))) throw problem(404, 'not_found', LINK_WORDS.gone)
    return { row, board }
  }

  /** What turning this link off would do, read without doing it: { linkId, say }. A refusal is turnOff's own. */
  async function planOff(principal, linkId) {
    const { row, board } = await theirs(principal, linkId)
    return { linkId: row._id, say: turnOffWords({ name: board.options?.name, forms: row.forms }) }
  }

  /** Turn a link off: whoever may share the slate may, always (taking access away asks no class or school rule). */
  async function turnOff(principal, linkId) {
    const { row, board } = await theirs(principal, linkId)
    if (await close(row, { by: principal.userId })) tell('off', row, principal)
    return { linkId: row._id, shareId: board.shareId, say: turnedOffWords({ forms: row.forms }) }
  }

  // ---- a person's links ------------------------------------------------------------------------------------------------

  /** The links that are on of the slates this person owns, and the ones they made on a project's slates they may still share. */
  async function mine(principal) {
    const owned = (await slates.find({ userId: principal.userId }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    const rows = await links.find({ on: true, $or: [{ slateId: { $in: owned } }, { 'madeBy.userId': principal.userId }] }, { sort: { updatedAt: -1 }, limit: MAX_LISTED }).toArray()
    if (!rows.length) return []
    const boards = new Map((await slates.find({ _id: { $in: rows.map((row) => row.slateId) } }, { projection: { _id: 1, shareId: 1, userId: 1, projectId: 1, revision: 1, recentTouches: 1, 'options.name': 1 } }).toArray()).map((slate) => [slate._id, slate]))
    const out = []
    for (const row of rows) {
      const slate = boards.get(row.slateId)
      if (slate && !ended(row) && (await mayShare(principal, slate))) out.push({ row, slate })
    }
    return out
  }

  /**
   * Whether this person may put pictures of the slate behind their link, asked before anything they sent is read: their own
   * link, the version they just made, a drawing of that slate. → the link's row, or a refusal is thrown.
   */
  async function mayPutPictures(principal, linkId, version, { drawnFrom } = {}) {
    const { row, board } = await theirs(principal, linkId).catch((error) => { if (error?.status === 404) return {}; throw error })
    if (!row || principal?.kind !== 'person' || row.version !== version || row.madeBy?.userId !== principal.userId || row.madeBy.kind !== 'person') throw problem(404, 'not_found', LINK_WORDS.gone)
    if (board.options?.id !== drawnFrom) throw problem(409, 'another_slate', 'That is a picture of another slate.')
    // drawn from a slate somebody changed after the yes: it may show what nobody agreed to (the page asks: api/client/sharedLinks.js)
    if (shownRevision(board) !== (row.revision ?? 0)) throw problem(409, 'slate_changed', LINK_WORDS.changed)
    // a browser draws an answered board's notes, and a quiz with the answers of whoever looks at it (a course's own too, which
    // are not on the slate), and a link never shows either: the server's own drawing stands
    if (heldNotes({ ...board, nodes: [] }).size || holdsQuiz(board)) throw problem(409, 'board_notes', 'The link keeps its own pictures of this slate.')
    const said = await refusal(principal, board)
    if (said) throw said
    return row
  }

  /**
   * The app's own pictures of the slate, sent by the browser of the person who just shared it: they show the photos the
   * server's drawing leaves out. Only over the version that person made, while it stands. pictures: files.keep's input. drawnFrom: the id of the slate that browser drew
   * (its options.id): another slate's drawing is never kept.
   */
  async function putPictures(principal, linkId, version, pictures, { drawnFrom } = {}) {
    const row = await mayPutPictures(principal, linkId, version, { drawnFrom })
    for (const picture of pictures) {
      if (picture.form !== 'card' && picture.form !== 'png' && !row.forms.includes(picture.form)) continue
      const file = await files.keep(picture)
      const before = await versions.findOneAndUpdate({ _id: versionId(row._id, version), gone: { $ne: true } }, { $set: { [`files.${picture.form}`]: { ...file, app: true }, photos: 0 } }, { returnDocument: 'before', includeResultMetadata: false, projection: { files: 1 } })
      await files.removeAll({ old: before ? before.files?.[picture.form] : file }).catch((error) => log('[shared-links] an older picture is left', error?.message))
      if (!before) throw problem(409, 'link_changed', LINK_WORDS.meanwhile)
    }
    pages.delete(versionId(row._id, version))
  }

  /** One more open by a person: a total, never who or when. */
  const opened = (linkId) => links.updateOne({ _id: linkId, on: true }, { $inc: { opens: 1 } })

  // ---- life around it --------------------------------------------------------------------------------------------------

  /** Slates deleted for good: their links say off for good, with nothing kept but the address. */
  async function slatesRemoved(ids) {
    for (const row of await links.find({ slateId: { $in: ids } }, { projection: { _id: 1 } }).toArray()) await close(row, { bare: true })
    for (const row of await versions.find({ slateId: { $in: ids } }, { projection: { _id: 1 } }).toArray()) await dropVersion(row._id)
  }

  /**
   * Class slates whose owner left the school's roster (roster/held-slates.mjs), in the trash or not: the links shared before
   * they were held end. held: [{ slateId, ownerId (who left), at (since when it is held), left?(userId): whether somebody who
   * had the slate after them, and shared it, has left too }]. → the slates whose link ended.
   */
  async function endHeld(held) {
    const bySlate = new Map(held.map((one) => [one.slateId, one]))
    const over = []
    for (const link of await links.find({ slateId: { $in: [...bySlate.keys()] }, on: true }).toArray()) {
      const one = bySlate.get(link.slateId)
      if ((fromBefore(link, one) || (await one.left?.(link.ownerId))) && (await close(link))) over.push(link.slateId)
    }
    return over
  }

  /** Slates that go with a class its teacher ended (roster/service.mjs endLinksOf), in the trash or not: their links stop, whoever made them. */
  async function endOn(slateIds) {
    for (const link of await links.find({ slateId: { $in: slateIds }, on: true }).toArray()) await close(link)
  }

  /** An account removed: its name and id go from links on slates that stay (another person's, or handed over). */
  async function accountRemoved(userId) {
    await links.updateMany({ 'madeBy.userId': userId }, { $set: { 'madeBy.userId': null, 'madeBy.name': null } })
    await links.updateMany({ offBy: userId }, { $set: { offBy: null } })
    for (const row of await links.find({ ownerId: userId }, { projection: { _id: 1, slateId: 1, on: 1 } }).toArray()) {
      const slate = await slates.findOne({ _id: row.slateId }, { projection: { userId: 1 } })
      // the slate went with the account, or has a new owner
      if (!slate || slate.userId === userId) await close(row, { bare: true })
      else await links.updateOne({ _id: row._id }, { $set: { ownerId: slate.userId } })
    }
  }

  /** Once a day: ids off long ago go, links that ended long ago are closed, and what a stopped server left is removed. */
  async function sweep() {
    const long = new Date(now() - OFF_KEEPS_MS)
    for (const row of await links.find({ on: false, offAt: { $lt: long } }, { projection: { _id: 1 }, limit: 1000 }).toArray()) await close(row, { bare: true })
    for (const row of await links.find({ on: true, endsAt: { $lt: long } }, { limit: 1000 }).toArray()) await close(row, { ended: true })
    // a version nothing shows: a share that stopped half way, or an older one that could not be removed then
    const left = await versions.aggregate([
      { $match: { madeAt: { $lt: new Date(now() - DAY) } } },
      { $project: { linkId: 1, version: 1 } },
      { $lookup: { from: linksName, localField: 'linkId', foreignField: '_id', as: 'link' } },
      { $match: { $expr: { $not: { $and: [{ $eq: [{ $first: '$link.on' }, true] }, { $eq: [{ $first: '$link.version' }, '$version'] }] } } } },
      { $project: { _id: 1 } },
      { $limit: 1000 },
    ]).toArray()
    for (const row of left) await dropVersion(row._id)
  }

  return { on, mayShare, refusal, plan, ask, share, open, linkOf, versionOf, pageVersionOf, notMade, playing, copyOf, isEnded: ended, planOff, turnOff, idFor, mine, opened, mayPutPictures, putPictures, slatesRemoved, endHeld, endOn, accountRemoved, sweep, versionId }
}
