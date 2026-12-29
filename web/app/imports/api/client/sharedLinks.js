// Shared links from the app's own screens: the actions of server/actions/links.mjs, as this person. Their click is their yes.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import CONSTANTS from '../common/constants'
import { LINK_CARD_WORDS } from '../common/shared-links/link-view.mjs'
import { savesAnswered, savesWaiting } from './connectionWatch'

const CHANGED = 'slate_changed' // (the server's word for it too: server/shared-links/core.mjs mayPutPictures)

const callAction = (action, input) => Meteor.callAsync(action, input, { idempotencyKey: Random.id(24) })

export const slateLinks = (shareId) => Meteor.callAsync('links.get', { shareId })
export const myLinks = () => Meteor.callAsync('links.list', {}).then((answer) => answer.links)
export const turnOffLink = (linkId) => callAction('links.turnOff', { linkId })

/**
 * Make the slate's link, or put the slate as it is now behind the one it has. engine: the slate open on this page, when it
 * is: what the server's own drawing leaves out (photos, shadows, glows, some fonts) is drawn here. A picture that cannot be
 * sent changes nothing: the server's stands, and the answer says what it leaves out.
 */
export async function shareLink({ shareId, engine = null, ...choices }) {
  const seen = await readyToShare(engine)
  const answer = await callAction('links.share', { shareId, ...choices })
  return withOwnPictures(engine, shareId, answer, seen)
}

/** The slate open here, as its notes, its lines and its background say it: the same words, the same drawing. */
function looksOf(engine) {
  const kept = engine?.exportJSON?.()
  const { options = {}, nodes = [] } = (typeof kept === 'string' ? JSON.parse(kept) : kept) || {}
  return JSON.stringify([options.containerStyle ?? null, options.style ?? null, nodes])
}

/**
 * As the person says yes: what they see is what their link may show. → the slate as they saw it, for withOwnPictures.
 * What the link shows is the slate as it is saved, so a change of theirs still on its way is waited for, a little while; one
 * of a teammate's that comes in meanwhile is asked about before anything is made.
 */
export async function readyToShare(engine) {
  if (!engine) return null
  const seen = looksOf(engine)
  if (savesWaiting()) {
    await savesAnswered(10000)
    if (looksOf(engine) !== seen) throw Object.assign(new Error(LINK_CARD_WORDS.moved), { reason: LINK_CARD_WORDS.moved })
  }
  return seen
}

/**
 * What links.share answered, once this browser's own pictures stand where the server's left something out. seen: readyToShare's.
 * A slate changed since the yes is not drawn: the link keeps the server's pictures of what was agreed to, and link.moved asks
 * whether to bring it up to date.
 */
export async function withOwnPictures(engine, shareId, answer, seen) {
  const sent = engine && answer?.link && await sendPictures(engine, answer.link, seen).catch((error) => (error?.error === CHANGED ? CHANGED : false))
  if (!sent) return answer
  const now = await slateLinks(shareId).catch(() => answer)
  return sent === CHANGED && now?.link ? { ...now, link: { ...now.link, moved: true } } : now
}

/** The slate's own pictures, drawn in this browser, for the link just made, where the server's leave something out (leftOut: links.share's
 * answer says so). engine: the slate open here; the server takes them only when it is the link's own (drawnFrom). → whether they were sent. */
async function sendPictures(engine, { linkId, version, forms, leftOut = [] }, seen) {
  const kept = engine.exportJSON?.()
  const { nodes = [] } = (typeof kept === 'string' ? JSON.parse(kept) : kept) || {}
  if (!leftOut.length && !nodes.some((node) => node?.options?.image && !node.options.styleRole)) return false
  if (looksOf(engine) !== seen) return CHANGED
  const { slatePictures, slatePng, slateSvg, withPictures } = await import('../../ui/common/slatePicture.mjs')
  // (kept with the link for good: with a font that did not come, the server's own pictures stay, which name the fonts they lack)
  if ((await (await import('../../ui/common/slateLetters.mjs')).lettersIn(engine)).length) return false
  const pictures = slatePictures()
  const png = await slatePng(engine, { base64: false, scale: 2 }, undefined, { pictures })
  if (!/^data:image\/png;base64,/.test(png || '')) return false
  const svg = forms.includes('svg') ? await withPictures(await slateSvg(engine), engine, { pictures }) : ''
  // (drawing takes a moment, and a teammate's change is on this screen before it is saved)
  if (looksOf(engine) !== seen) return CHANGED
  await Meteor.callAsync(CONSTANTS.methods.sharedLinks.setPictures, { linkId, version, drawnFrom: String(engine.options?.id || ''), png, ...(svg && { svg }) })
  return true
}
