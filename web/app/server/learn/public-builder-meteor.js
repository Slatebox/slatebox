// The public course builder on this server (server/learn/public-builder.mjs): its drafts (courseDrafts, gone 30 days
// after they start), the build ledger (public-caps-meteor.js), the model calls on the learn surface (AI control picks
// the model; feature course-public-build), the research call with the provider's own web search
// (agent-reach/plain-chat.mjs) and the source checker (source-verify.mjs). Every piece of feedback in the course is a
// native smart component the course compiler draws (compileCourse), so no library component is listed here.
// The actions every surface calls: server/actions/learn-public-build.mjs (deps.publicCourseBuilder, mount.js).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { WebApp } from 'meteor/webapp'
import { Random } from 'meteor/random'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import req from '../methods/ai/req'
import { guardedFetch, resolveRequestConnection } from '../methods/ai/ai-settings'
import { protocolOf } from '../methods/ai/connection-request.mjs'
import { chargeProviderCall } from '../metering/context.mjs'
import { plainChat } from '../agent-reach/plain-chat.mjs'
import { searchModeOf } from '../agent-reach/sov-core.mjs'
import { problem } from '../actions/errors.mjs'
import { callerAddress } from '../metering/meteor'
import { publicCourseCaps } from './public-caps-meteor'
import { serverOrigin } from './slate-source.mjs'
import { createSourceVerifier, safeFetchUrl, videoPublishersFrom } from './source-verify.mjs'
import { courseDraftReady } from '../growth/meteor'
import { RESEARCH_MAX_TOKENS, createPublicCourseBuilder, PUBLIC_FEATURE, providerFailureWords, researchUsageOf, searchPlanOf } from './public-builder.mjs'
import { coursePublisher } from './meteor'
import { createResourceReader } from './resource-reader.mjs'
import { hostedSourcePage } from './resource-course.mjs'
import { AIAudit, LibraryItems } from '../../imports/api/common/models'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

export const CourseDrafts = new Mongo.Collection('courseDrafts')
// courses from the person's own resources (owner 2026-12-05): what they shared, read and kept 30 days (resource-reader.mjs)
export const CourseResources = new Mongo.Collection('courseResources')
// settings.public.baseUrl, else Meteor's own address (a self-hosted server without one: slate-source.mjs serverOrigin)
const origin = () => serverOrigin({ baseUrl: Meteor.settings.public?.baseUrl, absoluteUrl: Meteor.absoluteUrl() })
/** The Slatebox page a resource with no public address of its own (pasted text, a file, a slate) is cited at. */
export const hostedSourceUrl = (resourceId) => `${origin()}/courses/sources/${resourceId}`

// The research: one call to the learn surface's model with its provider's web search where it has one (OpenAI's and
// Meta's Responses APIs, Anthropic's web search tool, OpenRouter's web plugin); a provider without one answers from what the
// model knows, and the source checker drops whatever it made up. The answer says which (webSearch), so a build that
// confirms too few sources without a web search says this server's agent can't search the web, not that the topic is
// thin. Charged on the build's meter like any other call.
async function search({ system, user, maxUses }, principal) {
  const chosen = await resolveRequestConnection({ feature: PUBLIC_FEATURE, userId: principal?.userId, forRequest: true })
  if (chosen?.disabled || chosen?.gap || chosen?.error || !chosen?.connection) throw problem(503, 'agent_unavailable', chosen?.message || 'The agent cannot research a course on this server just now.')
  const connection = chosen.connection
  const plan = searchPlanOf(searchModeOf({ baseUrl: connection.baseUrl, protocol: protocolOf(connection) }))
  // the learn binding's reasoning effort (AI control; medium on TEST and PROD): at a reasoning model's default effort the
  // research thought past its token budget and answered no list (v2.10.6)
  const reasoningEffort = connection.reasoningEffort || null
  const started = Date.now()
  const answer = await plainChat({
    connection, system, user, fetchImpl: guardedFetch(chosen.rules), maxTokens: RESEARCH_MAX_TOKENS, timeoutMs: 240_000,
    search: plan.search, maxUses, reasoningEffort,
  }).catch((error) => {
    // the provider's own answer stays in the log (plainChat took its key out); the person reads plain words
    console.warn(`[course-research] model call failed: ${String(error?.message || error).slice(0, 200)}`) // eslint-disable-line no-console
    throw problem(502, 'agent_unavailable', providerFailureWords(error))
  })
  const usage = researchUsageOf(answer) // its tokens and its web searches
  const reasoningTokens = answer?.usage?.output_tokens_details?.reasoning_tokens ?? answer?.usage?.completion_tokens_details?.reasoning_tokens ?? null
  // one line per research call: a reply cut off at the token limit (incomplete) or with no text is visible in the logs
  console.log(`[course-research] model=${connection.model} effort=${reasoningEffort || 'default'} ms=${Date.now() - started} incomplete=${Boolean(answer?.incomplete)} chars=${String(answer?.text ?? '').length} in=${usage?.inputTokens ?? 0} out=${usage?.outputTokens ?? 0} reasoning=${reasoningTokens ?? 'n/a'} searches=${answer?.searches ?? 0}`) // eslint-disable-line no-console
  if (!chosen.own) {
    await chargeProviderCall({ ref: `course_research_${Random.id()}`, provider: chosen.provider || connection.type, model: connection.model, usage, connection: chosen.ref ?? null })
  }
  return { text: answer.text, webSearch: plan.webSearch, incomplete: Boolean(answer?.incomplete), usage: usage ? { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, ...(reasoningTokens != null && { reasoningTokens }), ...(usage.webSearches && { webSearches: usage.webSearches }) } : null }
}

const verifierFor = () => createSourceVerifier({ fetchUrl: safeFetchUrl(), videoPublishers: videoPublishersFrom(Meteor.settings) })

export const publicCourseBuilder = createPublicCourseBuilder({
  onReady: courseDraftReady,
  drafts: CourseDrafts.rawCollection(),
  async caller(principal) {
    if (!principal?.userId) return null
    if (principal.kind === 'guest') return { userId: principal.userId, guest: true }
    const user = await Meteor.users.findOneAsync(principal.userId, { fields: { isAnonymous: 1, 'classroom.student': 1 } })
    return user ? { userId: user._id, guest: Boolean(user.isAnonymous), student: isStudentAccount(user) } : null
  },
  caps: publicCourseCaps,
  // a call the model spells out as text (Muse Ember now and then writes draft_course_script in its own markup instead of
  // tool_calls) is read as the call (textToolCalls); the draft's own cap (DRAFT_MAX_TOKENS: a reasoning model thinks
  // through a whole course first) or 16000
  request: (options, principal) => req({ feature: PUBLIC_FEATURE, ...options, allowPlainText: true, textToolCalls: true, userId: principal?.userId, maxTokens: options.maxTokens || 16000 }),
  search,
  // a fresh checker per build step: its page cache lives for that step only
  verifier: { verifySources: (candidates) => verifierFor().verifySources(candidates) },
  // a site the author named: read the way the start conversation reads one (its home page and a few pages; the
  // person's and the network's reads a day count, settings.start.siteReader)
  async readSource(url, principal) {
    const { siteReader } = await import('../start/meteor')
    const read = await siteReader.read(new URL(url).hostname, { userId: principal.userId, guest: principal.kind === 'guest', address: principal.address || callerAddress() })
    return { ok: Boolean(read?.ok), text: read?.text || '', address: read?.host ? `https://${read.host}/` : '', reason: read?.reason || null }
  },
  // an answer the build could not use (an empty draft, one the compiler refused) counted on its call's own aiAudit row,
  // as an answer that failed its check is (req.js: status invalid_response, the code as error) with what it held in
  // shape (draftShapeOf, the compiler's problems): never the agent's words or a key. The build's calls run one at a
  // time, so the person's latest answered course call since the ask is that call.
  async rejectCall({ userId, since, code, details }) {
    if (!userId) return
    const audit = AIAudit.rawCollection()
    const after = since ? new Date(since).getTime() : Date.now() - 10 * 60_000
    const row = await audit.findOne({ userId, feature: PUBLIC_FEATURE, status: 'success', created: { $gte: after } }, { sort: { created: -1 }, projection: { _id: 1 } })
    if (row) await audit.updateOne({ _id: row._id }, { $set: { status: 'invalid_response', error: String(code).slice(0, 60), rejected: details && typeof details === 'object' ? details : {} } }).catch(() => null)
  },
  // the preview's answers (tryAnswer), graded as learn.respond grades them
  grade: { read: readPlacements, quiz: gradeQuiz },
  newId: () => Random.id(),
  now: () => new Date(),
  // the preview as real private slates (courses.build.slates): the same slate publisher a published course uses
  slatePreview: { publish: (input) => coursePublisher.publish(input), removeSlates: (ids) => coursePublisher.removeSlates(ids) },
  appOrigin: origin,
  resources: {
    store: CourseResources.rawCollection(),
    reader: createResourceReader(),
    hostedUrl: hostedSourceUrl,
    // a slate the caller may open (the canvas's own rule), its notes and whether it is theirs
    async readSlate(principal, shareId) {
      if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(shareId)) return null
      // loaded on use: the canvas's access rule imports the action registry, which imports this file
      const { resolvePresentationSlate } = await import('../methods/creative-slates')
      const access = await resolvePresentationSlate(shareId, principal?.userId || null).catch(() => null)
      const slate = access?.slateBase
      if (!slate) return null
      const owner = slate.userId === principal?.userId
      const user = owner ? await Meteor.users.findOneAsync(principal.userId, { fields: { profile: 1 } }) : null
      const author = user ? shownName(user) : ''
      return { slateId: slate._id, title: slate.options?.name || slate.options?.title || 'My slate', nodes: slate.nodes || [], own: owner, author }
    },
  },
})

// The source page of a resource with no public address of its own: its opening as the person shared it, with its
// credit, read-only and never indexed (resource-course.mjs hostedSourcePage: never the whole text, and gone once no
// course that cites it is published). Its address is unguessable and appears only in the course that cites it.
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const handlers = WebApp.handlers || WebApp.connectHandlers
handlers.use('/courses/sources', async (request, res, next) => {
  const id = new URL(request.url, 'http://x').pathname.replace(/^\//, '').replace(/\/$/, '')
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || request.method !== 'GET') return next()
  const doc = await CourseResources.findOneAsync({ _id: id }, { fields: { kind: 1, title: 1, author: 1, text: 1, check: 1 } }).catch(() => null)
  const citing = doc && doc.kind !== 'url'
    ? await LibraryItems.rawCollection().find({ kind: 'course', 'course.basedOn.url': hostedSourceUrl(id) }, { projection: { status: 1 } }).toArray().catch(() => null)
    : []
  const page = citing ? hostedSourcePage(doc, { citedBy: citing.map((item) => item.status) }) : null
  if (!page) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' })
    return res.end('Not found')
  }
  const paragraphs = page.lines.map((line) => (line.startsWith('# ') ? `<h2>${escapeHtml(line.slice(2))}</h2>` : `<p>${escapeHtml(line)}</p>`)).join('\n')
  const credit = page.credit ? `<p><small>Written by ${escapeHtml(page.credit)}.</small></p>` : ''
  const more = page.more ? '<p><small>This page shows the opening of the material the course was built from.</small></p>' : ''
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'public, max-age=300', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" })
  return res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(page.title)}</title><style>body{font:17px/1.6 Georgia,serif;max-width:44rem;margin:2rem auto;padding:0 1rem;color:#1d1a16}small{color:#6b625a;font-family:system-ui,sans-serif}</style></head><body><small>A source of a Slatebox course, shared by its author.</small><h1>${escapeHtml(page.title)}</h1>${credit}${paragraphs}${more}</body></html>`)
})

/** A guest signs up as another account (methods/guest-handover.js through learn.claimGuest): their builds move with them. */
export async function claimGuestDrafts(guestId, userId) {
  if (!guestId || !userId || guestId === userId) return 0
  const out = await CourseDrafts.rawCollection().updateMany({ userId: guestId }, { $set: { userId, guest: false } })
  // and the resources those builds were made from
  await CourseResources.rawCollection().updateMany({ userId: guestId }, { $set: { userId } }).catch(() => null)
  return out.modifiedCount || 0
}

const indexed = (promise) => promise.catch((error) => console.error('[learn] course drafts index', error?.message)) // eslint-disable-line no-console
// a person's drafts, newest first; a draft goes 30 days after it started
indexed(CourseDrafts.rawCollection().createIndex({ userId: 1, createdAt: -1 }))
indexed(CourseDrafts.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
// a person's resources; one goes 30 days after it was read
indexed(CourseResources.rawCollection().createIndex({ userId: 1, readAt: -1 }))
indexed(CourseResources.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
// the courses that cite a source page (its page is gone once none of them is published)
indexed(LibraryItems.rawCollection().createIndex({ 'course.basedOn.url': 1 }, { sparse: true }))
