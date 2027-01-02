// Two class accounts of one student become one (service.mjs sameAfterAll): a school's list had another name, somebody
// answered "a new student", and it was the same one after all. What was made in the new account goes into the one from
// before, which the student gets back; the new one closes, and is deleted 30 days later as any leaver's.
//
// Doing it again changes nothing, so a run that stopped is run again. Rows are named by their person's field, except a
// course's, whose ids carry the person too. No Meteor: collection(name) → the driver's collection.

import { createBlocks } from '../blocks/core.mjs'

const byUser = (...also) => Object.freeze({ field: 'userId', also: Object.freeze(also) })
const by = (field) => Object.freeze({ field, also: Object.freeze([]) })
/** What comes along: the field that says whose a row is. each: other fields that name a person, each by itself. */
export const COMES_ALONG = Object.freeze({
  slates: byUser(),
  slatesOpened: byUser(),
  slateTrash: byUser('slate.userId'),
  slateSnapshots: byUser(),
  slateAccess: by('owningUserId'),
  slatePresentations: byUser(),
  slatePresentationConversations: byUser(),
  slateWalkthroughs: byUser(),
  slateSoundTracks: byUser(),
  comments: by('createdByUserId'),
  aiContent: byUser(),
  shapes: by('ownerId'),
  shapeGenerations: byUser(),
  iconPacks: byUser(),
  photoLinks: byUser(),
  projects: by('ownerId'),
  learnCertificates: by('learner.userId'),
  libraryItems: by('authorId'),
  courseDrafts: byUser(),
  courseResources: byUser(),
  // a report they sent, and one of a slate of theirs, which comes along; its case tells its owner what was decided
  slateReports: Object.freeze({ ...byUser(), each: Object.freeze(['ownerId']) }),
  slateReportCases: by('ownerId'),
})
/** The ones no index finds by person: read once for everybody an answer is about (lookOnce). */
export const BY_READING = Object.freeze(['courseResources', 'slateSnapshots', 'slatePresentations', 'slatePresentationConversations', 'shapeGenerations', 'iconPacks'])
/** What only adults, teams, agents and services have: a class account never writes it. */
export const NOT_A_STUDENTS = Object.freeze([
  'passkeys', 'slateApiTokens', 'ssoDomainClaims', 'ssoConnections', 'scimTokens', 'scimGroups', 'providerKeys', 'aiChoices', 'personalizedTips', 'tipCampaignSettings', 'teamImports', 'teamAddresses', 'teamAddressFlags', 'teamAddressBlocklist',
  'selfhostFlows', 'enterpriseLicenses', 'unlinkedSubscriptions', 'educationReviews', 'educationDomains', 'installRegistrations', 'selfHostUpdateEvents', 'systemSettings',
  'sharedLinks', // (a link for anyone is refused to a class account: sharing/sharing-refusal.mjs)
  'agentSuggestions', 'agentSlateControls', 'roomAsks', 'aiProviders', 'aiModels', 'aiBindings', 'aiBindingVersions', 'aiAgents', 'aiPrompts', 'aiPromptVersions', 'aiControlState',
  'learnKeys', 'learnCoursePacks', 'learnTeamRules', 'learnEvidenceReports', 'learnEvidenceSchedules', 'classroomLinks', 'classroomImports', 'classroomPosts', 'rosterConnections', 'rosterClasses', 'rosterRuns', 'rosterDeletedAccounts', 'ltiPlatforms',
  'integrations', 'mcpCredentials', 'mcpConnections', 'mcpOutsideActions', 'mcpSignins', 'googleDocLinks', 'googleSlateFiles', 'slackWorkspaces', 'linearAccounts', 'miroAccounts', 'canvaAccounts', 'cloudAccounts', 'microsoftAccounts',
  'vantaAccounts', 'vantaDeliveries', 'evidenceAccounts', 'evidenceDeliveries', 'placeHidden', 'placeResumes', 'placeHandoffs', 'connectInstalls', 'connectGrants', 'syncedCards', 'infraK8sConnections', 'infraK8sInstallCodes', 'infraK8sSnapshots',
  'recipeInstances', 'recipeRuns', 'recipeGrants', 'recipeHooks', 'recipeCards', 'recipeInstalls', 'recipeSettings', 'recipeMigrationBackups',
  'liveUsage', 'liveTickets', 'liveSessions', 'liveLedger', 'liveNotes', 'liveReceipts', 'liveRoster', 'liveTranscripts', 'liveZoomStreams', 'liveZoomLinks', 'liveZoomCodes',
])
/** A person's rows in a course, moved together (below). */
export const COURSE_ROWS = Object.freeze(['learnEnrollments', 'learnResponses', 'learnProgress', 'learnAttempts'])
/** Whom they blocked, and who blocked them: still kept apart. A row's id names both people, so each is written anew (blocks/core.mjs move). */
export const BLOCK_ROWS = Object.freeze(['personBlocks'])
/** What stays with the closed account, and why. Every other collection that names a person is here (scripts/join-accounts.test.mjs). */
export const STAYS_BEHIND = Object.freeze({
  users: 'the closed account itself',
  rosterIdentities: 'the roster\'s row is changed by the answer (service.mjs)',
  rosterKeptCourses: 'the course answers that did not come along are the closed account\'s',
  // the account from before has its own, or gets them from its class
  permissions: 'no student has any', projectAccess: 'their classes give the account its places again', organizations: 'the team\'s', organizationSettings: 'the team\'s',
  messages: 'notices, already read or too late', personalSettings: 'the account from before has its own', personalFacts: 'the account from before has its own',
  personalIdeas: 'made again when asked for', personalTiles: 'made again when asked for', projectViewPrefs: 'how a list is shown', libraryCounters: 'a count for today',
  joinedSlateHistory: 'a list of what was opened', projectArrivals: 'a list of what was opened', videoHelpGuideLikes: 'a like', drawingPlaces: 'a count for an hour',
  approvalRequests: 'asked for as the closed account', execRuns: 'no student runs any', voiceSessions: 'off for students', agentFirstActions: 'no student has an agent',
  apiLinks: 'no student makes any', ltiFirstLaunches: 'an account being made', userPersonalities: 'nothing writes it any more', archivedSlates: 'nothing writes it any more',
  // what others see of them, under the name it was written with
  slateEvents: 'a record of who saved', boardChanges: 'a record of who changed a board, gone after 30 days', boardsAway: 'a deleted board, for the Undo of the account that deleted it, gone after 30 days', slateAttestations: 'a signed record', slateIdeas: 'a round on a slate, by the account that took part', slateVotes: 'a round on a slate, by the account that took part',
  guestViews: 'counts a slate\'s guests', collaboration: 'nothing writes it any more', transcripts: 'what was said, by the account that said it', slateLinkUnlocks: 'asks for the password once more',
  workshopRooms: 'made again from the slate', learnSessions: 'a group exercise, by the account that took part', learnAssignments: 'a class gives its assignments to who is in it', courseRatings: 'one rating for a course: the account from before gives its own',
  audit: 'the log', auditEvents: 'the log', teamInvitations: 'the team\'s', teamJoinRequests: 'the team\'s', githubInstallations: 'no student has any',
  slateWalkthroughAudio: 'named by its walkthrough, which comes along', slateSounds: 'goes with its slate, which comes along', slateSoundUses: 'a count for a day', 'files.files': 'a file a slate that came along shows is kept (upload-removal.js)', linkPhotos: 'says who added a photo',
  designRuns: 'a design under way: the slate it is for comes along', designPages: 'what a page on a slate that comes along was made of', libraryVersions: 'says who made a version; its item comes along', libraryEvents: 'a record of what was done',
  learnMovedResults: 'scores a team brought from its old server; no student account came with one',
  learnCertificateMoves: 'the closed account\'s own move; its certificates come along as they are, a moved one still moved',
  issuedCredentials: 'its certificate comes along', courseReports: 'a report, for whoever reviews it', courseSuggestions: 'an outline, made again when asked for', learnMailOptOuts: 'by address, and a student has none',
  aiAudit: 'service records', meterEvents: 'service records', meterTotals: 'service records', wallets: 'no student has one', walletLedger: 'no student has one', pendingChatCards: 'a question in a chat that has closed',
  slateReportState: 'a count for a day',
  chatFiles: 'sent with a message, and gone within the day',
  slateOperationRuns: 'an agent\'s change, to be undone in its chat', growthPeople: 'service records', feedback: 'sent, as the closed account', outboundMail: 'a student has no address', huddleCalls: 'service records',
  ltiClasses: 'the school\'s; the next launch writes it', ltiGradeLinks: 'the school\'s; the next launch writes it',
})

const time = (value) => (value ? new Date(value).valueOf() || 0 : 0)
/** How much was done in a course: steps finished, then answers and tries handed in, then the later work. */
export function doneOf(rows = {}) {
  const steps = (rows.learnProgress || []).flatMap((row) => Object.values(row.steps || {}))
  const answers = (rows.learnResponses || []).length + (rows.learnAttempts || []).filter((row) => row.state === 'submitted').length
  const all = COURSE_ROWS.flatMap((name) => rows[name] || [])
  return [steps.filter((step) => step?.doneAt).length, answers, Math.max(0, ...all.map((row) => time(row.updatedAt || row.lastAt || row.submittedAt || row.startedAt)))]
}
/** Whether the work from before stays: it does unless there is more in the new one. */
export function keepsBefore(before, now) {
  const [a, b] = [doneOf(before), doneOf(now)]
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] > b[i]
  return true
}

export function createJoinAccounts({ collection, now = () => new Date() }) {
  // which course a row is of: progress and attempts say it, an enrollment's id begins with it, an answer's with the enrollment's
  const courseOf = (name, row, userId) => {
    if (name === 'learnProgress' || name === 'learnAttempts') return row.projectId || `slate:${row.slateId}`
    const id = String(name === 'learnEnrollments' ? row._id : row.enrollmentId)
    return id.endsWith(`:${userId}`) ? id.slice(0, -userId.length - 1) : id
  }
  async function coursesOf(userId) {
    const out = new Map()
    for (const name of COURSE_ROWS) {
      for (const row of await collection(name).find({ userId }).toArray()) {
        const key = courseOf(name, row, userId)
        if (!out.has(key)) out.set(key, {})
        ;(out.get(key)[name] ||= []).push(row)
      }
    }
    return out
  }
  const idFor = (name, id, from, to) => {
    if (name === 'learnAttempts') return id
    if (name === 'learnResponses') return String(id).replace(`:${from}:`, `:${to}:`)
    return String(id).endsWith(`:${from}`) ? `${String(id).slice(0, -from.length)}${to}` : id
  }
  const drop = async (rows) => { for (const name of COURSE_ROWS) for (const row of rows[name] || []) await collection(name).deleteOne({ _id: row._id }) }
  /**
   * One course's rows become another account's: written new first, then the old one goes, so none is lost between. A row that
   * is there already came along before (a run that stopped, or a save that was under way as the account closed): it stays.
   */
  async function give(rows, from, to) {
    for (const name of COURSE_ROWS) {
      for (const row of rows[name] || []) {
        const _id = idFor(name, row._id, from, to)
        const { _id: _old, ...fields } = { ...row, userId: to, ...('learner' in row && { learner: `user:${to}` }), ...(row.enrollmentId && { enrollmentId: idFor('learnEnrollments', row.enrollmentId, from, to) }) }
        await collection(name).updateOne({ _id }, _id === row._id ? { $set: fields } : { $setOnInsert: fields }, { upsert: true })
        if (_id !== row._id) await collection(name).deleteOne({ _id: row._id })
      }
    }
  }

  /**
   * The courses: one that only the new account took comes along. One that both took is not mixed: the one with more done is
   * the student's, whole, and the other is kept with the closed account (rosterKeptCourses) until that is deleted. What was
   * decided is written down before any row moves, so a run that stopped goes on the same way.
   * → [{ key, kept: 'before' | 'now' }] of those both took
   */
  async function joinCourses(from, to) {
    const [theirCourses, before] = [await coursesOf(from), await coursesOf(to)]
    const kept = collection('rosterKeptCourses')
    for (const [key, theirs] of theirCourses) {
      const mine = before.get(key)
      const _id = `${from}:${key}`
      let said = await kept.findOne({ _id })
      if (!said) {
        const stays = Boolean(mine) && keepsBefore(mine, theirs)
        said = { _id, userId: from, to, key, kept: stays ? 'before' : 'now', both: Boolean(mine), rows: stays ? theirs : mine || {}, at: now() }
        await kept.insertOne(said)
      }
      if (said.kept === 'before') { await drop(theirs); continue }
      if (!said.cleared) {
        await drop(said.rows)
        await kept.updateOne({ _id }, { $set: { cleared: true } })
      }
      await give(theirs, from, to)
    }
    return (await kept.find({ userId: from, to, both: true }).toArray()).map(({ key, kept: which }) => ({ key, kept: which }))
  }

  /**
   * Which of these accounts have rows where no index finds them by person (BY_READING), read once for them all: a whole
   * school's answer does not read a collection again for each student. → Map(collection → Set of accounts)
   */
  async function lookOnce(userIds) {
    const out = new Map()
    for (const name of BY_READING) {
      const { field } = COMES_ALONG[name]
      const rows = await collection(name).find({ [field]: { $in: userIds } }, { projection: { [field]: 1 } }).toArray()
      out.set(name, new Set(rows.map((row) => field.split('.').reduce((value, key) => value?.[key], row))))
    }
    return out
  }

  /** Everything made as `from` is `to`'s. seen: what lookOnce answered. → { moved: { collection: count }, courses } */
  async function join(from, to, { seen = null } = {}) {
    if (![from, to].every((id) => typeof id === 'string' && id) || from === to) throw new TypeError('join needs two accounts.')
    const moved = {}
    const count = (name, n) => { if (n) moved[name] = (moved[name] || 0) + n }
    for (const [name, { field, also, each = [] }] of Object.entries(COMES_ALONG)) {
      if (seen?.has(name) && !seen.get(name).has(from)) continue
      for (const fields of [[field, ...also], ...each.map((one) => [one])]) {
        const done = await collection(name).updateMany({ [fields[0]]: from }, { $set: Object.fromEntries(fields.map((one) => [one, to])) })
        count(name, done?.modifiedCount)
      }
    }
    count('personBlocks', await createBlocks({ blocks: collection('personBlocks'), users: collection('users') }).move(from, to))
    return { moved, courses: await joinCourses(from, to) }
  }
  return { join, joinCourses, lookOnce }
}
