// The Meteor side of custom shapes: the two stores, the model request for the AI feature
// `shape` (its model chosen in Admin → AI control, never named here), the meter, and the methods
// the canvas calls.
// Agents reach the same service through the actions (server/actions/shapes.mjs, deps.shapes).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import OAuth from 'oauth'
import req from '../methods/ai/req'
import { currentAIAction, onceGiven, requestSpent, requestSpentUp, runAIAction, stoppedAtCeiling } from '../metering/context.mjs'
import { actionCeilingMicros, actionEstimateMicros, aiCostMicros, isPriced } from '../metering/prices.mjs'
import { resolveRequestConnection } from '../methods/ai/ai-settings'
import { GENERATION_TTL_MS, SHAPE_FEATURE, ShapeProblem } from './shape-core.mjs'
import { createShapeService } from './shape-service.mjs'
import { agentIconsRefusal, outsideSearchRefusal } from '../classroom/outside-search-meteor.js'
import { ownsTeam } from '../common/team-person'
import { requireNamedTeam } from '../teams/named-team-meteor'
import { drawingTokens, holdToSize, triesAllowed } from './drawing-core.mjs'
import { createIconSearch } from './icon-search.mjs'
import { createNounProjectHttp } from './noun-project-http.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { shapesRemoval } from './removal.mjs'
import { DRAWINGS_OFF, drawingsHere, publishedDesign } from '../../imports/api/common/design/parts.mjs'

// The page and the server read one answer (design/flag.mjs, parts.mjs). Set on the public settings Meteor holds, never on a copy:
// browsers are sent that one object, so a copy would keep this answer, and every later module's, on the server.
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.design = publishedDesign(process.env, Meteor.settings)

export const Shapes = new Mongo.Collection('shapes')
export const ShapeGenerations = new Mongo.Collection('shapeGenerations')
// Each person's places in the last hour (drawing-places.mjs), gone two hours after the last one was taken.
export const DrawingPlaces = new Mongo.Collection('drawingPlaces')
addRemovalHooks(shapesRemoval({ shapes: Shapes.rawCollection(), generations: ShapeGenerations.rawCollection(), places: DrawingPlaces.rawCollection() }))

Meteor.startup(async () => {
  try {
    const shapes = Shapes.rawCollection()
    await shapes.createIndex({ ownerId: 1, usedAt: -1 })
    await shapes.createIndex({ teamId: 1, visibility: 1, usedAt: -1 })
    await shapes.createIndex({ ownerId: 1, d: 1 })
    const generations = ShapeGenerations.rawCollection()
    await generations.createIndex({ key: 1, createdAt: -1 })
    await generations.createIndex({ 'candidates.candidateId': 1 })
    await generations.createIndex({ userId: 1, createdAt: -1 })
    // Generated candidates are kept 30 days (a repeat of the same description is free meanwhile,
    // and its candidates can still be applied).
    await generations.createIndex({ createdAt: 1 }, { expireAfterSeconds: GENERATION_TTL_MS / 1000 })
  } catch (error) {
    console.error('[shapes] could not create indexes', error.message)
  }
})

// The model that will serve this person (the cache key only: a new choice draws anew).
async function modelFor(principal) {
  const chosen = await resolveRequestConnection({ feature: SHAPE_FEATURE, request: { tools: true }, userId: principal.userId }).catch(() => null)
  // turned off by an administrator: no cached drawing either (req.js answers with their message)
  if (chosen?.disabled) return 'disabled'
  if (chosen?.connection) return `${chosen.ref || 'connection'}:${chosen.connection.model || ''}`
  return 'none'
}

// The Noun Project's icon search (settings.nounProject: key and secret; apiOrigin only to point it
// at another address, such as a test double). Requests are signed with OAuth 1.0a, as its API asks
// (server/shapes/noun-project-http.mjs, tested against a stand-in server in noun-project.test.mjs).
const noun = Meteor.settings.nounProject || {}
const nounHttp = createNounProjectHttp({ key: noun.key, secret: noun.secret, apiOrigin: noun.apiOrigin, OAuth })
export const iconSearch = createIconSearch(nounHttp)

// The meter's own price for a million tokens out, the way it will be charged: an administrator's price included.
const tokensFor = (served) => drawingTokens(aiCostMicros({ ...served, usage: { outputTokens: 1e6 } }).costMicros / 1e6, actionCeilingMicros(SHAPE_FEATURE))

export const shapeService = createShapeService({
  outsideRefusal: outsideSearchRefusal,
  unaskedRefusal: agentIconsRefusal,
  icons: iconSearch,
  shapes: Shapes.rawCollection(),
  generations: ShapeGenerations.rawCollection(),
  places: DrawingPlaces.rawCollection(),
  onceGiven,
  newId: () => Random.id(),
  model: modelFor,
  // One tool call, named where the connection takes a named choice; a connection on toolChoice
  // auto (a provider that refuses named and required) may answer in text, so a text answer comes
  // back as it is (allowPlainText) for readCandidates to find the JSON in, instead of req.js's
  // strict-JSON retries. The chosen connection never falls back (req.js). The person is named
  // explicitly: agents, exec and HTTP calls run outside any Meteor method.
  // An answer's cap, a drawing's or an outline's, is worked out from the price of the model that answers (drawingTokens)
  // and holds on every connection.
  request: (options, principal) =>
    req({ feature: SHAPE_FEATURE, ...options, allowPlainText: true, userId: principal?.userId, maxTokensFor: tokensFor }),
  // unchecked model text leaves only a test site whose settings say so (drawing-core.mjs)
  allowTries: triesAllowed(Meteor.settings),
  // what one try used, answered with tries only: the provider's token counts and the meter's price for them
  spent: ({ usage, model, provider, chosen } = {}) => ({
    model: model ?? null, inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null, reasoningTokens: usage?.reasoningTokens ?? null,
    costMicros: usage ? aiCostMicros({ model, usage, connection: chosen ?? null, provider }).costMicros : null, priced: isPriced(model),
  }),
  requestSpent,
  spentUp: requestSpentUp,
  stoppedAtCeiling,
  // A drawing comes whole or not at all: one that failed gives the free agent request back (context.mjs allOrNothing).
  async runDrawing(fn, principal) {
    const running = currentAIAction()
    const inside = Boolean(running && !running.finished)
    // One request, one drawing: a second one inside it is never paid for, whoever asks.
    if (inside && running.drew) throw new ShapeProblem('one_drawing', 'One request draws one picture. Ask again for another.', 409)
    if (inside) running.drew = true
    // Drawn as part of a chat turn, by a model someone else pays for than the chat's (an own key for one of the two).
    const own = inside && Boolean((await resolveRequestConnection({ feature: SHAPE_FEATURE, request: {}, userId: principal.userId }).catch(() => null))?.own)
    return runAIAction({ feature: SHAPE_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros('shape'), userId: principal.userId, allOrNothing: true,
      ...(inside && own !== (running.route === 'byok') && { apart: true }) }, fn)
  },
  run: (fn, principal) => runAIAction({ feature: SHAPE_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros('shape'), userId: principal.userId, allOrNothing: true }, fn),
})

async function principalOf(refusal = 'Sign in to draw shapes with the agent.') {
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) throw new Meteor.Error('sign_in', refusal)
  return { userId: user._id, teamId: user.orgId ?? null, teamAdmin: Boolean(user.orgId && (await ownsTeam(user._id, user.orgId))), isAnonymous: false }
}

// Who keeps a shape. Shared with the team, it is for the one the page shows (teams/named-team.mjs).
async function keeperOf({ visibility, teamId }) {
  const who = await principalOf()
  if (visibility === 'team') requireNamedTeam(who.teamId, teamId, { here: true })
  return who
}

// A refusal the person reads as it is; anything else is said plainly.
function asMeteorError(error) {
  if (error instanceof Meteor.Error) return error
  if (error instanceof ShapeProblem) return new Meteor.Error(error.code, error.message)
  if (error?.error && error?.reason) return error
  console.error('[shapes]', error?.message)
  return new Meteor.Error('shape_unavailable', 'Could not draw that shape. Try describing it more simply.')
}

const call = (fn) => async function shapeMethod(...args) {
  this.unblock?.()
  try {
    return await fn(...args)
  } catch (error) {
    throw asMeteorError(error)
  }
}

Meteor.methods({
  'shapes.generate': call(async (input) => {
    check(input, { describe: String, count: Match.Maybe(Match.Integer), fresh: Match.Maybe(Boolean) })
    holdToSize(input, { outline: true })
    // The hourly limit is the service's, the same for every surface.
    return shapeService.generate(await principalOf(), input)
  }),
  // Full-color drawings from a description, or a drawing changed in words (drawing-core.mjs): the same allowance and
  // hourly limit as shapes.generate. change is the drawing's own markup, checked by the service like any answer. Refused
  // before anything is read where it is off (design/parts.mjs).
  'shapes.draw': call(async (input) => {
    if (!drawingsHere()) throw new Meteor.Error('not_available', DRAWINGS_OFF)
    check(input, {
      describe: String, fresh: Match.Maybe(Boolean), look: Match.Maybe(String),
      colors: Match.Maybe([String]), change: Match.Maybe(String), take: Match.Maybe(Match.Integer),
    })
    holdToSize(input)
    if ((input.colors?.length ?? 0) > 8 || (input.look?.length ?? 0) > 80) throw new Meteor.Error('invalid_request', 'Choose up to 8 colors and a short look.')
    return shapeService.draw(await principalOf('Sign in to describe a drawing.'), input)
  }),
  'shapes.list': call(async (input = {}) => {
    check(input, { q: Match.Maybe(String), scope: Match.Maybe(Match.OneOf('mine', 'team', 'all')), limit: Match.Maybe(Match.Integer) })
    return shapeService.library.list(await principalOf(), input)
  }),
  // An icon picked from the search is kept as "imported", with its credit.
  'shapes.save': call(async (input) => {
    check(input, {
      name: String,
      d: String,
      fillRule: Match.Maybe(Match.OneOf('nonzero', 'evenodd')),
      describe: Match.Maybe(String),
      visibility: Match.Maybe(Match.OneOf('private', 'team')),
      teamId: Match.Maybe(String),
      source: Match.Maybe(Match.OneOf('generated', 'imported')),
      credit: Match.Maybe({ text: String, url: Match.Maybe(String) }),
    })
    const source = input.source === 'imported' ? 'imported' : 'generated'
    return shapeService.library.save(await keeperOf(input), { ...input, source, credit: source === 'imported' ? input.credit : undefined })
  }),
  // The Noun Project's icons for some words, each one checked outline. Any account may search,
  // a guest's anonymous one included (keeping a shape needs a full account); a caller with no
  // account at all may not. A student, and a guest on a class's slate, get the built-in icons only.
  'shapes.searchIcons': call(async (input) => {
    check(input, { q: String, limit: Match.Maybe(Match.Integer), page: Match.Maybe(Match.Integer), shareId: Match.Maybe(Match.OneOf(String, null)) })
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign_in', 'Sign in to search icons.')
    return shapeService.icons.search({ userId: user._id, teamId: user.orgId ?? null, isAnonymous: Boolean(user.isAnonymous) }, input)
  }),
  'shapes.update': call(async (input) => {
    check(input, { id: String, name: Match.Maybe(String), visibility: Match.Maybe(Match.OneOf('private', 'team')), teamId: Match.Maybe(String) })
    return shapeService.library.update(await keeperOf(input), input.id, input)
  }),
  'shapes.remove': call(async (input) => {
    check(input, { id: String })
    return shapeService.library.remove(await principalOf(), input.id)
  }),
  'shapes.used': call(async (input) => {
    check(input, { id: String, count: Match.Maybe(Match.Integer) })
    await shapeService.library.used(await principalOf(), input.id, Math.max(1, Math.min(200, input.count || 1)))
    return true
  }),
})

// A search is one Noun Project API call: 20 a minute for each connection (and, in icon-search.mjs,
// 30 API calls a minute for each account, whichever way it searches).
DDPRateLimiter.addRule({ type: 'method', name: 'shapes.searchIcons', connectionId: () => true }, 20, 60000)
