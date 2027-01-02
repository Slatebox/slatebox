// Publishing a public course (slatebox.com/courses, owner 2026-12-03): the one door through which a person's own
// course reaches the library. library.submit and library.saveDraft still refuse kind course (core.mjs); only this path,
// behind the course builder's quality gate, writes a user course. No Meteor: injected stores, tested over in-memory ones
// (scripts/learn-public-publish.test.mjs). A course IS a slate: what is published is always compileCourse()'s slates
// (course-compile.mjs), made real by course-publish.mjs; there is no other renderer, and the author's preview is the
// same slates in the presenter's learn mode.
//
// publish(principal, { draftId, authorName?, topic?, tags?, visibility? }):
//   1. the draft is the caller's own (courseDrafts, written by the course builder: server/learn/public-builder.mjs);
//   2. the author's choices: their name (a guest must give one, no email is asked), the topic (the agent's pick by
//      default, one of COURSE_TOPICS) and up to 5 tags; the name can't claim Slatebox, "official" or a brand;
//   3. every source, quote and video checked more than 24 hours ago is checked again now (source-verify.mjs), and
//      cleanScript keeps only the confirmed ones: anything not confirmed is refused, never published quietly;
//   4. the policy on the final learner-visible text (course-policy.mjs checkText 'content', and the badge and issuer
//      rules), then the quality gate (course-quality.mjs) and the script's own format with cites required;
//   5. the course compiled to slates (course-pack.mjs compiledCourse: every interactive step a native smart component
//      board, its answers in the key store) and the version record (coursePackContent: the answers kept apart), at
//      most 240 KB: a course that does not compile or is too large is refused before anything is used up;
//   6. one of today's publishes (deps.caps.takePublish: the tier's count, spaced like an action that reaches outside);
//   7. a new version: its slates published as real slate documents owned by the author (course-publish.mjs: only the
//      author edits them, anyone holding the address reads them), the tour as the root slate's presentation; the
//      course is published at once (catalog "New", course page, playable by anyone) but never indexable until an
//      administrator indexes it or the automatic rule passes (course-moderation.mjs).
// Publishing again from the same draft adds a version only when the content changed; a changed course goes back to
// not indexable and auto_published (the gate passed, nobody looked yet).
//
// setVisibility(principal, { itemId, visibility }): the author's toggle. unlisted: link only, out of the catalog,
// never indexable. public on a course under the quality bar: it goes to the review queue for the catalog (in review).
//
// The quality bar is a listing gate, never a validity gate (owner 2026-12-05: "we should make their work better in
// conversation, but not just refuse to build it"; course-quality.mjs LISTING_ITEMS). A course that misses only the bar
// (the quality review, the course's craft) still publishes: link only, playable and shareable with the author's team,
// and its badge issues (the credential says the author issued it and the server attests the record, never that the
// catalog endorses it: certificates.mjs ISSUED_ON). Asked for the catalog (visibility public), it waits in the review
// queue as 'catalog_review' with the bar's notes; the author is told it is in review, never refused. Everything else
// the gate checks (the format, sources and cites, policy, the knowledge checks, teach before you test, a copy of their
// own course) refuses.
//
// The draft (courseDrafts) as the builder leaves it:
//   { _id, userId, entry: { title, summary, description, course: { title, summary, level, minutes, completion, badge,
//     recertMonths }, steps, script (the full script: check phrases, verifiedAt and cites still in it) },
//     minutes, policy: { sensitive: [] }, rubric: { scores } | null, suggested: { topic, tags }, itemId?, publishedAt? }
import { draftMark, strongest } from '../classroom/class-mark.mjs'
import { createHash } from 'node:crypto'
import { BUILTIN_AUTHOR, COURSE_HELD_WORDS, COURSE_SAME_WORDS, courseLooksFirstWords, keptLinkOnly, LIBRARY_LICENSE, libraryError, slugify } from '../../imports/api/common/library-model.mjs'
import { courseQuality, courseText, minhashSignature, signatureSimilarity, failingItems, qualityBar, QUALITY_LIMITS, RUBRIC_KEYS, scriptArtifacts, teachItem } from '../../imports/api/common/learn/course-quality.mjs'
import { BUILDER_KINDS, detailForPerson } from './public-builder.mjs'
import { checkBadge, checkText, claimedAuthority, contentSensitive } from '../../imports/api/common/learn/course-policy.mjs'
import { cleanScript, splitScript, validateScript } from '../../imports/api/common/learn/course-script.mjs'
import { offersQuick, quickRunPath, withQuick } from '../../imports/api/common/learn/course-quick.mjs'
import {
  CATALOG_WORDS, COURSE_VERSION_BYTES, COURSE_VISIBILITY, isPublicCourse, publicCourseShape, readPublishChoices,
} from '../../imports/api/common/learn/public-course-model.mjs'
import { checkSize, contentHash } from '../library/snapshot.mjs'
import { previewOf } from '../library/core.mjs'
import { createDecisions } from '../library/decisions.mjs'
import { contentForReader } from '../library/content-for-reader.mjs'
import { compiledCourse, compiledRecord, coursePackContent } from './course-pack.mjs'
// the course's source kept with its answers, so the published version travels as a library package (course-import.mjs)
import { cleanEntry } from './course-import.mjs'
import { answerableRecord } from './component-answers.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { creditReview, creditReviewNote } from './resource-course.mjs'

const fail = libraryError
// a course the engine refuses to draw as slates (its plan checks: "Operation 32 width must be a number from 20 to
// 5000", TEST 2026-12-06) is said in the person's words; the engine's own words stay in the server log
export const DRAW_REFUSED = 'Slatebox could not draw this course as slates, so nothing was published. Try again in a moment; if it happens again, revise or discard the section you changed last.'
export function drawRefusal(error, where = 'publish') {
  if (error?.status) return error
  console.log(`[course-draw] ${where} refused: ${String(error?.message || error).slice(0, 300)}`) // eslint-disable-line no-console
  return fail(422, 'course_not_drawable', DRAW_REFUSED)
}
const DRAFT_ID = /^[A-Za-z0-9_-]{1,64}$/

/**
 * The credits check of a course made from the person's resources (owner 2026-12-05, post-to-course): when a post's
 * author is not the publisher (or the post names no author), or a credit name given for pasted, attached or drawn
 * material is not the publisher's, the course goes to the review queue before the public catalog lists it. It is a
 * catalog item only (publish passes its id in alsoListing): the course is still built, published, shared by link and
 * played; its badge still issues. draft: the builder's (mode 'resources', resources, attestation); publisher: the author
 * name it is published under; verified: what the publishing account is verified as (loadUser's verified: { names,
 * domains }; a guest has none), so typing a post's byline is not enough. → a failing checklist item, or null
 */
export const CREDITS_ITEM = 'credits_reviewed'
// A course very like one of the author's that an administrator took out: link only until an administrator has looked.
const DECIDED_ITEM = Object.freeze({ id: 'looked_at', label: 'An administrator has looked at it', pass: false, severity: 'error', detail: 'It is very like a course of yours an administrator took out.' })
export function creditsItem(draft, publisher, verified = null) {
  if (draft?.mode !== 'resources') return null
  const found = creditReview(draft.resources, { credit: draft.attestation?.credit || '', publisher, own: draft.attestation?.by === 'own-slates', verified })
  if (!found.length) return null
  const detail = found.slice(0, 5).map((f) => creditReviewNote(f, publisher)).join(' ').slice(0, 280)
  return { id: CREDITS_ITEM, label: 'A reviewer has confirmed who the course credits', pass: false, severity: 'error', detail }
}
const ms = (value) => (value instanceof Date ? value.getTime() : Date.parse(value))

/** Every source, quote and video a script holds, with where it sits: [{ kind, stepId, at, value }]. */
export function scriptSources(script) {
  const out = []
  for (const step of script?.steps || []) {
    if (step?.kind === 'exhibit') {
      for (const [i, artifact] of (step.artifacts || []).entries()) out.push({ kind: 'artifact', stepId: step.id, at: ['artifacts', i], value: artifact })
      if (step.quote) out.push({ kind: 'quote', stepId: step.id, at: ['quote'], value: step.quote })
    } else if (step?.kind === 'artifact' && step.artifact) out.push({ kind: 'artifact', stepId: step.id, at: ['artifact'], value: step.artifact })
    else if (step?.kind === 'video' && step.media) out.push({ kind: 'video', stepId: step.id, at: ['media'], value: step.media })
  }
  return out
}

/** Whether a source's last check is within the gate's window (24 hours). */
export const freshlyVerified = (value, now, hours = QUALITY_LIMITS.verifiedHours) => {
  const t = ms(value?.verifiedAt)
  return Number.isFinite(t) && t <= now + 5 * 60_000 && now - t <= hours * 3600_000
}

/**
 * Check every source of a script again whose last check is older than `hours` (all of them with hours 0). verifier:
 * source-verify.mjs createSourceVerifier (checkArtifact, checkQuote, checkVideo). → { script (stamped), confirmed:
 * [url], failed: [{ stepId, kind, url, reason }] }. A source with no verifier is left as it was (stale stays stale).
 */
export async function reverifyScript(script, { verifier = null, now = Date.now(), hours = QUALITY_LIMITS.verifiedHours } = {}) {
  const out = structuredClone(script)
  const confirmed = new Set()
  const failed = []
  const stamp = new Date(now).toISOString()
  const sources = scriptSources(out)
  const urlOf = (source) => (source.kind === 'quote' ? source.value.source : source.value.url)
  // artifacts first: a video's publisher may be confirmed by an organization a confirmed artifact names
  const order = [...sources.filter((s) => s.kind === 'artifact'), ...sources.filter((s) => s.kind === 'quote'), ...sources.filter((s) => s.kind === 'video')]
  const citedOrgs = []
  for (const source of order) {
    const url = urlOf(source)
    if (hours > 0 && freshlyVerified(source.value, now, hours)) {
      confirmed.add(url)
      if (source.kind === 'artifact' && source.value.org) citedOrgs.push(source.value.org)
      continue
    }
    if (!verifier) { failed.push({ stepId: source.stepId, kind: source.kind, url, reason: 'not_checked' }); continue }
    let answer
    try {
      answer = source.kind === 'artifact' ? await verifier.checkArtifact(source.value)
        : source.kind === 'quote' ? await verifier.checkQuote(source.value)
          : await verifier.checkVideo(source.value, { citedOrgs })
    } catch {
      answer = { confirmed: false, reason: 'page_unavailable' }
    }
    if (answer?.confirmed) {
      Object.assign(source.value, { status: 'verified', verifiedAt: stamp })
      confirmed.add(url)
      if (source.kind === 'artifact' && source.value.org) citedOrgs.push(source.value.org)
    } else failed.push({ stepId: source.stepId, kind: source.kind, url, reason: answer?.reason || 'not_confirmed' })
  }
  // a source that failed anywhere is not confirmed anywhere (the same page cited twice)
  for (const { url } of failed) confirmed.delete(url)
  return { script: out, confirmed: [...confirmed], failed }
}

// The words a learner reads, for the policy's last look: every string of the entry and the script except addresses,
// ids, check phrases and stamps.
const NOT_TEXT = new Set(['url', 'source', 'image', 'cites', 'check', 'verifiedAt', 'status', 'id', 'stepId', 'interactionId', 'pathStepId', 'parentStepId', 'era', 'kind', 'type', 'provider', 'palette', 'scene', 'color', 'factId', 'slateRef', 'reader', 'mode', 'fonts', 'type', 'courseId', 'v'])
export function learnerText(entry) {
  const out = []
  const walk = (value, key) => {
    if (NOT_TEXT.has(key)) return
    if (typeof value === 'string') out.push(value)
    else if (Array.isArray(value)) for (const item of value) walk(item, key)
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k)
  }
  walk({ title: entry?.title, summary: entry?.summary, description: entry?.description, course: entry?.course, steps: entry?.steps, script: entry?.script }, '')
  return out.join('\n')
}

/** The knowledge checks' question counts, by path step: what the gate's "3 or more questions" reads. */
export const eraCheckQuestionsOf = (entry) => Object.fromEntries((entry?.steps || []).filter((step) => step.kind === 'check').map((step) => [step.stepId, (step.questions || []).length]))
/**
 * The course compiled as publish compiles it (course-pack.mjs compiledCourse), for the quality gate's quick-run count
 * (course-quality.mjs quickScreensItem: the run as the player plays it, its borrowed warm-up board counted), or null
 * when it does not compile: publish refuses that with its own words.
 */
export const playedCourse = (entry) => {
  try {
    return compiledCourse({ ...entry, slug: entry?.slug || 'draft' })
  } catch {
    return null
  }
}
/** What each knowledge check's questions play, for the quality gate's interaction items: { [stepId]: [{ type, teaches? }] }. */
export const eraCheckKindsOf = (entry) => Object.fromEntries((entry?.steps || []).filter((step) => step.kind === 'check').map((step) => [step.stepId, (step.questions || []).map((q) => ({ type: q?.type, ...(q?.teaches && { teaches: q.teaches }) }))]))

/**
 * A guest who signs in to another account takes the public courses they built and published as the guest with them
 * (users.handOverGuest, server/methods/guest-handover.js): their drafts and the courses they author, so they can
 * still publish again, choose who finds them and read them while they are checked. The course slates come over with
 * the guest's other slates (the handover's 'slates' move). The author name they chose stays. → how many moved.
 */
export function guestCourseHandover({ drafts, items }) {
  return async (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return 0
    const moved = await drafts.updateMany({ userId: fromId }, { $set: { userId: toId } })
    const authored = await items.updateMany({ kind: 'course', origin: 'user', authorId: fromId }, { $set: { authorId: toId } })
    return (moved?.modifiedCount || 0) + (authored?.modifiedCount || 0)
  }
}

export function createPublicCoursePublisher(deps) {
  const {
    items, versions, events, secrets, drafts, newId, now = Date.now, appOrigin = () => '',
    loadUser = async () => null, caps = null, verifier = null, contentClassifier = null,
    // course-publish.mjs createCoursePublisher: the compiled slates made real (publish, setReadable)
    slates,
    // other public courses' signatures for the duplicate check: (selector) → [{ id, title, signature }]
    maxOtherCourses = 500,
    // the largest version (240 KB: the library's 250 KB cap minus headroom)
    maxVersionBytes = COURSE_VERSION_BYTES,
    // u11: the course builder's draft made into the entry publish reads (public-builder.mjs forPublish), run before
    // publish and check read the draft: (principal, draftId) → throws 422 quality_failed with details.problems
    prepare = null,
  } = deps
  if (!items || !versions || !events || !secrets || !drafts || !newId || !slates?.publish) throw new Error('createPublicCoursePublisher needs its stores and the slate publisher')
  const at = () => new Date(now())
  const url = (item) => `${appOrigin().replace(/\/$/, '')}/library/${item.slug}`

  async function ownDraft(principal, draftId) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Sign in, or start a course as a guest, to publish it.')
    if (typeof draftId !== 'string' || !DRAFT_ID.test(draftId)) throw fail(400, 'invalid_request', 'Name the course you built (draftId).', { field: 'draftId' })
    const draft = await drafts.findOne({ _id: draftId })
    if (!draft || draft.userId !== principal.userId) throw fail(404, 'not_found', 'There is no such course draft of yours.')
    if (!draft.entry?.script || !draft.entry?.course || !Array.isArray(draft.entry?.steps)) throw fail(409, 'draft_not_ready', 'This course is not drafted yet. Keep building it, then publish.')
    return draft
  }

  async function signaturesOf(selector) {
    const rows = await items.find(selector, { sort: { publishedAt: -1 }, limit: maxOtherCourses }).toArray()
    return rows.filter((row) => Array.isArray(row.course?.signature)).map((row) => ({ id: row._id, title: row.title, signature: row.course.signature }))
  }

  // how near it is to a course of theirs an administrator took out (library/decisions.mjs), asked at every publish, check and change of who
  // finds it. A version keeps its script without the answers (splitScript), so the words are read that way.
  const decisions = createDecisions({ items, events, versionOf: (item, n) => versions.findOne({ itemId: item._id, n }) })
  const nearDecided = (principal, item, script, signature = minhashSignature(courseText(script))) => decisions.askCourse({
    authorId: principal.userId, item, text: courseText(script), like: (other) => signatureSimilarity(signature, other), limit: QUALITY_LIMITS.duplicate,
  })

  // the one sharing rule (sharing/sharing-refusal.mjs): a student account (Slatebox Classes) publishes nothing public
  function refuseStudent(user) {
    const refusal = sharingRefusal({ user, kind: 'publish' })
    if (refusal) throw fail(refusal.status, refusal.code, refusal.message)
  }

  async function publish(principal, input = {}) {
    // a student is refused before anything is read again or an agent is asked
    const user = principal?.userId ? await loadUser(principal.userId) : null
    refuseStudent(user)
    // the draft as publish reads it, its quality review run again when the course changed since (one agent call)
    if (prepare) await prepare(principal, input.draftId, { review: true })
    const draft = await ownDraft(principal, input.draftId)
    const guest = principal.kind === 'guest' || Boolean(user?.isAnonymous)
    const choices = readPublishChoices(input, { guest, accountName: user?.name || '', suggested: draft.suggested || {} })
    if (!choices.ok) throw fail(400, 'invalid_request', choices.message, { field: choices.field })
    const claimed = claimedAuthority(choices.authorName)
    if (claimed.length) throw fail(400, 'author_name', `Your author name can't say "${claimed[0].word}". Use your own name.`, { field: 'authorName' })
    if (choices.authorName === BUILTIN_AUTHOR) throw fail(400, 'author_name', 'Use your own name as the author.', { field: 'authorName' })

    // an earlier publish of this draft: the same item, a new version only when something changed
    const existing = draft.itemId ? await items.findOne({ _id: draft.itemId }) : null
    if (existing && (!isPublicCourse(existing) || existing.authorId !== principal.userId)) throw fail(409, 'draft_conflict', 'This draft belongs to a course that is not yours to publish.')
    if (existing && existing.status === 'unpublished') throw fail(409, 'course_withdrawn', existing.held ? COURSE_HELD_WORDS : 'This course was taken down. Start a new course to publish again.')
    const decided = await nearDecided(principal, existing, splitScript(draft.entry.script).script, minhashSignature(courseText(draft.entry.script)))
    if (decided === 'same') throw fail(409, 'course_withdrawn', existing ? COURSE_SAME_WORDS : COURSE_HELD_WORDS)

    // sources checked more than 24 hours ago are checked again; nothing unconfirmed is published
    const nowMs = now()
    const checked = await reverifyScript(draft.entry.script, { verifier, now: nowMs })
    const cleaned = cleanScript(checked.script, checked.confirmed)
    // keep what was confirmed on the draft, so the next try does not fetch the same pages again
    await drafts.updateOne({ _id: draft._id }, { $set: { 'entry.script': checked.script, sourcesCheckedAt: at() } })
    if (checked.failed.length || cleaned.dropped.length) {
      const lines = [...checked.failed.map((f) => `${f.stepId}: ${f.url} (${f.reason.replace(/_/g, ' ')})`), ...cleaned.dropped.map((d) => `${d.stepId ?? 'course'}: ${d.what}${d.url ? ` ${d.url}` : ''}`)]
      throw fail(422, 'sources_unconfirmed', `Some sources could not be confirmed just now, so the course was not published. Swap or drop them, then publish again: ${lines.slice(0, 5).join('; ')}.`, { failed: checked.failed, dropped: cleaned.dropped })
    }
    const entry = { ...draft.entry, script: cleaned.script }

    // the policy on the final text, and the badge and issuer rules (the author is the issuer)
    const text = learnerText(entry)
    let verdict = checkText(text, { mode: 'content' })
    if (verdict.verdict === 'ok' && typeof contentClassifier === 'function') {
      try {
        const said = await contentClassifier(text)
        if (said?.verdict === 'blocked') verdict = { verdict: 'blocked', category: said.category || 'blocked' }
      } catch { /* a classifier that fails leaves the deterministic verdict standing */ }
    }
    if (verdict.verdict === 'blocked') throw fail(422, 'course_blocked', 'This course can\'t be published here: some of its text is not something Slatebox courses cover.', { category: verdict.category })
    // the kinds the course's words read as: the strong words, enough of them (course-policy.mjs contentSensitive)
    verdict = { ...verdict, sensitive: contentSensitive(text) }
    const badge = checkBadge({ title: entry.course.title || entry.title, badgeName: entry.course.badge?.name, issuer: choices.authorName, criteria: entry.course.badge?.criteria, basedOn: entry.course.basedOn })
    if (!badge.ok) throw fail(422, 'badge_policy', badge.problems.map((p) => p.message).join(' '), { problems: badge.problems })

    // the quality gate, every item at once; the format with cites required
    const sensitive = [...new Set([...(draft.policy?.sensitive || []), ...(verdict.sensitive || [])])]
    const ownCourses = (await signaturesOf({ kind: 'course', origin: 'user', authorId: principal.userId, status: { $in: ['published', 'hidden'] } })).filter((row) => row.id !== existing?._id)
    const otherCourses = await signaturesOf({ kind: 'course', origin: 'user', status: 'published', authorId: { $ne: principal.userId } })
    // the course compiled once, before the gate: its quick run is counted as the player plays it (edges E5)
    const played = playedCourse(entry)
    const quality = courseQuality({
      script: entry.script, minutes: draft.minutes ?? entry.course.minutes, eraCheckQuestions: eraCheckQuestionsOf(entry), eraCheckKinds: eraCheckKindsOf(entry), sensitive,
      rubric: draft.rubric || null, ownCourses, otherCourses, now: nowMs, producerKinds: BUILDER_KINDS, quickCompiled: played,
    })
    const strict = validateScript(entry.script, null, { requireCites: true }).problems.filter((p) => p.code !== 'contrast' && p.code !== 'cite_unknown')
    // the bar is for the catalog only: a course under it publishes link only (and waits for review when asked for the
    // catalog); only what keeps a course from being a course at all refuses here
    // a quality review that could not see the latest changes (the build's agent time ran out, the agent was down) is
    // never a refusal: the course publishes link only and the catalog waits for a reviewer, never listed on old scores
    if (!draft.rubric || draft.rubric.stale) quality.items = [...quality.items, { id: 'rubric_current', label: 'The quality review has seen the latest changes', pass: false, severity: 'error', detail: 'The quality review could not run on the latest changes, so a reviewer looks before the catalog lists it.' }]
    const credits = creditsItem(draft, choices.authorName, guest ? null : user?.verified)
    if (credits) quality.items = [...quality.items, credits]
    // teach before you test, on the slates a learner plays (owner 2026-12-13: a course never asks what that run has not
    // taught): a refusal, link only or public, with the words the author sees and the way forward; the draft stays
    // saved (a course that does not compile is refused just below, as before)
    const taught = teachingOf(entry, existing?.slug)
    if (taught) quality.items = [...quality.items, taught]
    if (decided === 'near') quality.items = [...quality.items, DECIDED_ITEM]
    const bar = qualityBar(quality, { alsoListing: [...inferredSensitive(draft, verdict), ...(credits ? [CREDITS_ITEM] : []), DECIDED_ITEM.id] })
    if (!bar.usable || strict.length) {
      const untaught = bar.blocking.find((item) => item.id === 'teach-before-test')
      const words = [...bar.blocking.filter((item) => item !== untaught).map((item) => item.label), ...strict.slice(0, 3).map((p) => p.message)]
      const said = untaught ? `${teachRefusal(untaught, entry.script)}${words.length ? ` Also: ${words.slice(0, 5).join('; ')}.` : ''}` : `Not ready to publish yet: ${words.slice(0, 6).join('; ')}.`
      throw fail(422, 'quality_failed', said, { items: failingItems(quality), problems: strict })
    }

    // the course pack (the version record, its answers kept apart, at most 240 KB) and the course compiled to slates:
    // the only thing a learner plays (a course IS a slate). Either failing refuses the publish before a cap is used.
    let pack
    let compiled
    const slugBase = existing?.slug
    try {
      const packed = { ...entry, slug: slugBase || 'draft' }
      compiled = played || compiledCourse(packed)
      // the quick run the compiler picked (course-quick.mjs), kept as data on the script's steps too (quick: true)
      pack = coursePackContent({ ...packed, script: withQuick(packed.script, compiled.tour?.quick || []) })
    } catch (error) {
      throw fail(422, 'quality_failed', 'Not ready to publish yet: the course does not hold together as a course.', { problems: error?.details?.problems || [] })
    }
    // its smart components as a learner answers them (the boards on the version, their keys with the secrets): without
    // them every poll, prediction, check and the rating board of a published course answered 404 (the seeded courses
    // are compiled again by compiledFallback; a member's course is not)
    const answerable = answerableRecord(compiled)
    const content = { ...pack.content, compiled: answerable.content }
    let sizeBytes
    try { sizeBytes = checkSize(content) } catch { sizeBytes = Infinity }
    if (sizeBytes > maxVersionBytes) throw fail(413, 'course_too_large', `The course is ${Number.isFinite(sizeBytes) ? Math.round(sizeBytes / 1024) : 'over 250'} KB; a public course is ${Math.floor(maxVersionBytes / 1024)} KB or less. Shorten long text or drop a section.`)

    // one of today's publishes (after the gate: a course that is not ready never uses one)
    if (caps?.takePublish) await caps.takePublish({ userId: principal.userId })

    // the version's hash covers what learners play too (the compiled slates), so a compiler change is a new version
    const hash = createHash('sha256').update(contentHash(pack.content)).update(JSON.stringify(compiled)).digest('hex')
    const meta = { title: entry.title, summary: entry.summary, description: entry.description || '', synonyms: [] }
    const current = existing?.publishedVersion ? await versions.findOne({ itemId: existing._id, n: existing.publishedVersion }) : null
    const changed = !current || current.contentHash !== hash
    const listing = listingOf({ bar, asked: choices.visibility, rubric: draft.rubric, existing, input, changed, allowed: decided === 'allowed', now: at() })
    const id = existing?._id || newId()
    // made from a class slate: the course, its slates and every copy of it say so, for the server alone (classroom/outside-search.mjs)
    const ofClass = { fromClassSlate: strongest(draftMark(draft), existing?.fromClassSlate) }
    const n = changed ? (existing?.versionCount || 0) + 1 : existing.publishedVersion
    const sources = scriptSources(entry.script).map(({ kind, stepId, value }) => ({ kind, stepId, ...value }))
    if (changed) {
      // the answers (and the sources to check again later) first: a version is never published before its answers are kept
      // (what a learner is given once they answer, the reveals, stays with the version's secrets, as course-pack does)
      await secrets.updateOne({ _id: `${id}:${n}` }, { $set: { itemId: id, n, ...structuredClone(pack.secrets), releases: structuredClone(compiled.releases || {}), compiled: answerable.secrets, sources, entry: cleanEntry(entry), updatedAt: at() } }, { upsert: true })
      // then its slates: real slate documents the author owns (only they edit them; anyone holding the address reads)
      // a course hidden while it is checked: the new version's slates are made private, never readable for a moment
      let published
      try {
        published = await slates.publish({ compiled, itemId: id, version: n, owner: { userId: principal.userId }, name: entry.title, readable: existing?.status !== 'hidden', classCopy: ofClass.fromClassSlate })
      } catch (error) {
        throw drawRefusal(error)
      }
      await versions.insertOne({
        _id: `${id}:${n}`, itemId: id, n, source: 'course-builder', createdAt: at(), createdBy: principal.userId, meta, content, contentHash: hash, sizeBytes,
        compiled: compiledRecord(compiled, published),
      })
    }
    const course = {
      topic: choices.topic, tags: choices.tags, minutes: draft.minutes ?? entry.course.minutes, audience: draft.interview?.audience || null, sensitive,
      visibility: listing.visibility,
      gate: { passedAt: at(), estimateMinutes: quality.estimateMinutes, meetsBar: bar.meetsBar, ...(!bar.meetsBar && { below: listing.notes }), ...(draft.rubric && { rubric: draft.rubric }) },
      catalog: listing.catalog,
      signature: quality.signature, sourcesCheckedAt: at(), sourcesFailed: [],
      // a course made from the author's own posts, notes or slates credits them ("Based on <title> by <author>")
      ...(Array.isArray(entry.course.basedOn) && entry.course.basedOn.length && { basedOn: structuredClone(entry.course.basedOn) }),
    }
    if (!existing) {
      const slug = slugify(entry.title, id)
      const item = {
        _id: id, kind: 'course', origin: 'user', status: 'published', reviewStatus: listing.catalog.state === 'in_review' ? 'catalog_review' : 'auto_published', slug,
        title: entry.title, summary: entry.summary, description: entry.description || '', synonyms: [], categoryLocked: false,
        authorId: principal.userId, authorName: choices.authorName, provenance: { builtBy: 'course-builder', draftId: draft._id }, ...ofClass,
        versionCount: n, publishedVersion: n, publishedCount: 1, publishedAt: at(), firstPublishedAt: at(),
        counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0, license: LIBRARY_LICENSE, preview: previewOf(pack.content),
        course: { ...course, indexable: false, indexedBy: null, staffPick: false, stats: { ratingSum: 0, ratingCount: 0 }, reports: { open: 0, hiddenAt: null } },
        createdAt: at(), updatedAt: at(),
      }
      await items.insertOne(item)
      await events.insertOne({ _id: newId(), itemId: id, at: at(), actor: { kind: 'author', userId: principal.userId, name: choices.authorName }, type: 'auto_published', version: n, message: 'Published through the course builder.' })
      if (listing.catalog.state === 'in_review') await events.insertOne({ _id: newId(), itemId: id, at: at(), actor: { kind: 'author', userId: principal.userId, name: choices.authorName }, type: 'catalog_requested', version: n, message: catalogNote(listing.notes) })
      await drafts.updateOne({ _id: draft._id }, { $set: { itemId: id, publishedAt: at(), publishedVersion: n } })
      return answer(item, n, { quick: compiled.tour?.quick })
    }
    const set = {
      title: entry.title, summary: entry.summary, description: entry.description || '', authorName: choices.authorName, updatedAt: at(), ...ofClass,
      preview: previewOf(pack.content),
      ...Object.fromEntries(Object.entries(course).filter(([key]) => (key !== 'visibility' && key !== 'catalog') || listing.decided).map(([key, value]) => [`course.${key}`, value])),
      ...(changed && {
        versionCount: n, publishedVersion: n, publishedAt: at(), publishedCount: (existing.publishedCount || 1) + 1,
        // a changed course goes back through the rule or an administrator before it is indexed again
        'course.indexable': false, 'course.indexedBy': null, ...(existing.reviewStatus !== 'reported' && { reviewStatus: listing.catalog.state === 'in_review' ? 'catalog_review' : 'auto_published' }),
      }),
      // asked for the catalog again with nothing changed: it waits in review all the same
      ...(!changed && listing.decided && listing.catalog.state === 'in_review' && existing.reviewStatus !== 'reported' && { reviewStatus: 'catalog_review' }),
    }
    await items.updateOne({ _id: id }, { $set: set })
    // a course hidden while it is checked stays hidden: the new version's slates are private too until it is restored
    if (changed && existing.status === 'hidden' && slates.setReadable) await slates.setReadable(id, false)
    if (changed) await events.insertOne({ _id: newId(), itemId: id, at: at(), actor: { kind: 'author', userId: principal.userId, name: choices.authorName }, type: 'auto_published', version: n, message: 'Published again through the course builder.' })
    if (listing.decided && listing.catalog.state === 'in_review') await events.insertOne({ _id: newId(), itemId: id, at: at(), actor: { kind: 'author', userId: principal.userId, name: choices.authorName }, type: 'catalog_requested', version: n, message: catalogNote(listing.notes) })
    await drafts.updateOne({ _id: draft._id }, { $set: { publishedAt: at(), publishedVersion: n } })
    return answer(await items.findOne({ _id: id }), n, { changed, quick: compiled.tour?.quick })
  }

  // quickUrl: where its quick run plays (course-quick.mjs), named in every agent's and the CLI's answer, when it has one
  function answer(item, n, { changed = true, quick = null } = {}) {
    const quickUrl = Array.isArray(quick) && quick.length ? `${appOrigin().replace(/\/$/, '')}${quickRunPath(item.slug)}` : null
    return { itemId: item._id, slug: item.slug, url: url(item), ...(quickUrl && { quickUrl }), status: item.status, reviewStatus: item.reviewStatus, version: n, changed, course: publicCourseShape(item), listing: listingAnswer(item) }
  }

  async function setVisibility(principal, { itemId, visibility } = {}) {
    if (!COURSE_VISIBILITY.includes(visibility)) throw fail(400, 'invalid_request', 'Visibility is public or unlisted.', { field: 'visibility' })
    const item = await items.findOne({ $or: [{ _id: itemId }, { slug: String(itemId || '').toLowerCase() }] })
    if (!isPublicCourse(item) || item.status === 'unpublished') throw fail(404, 'not_found', 'There is no such course of yours.')
    if (!principal?.userId || item.authorId !== principal.userId) throw fail(403, 'author_required', 'Only its author can do this.')
    if (visibility === 'public') refuseStudent(await loadUser(principal.userId))
    // a course under the quality bar asks for the catalog instead: it waits in review (link only until it is listed)
    const kept = keptLinkOnly(item.course?.catalog)
    const own = visibility === 'public' ? (await versions.findOne({ itemId: item._id, n: item.publishedVersion }))?.content?.script : null
    const decided = own ? await nearDecided(principal, item, own, item.course?.signature) : null
    if (decided === 'same') throw fail(409, 'course_withdrawn', COURSE_SAME_WORDS)
    const belowBar = (item.course?.gate?.meetsBar === false && item.course?.catalog?.state !== 'listed') || kept || decided === 'near'
    if (visibility === 'public' && belowBar) {
      const below = Array.isArray(item.course?.gate?.below) ? item.course.gate.below : []
      const notes = decided === 'near' && !below.some((note) => note.startsWith(DECIDED_ITEM.label)) ? [`${DECIDED_ITEM.label}: ${DECIDED_ITEM.detail}`, ...below] : below
      if (item.course?.catalog?.state !== 'in_review') {
        await items.updateOne({ _id: item._id }, { $set: { 'course.catalog': { state: 'in_review', requestedAt: at(), notes, ...(decided === 'near' && { near: true }), ...(kept && { decidedAt: item.course.catalog.decidedAt ?? null, decidedBy: item.course.catalog.decidedBy }), ...(item.course?.gate?.rubric && { rubric: item.course.gate.rubric }) }, ...(item.reviewStatus !== 'reported' && { reviewStatus: 'catalog_review' }), updatedAt: at() } })
        await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: { kind: 'author', userId: principal.userId, name: item.authorName }, type: 'catalog_requested', message: catalogNote(notes) })
      }
      const next = await items.findOne({ _id: item._id })
      return { itemId: next._id, slug: next.slug, url: url(next), status: next.status, course: publicCourseShape(next), listing: listingAnswer(next) }
    }
    const set = { 'course.visibility': visibility, updatedAt: at() }
    // unlisted: link only, never indexed (an administrator's index or staff pick goes with it); a catalog request goes too
    if (visibility === 'unlisted') Object.assign(set, { 'course.indexable': false, 'course.indexedBy': null, 'course.staffPick': false, ...(item.course?.catalog?.state === 'in_review' && { 'course.catalog.state': 'link_only', ...(item.reviewStatus === 'catalog_review' && { reviewStatus: 'auto_published' }) }) })
    await items.updateOne({ _id: item._id }, { $set: set })
    if ((item.course?.visibility || 'public') !== visibility) await events.insertOne({ _id: newId(), itemId: item._id, at: at(), actor: { kind: 'author', userId: principal.userId, name: item.authorName }, type: 'visibility', message: visibility === 'unlisted' ? 'Made link only.' : 'Listed in the catalog.' })
    const next = await items.findOne({ _id: item._id })
    return { itemId: next._id, slug: next.slug, url: url(next), status: next.status, course: publicCourseShape(next), listing: listingAnswer(next) }
  }

  /**
   * The quality gate as publish runs it, as a checklist with a fix for each item that fails, without publishing and
   * without using a publish (u11: check_course_build). The same policy, badge rules, course format with cites required,
   * quality items and duplicate checks; sources are not fetched here: any checked more than 24 hours ago is listed,
   * and publish checks them again. No agent call. → { draftId, ready, items: [{ id, label, pass, severity, detail?,
   * fixHint? }], choices: { authorName, topic, tags, visibility } | null }
   */
  async function check(principal, input = {}) {
    const checklist = []
    const add = (id, label, pass, { severity = 'error', detail, fixHint } = {}) => checklist.push({ id, label, pass: Boolean(pass), severity, ...(detail && { detail }), ...(!pass && fixHint && { fixHint }) })
    if (prepare) {
      try {
        await prepare(principal, input.draftId, { review: false })
      } catch (error) {
        if (error?.code !== 'quality_failed') throw error
        // the course as drafted, to name each screen by its words (the draft's script: prepare stopped before an entry)
        const drafted = await drafts.findOne({ _id: input.draftId }).catch(() => null)
        const script = drafted?.userId === principal?.userId ? (drafted?.entry?.script || drafted?.script || null) : null
        for (const problem of (error.details?.problems || []).slice(0, 20)) {
          add(`format_${problem.code || 'problem'}`, personLabel(problem.message, script), false, { detail: problem.message, fixHint: problemHint(problem) })
        }
        return { draftId: input.draftId, ready: false, items: checklist.map((item) => personItem(item, script)), choices: null }
      }
    }
    const draft = await ownDraft(principal, input.draftId)
    const user = await loadUser(principal.userId)
    const guest = principal.kind === 'guest' || Boolean(user?.isAnonymous)
    const choices = readPublishChoices(input, { guest, accountName: user?.name || '', suggested: draft.suggested || {} })
    add('choices', 'Your author name and the course\'s topic are set', choices.ok, { detail: choices.ok ? undefined : choices.message, fixHint: choices.ok ? undefined : `Give ${choices.field} when you publish: ${choices.message}` })
    const claimed = choices.ok ? claimedAuthority(choices.authorName) : []
    if (choices.ok) add('author_name', 'The author name is your own', !claimed.length && choices.authorName !== BUILTIN_AUTHOR, { fixHint: 'Use your own name: it can\'t say Slatebox, "official" or a brand.' })
    const entry = draft.entry
    const courseWords = learnerText(entry)
    // (the kinds the course's words read as: the strong words, enough of them, as publish reads them)
    const verdict = { ...checkText(courseWords, { mode: 'content' }), sensitive: contentSensitive(courseWords) }
    add('content', 'Every word is something Slatebox courses cover', verdict.verdict !== 'blocked', { fixHint: 'Revise or discard the section with the words the content rules refuse.' })
    const badge = checkBadge({ title: entry.course.title || entry.title, badgeName: entry.course.badge?.name, issuer: choices.ok ? choices.authorName : 'the author', criteria: entry.course.badge?.criteria, basedOn: entry.course.basedOn })
    add('badge', 'The title and badge follow the badge rules', badge.ok, { detail: badge.ok ? undefined : badge.problems.map((p) => p.message).join(' '), fixHint: 'Name the course and its badge in your own words, without "official", "certified" or a brand.' })
    const existing = draft.itemId ? await items.findOne({ _id: draft.itemId }) : null
    const sensitive = [...new Set([...(draft.policy?.sensitive || []), ...(verdict.sensitive || [])])]
    const ownCourses = (await signaturesOf({ kind: 'course', origin: 'user', authorId: principal.userId, status: { $in: ['published', 'hidden'] } })).filter((row) => row.id !== existing?._id)
    const otherCourses = await signaturesOf({ kind: 'course', origin: 'user', status: 'published', authorId: { $ne: principal.userId } })
    const quality = courseQuality({
      script: entry.script, minutes: draft.minutes ?? entry.course.minutes, eraCheckQuestions: eraCheckQuestionsOf(entry), eraCheckKinds: eraCheckKindsOf(entry), sensitive,
      rubric: draft.rubric || null, ownCourses, otherCourses, now: now(), producerKinds: BUILDER_KINDS, quickCompiled: playedCourse(entry),
    })
    // a review of an older course: publish reviews it again first (one agent call); here it is a warning, not a pass
    if (draft.rubric?.stale) add('rubric_current', 'The quality review has seen your latest changes', false, { severity: 'warn', detail: 'The course changed after its quality review. Publish reviews it again first, using some of the build\'s agent time.', fixHint: 'Nothing to do: publish runs the review again. Its scores must still pass.' })
    for (const item of quality.items) {
      // publish checks stale sources again itself: here that item says so instead of failing the course
      if (item.id === 'verified' && !item.pass) add('verified', item.label, true, { severity: 'warn', detail: `${item.detail || ''} Publish checks them again first.`.trim() })
      else checklist.push(item)
    }
    const strict = validateScript(entry.script, null, { requireCites: true }).problems.filter((p) => p.code !== 'contrast' && p.code !== 'cite_unknown')
    for (const problem of strict.slice(0, 10)) add(`format_${problem.code || 'problem'}`, personLabel(problem.message, entry.script), false, { detail: problem.message, fixHint: problemHint(problem) })
    // ready: it can be published now (link only at least); meetsBar: it can be listed in the catalog straight away. Under
    // the bar, publishing with visibility public sends it to review for the catalog (never a refusal); a course that
    // asks before it teaches is not ready (publish refuses it)
    const credits = choices.ok ? creditsItem(draft, choices.authorName, guest ? null : user?.verified) : null
    if (credits) checklist.push(credits)
    const taught = teachingOf(entry, existing?.slug)
    if (taught) checklist.push(taught)
    const decided = await nearDecided(principal, existing, splitScript(entry.script).script, minhashSignature(courseText(entry.script)))
    if (existing?.held || decided === 'same') add('decided_before', existing && !existing.held ? COURSE_SAME_WORDS : COURSE_HELD_WORDS, false)
    else if (decided === 'near') checklist.push(DECIDED_ITEM)
    const bar = qualityBar({ items: checklist }, { alsoListing: [...inferredSensitive(draft, verdict), ...(credits ? [CREDITS_ITEM] : []), DECIDED_ITEM.id] })
    const ready = bar.usable
    return {
      draftId: draft._id, ready, meetsBar: bar.meetsBar, ...(!bar.meetsBar && bar.usable && { listing: { state: 'in_review_on_publish', words: 'You can publish it now and share it by link with your team. It is under the bar for the public catalog, so asking for the catalog sends it to review.', below: bar.below.map((item) => item.label) } }),
      items: checklist.map((item) => personItem(item, entry.script)), choices: choices.ok ? { authorName: choices.authorName, topic: choices.topic, tags: choices.tags, visibility: choices.visibility } : null,
    }
  }

  /** The public courses the caller published (any status), newest first: what list_my_courses answers. */
  async function mine(principal, { limit = 50 } = {}) {
    if (!principal?.userId) throw fail(401, 'unauthorized', 'Sign in, or start as a guest, to see your courses.')
    const rows = await items.find({ kind: 'course', origin: 'user', authorId: principal.userId }, { sort: { updatedAt: -1 }, limit: Math.max(1, Math.min(100, limit)) }).toArray()
    return {
      courses: rows.map((item) => ({
        itemId: item._id, slug: item.slug, title: item.title, url: url(item), status: item.status, reviewStatus: item.reviewStatus || null,
        version: item.publishedVersion || null, publishedAt: item.publishedAt ? new Date(item.publishedAt).toISOString() : null,
        draftId: item.provenance?.draftId || null, course: publicCourseShape(item),
      })),
    }
  }

  /** One of the caller's own public courses by id or slug, still up (published or hidden), or 404/403. */
  async function ownCourse(principal, itemId) {
    const item = await items.findOne({ $or: [{ _id: itemId }, { slug: String(itemId || '').toLowerCase() }] })
    if (!isPublicCourse(item) || item.status === 'unpublished') throw fail(404, 'not_found', 'There is no such course of yours.')
    if (!principal?.userId || item.authorId !== principal.userId) throw fail(403, 'author_required', 'Only its author can do this.')
    return item
  }

  /**
   * What courses.view (show_course) reads of a published course: the course, and which slates and tour it was published
   * as (the version's compiled record). A course on the catalog or unlisted (anyone with its link opens it), a built-in
   * library course, or the person's own course while it is being checked; never one taken down. → { itemId, slug,
   * title, summary, url, quickRunUrl (or null), version, compiled: { root, presentationId, slates: { [key]: { slateId, shareId, up } } } }
   */
  async function viewSource(principal, { itemId } = {}) {
    const ref = String(itemId || '')
    const item = ref ? await items.findOne({ kind: 'course', $or: [{ _id: ref }, { slug: ref.toLowerCase() }] }) : null
    const course = item && (isPublicCourse(item) || item.origin === 'builtin') && item.status !== 'unpublished' ? item : null
    const mine = Boolean(course && principal?.userId && course.authorId === principal.userId)
    if (!course || (course.status !== 'published' && !mine)) throw fail(404, 'not_found', 'There is no such published course.')
    const version = course.publishedVersion ? await versions.findOne({ itemId: course._id, n: course.publishedVersion }) : null
    if (!version?.compiled?.slates || !version.compiled.presentationId) throw fail(409, 'not_on_slates', 'This course has no slates to show yet. Open its page instead.', { url: url(course) })
    // its quick run (about 10 minutes), when the published script marks one: the link show_course hands the person first
    const script = version.content?.script
    const quickRunUrl = Array.isArray(script?.steps) && offersQuick(script) ? `${appOrigin().replace(/\/$/, '')}${quickRunPath(course.slug)}` : null
    return {
      itemId: course._id, slug: course.slug, title: course.title, summary: course.summary || null, url: url(course), quickRunUrl, version: version.n,
      compiled: structuredClone(version.compiled),
    }
  }

  return { publish, setVisibility, check, mine, ownCourse, viewSource }
}

/**
 * deps.publicCourses.view for courses.view (show_course): a published course (viewSource), its tour's stops as its
 * presentation keeps them, and its slates read when drawn, each as a reader of the library is given it
 * (library/content-for-reader.mjs). slates and presentations are the collections (findOne).
 */
export function publishedCourseView({ viewSource, slates, presentations }) {
  return async function view(principal, input) {
    const course = await viewSource(principal, input)
    const deck = await presentations.findOne({ _id: course.compiled.presentationId }, { projection: { deck: 1 } })
    const shareIdOf = (key) => course.compiled.slates?.[key]?.shareId || null
    return {
      ...course,
      steps: deck?.deck?.steps || [],
      slate: async (key) => {
        const shareId = shareIdOf(key)
        const slate = shareId ? await slates.findOne({ shareId }) : null
        return slate && contentForReader({ slate }).slate
      },
    }
  }
}

/**
 * A sensitive kind (medical, legal, financial) only the final text's words suggest, that the build's own policy did not
 * mark: the builder never opened the course with its disclaimer, so the disclaimer and reputable-sources items it fails
 * keep it out of the catalog (a reviewer looks) rather than from its author's team (a TEST walk, 2026-12-05: a post on a
 * company's valuation read as financial at publish and was refused after every check in the builder had passed).
 * → the item ids publish treats as the catalog's bar for this course
 */
export function inferredSensitive(draft, verdict) {
  const own = draft?.policy?.sensitive || []
  const inferred = (verdict?.sensitive || []).filter((kind) => !own.includes(kind))
  return inferred.length ? ['disclaimer', 'reputable'] : []
}

/**
 * Where a publish leaves the course with the public catalog (the bar is a listing gate: course-quality.mjs qualityBar).
 *   bar       qualityBar(courseQuality(...)); asked: the visibility the author chose ('public' asks for the catalog)
 *   existing  the published item, if any; input: what publish was sent (visibility given or not); changed: a new version
 * → { visibility, catalog: { state, requestedAt?, notes?, rubric? }, notes, decided (the author chose now, or the bar moved) }
 */
export function listingOf({ bar, asked, rubric = null, existing = null, input = {}, changed = true, allowed = false, now = new Date() }) {
  const notes = catalogNotes(bar, rubric)
  const chose = input.visibility !== undefined || !existing
  const wasListed = existing?.course?.catalog?.state === 'listed' || (existing && !existing.course?.catalog && (existing.course?.visibility || 'public') === 'public')
  const wants = chose ? asked : wasListed || existing?.course?.catalog?.state === 'in_review' ? 'public' : 'unlisted'
  // set to link only by an administrator: they are asked before the catalog lists it, however good it is now, and that they said so is kept
  const kept = keptLinkOnly(existing?.course?.catalog)
  const by = kept ? { decidedAt: existing.course.catalog.decidedAt ?? null, decidedBy: existing.course.catalog.decidedBy } : {}
  if (wants !== 'public') return { visibility: 'unlisted', catalog: { state: 'link_only', ...by }, notes, decided: chose }
  // listed by an administrator although it is very like one taken out: that is kept for as long as it is
  const yes = allowed && existing?.course?.catalog ? { near: true, decidedAt: existing.course.catalog.decidedAt ?? null, decidedBy: existing.course.catalog.decidedBy } : {}
  const gone = !allowed && existing?.course?.catalog?.near === true
  if (bar.meetsBar && !kept) return { visibility: 'public', catalog: { state: 'listed', ...yes }, notes, decided: chose || !wasListed || gone }
  // a reviewer listed it and the course is the same: their listing stands (publishing it again unchanged never de-lists it)
  if (!changed && existing?.course?.catalog?.state === 'listed' && existing.course.catalog.decidedBy) return { visibility: 'public', catalog: { ...existing.course.catalog }, notes, decided: false }
  // under the bar: link only, in review for the catalog (a reviewer's listing stands until the course changes)
  return { visibility: 'unlisted', catalog: { state: 'in_review', requestedAt: now, notes, ...(bar.below?.some((item) => item.id === DECIDED_ITEM.id) && { near: true }), ...by, ...(rubric?.scores && { rubric: { scores: { ...rubric.scores }, mean: rubric.mean ?? null } }) }, notes, decided: true }
}

/** The bar's notes a reviewer reads: each item under the bar, and the quality review's own findings. */
export function catalogNotes(bar, rubric = null) {
  const items = (bar?.below || []).map((item) => `${item.label}${item.detail ? `: ${item.detail}` : ''}`.slice(0, 300))
  const low = rubric?.scores ? RUBRIC_KEYS.filter((key) => Number(rubric.scores[key]) < QUALITY_LIMITS.rubricMin) : []
  const findings = (Array.isArray(rubric?.findings) ? rubric.findings : []).map((f) => String(f?.text || '').slice(0, 300)).filter(Boolean)
  return [...items, ...(low.length ? [`Lowest in the quality review: ${low.join(', ')}.`] : []), ...findings].slice(0, 12)
}
/**
 * The teach-before-test item (course-quality.mjs teachItem) on the slates the entry compiles to: outside the catalog's
 * bar, so a course that asks before it teaches is not published at all until it is fixed (teachRefusal).
 * null when the entry does not compile (publish refuses that on its own).
 */
function teachingOf(entry, slug) {
  try {
    return teachItem(compiledCourse({ ...entry, slug: slug || 'draft' }), { script: entry.script, path: entry.steps || [] })
  } catch {
    return null
  }
}

/**
 * Why a course that asks before it teaches is not published, and what to do (the item's own fixHint and detail): the
 * draft is kept, the builder's suggested change or a revise of the section it names fixes it, then publish again. With
 * the course's script, each screen is named as the builder's checklist names it (public-builder.mjs detailForPerson:
 * the prediction "Your guess"), never by its step id (r7 TEST walk 2026-12-14: the refusal said 'overviewc3-1').
 */
export function teachRefusal(item, script = null) {
  const detail = script ? detailForPerson(item.detail || '', script) : (item.detail || '')
  return `Not published yet: this course asks something before it teaches it. ${item.fixHint || ''} ${detail} Your draft is saved. Make the builder's suggested change, or revise the section it names, then publish again.`.replace(/\s+/g, ' ').trim()
}

/**
 * A check item as the person reads it too (check_course_build; r10 TEST walk 2026-12-14: its details said "No hint:
 * s3r1-3, s3r1-5." and 'overviewc1-1'): said is the detail with each screen named by its own words, as the builder's
 * checklist says it (public-builder.mjs detailForPerson); detail keeps the step ids the fixes find the steps by.
 */
export function personItem(item, script) {
  return item?.detail ? { ...item, said: detailForPerson(item.detail, script) } : item
}

/** A course-format problem's message as an item's label: each screen named by its words, never by its step id. */
export function personLabel(message, script) {
  const said = detailForPerson(String(message || ''), script).replace(/^[\s:;,.-]+/, '')
  return said ? said.charAt(0).toUpperCase() + said.slice(1) : String(message || '')
}

const catalogNote = (notes) => `Asked for the public catalog while under the quality bar. ${notes.slice(0, 4).join(' ')}`.slice(0, 600)

/** What the author is told about the catalog after a publish or a visibility change. */
export function listingAnswer(item) {
  const course = item?.course || {}
  const state = course.catalog?.state || ((course.visibility || 'public') === 'unlisted' ? 'link_only' : 'listed')
  return { state, words: courseLooksFirstWords(course) || CATALOG_WORDS[state] || CATALOG_WORDS.link_only }
}

// A fix in plain words for a course-format problem (course-script.mjs validateScript, the builder's finalScript)
function problemHint(problem) {
  const code = String(problem?.code || '')
  if (code.startsWith('cite')) return 'Point the question at one of the course\'s confirmed sources (its citeIds), or revise the section.'
  if (code === 'slates' || code === 'compile') return 'Revise the section the problem names, or discard it.'
  if (code === 'policy') return 'Revise or discard the section with the words the content rules refuse.'
  if (code.startsWith('badge') || code === 'title') return 'Name the course and its badge in your own words.'
  return 'Revise the section the problem names in plain words, or discard it.'
}
