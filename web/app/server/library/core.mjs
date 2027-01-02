// The shared library's core: every library.* action's work, with its permission checks, over
// injected stores (MongoDB driver collections in the app, in-memory ones in the tests). No Meteor.
//
// deps:
//   items, versions, events    the libraryItems, libraryVersions and libraryEvents collections
//   slates                     the slates collection (read, and the server-only library fields)
//   saveCore                   slate-save-core (create and save: every slate write goes through it)
//   isLibraryReviewer(userId)  → boolean: a server administrator (the uberMensch claim)
//   loadUser(userId)           → { _id, orgId, isAnonymous, name } | null
//   isTeamAdmin(userId, orgId) → boolean
//   resolveSlateForUser(shareId, userId) → { slate, canRead, canEdit } | null (the canvas's own rule)
//   latestPresentation(shareId, userId), publishedPresentation(shareId) → a SlatePresentations row | null
//   keepSound(slate, userId, sound)  what the copy of a presentation of Slatebox's own sounds like (server/sound)
//   copyPresentation(deck, { shareId, sourceShareId, user, now })  a private presentation of a new slate
//   applyWorkshopOperations    the workshop_edits core (slates.applyOperations), for refinements
//   refineWithAI               refine-ai.mjs
//   notify({ item, type, message })  tells the author (in-app message, email); optional
//   listingGate(workshop)      → the first phrase that does not parse on the board, or null; optional
//   generateShareId(), newId(), now() (ms), appOrigin(), samples (slateboxjs/workshops/samples catalogSamples)
//   integrations()             → the suggested-integration hooks (integration-hooks.mjs), or null where enterprise
//                                code is not running: then no integration is taken, listed or opened
//   recipes()                  → the banked-recipe hooks (recipe-hooks.mjs), or null where recipes do not run:
//                                then no recipe is taken, listed or opened (404 recipes_off)
//   packages()                 → the library package hooks (package-hooks.mjs): signing, course sources, pictures and
//                                the Slatebox library this server reaches; {} leaves each part out
//   infographics()             → whether infographics are turned on here (infographics/flag.mjs); off (the default),
//                                no infographic is taken, listed, counted or opened (404 infographics_off)
//   infographicsHidden()       → whether the one switch hid them (flag.mjs infographicsHiddenHere): then their refusals
//                                say they are coming back (404 infographics_hidden), the page shows that, not a 404
import { itemMark, strongest } from '../classroom/class-mark.mjs'
import {
  BOARDS_ONLY, BUILTIN_AUTHOR, INTEGRATION_CATEGORIES, KIND_LABELS, LIBRARY_CATEGORIES, LIBRARY_KINDS, LIBRARY_LICENSE, LIBRARY_LIMITS, LISTED_KINDS, QUEUE_STATUSES, QUEUE_WAITING, READY_FIRST,
  UNNAMED_AUTHOR, canReadItem, categoryLabel, categoryLockSentence, libraryError, readIntegrationFields, readMessage, readMeta, reviewStateOf, slugify, transition,
  secretInPath, secretInPathSentence, audienceOf, listedKinds, LIBRARY_AUDIENCES, TEAM_STATUSES, COURSE_QUEUE_STATUSES, licenseOnCopy,
  OPEN_PUBLISH_KINDS, OPEN_PUBLISH_FORMATS, looksFirstWords, courseLooksFirstWords, opensAtOnce, OPEN_FEATURE_ACTIONS, isOpenPublished, isIndexedItem, openListingShape, playsAsBoard,
} from '../../imports/api/common/library-model.mjs'
import { openPublishChecks } from './open-publish.mjs'
import { changedByHand } from '../../imports/api/common/kept-steps.mjs'
import { CHECKING_WORDS, isPublicCourse, publicCourseShape } from '../../imports/api/common/learn/public-course-model.mjs'
import { ENDED_CLASS_SHARING } from '../sharing/ended-class.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { STUDENT_LOCKS, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { recipeRepeat } from '../../imports/api/common/recipe-spec.mjs'
import { INFOGRAPHICS_HIDDEN } from '../../imports/api/common/infographics/flag.mjs'
import { nativeLibraryContent } from '../migrations/infographic-native.mjs'
import { LIBRARY_FORMAT, LIBRARY_TAG } from '../../imports/api/common/infographics/contract.mjs'
import { linkCredit, readRecord } from '../../imports/api/common/infographics/model.mjs'
import { createDecisions } from './decisions.mjs'
import { checkSize, contentHash, snapshotDeck, snapshotRecipe, snapshotSlate, snapshotWorkshop } from './snapshot.mjs'
import { libraryContentForReader } from '../../imports/api/common/makers-words.mjs'
import { checkProposal, localRefinement } from './refine.mjs'
import { personalDataChecks } from './refine-ai.mjs'
import { actsForTeam, everyTeam } from '../teams/named-team.mjs'
import { checkAllowance, countUse, spendAllowance } from './uses.mjs'
import { createLibraryPackages } from './package-import.mjs'
import { unsafeKeyPath } from '../common/document-keys.mjs'
import { copyDocument } from '../actions/slate-copy.mjs'
import { leftOutWords } from '../../imports/api/common/copy-left-out.mjs'
import { contentForCopy, keptFromCopy } from '../common/copy-for-reader.mjs'
import { contentForReader } from './content-for-reader.mjs'
import { boardPlay } from './board-play.mjs'
import { soundOfItem } from './gallery-sounds.mjs'
import { privateSlateDocument } from '../private-slate-document.mjs'
import { componentPlacing, componentSet } from '../../imports/api/common/component-add.mjs'
import { MAIN_BOARD, MAX_BOARDS, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { applyWorkshopEdits, validateWorkshop, rulebook } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { exampleSource, toolSource } from '../../imports/api/common/tool-boards.mjs'
import { searchPattern } from '../../imports/api/common/library-search-words.mjs'
import { offersQuick, quickRunPath } from '../../imports/api/common/learn/course-quick.mjs'

// Events only reviewers read: the refine chat's turns. The kept result reaches the author as refine_kept (its diff, no chat).
const REVIEWER_ONLY_EVENTS = new Set(['refine_proposed'])
// A refine preview waits to be kept for half an hour; an item keeps its last few.
const REFINE_PREVIEW_MS = 30 * 60 * 1000
const REFINE_PREVIEWS = 8
const REVIEWER_ONLY_MESSAGES = new Set(['refine_proposed', 'refine_kept'])
const fail = libraryError
// What a person is told when they open their own submission: plain words, never the API's parameter name.
export const SELF_REVIEW_SENTENCE = 'You sent this one. Ask another administrator to review it, or review it yourself if you are the only one.'
const notFound = () => fail(404, 'not_found', 'There is no such item in the library.')
export const ITEM_CHECKING_WORDS = 'This item is being checked.'
const readCursor = (cursor) => {
  if (cursor === undefined || cursor === null || cursor === '') return 0
  const n = Number.parseInt(String(cursor), 10)
  if (!Number.isSafeInteger(n) || n < 0 || String(n) !== String(cursor)) throw fail(400, 'invalid_request', 'cursor is the next value a listing gave.', { field: 'cursor' })
  return n
}
// How many times an item has been published (approvals; a migrated or built-in item counts its one).
const publishedCountOf = (item) => item?.publishedCount ?? (item?.publishedVersion ? 1 : 0)
const boardKindOf = (workshop) => workshop?.kind ?? (workshop?.lanes?.[0]?.station ? 'map' : 'lanes')
const builtinRefusal = (item) => fail(409, 'builtin', item?.kind === 'component'
  ? 'This is part of Slatebox and can’t be changed here. Branch off it to make your own.'
  : 'This is part of Slatebox and can’t be changed here. Open a copy to make your own.')

/** What a list card shows of an item's content: its kind, its board's kind and how many notes or cards. */
export function previewOf(content) {
  if (!content) return { kind: 'component', notes: 0 }
  if (content.kind === 'integration') return { kind: 'integration', notes: 0, tools: content.probe?.tools?.length ?? 0 }
  // a recipe's card face: its trigger, when it repeats in words, and the integrations it reads and posts through
  if (content.kind === 'recipe') return { kind: 'recipe', notes: 0, trigger: content.spec?.when?.kind || (content.spec?.engine ? 'builtin' : null), repeat: recipeRepeat(content.spec), integrations: content.integrations || [], lines: (content.card || []).map((l) => l.text).slice(0, 4) }
  if (content.kind === 'component') return { kind: 'component', boardKind: boardKindOf(content.workshop), notes: content.workshop?.cards?.length ?? 0, ...(playsAsBoard(content) && { plays: true }) }
  // a course's card: its overview's notes, and how many steps and checks its path holds
  if (content.kind === 'course') return { kind: 'course', notes: content.slate?.nodes?.length ?? 0, steps: content.course?.path?.length ?? 0, checks: (content.course?.path || []).filter((step) => step.kind === 'check').length }
  const board = slateBoards(content.slate)[0]
  const steps = deckSteps(content.deck)
  return {
    kind: content.kind, ...(board && { boardKind: boardKindOf(board.model.workshop) }), notes: content.slate?.nodes?.length ?? 0,
    // A slate or infographic sent with its presentation: its card says "Has a presentation" and offers Play.
    ...(content.deck && content.kind !== 'presentation' && { presentation: true, ...(steps && { steps }) }),
  }
}
// How many steps a deck plays, when it says.
const deckSteps = (deck) => (!changedByHand(deck) && Array.isArray(deck?.direction?.steps) && deck.direction.steps.length) || (Array.isArray(deck?.viewpoints) && deck.viewpoints.length) || 0
// The kinds a slate is published as (its notes, and for a presentation its deck): everything but a board, a recipe and an integration.
const SLATE_KINDS = new Set(['slate', 'presentation'])

// What a version's metadata records (and an approve's diff compares).
const metaOf = (item) => ({
  title: item.title, summary: item.summary,
  ...(item.description && { description: item.description }),
  ...(item.category && { category: item.category }),
  synonyms: item.synonyms || [],
})

// An update to a published item keeps its proposed details beside the live ones (pendingMeta) until
// it is approved: the public keeps seeing what was published. The author and reviewers see both.
const withPending = (item) => (item?.pendingMeta ? { ...item, ...item.pendingMeta } : item)
const pendingSet = (item, meta) => (item.pendingMeta ? Object.fromEntries(Object.entries(meta).map(([field, value]) => ['pendingMeta.' + field, value])) : meta)

// A suggested integration's tools as its author connected them, against what the reviewer's check found
// (each by name and hash): what was added, removed or changed since.
export function toolDrift(before = [], after = []) {
  const was = new Map((before || []).map((tool) => [tool.name, tool.hash]))
  const now = new Map((after || []).map((tool) => [tool.name, tool.hash]))
  const added = [...now.keys()].filter((name) => !was.has(name))
  const removed = [...was.keys()].filter((name) => !now.has(name))
  const changed = [...now.keys()].filter((name) => was.has(name) && was.get(name) !== now.get(name))
  return { added, removed, changed, same: !added.length && !removed.length && !changed.length }
}

// The tools a check found, as the library keeps them: names, groups and hashes only (never the server's words).
const keptTools = (tools = []) => (Array.isArray(tools) ? tools : []).slice(0, 64).map((tool) => ({
  name: String(tool?.name || '').slice(0, 128), group: tool?.group === 'change' ? 'change' : 'lookup', ...(tool?.destructive && { destructive: true }), hash: String(tool?.hash || '').slice(0, 128),
})).filter((tool) => tool.name)

function metaDiff(before = {}, after = {}) {
  const out = {}
  for (const field of ['title', 'summary', 'description', 'category', 'synonyms']) {
    if (JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null)) out[field] = [before[field] ?? null, after[field] ?? null]
  }
  return out
}

// What changed between two versions' content: rule lines for a board, note counts for a slate.
function contentDiff(before, after) {
  if (!before || !after) return {}
  if (after.kind === 'component') {
    try {
      const lines = rulebook().diff(validateWorkshop(before.workshop), validateWorkshop(after.workshop)).lines
      return lines.length ? { rules: lines } : {}
    } catch { return {} }
  }
  const ids = (content) => new Map((content.slate?.nodes || []).map((node) => [node?.options?.id, JSON.stringify(node)]))
  const from = ids(before), to = ids(after)
  let added = 0, removed = 0, changed = 0
  for (const [id, body] of to) if (!from.has(id)) added += 1; else if (from.get(id) !== body) changed += 1
  for (const id of from.keys()) if (!to.has(id)) removed += 1
  return added || removed || changed ? { notes: `${added} added, ${removed} removed, ${changed} changed` } : {}
}

export function createLibraryCore(deps) {
  const {
    items, versions, events, counters = null, slates, saveCore, isLibraryReviewer, loadUser,
    isTeamAdmin = async () => false, adminReaches = async () => false, resolveSlateForUser, latestPresentation = async () => null, publishedPresentation = async () => null,
    copyPresentation = async () => {}, keepSound = async () => {}, applyWorkshopOperations = null, refineWithAI = async () => ({ reply: '' }), notify = async () => {},
    listingGate = null, generateShareId, newId, now = Date.now, appOrigin = () => '', samples = {},
    countReviewers = async () => Number.POSITIVE_INFINITY,
    integrations = () => null,
    recipes = () => null,
    // Courses (kind course): course-hooks.mjs, filled by the learn code at start; until then a course is not started.
    courses = () => null,
    infographics = () => false,
    infographicsHidden = () => false,
    // Library packages (package-hooks.mjs): filled at start by credentials, learn and the library's Meteor side.
    packages = () => ({}),
    // Whether people on a slate paused its agents (agents.control): an agent's call that changes that slate is refused,
    // as its slates.applyOperations is (423 agents_paused).
    agentsPaused = async () => false,
    // Library demand (demand-meteor.js countLibraryCopy): each copy, add and branch counted for the day's demand, once
    // per person, item and day (staff, probes and the author left out). Never waited on for long, never fails a copy.
    countCopy = async () => false,
    // Whether a copy is one of a class slate ({ shareId } → { classCopy: true } or {}, classroom/outside-search-meteor.js).
    classCopyMark = null,
    // Whether the slate with this share id goes with a class its teacher ended (sharing/ended-class.mjs).
    goesWithEndedClass = async () => false,
  } = deps
  const at = () => new Date(now())
  /** A slate's canvas address here. */
  const canvasUrl = (shareId) => `${String(appOrigin() || '').replace(/\/$/, '')}/canvas/${shareId}`

  const isReviewer = async (userId) => Boolean(userId && (await isLibraryReviewer(userId)))
  const integrationsOff = () => fail(404, 'integrations_off', 'Integrations are not available on this server.')
  const recipesOff = () => fail(404, 'recipes_off', 'Recipes are not available on this server.')
  // An infographic is a slate in the infographic format (§12): the generation switch (infographics) never hides one.
  void infographics
  const hiddenKinds = () => [...(recipes() ? [] : ['recipe'])]
  // The one switch (flag.mjs infographicsVisible = false) still hides them: an infographic slate (the infographic format,
  // or an item of the old kind not yet converted) is not listed, counted, exported, opened or copied, and its page says
  // they are coming back. Keyed on the format, so converting an item to a slate never un-hides it.
  const infographicsHiddenNow = () => Boolean(infographicsHidden())
  const isInfographicItem = (item) => item?.kind === 'infographic' || item?.format === LIBRARY_FORMAT
  const HIDDEN_INFOGRAPHICS = { $and: [{ kind: { $ne: 'infographic' } }, { format: { $ne: LIBRARY_FORMAT } }] }
  const withoutHidden = (selector) => (infographicsHiddenNow() ? { $and: [selector, HIDDEN_INFOGRAPHICS] } : selector)
  const recipeHooks = () => {
    const hooks = recipes()
    if (!hooks) throw recipesOff()
    return hooks
  }
  // The team a person is in (an item shared with a team is theirs to read and use).
  const orgOf = async (principal) => (principal?.userId && principal.kind !== 'guest' ? (await loadUser(principal.userId))?.orgId ?? null : null)
  const hooksOrRefuse = () => {
    const hooks = integrations()
    if (!hooks) throw integrationsOff()
    return hooks
  }
  // A refusal from the code that reaches MCP servers keeps its status, code and sentence.
  const asLibraryError = (error) => (error?.status && error?.code ? fail(error.status, error.code, error.message, error.details) : error)
  // The one sharing rule (sharing/sharing-refusal.mjs): a student account (Slatebox Classes) sends nothing to the public
  // library ('publish') and shares nothing with its teacher's whole team ('outsideInvite'). Taking an item back stays open.
  async function refuseStudent(principal, kind) {
    const refusal = principal?.userId ? sharingRefusal({ user: await loadUser(principal.userId), kind }) : null
    if (refusal) throw fail(refusal.status, refusal.code, refusal.message)
  }
  // What is published to be copied is copied whole by a person with an account of their own: a teacher elsewhere needs its
  // answers. A student account, a guest and a caller without an account copy what a reader of it is given
  // (common/copy-for-reader.mjs), and are told so; a course, whose answers stand beside its slates, they don't copy.
  const isStudent = async (principal) => Boolean(principal?.userId) && isStudentAccount(await loadUser(principal.userId))
  const copiesWhole = async (principal) => {
    const user = principal?.userId && principal.kind !== 'guest' ? await loadUser(principal.userId) : null
    return Boolean(user) && !user.isAnonymous && !isStudentAccount(user)
  }
  // (its author, whoever they are, has their own whole)
  const contentCopiedBy = async (principal, content, own = false) => (own || (await copiesWhole(principal)) ? content : contentForCopy(content))
  const leftOutOf = (content, version) => {
    const warnings = content === version.content ? [] : leftOutWords(keptFromCopy(version.content))
    return warnings.length && { warnings }
  }
  async function agentsGate(principal, slate) {
    if (principal?.kind === 'agent' && slate?._id && (await agentsPaused(slate._id)))
      throw fail(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
  }
  async function requireReviewer(principal) {
    if (!(await isReviewer(principal?.userId))) throw fail(403, 'reviewer_required', 'Only an administrator of this server reviews library submissions.')
  }
  async function findItem(ref) {
    if (typeof ref !== 'string' || !ref) return null
    return (await items.findOne({ _id: ref })) || (await items.findOne({ slug: ref.toLowerCase() }))
  }
  async function readableItem(principal, ref) {
    const item = await findItem(ref)
    const reviewer = await isReviewer(principal?.userId)
    // a public course reports hid: its page says so (anyone may know it is being checked; only its author and
    // administrators read it meanwhile)
    if (item?.kind === 'course' && item.status === 'hidden' && !reviewer && !(principal?.userId && item.authorId === principal.userId))
      throw fail(423, 'course_checking', CHECKING_WORDS)
    // a presentation or infographic an administrator hid while checking it says so too
    if (opensAtOnce(item) && item.listing && item.status === 'hidden' && !reviewer && !(principal?.userId && item.authorId === principal.userId))
      throw fail(423, 'item_checking', ITEM_CHECKING_WORDS)
    const orgId = item?.team?.orgId ? await orgOf(principal) : null
    if (!canReadItem(item, { userId: principal?.userId, reviewer, orgId })) throw notFound()
    if (item.kind === 'integration' && !integrations()) throw notFound()
    if (item.kind === 'recipe' && !recipes()) throw notFound()
    if (isInfographicItem(item) && infographicsHiddenNow()) throw fail(404, 'infographics_hidden', INFOGRAPHICS_HIDDEN)
    // teamMember: the caller is in the team the item is shared with, so its team version is theirs to read
    const teamMember = Boolean(orgId && orgId === item.team?.orgId && TEAM_STATUSES.concat('published').includes(item.status))
    return { item, reviewer, teamMember, privileged: reviewer || Boolean(principal?.userId && item.authorId === principal.userId) }
  }
  async function authoredItem(principal, ref) {
    const item = await findItem(ref)
    if (!item) throw notFound()
    if (item.origin === 'builtin') throw builtinRefusal(item)
    if (!principal?.userId || item.authorId !== principal.userId) {
      if (canReadItem(item, { userId: principal?.userId })) throw fail(403, 'author_required', 'Only its author can do this.')
      throw notFound()
    }
    return item
  }
  async function displayName(userId) {
    const user = userId ? await loadUser(userId) : null
    const name = typeof user?.name === 'string' ? user.name.trim().slice(0, 80) : ''
    return name || UNNAMED_AUTHOR
  }
  async function log(item, type, actor, extra = {}) {
    const row = { _id: newId(), itemId: item._id, at: at(), actor, type, ...extra }
    await events.insertOne(row)
    return row
  }
  // What was made from a slate that goes with an ended class is not in the library any more; the copies others made stay theirs.
  async function takeOut(item) {
    await items.updateOne({ _id: item._id }, { $set: { status: 'unpublished', reviewStatus: null, updatedAt: at() }, $unset: { pendingVersion: '', pendingMeta: '', ...REVIEW_LEFTOVERS } })
    await log(item, 'unpublished', { kind: 'system', userId: null, name: 'Slatebox' }, { message: 'The class its slate goes with has ended.' })
  }
  /** slates: [{ shareId, ownItemsOf }], those that go with a class its teacher ended (sharing/close-for-all-meteor.js). A course is its teacher's and stays. */
  async function takeOutOn(slates) {
    const open = { $or: [{ status: { $in: ['published', 'hidden', 'submitted', 'in_review'] } }, { reviewStatus: { $in: ['submitted', 'in_review'] } }] }
    for (const { shareId, ownItemsOf } of slates) {
      for (const item of await items.find({ sourceShareId: shareId, kind: { $ne: 'course' }, ...open }).toArray()) if (!ownItemsOf || item.authorId !== ownItemsOf) await takeOut(item)
    }
  }
  const madeFromEnded = async (item) => Boolean(item?.sourceShareId) && item.kind !== 'course' && Boolean(await goesWithEndedClass(item.sourceShareId))
  const classEnded = () => fail(409, 'class_ended', ENDED_CLASS_SHARING)
  // Asked again once it is out: the class may have ended meanwhile, and its end looked before this was there.
  async function notOfEnded(item) {
    if (!(await madeFromEnded(item))) return
    await takeOut(item)
    throw classEnded()
  }
  const authorActor = async (principal) => ({ kind: 'author', userId: principal.userId, name: await displayName(principal.userId) })
  const reviewerActor = async (principal) => ({ kind: 'reviewer', userId: principal.userId, name: await displayName(principal.userId) })
  // What one review round leaves on an item (a recipe reviewer's change and its facts): cleared when the round ends.
  const REVIEW_LEFTOVERS = Object.freeze({ reviewSpec: '', reviewSpecVersion: '', reviewCheck: '', waiting: '' })
  const lastMessage = (by, text) => (text ? { lastMessage: { at: at(), by, text: text.slice(0, 300) } } : {})

  async function versionOf(item, n) {
    const row = n ? await versions.findOne({ itemId: item._id, n }) : null
    // read, previewed, copied or reviewed: never the words its author made the slate from (contentHash stays the stored one's)
    return row?.content ? { ...row, content: libraryContentForReader(row.content) } : row
  }
  const { standingOn, askFirst } = createDecisions({ items, events, versionOf })
  // A recipe under review: the reviewer's kept change when it was made to this very version, else the version as sent.
  const reviewedSpec = (item, version) => (item.reviewSpec && version && item.reviewSpecVersion === version.n ? item.reviewSpec : version?.content?.spec)
  // The version a caller sees: the public see the published one; the item's team also the one shared
  // with it (never anyone outside that team: it was never reviewed); the author and reviewers may name
  // any, and by default see the one waiting for review (or the author's draft when nothing was submitted).
  // With no version asked for, a published item is served at its pin (what its posters and share picture show), and
  // the same version is what Open a copy, Add to project and a branch take: the page and the copy never differ.
  const pinnedOf = (item, input) => (input?.version === undefined && item.status === 'published' && Number.isInteger(item.pinnedVersion) && item.pinnedVersion !== item.publishedVersion ? item.pinnedVersion : undefined)
  async function visibleVersion(item, privileged, n, teamMember = false) {
    const found = await chosenVersion(item, privileged, n, teamMember)
    // an imported item is shown and copied when every field has a name this server stores
    if (item.origin === 'imported' && unsafeKeyPath(found?.content)) throw fail(409, 'invalid_package', 'This item has a field with a name this server does not store.')
    return found
  }
  async function chosenVersion(item, privileged, n, teamMember) {
    const teamVersion = teamMember ? item.team?.version : undefined
    if (n !== undefined && n !== null) {
      if (!privileged && n !== item.publishedVersion && n !== item.pinnedVersion && (teamVersion === undefined || n !== teamVersion)) throw notFound()
      const found = await versionOf(item, n)
      if (!found) throw fail(404, 'not_found', 'There is no such version.')
      return found
    }
    // A team member reads the version shared with the team when the item is not published.
    const chosen = privileged ? item.pendingVersion ?? item.publishedVersion ?? item.team?.version : item.publishedVersion ?? teamVersion
    if (chosen) return versionOf(item, chosen)
    if (privileged && item.draft) return { n: 0, meta: metaOf(item), content: libraryContentForReader(item.draft), source: 'draft' }
    throw fail(404, 'not_found', 'This item has no version yet.')
  }

  async function writeVersion(item, { source, content, createdBy, meta }) {
    const sizeBytes = checkSize(content)
    const n = (item.versionCount || 0) + 1
    const row = { _id: `${item._id}:${n}`, itemId: item._id, n, source, createdAt: at(), createdBy: createdBy ?? null, meta, content, contentHash: contentHash(content), sizeBytes }
    await versions.insertOne(row)
    return row
  }

  // Approving publishes the version its author sent, as the reviewer left it on the review copy: the
  // reviewed content and details go into that same version, so a review never adds a number of its own
  // (the version people see is the stored publishedVersion, and a branch's provenance names the same).
  // What the author sent first is kept beside it (submitted), once.
  async function publishReviewed(row, { content, meta, reviewedBy }) {
    const sizeBytes = checkSize(content)
    const hash = contentHash(content)
    const changed = row.contentHash !== hash || JSON.stringify(row.meta ?? null) !== JSON.stringify(meta)
    const submitted = !row.submitted && changed
      ? { submitted: { content: row.content, meta: row.meta, contentHash: row.contentHash, sizeBytes: row.sizeBytes, createdBy: row.createdBy ?? null } }
      : {}
    const set = { content, meta, contentHash: hash, sizeBytes, reviewedAt: at(), reviewedBy, ...submitted }
    await versions.updateOne({ _id: row._id }, { $set: set })
    return { ...row, ...set }
  }

  // ---------- shapes ----------
  const url = (item) => `${appOrigin().replace(/\/$/, '')}/library/${item.slug}`
  function summary(item) {
    return {
      id: item._id, slug: item.slug, kind: item.kind, origin: item.origin, title: item.title, summary: item.summary,
      // a display and search hint: an infographic slate (§12)
      ...(item.format && { format: item.format }),
      ...(item.category && { category: item.category }),
      authorName: item.authorName, ...(item.publishedAt && { publishedAt: new Date(item.publishedAt).toISOString() }),
      counts: { copies: item.counts?.copies ?? 0, adds: item.counts?.adds ?? 0, branches: item.counts?.branches ?? 0 },
      provenance: item.provenance || {}, url: url(item), preview: item.preview || { kind: item.kind, notes: 0 },
      audience: audienceOf(item),
      // a Slatebox recipe's install sheet: a toggle for the one that goes with it, the line it pairs with, its webhook
      ...(item.kind === 'recipe' && item.recipeAlso && { also: item.recipeAlso }),
      ...(item.kind === 'recipe' && item.pairsWith && { pairsWith: item.pairsWith }),
      ...(item.kind === 'recipe' && item.recipeHook && { recipeHook: true }),
      ...(item.kind === 'recipe' && item.recipePage && { page: item.recipePage }),
      ...(item.kind === 'integration' && item.integration && { integration: integrationShape(item.integration) }),
      // a public course: its topic, tags, length, visibility, whether it is indexable and its rating
      ...(isPublicCourse(item) && { course: publicCourseShape(item) }),
      // a presentation or infographic published at once: where it stands with the library and the index
      ...(isOpenPublished(item) && { listing: openListingShape(item) }),
      // whether search engines and agents may index it (the marketing site renders the rest noindex, nofollow)
      indexed: isIndexedItem(item),
    }
  }
  // What anyone may read of an integration once it is published (its author agreed): the address, its
  // homepage, how it signs in, and the tools the reviewer checked (names and hashes). Never a sign-in.
  function integrationShape(fields) {
    return {
      address: fields.address, host: fields.host, ...(fields.homepage && { homepage: fields.homepage }), auth: fields.auth || 'none',
      ...(fields.reviewedTools && { reviewedTools: fields.reviewedTools.map(({ name, hash }) => ({ name, hash })) }),
      ...(fields.reviewedAt && { reviewedAt: new Date(fields.reviewedAt).toISOString() }),
      ...(fields.signIn !== undefined && { signIn: fields.signIn }),
    }
  }
  function detail(item, privileged) {
    return {
      ...summary(item),
      ...(item.description && { description: item.description }),
      synonyms: item.synonyms || [], license: item.license || LIBRARY_LICENSE, categoryLocked: Boolean(item.categoryLocked),
      ...(item.attribution && { attribution: item.attribution }),
      versionCount: item.versionCount || 0, ...(item.publishedVersion && { publishedVersion: item.publishedVersion }),
      ...(item.pinnedVersion && { pinnedVersion: item.pinnedVersion }),
      // Said only once it is more than one: absent means published once (the export stays within one exec result).
      ...(publishedCountOf(item) > 1 && { publishedCount: publishedCountOf(item) }),
      ...(privileged && {
        status: item.status, ...(item.reviewStatus && { reviewStatus: item.reviewStatus }),
        ...(item.pendingVersion && { pendingVersion: item.pendingVersion }),
        ...(item.pendingMeta && { pendingMeta: item.pendingMeta }),
        ...(item.draftMeta && { draftMeta: item.draftMeta }),
        ...(item.sourceShareId && { sourceShareId: item.sourceShareId }),
        ...(item.reviewShareId && { reviewShareId: item.reviewShareId }),
        ...((item.waiting || courseLooksFirstWords(item.course)) && { waiting: item.waiting || courseLooksFirstWords(item.course) }),
        ...(item.held && { held: { status: item.held.status, ...(item.held.message && { message: item.held.message }) } }),
        ...(item.lastMessage && { lastMessage: { ...item.lastMessage, at: new Date(item.lastMessage.at).toISOString() } }),
        ...(item.pendingIntegration && { pendingIntegration: integrationShape(item.pendingIntegration) }),
        ...(item.integration?.integrationId && { integrationId: item.integration.integrationId }),
        ...(item.reviewProbe && { reviewProbe: item.reviewProbe }),
        ...(isOpenPublished(item) && { listing: openListingShape(item, { privileged: true }) }),
      }),
    }
  }
  // A version kept before the library stopped storing how an integration's author signed in still never says it.
  const withoutAuthorSignIn = (content) => {
    if (!content?.probe || !('signedInWith' in content.probe)) return content
    const { signedInWith, ...probe } = content.probe
    return { ...content, probe }
  }
  // whole: for its author and the reviewers; anyone else is given what a reader of its slate is (content-for-reader.mjs)
  const versionShape = (version, { whole = false } = {}) => ({ n: version.n, meta: version.meta, content: withoutAuthorSignIn(whole ? version.content : contentForReader(version.content)), ...(version.createdAt && { createdAt: new Date(version.createdAt).toISOString() }) })
  // The thread as its reader may see it. Reviewers see everything. An author sees what was decided and
  // said to them, never the reviewer's own refine chat (refine_proposed), what a review copy was, or
  // anyone's account id.
  const eventShape = (row, { reviewer = false } = {}) => {
    const actor = reviewer || !row.actor ? row.actor : { kind: row.actor.kind, name: row.actor.name }
    const message = row.message && (reviewer || !REVIEWER_ONLY_MESSAGES.has(row.type)) ? row.message : undefined
    const diff = row.diff && (reviewer || row.type !== 'review_opened') ? row.diff : undefined
    return { id: row._id, at: new Date(row.at).toISOString(), actor, type: row.type,
      ...(message && { message }), ...(diff && { diff }), ...(row.version !== undefined && { version: row.version }) }
  }
  const threadFor = (rows, reviewer) => rows.filter((row) => reviewer || !REVIEWER_ONLY_EVENTS.has(row.type)).map((row) => eventShape(row, { reviewer }))

  async function page(selector, sort, cursor, limit) {
    const skip = readCursor(cursor)
    const shown = withoutHidden(selector)
    const rows = await items.find(shown, { sort, skip, limit: limit + 1 }).toArray()
    const total = await items.countDocuments(shown)
    return { rows: rows.slice(0, limit), next: rows.length > limit ? String(skip + limit) : undefined, total }
  }

  // Published and looked at (isIndexedItem as a query): a public course once it is indexable (course-moderation.mjs), never
  // unlisted, and a presentation or infographic published at once only once an administrator indexed it.
  const LOOKED_AT = [
    { $or: [{ kind: { $ne: 'course' } }, { origin: { $ne: 'user' } }, { 'course.indexable': true, 'course.visibility': { $ne: 'unlisted' } }] },
    { $or: [{ listing: { $exists: false } }, { 'listing.indexable': true, 'listing.visibility': { $ne: 'unlisted' } }] },
  ]

  // ---------- reads ----------
  async function list(principal, input = {}) {
    // An integration is listed only when asked for by name, and only where integrations run; a recipe only where recipes run.
    if (input.kind === 'integration' && !integrations()) return { items: [], total: 0 }
    if (input.kind === 'recipe' && !recipes()) return { items: [], total: 0 }
    // kind infographic (callers from before infographics were slates): the slates in the infographic format
    if (input.kind === 'infographic' || input.format === LIBRARY_FORMAT) {
      if (infographicsHiddenNow()) return { items: [], total: 0 }
      if (input.kind === 'infographic') input = { ...input, kind: undefined, format: LIBRARY_FORMAT }
    }
    // Public (published) items, and the ones shared with the caller's team. audience narrows to one.
    const orgId = await orgOf(principal)
    const team = orgId ? { 'team.orgId': orgId, 'team.version': { $exists: true }, status: { $in: [...TEAM_STATUSES] } } : null
    const ready = input.audience === READY_FIRST
    const seen = ready ? [{ status: 'published', $and: LOOKED_AT }] : input.audience === 'team' ? (team ? [team] : []) : input.audience === 'public' || !team ? [{ status: 'published' }] : [{ status: 'published' }, team]
    if (!seen.length) return { items: [], total: 0 }
    // a course its author made link only (unlisted) is never listed
    // nor a presentation or infographic published link only (in review for the library, or kept link only)
    const selector = { $and: [{ $or: seen }, { 'course.visibility': { $ne: 'unlisted' } }, { 'listing.visibility': { $ne: 'unlisted' } }] }
    selector.kind = input.kind || { $in: listedKinds({ recipesOn: Boolean(recipes()) }) }
    // format: the slates shown and found as infographics (/infographics is the library filtered by it)
    // boards: slates that are neither a design (Make & print) nor an infographic
    if (input.format === BOARDS_ONLY) { selector.kind = 'slate'; selector.$and.push({ category: { $ne: 'make' } }, { format: { $ne: LIBRARY_FORMAT } }) }
    else if (input.format) selector.format = input.format
    if (infographicsHiddenNow()) selector.$and.push(HIDDEN_INFOGRAPHICS)
    if (input.category) selector.category = input.category
    if (input.origin) selector.origin = input.origin
    const q = typeof input.q === 'string' ? input.q.trim().slice(0, 100) : ''
    if (q) {
      // a kanban, a postmortem, an org chart, an OKR: the words of the item meant too (library-search-words.mjs)
      const pattern = searchPattern(q)
      selector.$and.push({ $or: [{ title: pattern }, { summary: pattern }, { synonyms: pattern }, { description: pattern }] })
    }
    const sort = input.sort === 'popular' ? { popularity: -1, publishedAt: -1, _id: 1 } : { publishedAt: -1, _id: 1 }
    const limit = Math.min(Math.max(Number(input.limit) || 24, 1), LIBRARY_LIMITS.listLimit)
    const { rows, next, total } = await page(selector, sort, input.cursor, limit)
    if (ready) {
      // the start page: however many newer ones wait to be looked at, these keep their places, and the team's own follow
      const room = limit - rows.length, own = team && room ? (await page({ ...selector, $and: [team, ...selector.$and.slice(1)] }, sort, undefined, limit)).rows.filter((row) => !rows.some(({ _id }) => _id === row._id)) : []
      // (with the words each is looked for by: typing on that page narrows them, and asks nothing)
      return { items: [...rows, ...own.slice(0, room)].map((row) => ({ ...summary(row), ...(row.synonyms?.length && { tags: row.synonyms.slice(0, 12) }) })), total: total + own.length }
    }
    // a list of courses, or a search, names each course's quick run (an agent hands it on: course-runs.mjs); a browse of
    // every kind does not, so an agent looking for a slate or a component is not told to hand the person a course
    const quick = input.kind === 'course' || q ? await quickRunsOf(rows) : new Map()
    // The first page also counts what each category holds under the same kind, words and audience (the category
    // itself left out), so the gallery offers only the category chips that lead somewhere.
    const facets = input.cursor ? null : await categoryFacets(selector, input.kind === 'integration' ? INTEGRATION_CATEGORIES : LIBRARY_CATEGORIES)
    return { items: rows.map((row) => withQuickRun(summary(row), quick.get(row._id))), ...(next && { next }), total, ...(facets && { facets }) }
  }

  // A course's quick run (courses everywhere, 2026-12-13): "Quick run, about 10 minutes" is the link a course in the
  // library leads with for a person and for an agent (quickRunUrl; course-runs.mjs hands it on). Only a course whose
  // served version marks a quick run (course-quick.mjs offersQuick) has one.
  const servedOf = (item) => (Number.isInteger(item.pinnedVersion) ? item.pinnedVersion : item.publishedVersion)
  const quickRunUrlOf = (item, content) => {
    const script = content?.script
    return item?.kind === 'course' && item.slug && Array.isArray(script?.steps) && offersQuick(script) ? `${appOrigin().replace(/\/$/, '')}${quickRunPath(item.slug)}` : null
  }
  const withQuickRun = (shape, quickRunUrl) => (quickRunUrl ? { ...shape, quickRunUrl } : shape)
  /** itemId → quickRunUrl for the published courses among `rows` (one read of their served versions' marks). */
  async function quickRunsOf(rows) {
    const courses = rows.filter((row) => row.kind === 'course' && row.status === 'published' && Number.isInteger(servedOf(row)))
    const out = new Map()
    if (!courses.length) return out
    const found = await versions.find({ $or: courses.map((row) => ({ itemId: row._id, n: servedOf(row) })) }, { projection: { itemId: 1, n: 1, 'content.script.steps.quick': 1, 'content.script.steps.kind': 1 } }).toArray()
    for (const row of courses) {
      const version = found.find((v) => v.itemId === row._id && v.n === servedOf(row))
      const quickRunUrl = version ? quickRunUrlOf(row, version.content) : null
      if (quickRunUrl) out.set(row._id, quickRunUrl)
    }
    return out
  }

  /** { all, categories: { plan: n, ... } }: a list selector's items, in all and in each category (its own category ignored). */
  async function categoryFacets(selector, categories) {
    const { category: _category, ...rest } = selector
    const [all, ...each] = await Promise.all([rest, ...categories.map((category) => ({ ...rest, category }))].map((one) => items.countDocuments(one)))
    return { all, categories: Object.fromEntries(categories.map((category, i) => [category, each[i]])) }
  }

  async function get(principal, input) {
    const { item, privileged, reviewer, teamMember } = await readableItem(principal, input.itemId)
    const version = await visibleVersion(item, privileged, input.version ?? pinnedOf(item, input), teamMember)
    // Its author and reviewers also read the review thread (the review panel and My library show it).
    const thread = privileged && item.origin !== 'builtin'
      ? threadFor((await events.find({ itemId: item._id }, { sort: { at: -1, _id: -1 }, limit: 100 }).toArray()).reverse(), reviewer)
      : null
    return { item: withQuickRun(detail(item, privileged), item.status === 'published' ? quickRunUrlOf(item, version?.content) : null), version: versionShape(version, { whole: privileged }), ...(thread && { thread }) }
  }

  // Play on a smart component: its board, step by step (board-play.mjs), of the version its page shows and as a reader of the page
  // has it, for its author too. Kept for the versions asked last; nothing is stored.
  const boardPlays = new Map()
  async function play(principal, { itemId }) {
    const { item, teamMember } = await readableItem(principal, itemId)
    if (item.kind !== 'component') return { presentation: null }
    const version = await visibleVersion(item, false, pinnedOf(item, {}), teamMember)
    const key = JSON.stringify([version._id ?? `${item._id}:${version.n}`, item.title])
    if (!boardPlays.has(key)) {
      const made = boardPlay(contentForReader(version.content), item.title)
      if (boardPlays.size >= 40) boardPlays.delete(boardPlays.keys().next().value)
      boardPlays.set(key, made)
    }
    return { presentation: boardPlays.get(key) }
  }

  /** What a presentation of the library sounds like, for whoever may read it as it was published; null: nothing. */
  const sound = async (principal, { itemId }) => soundOfItem((await readableItem(principal, itemId)).item)

  async function stats() {
    // where recipes do not run here (or infographics are off), no count or date says one is in the library
    const hiddenNow = hiddenKinds()
    const hidden = { ...(hiddenNow.length && { kind: { $nin: hiddenNow } }), ...(infographicsHiddenNow() && HIDDEN_INFOGRAPHICS) }
    const count = (selector) => items.countDocuments({ status: 'published', 'listing.visibility': { $ne: 'unlisted' }, ...hidden, ...selector })
    const [builtin, community, slatesN, presentations] = await Promise.all([
      count({ kind: 'component', origin: 'builtin' }), count({ kind: 'component', origin: 'user' }),
      count({ kind: 'slate' }), count({ kind: 'presentation' }),
    ])
    const categories = {}
    for (const category of LIBRARY_CATEGORIES) categories[category] = await count({ category })
    const [latest] = await items.find({ status: 'published', ...hidden }, { sort: { publishedAt: -1 }, limit: 1 }).toArray()
    // Recipes are counted, and their tab shown, only where recipes run here.
    const recipesN = recipes() ? await count({ kind: 'recipe' }) : null
    // Infographic slates (the infographic format), whatever the generation switch says: said once there is one (none
    // while the one switch hides them).
    const infographicsN = infographicsHiddenNow() ? 0 : await count({ format: LIBRARY_FORMAT })
    return {
      components: { builtin, community, total: builtin + community }, slates: slatesN, presentations, categories,
      ...(infographicsN > 0 && { infographics: infographicsN }),
      ...(recipesN !== null && { recipes: recipesN }),
      ...(latest?.publishedAt && { updatedAt: new Date(latest.publishedAt).toISOString() }),
    }
  }

  async function exportPage(_principal, input = {}) {
    // kind: one kind (integration is exported only when named: a self-hosted install's catalog reads it,
    // enterprise/server/cloud-library.mjs); without it, what the public gallery is built from.
    if (input.kind === 'integration' && !integrations()) return { items: [] }
    if (input.kind === 'recipe' && !recipes()) return { items: [] }
    // the public gallery is indexed: only what has been looked at
    const selector = { status: 'published', kind: input.kind || { $in: [...LISTED_KINDS] }, $and: LOOKED_AT }
    const { rows, next } = await page(selector, { _id: 1 }, input.cursor, LIBRARY_LIMITS.exportPage)
    const out = []
    for (const item of rows) {
      const version = await versionOf(item, item.publishedVersion)
      if (version) out.push({ ...detail(item, false), version: versionShape(version) })
    }
    return { items: out, ...(next && { next }) }
  }

  async function mine(principal, input = {}) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Sign in to see your library.')
    const selector = { authorId: principal.userId }
    if (input.status) selector.$or = [{ status: input.status }, { reviewStatus: input.status }]
    const rows = await items.find(selector, { sort: { updatedAt: -1 }, limit: 200 }).toArray()
    const reviewer = await isReviewer(principal.userId)
    const out = []
    for (const item of rows) {
      const selectorFor = { itemId: item._id, ...(!reviewer && { type: { $nin: [...REVIEWER_ONLY_EVENTS] } }) }
      const thread = await events.find(selectorFor, { sort: { at: -1, _id: -1 }, limit: LIBRARY_LIMITS.mineEvents }).toArray()
      const held = await standingOn(item)
      out.push({ ...detail(item.held || held?.status !== 'unpublished' ? item : { ...item, held }, true), events: threadFor(thread.reverse(), reviewer) })
    }
    // Before publishing a slate (the publish dialog, an agent): what its presentation would be.
    if (input.shareId) return { items: out, presentation: (await presentationOffer(principal, input)).presentation }
    return { items: out }
  }

  // ---------- forks and branches ----------
  // placement: the project or folder it goes in, as place.mjs checked it ({ projectId, orgId }): a slate in a
  // project is its team's. libraryRef: what a project holds it as (projects.items.add).
  // An item made from a class slate, and every copy of it, say so for the server alone (classroom/outside-search.mjs classCopy). The
  // item keeps it from when it was sent; one sent before that is known by its slate, while that is there.
  const fromClass = async (item) => { const classCopy = await itemMark(item, classCopyMark); return classCopy ? { classCopy } : {} }
  // (the slate a component is added to holds its words from then on)
  const markSlate = async (slate, item) => {
    const mark = await fromClass(item)
    if (mark.classCopy) await slates.updateOne({ _id: slate._id, ...(mark.classCopy !== true && { classCopy: { $ne: true } }) }, { $set: mark, $unset: { classCopyFrom: '' } })
  }
  // What an item says of itself, asked of its slate whenever its content is taken from there (a class slate's stays one).
  const slateMark = async (shareId, item = null) => ({ fromClassSlate: strongest(item?.fromClassSlate === true, (await classCopyMark?.({ shareId }))?.classCopy) })
  async function newSlate(principal, content, { name, libraryOrigin, library, placement = null, libraryRef = null, item = null, boardSource = null } = {}) {
    const user = await loadUser(principal.userId)
    if (!user) throw fail(404, 'not_found', 'Your account could not be found.')
    const shareId = await generateShareId()
    const id = newId()
    // a version stored before infographics were slates (the boot migration converts them) is copied as one now
    const slate = content.slate ? nativeLibraryContent({ kind: 'slate', slate: content.slate })?.slate || content.slate : null
    const row = slate
      ? copyDocument(slate, { id, shareId, user, now: now(), name, libraryOrigin, placement })
      : privateSlateDocument({ content: { ...content.row, ...(libraryOrigin && { libraryOrigin }) }, id, user, shareId, now: now() })
    if (!content.slate && placement?.projectId) {
      row.projectId = placement.projectId
      if (placement.orgId) row.orgId = placement.orgId
      else delete row.orgId
    }
    if (library) row.library = library
    // where a drafted board's cards come from, said beside it (tool-boards.mjs)
    if (boardSource) row.options = { ...row.options, boardSource }
    if (libraryRef) row.libraryRef = { ...libraryRef }
    // an infographic slate's copy: its credit opens the copy itself, its provenance says which item and version it came from
    if (row.options?.infographic?.v === 2 && row.options.infographic.provenance) {
      Object.assign(row, linkCredit(row, canvasUrl(shareId)))
      if (libraryOrigin?.itemId) row.options = { ...row.options, infographic: { ...row.options.infographic, provenance: { ...row.options.infographic.provenance, from: { itemId: libraryOrigin.itemId, ...(Number.isInteger(libraryOrigin.version) && { version: libraryOrigin.version }) } } } }
    }
    Object.assign(row, await fromClass(item))
    const made = await saveCore.create({ row, actor: principal, source: 'library', classChecked: true })
    return { shareId, revision: made.revision ?? 1, user, row }
  }
  // An item's deck beside its copied slate, as the copier's own private presentation; one of Slatebox's own sounds as it does in the library
  // (gallery-sounds.mjs). A copy whose sound could not be kept is a copy all the same.
  async function copyDeck(principal, item, deck, made) {
    await copyPresentation({ ...deck, isPublished: false, isPublic: false, libraryCopy: true }, { shareId: made.shareId, sourceShareId: null, user: made.user, now: now() })
    const sound = soundOfItem(item)
    if (sound) await Promise.resolve(keepSound(made.row, principal.userId, sound)).catch(() => {})
  }
  // A slate holding one board, at the top left, as its first board.
  const boardSlateContent = (workshop, name) => {
    const set = componentSet(workshop, { x: 40, y: 40 })
    return { row: { options: { name: name.slice(0, 200), description: '', workshopOrigin: set['options.workshopOrigin'] }, nodes: [], nativeCanvasDrawing: true, creative: set.creative } }
  }
  // A component's board is called what its item is called (a built-in's is its entry's name).
  const boardTitle = (item, version) => version.meta?.title || item.title || version.content.workshop?.title || 'Board'
  const named = (title, topic) => (topic ? `${title}: ${topic.replace(/\s+/g, ' ').trim()}`.slice(0, 120) : title)
  // One use counted per signed-in person and item (uses.mjs): never a guest, never twice.
  const bump = async (item, field, principal) => {
    const counted = await countUse({ items, counters, itemId: item._id, field, userId: principal?.userId, guest: principal?.kind === 'guest' })
    await Promise.resolve(countCopy({ item, userId: principal?.userId ?? null })).catch(() => false)
    return counted
  }
  const spend = (principal, action) => spendAllowance({ counters, userId: principal?.userId, action, now })
  const allowanceLeft = (principal, action) => checkAllowance({ counters, userId: principal?.userId, action, now })

  async function fork(principal, input, { mode = 'save' } = {}) {
    const { item, privileged, teamMember } = await readableItem(principal, input.itemId)
    if (item.kind === 'integration') throw fail(400, 'invalid_request', 'An integration is connected from Connect an integration, not copied.', { field: 'itemId' })
    const version = await visibleVersion(item, privileged, input.version ?? pinnedOf(item, input), teamMember)
    if (input.tabletop && item.kind !== 'course') throw fail(400, 'invalid_request', 'Choose a team tabletop from its course.')
    if (item.kind === 'recipe') return installRecipe(principal, item, version, input, mode)
    if (item.kind === 'course') return startCourse(principal, item, version, input, mode)
    // Kept on the copy and every later copy: the credit its licence asks for (whose it is, and where from).
    const origin = { itemId: item._id, version: version.n, kind: item.kind, title: item.title, ...(item.authorName && { authorName: item.authorName }) }
    if (item.kind !== 'component') {
      if (input.targetShareId) throw fail(400, 'invalid_request', 'Only a smart component is added to a slate. A slate, infographic or presentation opens as a copy of its own.', { field: 'targetShareId' })
      const name = input.name || version.meta?.title || item.title
      if (mode === 'preview') return { shareId: null, itemId: item._id, version: version.n, name, notes: version.content.slate?.nodes?.length ?? 0 }
      await spend(principal, 'fork')
      // An infographic's copy is an ordinary slate: its notes, connectors and cited facts, its credit linked to the copy's
      // own canvas, and its provenance saying where it came from (newSlate).
      const content = await contentCopiedBy(principal, version.content, privileged)
      const made = await newSlate(principal, content, { name, libraryOrigin: origin, item })
      // The deck comes along as the copier's own private presentation, marked as a library copy: Present plays it as
      // it was published (presentationPlan.mjs needsPlan keeps it) instead of planning the slate again. A slate or
      // infographic sent with its presentation brings it the same way.
      if (SLATE_KINDS.has(item.kind) && content.deck)
        await copyDeck(principal, item, content.deck, made)
      await bump(item, 'copies', principal)
      return { shareId: made.shareId, url: canvasUrl(made.shareId), title: name, revision: made.revision, itemId: item._id, version: version.n, ...leftOutOf(content, version) }
    }
    const content = await contentCopiedBy(principal, version.content, privileged), said = leftOutOf(content, version)
    const workshop = validateWorkshop({ ...structuredClone(content.workshop), title: named(boardTitle(item, version), input.topic) })
    if (!input.targetShareId) {
      if (mode === 'preview') return { shareId: null, itemId: item._id, version: version.n, canvas: { workshop, origin: { x: 40, y: 40 } }, ...said }
      await spend(principal, 'fork')
      const made = await newSlate(principal, boardSlateContent(workshop, input.name || workshop.title), { libraryOrigin: origin, item })
      await bump(item, 'adds', principal)
      return { shareId: made.shareId, revision: made.revision, boardId: MAIN_BOARD, itemId: item._id, version: version.n, ...said }
    }
    const found = await resolveSlateForUser(input.targetShareId, principal.userId)
    if (!found?.canRead) throw fail(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) throw fail(403, 'forbidden', 'You can view this slate but not add to it.')
    const slate = found.slate
    const held = slateBoards(slate).length
    if (slate.creative && !held) throw fail(409, 'component_opens_new_slate', 'This slate can’t hold a board.')
    if (held >= MAX_BOARDS) throw fail(409, 'component_opens_new_slate', `This slate holds ${MAX_BOARDS} boards, the most for now. Add it on a new slate?`)
    if (input.expectedRevision !== undefined && (slate.revision ?? 0) !== input.expectedRevision)
      throw fail(409, 'slate_changed', 'The slate changed since you read it. Read it again and send its revision.', { revision: slate.revision ?? 0 })
    const placed = componentPlacing(slate, workshop)
    if (mode === 'preview') return { shareId: slate.shareId, revision: slate.revision ?? 0, boardId: placed.boardId, itemId: item._id, version: version.n, canvas: { workshop, origin: placed.origin }, ...said }
    await agentsGate(principal, slate)
    await markSlate(slate, item)
    let made = placed
    let saved
    try {
      saved = await saveCore.save({
        slateId: slate._id, actor: principal, source: 'library', classChecked: true,
        conditions: { userId: slate.userId, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, principal.userId) },
        build(current) {
          if (input.expectedRevision !== undefined && (current.revision ?? 0) !== input.expectedRevision) throw Object.assign(new Error('moved'), { code: 'slate_moved' })
          if (slateBoards(current).length >= MAX_BOARDS) throw Object.assign(new Error('full'), { code: 'board_cap' })
          made = componentPlacing(current, workshop)
          return { set: made.set, inc: { nativeConversationRevision: 1 } }
        },
      })
    } catch (error) {
      if (error?.code === 'slate_moved') throw fail(409, 'slate_changed', 'The slate changed since you read it. Read it again and send its revision.')
      if (error?.code === 'board_cap') throw fail(409, 'component_opens_new_slate', `This slate holds ${MAX_BOARDS} boards, the most for now. Add it on a new slate?`)
      if (error?.name === 'SlateSaveRefused' || error?.code === 'save_refused') throw fail(409, 'slate_changed', 'The slate changed since you read it. Try again.')
      throw error
    }
    await bump(item, 'adds', principal)
    return { shareId: slate.shareId, revision: saved.revision, boardId: made.boardId, itemId: item._id, version: version.n, ...said }
  }

  // ---------- an item added to a project (projects.items.add) ----------
  // What a project holds the copy as: a smart component (a slate holding its board), an infographic (a slate or deck
  // whose slate keeps an infographic record, its plan and look: options.infographic), a presentation (with its deck)
  // or a slate.
  const projectKindOf = (item) => (item.kind === 'component' ? 'component' : item.kind)
  const PROJECT_ITEM_KINDS = new Set(['component', 'slate', 'presentation'])

  /**
   * Server only (projects.items.add): a library item copied into a project, as a new slate of the caller's in
   * the project or folder `placement` names (checked first by place.mjs: an editor of it). The copy keeps
   * libraryRef { itemId, kind, rev } (the version it was made from) and the credit every fork keeps (libraryOrigin).
   * The item itself never changes; its use is counted. → { shareId, revision, itemId, version, kind, name, projectId }
   */
  async function addToProject(principal, input, { placement, mode = 'save' } = {}) {
    if (!placement?.projectId) throw fail(400, 'invalid_request', 'Pick the project it goes in.', { field: 'projectId' })
    const { item, privileged, teamMember } = await readableItem(principal, input.itemId)
    if (!PROJECT_ITEM_KINDS.has(item.kind)) {
      throw fail(400, 'invalid_request', item.kind === 'recipe'
        ? 'A recipe is not copied into a project. Add it from its page, and it keeps the project up to date.'
        : 'An integration is connected from Connect an integration, not added to a project.', { field: 'itemId' })
    }
    const version = await visibleVersion(item, privileged, input.version ?? pinnedOf(item, input), teamMember)
    // A version only the item's team reads (shared with the team, never reviewed) goes into that team's projects only:
    // a project may have people from outside the team. Its author and reviewers may put theirs anywhere they edit.
    if (!privileged && version.n !== item.publishedVersion && (placement.orgId || null) !== (item.team?.orgId || null))
      throw fail(403, 'team_only', 'This item is shared with your team only. Add it to one of your team’s projects.')
    const kind = projectKindOf(item, version)
    const origin = { itemId: item._id, version: version.n, kind: item.kind, title: item.title, ...(item.authorName && { authorName: item.authorName }) }
    let content = await contentCopiedBy(principal, version.content, privileged)
    const said = leftOutOf(content, version)
    let name
    if (item.kind === 'component') {
      const workshop = validateWorkshop({ ...structuredClone(content.workshop), title: boardTitle(item, version) })
      name = input.name || workshop.title
      content = boardSlateContent(workshop, name)
    } else {
      if (!version.content?.slate) throw fail(409, 'no_content', 'This library item has nothing to copy yet.')
      name = input.name || version.meta?.title || item.title
    }
    const answer = { itemId: item._id, version: version.n, kind, name, projectId: placement.projectId }
    if (mode === 'preview') return { shareId: null, ...answer }
    await spend(principal, 'fork')
    const made = await newSlate(principal, content, { name, libraryOrigin: origin, placement, libraryRef: { itemId: item._id, kind, rev: version.n }, item })
    // A presentation's deck (an infographic deck's too) comes along as the copier's own private presentation, as library.fork's does.
    if (item.kind === 'presentation' && content.deck)
      await copyDeck(principal, item, content.deck, made)
    await bump(item, item.kind === 'component' ? 'adds' : 'copies', principal)
    return { shareId: made.shareId, revision: made.revision, ...answer, ...said }
  }

  // Using a recipe: a draft in one of the person's projects, from the item's spec, that waits for their own
  // picks and connections. Nothing of its author's comes along (the spec never held any of it).
  async function installRecipe(principal, item, version, input, mode) {
    const hooks = recipeHooks()
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_use', 'Sign up to add recipes to your projects.')
    if (input.targetShareId) throw fail(400, 'invalid_request', 'A recipe goes into a project (projectId), not onto a slate.', { field: 'targetShareId' })
    if (!input.projectId) throw fail(400, 'invalid_request', 'Pick the project it keeps up to date (projectId).', { field: 'projectId' })
    const spec = version.content?.spec
    if (mode === 'preview') return { shareId: null, itemId: item._id, version: version.n, name: item.title, card: version.content?.card || [] }
    // An agent may add it as a draft; its person turns it on, or their agent whose token holds recipes:grant (recipes.activate).
    let made
    try {
      made = await hooks.install(principal, { itemId: item._id, version: version.n, spec, projectId: input.projectId, title: input.name || item.title })
    } catch (error) {
      throw asLibraryError(error)
    }
    // the day's allowance is spent only by an install that happened (a refused one spends nothing)
    await spend(principal, 'fork')
    await bump(item, 'copies', principal)
    return { shareId: null, itemId: item._id, version: version.n, instanceId: made.instanceId, slots: made.slots || [], missing: made.missing || [] }
  }

  // Starting a course: a project of the person's own with every step's slate, the course on it, published (Preview
  // makes nothing: the path, to read before starting). The learn code does the work (course-hooks.mjs).
  async function startCourse(principal, item, version, input, mode) {
    if (input.targetShareId) throw fail(400, 'invalid_request', 'A course starts as a project of your own, not on a slate.', { field: 'targetShareId' })
    if (await isStudent(principal)) throw fail(403, 'classroom_blocked', STUDENT_LOCKS.copyCourses)
    const hooks = courses()
    if (!hooks) throw fail(409, 'course_unavailable', 'This course can’t be started just now. Try again in a moment.')
    if (mode === 'preview') return { ...(await hooks.preview(principal, { item, version, tabletop: input.tabletop })), itemId: item._id, version: version.n }
    await allowanceLeft(principal, 'fork')
    const made = await hooks.start(principal, { item, version, name: input.name, tabletop: input.tabletop })
    // the day's allowance is spent only by a course that was started (a refused one spends nothing)
    await spend(principal, 'fork')
    await bump(item, 'copies', principal)
    return { shareId: made.shareId, projectId: made.projectId, name: made.name, itemId: item._id, version: version.n }
  }

  async function branch(principal, input = {}) {
    if (!input.itemId || input.itemId === 'new') {
      await spend(principal, 'branch')
      const made = await newSlate(principal, { row: { options: { name: 'Untitled smart component', description: '' }, nodes: [] } }, { library: { mode: 'build' } })
      return { shareId: made.shareId, revision: made.revision }
    }
    const { item, privileged, teamMember } = await readableItem(principal, input.itemId)
    if (item.kind !== 'component') throw fail(400, 'invalid_request', 'Only a smart component is branched. Fork a slate or presentation instead.', { field: 'itemId' })
    const version = await visibleVersion(item, privileged, input.version, teamMember)
    const content = await contentCopiedBy(principal, version.content, privileged)
    const workshop = validateWorkshop(structuredClone(content.workshop))
    const parent = { itemId: item._id, version: version.n, title: item.title, ...(item.category && { category: item.category }) }
    await spend(principal, 'branch')
    const made = await newSlate(principal, boardSlateContent(workshop, workshop.title || item.title), { library: { mode: 'build', boardId: MAIN_BOARD, parent }, item })
    await bump(item, 'branches', principal)
    return { shareId: made.shareId, revision: made.revision, ...leftOutOf(content, version) }
  }

  /**
   * Server only, never an action of its own (smartComponents.draft, server/library/component-draft.mjs): a board Slatebox
   * drafted from the words of the person's agent, opened on a new private builder slate of theirs, as library.branch
   * opens a branch: grown there with workshop_edits, then library.saveDraft and library.submit. Spends a branch.
   * → { shareId, revision, boardId }
   */
  // Before drafting (which spends the person's agent allowance): refuse now when today's branches are spent.
  async function canBuildDrafted(principal) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', 'Sign up to keep your own smart components.')
    await allowanceLeft(principal, 'branch')
  }

  async function buildDrafted(principal, { workshop, title, source = null }) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', 'Sign up to keep your own smart components.')
    const board = validateWorkshop(structuredClone(workshop))
    const from = source && !board.kind ? (source.from === 'tool' ? toolSource(source) : exampleSource(board, source)) : null
    await spend(principal, 'branch')
    const made = await newSlate(principal, boardSlateContent(board, title || board.title || 'Untitled smart component'), { library: { mode: 'build', boardId: MAIN_BOARD }, ...(from && { boardSource: { [MAIN_BOARD]: from } }) })
    return { shareId: made.shareId, revision: made.revision, boardId: MAIN_BOARD }
  }

  // ---------- author writes ----------
  async function builderSlate(principal, shareId) {
    const slate = await slates.findOne({ shareId })
    if (!slate || slate.archivedDate) throw fail(404, 'not_found', 'Slate not found or unavailable.')
    if (slate.userId !== principal.userId) {
      if (!(await resolveSlateForUser(shareId, principal.userId))?.canRead) throw fail(404, 'not_found', 'Slate not found or unavailable.')
      throw fail(403, 'owner_required', 'Only the slate’s owner can save its board to the library.')
    }
    if (slate.library?.mode !== 'build') throw fail(409, 'not_a_builder', 'This slate is not building a smart component. Start one with library.branch.')
    return slate
  }
  const boardOn = (slate, boardId) => slateBoards(slate).find((board) => board.id === (boardId || slate.library?.boardId || MAIN_BOARD))
  async function parentCategory(parent) {
    if (!parent) return null
    if (parent.category) return parent.category
    const item = await items.findOne({ _id: parent.itemId })
    return item?.category ?? null
  }
  async function lockCategory(meta, parent, given) {
    const locked = await parentCategory(parent)
    if (!locked) return false
    if (given && given !== locked) throw fail(409, 'category_locked', categoryLockSentence(locked))
    meta.category = locked
    return true
  }

  // A recipe saved to the library (Save to library on its row, or a spec from chat): its spec, stripped and
  // checked, as the author's draft; the first save makes the item, later ones update it (itemId, or the
  // same recipe again). audience team shares it with the author's team at once; public sends it for review.
  async function saveRecipe(principal, input) {
    const hooks = recipeHooks()
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', 'Sign up to keep your own recipes.')
    if (!input.instanceId && !input.spec) throw fail(400, 'invalid_request', 'Name the recipe to save (instanceId), or give its spec.', { field: 'instanceId' })
    // Saving keeps it to its author. Who else sees it is library.setAudience (recorded in the activity log; an agent's asks the person first).
    if (input.audience && input.audience !== 'private') throw fail(400, 'invalid_request', 'Saving keeps it to you. Share it with library.setAudience (my team, or everyone after review).', { field: 'audience' })
    let spec
    try {
      spec = await hooks.snapshot(principal, { instanceId: input.instanceId ?? null, spec: input.spec ?? null })
    } catch (error) {
      throw asLibraryError(error)
    }
    const draft = snapshotRecipe(spec, hooks.validate)
    checkSize(draft)
    const meta = readMeta({ title: input.title ?? spec.name, summary: input.summary ?? spec.summary, ...(input.description !== undefined && { description: input.description }), ...(input.category !== undefined ? { category: input.category } : spec.category && { category: spec.category }) }, { kind: 'recipe' })
    await spend(principal, 'saveDraft')
    const actor = await authorActor(principal)
    const ref = input.itemId || (input.instanceId && (await items.findOne({ kind: 'recipe', authorId: principal.userId, sourceInstanceId: input.instanceId }))?._id)
    let item
    if (ref) {
      item = await authoredItem(principal, ref)
      if (item.kind !== 'recipe') throw fail(400, 'invalid_request', 'That item is not a recipe.', { field: 'itemId' })
      if (['submitted', 'in_review'].includes(item.reviewStatus)) throw fail(409, 'invalid_transition', 'It is waiting for review. Withdraw it first to change it.')
      const details = item.status === 'published' ? { draftMeta: meta } : meta
      await items.updateOne({ _id: item._id }, { $set: { ...details, draft, ...(input.instanceId && { sourceInstanceId: input.instanceId }), ...(item.status !== 'published' && { preview: previewOf(draft) }), updatedAt: at() } })
      await log(item, 'draft_saved', actor)
      item = await items.findOne({ _id: item._id })
    } else {
      const id = newId()
      item = {
        _id: id, kind: 'recipe', origin: 'user', status: 'draft', reviewStatus: null, slug: slugify(meta.title, id),
        title: meta.title, summary: meta.summary, ...(meta.description && { description: meta.description }), ...(meta.category && { category: meta.category }),
        categoryLocked: false, synonyms: [], authorId: principal.userId, authorName: actor.name, provenance: input.fromItemId ? { forkedFrom: { itemId: input.fromItemId } } : {},
        ...(input.instanceId && { sourceInstanceId: input.instanceId }), draft, versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0,
        license: LIBRARY_LICENSE, preview: previewOf(draft), createdAt: at(), updatedAt: at(),
      }
      await items.insertOne(item)
      await log(item, 'created', actor)
    }
    return { itemId: item._id, slug: item.slug, status: item.status, audience: audienceOf(item) }
  }

  /**
   * Who sees an item: private (only you), team (your team, at once, no review: the same trust as sharing a
   * project; it needs a team, and the team's admins can take it back), or public (sent for review, as
   * library.submit; the reviewed version is what everyone sees). Any kind. Team sharing writes a version of
   * what the item holds now, checked as a submission would be.
   * inTeam: the check that the person's current team, as read here, is the one it was asked for (teams/named-team.mjs).
   */
  async function setAudience(principal, input, { inTeam = everyTeam } = {}) {
    if (!LIBRARY_AUDIENCES.includes(input.audience)) throw fail(400, 'invalid_request', `audience is ${LIBRARY_AUDIENCES.join(', ')}.`, { field: 'audience' })
    const found = await findItem(input.itemId)
    if (!found) throw notFound()
    // A team's admin may take an item back from their team (private), never change anything else of it.
    if (found.authorId !== principal?.userId && input.audience === 'private' && found.team?.orgId && actsForTeam(principal, found.team.orgId) && (await isTeamAdmin(principal?.userId, found.team.orgId))) {
      await items.updateOne({ _id: found._id }, { $unset: { team: '' }, $set: { updatedAt: at() } })
      await log(found, 'unshared', await authorActor(principal), { message: 'Taken back from the team by a team admin.' })
      return { itemId: found._id, status: found.status, audience: audienceOf({ ...found, team: null }) }
    }
    const item = await authoredItem(principal, input.itemId)
    if (item.kind === 'integration') throw fail(400, 'invalid_request', 'A suggested integration is for everyone once approved; it has no team audience.', { field: 'itemId' })
    if (item.kind === 'recipe') recipeHooks()
    if (input.audience === 'team') await refuseStudent(principal, 'outsideInvite')
    if (input.audience === 'public') return submit(principal, { kind: item.kind, itemId: item._id, ...(item.sourceShareId && item.kind !== 'component' && { shareId: item.sourceShareId }), ...(input.note && { note: input.note }) })
    if (input.audience === 'private') {
      if (item.status === 'published') throw fail(409, 'invalid_transition', 'It is in the public library. Withdraw it to take it out.')
      await items.updateOne({ _id: item._id }, { $unset: { team: '' }, $set: { updatedAt: at() } })
      if (item.team) await log(item, 'unshared', await authorActor(principal))
      return { itemId: item._id, status: item.status, audience: 'private' }
    }
    // A published item's next version reaches anyone only through review: team sharing never stands in for it.
    if (item.status === 'published') throw fail(409, 'invalid_transition', 'It is in the public library, so your team sees it already. Send changes for review to update it.')
    const orgId = inTeam(await orgOf(principal))
    if (!orgId) throw fail(409, 'no_team', 'You are not in a team yet. Keep it to yourself, or send it for review to share it with everyone.')
    let content = item.draft || (item.pendingVersion || item.publishedVersion || item.team?.version ? (await versionOf(item, item.pendingVersion ?? item.publishedVersion ?? item.team?.version))?.content : null)
    if (!content && item.sourceShareId) {
      const source = await resolveSlateForUser(item.sourceShareId, principal.userId)
      if (source?.canRead) content = { kind: item.kind, slate: snapshotSlate(source.canEdit || source.slate.userId === principal.userId ? source.slate : contentForCopy({ slate: source.slate }).slate) }
      if (content) await items.updateOne({ _id: item._id }, { $set: await slateMark(item.sourceShareId, item) })
    }
    if (!content) throw fail(409, 'no_board', 'There is nothing saved to share yet. Save it first.')
    if (item.kind === 'recipe') content = snapshotRecipe(content.spec, recipeHooks().validate)
    if (item.kind === 'component') validateWorkshop(structuredClone(content.workshop))
    checkSize(content)
    await spend(principal, 'share')
    const meta = { ...metaOf(item), ...(item.draftMeta || {}) }
    const version = await writeVersion(item, { source: 'team', content, createdBy: principal.userId, meta })
    await items.updateOne({ _id: item._id }, { $set: { team: { orgId, version: version.n, sharedAt: at(), sharedBy: principal.userId }, versionCount: version.n, ...(item.status !== 'published' && { preview: previewOf(content) }), updatedAt: at() } })
    await log(item, 'shared_with_team', await authorActor(principal), { version: version.n })
    if (item.kind === 'recipe') await recipes()?.changed?.()
    return { itemId: item._id, slug: item.slug, status: item.status, audience: 'team', version: version.n }
  }

  async function saveDraft(principal, input) {
    if (input.kind === 'recipe') return saveRecipe(principal, input)
    if (!input.shareId) throw fail(400, 'invalid_request', 'Name the builder slate whose board you save (shareId).', { field: 'shareId' })
    const slate = await builderSlate(principal, input.shareId)
    const board = boardOn(slate, input.boardId)
    if (!board) throw fail(409, 'no_board', 'There is no board to save yet. Make one by chat first.')
    const meta = readMeta(input, { kind: 'component' })
    const parent = slate.library.parent || null
    const locked = await lockCategory(meta, parent, input.category)
    const draft = { kind: 'component', workshop: snapshotWorkshop(board.model.workshop) }
    checkSize(draft)
    await spend(principal, 'saveDraft')
    const ref = input.itemId || slate.library.itemId
    const actor = await authorActor(principal)
    const ofClass = await slateMark(slate.shareId)
    if (ref) {
      const item = await authoredItem(principal, ref)
      if (item.kind !== 'component') throw fail(400, 'invalid_request', 'That item is not a smart component.', { field: 'itemId' })
      if (!['draft', 'changes_requested', 'rejected', 'unpublished', 'published'].includes(item.status) || ['submitted', 'in_review'].includes(item.reviewStatus))
        throw fail(409, 'invalid_transition', 'It is waiting for review. Withdraw it first to change it.')
      // A published item's details are what the public reads: a draft's details wait beside them
      // (draftMeta) and reach the public only through a submitted update a reviewer approves.
      const details = item.status === 'published' ? { draftMeta: meta } : meta
      await items.updateOne({ _id: item._id }, { $set: { ...details, categoryLocked: locked || Boolean(item.categoryLocked), draft, sourceShareId: slate.shareId, sourceBoardId: board.id, ...(item.fromClassSlate !== true && ofClass), updatedAt: at() } })
      await log(item, 'draft_saved', actor)
      if (slate.library.itemId !== item._id) await slates.updateOne({ _id: slate._id }, { $set: { 'library.itemId': item._id } })
      return { itemId: item._id, slug: item.slug, status: item.status }
    }
    const id = newId()
    const item = {
      _id: id, kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: slugify(meta.title, id),
      title: meta.title, summary: meta.summary, ...(meta.description && { description: meta.description }), ...(meta.category && { category: meta.category }),
      categoryLocked: locked, synonyms: meta.synonyms || [], authorId: principal.userId, authorName: actor.name,
      provenance: parent ? { branchedFrom: { itemId: parent.itemId, version: parent.version, title: parent.title } } : {},
      sourceShareId: slate.shareId, sourceBoardId: board.id, draft, versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0,
      license: LIBRARY_LICENSE, preview: previewOf(draft), ...ofClass, createdAt: at(), updatedAt: at(),
    }
    await items.insertOne(item)
    await log(item, 'created', actor)
    await slates.updateOne({ _id: slate._id }, { $set: { 'library.itemId': id } })
    return { itemId: id, slug: item.slug, status: 'draft' }
  }

  /**
   * Server only, never an action: a board Slatebox drafted for the person (For you, server/personal; or a start page
   * tile, server/start) saved as their own smart component, a private draft like one saved from a builder slate (it has
   * none: library.submit sends the saved draft). `madeFor` says where it came from: an idea's id (For you), or
   * { kind: 'tile', tileId } (a tile, whose kept drafts "Make another" opens again). A guest keeps a tile's drafts on
   * their guest account (they stay theirs when the account is saved); nothing else of a guest's is saved here.
   * `source`: where its cards come from (tool-boards.mjs), which the slate it is added to says beside it.
   * → { itemId, slug, status: 'draft' }
   */
  async function saveMade(principal, { workshop, title, summary, madeFor = null, source = null }) {
    const tile = madeFor && typeof madeFor === 'object' && madeFor.kind === 'tile' && typeof madeFor.tileId === 'string'
    if (!principal?.userId || (principal.kind === 'guest' && !tile)) throw fail(403, 'sign_in_to_publish', 'Sign up to keep your own smart components.')
    const meta = readMeta({ title, summary }, { kind: 'component' })
    const draft = { kind: 'component', workshop: snapshotWorkshop(validateWorkshop(workshop)) }
    checkSize(draft)
    await spend(principal, 'saveDraft')
    const actor = await authorActor(principal)
    const id = newId()
    const item = {
      _id: id, kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: slugify(meta.title, id),
      title: meta.title, summary: meta.summary, categoryLocked: false, synonyms: [], authorId: principal.userId, authorName: actor.name,
      provenance: {
        ...(tile ? { madeFor: { kind: 'tile', tileId: madeFor.tileId.slice(0, 64) } } : madeFor && { madeFor: { kind: 'for-you', ideaId: String(madeFor).slice(0, 64) } }),
        ...(source && { source: { from: source.from, ...(source.from === 'tool' && { ref: source.ref, name: source.name, subject: source.subject }), ...(source.some && { some: source.some }) } }),
      },
      draft, versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, fromClassSlate: false,
      license: LIBRARY_LICENSE, preview: previewOf(draft), createdAt: at(), updatedAt: at(),
    }
    await items.insertOne(item)
    await log(item, 'created', actor)
    return { itemId: id, slug: item.slug, status: 'draft' }
  }

  async function ownsOrAdmins(principal, slate) {
    if (slate.userId === principal.userId) return true
    // a team admin's right: on a school student's slate only for present staff on their roster (roster/staff-reach.mjs)
    return Boolean(slate.orgId && actsForTeam(principal, slate.orgId) && (await isTeamAdmin(principal.userId, slate.orgId)) && (await adminReaches(principal.userId, slate)))
  }

  async function submit(principal, input) {
    // kind infographic (callers from before infographics were slates): published as the slate it is, in the infographic
    // format when the slate was made as one
    if (input?.kind === 'infographic') input = { ...input, kind: 'slate' }
    if (principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', 'Sign up to publish to the library (/signup). Your slates come with you.')
    if (!LIBRARY_KINDS.includes(input.kind)) throw fail(400, 'invalid_request', 'kind is component, slate, presentation, recipe or integration. An infographic is published as a slate.', { field: 'kind' })
    // A person's own course is published through the course builder's quality gate (courses.publish,
    // server/learn/public-publish.mjs), never sent here.
    if (input.kind === 'course') throw fail(400, 'invalid_request', 'Courses are published from the course builder (courses.publish), which checks their sources and quality first. Share a course project by sharing its project.', { field: 'kind' })
    await refuseStudent(principal, 'publish')
    const note = readMessage(input.note, { required: false })
    const actor = await authorActor(principal)
    let item, content, created = false
    let format = null
    let integrationFields = null
    if (input.kind === 'integration') {
      // A custom MCP server the person connected and works now, suggested for everyone. The address is
      // checked against the endpoint policy here and again by the reviewer's own check.
      const hooks = hooksOrRefuse()
      const fields = readIntegrationFields(input)
      let found
      try {
        found = await hooks.forSubmit(principal, { integrationId: input.integrationId })
      } catch (error) {
        throw asLibraryError(error)
      }
      // A per-account secret in the path is never suggested (enterprise refuses it too; this holds without it).
      const secret = secretInPath(found.address)
      if (secret) throw fail(400, 'secret_in_path', secretInPathSentence(secret))
      const listed = await items.findOne({ kind: 'integration', status: 'published', 'integration.address': found.address, authorId: { $ne: principal.userId } })
      if (listed || (hooks.covered && (await hooks.covered(found.address)) && !(await items.findOne({ kind: 'integration', status: 'published', 'integration.address': found.address, authorId: principal.userId }))))
        throw fail(409, 'already_listed', 'Connect an integration already lists this address, so there is nothing to suggest.')
      content = {
        kind: 'integration',
        card: { url: found.address, ...(fields.homepage && { homepage: fields.homepage }), auth: fields.auth },
        probe: { host: found.host, at: at().toISOString(), tools: keptTools(found.tools) },
      }
      integrationFields = { integrationId: input.integrationId, address: found.address, host: found.host, ...(fields.homepage && { homepage: fields.homepage }), auth: fields.auth }
      item = await items.findOne({ kind: 'integration', authorId: principal.userId, 'integration.address': found.address })
      if (!item) {
        const id = newId()
        item = {
          _id: id, kind: 'integration', origin: 'user', status: null, reviewStatus: null, slug: slugify(input.title || found.host, id), title: '', summary: '',
          categoryLocked: false, synonyms: [], authorId: principal.userId, authorName: actor.name, provenance: {}, integration: integrationFields,
          versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, license: LIBRARY_LICENSE, createdAt: at(), updatedAt: at(),
        }
        created = true
      }
    } else if (input.kind === 'recipe') {
      const hooks = recipeHooks()
      if (!input.itemId) throw fail(400, 'invalid_request', 'Name the recipe to submit (itemId, from library.saveDraft).', { field: 'itemId' })
      item = await authoredItem(principal, input.itemId)
      if (item.kind !== 'recipe') throw fail(400, 'invalid_request', 'That item is not a recipe.', { field: 'itemId' })
      const base = item.draft || (await versionOf(item, item.pendingVersion ?? item.publishedVersion ?? item.team?.version))?.content
      if (!base?.spec) throw fail(409, 'no_board', 'There is no recipe to submit yet. Save it first.')
      content = snapshotRecipe(base.spec, hooks.validate)
      await spend(principal, 'recipeSubmit')
    } else if (input.kind === 'component') {
      if (!input.itemId) throw fail(400, 'invalid_request', 'Name the smart component to submit (itemId, from library.saveDraft).', { field: 'itemId' })
      item = await authoredItem(principal, input.itemId)
      if (item.kind !== 'component') throw fail(400, 'invalid_request', 'That item is not a smart component.', { field: 'itemId' })
      // The board as it stands on the author's builder slate, when it is still there; otherwise the saved draft.
      const source = item.sourceShareId ? await slates.findOne({ shareId: item.sourceShareId }) : null
      const board = source && source.userId === principal.userId && source.library?.mode === 'build' && !source.archivedDate ? boardOn(source, item.sourceBoardId) : null
      if (board) {
        content = { kind: 'component', workshop: snapshotWorkshop(board.model.workshop) }
        await items.updateOne({ _id: item._id }, { $set: await slateMark(source.shareId, item) })
      }
      else if (item.draft) content = item.draft
      else if (item.pendingVersion || item.publishedVersion) content = (await versionOf(item, item.pendingVersion ?? item.publishedVersion))?.content
      if (!content) throw fail(409, 'no_board', 'There is no board to submit yet. Save it first.')
    } else if (!input.shareId && input.itemId) {
      // a slate or presentation brought in from a library package (origin imported): its saved draft is what is sent
      item = await authoredItem(principal, input.itemId)
      if (item.origin !== 'imported' || item.kind !== input.kind || !item.draft) throw fail(400, 'invalid_request', 'Name the slate to submit (shareId).', { field: 'shareId' })
      content = item.draft
    } else {
      if (!input.shareId) throw fail(400, 'invalid_request', 'Name the slate to submit (shareId).', { field: 'shareId' })
      const found = await resolveSlateForUser(input.shareId, principal.userId)
      if (!found?.canRead) throw fail(404, 'not_found', 'Slate not found or unavailable.')
      const slate = found.slate
      if (!(await ownsOrAdmins(principal, slate))) throw fail(403, 'owner_required', 'Only the slate’s owner, or an admin of its team, can publish it to the library.')
      if (slate.library?.mode) throw fail(409, 'not_publishable', 'A builder or review slate is published from its own panel.')
      // a slate made as an infographic before they were slates (a v1 record not yet migrated) is published as the native
      // slate it becomes (nativeLibraryContent), in the infographic format (a display and search hint) like any other
      const native = input.kind === 'slate' ? nativeLibraryContent({ kind: 'slate', slate })?.slate : null
      content = { kind: input.kind, slate: snapshotSlate(native ? { ...native, shareId: slate.shareId } : slate) }
      if (input.kind === 'slate' && readRecord(native || slate)) format = LIBRARY_FORMAT
      const published = await publishedPresentation(slate.shareId)
      const deck = published || (await latestPresentation(slate.shareId, principal.userId))
      if (input.kind === 'presentation') {
        if (!deck) throw fail(409, 'no_presentation', 'This slate has no presentation yet. Press Present to make one, then publish it.')
        content.deck = snapshotDeck(deck)
      } else {
        // A slate or infographic goes with its presentation only when that deck is already published, or its author
        // asks for it (withPresentation true): an unpublished deck is never sent by default (privacy, 2026-12-03).
        // withPresentation false leaves it out either way.
        const sent = input.withPresentation === true ? deck : input.withPresentation === false ? null : published
        if (sent) content.deck = snapshotDeck(sent)
      }
      item = await items.findOne({ kind: input.kind, sourceShareId: slate.shareId, authorId: principal.userId })
      const ofClass = await slateMark(slate.shareId, item)
      if (item && item.fromClassSlate !== ofClass.fromClassSlate) await items.updateOne({ _id: item._id }, { $set: ofClass })
      if (!item) {
        const id = newId()
        const title = input.title ?? slate.options?.name ?? ''
        const origin = slate.libraryOrigin
        // share-alike stays share-alike: a copy of a CC BY-SA item is published under CC BY-SA again
        const parent = origin?.itemId ? await items.findOne({ _id: origin.itemId }) : null
        item = {
          _id: id, kind: input.kind, origin: 'user', status: null, reviewStatus: null, slug: slugify(title || 'slate', id), title: '', summary: '',
          categoryLocked: false, synonyms: [], authorId: principal.userId, authorName: actor.name,
          provenance: origin?.itemId ? { forkedFrom: { itemId: origin.itemId, version: origin.version, title: origin.title } } : {},
          sourceShareId: slate.shareId, versionCount: 0, counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, license: licenseOnCopy(parent?.license),
          ...ofClass,
          ...(parent?.provenance?.upstream && { attribution: { author: parent.provenance.upstream.author, chain: [...(parent.attribution?.chain || [])], credits: [] } }),
          createdAt: at(), updatedAt: at(),
        }
        if (!input.title && title) input = { ...input, title }
        created = true
      }
      if (format) {
        item = { ...item, format, synonyms: [...new Set([...(item.synonyms || []), LIBRARY_TAG])] }
        if (!created) await items.updateOne({ _id: item._id }, { $set: { format, synonyms: item.synonyms } })
      }
    }
    // A presentation or infographic is published at once (openPublish below), as a public course is: never while a
    // reviewer has it open (their refinements would be lost) or while it is hidden for a check.
    const openKind = opensAtOnce(item) && (item.origin ?? 'user') === 'user'
    if (openKind && !created && item.status === 'hidden') throw fail(423, 'item_checking', ITEM_CHECKING_WORDS)
    if (openKind && !created && reviewStateOf(item) === 'in_review') throw fail(409, 'invalid_transition', 'It is being reviewed now.')
    // what an administrator decided stands: then it waits for review as a slate does
    const ask = openKind ? await askFirst(item, content) : null
    const held = created ? null : await standingOn(item)
    const opens = openKind && ask !== 'review'
    const next = opens ? { status: 'published', reviewStatus: null } : transition(created ? null : item, 'submit', 'author')
    if (!next) throw fail(409, 'invalid_transition', reviewStateOf(item) === 'in_review' ? 'It is being reviewed now.' : 'It is already waiting for review.')
    const given = readMeta(input, { kind: item.kind, partial: true })
    const meta = { ...metaOf(item), ...(item.draftMeta || {}), ...given }
    if (!meta.title) throw fail(400, 'invalid_request', 'Give it a title.', { field: 'title' })
    if (!meta.summary) throw fail(400, 'invalid_request', 'Give it a one-line summary.', { field: 'summary' })
    if (item.categoryLocked && given.category && given.category !== item.category) throw fail(409, 'category_locked', categoryLockSentence(item.category))
    if ((item.kind === 'component' || item.kind === 'recipe') && !meta.category) throw fail(400, 'category_required', `Choose a category: ${LIBRARY_CATEGORIES.map(categoryLabel).join(', ')}.`, { field: 'category' })
    if (item.kind === 'integration' && !meta.category) throw fail(400, 'category_required', `Choose a category: ${INTEGRATION_CATEGORIES.map(categoryLabel).join(', ')}.`, { field: 'category' })
    checkSize(content)
    if (await madeFromEnded(item)) throw classEnded()
    if (opens) return openPublish(principal, { item, created, content, meta, note, actor, ask })
    // Today's allowance is taken atomically, just before anything is written: parallel submits can't beat it.
    await spend(principal, 'submit')
    if (created) await items.insertOne({ ...item, ...meta, status: 'draft' })
    const version = await writeVersion(item, { source: 'submit', content, createdBy: principal.userId, meta })
    const updating = item.status === 'published'
    const set = {
      ...(updating ? { pendingMeta: meta } : meta), status: next.status, reviewStatus: next.reviewStatus, pendingVersion: version.n, versionCount: version.n,
      submittedAt: at(), updatedAt: at(), authorName: actor.name, ...lastMessage('author', note), ...(held && !item.held && { held }),
      ...(item.status !== 'published' && { preview: previewOf(content) }),
      // A published integration keeps its public address details until the update is approved.
      ...(integrationFields && (updating ? { pendingIntegration: integrationFields } : { integration: integrationFields })),
    }
    // Sent by its owner: no longer the untouched copy a migration made (the queue's "From Community slates").
    const waiting = openKind ? looksFirstWords(updating) : null
    await items.updateOne({ _id: item._id }, { $set: { ...set, ...(waiting && { waiting }) }, $unset: { draft: '', draftMeta: '', migrationPristine: '', ...(integrationFields && { reviewProbe: '' }), ...Object.fromEntries(Object.entries(REVIEW_LEFTOVERS).filter(([key]) => !(waiting && key === 'waiting'))) } })
    await log(item, 'submitted', actor, { version: version.n, ...(note && { message: note }) })
    await notOfEnded(item)
    return { itemId: item._id, slug: item.slug, status: next.status, reviewStatus: next.reviewStatus, version: version.n, ...(waiting && { listing: { state: 'in_review', words: waiting } }) }
  }

  /**
   * A presentation or infographic published at once (owner 2026-12-06, as public courses are): the content rules
   * first (harmful material is refused, 422 content_policy), then the quality, credit and author checks
   * (open-publish.mjs). Passing, it is public now: in the library under New, in /api/v1/library, on its own page, and
   * noindex until an administrator indexes or staff-picks it (reviewStatus auto_published: the queue's New tab).
   * Failing, it is published link only and waits in review for the library (reviewStatus submitted, its version
   * pending): an administrator opens it, refines it with the agent and approves it into the listing, or lists it or
   * keeps it link only from the queue. Publishing again adds a version and takes back its indexing.
   */
  async function openPublish(principal, { item, created, content, meta, note, actor, ask = null }) {
    const author = await loadUser(principal.userId)
    const parentId = item.provenance?.forkedFrom?.itemId || item.provenance?.branchedFrom?.itemId
    const parent = parentId ? await items.findOne({ _id: parentId }) : null
    const checks = openPublishChecks({ kind: item.kind, meta, content, author: { ...(author || {}), name: actor.name }, parent, principalId: principal.userId })
    if (checks.blocked) throw fail(422, 'content_policy', `${checks.blocked.message || 'This can\u2019t be published.'}`, { category: checks.blocked.category })
    await spend(principal, 'submit')
    if (created) await items.insertOne({ ...item, ...meta, status: 'draft' })
    const version = await writeVersion(item, { source: 'submit', content, createdBy: principal.userId, meta })
    // set to link only by an administrator: they are asked before it is listed, whatever the checks say
    const kept = ask === 'link'
    if (kept) checks.notes = ['An administrator set it to link only before.', ...checks.notes]
    const listed = checks.notes.length === 0
    const listing = listed
      ? { visibility: 'public', catalog: 'listed', indexable: false, indexedBy: null, staffPick: false, checkedAt: at() }
      : { visibility: 'unlisted', catalog: 'in_review', indexable: false, indexedBy: null, staffPick: false, notes: checks.notes, requestedAt: at(), ...(kept && { decidedAt: item.listing?.decidedAt ?? at(), decidedBy: item.listing?.decidedBy ?? 'earlier' }) }
    const reviewStatus = listed ? 'auto_published' : 'submitted'
    const set = {
      ...meta, status: 'published', reviewStatus, publishedVersion: version.n, publishedCount: publishedCountOf(item) + 1, versionCount: version.n,
      publishedAt: item.status === 'published' && item.publishedAt ? item.publishedAt : at(), submittedAt: at(), updatedAt: at(), authorName: actor.name,
      preview: previewOf(content), listing, ...lastMessage('author', note), ...(!listed && { pendingVersion: version.n }),
    }
    await items.updateOne({ _id: item._id }, { $set: set, $unset: { draft: '', draftMeta: '', pendingMeta: '', migrationPristine: '', ...(listed && { pendingVersion: '' }), ...REVIEW_LEFTOVERS } })
    await log(item, 'auto_published', actor, { version: version.n, message: listed ? 'Published to the library at once. Search engines and agents list it once an administrator indexes it.' : 'Published link only: it waits in review for the library.' })
    if (!listed) await log(item, 'catalog_requested', actor, { version: version.n, message: checks.notes.join(' ').slice(0, 2000) })
    await notOfEnded(item)
    const words = listed
      ? 'Published. It is in the library under New now; search engines and agents list it once an administrator indexes it.'
      : 'Published link only for now: anyone with the link can open it, and it is in review for the library.'
    return {
      itemId: item._id, slug: item.slug, status: 'published', reviewStatus, version: version.n, url: url(item),
      listing: { state: listed ? 'listed' : 'in_review', words, ...(!listed && { notes: checks.notes }) },
    }
  }

  // A person's public course taken down: its published slates (course-publish.mjs) go private, so the addresses a
  // learner kept stop opening them, as a hidden course's do (course-moderation.mjs).
  async function courseTakenDown(item) {
    if (isPublicCourse(item)) await courses()?.setReadable?.(item._id, false)
  }

  /** What withdrawing would do, without doing it: { removes, say?, edit? } (the action's peek). */
  async function wouldTakeOut(principal, input) {
    const item = await authoredItem(principal, input.itemId)
    if (transition(item, 'withdraw', 'author')?.status !== 'unpublished' || item.status !== 'published') return { removes: 0 }
    const after = item.kind === 'course'
      ? 'Learners can\u2019t open it any more, and this build can\u2019t be published again. Certificates already earned stay valid.'
      : 'Nobody finds it there any more, and its page stops opening. Copies people made stay theirs.'
    return { removes: 1, edit: `${item._id}@${item.publishedVersion ?? 0}`, say: `Take \u201c${item.title}\u201d out of the library. ${after}` }
  }

  async function withdraw(principal, input) {
    const item = await authoredItem(principal, input.itemId)
    const next = transition(item, 'withdraw', 'author')
    if (!next) throw fail(409, 'invalid_transition', reviewStateOf(item) === 'in_review' ? 'It is being reviewed now. Write to the reviewer instead.' : 'There is nothing to withdraw.')
    const set = { status: next.status, reviewStatus: null, updatedAt: at() }
    // a presentation or infographic published link only, its review taken back: it stays link only
    if (isOpenPublished(item) && next.status === 'published' && item.listing?.catalog === 'in_review') set['listing.catalog'] = 'link_only'
    // A submission taken back is a draft again, with the content it was submitted with (an update
    // taken back too: the published version stays live, the update is the author's draft again).
    if (item.pendingVersion) {
      const pending = await versionOf(item, item.pendingVersion)
      if (pending && (item.kind === 'component' || item.kind === 'recipe')) set.draft = pending.content
    }
    await items.updateOne({ _id: item._id }, { $set: set, $unset: { pendingVersion: '', pendingMeta: '', pendingIntegration: '', ...REVIEW_LEFTOVERS } })
    if (next.status === 'unpublished') await courseTakenDown(item)
    await log(item, 'withdrawn', await authorActor(principal))
    return { itemId: item._id, status: next.status }
  }

  async function discard(principal, input) {
    const item = await authoredItem(principal, input.itemId)
    if (item.held || !transition(item, 'discard', 'author')) throw fail(409, 'invalid_transition', 'Only a draft is discarded. Withdraw it first.')
    await items.deleteOne({ _id: item._id })
    if (item.sourceShareId) await slates.updateOne({ shareId: item.sourceShareId, 'library.itemId': item._id }, { $unset: { 'library.itemId': '' } })
    return { itemId: item._id, discarded: true }
  }

  async function comment(principal, input) {
    const item = await findItem(input.itemId)
    if (!item) throw notFound()
    if (item.origin === 'builtin') throw builtinRefusal(item)
    const reviewer = await isReviewer(principal.userId)
    const author = item.authorId === principal.userId
    if (!reviewer && !author) {
      if (canReadItem(item, { userId: principal.userId })) throw fail(403, 'author_required', 'Only its author or a reviewer writes in its thread.')
      throw notFound()
    }
    const message = readMessage(input.message)
    if (!reviewer) await spend(principal, 'comment')
    const by = author ? 'author' : 'reviewer'
    const row = await log(item, 'comment', author ? await authorActor(principal) : await reviewerActor(principal), { message })
    await items.updateOne({ _id: item._id }, { $set: { ...lastMessage(by, message), updatedAt: at() } })
    if (!author) await notify({ item, type: 'comment', message })
    return { itemId: item._id, eventId: row._id }
  }

  // ---------- review ----------
  async function queue(principal, input = {}) {
    await requireReviewer(principal)
    const status = input.status || 'waiting'
    const selector = { origin: 'user' }
    if (status === 'waiting') selector.reviewStatus = { $in: [...QUEUE_WAITING] }
    else if (status === 'all') selector.reviewStatus = { $in: ['submitted', 'in_review', 'changes_requested'] }
    else if (status === 'published') selector.status = 'published'
    else if (QUEUE_STATUSES.includes(status)) selector.reviewStatus = status
    // public courses, presentations and infographics published at once: reported (hidden or not), catalog_review (link
    // only, waiting for the library: a course asked for the catalog under the bar, a deck or infographic that failed a
    // check) and auto_published (published, nobody looked yet), newest first
    else if (COURSE_QUEUE_STATUSES.includes(status)) {
      selector.$and = [{ $or: [{ kind: { $in: ['course', ...OPEN_PUBLISH_KINDS] } }, { kind: 'slate', format: { $in: [...OPEN_PUBLISH_FORMATS] } }] }]
      if (status === 'catalog_review') selector.$or = [{ kind: 'course', reviewStatus: 'catalog_review' }, { 'listing.catalog': 'in_review', reviewStatus: { $in: ['submitted', 'in_review', 'changes_requested'] } }]
      else selector.reviewStatus = status
    }
    if (input.kind) selector.kind = COURSE_QUEUE_STATUSES.includes(status) && !['course', 'slate', ...OPEN_PUBLISH_KINDS].includes(input.kind) ? '__none__' : input.kind
    if (input.source === 'migration') selector.migrationPristine = true
    const sort = status === 'published' ? { publishedAt: -1, _id: 1 } : COURSE_QUEUE_STATUSES.includes(status) ? { updatedAt: -1, _id: 1 } : { submittedAt: 1, _id: 1 }
    const { rows, next, total } = await page(selector, sort, input.cursor, LIBRARY_LIMITS.listLimit)
    return {
      items: rows.map((item) => ({
        ...detail(item, true), authorId: item.authorId, isUpdate: item.status === 'published' && Boolean(item.pendingVersion),
        ...(item.submittedAt && { waitingSince: new Date(item.submittedAt).toISOString(), waitingMs: Math.max(0, now() - new Date(item.submittedAt).getTime()) }),
        ...(item.migrationPristine && { migrated: true }),
        // a public course: what moderation knows (open reports, hidden, sources that failed, who indexed it)
        ...(isPublicCourse(item) && {
          moderation: {
            openReports: item.course?.reports?.open || 0, hidden: item.status === 'hidden', indexedBy: item.course?.indexedBy || null,
            sourcesFailed: (item.course?.sourcesFailed || []).length, ...(item.course?.reports?.hiddenAt && { hiddenAt: new Date(item.course.reports.hiddenAt).toISOString() }),
            // its author asked for the catalog while it is under the quality bar: the bar's notes for the reviewer
            ...(item.course?.catalog?.state === 'in_review' && { catalogRequest: { requestedAt: item.course.catalog.requestedAt ? new Date(item.course.catalog.requestedAt).toISOString() : null, notes: (item.course.catalog.notes || []).slice(0, 12), ...(item.course.catalog.rubric && { rubric: item.course.catalog.rubric }) } }),
          },
        }),
        // a presentation or infographic published at once: the same, from its listing
        ...(isOpenPublished(item) && {
          moderation: {
            openReports: 0, hidden: item.status === 'hidden', indexedBy: item.listing?.indexedBy || null, sourcesFailed: 0,
            ...(item.listing?.catalog === 'in_review' && { catalogRequest: { requestedAt: item.listing.requestedAt ? new Date(item.listing.requestedAt).toISOString() : null, notes: (item.listing.notes || []).slice(0, 12) } }),
          },
        }),
      })),
      ...(next && { next }), total,
      // Whether this server takes integrations (enterprise code running): the Integrations chip shows only then.
      integrations: Boolean(integrations()),
      // Whether recipes run here: the Recipes chip shows only then.
      recipes: Boolean(recipes()),
      // Infographics are slates: their chip (the infographic format) always shows.
      infographics: !infographicsHiddenNow(),
    }
  }

  async function reviewItem(principal, ref) {
    await requireReviewer(principal)
    const item = await findItem(ref)
    if (!item) throw notFound()
    if (item.origin === 'builtin') throw builtinRefusal(item)
    if (item.kind === 'integration' && !integrations()) throw integrationsOff()
    if (item.kind === 'recipe' && !recipes()) throw recipesOff()
    return item
  }
  // A second person reviews what someone publishes: an administrator never opens, refines, edits or
  // approves their own submission. A server with one administrator may, by saying so (selfReview),
  // and the event log records it. → whether this is a self-review.
  // A slate moved from Community slates that its owner never sent: published only while the slate is
  // still public. Made private or deleted since, it is not theirs to give any more.
  async function checkSourceStillPublic(item) {
    if (!item.migrationPristine || !item.sourceShareId) return
    const source = await slates.findOne({ shareId: item.sourceShareId })
    if (!source || source.archivedDate || source.options?.isPublic !== true || source.options?.isPrivate === true)
      throw fail(409, 'source_not_public', 'Its owner has made the slate private or deleted it since it was moved here, so it can’t be published. Turn it down instead.')
  }
  async function checkNotOwn(principal, item, input = {}) {
    if (!item.authorId || item.authorId !== principal.userId) return false
    if (input.selfReview === true && (await countReviewers()) <= 1) return true
    throw fail(403, 'self_review', SELF_REVIEW_SENTENCE)
  }
  const refused = (item, action) =>
    fail(409, 'invalid_transition', item.status === 'unpublished' && !item.held ? `Its author took it out, so it can’t be ${action}.` : `It is ${String(reviewStateOf(item)).replace('_', ' ')}, so it can’t be ${action}.`, { status: item.status, reviewStatus: item.reviewStatus ?? null })

  async function open(principal, input) {
    const item = await reviewItem(principal, input.itemId)
    const self = await checkNotOwn(principal, item, input)
    await checkSourceStillPublic(item)
    const next = transition(item, 'review.open', 'reviewer')
    if (!next || !item.pendingVersion) throw refused(item, 'opened for review')
    const version = await versionOf(item, item.pendingVersion)
    if (item.kind === 'integration') return openIntegration(principal, item, version, next, self)
    if (item.kind === 'recipe') return openRecipe(principal, item, version, next, self)
    const existing = item.reviewShareId ? await slates.findOne({ shareId: item.reviewShareId }) : null
    let reviewShareId = existing?.shareId
    let archived = null
    // The review copy is the reviewer's: made again for a new version, the old one archived (never deleted).
    if (!existing || existing.archivedDate || existing.library?.version !== version.n || existing.userId !== principal.userId) {
      if (existing && !existing.archivedDate) {
        await slates.updateOne({ _id: existing._id }, { $set: { archivedDate: at() } })
        archived = existing.shareId
      }
      const library = { mode: 'review', itemId: item._id, version: version.n, ...(item.kind === 'component' && { boardId: MAIN_BOARD }) }
      const content = item.kind === 'component' ? boardSlateContent(validateWorkshop(structuredClone(version.content.workshop)), item.title) : version.content
      const made = await newSlate(principal, content, { name: item.title, library, item })
      // The deck comes along as the copier's own private presentation, marked as a library copy: Present plays it as
      // it was published (presentationPlan.mjs needsPlan keeps it) instead of planning the slate again.
      if (SLATE_KINDS.has(item.kind) && version.content.deck)
        await copyDeck(principal, item, version.content.deck, made)
      reviewShareId = made.shareId
    }
    await items.updateOne({ _id: item._id }, { $set: { status: next.status, reviewStatus: next.reviewStatus, reviewShareId, reviewerId: principal.userId, updatedAt: at() } })
    if (reviewStateOf(item) !== 'in_review' || archived || reviewShareId !== item.reviewShareId)
      await log(item, 'review_opened', await reviewerActor(principal), { version: version.n, ...(self && { selfReview: true }), ...(archived && { diff: { notes: `Archived review copy ${archived}` } }) })
    return { itemId: item._id, reviewShareId, status: next.status, reviewStatus: next.reviewStatus, version: version.n }
  }

  // An integration has no canvas to review: opening it (again) runs the reviewer's own check of the
  // server, anonymous, through the guarded fetch (integration-hooks.mjs probe), and keeps what it found.
  async function openIntegration(principal, item, version, next, self) {
    const hooks = hooksOrRefuse()
    const fields = item.pendingIntegration || item.integration || {}
    let found
    try {
      found = await hooks.probe(fields.address)
    } catch (error) {
      found = { reachable: false, host: fields.host, problem: String(error?.message || 'Slatebox could not reach it.').slice(0, 300) }
    }
    const reviewProbe = {
      at: at().toISOString(), version: version.n, reachable: Boolean(found?.reachable), host: found?.host || fields.host || null, lookalike: Boolean(found?.lookalike),
      signIn: found?.signIn ? { method: found.signIn.method || null, authHost: found.signIn.authHost || null, issuer: found.signIn.issuer || null } : null,
      tools: keptTools(found?.tools), ...(found?.problem && { problem: String(found.problem).slice(0, 300) }),
    }
    // What looks like a per-account secret in its path: the review panel says so and approve refuses.
    const secret = secretInPath(fields.address) || (found?.secretInPath && { why: String(found.secretInPath.why || 'a secret').slice(0, 120) })
    if (secret) reviewProbe.secretInPath = { why: secret.why }
    // Behind a sign-in its tools are not listed to an anonymous check: nothing to compare then.
    reviewProbe.drift = reviewProbe.reachable && !reviewProbe.signIn ? toolDrift(version.content?.probe?.tools, reviewProbe.tools) : null
    await items.updateOne({ _id: item._id }, { $set: { status: next.status, reviewStatus: next.reviewStatus, reviewProbe, reviewerId: principal.userId, updatedAt: at() } })
    const words = reviewProbe.reachable
      ? `Checked ${reviewProbe.host}: ${reviewProbe.signIn ? `sign-in needed (${reviewProbe.signIn.authHost || reviewProbe.signIn.method})` : `${reviewProbe.tools.length} tools`}`
      : `Checked ${reviewProbe.host || 'it'}: not reachable`
    await log(item, 'review_opened', await reviewerActor(principal), { version: version.n, ...(self && { selfReview: true }), diff: { notes: words } })
    return { itemId: item._id, status: next.status, reviewStatus: next.reviewStatus, version: version.n, reviewProbe }
  }

  // A recipe has no canvas to review: opening it reads its facts (what it connects to, what it may post and
  // how, how often it runs, its computed cost, whether it asks its agent) and the findings (secrets,
  // personal data, addresses, loops), with a dry run on fixture samples: never the reviewer's own sign-ins.
  async function openRecipe(principal, item, version, next, self) {
    const hooks = recipeHooks()
    const spec = reviewedSpec(item, version)
    let facts
    try {
      facts = await hooks.check(spec)
    } catch (error) {
      facts = { findings: [String(error?.message || 'It could not be checked.').slice(0, 300)] }
    }
    const reviewCheck = { at: at().toISOString(), version: version.n, ...structuredClone(facts || {}) }
    await items.updateOne({ _id: item._id }, { $set: { status: next.status, reviewStatus: next.reviewStatus, reviewCheck, reviewerId: principal.userId, updatedAt: at() } })
    const words = `Checked: ${(facts?.integrations || []).join(', ') || 'no integrations'}; ${(facts?.findings || []).length ? `${facts.findings.length} findings` : 'nothing found'}`
    await log(item, 'review_opened', await reviewerActor(principal), { version: version.n, ...(self && { selfReview: true }), diff: { notes: words } })
    return { itemId: item._id, status: next.status, reviewStatus: next.reviewStatus, version: version.n, reviewCheck }
  }

  async function reviewSlate(item) {
    const slate = item.reviewShareId ? await slates.findOne({ shareId: item.reviewShareId }) : null
    if (!slate || slate.archivedDate || slate.library?.mode !== 'review') throw fail(409, 'open_first', 'Open it for review first (library.review.open).')
    return slate
  }

  async function refine(principal, input, { mode = 'save' } = {}) {
    const item = await reviewItem(principal, input.itemId)
    await checkNotOwn(principal, item, input)
    if (reviewStateOf(item) !== 'in_review') throw refused(item, 'refined')
    if (item.kind === 'recipe') return refineRecipe(principal, item, input, mode)
    // An integration is words only: there is no review canvas, and the AI never touches its address.
    const slate = item.kind === 'integration' ? null : await reviewSlate(item)
    const board = item.kind === 'component' ? boardOn(slate, slate.library.boardId) : null
    const message = readMessage(input.message)
    const history = (input.history || []).slice(-LIBRARY_LIMITS.history)
    const local = localRefinement(message, { kind: item.kind })
    // Keep names the preview it keeps (previewId): exactly that proposal is applied, stored with the item,
    // never a second AI answer. Without a previewId, save asks afresh (a direct call that previews nothing).
    let raw
    let kept = null
    if (mode === 'save' && input.previewId) {
      kept = (item.refinePreviews || []).find((row) => row.id === input.previewId)
      if (!kept || kept.userId !== principal.userId || kept.message !== message || now() - new Date(kept.at).getTime() > REFINE_PREVIEW_MS)
        throw fail(409, 'preview_expired', 'That proposal is no longer there to keep. Ask again to see it, then keep it.')
      raw = kept.raw
    } else {
      raw = local || (await refineWithAI({ item, board: board?.model?.workshop ?? null, message, history, principal }))
    }
    const actor = await reviewerActor(principal)
    let proposal
    try {
      proposal = checkProposal(withPending(item), raw)
    } catch (error) {
      await log(item, 'refine_proposed', { kind: 'ai', userId: null, name: 'Slatebox' }, { message: `${message}\n— ${error.message}`.slice(0, 2000), ...(raw?.ai && { ai: raw.ai }) })
      throw error
    }
    const diff = { ...(Object.keys(proposal.diff.meta).length && { meta: proposal.diff.meta }) }
    let applied = null
    if (proposal.edits.length) {
      if (!board || !applyWorkshopOperations) throw fail(409, 'no_board', 'There is no board on the review copy to edit.')
      const plan = { message: 'Refine', operations: [{ kind: 'workshop_edits', edits: proposal.edits, expectedRevision: board.revision ?? 0, boardId: board.id }] }
      const token = { _id: null, userId: principal.userId, name: 'Library review' }
      // The dry run checks the edits the way a person's would be checked; a refusal is answered with
      // its sentence and recorded, and nothing is applied.
      try {
        await applyWorkshopOperations({ slate, token, plan, dryRun: true, ruleActor: { by: actor.name, via: 'chat' } })
      } catch (error) {
        await log(item, 'refine_proposed', { kind: local ? 'system' : 'ai', userId: null, name: 'Slatebox' }, { message: `${message}\n— ${error.message}`.slice(0, 2000), ...(raw?.ai && { ai: raw.ai }) })
        throw error
      }
      // The rule lines the reviewer sees: the board before and after the same edits (the dry run's
      // answer is the board as an agent reads it, not the stored model).
      try {
        const before = validateWorkshop(board.model.workshop)
        const after = applyWorkshopEdits(before, proposal.edits, { actor: { by: actor.name, via: 'chat' } }).workshop
        const lines = rulebook().diff(before, after).lines
        if (lines.length) diff.rules = lines
      } catch { /* a board without a rulebook has no rule lines to show */ }
      if (mode === 'save') {
        await agentsGate(principal, slate)
        applied = await applyWorkshopOperations({ slate, token, plan, dryRun: false, key: newId(), ruleActor: { by: actor.name, via: 'chat' } })
      }
    }
    await log(item, 'refine_proposed', { kind: local ? 'system' : 'ai', userId: null, name: 'Slatebox' }, {
      message: message, ...(Object.keys(diff).length && { diff }), ...(raw?.ai && { ai: raw.ai }),
    })
    // The server's own scan for personal data comes first, whatever the AI said.
    const check = [...personalDataChecks(withPending(item), board?.model?.workshop ?? null), ...proposal.check].slice(0, 12)
    const out = { itemId: item._id, reply: proposal.reply, proposal: { meta: proposal.meta, edits: proposal.edits, check }, diff }
    if (mode !== 'save') {
      const previewId = newId()
      const fresh = (item.refinePreviews || []).filter((row) => now() - new Date(row.at).getTime() <= REFINE_PREVIEW_MS)
      const row = { id: previewId, userId: principal.userId, message, at: at(), raw: { reply: raw?.reply ?? '', ...(raw?.meta && { meta: raw.meta }), ...(raw?.edits && { edits: raw.edits }), ...(raw?.check && { check: raw.check }), ...(raw?.ai && { ai: raw.ai }) } }
      await items.updateOne({ _id: item._id }, { $set: { refinePreviews: [...fresh, row].slice(-REFINE_PREVIEWS) } })
      return { ...out, previewId }
    }
    if (kept) await items.updateOne({ _id: item._id }, { $set: { refinePreviews: (item.refinePreviews || []).filter((row) => row.id !== kept.id) } })
    if (Object.keys(proposal.meta).length) await items.updateOne({ _id: item._id }, { $set: { ...pendingSet(item, proposal.meta), updatedAt: at() } })
    if (Object.keys(proposal.meta).length || proposal.edits.length) await log(item, 'refine_kept', actor, { ...(Object.keys(diff).length && { diff }) })
    return { ...out, kept: Boolean(Object.keys(proposal.meta).length || proposal.edits.length), ...(applied?.body?.revision !== undefined && { revision: applied.body.revision }) }
  }

  // A reviewer refines a recipe in plain words: recipes.draft over its spec (hooks.refine). Kept, the changed
  // spec is what approve publishes; the change is checked again like any spec.
  async function refineRecipe(principal, item, input, mode) {
    const hooks = recipeHooks()
    if (!hooks.refine) throw fail(409, 'no_board', 'Refining a recipe in words is not available here. Request changes instead.')
    const message = readMessage(input.message)
    const pending = item.pendingVersion ? await versionOf(item, item.pendingVersion) : null
    const before = reviewedSpec(item, pending)
    let out
    try {
      out = await hooks.refine(principal, { spec: before, message })
    } catch (error) {
      throw asLibraryError(error)
    }
    const kept = mode === 'save' && out?.spec && !(out.problems || []).length
    if (kept) {
      // the reviewer's change is checked and dry run again at once, so approve never publishes a spec nobody checked
      const spec = snapshotRecipe(out.spec, hooks.validate).spec
      let facts
      try {
        facts = await hooks.check(spec)
      } catch (error) {
        facts = { findings: [String(error?.message || 'It could not be checked.').slice(0, 300)] }
      }
      const version = pending?.n ?? null
      await items.updateOne({ _id: item._id }, { $set: { reviewSpec: spec, reviewSpecVersion: version, reviewCheck: { at: at().toISOString(), version, refined: true, ...structuredClone(facts || {}) }, updatedAt: at() } })
    }
    await log(item, kept ? 'refine_kept' : 'refine_proposed', kept ? await reviewerActor(principal) : { kind: 'ai', userId: null, name: 'Slatebox' }, { message, ...((out?.changes || []).length && { diff: { notes: out.changes.map((c) => `${c.label}: ${c.after}`).join('; ').slice(0, 1000) } }) })
    return { itemId: item._id, reply: (out?.problems || []).join(' ') || 'Here is the recipe with that change.', proposal: { meta: {}, edits: [], check: out?.problems || [], card: out?.lines || [] }, diff: {}, ...(mode === 'save' && { kept: Boolean(kept) }) }
  }

  async function update(principal, input) {
    const item = await reviewItem(principal, input.itemId)
    await checkNotOwn(principal, item, input)
    const { itemId: _id, selfReview: _self, ...fields } = input
    const meta = readMeta(fields, { kind: item.kind, partial: true })
    if (meta.category && item.categoryLocked && meta.category !== item.category) throw fail(409, 'category_locked', categoryLockSentence(item.category))
    const shown = withPending(item)
    const diff = metaDiff(shown, { ...shown, ...meta })
    if (Object.keys(diff).length) {
      await items.updateOne({ _id: item._id }, { $set: { ...pendingSet(item, meta), updatedAt: at() } })
      await log(item, 'edited', await reviewerActor(principal), { diff: { meta: diff } })
    }
    return { item: detail(await items.findOne({ _id: item._id }), true) }
  }

  async function approve(principal, input) {
    const item = await reviewItem(principal, input.itemId)
    const self = await checkNotOwn(principal, item, input)
    await checkSourceStillPublic(item)
    const next = transition(item, 'review.approve', 'reviewer')
    if (!next) throw refused(item, 'approved')
    if (await madeFromEnded(item)) throw classEnded()
    const message = readMessage(input.message, { required: false })
    const slate = item.kind === 'integration' || item.kind === 'recipe' ? null : await reviewSlate(item)
    const pending = item.pendingVersion ? await versionOf(item, item.pendingVersion) : null
    let content
    let integrationSet = null
    if (item.kind === 'recipe') {
      // Never published unchecked: the reviewer opened this version (its facts and dry run), and it checks again now.
      const hooks = recipeHooks()
      if (!item.reviewCheck || (pending && item.reviewCheck.version !== pending.n)) throw fail(409, 'open_first', 'Check it first: open it for review, so Slatebox reads its facts and tries it on samples.')
      content = snapshotRecipe(reviewedSpec(item, pending), hooks.validate)
    } else if (item.kind === 'integration') {
      // Never published unchecked: the reviewer's own check of this version must have reached the server.
      const hooks = hooksOrRefuse()
      const probe = item.reviewProbe
      if (!probe || (pending && probe.version !== pending.n)) throw fail(409, 'open_first', 'Check it first: open it for review, so Slatebox reaches the server again.')
      if (!probe.reachable) throw fail(409, 'probe_failed', 'Slatebox could not reach it when you checked. Check it again, or turn it down.')
      const fields = item.pendingIntegration || item.integration
      if (probe.secretInPath || secretInPath(fields.address))
        throw fail(409, 'secret_in_path', 'Its address seems to hold a private code in its path: published, everyone who connected it would act as its author. Turn it down, or ask for an address without it.')
      const other = await items.findOne({ kind: 'integration', status: 'published', 'integration.address': fields.address, _id: { $ne: item._id } })
      if (other || (item.status !== 'published' && hooks.covered && (await hooks.covered(fields.address))))
        throw fail(409, 'already_listed', 'Connect an integration already lists this address. Turn this one down.')
      const reviewedTools = (probe.tools || []).map(({ name, hash }) => ({ name, hash }))
      content = {
        ...(pending?.content || { kind: 'integration' }),
        card: { url: fields.address, ...(fields.homepage && { homepage: fields.homepage }), auth: fields.auth || 'none' },
        reviewed: { at: probe.at, host: probe.host, signIn: probe.signIn, tools: reviewedTools },
      }
      integrationSet = { ...fields, reviewedTools, reviewedAt: new Date(probe.at), signIn: probe.signIn ? probe.signIn.method || 'oauth' : null }
    } else if (item.kind === 'component') {
      const board = boardOn(slate, slate.library.boardId)
      if (!board) throw fail(409, 'no_board', 'The review copy has no board to publish.')
      content = { kind: 'component', workshop: snapshotWorkshop(board.model.workshop) }
      const failing = listingGate ? listingGate(content.workshop) : null
      if (failing) throw fail(409, 'listing_gate', `"${failing}" does not work on this board yet. Change the board or its rules, then approve.`)
    } else {
      content = { kind: item.kind, slate: snapshotSlate(slate) }
      if (item.kind === 'presentation') {
        const deck = (await latestPresentation(slate.shareId, principal.userId)) || null
        content.deck = deck ? snapshotDeck(deck) : pending?.content?.deck ?? null
        if (!content.deck) throw fail(409, 'no_presentation', 'The review copy has no presentation to publish.')
      } else if (pending?.content?.deck) {
        // A slate or infographic sent with its presentation: published with the deck as the reviewer left it.
        const deck = (await latestPresentation(slate.shareId, principal.userId)) || null
        content.deck = deck ? snapshotDeck(deck) : pending.content.deck
      }
    }
    const meta = metaOf(withPending(item))
    const version = pending
      ? await publishReviewed(pending, { content, meta, reviewedBy: principal.userId })
      : await writeVersion(item, { source: 'review', content, createdBy: principal.userId, meta })
    // How many times it has been published (the review header's "published 2 times"); the version
    // number people see is publishedVersion, the version the author sent.
    // a presentation or infographic that isn't in the library (link only, or taken out): approving lists it
    const openInReview = isOpenPublished(item) && (item.listing?.catalog !== 'listed' || Boolean(item.held))
    const publishedCount = publishedCountOf(item) + (openInReview && item.publishedVersion === item.pendingVersion ? 0 : 1)
    const diff = { ...(pending && Object.keys(metaDiff(pending.meta, meta)).length && { meta: metaDiff(pending.meta, meta) }), ...contentDiff(pending?.content, content) }
    await items.updateOne({ _id: item._id }, {
      $set: {
        ...meta, status: 'published', reviewStatus: null, publishedVersion: version.n, publishedCount, versionCount: version.n, publishedAt: openInReview && item.publishedAt ? item.publishedAt : at(), updatedAt: at(), preview: previewOf(content), ...lastMessage('reviewer', message), ...(integrationSet && { integration: integrationSet }),
        ...(openInReview && { 'listing.visibility': 'public', 'listing.catalog': 'listed', 'listing.decidedAt': at(), 'listing.decidedBy': principal.userId }),
      },
      // (what was asked for before is answered by this yes; the thread keeps it)
      $unset: { ...(!message && { lastMessage: '' }), held: '', pendingVersion: '', pendingMeta: '', migrationPristine: '', ...(integrationSet && { pendingIntegration: '' }), waiting: '', ...(item.kind === 'recipe' && REVIEW_LEFTOVERS) },
    })
    await log(item, 'approved', await reviewerActor(principal), { version: version.n, ...(self && { selfReview: true }), ...(message && { message }), ...(Object.keys(diff).length && { diff }) })
    const published = await items.findOne({ _id: item._id })
    if (integrationSet) await integrations()?.changed?.()
    if (item.kind === 'recipe') await recipes()?.changed?.()
    await notOfEnded(item)
    await notify({ item: published, type: 'approved', message })
    return { itemId: item._id, status: 'published', publishedVersion: version.n, publishedCount, url: url(published) }
  }

  async function decide(principal, input, action, type, verb) {
    const item = await reviewItem(principal, input.itemId)
    const next = transition(item, action, 'reviewer')
    if (!next) throw refused(item, verb)
    const message = readMessage(input.message)
    const set = { status: next.status, reviewStatus: next.reviewStatus, updatedAt: at(), ...lastMessage('reviewer', message) }
    // a presentation or infographic published link only and turned down for the library: it stays link only
    if (isOpenPublished(item) && item.listing?.catalog === 'in_review' && next.reviewStatus === 'rejected') Object.assign(set, { 'listing.catalog': 'link_only', 'listing.decidedAt': at(), 'listing.decidedBy': principal.userId })
    if (['unpublished', 'rejected'].includes(next.status) && principal.userId !== item.authorId) set.held = item.held?.status === 'unpublished' ? { ...item.held, message: message.slice(0, 300) } : { status: next.status, at: at(), message: message.slice(0, 300) }
    if (next.status === 'unpublished' && isOpenPublished(item)) Object.assign(set, { 'listing.indexable': false, 'listing.indexedBy': null, 'listing.staffPick': false, 'listing.catalog': 'link_only' })
    const unset = {
      ...(next.status === 'unpublished' ? { pendingVersion: '', pendingMeta: '', pendingIntegration: '' } : next.reviewStatus === 'rejected' && (item.pendingMeta || item.pendingIntegration) ? { pendingMeta: '', pendingIntegration: '' } : {}),
      // a reviewer's leftovers never carry into the next round; an item turned down or taken down is no longer shared with its team either
      ...REVIEW_LEFTOVERS,
      ...((next.status === 'unpublished' || next.reviewStatus === 'rejected' || next.status === 'rejected') && { team: '' }),
    }
    await items.updateOne({ _id: item._id }, { $set: set, $unset: unset })
    if (item.kind === 'integration' && next.status === 'unpublished') await integrations()?.changed?.()
    if (next.status === 'unpublished') await courseTakenDown(item)
    await log(item, type, await reviewerActor(principal), { message, ...((next.status === 'unpublished' ? item.publishedVersion : item.pendingVersion) && { version: next.status === 'unpublished' ? item.publishedVersion : item.pendingVersion }) })
    await notify({ item: { ...item, ...set }, type, message })
    return { itemId: item._id, status: next.status, reviewStatus: next.reviewStatus }
  }

  /**
   * An administrator's decision on a course, presentation or infographic published at once (library.review.feature,
   * owner 2026-12-06: the same as courses.feature): index, staff_pick, unindex, hide, restore; and for one link only in
   * review for the library, list or keep_link_only. A course goes to the course moderation (courseFeature).
   */
  async function feature(principal, input = {}, { courseFeature = null } = {}) {
    await requireReviewer(principal)
    const { itemId, action, message } = input
    if (!OPEN_FEATURE_ACTIONS.includes(action)) throw fail(400, 'invalid_request', `action is one of ${OPEN_FEATURE_ACTIONS.join(', ')}.`, { field: 'action' })
    const item = await findItem(itemId)
    if (!item) throw notFound()
    if (item.kind === 'course') {
      if (!courseFeature) throw fail(501, 'not_available', 'Public courses are not available on this server.')
      return courseFeature(principal, input)
    }
    if (item.origin === 'builtin') throw fail(409, 'builtin', 'This is part of Slatebox; it is listed and indexed as it is.')
    if (!isOpenPublished(item) || !['published', 'hidden'].includes(item.status))
      throw fail(409, 'not_open_published', 'Only a course, presentation or infographic published at once is indexed, listed or hidden here. Review the rest from Waiting.')
    const note = typeof message === 'string' && message.trim() ? message.trim().slice(0, 300) : null
    const listing = item.listing || {}
    const inReview = listing.catalog === 'in_review'
    const unlisted = listing.visibility === 'unlisted'
    if ((action === 'list' || action === 'keep_link_only') && !inReview) throw fail(409, 'not_in_review', 'It is not waiting in review for the library, or it was already decided.')
    if (action === 'list' && item.status !== 'published') throw fail(409, 'item_checking', 'Restore it first: it is hidden while it is being checked.')
    if ((action === 'index' || action === 'staff_pick') && (unlisted || item.status !== 'published'))
      throw fail(409, unlisted ? 'unlisted' : 'item_checking', unlisted ? 'It is link only, so it is never indexed. List it first.' : 'Restore it first: it is hidden while it is being checked.')
    const actor = await reviewerActor(principal)
    // an update that waits for an administrator goes on waiting, whatever is decided about what is public
    const updating = !inReview && Boolean(item.pendingVersion)
    const set = { updatedAt: at() }
    const unset = {}
    // a decision closes the review: the item leaves the New and Catalog requests tabs
    const decided = () => { set.reviewStatus = null; Object.assign(unset, { pendingVersion: '', pendingMeta: '' }) }
    if (action === 'index') { Object.assign(set, { 'listing.indexable': true, 'listing.indexedBy': 'admin' }); if (!inReview && !updating) set.reviewStatus = null }
    if (action === 'staff_pick') { Object.assign(set, { 'listing.indexable': true, 'listing.indexedBy': 'admin', 'listing.staffPick': true }); if (!inReview && !updating) set.reviewStatus = null }
    if (action === 'unindex') Object.assign(set, { 'listing.indexable': false, 'listing.indexedBy': null, 'listing.staffPick': false })
    if (action === 'list') { Object.assign(set, { 'listing.visibility': 'public', 'listing.catalog': 'listed', 'listing.decidedAt': at(), 'listing.decidedBy': principal.userId }); decided(); unset.lastMessage = '' }
    if (action === 'keep_link_only') { Object.assign(set, { 'listing.catalog': 'link_only', 'listing.decidedAt': at(), 'listing.decidedBy': principal.userId, ...(note && { 'listing.reply': note }) }); decided() }
    if (action === 'hide') {
      if (item.status === 'hidden') return featureShape(item)
      Object.assign(set, { status: 'hidden', reviewStatus: 'reported', 'listing.indexable': false, 'listing.indexedBy': null, 'listing.hiddenAt': at() })
    }
    if (action === 'restore' && (await madeFromEnded(item))) throw classEnded()
    if (action === 'restore') Object.assign(set, { status: 'published', reviewStatus: inReview || updating ? 'submitted' : null, 'listing.hiddenAt': null })
    await items.updateOne({ _id: item._id }, { $set: set, ...(Object.keys(unset).length && { $unset: unset }) })
    await log(item, `listing_${action}`, actor, { ...(note && { message: note }), ...(['list', 'keep_link_only'].includes(action) && item.publishedVersion && { version: item.publishedVersion }) })
    if (action === 'list' || action === 'keep_link_only' || action === 'hide') {
      const words = action === 'list' ? 'Your item is now listed in the public library.'
        : action === 'hide' ? `${ITEM_CHECKING_WORDS} ${note || 'An administrator is looking at it.'}`
          : `Your item stays link only for now${note ? `: ${note}` : '.'} Anyone with the link can still open it.`
      await notify({ item, type: `listing_${action}`, message: words }).catch(() => {})
    }
    return featureShape(await items.findOne({ _id: item._id }))
  }
  const featureShape = (item) => ({ itemId: item._id, slug: item.slug, status: item.status, reviewStatus: item.reviewStatus ?? null, listing: openListingShape(item, { privileged: true }) })

  /**
   * What the publish dialog offers for a slate's presentation (library.mine with shareId): the deck that would go with
   * it, its step count, and whether it is already published (then it is ticked by default; an unpublished deck is
   * offered unticked). The same owner-or-admin rule as library.submit. → { presentation: { steps, published } | null }
   */
  async function presentationOffer(principal, input = {}) {
    if (!input.shareId) throw fail(400, 'invalid_request', 'Name the slate (shareId).', { field: 'shareId' })
    const found = await resolveSlateForUser(input.shareId, principal.userId)
    if (!found?.canRead) throw fail(404, 'not_found', 'Slate not found or unavailable.')
    if (!(await ownsOrAdmins(principal, found.slate))) throw fail(403, 'owner_required', 'Only the slate’s owner, or an admin of its team, can publish it to the library.')
    const published = await publishedPresentation(found.slate.shareId)
    const deck = published || (await latestPresentation(found.slate.shareId, principal.userId))
    if (!deck) return { presentation: null }
    return { presentation: { steps: deckSteps(deck), published: Boolean(published) } }
  }

  // ---------- board adds from the catalogue ----------
  /** One more add of a built-in board (add_component): counted on builtin-<id>, once per signed-in person. */
  async function countBuiltinAdd(catalogId, principal) {
    if (typeof catalogId !== 'string' || !catalogId) return
    await countUse({ items, counters, itemId: 'builtin-' + catalogId, field: 'adds', userId: principal?.userId, guest: principal?.kind === 'guest' })
  }

  /** The workshop a library item adds to a slate, for add_component { library: { itemId, version? } }. */
  async function componentFor(principal, { itemId, version }) {
    const { item, privileged } = await readableItem(principal, itemId)
    if (item.kind !== 'component') throw fail(400, 'invalid_component', 'That library item is not a smart component.')
    const found = await visibleVersion(item, privileged, version)
    const content = await contentCopiedBy(principal, found.content, privileged)
    const workshop = validateWorkshop({ ...structuredClone(content.workshop), title: boardTitle(item, found) })
    return { item, version: found.n, workshop, ...leftOutOf(content, found), count: () => bump(item, 'adds', principal), mark: (slate) => markSlate(slate, item) }
  }

  // Library packages: the public catalog, Download package, Upload and Copy into my install (package-import.mjs).
  const packaged = createLibraryPackages({ items, versions, events, counters, newId, now, appOrigin, loadUser, isReviewer, copiesWhole, fork, previewOf, fromClass, hooks: packages, infographicsOn: () => true })

  return {
    catalog: packaged.catalog, package: packaged.package, importPackage: packaged.importPackage, remoteCatalog: packaged.remoteCatalog, upstreamUpdate: packaged.upstreamUpdate,
    isReviewer, list, get, play, sound, stats, export: exportPage, mine, fork, addToProject, branch, canBuildDrafted, buildDrafted, saveDraft, saveMade, submit, takeOutOn, withdraw, wouldTakeOut, discard, comment, setAudience,
    review: {
      queue, open, refine, update, approve, feature,
      requestChanges: (principal, input) => decide(principal, input, 'review.requestChanges', 'changes_requested', 'sent back'),
      reject: (principal, input) => decide(principal, input, 'review.reject', 'rejected', 'rejected'),
      unpublish: (principal, input) => decide(principal, input, 'review.unpublish', 'unpublished', 'unpublished'),
    },
    countBuiltinAdd, componentFor, kinds: LIBRARY_KINDS, kindLabels: KIND_LABELS, builtinAuthor: BUILTIN_AUTHOR,
  }
}
