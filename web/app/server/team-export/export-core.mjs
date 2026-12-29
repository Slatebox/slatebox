// "Export everything": the lines of one team's archive (format.mjs), read from the database a
// document at a time. Takes MongoDB driver collections, so the same code runs under Meteor
// (meteor.js) and in the tests.
//
// What is the team's: the team document, the people in the team (never a guest),
// the slates whose orgId is the team, and what hangs off those slates. An uploaded file is the
// team's when a member uploaded it or it is a picture of one of the team's slates; a slate that
// shows another team's file keeps its address and the file stays where it is.
import { itemMark } from '../classroom/class-mark.mjs'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { LIMITS, NOT_IN_A_FILE, ROSTER_STAYS, STUDENTS_STAY, canonicalJson, contentHash, gradedBoards, nameIn, scrubSecrets, uploadKey, urlsIn } from './format.mjs'
import { MAX_ADDRESS, originalOf, pictureOnly } from '../../imports/api/common/design/cutout-address.mjs'
import { decodeUseKeys } from '../methods/ai/connection-store.mjs'
import { activeMemberships, asMemberOf, turnedOffIn, withMembers } from '../teams/memberships.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { isClassesTeamDoc } from '../teams/classes-team.mjs'
import { BEFORE_STYLE, HELD_WORDS, PRESENTATION_HIDDEN, PUBLISHED_AS, SLATE_HIDDEN } from '../../imports/api/common/presentation-private.mjs'
import { withPageTouches } from '../../imports/api/common/touches.mjs'
import { markToTake, publishedAndChanged } from '../methods/published-deck.mjs'
import { wordsPattern } from '../../imports/api/common/search-fold.mjs'
import { AUTO } from '../slate-versions/auto.mjs'

const BATCH = 500
// One file goes along under each address the team's slates name it by (a cut-out photo has two: with the photo it was made from
// after '#', and without), up to this many: its bytes are in the archive once for each.
const ADDRESSES = 4
const LIBRARY_KINDS = ['component', 'slate', 'presentation', 'infographic']
const chunks = (list, size = BATCH) => {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value), 'utf8')

/**
 * db: { organizations, users, permissions, slates, snapshots, events, comments, presentations,
 *       presentationChats, slateAccess, orgSettings, providerKeys, aiChoices, apiTokens,
 *       libraryItems?, libraryVersions? }
 * readFile(key, maxBytes) → Buffer | null: an uploaded file's bytes (null when it is gone).
 * classCopyMark({ slateId } | { shareId }): { classCopy: true } for a class slate or a copy of one: it, and a library item made
 * from it, travel with pictureSearch 'off', as a team that turned the search off does ('unknown' where nobody can tell). Given, the
 * exporter's classMarks goes into the head: every slate and item was asked, and one that says nothing is not a class's.
 * cloudUrl: where uploads are served from. adminClaims: the claim ids a role may be.
 */
export function createTeamExporter({ db, readFile, cloudUrl, limits = LIMITS, now = Date.now, uberClaim = 'uberMensch', classCopyMark = null }) {
  const said = (mark) => mark && { pictureSearch: mark === true ? 'off' : 'unknown' }
  const searchOff = async (of) => said((await classCopyMark?.(of))?.classCopy)
  const itemSearchOff = async (item) => said(await itemMark(item, classCopyMark))
  // the team's members, whichever team is each one's current one, as the team sees them (owner by
  // their membership of it); never which other teams they are in (server/teams). turnedOff: turnedOffIn.
  // Turning a membership off moves the account's current team away, so those people are found by that mark, and come only
  // when they have work here (left: they are not counted as members). They are last: nobody turned off stands in for the owner.
  async function members(orgId) {
    const fields = { projection: { _id: 1, emails: 1, profile: 1, isOrgOwner: 1, createdAt: 1, orgId: 1, teams: 1, isDisabled: 1, 'services.sso.revokedAt': 1 } }
    const rows = await db.users.find(withMembers(orgId, { isAnonymous: { $ne: true } }), fields).toArray()
    const known = new Set(rows.map((row) => row._id))
    const off = (await db.users.find({ isAnonymous: { $ne: true }, teams: { $elemMatch: { orgId, disabled: true } } }, fields).toArray()).filter((row) => !known.has(row._id))
    const busy = new Set()
    for (const batch of chunks(off.map((row) => row._id)))
      for (const name of ['slates', 'presentations'])
        for await (const made of db[name].find({ orgId, userId: { $in: batch } }, { projection: { userId: 1 } })) busy.add(made.userId)
    const left = off.filter((row) => busy.has(row._id)).slice(0, Math.max(0, limits.members - rows.length))
    const last = (row) => Number(turnedOffIn(row, orgId))
    return [...rows, ...left].sort((a, b) => last(a) - last(b)).map((row) => {
      const { teams: _teams, orgId: _current, membershipDisabled: _off, isDisabled: _disabled, services: _services, ...person } = asMemberOf(row, orgId) || row
      Object.defineProperty(person, 'turnedOff', { value: turnedOffIn(row, orgId), enumerable: false })
      Object.defineProperty(person, 'left', { value: !known.has(row._id), enumerable: false })
      // in other teams too: only what they made in this team travels with it (never another team's)
      Object.defineProperty(person, 'otherTeams', { value: activeMemberships(row).some((m) => m.orgId !== orgId), enumerable: false })
      return person
    })
  }

  // Refuses a team with student accounts or roster-made people in it (turned-off memberships too), or with slates of a
  // student who has left it.
  async function refuseStudents(orgId) {
    const refuse = (message) => { throw Object.assign(new Error(message), { status: 409, code: 'student_accounts' }) }
    const here = { $or: [{ orgId }, { 'teams.orgId': orgId }] }
    const one = { projection: { _id: 1 } }
    if (await db.users.findOne({ $or: [{ $and: [here, { 'classroom.student': true }] }, { teams: { $elemMatch: { orgId, role: 'student' } } }] }, one)) refuse(STUDENTS_STAY)
    const owners = new Set()
    for await (const slate of db.slates.find({ orgId }, { projection: { userId: 1 } })) if (slate.userId) owners.add(slate.userId)
    for (const batch of chunks([...owners])) if (await db.users.findOne({ _id: { $in: batch }, 'classroom.student': true }, one)) refuse(STUDENTS_STAY)
    if (await db.users.findOne({ $or: [{ $and: [here, { createdByRoster: true }] }, { teams: { $elemMatch: { orgId, role: 'coteacher' } } }] }, one)) refuse(ROSTER_STAYS)
  }

  /**
   * The answers of the team's quizzes, one { slateId, boardId, answers: { [name]: { [keyRef]: answer } } } for each that
   * has any, by the name the store keeps them under (format.mjs gradedBoards): those its board still asks
   * for, never one kept for a question that is gone. They are on no slate (server/learn/keys.mjs). only: these slates alone.
   */
  async function* quizAnswers(orgId, only = null) {
    if (!db.learnKeys) return
    const ids = (await db.slates.find({ orgId, ...(only && { _id: { $in: only } }) }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    for (const batch of chunks(ids))
      for await (const row of db.learnKeys.find({ _id: { $in: batch } })) {
        const slate = await db.slates.findOne({ _id: row._id, orgId }, { projection: { creative: 1, boards: 1 } })
        for (const { boardId, names, keyRefs } of slate ? gradedBoards(slate) : []) {
          const answers = {}
          for (const name of names) {
            const kept = row.boards?.[name] || {}
            const keys = Object.fromEntries(keyRefs.filter((ref) => Object.hasOwn(kept, ref) && kept[ref]).map((ref) => [ref, kept[ref]]))
            if (Object.keys(keys).length) answers[name] = keys
          }
          if (Object.keys(answers).length) yield { slateId: row._id, boardId, answers }
        }
      }
  }

  /**
   * Whose results may move, of the people given: someone in the team with an address, who can accept them on the other server.
   * Not someone turned off, who is not asked to join there; nor someone a school lists as a student, with whatever account:
   * a student's results stay with their school's own records.
   */
  async function whoseResults(people) {
    const may = new Set(people.filter((person) => !person.turnedOff && typeof person.emails?.[0]?.address === 'string').map((person) => person._id))
    if (db.rosterIdentities)
      for (const batch of chunks([...may]))
        for (const row of await db.rosterIdentities.find({ userId: { $in: batch }, role: 'student' }, { projection: { userId: 1 } }).toArray()) may.delete(row.userId)
    return may
  }

  /**
   * The same for the scores people brought here from the server before (moved-results.mjs), once they are theirs: moved: where
   * each first came from, so one that arrives twice is shown once. Those nobody accepted yet stay, with the people they wait for.
   */
  async function* movedBefore(orgId, people) {
    if (!db.movedResults) return
    const may = await whoseResults(people)
    const ids = (await db.slates.find({ orgId }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    for (const batch of chunks(ids))
      for await (const row of db.movedResults.find({ slateId: { $in: batch }, acceptedAt: { $ne: null } }))
        if (may.has(row.userId))
          yield { slateId: row.slateId, boardId: row.boardId, personId: row.userId, n: row.n, score: row.score, max: row.max, via: row.via, submittedAt: row.submittedAt ?? null, moved: { key: row.key ?? null, source: row.source ?? null } }
  }
  async function* everyResult(orgId, people) {
    yield* results(orgId, people)
    yield* movedBefore(orgId, people)
  }

  /**
   * The submitted results of the team's quizzes that can move: one record each, for the people whoseResults names and the graded
   * boards the slates still have. The score, never what the person answered: that is theirs alone here
   * (server/learn/attempts.mjs), and the archive is its writer's to read.
   */
  async function* results(orgId, people) {
    if (!db.learnAttempts) return
    const may = await whoseResults(people)
    const ids = (await db.slates.find({ orgId }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    const fields = { projection: { slateId: 1, boardId: 1, userId: 1, guestId: 1, n: 1, score: 1, max: 1, via: 1, submittedAt: 1, schoolStudent: 1 } }
    for (const batch of chunks(ids)) {
      const graded = new Map() // slate id -> the ids of its graded boards
      for await (const row of db.learnAttempts.find({ slateId: { $in: batch }, state: 'submitted' }, fields)) {
        // (taken by a student of a school that has since taken them off its list: roster/service.mjs)
        if (row.guestId || row.schoolStudent === true || !may.has(row.userId)) continue
        if (!graded.has(row.slateId)) {
          const slate = await db.slates.findOne({ _id: row.slateId, orgId }, { projection: { creative: 1, boards: 1 } })
          graded.set(row.slateId, new Set(slate ? gradedBoards(slate).map((board) => board.boardId) : []))
        }
        if (!graded.get(row.slateId).has(row.boardId)) continue
        yield { slateId: row.slateId, boardId: row.boardId, personId: row.userId, n: row.n, score: row.score, max: row.max, via: row.via === 'agent' ? 'agent' : 'app', submittedAt: row.submittedAt ?? null }
      }
    }
  }

  /**
   * What the server alone knows of the team's talks, one { presentationId, heldWords, beforeStyle } for each that has either:
   * the lines a published talk keeps from its visitors while a board hides the note they come from, and its look before its
   * first style (presentation-private.mjs). A section of its own, never fields of the talk (format.mjs VERSION). Encrypted
   * or not: the talk's slate is in the same file, with the hidden note in full.
   */
  async function* heldWords(shareIds) {
    for (const batch of chunks(shareIds))
      for await (const row of db.presentations.find({ slateShareId: { $in: batch }, $or: [{ [HELD_WORDS]: { $exists: true } }, { [BEFORE_STYLE]: { $exists: true } }] }, { projection: { [HELD_WORDS]: 1, [BEFORE_STYLE]: 1 } }))
        if (row[HELD_WORDS] || row[BEFORE_STYLE]) yield { presentationId: row._id, ...(row[HELD_WORDS] && { [HELD_WORDS]: row[HELD_WORDS] }), ...(row[BEFORE_STYLE] && { [BEFORE_STYLE]: row[BEFORE_STYLE] }) }
  }

  /** What every export leaves here, counted: the submitted quiz results that can't move (a guest's, a school's student's, or someone's turned off or not in the team). */
  async function staysBehind(orgId, moving) {
    const out = { results: 0 }
    if (!db.learnAttempts) return out
    const ids = (await db.slates.find({ orgId }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    for (const batch of chunks(ids)) {
      out.results += await db.learnAttempts.countDocuments({ slateId: { $in: batch }, state: 'submitted' })
      if (db.movedResults) out.results += await db.movedResults.countDocuments({ slateId: { $in: batch } })
    }
    return { results: Math.max(0, out.results - moving) }
  }

  /** How many quizzes on these slates of the team have answers (null: on all of them). */
  async function quizzesOn(orgId, slateIds = null) {
    let n = 0
    for await (const _quiz of quizAnswers(orgId, slateIds)) n += 1
    return n
  }

  /** How many talks of these slates of the team keep lines from their visitors (null: of all of them). */
  async function heldOn(orgId, slateIds = null) {
    const shares = (await db.slates.find({ orgId, ...(slateIds && { _id: { $in: slateIds } }) }, { projection: { shareId: 1 } }).toArray()).map((slate) => slate.shareId).filter(Boolean)
    let n = 0
    for await (const _talk of heldWords(shares)) n += 1
    return n
  }

  /** How many links of these slates of the team have a password or an end date (null: of all of them). */
  async function guardedOn(orgId, slateIds = null) {
    const ids = slateIds || (await db.slates.find({ orgId }, { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    let n = 0
    for (const batch of chunks(ids)) n += await db.slateAccess.countDocuments({ slateId: { $in: batch }, type: 'unlisted', userId: null, guard: { $exists: true, $ne: null } })
    return n
  }

  /** What an export of the team holds, by section, before it is written. */
  async function preflight(orgId) {
    const team = await db.organizations.findOne({ _id: orgId }, { projection: { _id: 1, name: 1 } })
    if (!team) return null
    await refuseStudents(orgId)
    const people = await members(orgId)
    let scores = 0
    for await (const _result of everyResult(orgId, people)) scores += 1
    return {
      team: { name: team.name || '' },
      members: people.filter((person) => !person.left).length,
      // who a paid move is priced for (server/selfhost-options), and who comes with their work and isn't
      seats: people.filter((person) => !person.turnedOff).length,
      turnedOff: people.filter((person) => person.turnedOff).map((person) => ({ name: shownName(person), email: person.emails?.[0]?.address ?? null })),
      slates: await db.slates.countDocuments({ orgId }),
      // how many quizzes have answers: in the archive only when it is encrypted
      quizAnswers: await quizzesOn(orgId),
      // how many quiz results can move: the same
      results: scores,
      // how many talks keep lines from their visitors: what makes the file a version 5 (transfer.mjs)
      heldWords: await heldOn(orgId),
      // and links with a password or an end date: the same
      guardedLinks: await guardedOn(orgId),
      staysBehind: await staysBehind(orgId, scores),
      limits: { totalBytes: limits.totalBytes, slateBytes: limits.slateBytes, fileBytes: limits.fileBytes },
    }
  }

  // What the server keeps of a published presentation for its visitors (methods/published-deck.mjs), or null.
  const markOn = async (row) => (row.isPublished === true ? markToTake(row, (await db.presentations.findOne({ _id: row._id }, { projection: { [PUBLISHED_AS]: 1 } }))?.[PUBLISHED_AS]) : null)
  // A presentation as a file has it: one published and changed since goes with what its visitors play beside the change, or, where a
  // line has no room for both, as two presentations. A change nobody published never goes as if it were.
  async function presentationsOf(row) {
    const mark = await markOn(row)
    if (!mark) return [row]
    const both = { ...row, [PUBLISHED_AS]: mark }
    if (!mark.kept || jsonBytes(scrubSecrets(both)) <= limits.docBytes) return [both]
    const theirs = await db.presentations.find({ slateShareId: row.slateShareId, userId: row.userId }, { projection: { version: 1 } }).toArray()
    return publishedAndChanged(row, mark, 1 + Math.max(0, ...theirs.map(({ version }) => Number(version) || 0)))
  }

  function* small(section, doc, skipped, id = doc._id) {
    const clean = scrubSecrets(doc)
    if (jsonBytes(clean) > limits.docBytes) {
      skipped.push({ s: section, id, reason: 'too_large' })
      yield { t: 'skip', s: section, id, reason: 'too_large', name: nameIn(section, doc) }
      return
    }
    yield { t: 'doc', s: section, d: clean }
  }

  /** Some of the team's slates, by name: { _id, name }. ids: only these; search: words in the name; never one in the trash. */
  async function slatesOf(orgId, { ids = null, search = '', limit = limits.slates } = {}) {
    const words = String(search).trim().slice(0, 100)
    const query = { orgId, archivedDate: { $exists: false }, ...(ids && { _id: { $in: ids } }), ...(words && { 'options.name': wordsPattern(words) }) }
    const rows = await db.slates.find(query, { projection: { _id: 1, 'options.name': 1 }, sort: { 'options.name': 1, _id: 1 }, limit }).toArray()
    return rows.map((row) => ({ _id: row._id, name: nameIn('slates', row) }))
  }

  /**
   * The records of the team's archive, in order (an async generator).
   * only: { sender, ids, closed, answersOf } sends these slates alone, to somebody who has the team on the other side already: with their
   * files, versions, comments, presentations and links, and nobody but the sender, so no one is added there. What others wrote
   * keeps their name. closed: the asked-for slates the sender may not open now, said as left out. answersOf: those of them they
   * may change, whose quiz answers go along: whoever may only look reads no answers here either (learn.getKey).
   * answers: the quizzes' answers too; scores: people's results (both only into an encrypted file, archive.mjs). With only there
   * are no scores: the people they belong to are not in that file.
   */
  async function* records(orgId, { skipped = [], only = null, answers = false, scores = false } = {}) {
    const team = await db.organizations.findOne({ _id: orgId })
    if (!team) return
    await refuseStudents(orgId)
    // classes: it holds a teacher's classes (teams/classes-team.mjs), so the imported team keeps students' work as this one does
    const classes = isClassesTeamDoc(team) || Boolean(await db.ltiPlatforms?.findOne({ orgId }, { projection: { _id: 1 } }))
    const people = await members(orgId)
    const turnedOff = people.filter((person) => person.turnedOff).map((person) => person._id)
    yield { t: 'doc', s: 'team', d: { _id: team._id, name: String(team.name || '').slice(0, 120), createdOn: team.createdOn ?? null, ...(classes && { classes: true }), ...(team.pictureSearch === 'off' && { pictureSearch: 'off' }), students: false, ...(turnedOff.length && { turnedOff }) } }

    if (people.length > limits.members) throw Object.assign(new Error('The team has more people than an export may hold.'), { status: 413, code: 'too_large' })
    const memberIds = people.map((person) => person._id)
    const memberSet = new Set(memberIds)
    const roles = new Map()
    for (const batch of chunks(memberIds)) {
      for (const row of await db.permissions.find({ orgId, userId: { $in: batch } }, { projection: { userId: 1, claimId: 1 } }).toArray()) {
        if (row.claimId === uberClaim) continue
        roles.set(row.userId, [...new Set([...(roles.get(row.userId) || []), row.claimId])])
      }
    }
    for (const person of only ? people.filter((one) => one._id === only.sender) : people) {
      // (the sender takes the place of the one who comes, whatever address they have there: no address, no invitation)
      const email = only ? null : person.emails?.[0]
      yield {
        t: 'doc',
        s: 'members',
        d: {
          _id: person._id,
          email: typeof email?.address === 'string' ? email.address : null,
          // the team's turnedOff names who was turned off; a server that doesn't read it goes by this. A field of its own here
          // would make such a server leave the whole person out.
          emailVerified: Boolean(email?.verified) && !person.turnedOff,
          firstName: String(person.profile?.firstName ?? '').slice(0, 100),
          lastName: String(person.profile?.lastName ?? '').slice(0, 100),
          owner: Boolean(only || (person.isOrgOwner && !person.left)),
          roles: only || person.turnedOff ? [] : roles.get(person._id) || [],
          createdAt: person.createdAt instanceof Date ? person.createdAt.toISOString() : person.createdAt ?? null,
        },
      }
    }

    // The slates, once to list them and find their files, and again to write them: a team's
    // slates are not held in memory together.
    const index = []
    const files = new Map() // key -> { urls, ext }
    const slateIds = new Set()
    for await (const slate of db.slates.find({ orgId, ...(only && { _id: { $in: only.ids } }) }, { projection: { _id: 1, shareId: 1 } })) {
      index.push({ id: slate._id, shareId: slate.shareId ?? null })
      slateIds.add(slate._id)
    }
    if (index.length > limits.slates) throw Object.assign(new Error('The team has more slates than an export may hold.'), { status: 413, code: 'too_large' })
    yield { t: 'doc', s: 'index', d: { slates: index } }
    // (no name: whoever may not open a slate isn't told what it is called)
    for (const id of only?.closed || []) yield { t: 'skip', s: 'slates', id, reason: 'not_open' }

    const external = new Map() // key -> { urls, ext, ownerUserId }
    const take = (doc) => {
      for (const named of urlsIn(doc))
        for (const url of [named, originalOf(named)]) {
          const found = uploadKey(url, cloudUrl)
          if (!found || url.length > MAX_ADDRESS) continue // (an import refuses a file with a longer address)
          const ours = (found.ownerUserId && memberSet.has(found.ownerUserId)) || (found.slateId && slateIds.has(found.slateId))
          const list = ours ? files : external
          const file = list.get(found.key) ?? { urls: new Set(), ext: found.ext, ownerUserId: found.ownerUserId }
          if (file.urls.size < ADDRESSES) file.urls.add(url)
          list.set(found.key, file)
        }
    }
    for (const { id } of index) {
      const slate = await db.slates.findOne({ _id: id })
      if (slate) take(slate)
    }
    // The brand kit's logos, the presentations' pictures and the library items' boards point at
    // uploads too: those files travel with the team, or the moved team would show the old server's.
    if (!only) for await (const setting of db.orgSettings.find({ orgId })) take(setting)
    const deckShares = index.map((entry) => entry.shareId).filter(Boolean)
    for (const batch of chunks(deckShares)) for await (const deck of db.presentations.find({ slateShareId: { $in: batch } }, { projection: PRESENTATION_HIDDEN })) take({ ...deck, [PUBLISHED_AS]: await markOn(deck) })
    for await (const held of heldWords(deckShares)) take(held)
    // a member in other teams too: their library items this team shares and their tokens made in it
    // only, never what they made for another of their teams (server/teams)
    const elsewhere = new Set(people.filter((person) => person.otherTeams).map((person) => person._id))
    const libraryRows = only ? [] : await libraryOf(memberIds, { orgId, elsewhere })
    for (const row of libraryRows) take(row)
    // An upload whose uploader has no account here any more (a person removed, or a moved
    // team's placeholder whose seat someone took) is the team's when its slates use it: nobody
    // else can own it.
    const uploaders = [...new Set([...external.values()].map((found) => found.ownerUserId).filter(Boolean))]
    const present = new Set()
    for (const batch of chunks(uploaders)) for (const user of await db.users.find({ _id: { $in: batch } }, { projection: { _id: 1 } }).toArray()) present.add(user._id)
    for (const [key, file] of external) {
      if (file.ownerUserId && !present.has(file.ownerUserId)) files.set(key, file)
      else skipped.push({ s: 'files', id: pictureOnly([...file.urls][0]), reason: 'another_team' })
    }

    // Files before slates: the importer stores each file and then points the slates at it.
    const fileHashes = new Map() // url -> sha256
    for (const [key, { urls, ext }] of files) {
      const bytes = await readFile(key, limits.fileBytes)
      const reason = !bytes ? 'missing' : bytes.length > limits.fileBytes ? 'too_large' : null
      if (reason) {
        const left = { s: 'files', id: pictureOnly([...urls][0]), reason }
        skipped.push(left)
        yield { t: 'skip', ...left }
        continue
      }
      const sha256 = createHash('sha256').update(bytes).digest('hex')
      const id = sha256.slice(0, 32)
      for (const url of urls) {
        fileHashes.set(url, sha256)
        yield { t: 'file', d: { id, url, ext, size: bytes.length, sha256 } }
        for (let at = 0; at < bytes.length; at += limits.chunkBytes)
          yield { t: 'chunk', id, data: bytes.subarray(at, at + limits.chunkBytes).toString('base64') }
      }
    }

    const fileName = (url) => (fileHashes.has(url) ? 'sbx-file:' + fileHashes.get(url) : url)
    for (const { id } of index) {
      const slate = await db.slates.findOne({ _id: id }, { projection: SLATE_HIDDEN })
      if (!slate) continue
      const doc = scrubSecrets(withPageTouches(slate))
      for (const name of NOT_IN_A_FILE) delete doc[name]
      Object.assign(doc, await searchOff({ slateId: id }))
      if (jsonBytes(doc) > limits.slateBytes) {
        skipped.push({ s: 'slates', id, reason: 'too_large' })
        yield { t: 'skip', s: 'slates', id, reason: 'too_large', name: nameIn('slates', doc) }
        continue
      }
      yield { t: 'doc', s: 'slates', d: doc, h: contentHash(doc, fileName) }
    }

    if (answers) {
      const left = new Set(skipped.filter((entry) => entry.s === 'slates').map((entry) => entry.id))
      for await (const quiz of quizAnswers(orgId, only && only.answersOf)) {
        // as they are: scrubSecrets would drop a chip whose id is a word like "password"
        if (left.has(quiz.slateId) || !slateIds.has(quiz.slateId)) continue
        if (jsonBytes(quiz) > limits.docBytes) {
          skipped.push({ s: 'quizAnswers', id: quiz.slateId, reason: 'too_large' })
          yield { t: 'skip', s: 'quizAnswers', id: quiz.slateId, reason: 'too_large' }
        } else yield { t: 'doc', s: 'quizAnswers', d: quiz }
      }
    }
    if (scores && !only) {
      const left = new Set(skipped.filter((entry) => entry.s === 'slates').map((entry) => entry.id))
      for await (const result of everyResult(orgId, people)) if (!left.has(result.slateId) && slateIds.has(result.slateId)) yield { t: 'doc', s: 'results', d: result }
    }

    const ids = index.map((entry) => entry.id)
    const shareIds = index.map((entry) => entry.shareId).filter(Boolean)
    const since = new Date(now() - limits.eventDays * 86400000)
    for (const id of ids) {
      // (words kept for one person alone, slate-versions/core.mjs WORDS, are not the team's: no file holds them. Those Slatebox saved by itself while people worked stay behind too:
      // they would crowd out the ones people made, and count as the owner's own there)
      const versions = await db.snapshots.find({ slateId: id, kept: { $nin: ['words', AUTO] } }, { sort: { created: -1 }, limit: limits.versionsPerSlate }).toArray()
      for (const version of versions.reverse()) yield* small('versions', version, skipped)
    }
    for (const id of ids) {
      const events = await db.events
        .find({ slateId: id, at: { $gte: since.valueOf() } }, { sort: { revision: -1 }, limit: limits.eventsPerSlate })
        .toArray()
      // (`stored` is for the pages open at that moment: replaced-values.mjs)
      for (const { stored, ...event } of events.reverse()) yield* small('events', event, skipped)
    }
    for (const batch of chunks(ids))
      for await (const comment of db.comments.find({ slateId: { $in: batch } }, { projection: { noteWords: 0, noteWordsAt: 0 } })) yield* small('comments', comment, skipped)
    // a presentation that goes as two → the id of the one with the change
    const changeOf = new Map()
    for (const batch of chunks(shareIds))
      for await (const presentation of db.presentations.find({ slateShareId: { $in: batch } }, { projection: PRESENTATION_HIDDEN })) {
        const sent = await presentationsOf(presentation)
        if (sent.length > 1) changeOf.set(presentation._id, sent[1]._id)
        for (const one of sent) yield* small('presentations', one, skipped)
      }
    // (what is kept from visitors is of the version as it stands now)
    for await (const held of heldWords(shareIds)) { const presentationId = changeOf.get(held.presentationId) ?? held.presentationId; yield* small('heldWords', { ...held, presentationId }, skipped, presentationId) }
    for (const batch of chunks(shareIds))
      for await (const chat of db.presentationChats.find({ slateShareId: { $in: batch } })) yield* small('presentationChats', chat, skipped)
    for (const batch of chunks(ids))
      for await (const grant of db.slateAccess.find({ slateId: { $in: batch }, endedAt: null, ...(only && { $or: [{ userId: null }, { type: 'unlisted' }] }) }))
        // (a link with a password or an end date is stored as NONE: it arrives closed, and its guard never travels)
        // Slates sent alone name nobody. How many entries an unlisted slate has is part of its rule (methods/slate-role.mjs), so
        // those that name a person go along without saying whom, and the importer keeps their place.
        yield* small('links', { _id: grant._id, slateId: grant.slateId, type: grant.type, userId: only && grant.userId ? 'somebody' : grant.userId ?? null, role: grant.slateAccessPermissionId }, skipped)
    if (only) return // the team, its settings, connections and library are there already
    // a link anyone can open is this server's own address and copy (server/shared-links): it stays here, and the move says
    // how many there were. Named by its slate: the link's own id opens it.
    for (const batch of chunks(ids))
      for (const link of (await db.sharedLinks?.find({ slateId: { $in: batch }, on: true }, { projection: { slateId: 1 } }).toArray()) || []) {
        skipped.push({ s: 'sharedLinks', id: link.slateId, reason: 'stays_here' })
        yield { t: 'skip', s: 'sharedLinks', id: link.slateId, reason: 'stays_here' }
      }
    for await (const setting of db.orgSettings.find({ orgId })) yield* small('settings', setting, skipped)

    // AI: the team's connections without their keys, and which one each feature uses.
    const connections = await db.providerKeys.find({ ownerType: 'org', ownerId: orgId }).toArray()
    const choices = await db.aiChoices.findOne({ _id: 'org:' + orgId })
    yield {
      t: 'doc',
      s: 'ai',
      d: {
        connections: connections
          .filter((doc) => doc.provider !== 'daily' && typeof doc.name === 'string')
          .map((doc) => ({
            name: doc.name,
            provider: doc.provider,
            ...(typeof doc.baseUrl === 'string' && { baseUrl: doc.baseUrl }),
            ...(typeof doc.model === 'string' && { model: doc.model }),
            hadKey: Boolean(doc.cipher),
          })),
        use: scrubSecrets(decodeUseKeys(choices?.use || {})),
      },
    }

    // Tokens: what to make again on the other side. Never the secret, its hash or its prefix.
    for (const batch of chunks(memberIds))
      for await (const token of db.apiTokens.find({ userId: { $in: batch } })) {
        if (elsewhere.has(token.userId) && token.orgId !== orgId) continue
        yield {
          t: 'doc',
          s: 'tokens',
          d: {
            userId: token.userId,
            name: String(token.name || '').slice(0, 80),
            scopes: Array.isArray(token.scopes) ? token.scopes.filter((scope) => typeof scope === 'string') : [],
            createdAt: token.createdAt ?? null,
            revoked: Boolean(token.revokedAt),
          },
        }
      }

    // Library items the members wrote, as they stand (published, waiting or draft). The other
    // server's library is its own: they arrive there as their authors' drafts.
    for (const row of libraryRows) yield* small('library', row, skipped)
  }

  // A member's library item: its details and the content people see (the published version,
  // else the one waiting for review, else the draft). Built-in and showcase items are every
  // server's own and never travel.
  async function libraryOf(memberIds, { orgId = null, elsewhere = new Set() } = {}) {
    if (!db.libraryItems) return []
    const out = []
    for (const batch of chunks(memberIds))
      for await (const item of db.libraryItems.find({ authorId: { $in: batch }, origin: 'user' })) {
        if (elsewhere.has(item.authorId) && item.team?.orgId !== orgId) continue
        const n = item.publishedVersion ?? item.pendingVersion ?? null
        const version = n && db.libraryVersions ? await db.libraryVersions.findOne({ itemId: item._id, n }) : null
        const content = version?.content ?? item.draft ?? null
        if (!content || !LIBRARY_KINDS.includes(item.kind)) continue
        out.push({
          _id: item._id,
          kind: item.kind,
          authorId: item.authorId,
          title: String(item.title || '').slice(0, 200),
          summary: String(item.summary || '').slice(0, 500),
          ...(typeof item.description === 'string' && { description: item.description.slice(0, 5000) }),
          ...(typeof item.category === 'string' && { category: item.category }),
          synonyms: Array.isArray(item.synonyms) ? item.synonyms.filter((word) => typeof word === 'string').slice(0, 12) : [],
          status: typeof item.status === 'string' ? item.status : 'draft',
          ...(typeof item.sourceShareId === 'string' && { sourceShareId: item.sourceShareId }),
          ...(await itemSearchOff(item)),
          content,
        })
      }
    return out
  }

  return { preflight, quizzesOn, heldOn, guardedOn, records, slatesOf, classMarks: Boolean(classCopyMark) }
}

export const exportHash = (value) => createHash('sha256').update(canonicalJson(value)).digest('hex')
