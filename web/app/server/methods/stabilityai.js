/* eslint-disable no-console */
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { check, Match } from 'meteor/check'
import { chargeMade, freeWords, runAIAction } from '../metering/context.mjs'
import { bills } from '../metering/meteor'
import { workOnOpened } from '../teams/opens-meteor.js'
import { FIXED_PRICES } from '../metering/prices.mjs'
import { aiProviders } from '../config/index.cjs'
import { auxCredential } from './ai/ai-settings'
import { guardedFetch, resolveRequestConnection } from './ai/ai-settings'
import { generateImages, ImageConnectionError, imageKind, IMAGE_TYPES, PICTURES_OUT, whyNoPicture } from './ai/image-connection.mjs'
import { askImageService } from './ai/image-service.mjs'
import { surfaceFor } from './ai/connections.mjs'
import { imagePolicyRefusal } from '../agent-policy/images.mjs'

import fetch from 'node-fetch'
import CONSTANTS from '../../imports/api/common/constants'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { storeFile } from '../common/fileStore'
import { refuseOutsideSearch } from '../classroom/outside-search-meteor.js'

const method = {}

async function uploadImage(imgBuffer, userId) {
  const now = new Date()
  const folder = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`
  // stored as what its bytes are (the built-in service sends PNG)
  const kind = imageKind(imgBuffer) || 'png'
  return storeFile({
    body: imgBuffer,
    key: `${folder}/ai_${userId}_${Random.id()}.${kind === 'jpeg' ? 'jpg' : kind}`,
    contentType: IMAGE_TYPES[kind],
  })
}

// The connection chosen for generating images (the person's, their team's or the operator's), or
// null for the built-in image service. A model that cannot make images says so.
async function imagesFromChoice(user, opts, unpaid) {
  // first of all, and for the built-in service too: no student's words go out (classroom/outside-search.mjs)
  await refuseOutsideSearch({ userId: user._id, shareId: opts.slateShareId, making: true })
  const chosen = await resolveRequestConnection({ feature: 'image-generation', userId: user._id })
  // turned off by an administrator (AI control): their message, nothing is sent
  if (chosen?.disabled) return [{ error: true, message: chosen.message || 'Making pictures is turned off by your administrator.' }]
  if (chosen?.gap || chosen?.error) return [{ error: true, message: chosen.gap?.message || chosen.error }]
  // the person's team's agent policy (enterprise code): the agent, the provider (the connection's, or the
  // built-in image service as 'other') and the words of the prompt; nothing is sent when it says no
  const refused = await imagePolicyRefusal(user._id, { surface: surfaceFor('image-generation'), route: chosen, prompts: opts.prompts })
  if (refused) return [{ error: true, message: refused.reason, code: refused.code }]
  if (!chosen?.connection) return null
  const ask = async () => (await generateImages(chosen.connection, { prompt: opts.prompts.join('\n'), width: side(opts.width), height: side(opts.height), quality: chosen.connection.imageQuality || null }, { fetch: guardedFetch(chosen.rules) }))[0]
  const who = { user, model: chosen.connection.model || chosen.connection.name, scope: chosen.scope }
  // the person's own connection costs Slatebox nothing; the operator's is counted like any generated image
  return chosen.own ? orWhyNot({ ...who, own: true }, () => storedPicture(user, ask)) : countedPicture(who, ask, unpaid)
}

// The picture, stored: only then there is one.
async function storedPicture(user, ask) {
  const bytes = await ask()
  try {
    return await uploadImage(bytes, user._id)
  } catch (error) {
    console.error('[pictures] a picture could not be stored', error.message)
    throw new ImageConnectionError('The picture could not be saved. Try again in a minute.', { made: true })
  }
}
// The answer: [address], or a row that says why there is no picture. Any other error (the meter's refusal, a pause) keeps its way.
// own: a connection of the person's, or (scope) their team's, so they read which one it is, also when it is out.
async function orWhyNot({ model, scope, own = false }, make, free = () => '') {
  try {
    return [await make()]
  } catch (error) {
    if (!(error instanceof ImageConnectionError)) throw error
    if (error.outage && !own) {
      console.error('[pictures] the image service is out:', model, error.message)
      return [{ error: true, message: [PICTURES_OUT, free(), 'Try again later.'].filter(Boolean).join(' ') }]
    }
    return [{ error: true, message: [whyNoPicture(error, model, own ? (scope === 'team' ? 'team' : 'me') : null), free()].filter(Boolean).join(' ') }]
  }
}
// How long a picture that is stored may take to be charged: a server that stops in between has charged nobody.
const WHEN_MADE = { keepMs: 5 * 60_000 }
/**
 * One picture, a request of its own wherever it is asked for: its price is set aside before anything is sent, and charged once
 * the picture is stored (metering/when-made.mjs, as an infographic's is). None, and the person pays nothing: the words say so.
 * unpaid: a Map its bill is put in instead (address → bill), by whoever knows only later whether it is of use (settlePicture).
 */
async function countedPicture(who, ask, unpaid = null) {
  let free = ''
  return orWhyNot(who, async () => {
    let bill = null
    const url = await runAIAction({ feature: 'image-generation', kind: 'imageGeneration', userId: who.user._id, apart: true, whenMade: WHEN_MADE }, async (action) => {
      bill = action?.bill?.id ?? null
      try {
        return await chargeMade({ ref: `image_${Random.id()}`, kind: 'imageGeneration', costMicros: FIXED_PRICES.imageGeneration, model: who.model }, () => storedPicture(who.user, ask))
      } catch (error) {
        free = freeWords()
        throw error
      }
    })
    if (bill && unpaid) unpaid.set(url, bill)
    else if (bill) await settlePicture(bill, true)
    return url
  }, () => free)
}

/** A picture's bill, once it is known: used, it is charged; not used, it costs the person nothing (nor when nobody says so within WHEN_MADE). */
export const settlePicture = (bill, used) => bills.settle(bill, used).catch((error) => console.error('[pictures] a bill for a picture could not be settled yet', error.message))

const side = (value) => (Number.isInteger(value) && value >= 256 && value <= 1024 ? Math.round(value / 64) * 64 : 512)

// A generated image is counted at a fixed price for a signed-in person, with a fixed engine
// and bounded sizes and prompt.
method[CONSTANTS.methods.stabilityai.generate] = async function generate(opts) {
  // (a picture takes up to a minute: the page's saves don't wait behind it)
  this.unblock()
  check(opts, Match.ObjectIncluding({ prompts: [String], width: Match.Maybe(Number), height: Match.Maybe(Number), slateShareId: Match.Maybe(String) }))
  return generateImagesFor(await Meteor.userAsync(), opts)
}

// Generated images for a signed-in person (this method, a deck's pictures), each counted. unpaid: countedPicture's.
export const generateImagesFor = (user, opts, how) => workOnOpened(user, opts.slateShareId, () => makeImages(user, opts, how))

async function makeImages(user, opts, { unpaid = null } = {}) {
  if (opts.prompts.length < 1 || opts.prompts.length > 2 || opts.prompts.some((p) => p.length > 2000)) {
    throw new Meteor.Error('invalid-prompt', 'Describe the image in one short prompt.')
  }
  if (user && !user.isAnonymous) {
    // a connection chosen for generating images answers here; without one, the built-in service below
    const chosen = await imagesFromChoice(user, opts, unpaid)
    if (chosen) return chosen
    // the Stability key an administrator added in Admin → AI control (sealed, opened for each
    // picture); no key is read from the settings file
    const key = await auxCredential('stability')
    if (!key?.apiKey) throw new Meteor.Error('images-unavailable', 'Generating images is not set up on this server. An administrator adds a Stability key in Admin → AI control.')
    return countedPicture({ user, model: 'stability' }, () => askImageService({
      endpoint: Meteor.settings.stabilityai?.endpoint || aiProviders.stabilityai.endpoint, apiKey: key.apiKey, prompts: opts.prompts, width: side(opts.width), height: side(opts.height),
    }, { fetch }), unpaid)
  }
  throw new Meteor.Error('guest', GUEST_AGENT_REASON)
}

Meteor.methods(method)
