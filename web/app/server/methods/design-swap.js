// What the Swap panel asks the server (imports/ui/components/design/SwapPanel.jsx): our own drawings that suit the page, at
// once and with no agent, and three new ones drawn by the agent (server/design/swap-runs.mjs). What is chosen is put on the
// slate by the page itself, as one step to undo, and kept for later with designDrawings.keep.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { titleFrom } from 'slateboxjs/draw'
import { designAt, designDrawingOf, holdsArt } from '../../imports/api/common/design-art/brief.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { DRAWINGS_OFF, drawingsHere } from '../../imports/api/common/design/parts.mjs'
import { tooAlike } from '../../imports/api/common/design/alike.mjs'
import { SWAP_TAKES, SWAP_WORDS, thingName, titleOf } from '../../imports/api/common/design/swap.mjs'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { deps } from '../actions/mount'
import { promptText } from '../ai-control/prompts/index.mjs'
import { freeTries } from '../design/meteor'
import { createSwapRuns } from '../design/swap-runs.mjs'
import { holdCharges, runAIAction, settleCharges } from '../metering/context.mjs'
import { onSlates } from '../teams/working-on.mjs'
import { actionCeilingMicros, actionEstimateMicros } from '../metering/prices.mjs'
import { designDrawing } from '../shapes/design-drawing.mjs'
import { ShapeProblem } from '../shapes/shape-core.mjs'
import { surfaceOffFor } from './ai/ai-settings'
import { resolve } from './canvas-conversation'

const ID = /^[A-Za-z0-9]{17}$/
const plain = (text) => String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()

/** The drawing a panel is open on, with the page it is on, or the refusal. */
async function drawingAt(shareId, userId, noteId) {
  if (typeof noteId !== 'string' || !noteId || noteId.length > 200) throw new Meteor.Error('unavailable')
  const board = await resolve(shareId, userId)
  const options = (board.nodes || []).find((node) => node?.options?.id === noteId)?.options
  const drawing = options && holdsArt(options) ? designDrawingOf(options) : null
  if (!drawing) throw new Meteor.Error('gone', 'That drawing is not on the slate any more.')
  const words = (board.nodes || []).map((node) => node?.options).filter((o) => o?.pageId && o.pageId === options.pageId && !o.isComment).map((o) => plain(o.text)).filter(Boolean).join(' ').slice(0, 1000)
  return { board, options, old: { ...drawing, title: titleOf(options), fit: options.artwork.fit, align: options.artwork.align }, box: { width: Number(options.width) || 1, height: Number(options.height) || 1 }, words }
}

// One request for all three: its estimate and its most are those of as many drawings.
const runs = createSwapRuns({
  metered: (userId, fn) => runAIAction({ feature: 'shape', kind: 'ai', userId, estimateMicros: SWAP_TAKES * actionEstimateMicros('shape'), ceilingMicros: SWAP_TAKES * actionCeilingMicros('shape'), perCallMicros: actionEstimateMicros('shape') }, fn),
  holdCharges, settleCharges,
  misses: freeTries, freeMisses: freeTries.most,
  async draw({ words, how, old, n, again, who, wanted, page }, { signal }) {
    const what = words ? `${words.replace(/[.\s]*$/, '')}.` : `A drawing for a page that says “${page.slice(0, 100)}”.`
    const describe = promptText('drawing.swap', { what, how, old: old.title.slice(0, 90) }).slice(0, 600)
    try {
      const { candidates: [art] } = await deps.shapes.drawWithin(who, { describe, fresh: true, take: n + again * SWAP_TAKES, colors: [], ...(wanted && { art: wanted.art }) }, { signal })
      // one the model gave no name is called what was asked for, never the whole request
      return art && { ...art, title: art.title === titleFrom(describe) || art.title.length > 90 ? words || thingName(old.title) : art.title }
    } catch (error) {
      if (error instanceof ShapeProblem && ['rate_limited', 'drawing_too_big'].includes(error.code)) throw Object.assign(error, { said: error.message })
      throw error
    }
  },
})

Meteor.methods(onSlates({
  // Free for whoever may change the slate, a guest too. → [{ id, title, svg, tokens, fit, width, height }]
  async 'designSwap.ours'(shareId, noteId) {
    if (!designHere()) return []
    this.unblock()
    const { old, box, words } = await drawingAt(shareId, this.userId, noteId)
    const { ourDrawings } = await import('../design/our-drawings.mjs')
    return ourDrawings({ about: [old.title, words], skip: (art) => tooAlike(art, [old], box) })
  },
  // Everything that can say no does so here, before anything is drawn. words: what it should be, or '' for other ideas.
  async 'designSwap.start'(shareId, noteId, words = '') {
    if (!drawingsHere() || !deps.shapes) throw new Meteor.Error('not_available', DRAWINGS_OFF)
    if (typeof words !== 'string' || words.length > SWAP_WORDS) throw new Meteor.Error('invalid-turn', `Say what it should be in up to ${SWAP_WORDS} characters.`)
    this.unblock()
    const { board, options, old, box, words: page } = await drawingAt(shareId, this.userId, noteId)
    const user = await Meteor.userAsync()
    if (!user || user.isAnonymous) throw new Meteor.Error('guest', GUEST_AGENT_REASON)
    const off = await surfaceOffFor({ feature: 'shape', userId: user._id })
    if (off) throw new Meteor.Error('draft-unavailable', off.message)
    const who = { userId: user._id, teamId: user.orgId ?? null, isAnonymous: false }
    if (!(await deps.shapes.roomToDraw(who))) throw new Meteor.Error('rate_limited', 'You have drawn a lot this hour. Try again a little later, or use one of ours.')
    const wanted = designAt(board.nodes, { noteId }) && designDrawing(board.nodes, { noteId, pageId: options.pageId ?? null })
    const { id, free } = await runs.start({ id: Random.id(), userId: user._id, words: plain(words), old, box, who, wanted, page })
    return { id, free }
  },
  // Asked about once a second; `seen` is how many the page has. → { state, here, made, close, reason, problem? }
  async 'designSwap.progress'(id, seen = 0) {
    if (!this.userId || typeof id !== 'string' || !ID.test(id) || !Number.isInteger(seen) || seen < 0) throw new Meteor.Error('unavailable')
    this.unblock()
    const now = runs.read({ id, userId: this.userId, seen })
    if (!now) throw new Meteor.Error('unavailable', 'Those drawings are no longer being made. Press Draw it again.')
    return now
  },
  async 'designSwap.stop'(id) {
    if (!this.userId || typeof id !== 'string' || !ID.test(id)) throw new Meteor.Error('unavailable')
    return runs.stop({ id, userId: this.userId })
  },
}))

DDPRateLimiter.addRule({ type: 'method', name: 'designSwap.start', connectionId: () => true }, 6, 60000)
