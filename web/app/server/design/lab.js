// designs.lab: tries the design steps on a site made for trying things, whatever their switch says, and says what each
// design used. For this site's administrators, and only where the settings say both that this is a dev or test site (public.env) and that the lab
// is open (design.lab: true); never on production or a self-hosted server. scripts/design-proof.mjs asks for it.
//
//   designs.lab({ check: true })                    → { ready, ceilingMicros, examples, problem? }
//   designs.lab({ shareId, ask, examples: boolean }) → { state, micros, wholeSeconds, examples, tokens, calls, reason, log }, with
//                                                      the design saved on that slate. What the steps leave to the older
//                                                      way is drawn that way, as it would be for anyone (way: 'usual')
//
// designs.spent: what the calls of the person who asks cost Slatebox, for a run that has to stop at a sum. Only for a
// made-up person of such a run (spent.mjs triesThings), about themselves, and only where the lab is open.
//   designs.spent() → { micros, calls, unread, byFeature }
//
// designs.ask: one model call of a step, for a run that tries a checkout's own steps. The same people, who show the key whose
// SHA-256 is in this site's settings (design.labKey; door.mjs says why), and within what one person may ask for.
//   designs.ask({ step: 'idea' | 'draw' | 'look', request, key }) → what the step would have been answered
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { Random } from 'meteor/random'
import { designContext } from '../exec/design-draft.mjs'
import { kindIn } from './given.mjs'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { isInstanceAdmin } from '../permissions'
import { askStep, designCeiling, designRuns, designTooDear, startDesign } from './meteor'
import { labOpen } from './config.mjs'
import { createDoor, mayAsk, oddRequest } from './door.mjs'
import { spentOf, triesThings } from './spent.mjs'
import { aiCostMicros } from '../metering/prices.mjs'
import { absorbedCapReached } from '../metering/context.mjs'
import { AIAudit } from '../../imports/api/common/models'

const POLL_MS = 2000

async function spentBy(userId) {
  const rows = await AIAudit.rawCollection().find({ userId }, { projection: { engine: 1, model: 1, usage: 1, connection: 1, provider: 1, feature: 1 } }).limit(5000).toArray()
  return spentOf(rows, aiCostMicros)
}
const askThrough = createDoor({ spent: spentBy, overspent: absorbedCapReached, ask: askStep, refuse: (code, message) => new Meteor.Error(code, message) })

Meteor.methods({
  async 'designs.lab'(input) {
    check(input, { check: Match.Optional(Boolean), shareId: Match.Optional(String), ask: Match.Optional(String), examples: Match.Optional(Boolean) })
    const { check: only, shareId, ask, examples = false } = input
    if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('denied')
    if (!labOpen(Meteor.settings)) throw new Meteor.Error('unavailable')
    if (only) {
      const problem = await designTooDear(this.userId)
      return { ready: !problem, ceilingMicros: designCeiling(), examples: 0, ...(problem && { problem }) }
    }
    if (!shareId || !ask || ask.length > 4000) throw new Meteor.Error('invalid-input')
    this.unblock()
    const { userId } = this
    const { slateBase: board, canEdit } = (await resolvePresentationSlate(shareId, userId)) ?? {}
    if (!board || !canEdit) throw new Meteor.Error('unavailable')
    const id = Random.id()
    const design = designContext(kindIn(ask), ask, board, new Date(), [])
    const run = await startDesign({ id, user: await Meteor.userAsync(), board, shareId, message: ask, design, lab: { examples } })
    if (!run) {
      const answer = await Meteor.callAsync('canvasConversation.preview', shareId, ask, [], null, null)
      if (answer.reply || answer.run) return { state: 'question', way: 'usual', micros: null, wholeSeconds: null, examples: 0 }
      await Meteor.callAsync('canvasConversation.keep', shareId, answer.id)
      return { state: 'made', way: 'usual', micros: null, wholeSeconds: null, examples: 0 }
    }
    // somebody is waiting for it, as a page would be: a run nobody asks after stops
    let seen = 0
    // per-pod: asks after the one run this call waits for
    const asking = setInterval(() => { designRuns.read({ id, userId, seen }).then((now) => { seen = now?.n ?? seen }, () => {}) }, POLL_MS)
    try { await run.done } finally { clearInterval(asking) }
    // the last version is the one on their screen, and the one that is kept
    const last = await designRuns.read({ id, userId })
    const used = await designRuns.used({ id, userId })
    if (last?.state === 'made') await Meteor.callAsync('canvasConversation.keep', shareId, id, last.n)
    return { ...used, state: last?.state ?? 'none' }
  },

  async 'designs.spent'() {
    if (!this.userId || !labOpen(Meteor.settings) || !triesThings(await Meteor.userAsync())) throw new Meteor.Error('unavailable')
    return spentBy(this.userId)
  },

  async 'designs.ask'(input) {
    if (!this.userId || !mayAsk({ settings: Meteor.settings, user: await Meteor.userAsync(), key: input?.key })) throw new Meteor.Error('unavailable')
    check(input, { step: String, request: Object, key: String })
    const { step, request } = input
    const odd = oddRequest(step, request)
    if (odd) throw new Meteor.Error('invalid-input', odd)
    this.unblock()
    return askThrough({ userId: this.userId, step, request })
  },
})
