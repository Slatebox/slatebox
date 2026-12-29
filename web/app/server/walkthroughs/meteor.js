// Walkthroughs, the Meteor side: the store (core.mjs) on its two collections, the processor
// (process.mjs) on AI control, the meter and req, and the retention job. The walkthroughs.* actions
// (server/actions/walkthroughs.mjs) reach it as deps.walkthroughs.
//
// Retention: a walkthrough is kept settings.walkthroughs.retentionDays (default 180) after it is saved,
// then it and its audio go; a recording never finished goes after six hours. A deleted slate's
// walkthroughs go with it, and a deleted account's walkthroughs with the account.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Slates } from '../../imports/api/common/models'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { aiSettings } from '../methods/ai/ai-settings'
import { connectionFetch } from '../methods/ai/endpoint-policy.mjs'
import req from '../methods/ai/req'
import { chargeProviderCall, markNothingMade, runAIAction } from '../metering/context.mjs'
import { workOn } from '../teams/working-on.mjs'
import { listenCostMicros, listenPrice } from '../metering/prices.mjs'
import { createWalkthroughs } from './core.mjs'
import { LISTEN_FEATURE, createWalkthroughProcessor } from './process.mjs'
import { SUMMARY_FEATURE, SUMMARY_TOOL_NAME, summaryRequest } from './summary.mjs'

export const SlateWalkthroughs = new Mongo.Collection('slateWalkthroughs')
export const SlateWalkthroughAudio = new Mongo.Collection('slateWalkthroughAudio')

const store = createWalkthroughs({
  walkthroughs: SlateWalkthroughs.rawCollection(),
  audio: SlateWalkthroughAudio.rawCollection(),
  newId: () => Random.id(),
  settings: () => Meteor.settings,
})

const log = { warn: (text) => console.warn(text), error: (text) => console.error(text) } // eslint-disable-line no-console

// The chapter titles and summary: the text model bound to Walkthroughs, one tool call, metered.
async function summarize({ userId, input }) {
  return runAIAction({ feature: SUMMARY_FEATURE, userId, allOrNothing: true }, async () => {
    const turn = await req({
      sdkChat: true, feature: SUMMARY_FEATURE, userId, ...summaryRequest(input), maxResponseValidationRetries: 1,
    })
    if (turn && !turn.abort && turn.toolCall?.name === SUMMARY_TOOL_NAME) return turn.toolCall.arguments
    markNothingMade()
    return null
  })
}

const processWalkthrough = createWalkthroughProcessor({
  store,
  resolveListen: ({ userId }) => aiSettings.resolveFor({ userId, feature: LISTEN_FEATURE, forRequest: true }),
  fetchFor: (url, rules) => connectionFetch(url, rules),
  meter: (opts, fn) => runAIAction(opts, fn),
  record: (action, entry) => chargeProviderCall({ ...entry, usage: { totalTokens: 0 } }),
  price: (model) => listenPrice(model),
  costMicros: listenCostMicros,
  summarize,
  slateName: async (doc) => (await Slates.findOneAsync({ _id: doc.slateId }, { fields: { 'options.name': 1 } }))?.options?.name || '',
  log,
})

export const walkthroughs = {
  ...store,
  /** Make the transcript, chapters and summary of a saved walkthrough, after the method has answered. */
  processLater(id) {
    Meteor.defer(async () => {
      const doc = await SlateWalkthroughs.findOneAsync({ _id: id }, { fields: { slateId: 1 } }).catch(() => null)
      await workOn(doc, () => processWalkthrough(id)).catch(() => {})
    })
  },
}

// A deleted slate's walkthroughs go with it; a deleted account's walkthroughs with the account.
addRemovalHooks({
  slatesRemoved: (ids) => store.removeSlates(ids),
  accountRemoved: (userId) => store.removeAccount(userId),
})

Meteor.startup(async () => {
  try {
    const raw = SlateWalkthroughs.rawCollection()
    await raw.createIndex({ slateId: 1, status: 1, createdAt: -1 })
    await raw.createIndex({ userId: 1, status: 1 })
    await raw.createIndex({ expiresAt: 1 })
    await SlateWalkthroughAudio.rawCollection().createIndex({ walkthroughId: 1, index: 1 })
  } catch (error) {
    log.warn(`[walkthroughs] indexes: ${error?.message}`)
  }
  const sweep = async () => {
    await store.sweep().catch((error) => log.warn(`[walkthroughs] retention: ${error?.message}`))
    // a transcript a restart cut off (a ship replaces the pods) gets one more try
    for (const id of await store.stale().catch(() => [])) await processWalkthrough(id).catch(() => {})
  }
  // one server: two retrying the same cut-off transcript would each transcribe it
  singleton('walkthroughs.sweep', 15 * 60 * 1000, sweep, { firstAfterMs: 60_000 })
})
