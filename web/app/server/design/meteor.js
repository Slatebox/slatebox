// The Meteor side of designs made in steps (README.md here): the model calls on their three bindings (AI control names
// the models, never this code), one metered request a design (meter feature design), the server's own painter, and the
// collection a run is kept in. What a page may call is in methods/canvas-conversation.js.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import req from '../methods/ai/req'
import { resolveRequestConnection, surfaceOffFor } from '../methods/ai/ai-settings'
import { costApart, holdCharges, meterOn, runAIAction, settleCharges } from '../metering/context.mjs'
import { aiPrice } from '../metering/prices.mjs'
import { snapshotHolder } from '../ai-control/index.mjs'
import { tooDear } from './budget.mjs'
import { designOn } from '../../imports/api/common/design/flag.mjs'
import { designConfig, stepsFor } from './config.mjs'
import { examplesFor } from './examples.mjs'
import { pictureOf, pixelsOf } from './picture.mjs'
import { oldWay } from './route.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { askedPicture } from './picture-of.mjs'
import { behind, servedWith } from './ready/gathered.mjs'
import { bareIn } from './ready/bare.mjs'
import { asOne, madeByRule, pastedIn, servedAgain, servedBy } from './ready/make.mjs'
import { createPageRecords } from './ready/records.mjs'
import { layoutOf } from './ready/edit.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createRunStore } from './run-store.mjs'
import { createDesignRuns } from './runs.mjs'
import { LOGO_BYTES, LONG, createTeamLogo } from './team-logo.mjs'
import { OrganizationSettings, Slates } from '../../imports/api/common/models'
import { currentLogo } from '../../imports/api/common/brandSettings.mjs'
import { LOOK_SIDE } from '../../imports/api/common/design/logo-look.mjs'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { readStoredObject, storedFileKey } from '../common/fileStore'
import { fetchPublicImage } from '../common/safe-fetch.mjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { photoStore } from '../photos/store'

const DesignRuns = new Mongo.Collection('designRuns')
const store = createRunStore(DesignRuns.rawCollection())
// what a page made from a template was made of (ready/records.mjs), so that it can be laid out again
const pageRecords = createPageRecords(new Mongo.Collection('designPages').rawCollection())
export const designPages = {
  save: pageRecords.save,
  /** What the page in view lets the agent ask for beside the changes any page takes, or null. */
  layout: async (board, pageId, selection) => (designHere() ? layoutOf(await pageRecords.of(board, pageId, selection), board.nodes) : null),
}
addRemovalHooks({ accountRemoved: (userId) => Promise.all([store.forget(userId), pageRecords.forget(userId)]) })

// usual: how a drawing is made without the steps
const FEATURES = Object.freeze({ idea: 'design-idea', draw: 'design-draw', look: 'design-look', usual: 'canvas' })
const config = () => designConfig(Meteor.settings, snapshotHolder.current()?.state?.design ?? null)
const priceOf = (chosen) => aiPrice(typeof chosen?.connection?.model === 'string' && chosen.connection.model.trim() ? chosen.connection.model : null, chosen?.scope === 'server' ? { provider: chosen.provider } : null)

/** A step's route: whose connection answers it, its price where Slatebox's meter counts it, and whether it reads pictures. */
async function routeOf(userId, step) {
  const feature = FEATURES[step]
  const chosen = await resolveRequestConnection({ feature, request: { tools: step !== 'draw' }, userId }).catch(() => null)
  if (!chosen?.connection || chosen.disabled || chosen.gap || chosen.error) return null
  const seeing = step === 'idea' ? null : await resolveRequestConnection({ feature, request: { images: true }, userId }).catch(() => null)
  return { chosen, own: Boolean(chosen.own), price: chosen.own || !meterOn() ? null : priceOf(chosen), sees: Boolean(seeing?.connection && !seeing.gap && !seeing.error && !seeing.disabled) }
}

// one try each: the run has its own second tries, and its own money to keep to
const ask = (step, request, { userId, signal, timeoutMs }) => req({ feature: FEATURES[step], ...request, userId, signal, timeoutMs, infraRetries: 0, shapeRetries: 0, maxResponseValidationRetries: 0 })

/** The logo in this person's own team's brand kit, as a photo of theirs, or null (team-logo.mjs). */
export const teamLogo = createTeamLogo({
  loadUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: VIEWER_FIELDS }),
  slateOf: (id) => Slates.findOneAsync({ _id: id }, { fields: { orgId: 1, userId: 1 } }),
  teamBrand: async (orgId) => { const kept = await OrganizationSettings.find({ orgId, type: 'logo' }).fetchAsync(); return { logo: currentLogo(kept, 'squareLogo') ?? currentLogo(kept, 'primaryLogo') } },
  classCopy: async (of) => Boolean((await classCopyMark(of)).classCopy),
  // (one from before logos were uploaded here is at an address of its own)
  read: async (url) => { const key = storedFileKey(url); return key ? readStoredObject(key, LOGO_BYTES) : (await fetchPublicImage(url, { maxBytes: LOGO_BYTES, timeoutMs: 8000 })).bytes },
  draw: renderSvgToPng, smaller: async (bytes, who) => (await drawPicture(bytes, { who, maxSide: LONG, as: 'png' })).data, look: (bytes, who) => drawPicture(bytes, { who, maxSide: LOOK_SIDE, as: 'raw' }), photos: photoStore,
})

const runs = createDesignRuns({
  store, teamLogo,
  metered: (opts, fn) => runAIAction({ feature: 'design', kind: 'ai', designs: true, ...opts }, fn),
  holdCharges, settleCharges, costApart,
  ask,
  picture: pictureOf, pixels: pixelsOf, examples: examplesFor, pages: designHere,
})

/** The templates a design is made from, or null: the switch (settings.design.templates, on unless it says false) and what there is. */
export const servedHere = (design, board, more = {}) => (designHere() && Meteor.settings?.design?.templates !== false ? servedBy(design, { turn: turnOf(board?._id), ...more }) : null)
const turnOf = (id) => [...String(id ?? '')].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7)
// how much room one of them takes beside the next: a newsletter may have a second page, a card has its inside and back
const WIDE = { news: 2.1, list: 2.1, card: 3.25 }

/** Whose agent writes the words of a finished page for this person, or null: then most kinds are drafted as they are without templates (ready/door.mjs). */
async function writerFor(userId) {
  const [route, off] = await Promise.all([routeOf(userId, 'idea'), surfaceOffFor({ feature: FEATURES.idea, userId })])
  // (their own AI draws for them and this step has none of theirs: it is not moved to this server's)
  return off || (route && !route.own && (await routeOf(userId, 'usual'))?.own) ? null : route
}
export const writesPages = async (userId) => Boolean(await writerFor(userId))

/**
 * Starts a design from finished templates (ready/README.md), or null when none of them makes this. No step's switch turns it off, and without
 * an agent it is still a page. A drawing is asked for only where they want a picture of something we have none of (picture-of.mjs). Throws the meter's refusal, and what slot() throws.
 */
async function startReady({ id, user, teamId, board, shareId, message, design: request, slot, choose, beside = false }) {
  // (several pages of one kind are drawn by the conversation's agent, page by page)
  const asked = asOne(request)
  if (!asked) return null
  const recent = await store.recent(user._id).catch(() => [])
  const again = asked.again?.record ?? asked.ready?.record
  const { design: whole, served } = again ? { design: asked, served: { ...servedAgain(again), ...(asked.again ? {} : { page: asked.page }) } } : servedWith(behind(asked, asked.gave?.earlier.length ? [...await store.given(user._id, board._id).catch(() => []), ...await pageRecords.wordsOn(board._id).catch(() => [])] : []), (one) => servedHere(one, board, { recent: [...recent, ...(asked.ready?.used ?? [])] }))
  if (!served?.offered) return null
  const design = bareIn(pastedIn(whole, served), served)
  // (its words are there already: nobody is asked, and nobody pays)
  const idea = design.ready ? null : await writerFor(user._id)
  // (nobody to write it, and nothing we make by rule: it goes on below, as it does without templates. So does everything of a person whose
  // own AI draws for them: it is asked first, and never told that it could not write)
  if (!idea && !design.ready && !design.again && ((await routeOf(user._id, 'usual'))?.own || !madeByRule(design, served))) return null
  // (whoever's AI writes the words draws the picture too: one of the two is never moved to the other's)
  const asksPicture = idea && !again && askedPicture(design)?.thing === null
  const [draw, look, drawOff] = asksPicture ? await Promise.all([routeOf(user._id, 'draw'), routeOf(user._id, 'look'), surfaceOffFor({ feature: FEATURES.draw, userId: user._id })]) : []
  const drawing = draw && !drawOff && Boolean(draw.own) === Boolean(idea.own) ? draw : null, looking = drawing && look && Boolean(look.own) === Boolean(idea.own) ? look : null
  const page = design.again ? design.page : { ...served.page, wide: Math.round(served.page.width * (WIDE[served.family] ?? 1)) }
  const { done } = await runs.start({ id, slot, choose, beside, userId: user._id, boardId: board._id, teamId, shareId, message, design: { ...design, page, label: served.kind.name.toLowerCase() }, config: config(), routes: { idea: idea ?? { own: false, price: null, chosen: null, none: true }, draw: drawing, look: looking }, served })
  return { id, label: served.kind.name.toLowerCase(), done }
}

/**
 * Starts a design in steps, or null when it goes the old way: the switch is off for this person, it is not one page the
 * steps know how to make, an administrator turned a step it can't do without off, the bound models cost more than the
 * ceiling allows (a line in the log says so), or their own AI answers drawing requests but not these steps. Throws the meter's refusal, and what
 * slot() throws (the wait between drafts). teamId: the team the page shows; without it a design has no logo of a team. lab: { examples } from lab.js, which is for staff on a test site.
 */
export async function startDesign({ id, user, teamId, board, shareId, message, design, slot = async () => {}, lab = null, choose = false }) {
  if (!lab) {
    const ready = await startReady({ id, user, teamId, board, shareId, message, design, slot, choose })
    if (ready) return ready
  }
  const values = config()
  const emails = (user?.emails ?? []).filter((email) => email?.verified).map(({ address }) => String(address).toLowerCase())
  // (a switch below the design studio's own: off with it, whatever it says itself)
  if (!(lab || (designOn(process.env, Meteor.settings) && stepsFor(values, { emails }))) || oldWay(design) || (design.pieces && !designHere())) return null
  const [idea, draw, look, ...off] = await Promise.all([routeOf(user._id, 'idea'), routeOf(user._id, 'draw'), routeOf(user._id, 'look'), ...['idea', 'draw'].map((step) => surfaceOffFor({ feature: FEATURES[step], userId: user._id }))])
  if (!idea || !draw || off.some(Boolean)) return null
  // someone whose own AI draws for them is never moved to this server's, with its allowance, by the switch
  if (!(idea.own && draw.own) && (await routeOf(user._id, 'usual'))?.own) return null
  const dear = tooDear(values, { idea: idea.price, draw: draw.price })
  if (dear) { console.warn('[design] made the older way:', dear); return null }
  // a request their own AI pays for sends nothing to this server's: without a look of their own, code chooses
  const looking = look && (look.own || !idea.own) ? look : null
  const { done } = await runs.start({ id, slot, choose, beside: Boolean(lab), trial: lab?.examples === true, ...(lab && !lab.examples && { withoutExamples: true }), userId: user._id, boardId: board._id, shareId, message, design, config: looking ? values : { ...values, looks: false }, routes: { idea, draw, look: looking ?? { own: false, price: null, sees: false } } })
  return { id, label: design.label, done }
}
/**
 * One call of a step by itself, for the workbench (door.mjs): sent as a run sends it, on the step's own model, and paid as
 * a run that came to nothing is. It is the site's own cost and takes none of the person's free requests.
 */
export async function askStep(step, request, userId) {
  const { callSeconds, ceilingMicros } = config()
  const over = new Error('nothing was made of it')
  let answer
  await runAIAction({ feature: 'design', kind: 'ai', userId, ceilingMicros }, async () => {
    holdCharges()
    try { answer = await ask(step, request, { userId, timeoutMs: callSeconds * 1000 }) } finally { await settleCharges(false) }
    throw over
  }).catch((error) => { if (error !== over) throw error })
  return answer
}
export const designRuns = runs
/** How many changes to a presentation that changed nothing are free today (methods/presentationReply.mjs). No design counts here: one that came to nothing is never charged. */
export const freeTries = Object.freeze({ count: (userId) => store.unmade(userId), add: (userId) => store.addUnmade(userId), most: () => config().freeMisses })
export const designCeiling = () => config().ceilingMicros
/** Why this person's designs would go the older way for their price, or null (the lab says it). */
export async function designTooDear(userId) {
  const [idea, draw] = await Promise.all([routeOf(userId, 'idea'), routeOf(userId, 'draw')])
  return idea && draw ? tooDear(config(), { idea: idea.price, draw: draw.price }) : null
}
