// The public course builder on this server (server/learn/public-builder.mjs): its drafts (courseDrafts, gone 30 days
// after they start), the build ledger (public-caps-meteor.js), the model calls on the learn surface (AI control picks
// the model; feature course-public-build), the research call with the provider's own web search
// (agent-reach/plain-chat.mjs), the source checker (source-verify.mjs) and the library's smart components.
// The actions every surface calls: server/actions/learn-public-build.mjs (deps.publicCourseBuilder, mount.js).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { LibraryItems, LibraryVersions } from '../../imports/api/common/models'
import { plainBoardExtras } from '../../imports/api/common/learn/course-script.mjs'
import req from '../methods/ai/req'
import { guardedFetch, resolveRequestConnection } from '../methods/ai/ai-settings'
import { protocolOf } from '../methods/ai/connection-request.mjs'
import { chargeProviderCall } from '../metering/context.mjs'
import { plainChat } from '../agent-reach/plain-chat.mjs'
import { searchModeOf } from '../agent-reach/sov-core.mjs'
import { problem } from '../actions/errors.mjs'
import { callerAddress } from '../metering/meteor'
import { publicCourseCaps } from './public-caps-meteor'
import { createSourceVerifier, safeFetchUrl, videoPublishersFrom } from './source-verify.mjs'
import { checkComponentRefs } from './course-components.mjs'
import { createPublicCourseBuilder, PUBLIC_FEATURE } from './public-builder.mjs'

export const CourseDrafts = new Mongo.Collection('courseDrafts')

// Tokens as the meter reads them (req.js passes the same shape): Anthropic's and OpenAI's usage, either spelling.
const usageOf = (usage) => {
  if (!usage) return null
  const inputTokens = usage.input_tokens ?? usage.prompt_tokens ?? 0
  const outputTokens = usage.output_tokens ?? usage.completion_tokens ?? 0
  return inputTokens || outputTokens ? { inputTokens, outputTokens, totalTokens: usage.total_tokens ?? inputTokens + outputTokens } : null
}

// The research: one call to the learn surface's model with its provider's web search where it has one (OpenAI's
// Responses API, Anthropic's web search tool, OpenRouter's web plugin); a provider without one answers from what the
// model knows, and the source checker drops whatever it made up. Charged on the build's meter like any other call.
async function search({ system, user, maxUses }, principal) {
  const chosen = await resolveRequestConnection({ feature: PUBLIC_FEATURE, userId: principal?.userId, forRequest: true })
  if (chosen?.disabled || chosen?.gap || chosen?.error || !chosen?.connection) throw problem(503, 'agent_unavailable', chosen?.message || 'The agent cannot research a course on this server just now.')
  const connection = chosen.connection
  const mode = searchModeOf({ baseUrl: connection.baseUrl, protocol: protocolOf(connection) })
  const answer = await plainChat({
    connection, system, user, fetchImpl: guardedFetch(chosen.rules), maxTokens: 6000, timeoutMs: 150_000,
    search: mode === 'native' ? null : mode, maxUses,
  }).catch((error) => { throw problem(502, 'agent_unavailable', `The research did not finish: ${String(error?.message || 'the model did not answer').slice(0, 160)}`) })
  if (!chosen.own) {
    const usage = usageOf(answer.usage)
    await chargeProviderCall({ ref: `course_research_${Random.id()}`, provider: chosen.provider || connection.type, model: connection.model, usage, connection: chosen.ref ?? null })
  }
  return { text: answer.text }
}

// The library's published smart components a course may point to: plain boards of lanes and cards only (the player
// draws those), with their lanes so the agent can pick one that fits.
const raw = (collection) => collection.rawCollection()
async function listComponents() {
  const items = await raw(LibraryItems).find({ kind: 'component', status: 'published', publishedVersion: { $gte: 1 } }, { projection: { slug: 1, title: 1, summary: 1, category: 1, publishedVersion: 1 }, limit: 60 }).toArray()
  const out = []
  for (const item of items) {
    const version = await raw(LibraryVersions).findOne({ itemId: item._id, n: item.publishedVersion }, { projection: { 'content.kind': 1, 'content.workshop': 1 } })
    const board = version?.content?.kind === 'component' ? version.content.workshop : null
    if (!board || plainBoardExtras(board).length) continue
    out.push({ slug: item.slug, version: item.publishedVersion, title: item.title || item.slug, category: item.category || '', summary: String(item.summary || '').slice(0, 200), lanes: (board.lanes || []).map((lane) => String(lane.label || '')).slice(0, 5) })
  }
  return out
}

const verifierFor = () => createSourceVerifier({ fetchUrl: safeFetchUrl(), videoPublishers: videoPublishersFrom(Meteor.settings) })

export const publicCourseBuilder = createPublicCourseBuilder({
  drafts: CourseDrafts.rawCollection(),
  async caller(principal) {
    if (!principal?.userId) return null
    if (principal.kind === 'guest') return { userId: principal.userId, guest: true }
    const user = await Meteor.users.findOneAsync(principal.userId, { fields: { isAnonymous: 1 } })
    return user ? { userId: user._id, guest: Boolean(user.isAnonymous) } : null
  },
  caps: publicCourseCaps,
  request: (options, principal) => req({ feature: PUBLIC_FEATURE, ...options, allowPlainText: true, userId: principal?.userId, maxTokens: 16000 }),
  search,
  // a fresh checker per build step: its page cache lives for that step only
  verifier: { verifySources: (candidates) => verifierFor().verifySources(candidates) },
  components: {
    list: listComponents,
    check: (script) => checkComponentRefs({ items: raw(LibraryItems), versions: raw(LibraryVersions) }, script),
  },
  // a site the author named: read the way the start conversation reads one (its home page and a few pages; the
  // person's and the network's reads a day count, settings.start.siteReader)
  async readSource(url, principal) {
    const { siteReader } = await import('../start/meteor')
    const read = await siteReader.read(new URL(url).hostname, { userId: principal.userId, guest: principal.kind === 'guest', address: principal.address || callerAddress() })
    return { ok: Boolean(read?.ok), text: read?.text || '', address: read?.host ? `https://${read.host}/` : '', reason: read?.reason || null }
  },
  newId: () => Random.id(),
  now: () => new Date(),
})

/** A guest signs up as another account (methods/guest-handover.js through learn.claimGuest): their builds move with them. */
export async function claimGuestDrafts(guestId, userId) {
  if (!guestId || !userId || guestId === userId) return 0
  const out = await CourseDrafts.rawCollection().updateMany({ userId: guestId }, { $set: { userId, guest: false } })
  return out.modifiedCount || 0
}

const indexed = (promise) => promise.catch((error) => console.error('[learn] course drafts index', error?.message)) // eslint-disable-line no-console
// a person's drafts, newest first; a draft goes 30 days after it started
indexed(CourseDrafts.rawCollection().createIndex({ userId: 1, createdAt: -1 }))
indexed(CourseDrafts.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
