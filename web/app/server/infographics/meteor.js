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
import { runAIAction, chargeProviderCall } from '../metering/context.mjs'
import { actionEstimateMicros, aiPrice } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { SITE_USER_AGENT } from '../common/site-reader.mjs'
import { readApart } from '../common/page-pool.mjs'
import { makeSlateFile } from '../actions/slate-export.mjs'
import fetch from 'node-fetch'
import { auxCredential, guardedFetch, resolveRequestConnection } from '../methods/ai/ai-settings'
import { aiProviders } from '../config/index.cjs'
import { generateImages } from '../methods/ai/image-connection.mjs'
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
import { snapshotHolder } from '../ai-control/index.mjs'
import { infographicsOn } from '../../imports/api/common/infographics/flag.mjs'

// Infographics are off unless the operator turns them on (flag.mjs); the page reads the same answer.
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.infographics = { ...(Meteor.settings.public.infographics || {}), on: infographicsOn(process.env, Meteor.settings) }

const PLAN_MINUTES = 30
const PAGE_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown']
const InfographicPlans = new Mongo.Collection('infographicPlans')
// Hero pictures made per infographic (slate share id and its frame note), kept here and not in the slate's record, which
// its editors can rewrite: the cap holds whatever the record says, and a count is taken before a picture is made.
const InfographicHeroUses = new Mongo.Collection('infographicHeroUses')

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
const meterRefusal = (error, estimate = null) => error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status)
  ? new InfographicError(402, error.error, [error.reason || 'The agent could not do this just now.', error.details?.pay ? costWords(estimate, error.details.pay) : ''].filter(Boolean).join(' '), refusalDetails(error) || undefined)
  : error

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
  try {
    return await runAIAction({ feature, kind: 'ai', estimateMicros: actionEstimateMicros(feature), userId, allOrNothing: true }, async (action) => {
      // the binding's image quality, else low: a hero is one picture behind a page's words (GPT Image models only)
      const made = chosen?.connection
        ? await generateImages(chosen.connection, { prompt, width, height, quality: chosen.connection.imageQuality || HERO_QUALITY }, { fetch: guardedFetch(chosen.rules) })
        : [await stabilityPicture(builtin.apiKey, { prompt, width, height })]
      const bytes = made[0]
      // a picture priced from the tokens its answer reports (GPT Image models: the model's prices in AI control);
      // a picture with no token count takes the surface's estimate (context.mjs chargeProviderCall)
      const usage = made.usage || null
      const pay = (more) => (chosen?.own ? null : chargeProviderCall({
        ref: `infographic_hero_${Random.id()}`, model, ...more,
        ...(usage ? { provider: chosen.provider || chosen.connection.type || 'images', usage, connection: chosen.ref ?? null } : { provider: chosen?.connection?.provider || 'images' }),
      }))
      let cleaned
      let stored
      try {
        // written again from its pixels as every photo is (no metadata), at its true size
        cleaned = await cleanPhoto(bytes, { who: userId })
        stored = await storePicture({ userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext })
      } catch (error) {
        // Nobody got a picture. A free request goes back and what it cost counts on the day (runAIAction allOrNothing);
        // for one paid with credits, Slatebox pays.
        await pay(action?.hold?.agent ? {} : { absorbed: true })
        throw error
      }
      await pay()
      return { url: stored.url, key: stored.key, width: cleaned.width, height: cleaned.height, model, cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
    })
  } catch (error) {
    const refusal = meterRefusal(error)
    if (refusal instanceof InfographicError) return { refused: 'allowance', status: 402, message: refusal.message, ...(refusal.details && { details: refusal.details }) }
    if (error?.name === 'ImageConnectionError' || error?.constructor?.name === 'ImageConnectionError') return { refused: 'failed', status: 502, message: `${model}: ${error.message}` }
    // (the picture was made but could not be read here: nothing was charged)
    if (error?.name === 'PhotoRefused') return { refused: 'failed', status: error.status, message: error.message }
    throw error
  }
}

// The built-in image service's picture (methods/stabilityai.js makes it the same way for Generating images): one
// picture at the hero's shape, sides a multiple of 64 from 256 to 1024. → Buffer
const side = (n) => Math.min(1024, Math.max(256, Math.round(n / 64) * 64))
async function stabilityPicture(apiKey, { prompt, width, height }) {
  const scale = 1024 / Math.max(width, height, 1)
  const response = await fetch(Meteor.settings.stabilityai?.endpoint || aiProviders.stabilityai.endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: apiKey },
    body: JSON.stringify({ width: side(width * scale), height: side(height * scale), text_prompts: [{ text: prompt, weight: 1 }] }),
  })
  const json = await response.json().catch(() => null)
  const b64 = json?.artifacts?.[0]?.base64
  if (!response.ok || typeof b64 !== 'string') throw Object.assign(new Error(json?.message || `The image service answered HTTP ${response.status}.`), { name: 'ImageConnectionError' })
  return Buffer.from(b64, 'base64')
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
     * to, with the caps it is sent with. → { mostMicros, typicalMicros, perCallMicros, calls }
     */
    async runEstimate(principal, { sourceChars, config }) {
      const [plan, critique] = await Promise.all([routeOf(principal.userId, 'plan'), routeOf(principal.userId, 'critique')])
      return runEstimate({ sourceChars, config, reasoningEffort: plan?.connection?.reasoningEffort, prices: { plan: priceOf(plan), critique: priceOf(critique) }, caps: capsFor(config, { plan: plan?.connection, critique: critique?.connection }) })
    },
    /**
     * fn's model calls as one metered agent request. estimate (runEstimate's): the meter holds the run's most and lets
     * it reach it, so a run that cannot be covered is refused before anything is sent and one that starts finishes;
     * an attempt that gets no answer is charged one call's worth, not the run's. → { value, cost }
     */
    async metered(principal, _which, fn, estimate = null) {
      const feature = METER_FEATURES.plan
      const priced = estimate && Number.isFinite(estimate.mostMicros)
        ? { estimateMicros: Math.max(estimate.mostMicros, actionEstimateMicros(feature) || 0), ceilingMicros: estimate.mostMicros, perCallMicros: estimate.perCallMicros }
        : { estimateMicros: actionEstimateMicros(feature) }
      try {
        return await runAIAction({ feature, kind: 'ai', ...priced, userId: principal.userId, allOrNothing: true }, async (action) => {
          const value = await fn()
          return { value, cost: { route: action?.route || 'unmetered', micros: Math.round(action?.spentMicros || 0) } }
        })
      } catch (error) {
        throw meterRefusal(error, estimate)
      }
    },
    readUrl,
    render,
    plans: {
      async put(userId, plan, key = null) {
        const _id = Random.id(17)
        await InfographicPlans.rawCollection().insertOne({ _id, userId, plan, ...(key && { key }), createdAt: new Date(), expiresAt: new Date(Date.now() + PLAN_MINUTES * 60000) })
        return _id
      },
      /** The newest plan made for the same sources (plan.mjs planKeyOf), or null. → { planId, plan } */
      async find(userId, key) {
        const row = await InfographicPlans.rawCollection().findOne({ userId, key, expiresAt: { $gt: new Date() } }, { sort: { createdAt: -1 } })
        return row ? { planId: row._id, plan: row.plan } : null
      },
      async get(userId, planId) {
        const row = await InfographicPlans.rawCollection().findOne({ _id: planId, userId, expiresAt: { $gt: new Date() } })
        return row?.plan || null
      },
    },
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
