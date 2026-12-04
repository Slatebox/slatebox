// Ask Slatebox transcript harness (conversational parity): a message (and an attachment) goes through the
// chat's own router (chat-intents matchChatIntent), its card is drawn as the chat draws it (chat-cards,
// rendered to HTML with no browser), and the person's clicks on the card run the card's own flow against a
// fake call(method, input) that records every registry action called. What a transcript shows: the turns
// as the chat says them, the calls in order, and the cards' HTML.
//
//   const t = transcript({ sources, answers: { 'canva.designs': {...} }, shareId })
//   const turn = await t.say('import from Canva')
//   await t.pick(turn, 'DAF1')            // the person's click on one item
//   t.calls                                // [['canva.designs', {}], ['canva.importDesign', { design, shareId, suggest }]]
import { React, renderToStaticMarkup } from '../jsx-render.mjs'
import { matchImportIntent as matchChatIntent } from '../../web/app/imports/api/common/chat-intents/import-match.mjs'
import { importReply } from '../../web/app/imports/api/common/chat-intents/import.mjs'
import { importFile, importGoogleFile, loadPicks, morePicks, runPick } from '../../web/app/imports/api/common/chat-intents/import-flow.mjs'

const { chatCard } = await import('../../web/app/imports/ui/components/chat-cards/import-cards.jsx')

/**
 * sources: the import.from sources (chatImportSources()); answers: method -> answer, or (input) => answer
 * (a function may throw a refusal { error, reason }); shareId: the open slate; Picker: the Google button.
 */
export function transcript({ sources = [], answers = {}, shareId = 'shareA', Picker = null, ConnectCard = null } = {}) {
  const calls = []
  const turns = []
  const call = async (method, input) => {
    calls.push([method, structuredClone(input)])
    const answer = answers[method]
    if (answer === undefined) throw Object.assign(new Error(`no answer for ${method}`), { error: 'not_found' })
    return typeof answer === 'function' ? answer(input) : structuredClone(answer)
  }
  const draw = (name, props) => renderToStaticMarkup(React.createElement(chatCard(name), { call, shareId, ConnectCard, Picker, ...props }))
  const outcomeTurn = (turn, outcome) => {
    turn.reply = outcome.reply
    turn.outcome = outcome
    // the chat's own rule (NativeCanvasConversation.jsx): a suggestion keeps Keep and Discard in the turn, a new slate its link
    if (outcome.kind === 'suggestion') turn.suggestion = { actionId: outcome.actionId }
    if (outcome.kind === 'slate') turn.link = { shareId: outcome.shareId }
    return turn
  }
  return {
    calls,
    turns,
    /** The person says something: the router's card (with its first load drawn), or null when it goes on to drawing. */
    async say(message, { attachment = null } = {}) {
      const intent = matchChatIntent(message, { importSources: sources, attachment })
      const turn = { message, intent, reply: intent ? importReply(intent) : null, card: intent?.card ?? null, html: '' }
      turns.push(turn)
      if (!intent) return turn
      if (intent.card === 'picker') {
        turn.source = intent.params.source
        turn.picks = await loadPicks(turn.source, call)
        turn.html = draw('picker', { source: turn.source, initial: turn.picks })
      } else if (intent.card === 'file') {
        turn.html = draw('file', { attachment: null })
        if (intent.params.attachment) outcomeTurn(turn, await importFile(intent.params.attachment, call, { shareId }))
      } else turn.html = draw(intent.card, {})
      return turn
    },
    /** More on a picker card: the next page joined on. */
    async more(turn) {
      turn.picks = morePicks(turn.picks, await loadPicks(turn.source, call, { more: turn.picks.more }))
      turn.html = draw('picker', { source: turn.source, initial: turn.picks })
      return turn
    },
    /** The person's click on one item of a picker card. */
    async pick(turn, id) {
      const item = turn.picks.items.find((i) => i.id === id)
      if (!item) throw new Error(`no item ${id} on the card`)
      return outcomeTurn(turn, await runPick(turn.source, item, call, { shareId }))
    },
    /** The person's click on Choose in Google Picker, and the file they chose there. */
    async chooseGoogle(turn, file) {
      return outcomeTurn(turn, await importGoogleFile(file, call, { shareId }))
    },
    /** The person chose a file on a file card. */
    async chooseFile(turn, file) {
      return outcomeTurn(turn, await importFile(file, call, { shareId }))
    },
  }
}
