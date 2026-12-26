// A conversation for the share/present cards with no browser: say() reads the words as Ask Slatebox does
// (matchSharePresent, before the drawing), opens the card, makes its autoRun, and press() presses a button. Every
// registry action a card runs and every client step is recorded, in order, with fake answers per action.
import { matchSharePresent } from '../../web/app/imports/api/common/chat-intents/share-present.mjs'
import { createCardSession, openCard, press as pressCard, runOpening } from '../../web/app/imports/api/common/chat-intents/share-present-cards.mjs'

export function createConversation({ shareId = 'share1', here = { rooms: true, live: true, places: true }, answers = {} } = {}) {
  const calls = []
  const session = createCardSession()
  const run = async (actionId, input) => {
    calls.push({ actionId, input })
    const answer = answers[actionId]
    if (answer instanceof Error) throw answer
    return typeof answer === 'function' ? answer(input) : answer ?? {}
  }
  const client = async (step, args) => { calls.push({ client: step, args }) }
  let card = null
  return {
    calls,
    session,
    get card() { return card },
    /** → the card the words open (after its autoRun), or { drawing: true } when they go on to the drawing */
    async say(words) {
      const match = matchSharePresent(words, { ...here, afterSound: session.sound })
      session.sound = match?.intent === 'present.sound'
      if (!match) return (card = { drawing: true })
      card = await runOpening(openCard(match, { shareId, session }), { run, client, session })
      return card
    },
    async press(buttonId, values = {}) {
      card = await pressCard(card, buttonId, { run, client, values: { ...card.fields, ...values }, session })
      return card
    },
    actions: () => calls.filter((c) => c.actionId).map((c) => c.actionId),
    steps: () => calls.filter((c) => c.client).map((c) => c.client),
  }
}
