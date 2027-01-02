// The Meteor side of infographics (deps.infographics for server/actions/infographics): the model calls on the
// infographic surfaces (their models bound in Admin → AI control, never named here), each plan metered as one agent
// request (meter feature infographic) and each hero picture as another (infographic-hero), pages read through the
// SSRF-safe fetcher only, variants rendered for the vision check by the server's own slate renderer, plans kept 30
// minutes, and AppA's compiler and AppB's themes. The person is named explicitly: agents, exec and HTTP calls run
// outside any method.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { applyNewPlan } from '../common/apply-plan.mjs'
import req from '../methods/ai/req'
import { runAIAction, chargeProviderCall, currentAIAction, raiseAction, triesOf } from '../metering/context.mjs'
import { bills, checkMadeWith } from '../metering/meteor'
import { failedTry } from '../metering/when-made.mjs'
import { LIMIT_CODE } from '../metering/unmade-limit.mjs'
import { actionEstimateMicros, aiPrice } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { SITE_USER_AGENT } from '../common/site-reader.mjs'
import { readApart } from '../common/page-pool.mjs'
import { makeSlateFile } from '../actions/slate-export.mjs'
import fetch from 'node-fetch'
import { auxCredential, guardedFetch, resolveRequestConnection } from '../methods/ai/ai-settings'
import { aiProviders } from '../config/index.cjs'
import { effortFor } from '../methods/ai/effort.mjs'
import { generateImages, ImageConnectionError, PICTURES_OUT, whyNoPicture } from '../methods/ai/image-connection.mjs'
import { askImageService } from '../methods/ai/image-service.mjs'
import { cleanPhoto } from '../common/photo-clean.mjs'
import { surfaceFor } from '../methods/ai/connections.mjs'
import { imagePolicyRefusal } from '../agent-policy/images.mjs'
import { agentMakingRefusal } from '../classroom/outside-search-meteor.js'
import { METER_FEATURES, REQUEST_FEATURES } from '../../imports/api/common/infographics/contract.mjs'
import { compile, compileVariants, plansOf, relayout } from '../../imports/api/common/infographics/compile.mjs'
import { checkContent } from '../../imports/api/common/infographics/model.mjs'
import { themeById } from '../../imports/api/common/infographics/themes.mjs'
import { infographicsConfig } from './config.mjs'
import { InfographicError } from './pipeline.mjs'
import { COMPARE_HOSTS } from './compare.mjs'
import { HERO_QUALITY, HERO_WORDS } from './hero.mjs'
import { capsFor, costWords, runEstimate } from './cost.mjs'
import { moneyOf, nothingMadeWords, placingWords, shownCharged } from './budget.mjs'
import { createKeptPlans, KEEP_MS, onSlate } from './kept.mjs'
import { OVER_BUDGET } from './answer.mjs'
import { snapshotHolder } from '../ai-control/index.mjs'
import { AgentSuggestions, Slates } from '../../imports/api/common/models'
import { infographicsOn } from '../../imports/api/common/infographics/flag.mjs'

// Infographics are off unless the operator turns them on (flag.mjs); the page reads the same answer.
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.infographics = { ...(Meteor.settings.public.infographics || {}), on: infographicsOn(process.env, Meteor.settings) }

const PAGE_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown']
const InfographicPlans = new Mongo.Collection('infographicPlans')
// Hero pictures made per infographic (slate share id and its frame note), kept here and not in the slate's record, which
// its editors can rewrite: the cap holds whatever the record says, and a count is taken before a picture is made.
const InfographicHeroUses = new Mongo.Collection('infographicHeroUses')
// Whether a slate holds an infographic whose landing was cut off (kept.mjs), for the meter to settle its bill by
const madeOnSlate = (landing) => onSlate({ slates: Slates.rawCollection(), suggestions: AgentSuggestions.rawCollection() }, landing)
checkMadeWith(madeOnSlate)
const keptPlans = createKeptPlans({ plans: () => InfographicPlans.rawCollection(), bills: () => bills, made: madeOnSlate, newId: () => Random.id(17) })
// the person is charged only when what a run made lands on a slate, or was one more finished preview than a day's free ones, and
// never for a run that made nothing (metering/when-made.mjs)
const WHEN_MADE = { keepMs: KEEP_MS }
const HERO_WHEN_MADE = { keepMs: 5 * 60_000 }
/** The running request's bill, for what it makes to be settled by; null where nobody is charged. */
const billNow = () => currentAIAction()?.bill?.id ?? null

Meteor.startup(async () => {
  try {
    await InfographicPlans.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  } catch (error) {
    console.error('[infographics] plan index', error.message)
  }
})

// The meter's refusal (no free agent requests left, no credits) keeps its code and words, as a 402; a priced run's
// refusal also says what an infographic costs and how to get it, from the pay action the meter worked out for this
// person (cost.mjs costWords: Pro only where Pro is offered). Only the meter's own refusal (it carries the pay sheet,
// metering/meteor.js refusalError) says what an infographic costs: any other error keeps its own words (G2: a run that
// failed for another reason must never read as a price and a top-up).
const meterRefusal = (error, estimate = null) => error instanceof Meteor.Error && error.error === LIMIT_CODE
  // a message that starts one after another (metering/unmade-limit.mjs) is not about money: no price and no way to pay is said with it
  ? new InfographicError(429, LIMIT_CODE, error.reason)
  : error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status)
  ? new InfographicError(402, error.error, [error.reason || 'The agent could not do this just now.', error.details?.pay ? costWords(estimate, error.details.pay) : ''].filter(Boolean).join(' '), refusalDetails(error) || undefined)
  : error

/**
 * An error of a run whose person is charged only when something is made, with who would have paid on it: a refusal of
 * ours says itself that nobody was; any other error is put in words by its action (actions/infographics/shared.mjs).
 */
function unmade(error, action) {
  const payer = { route: action?.route, inside: Boolean(action?.within) }
  // (a question for what only the person knows, in their own language: nothing about the bill is put behind it)
  if (error?.code === 'needs_facts') return error
  if (error instanceof InfographicError) error.message = nothingMadeWords(error.message, { ...payer, outOfMoney: error.code === OVER_BUDGET, again: error.status >= 500 })
  else if (error instanceof Object && action?.bill) error.unmade = payer
  return error
}

/** The route a part of the run is served by (its model and caps), or null when it cannot be resolved (req.js says why). */
const routeOf = (userId, which) => resolveRequestConnection({ feature: REQUEST_FEATURES[which], request: which === 'critique' ? { images: true } : { tools: true }, userId }).catch(() => null)
/** A route's price: its model's (AI control, the settings file or the table), the dearest known when it names none. */
const priceOf = (chosen) => aiPrice(typeof chosen?.connection?.model === 'string' && chosen.connection.model.trim() ? chosen.connection.model : null, chosen?.scope === 'server' ? { provider: chosen.provider } : null)

/** A page at a public https address, as text (the safe fetcher: public addresses, redirects checked, capped). */
async function readUrl(url, { ours = false } = {}) {
  const fetched = await safeFetch(url, { ...(ours && { allowHosts: COMPARE_HOSTS }), contentTypes: PAGE_TYPES, maxBytes: 1.5 * 1024 * 1024, timeoutMs: 10000, userAgent: SITE_USER_AGENT })
  return readApart('words', { bytes: fetched.bytes, contentType: fetched.contentType })
}

/** A compiled variant drawn as the export draws a slate (a PNG at 1x), for the vision check; null when it cannot be. */
async function render(operations) {
  try {
    // in plans of at most 50 operations, as the engine takes them (a look past 50 is never left without its look)
    let slate = { options: { name: 'Preview' }, nodes: [] }
    for (const plan of plansOf(operations, 'Preview')) slate = applyNewPlan(slate, plan, { requireMatches: false }).slate
    const out = await makeSlateFile(slate, { format: 'png', scale: 1 })
    return Buffer.from(out.bytes)
  } catch (error) {
    console.warn('[infographics] preview not rendered:', error.message)
    return null
  }
}

/**
 * The hero picture, from the connection bound to images.accent (or what it follows), as one metered agent request
 * (infographic-hero: the free agent allowance first), stored as a photo is. shareId: the slate it is for.
 * → { url, width, height, model, key } | { refused, message, status? }
 */
async function makePictureWith(storePicture, principal, { prompt, width, height, shareId }) {
  const userId = principal.userId
  // first of all: no student's words go out for a picture, also where the school lets them make infographics; and none for
  // anybody's infographic on a class slate, whose words may be a student's (classroom/outside-search.mjs unasked)
  const kept = await agentMakingRefusal({ userId, shareId })
  if (kept) return { refused: 'policy', status: 403, message: kept }
  const chosen = await resolveRequestConnection({ feature: REQUEST_FEATURES.hero, userId })
  if (chosen?.disabled) return { refused: 'off', message: chosen.message || HERO_WORDS.off }
  if (chosen?.gap || chosen?.error) return { refused: 'off', message: HERO_WORDS.off }
  // no connection: the built-in image service, as Generating images uses it (its key in Admin, AI control)
  const builtin = chosen?.connection ? null : await auxCredential('stability')
  if (!chosen?.connection && !builtin?.apiKey) return { refused: 'off', message: HERO_WORDS.off }
  const refused = await imagePolicyRefusal(userId, { surface: surfaceFor(REQUEST_FEATURES.hero), route: chosen, prompts: [prompt] })
  if (refused) return { refused: 'policy', status: 403, message: refused.reason }
  const model = chosen?.connection ? chosen.connection.model || chosen.connection.name || 'an image model' : 'Stability'
  const feature = METER_FEATURES.hero
  const makeWith = async (action) => {
    // the binding's image quality, else low: a hero is one picture behind a page's words (GPT Image models only)
    const made = await (chosen?.connection
      ? generateImages(chosen.connection, { prompt, width, height, quality: chosen.connection.imageQuality || HERO_QUALITY }, { fetch: guardedFetch(chosen.rules) })
      : stabilityPicture(builtin.apiKey, { prompt, width, height }).then((picture) => [picture])).catch(async (error) => {
      // no picture: ours, whoever pays, and on their bill when one was made that is no use (metering/context.mjs chargeMade)
      if (!chosen?.own) await chargeProviderCall({ ref: `infographic_hero_${Random.id()}`, provider: chosen?.connection ? chosen.provider || 'images' : 'images', model, absorbed: error.made !== true, unmade: error.made !== true, billed: error.billed !== false, refused: error.refused === true })
      throw error
    })
    const bytes = made[0]
    // a picture priced from the tokens its answer reports (GPT Image models: the model's prices in AI control);
    // a picture with no token count takes the surface's estimate (context.mjs chargeProviderCall)
    const usage = made.usage || null
    if (!chosen?.own) {
      await chargeProviderCall(usage
        ? { ref: `infographic_hero_${Random.id()}`, provider: chosen.provider || chosen.connection.type || 'images', model, usage, connection: chosen.ref ?? null }
        : { ref: `infographic_hero_${Random.id()}`, provider: chosen?.connection?.provider || 'images', model })
    }
    // written again from its pixels as every photo is (no metadata), at its true size. If it can't be, or can't be
    // stored, nobody got a picture and nobody is charged (whenMade)
    const cleaned = await cleanPhoto(bytes, { who: userId })
    const stored = await storePicture({ userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext }).catch((error) => {
      console.error('[infographics] a picture could not be stored', error.message)
      throw new ImageConnectionError('The picture could not be saved.', { made: true })
    })
    return { url: stored.url, key: stored.key, width: cleaned.width, height: cleaned.height, model, bill: billNow(), cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
  }
  try {
    return await runAIAction({ feature, kind: 'ai', estimateMicros: actionEstimateMicros(feature), userId, whenMade: HERO_WHEN_MADE }, (action) => makeWith(action).catch((error) => { throw unmade(error, action) }))
  } catch (error) {
    const refusal = meterRefusal(error)
    if (refusal instanceof InfographicError) return { refused: 'allowance', status: refusal.status, message: refusal.message, ...(refusal.details && { details: refusal.details }) }
    if (error instanceof ImageConnectionError && error.outage && !chosen?.own) {
      console.error('[infographics] the image service is out:', model, error.message)
      return { refused: 'failed', status: 502, message: `${nothingMadeWords(PICTURES_OUT, { ...error.unmade, again: false })} Try again later.` }
    }
    if (error instanceof ImageConnectionError) return { refused: 'failed', status: 502, message: nothingMadeWords(whyNoPicture(error, model, chosen?.own ? (chosen.scope === 'team' ? 'team' : 'me') : null), error.unmade || {}) }
    // (the picture was made but could not be read here)
    if (error?.name === 'PhotoRefused') return { refused: 'failed', status: error.status, message: nothingMadeWords(error.message, error.unmade || {}) }
    throw error
  }
}

// The built-in image service's picture (methods/stabilityai.js makes it the same way for Generating images): one
// picture at the hero's shape, sides a multiple of 64 from 256 to 1024. → Buffer
const side = (n) => Math.min(1024, Math.max(256, Math.round(n / 64) * 64))
function stabilityPicture(apiKey, { prompt, width, height }) {
  const scale = 1024 / Math.max(width, height, 1)
  return askImageService({
    endpoint: Meteor.settings.stabilityai?.endpoint || aiProviders.stabilityai.endpoint, apiKey, prompts: [prompt], width: side(width * scale), height: side(height * scale),
  }, { fetch })
}

/** deps.infographics. storePicture: deps.photos.store (the editor's upload names, so the note's photo is allowed). */
export function createInfographicsService({ storePicture }) {
  return {
    // the operator's settings.infographics, then the administrator's values in AI control (its global state's infographics)
    config: () => infographicsConfig(Meteor.settings, snapshotHolder.current()?.state?.infographics || null),
    heroUses: {
      /** Takes one more picture for key when fewer than max were made. → the count now, or null at the cap */
      async take(key, max) {
        try {
          const row = await InfographicHeroUses.rawCollection().findOneAndUpdate(
            { _id: key, count: { $lt: max } },
            { $inc: { count: 1 }, $set: { updatedAt: new Date() } },
            { upsert: true, returnDocument: 'after' }
          )
          const doc = row && Object.hasOwn(row, 'ok') && Object.hasOwn(row, 'value') ? row.value : row
          return Number.isInteger(doc?.count) ? doc.count : null
        } catch (error) {
          // at the cap the filter misses and the upsert meets the existing count
          if (error?.code === 11000) return null
          throw error
        }
      },
      /** Gives a taken picture back (it was refused, failed or not placed). */
      async give(key) {
        await InfographicHeroUses.rawCollection().updateOne({ _id: key, count: { $gt: 0 } }, { $inc: { count: -1 }, $set: { updatedAt: new Date() } })
      },
    },
    /** One model call on the plan surface (infographic) or the vision check (infographic-critique). */
    ask: (principal, request, which) => req({ feature: REQUEST_FEATURES[which] || REQUEST_FEATURES.plan, ...request, userId: principal.userId }),
    /**
     * What one plan may cost, before its first call (cost.mjs): every call at the price of the model its part is bound
     * to, with the caps it is sent with. → cost.mjs runEstimate's
     */
    async runEstimate(principal, { sourceChars, brief, config }) {
      const [plan, critique] = await Promise.all([routeOf(principal.userId, 'plan'), routeOf(principal.userId, 'critique')])
      return runEstimate({ sourceChars, brief, config, reasoningEffort: effortFor({ said: plan?.connection?.reasoningEffort, model: plan?.connection?.model, feature: REQUEST_FEATURES.plan }), prices: { plan: priceOf(plan), critique: priceOf(critique) }, caps: capsFor(config, { plan: plan?.connection, critique: critique?.connection }) })
    },
    /**
     * fn's model calls as one metered agent request. estimate (runEstimate's): the run starts when startMicros is
     * left, the meter sets aside what it aims for or what is left when that is less, and fn is given what it may still
     * spend and a way to ask for more (budget.mjs moneyOf), so it keeps every call inside it; an attempt that gets no answer is absorbed at one
     * call's worth, not the run's. what: the text it is made from, as a hash (metering/unmade-limit.mjs). → { value, cost }
     */
    async metered(principal, _which, fn, estimate = null, what = null) {
      const feature = METER_FEATURES.plan
      const priced = estimate && Number.isFinite(estimate.startMicros)
        ? { fitsHold: true, estimateMicros: estimate.startMicros, ceilingMicros: estimate.ceilingMicros, freeHoldMicros: estimate.holdMicros, perCallMicros: estimate.perCallMicros, mostMicros: estimate.mostMicros }
        : { estimateMicros: actionEstimateMicros(feature) }
      try {
        return await runAIAction({ feature, kind: 'ai', ...priced, userId: principal.userId, whenMade: { ...WHEN_MADE, what } }, async (action) => {
          // nothing was made, so nobody is charged, and they are told so
          const value = await fn(moneyOf(action, estimate, raiseAction)).catch((error) => { throw unmade(error, action) })
          return { value, cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
        })
      } catch (error) {
        throw meterRefusal(error, estimate)
      }
    },
    readUrl,
    render,
    plans: {
      put: (userId, plan, key = null) => keptPlans.put(userId, plan, { key, bill: billNow() }),
      /** The same page put another way by code alone (no-source.mjs): it is paid for with the plan it came from, and costs nothing of its own. */
      putLike: async (userId, plan, planId = null) => keptPlans.put(userId, plan, { bill: planId ? await keptPlans.billOf(planId) : null }),
      find: keptPlans.find,
      get: keptPlans.get,
      /**
       * A plan nobody will use (of this person, when userId is given) gives back what it holds. In a request that tries
       * again, the next try takes its place in the day's failures. canceled, since: kept.mjs drop. → whether it did
       */
      drop(planId, options = {}) {
        const running = currentAIAction()
        return keptPlans.drop(planId, { ...options, ...(running && !running.finished && { failed: () => { failedTry(triesOf(running)) } }) })
      },
      discard(userId, planId, options = {}) { return this.drop(planId, { ...options, userId }) },
      /** The same for the plans of a preview nobody will keep. One that was kept, or placed another look of, stays paid for. → whether any did */
      async giveBack(userId, planIds = [], options = {}) {
        let given = false
        for (const planId of planIds) {
          try { given = await this.discard(userId, planId, options) || given } catch (error) { console.error('[infographics] a plan could not be given back yet', error.message) }
        }
        return given
      },
      /** Their finished pages are sent to their person, all or none (kept.mjs shownAll). → words where that is charged, kept or not, else ''; null: one is gone, and none must be sent */
      async shownAll(planIds) {
        // the person has it: an error here is ours, and the bill waits with its plan
        const charged = await keptPlans.shownAll(planIds).catch((error) => { console.error('[infographics] a preview could not be marked as shown', error.message); return [] })
        const pays = charged?.find(Boolean)
        return !charged ? null : pays ? shownCharged(pays) : ''
      },
      shown(planId) { return this.shownAll([planId]) },
      /** What placing a look of this plan costs its person, in words for the picker; '' when it is paid for, or nobody is charged. */
      placing: async (planId) => placingWords(await keptPlans.billOf(planId).then((bill) => (bill ? bills.payerOf(bill) : null)).catch(() => null) ?? {}),
      /** Who would pay for a plan that is not paid for yet: { route, inside }, or null (paid, or nobody is charged). */
      async payer(planId) {
        const bill = await keptPlans.billOf(planId)
        return bill ? bills.payerOf(bill) : null
      },
      /**
       * This plan was refused in a request that may plan it again: its bill goes back when that starts (when-made.mjs
       * open). refused false: it is used after all (its numbers got their yes).
       */
      async refused(planId, refused = true) {
        const running = currentAIAction()
        if (!running || running.finished) return
        const tries = triesOf(running)
        const bill = refused || tries.refused.length ? await keptPlans.billOf(planId) : null
        tries.refused = tries.refused.filter((id) => id !== bill)
        if (bill && refused) tries.refused.push(bill)
      },
    },
    landing: keptPlans.landing,
    makePicture: (principal, request) => makePictureWith(storePicture, principal, request),
    newId: () => Random.id(),
    // AppA's compiler and model, AppB's themes (docs/infographics-contract.md §9 cross-builder calls)
    compile,
    compileVariants,
    relayout,
    checkContent,
    themeById,
  }
}
