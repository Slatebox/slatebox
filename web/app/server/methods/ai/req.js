import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import fetch from 'node-fetch'
import { sdkChatRequest } from './sdk-chat.cjs'
import { localWorkshopRequest } from './workshop-provider.mjs'
import { AIAudit } from '../../../imports/api/common/models'
import { absorbedCapReached, aiRequestGate, chargeProviderCall, currentAIAction, raiseAction, stopWords } from '../../metering/context.mjs'
import { bytesOf, callMicros, capWithin } from '../../metering/call-budget.mjs'
import { stopSignal } from '../../common/stopped-ask.mjs'
import { callPrice } from '../../metering/prices.mjs'
import { resolveRequestConnection } from './ai-settings'
import { connectionFetch } from './endpoint-policy.mjs'
import { connectionRequest } from './connection-request.mjs'
import { answerShape, answersAsJson, flatForm, takesAnyOf } from './answer-mode.mjs'
import { carriesImages, featureTitle, surfaceFor } from './connections.mjs'
import { chosenShapeAbort } from './shape-abort.mjs'
import { auditRejection } from './rejection.mjs'
import { aiDeadlineMessage } from './ai-deadline.mjs'
import { answerCut, effortFor, lessEffort, unusableAnswer } from './effort.mjs'
import { shortQuestion } from './generation-response.mjs'
import { drawingIn } from './note-lists.mjs'
import { fallbackFits, forFallback, ownFallback, providerFailureKind } from './ai-fallback.mjs'
import utils from '../../../imports/api/common/utils'
import {
  AI_PROVIDERS,
  buildProviderBody,
  buildProviderTelemetry,
  isAllowedPlainTextResponse,
  isRetryableProviderFailure,
  keepsFallbackAfterShapeExhaustion,
  normalizeProviderResponse,
  normalizeProviderUsage,
  capSentOf,
  resolveAIRequestTimeout,
} from './provider.mjs'
import { CODE_LIMITS } from '../../ai-control/resolve.mjs'
import { agentPolicyRefusal, policyFeatureOf, POLICY_BLOCKED, promptWords, providerOfRoute, workshopRoute } from '../../agent-policy/hooks.mjs'
import { classroomRefusal } from '../../../imports/api/common/classroom.mjs'

// Every request has one route: the part's model in Admin → AI control, with its key from the
// backend, or a person's or team's own connection (Slatebox Cloud or self-hosted) with their key.
// No key is read from the settings file or the environment here.
const INFRA_RETRY_LIMIT = CODE_LIMITS.infraRetries
// Max invalid-JSON responses per provider chain before the chain degrades.
// The old bound was `errs > 5` + throw, and the throw landed in the
// infra-failure catch below, so one dead-format chain legally burned
// 6 primary + 6 fallback calls (live audit 2026-10-30 share …427121: 11
// invalid calls, zero recovery). Three shape failures = model won't fix it.
const SHAPE_RETRY_LIMIT = CODE_LIMITS.shapeRetries
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function recordProviderTelemetry({
  aiOpts,
  user,
  provider,
  model,
  status,
  duration = 0,
  responseStatus = null,
  usage,
  errCount = 0,
  error,
  invalidPayloadLength,
  absorb = null,
  capSent = null,
  rejected = null,
  stoppedAsk = false,
}) {
  const auditId = Random.id()
  const absorbs = Boolean(absorb) && mayHaveBilled(usage, responseStatus)
  try {
    await AIAudit.insertAsync({
      _id: auditId,
      aid: aiOpts?.aid,
      engine: model,
      ...buildProviderTelemetry({
        provider,
        model,
        feature: aiOpts?.feature,
        status,
        duration,
        responseStatus,
        usage,
        errCount,
        error,
        invalidPayloadLength,
        fallbackFromProvider: aiOpts?.fallbackFromProvider,
        fallbackReason: aiOpts?.fallbackReason,
      }),
      // which route served the call: the part, the provider (server:<provider>, or a person's own
      // connection) and the attempt (0 the part's model, 1 the default model after a failing service)
      surface: aiOpts?.surface ?? surfaceFor(aiOpts?.feature) ?? null,
      connection: aiOpts?.connectionRef ?? null,
      attempt: aiOpts?.chainIndex ?? 0,
      // which route this call was: the part's model ('primary'), its binding's fallback after a failure ('fallback'),
      // or its fallback started beside a slow first call ('hedge'); the default model's retry is attempt 1 without a role
      ...(aiOpts?.routeRole && { routeRole: aiOpts.routeRole }),
      // a failed attempt Slatebox paid for and did not charge (absorbFailedAttempt)
      ...(absorbs && { absorbed: true }),
      // the output cap this call was sent with and its key (max_tokens or max_completion_tokens), beside usage's
      // outputTokens and reasoningTokens: whether a cap held, and how much of it thinking took
      ...(capSent && { capSent }),
      // an answer a check refused: which check, and the start of the answer, masked (rejection.mjs)
      ...(rejected && { rejected }),
      ...(aiOpts?.modelId && { modelId: aiOpts.modelId }),
      ...(aiOpts?.promptVersions && { promptVersions: aiOpts.promptVersions }),
      levelOfDetail: aiOpts?.detailLevel,
      wordsPerNode: aiOpts?.wordsPerNode,
      userId: user?._id ?? null,
      orgId: user?.orgId,
      created: Date.now(),
      slateShareId: aiOpts?.shareId,
    })
  } catch (auditError) {
    console.warn('Unable to record AI provider telemetry', auditError.message)
  }
  // a failed attempt: whatever it cost is Slatebox's, recorded against this audit row, never charged
  if (absorb) return absorbs ? absorbFailedAttempt({ ref: auditId, aiOpts, provider, model, usage }) : { stop: false }
  // A call on the person's own connection is theirs to pay (recorded, never charged outside an own-key request).
  if (aiOpts?.unpaid && currentAIAction()?.route !== 'byok') return { stop: false }
  // Ended by Stop, so nobody knows what it used: as costly as such a call usually is. Its request makes nothing and is not
  // charged (metering/left-asks.mjs); under the ceilings of their day it counts like one that was answered.
  if (stoppedAsk) return chargeProviderCall({ ref: auditId, provider: aiOpts?.priceProvider ?? provider, model, usage: null, connection: aiOpts?.connectionRef ?? null })
  // A call of a request that keeps inside its hold (aiOpts.callMost, set below) whose provider does not say what it
  // used is charged what was allowed for it: its input as counted and its whole answer cap.
  if (aiOpts?.callMost && !usage?.providerCostUsd && !(usage?.inputTokens && usage?.outputTokens)) {
    const inputTokens = usage?.inputTokens || aiOpts.callMost.inputTokens
    const outputTokens = usage?.outputTokens || aiOpts.callMost.outputTokens
    usage = { ...usage, inputTokens, outputTokens, totalTokens: inputTokens + outputTokens }
  } else if (aiOpts?.callMost && usage) {
    // a provider that read more than was counted, or answered past its cap: the request's later calls allow for it (invoke)
    const running = currentAIAction()
    if (running) running.over = { input: Math.max(running.over?.input || 1, usage.inputTokens / aiOpts.callMost.counted), output: Math.max(running.over?.output || 1, usage.outputTokens / aiOpts.callMost.outputTokens) }
  }
  // Every call that returned tokens cost money, whether or not its answer was usable.
  if (!usage || !(usage.totalTokens || usage.inputTokens || usage.outputTokens || usage.providerCostUsd)) return { stop: false }
  // the provider that served it: an administrator's price applies to that provider's model only
  return chargeProviderCall({ ref: auditId, provider: aiOpts?.priceProvider ?? provider, model, usage, connection: aiOpts?.connectionRef ?? null })
}

// Billing policy (prod-wide): an attempt that failed after it was sent (a 5xx, a timeout, a dropped
// connection, a cancelled hedge) is never charged to the person. What the provider may have billed for
// it is recorded as absorbed cost (metering/record.mjs 'absorbed'): the usage its error body reported,
// else the feature's estimate, since providers usually bill the tokens they generated. A 4xx was refused
// before any work, so nothing is recorded for it unless its body reported usage.
const billedUsage = (usage) => Boolean(usage && (usage.totalTokens || usage.inputTokens || usage.outputTokens || usage.providerCostUsd))
const mayHaveBilled = (usage, responseStatus) => billedUsage(usage) || typeof responseStatus !== 'number' || responseStatus >= 500
async function absorbFailedAttempt({ ref, aiOpts, provider, model, usage }) {
  // a call on the person's own connection is theirs (recorded, never charged outside an own-key request)
  if (aiOpts?.unpaid && currentAIAction()?.route !== 'byok') return { stop: false }
  const billed = billedUsage(usage)
  return chargeProviderCall({ ref, provider: aiOpts?.priceProvider ?? provider, model, usage: billed ? usage : null, connection: aiOpts?.connectionRef ?? null, absorbed: true })
}

// Who the request is for: the caller's explicit userId (agents, exec and HTTP actions run
// outside any DDP method, where Meteor.userId() throws), else the metered action's, else the
// method's caller.
function requestUserId(aiOpts) {
  if (typeof aiOpts?.userId === 'string' && aiOpts.userId) return aiOpts.userId
  const running = currentAIAction()
  if (running?.userId) return running.userId
  try {
    return Meteor.userId()
  } catch {
    return null
  }
}

const RAN_OUT = 'The agent ran out of room before it finished. Try again, or ask for something smaller.'

async function requestFromProvider({ prompts, system, maxSize, userId: askedFor, ...aiOpts }, operatorWorkshop) {
  let errs = aiOpts?.errorCount || 0
  let responseValidationErrors = 0
  // Whether the model answered with a tool call at all, and the last answer a feature's own check turned down: a
  // model that called the tool but proposed something the board refuses can call tools (2026-11-23: a decision
  // path's refused move was reported as "did not answer with a tool call ... may not support tool calls").
  let calledTool = false
  let lastRejection = null
  // (its person pressed Stop: this call is ended like one its caller gave up, and what it may have cost counts on their day)
  const stop = stopSignal()
  if (stop) aiOpts.signal = aiOpts.signal ? AbortSignal.any([aiOpts.signal, stop]) : stop
  const callerId = requestUserId({ userId: askedFor })
  const user = callerId ? await Meteor.users.findOneAsync(callerId) : null
  // Fail closed: with the meter on, nothing is sent unless a counted action is running.
  const unmetered = aiRequestGate()
  if (unmetered) {
    await recordProviderTelemetry({ aiOpts, user, provider: aiOpts.provider, model: aiOpts.engine, status: 'unmetered', error: 'No metered action' })
    return unmetered
  }
  // An own key from the person or their team: this action is paid by them, not by Slatebox.
  const ownKey = currentAIAction()?.route === 'byok' ? currentAIAction().credentials : null
  // Which connection serves this feature for this person: their choice, their team's, the
  // operator's, or the built-in AI (no connection). Never another one behind their back.
  const withImages = carriesImages(prompts)
  // (req() resolves it once for the whole model chain and hands it in as route)
  const chosen = operatorWorkshop ? null : aiOpts.route !== undefined ? aiOpts.route : await resolveRequestConnection({ feature: aiOpts.feature, request: { images: withImages, tools: Boolean(aiOpts.functions?.length) }, userId: callerId, forRequest: true })
  delete aiOpts.route
  if (chosen?.disabled) {
    return { abort: true, abortMessage: chosen.message || 'This feature is turned off by your administrator.', fallbackBlocked: true, disabled: true, failure: 'stop', surface: chosen.surface ?? null }
  }
  const chosenConnection = chosen?.connection || null
  aiOpts.connectionRef = operatorWorkshop ? 'selfhost-workshop' : chosen?.ref ?? null
  if (chosen?.surface && !aiOpts.surface) aiOpts.surface = chosen.surface
  if (chosen?.modelId) aiOpts.modelId = chosen.modelId
  // the provider a server route's price is looked up under (models.mjs dbPriceFor)
  if (chosen?.scope === 'server' && chosen.provider) aiOpts.priceProvider = chosen.provider
  // the label a person may read: an operator's connection by its model, not its host
  const chosenLabel = chosenConnection ? chosen.label : null
  if (!operatorWorkshop && (!chosenConnection || chosen?.gap || chosen?.error || (ownKey && !chosen?.own))) {
    const abortMessage = chosen?.gap?.message || chosen?.error ||
      (ownKey && !chosen?.own
        ? `This request is paid by your own AI, but ${chosen?.feature ? featureTitle(chosen.feature).toLowerCase() : 'this feature'} is set to ${chosenLabel || 'this server\'s model'}. Choose your own model for it too in your AI settings.`
        : 'No model answers this part of Slatebox. An administrator chooses one in Admin → AI control.')
    await recordProviderTelemetry({ aiOpts, user, provider: chosenConnection?.type || chosen?.provider || null, model: chosenConnection?.model || null, status: chosen?.gap ? 'capability' : 'configuration_error', error: abortMessage })
    return { abort: true, abortMessage, fallbackBlocked: true, chosen: chosen?.ref, chosenLabel, ...(chosen?.gap ? { capability: chosen.gap.need } : { unusable: true }), failure: ownKey && !chosen?.own ? 'stop' : 'config' }
  }
  aiOpts.unpaid = Boolean(chosen?.own)
  // a personalization allowance turn served on the person's own connection: Slatebox paid nothing, so its use comes
  // back when nothing else in the turn was paid (metering/allowance.mjs releaseAllowance)
  if (aiOpts.unpaid && currentAIAction()?.route === 'allowance' && currentAIAction().hold) currentAIAction().hold.ownServed = true
  // (and nobody's own endpoint is asked a second time by itself, metering/nothing-made.mjs giveBackTry)
  if (aiOpts.unpaid && currentAIAction()) currentAIAction().ownServed = true
  // how hard it thinks: what AI control says, else the part's own default (effort.mjs)
  const saidEffort = chosenConnection?.reasoningEffort ?? null
  let effort = chosenConnection ? effortFor({ said: saidEffort, model: chosenConnection.model, surface: aiOpts.surface, feature: aiOpts.feature }) : null
  // a caller that asks again itself after an answer was cut off at its cap (designs in steps): one step less thinking
  if (aiOpts.thinkLess && chosenConnection) effort = lessEffort(effort, chosenConnection.model) ?? effort
  // A feature may work its cap out from the model that answers (maxTokensFor: a drawing's length by the model's price),
  // so a fallback at another price has a cap of its own. Such a cap always holds on a connection (capAnswer).
  if (typeof aiOpts.maxTokensFor === 'function') {
    aiOpts.maxTokens = aiOpts.maxTokensFor({ model: chosenConnection?.model ?? null, connection: aiOpts.connectionRef, provider: aiOpts.priceProvider ?? null })
    aiOpts.capAnswer = true
  }
  const viaConnection = chosenConnection ? { ...connectionRequest(chosenConnection), fetcher: connectionFetch(chosenConnection.baseUrl, chosen.rules) } : null
  const anthropicConnection = viaConnection?.provider === 'anthropic' ? viaConnection : null
  // a person's endpoint on hosted Slatebox is reached only through a lookup that refuses private
  // addresses, a self-hosted one through the self-host rules (endpoint-policy.mjs connectionFetch)
  const localWorkshop = operatorWorkshop || (viaConnection && !anthropicConnection ? viaConnection : null)
  // Structured output (aiOpts.responseFormat: an OpenAI-style response_format, json_schema) where the route says its
  // model takes it (answer-mode.mjs: the json capability in AI control, openai-chat only): the answer is held to the
  // schema as it is written, in place of the forced tool call, never beside it. An endpoint that refuses it is asked
  // once more with the tool call.
  let structured = Boolean(viaConnection && !anthropicConnection && !operatorWorkshop && answersAsJson(chosenConnection, aiOpts))
  // A request with a flat schema beside its own (aiOpts.flatSchema) is sent flat where the route cannot take a choice of
  // forms (anyOf: false in AI control), and from the moment it has refused one (invoke).
  if (operatorWorkshop || !takesAnyOf(chosenConnection)) aiOpts = flatForm(aiOpts)
  // This model's maximum context length is 4097 tokens. However, your messages resulted in 4121 tokens. Please reduce the length of the messages.
  // so prompts must be culled at times
  // rolling curation of the prompts

  const promptsGiven = prompts?.length || 0
  // an answer that stopped at its cap is never asked for the same way again: with less thinking, or not at all
  let plainEffort = false
  const thinkLess = () => {
    const less = viaConnection && !anthropicConnection && !plainEffort ? lessEffort(effort, viaConnection.model) : null
    if (less) effort = less
    return Boolean(less)
  }

  async function invoke() {
    // always keep it at 18 or less -- this cuts off the oldest two sub ideas after the initial ideaPlan was received
    // and keeps this thing rolling
    // if (prompts.length >= 20) {
    //   console.log(
    //     'prompts were',
    //     prompts.length,
    //     JSON.stringify(prompts, null, 2)
    //   )
    //   prompts = [...prompts.slice(0, 3), ...prompts.slice(5, prompts.length)]
    //   // console.log(
    //   //   'prompts are now',
    //   //   prompts.length,
    //   //   JSON.stringify(prompts, null, 2)
    //   // )
    // }
    // console.log('current prompts are', prompts)
    const running = currentAIAction()
    // (a request that asks for more before each call is checked just below instead)
    if (running && running.route !== 'byok' && running.spentMicros >= running.ceilingMicros && !(running.fitsHold && Number.isFinite(aiOpts.inputMost))) {
      return { abort: true, abortMessage: stopWords(running), fallbackBlocked: true, provider: chosenConnection?.type ?? null, model: chosenConnection?.model ?? null }
    }
    // telemetry names a chosen connection 'connection' (its model and route are recorded beside it)
    const provider = viaConnection && !anthropicConnection ? 'connection' : localWorkshop ? 'selfhost-workshop' : AI_PROVIDERS.anthropic
    const useClaude = provider === AI_PROVIDERS.anthropic
    const model = localWorkshop?.model ?? anthropicConnection?.model
    const apiKey = anthropicConnection ? anthropicConnection.apiKey : null

    // A call of a request that stays inside what the meter holds for it (aiOpts.inputMost: infographics/budget.mjs) is
    // priced again at the model about to serve it, which may be a dearer fallback: its answer is capped to what is still
    // held, or it is not sent.
    let maxTokensHere = aiOpts.maxTokens
    delete aiOpts.callMost
    if (Number.isFinite(aiOpts.inputMost) && running && running.route !== 'byok' && !aiOpts.unpaid) {
      const added = prompts.slice(promptsGiven).reduce((n, turn) => n + bytesOf(typeof turn.content === 'string' ? turn.content : JSON.stringify(turn.content)), 0)
      const counted = aiOpts.inputMost + added
      const inputTokens = running.over?.input > 1 ? Math.max(counted, (aiOpts.inputStrict ?? counted) + added) : counted
      const listed = callPrice({ model, connection: aiOpts.connectionRef, provider: aiOpts.priceProvider ?? provider })
      const price = { inPerMillion: listed.inPerMillion, outPerMillion: listed.outPerMillion * (running.over?.output || 1) }
      const left = () => running.ceilingMicros - (running.spentMicros || 0)
      const fitted = () => capWithin({ leftMicros: left(), price, inputTokens, maxTokens: aiOpts.maxTokens, leastTokens: aiOpts.leastTokens })
      maxTokensHere = fitted()
      let short = null
      if (maxTokensHere === null) {
        // more is set aside first, when the person's day and the shared caps still have it (metering/meter-core.mjs raise)
        const missing = (tokens) => callMicros(price, inputTokens, tokens) + 2 - left()
        ;({ short = null } = await raiseAction(running, { wantMicros: missing(aiOpts.maxTokens), leastMicros: missing(Math.min(aiOpts.leastTokens ?? 1, aiOpts.maxTokens)) }))
        maxTokensHere = fitted()
      }
      if (maxTokensHere === null) return { abort: true, abortMessage: 'This request needs more than is set aside for it.', overBudget: true, short, fallbackBlocked: true, failure: 'stop', provider, model }
      aiOpts.callMost = { counted, inputTokens, outputTokens: maxTokensHere }
    }

    const payload = {
      provider, model, prompts, system,
      // the answer's shape: structured output or the forced tool call, never both (answer-mode.mjs)
      ...answerShape(aiOpts, structured),
      userId: callerId,
      ...(Number.isFinite(aiOpts.temperature) && { temperature: aiOpts.temperature }),
      // the feature's cap on a chosen connection too, where the feature asks for it (capAnswer: a run priced from its
      // caps, infographics/cost.mjs); elsewhere a connection answers up to its own cap, as before
      ...(aiOpts.capAnswer && Number.isFinite(maxTokensHere) && { answerCap: maxTokensHere }),
    }
    if (anthropicConnection) payload.maxTokens = anthropicConnection.maxTokens
    // A feature's own cap on the answer (a presentation plan never needs more), within a connection's.
    if (maxTokensHere) payload.maxTokens = Math.min(payload.maxTokens || Infinity, maxTokensHere)
    const ai = localWorkshop ? localWorkshopRequest({ ...localWorkshop, ...(viaConnection && { reasoningEffort: effort ?? undefined }) }, payload) : {
      method: 'POST',
      body: JSON.stringify(buildProviderBody(payload)),
    }
    const capSent = capSentOf(ai.body)

    let response = null
    let responseStatus = null
    const endpoint = localWorkshop?.endpoint ?? anthropicConnection?.endpoint
    // every chosen connection goes through the AI SDK: tools, images inline, tool choice per endpoint
    const sdkPath = Boolean(aiOpts.sdkChat || aiOpts.feature === 'welcome' || viaConnection)
    let providerDetail = ''
    const timeoutMs = resolveAIRequestTimeout({
      requested: aiOpts.timeoutMs,
      settings: Meteor.settings,
    })
    const requestStartedAt = Date.now()
    const maxInfraRetries =
      aiOpts.infraRetries ?? Meteor.settings?.ai?.providerInfraRetries ?? INFRA_RETRY_LIMIT
    let attempt = 0
    // the usage a failed attempt's error body reported (absorbFailedAttempt), if any
    let errorUsage = null

    while (true) {
      attempt += 1
      errorUsage = null
      // A request with a deadline (aiOpts.deadline, epoch ms) is not sent, retried or waited on
      // past it: whoever asked has stopped waiting.
      const left = aiOpts.deadline ? aiOpts.deadline - Date.now() : Infinity
      if (left <= 0) return { abort: true, abortMessage: 'The request ran out of time.', deadline: true, fallbackBlocked: true, provider, model }
      // the caller stopped waiting for this call (a hedge whose other call answered first): nothing more is sent
      if (aiOpts.signal?.aborted) return { abort: true, abortMessage: 'The request was cancelled.', cancelled: true, fallbackBlocked: true, provider, model }
      const abortController = new AbortController()
      const onCancel = () => abortController.abort()
      aiOpts.signal?.addEventListener('abort', onCancel, { once: true })
      // our own deadline: when it fires, the call took too long (it was not unreachable)
      const deadlineMs = Math.min(timeoutMs, left)
      let deadlineHit = false
      const timeout = setTimeout(() => { deadlineHit = true; abortController.abort() }, deadlineMs)
      try {
        if (sdkPath) {
          try {
            const fetcher = viaConnection?.fetcher || (localWorkshop?.agent && ((url, init) => fetch(url, { ...init, agent: localWorkshop.agent })))
            const wire = viaConnection
            response = await sdkChatRequest({ provider, endpoint, apiKey: localWorkshop?.apiKey || apiKey,
              body: JSON.parse(ai.body), functions: payload.functions, local: Boolean(localWorkshop || anthropicConnection), signal: abortController.signal,
              ...(fetcher && { fetcher }), ...(wire?.headers && { headers: wire.headers }), ...(wire?.queryParams && { queryParams: wire.queryParams }) })
            responseStatus = 200
          } catch (error) {
            if (!error.statusCode) throw error
            responseStatus = error.statusCode
            providerDetail = String(error.data?.error?.message || error.responseBody || '').slice(0, 500)
            errorUsage = error.data?.usage ? normalizeProviderUsage(provider, error.data) : null
            response = { error: { message: 'Chat provider returned HTTP ' + responseStatus, code: error.data?.error?.code } }
          }
        } else {
          const fetchResponse = await fetch(endpoint, { ...ai, signal: abortController.signal })
          responseStatus = fetchResponse.status
          response = localWorkshop && !fetchResponse.ok
            ? { error: { message: 'Workshop provider returned HTTP ' + responseStatus } }
            : await fetchResponse.json()
          if (!fetchResponse.ok && response?.usage) errorUsage = normalizeProviderUsage(provider, response)
        }
      } catch (err) {
        if (aiOpts.signal?.aborted && !deadlineHit) {
          await recordProviderTelemetry({ aiOpts, capSent, user, provider, model, status: 'cancelled', duration: Date.now() - requestStartedAt, errCount: errs, error: stop?.aborted ? 'cancelled: stopped' : 'cancelled: the other call answered first', ...(stop?.aborted ? { stoppedAsk: true } : { absorb: true }) })
          return { abort: true, abortMessage: 'The request was cancelled.', cancelled: true, fallbackBlocked: true, provider, model }
        }
        const timedOut = err.name === 'AbortError'
        const label = chosenLabel || (localWorkshop ? 'Workshop provider' : sdkPath ? 'Chat provider' : provider)
        // our deadline stopped it: it took too long (logged as a deadline), never "could not be reached"
        const message = deadlineHit
          ? aiDeadlineMessage(label, deadlineMs)
          : chosenLabel ? `${chosenLabel} could not be reached` : localWorkshop ? 'Workshop provider request failed' : sdkPath ? 'Chat provider request failed' : err.message
        if (deadlineHit) console.warn(`[ai] ${message}`)
        // what went wrong underneath (a reset, a refused lookup), for whoever reads the server log
        else console.error('unable to invoke', message, String(err?.cause?.code || err?.code || err?.name || '').slice(0, 60), String(err?.cause?.message || err?.message || '').slice(0, 200))
        // a chosen model that timed out is not asked again: it would wait as long again
        const retryable =
          attempt <= maxInfraRetries &&
          !(chosenLabel && timedOut) &&
          (timedOut ||
            typeof responseStatus !== 'number' ||
            responseStatus === 408 ||
            responseStatus === 429 ||
            responseStatus >= 500)
        // past today's absorbed ceiling (metering/absorbed.mjs) a failed attempt is not tried again
        if (retryable && !(await absorbedCapReached())) {
          // each retried attempt has its own audit row, and its cost is absorbed before the next is sent
          const absorbed = await recordProviderTelemetry({ aiOpts, capSent, user, provider, model, status: 'retried', duration: Date.now() - requestStartedAt,
            responseStatus, errCount: errs, error: `${timedOut ? 'timeout' : 'network_error'}: ${message} (attempt ${attempt})`, absorb: true })
          if (absorbed.stop) return { abort: true, abortMessage: absorbed.abortMessage, fallbackBlocked: true, provider, model }
          console.warn(
            `AI provider ${provider} attempt ${attempt}/${maxInfraRetries + 1} failed (${message}); retrying after backoff`
          )
          await sleep(400 * attempt)
          response = null
          responseStatus = null
          continue
        }
        await recordProviderTelemetry({
          aiOpts, capSent,
          user,
          provider,
          model,
          status: timedOut ? 'timeout' : 'network_error',
          duration: Date.now() - requestStartedAt,
          responseStatus,
          errCount: errs,
          error:
            attempt > 1
              ? `${message} (after ${attempt} attempts)`
              : message,
          absorb: true,
        })
        return {
          abort: true,
          abortMessage: timedOut
            ? `Sorry, the agent took too long to answer (over ${Math.round(deadlineMs / 1000)} seconds).`
            : `Sorry, I ran into a problem. ${message}.`,
          provider,
          model,
          failure: 'infra',
          // our own deadline stopped it (the model was slow, not unreachable): req() falls back only with time left
          ...(deadlineHit && { deadline: true }),
        }
      } finally {
        clearTimeout(timeout)
        aiOpts.signal?.removeEventListener('abort', onCancel)
      }

      const responseError =
        response?.error || response?.detail?.error || response?.detail
      if (!responseError) break

      const errorCode = responseError.code
      // an endpoint that does not take a choice of forms in a schema: the same request once more in its flat schema. Some
      // answer that with a 400, some pass it on as a 500 (seen with array counts), so either steps down; a busy one (503) does not.
      if (aiOpts.flatSchema && errorCode !== 'context_length_exceeded' && (responseStatus === 400 || responseStatus === 422 || (responseStatus === 500 && !(await absorbedCapReached())))) {
        const absorbed = await recordProviderTelemetry({ aiOpts, capSent, user, provider, model, status: 'retried', duration: Date.now() - requestStartedAt,
          responseStatus, usage: errorUsage, errCount: errs, error: `provider_error: HTTP ${responseStatus} to a schema with anyOf; asking with the flat one`, absorb: true })
        if (absorbed.stop) return { abort: true, abortMessage: absorbed.abortMessage, fallbackBlocked: true, provider, model }
        console.warn(`AI provider ${provider} answered HTTP ${responseStatus} to a schema with anyOf (${String(providerDetail).slice(0, 120)}); asking with the flat one. If it always does, turn the model's anyOf off in AI control.`)
        aiOpts = flatForm(aiOpts)
        return invoke()
      }
      const errorMessage = chosenLabel
        ? `${chosenLabel} returned an error (HTTP ${responseStatus})`
        : localWorkshop
          ? 'Workshop provider returned an error (HTTP ' + responseStatus + ')'
          : responseError.message || String(responseError)
      if (
        attempt <= maxInfraRetries &&
        isRetryableProviderFailure(responseStatus, errorMessage) &&
        // past today's absorbed ceiling (metering/absorbed.mjs) a failed attempt is not tried again
        !(await absorbedCapReached())
      ) {
        // each retried attempt has its own audit row; a 5xx (or no status) may still have been billed, and that
        // cost (or the usage its body reported) is absorbed before the next attempt is sent
        const absorbed = await recordProviderTelemetry({ aiOpts, capSent, user, provider, model, status: 'retried', duration: Date.now() - requestStartedAt,
          responseStatus, usage: errorUsage, errCount: errs, error: `provider_error: ${errorMessage} (attempt ${attempt})`, absorb: true })
        if (absorbed.stop) return { abort: true, abortMessage: absorbed.abortMessage, fallbackBlocked: true, provider, model }
        console.warn(
          `AI provider ${provider} attempt ${attempt}/${maxInfraRetries + 1} got retryable ${responseStatus} (${errorMessage.slice(0, 120)}); retrying after backoff`
        )
        await sleep(400 * attempt)
        response = null
        responseStatus = null
        continue
      }
      // an endpoint that does not take structured output: the same request once more, with the forced tool call
      if (structured && responseStatus === 400 && /response_format|json_schema|schema|structured/i.test(`${providerDetail} ${responseError.message || ''}`)) {
        console.warn(`AI provider ${provider} refused structured output (${String(providerDetail).slice(0, 120)}); asking with the tool call`)
        structured = false
        return invoke()
      }
      // an endpoint that does not take an effort nobody asked for (the part's default): once more without it
      if (effort && !saidEffort && !plainEffort && responseStatus === 400 && /reasoning/i.test(`${providerDetail} ${responseError.message || ''}`)) {
        plainEffort = true
        effort = null
        return invoke()
      }

      await recordProviderTelemetry({
        aiOpts, capSent,
        user,
        provider,
        model,
        status: 'provider_error',
        duration: Date.now() - requestStartedAt,
        responseStatus,
        usage: errorUsage,
        errCount: errs,
        error:
          attempt > 1
            ? `${errorMessage} (after ${attempt} attempts)`
            : errorMessage,
        absorb: true,
      })

      const refusedCapability = chosenLabel && responseStatus === 400 && (/tool|function/i.test(providerDetail) ? 'tools' : /image|vision|multimodal/i.test(providerDetail) ? 'vision' : null)
      if (refusedCapability) {
        const verb = refusedCapability === 'tools' ? 'call tools, which this feature needs' : 'read images'
        return { abort: true, abortMessage: `${chosenLabel} cannot ${verb}. Choose another model for ${featureTitle(chosen.feature).toLowerCase()} in your AI settings.`,
          fallbackBlocked: true, provider, model, capability: refusedCapability, failure: 'config' }
      }

      if (errorCode === 'context_length_exceeded') {
        return {
          abortMessage: `Sorry, that's all the data I can process on this slate. It's not you, it's me. Everyone has their limits. ${errorMessage}.`,
          abort: true,
          // Payload-size failure: the fallback model chokes on the same
          // context. Observed as 147s wasted fallback chains.
          fallbackBlocked: true,
          provider,
          model,
          failure: 'context',
        }
      }

      console.error(
        'unable to invoke AI provider',
        errorMessage,
        localWorkshop || sdkPath ? '' : 'BODY::' + ai.body.slice(0, 3000)
      )
      return {
        abort: true,
        abortMessage: `Sorry, I ran into a problem. ${errorMessage}.`,
        provider,
        model,
        // 5xx, 429, 408, 402 (provider billing) or no answer: the service failed (a fallback for infra may answer)
        failure: providerFailureKind(responseStatus),
        // which status it was, so that words about the request itself are told from an outage (abort-words.mjs turnedDown)
        ...(providerFailureKind(responseStatus) === 'other' && { turnedDown: responseStatus }),
      }
    }

    // A call written as text is read only for a caller that opts in (textToolCalls: workshops.draft's lane boards and
    // components), whose own check validates the arguments; every other tool-offering caller is unchanged.
    const normalized = normalizeProviderResponse({ provider, response: response || {}, textTools: aiOpts.textToolCalls ? aiOpts.functions || [] : [] })
    let { message, toolCall } = normalized
    const { usage } = normalized
    if (toolCall) calledTool = true
    let cut = answerCut(response)
    // a new slate's first drawing is read wherever its notes stand: in text, or in a call that broke off half way
    const unread = aiOpts.askOnce && (toolCall ? typeof toolCall.arguments === 'string' && toolCall.arguments : message?.content)
    const found = unread ? drawingIn(unread) : null
    if (found) {
      toolCall = { id: toolCall?.id, name: 'respond', arguments: found }
      message = { ...message, content: null }
      normalized.jsonCandidate = null
      cut = false
    }
    // a new slate's first drawing (askOnce) answered with one short question in plain text: it reaches the person, as one
    // inside the call does
    if (aiOpts.askOnce && !toolCall && !cut && shortQuestion(message?.content)) {
      await recordProviderTelemetry({
        aiOpts, capSent, user, provider, model, status: 'success', duration: Date.now() - requestStartedAt, responseStatus, usage, errCount: errs,
      })
      return { json: { content: [], arguments: JSON.stringify({ suggestion: message.content.trim() }) }, message, toolCall, provider, model, usage, errs }
    }
    const validationError = aiOpts.validateResponse?.({
      message,
      toolCall,
      normalized,
      first: aiOpts.askOnce === true,
    })
    if (validationError) {
      const maxResponseValidationRetries =
        aiOpts.maxResponseValidationRetries ?? 1
      const charged = await recordProviderTelemetry({
        aiOpts, capSent,
        user,
        provider,
        model,
        status: 'invalid_response',
        duration: Date.now() - requestStartedAt,
        responseStatus,
        usage,
        errCount: responseValidationErrors,
        error: validationError.code || 'responseValidationFailed',
        rejected: auditRejection(validationError),
      })

      if (charged.stop) return { abort: true, abortMessage: charged.abortMessage, fallbackBlocked: true, provider, model }
      lastRejection = validationError
      if (cut) thinkLess()
      if (responseValidationErrors >= maxResponseValidationRetries) {
        return {
          abort: true,
          abortMessage: cut ? RAN_OUT : 'The agent’s answer could not be used. Try again, or say it another way.',
          shape: true,
          ...(cut && { cut: true }),
          // What the feature's check said of the last answer (its code, and a sentence for the person when it has one).
          rejected: { code: validationError.code || 'responseValidationFailed', ...(typeof validationError.reason === 'string' && { reason: validationError.reason }) },
          calledTool,
          // Shape-exhausted aborts must not re-burn the whole ladder on the
          // fallback model for welcome-layer features (telemetry: 3-call FB
          // chains ending in plain chat text; Nov 1 welcome-route burst: 6 FB
          // attempts, all dead). Generation/vision keep the fallback: it
          // demonstrably recovers content there.
          fallbackBlocked: !keepsFallbackAfterShapeExhaustion(aiOpts.feature),
          provider,
          model,
        }
      }

      responseValidationErrors += 1
      // (a cut answer is asked for as it was: what it lacked is room, not advice)
      if (!cut) prompts.push({
        role: 'user',
        content:
          validationError.retryPrompt ||
          'The previous response failed validation. Please try again.',
      })
      return invoke()
    }

    if (
      isAllowedPlainTextResponse({
        allowPlainText: aiOpts.allowPlainText,
        message,
        toolCall,
      })
    ) {
      await recordProviderTelemetry({
        aiOpts, capSent,
        user,
        provider,
        model,
        status: 'success',
        duration: Date.now() - requestStartedAt,
        responseStatus,
        usage,
        errCount: errs,
      })

      return {
        json: { content: message.content },
        message,
        toolCall,
        provider,
        model,
        usage,
        errs,
      }
    }

    let jsonString = (localWorkshop || sdkPath) && toolCall ? toolCall.arguments : normalized.jsonCandidate
    // a caller that mends a broken call itself (rawToolArguments) reads the call's own arguments, never the text cut
    // down to its first object below
    const rawArguments = Boolean(aiOpts.rawToolArguments && toolCall && typeof toolCall.arguments === 'string')
    if (rawArguments) jsonString = toolCall.arguments
    if (!rawArguments && !localWorkshop && !useClaude && message?.content && typeof jsonString === 'string' && jsonString.includes('{')) {
      jsonString = `{ ${jsonString.split('{')[1].trim()}`
      jsonString = `${jsonString.substring(0, jsonString.lastIndexOf('}'))} }`
    }

    if (!utils.isJSON(jsonString)) {
      // a caller that mends a broken call itself (rawToolArguments: the course draft, an answer of 10,000 tokens and
      // more) gets the call's text back at once, instead of the same long answer asked for again up to three times
      if (rawArguments && jsonString.trim()) {
        const charged = await recordProviderTelemetry({
          aiOpts, capSent, user, provider, model, status: 'invalid_json', duration: Date.now() - requestStartedAt, responseStatus, usage, errCount: errs,
          error: 'invalidJSON', invalidPayloadLength: jsonString.length,
        })
        if (charged.stop) return { abort: true, abortMessage: charged.abortMessage, fallbackBlocked: true, provider, model }
        return { json: { content: [], arguments: jsonString }, rawArguments: jsonString, message, toolCall, provider, model, usage, errs }
      }
      const charged = await recordProviderTelemetry({
        aiOpts, capSent,
        user,
        provider,
        model,
        status: 'invalid_json',
        duration: Date.now() - requestStartedAt,
        responseStatus,
        usage,
        errCount: errs,
        error: cut ? 'answerCut' : 'invalidJSON',
        invalidPayloadLength:
          typeof jsonString === 'string' ? jsonString.length : undefined,
      })

      if (charged.stop) return { abort: true, abortMessage: charged.abortMessage, fallbackBlocked: true, provider, model }
      errs += 1
      console.warn('[ai] unusable answer', JSON.stringify({ part: aiOpts.surface ?? aiOpts.feature ?? null, kind: aiOpts.kind ?? null, model, try: errs, cut, effort, ...unusableAnswer({ message, toolCall, text: jsonString }) }))
      const again = !aiOpts.askOnce && (!cut || thinkLess())
      if (!again || errs >= (aiOpts.shapeRetries ?? SHAPE_RETRY_LIMIT)) {
        // Return (not throw): a throw here re-entered the infra-failure
        // catch, which classified shape exhaustion as a transient failure
        // and re-ran the FULL ladder against the fallback model. Degrade
        // instead, with the fallback gated per-feature (provider.mjs).
        return {
          abort: true,
          abortMessage: cut
            ? RAN_OUT
            : 'The agent’s answer could not be used. Try again, or say it another way.',
          shape: true,
          ...(cut && { cut: true }),
          fallbackBlocked: !keepsFallbackAfterShapeExhaustion(aiOpts.feature),
          provider,
          model,
        }
      }
      // The first request again, as it was: a broken answer sent back as the agent's own last message is refused by the
      // provider (HTTP 400, TEST 2026-12-24), and a cut one only takes room from the next.
      return invoke()
    }

    const jObject =
      typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString

    const grace = 6
    if (
      maxSize &&
      (jObject.text.split(' ').length > maxSize + grace ||
        jObject.text.split(' ').length < maxSize - grace)
    ) {
      const charged = await recordProviderTelemetry({
        aiOpts, capSent, user, provider, model, status: 'invalid_length', duration: Date.now() - requestStartedAt, responseStatus, usage, errCount: errs,
      })
      if (charged.stop) return { abort: true, abortMessage: charged.abortMessage, fallbackBlocked: true, provider, model }
      prompts.push(
        {
          role: 'assistant',
          content: jsonString,
        },
        {
          role: 'system',
          content: `The last message you sent is ${
            jObject.text.split(' ').length
          } words but I asked for the rewritten text to be ${maxSize} words. Do not apologize or explain yourself. Please send it again using around ${maxSize} words. Remember, all responses must be in JSON format and should not include any additional text or explanations.`,
        }
      )
      return invoke()
    }

    // console.log('req return', {
    //   json: jObject,
    //   message,
    //   errs,
    // })

    await recordProviderTelemetry({
      aiOpts, capSent,
      user,
      provider,
      model,
      status: 'success',
      duration: Date.now() - requestStartedAt,
      responseStatus,
      usage,
      errCount: errs,
    })

    return {
      json: jObject,
      message,
      toolCall,
      provider,
      model,
      usage,
      errs,
    }
  }
  const result = await invoke()
  if (!chosen?.connection) return result
  // A chosen connection's answer is its own: it never falls back to another model, and when its
  // answers never took the shape a feature needs, the person is told which model and what to do.
  const named = { ...result, chosen: chosen.ref, chosenLabel }
  // Only a model that never called a tool is said to be unable to: one that called it with a change the feature
  // turned down is named with that reason, and keeps its capability (shape-abort.mjs).
  // (nor one whose answer was cut off before the call was whole)
  const said = result?.cut ? null : chosenShapeAbort({ result, label: chosenLabel, feature: featureTitle(chosen.feature).toLowerCase(),
    tools: Boolean(aiOpts.functions?.length), calledTool, rejection: lastRejection })
  if (said) Object.assign(named, said)
  return named
}

// The part's fallback model, asked once with the original prompts. → its answer (marked fallbackFrom), or null when
// it has none to give (unavailable, refused by policy, or it failed too).
async function askFallback({ requested, route, original, request, userId }, { first = null, role, signal = null } = {}) {
  let fallback = null
  try {
    fallback = await resolveRequestConnection({ feature: requested.feature, request, userId, useFallback: true, forRequest: true })
  } catch {
    fallback = null
  }
  if (!fallback?.connection || fallback.error || fallback.gap || fallback.modelId === route.modelId) return null
  if (await policyBlocks(userId, requested, fallback)) return null
  // the caller may give its fallback longer than its own model (requested.fallbackDeadline), and hears that it started
  // (requested.onFallback: a presentation plan's limit moves from 30 s to 60 s while a fallback races)
  try { requested.onFallback?.() } catch { /* the caller's notice never stops the fallback */ }
  const { onFallback: _onFallback, fallbackDeadline: _fallbackDeadline, ...forSecond } = forFallback(requested)
  const second = await requestFromProvider({
    ...forSecond, prompts: JSON.parse(JSON.stringify(original)), route: fallback, chainIndex: 1, routeRole: role, ...(signal && { signal }),
    fallbackFromProvider: route.provider, fallbackReason: first?.abortMessage ?? `${role}: the first call had not answered`,
  })
  if (second?.abort) return null
  return { ...second, fallbackFrom: { provider: route.provider, model: first?.model ?? route.connection?.model ?? null, reason: first?.abortMessage ?? null, role } }
}

/**
 * Hedged: the part's model is asked; when it has not answered within requested.hedgeAfterMs, its fallback is asked
 * beside it, and the first usable answer wins (the other call is cancelled). The first call failing before then goes
 * to the fallback as usual (fallbackFits). → the winning answer, else the first call's failure.
 */
function hedged(ask) {
  const { requested, route, original } = ask
  const primaryCancel = new AbortController()
  const hedgeCancel = new AbortController()
  return new Promise((resolve) => {
    let settled = false
    let primary = null
    let hedge = null
    let hedging = false
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      primaryCancel.abort()
      hedgeCancel.abort()
      resolve(result)
    }
    const decide = () => {
      if (settled) return
      if (primary && !primary.abort) return finish(primary)
      if (hedge && !hedge.none) return finish(hedge)
      if (primary && !hedging) {
        if (fallbackFits(primary, forFallback(requested))) return startFallback('fallback', primary)
        return finish(primary)
      }
      if (primary && hedge) return finish(primary)
    }
    const startFallback = (role, first = null) => {
      if (hedging || settled) return
      hedging = true
      // past today's absorbed ceiling no second call is started: the first call's answer stands
      absorbedCapReached()
        .then((capped) => (capped ? null : askFallback(ask, { first, role, signal: hedgeCancel.signal })))
        .then((answer) => { hedge = answer ?? { none: true } }, () => { hedge = { none: true } })
        .finally(decide)
    }
    const timer = setTimeout(() => { if (!primary) startFallback('hedge') }, requested.hedgeAfterMs)
    requestFromProvider({ ...requested, prompts: JSON.parse(JSON.stringify(original)), route, routeRole: 'primary', signal: primaryCancel.signal })
      .then((result) => { primary = result }, (error) => { primary = { abort: true, abortMessage: `Sorry, I ran into a problem. ${error?.message || error}.`, failure: 'other' } })
      .finally(decide)
  })
}

async function policyBlocks(userId, requested, route) {
  if (!userId) return null
  const surface = route?.surface ?? (typeof requested?.feature === 'string' ? surfaceFor(requested.feature) : null) ?? null
  // A student account (Slatebox Classes): agents are off unless the school switched this one on.
  const account = await Meteor.users.findOneAsync({ _id: userId }, { fields: { classroom: 1 } })
  const classroom = classroomRefusal(account, 'agents', { feature: requested?.feature })
  if (classroom) return { abort: true, abortMessage: classroom, fallbackBlocked: true, disabled: true, failure: 'stop', surface, code: 'classroom_blocked' }
  const feature = policyFeatureOf(surface)
  const refusal = await agentPolicyRefusal(userId, {
    ...(feature && { feature }), surface, provider: providerOfRoute(route), text: promptWords(requested?.prompts),
  })
  if (!refusal) return null
  return { abort: true, abortMessage: refusal.reason, fallbackBlocked: true, disabled: true, failure: 'stop', surface, code: POLICY_BLOCKED, policy: refusal.rule }
}

export default async function req(requested, localWorkshop) {
  if (localWorkshop) {
    // The operator's own workshop model answers the same team policy: the agent feature, its provider, the words.
    const blocked = await policyBlocks(requestUserId({ userId: requested?.userId }), requested, workshopRoute(localWorkshop))
    if (blocked) return blocked
    return requestFromProvider(requested, localWorkshop)
  }
  // Which model serves this request, once: an administrator may have turned the part off.
  const forUser = requestUserId({ userId: requested.userId })
  const request = { images: carriesImages(requested.prompts), tools: Boolean(requested.functions?.length) }
  const route = await resolveRequestConnection({ feature: requested.feature, request, userId: forUser, forRequest: true })
  if (route?.disabled) {
    return { abort: true, abortMessage: route.message || 'This feature is turned off by your administrator.', fallbackBlocked: true, disabled: true, failure: 'stop', surface: route.surface ?? null }
  }
  // The person's team's agent policy (enterprise code): the agent feature, the provider and the person's words.
  const blocked = await policyBlocks(forUser, requested, route)
  if (blocked) return blocked
  const original = JSON.parse(JSON.stringify(requested.prompts || []))
  // Past today's ceiling on absorbed spend (failed attempts Slatebox pays for, metering/absorbed.mjs), one attempt
  // only: no retry, hedge or fallback that could add to it. The feature itself keeps working.
  if (await absorbedCapReached()) {
    return requestFromProvider({ ...requested, route, ...(ownFallback(route) && { routeRole: 'primary' }), infraRetries: 0 })
  }
  // The part's binding names its own fallback model (AI control): asked once when this model fails, or started beside
  // it when the caller hedges (hedgeAfterMs). The default model's retry below is for parts without one, as before.
  if (ownFallback(route)) {
    const ask = { requested, route, original, request, userId: forUser }
    if (Number.isFinite(requested.hedgeAfterMs) && requested.hedgeAfterMs >= 0) return hedged(ask)
    const first = await requestFromProvider({ ...requested, route, routeRole: 'primary' })
    // (askOnce: whoever asked decides what follows an answer that could not be used)
    if (!first?.abort || (requested.askOnce && first.shape) || !fallbackFits(first, forFallback(requested)) || await absorbedCapReached()) return first
    return (await askFallback(ask, { first, role: 'fallback' })) ?? first
  }
  const first = await requestFromProvider({ ...requested, route })
  // The one built-in fallback: when the part's own server model fails as a service (5xx, 429,
  // timeout) after its retries, the default model is asked once, if it is another model.
  if (!first?.abort || first.failure !== 'infra' || route?.scope !== 'server' || !route.modelId) return first
  if (await absorbedCapReached()) return first
  let fallback = null
  try {
    fallback = await resolveRequestConnection({ feature: requested.feature, request, userId: forUser, useDefault: true, forRequest: true })
  } catch {
    fallback = null
  }
  if (!fallback?.connection || fallback.modelId === route.modelId || fallback.error || fallback.gap) return first
  // the default model's provider may be one the person's team does not allow
  if (await policyBlocks(forUser, requested, fallback)) return first
  const second = await requestFromProvider({
    ...requested, prompts: original, route: fallback, chainIndex: 1,
    fallbackFromProvider: route.provider, fallbackReason: first.abortMessage,
  })
  return second?.abort ? first : { ...second, fallbackFrom: { provider: route.provider, model: first.model ?? route.connection?.model ?? null, reason: first.abortMessage } }
}
