// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One way a known change becomes a proposal for an action card, whoever asked: a person or an agent
// asking an invited agent in words (service.mjs callNow), or anyone running a place entry (places.run:
// "Make a Gamma version" in the Present menu). The rules are the same on every path:
//   - A change made from the slate's notes (write.content: Gamma's inputText) is filled by Slatebox with
//     the text of the notes its agent may see (the selected ones when there are), frozen when asked,
//     never a planner's or a caller's words. With none to send, nothing is proposed (missing says why).
//   - The write's fixed arguments (Gamma's format) are never overridden.
//   - A card shows everything it sends, or it is not proposed (fitsOnCard).
//   - Destructive by its tool, or by its own arguments (an update that closes or cancels): marked, so
//     it never runs without a person, and a place entry never offers one at all.
//   - One that can spend or move money (money.mjs): marked, so only its connection's owner sees and
//     approves it, and a place entry never offers one. One with a card number or a postal address in
//     it is never proposed.
import { CONTEXT_LEVELS } from './context.mjs'
import { fitsOnCard, notesContent } from './outside.mjs'
import { destructiveArgs, plainText } from './tools.mjs'
import { judgeCall } from './money.mjs'
import { nestArgs } from './agent-plans.mjs'

/**
 * The text a change made from the slate sends (write.content): the notes the agent may see, the
 * selected ones when there are. -> { text, words } (words: what its card says it sends), or
 * { missing } (plain words: why there is nothing to send, and how to change It may see).
 */
export function slateContent(packed, selection = [], doc = {}) {
  const name = plainText(doc?.name, 40) || 'This agent'
  const level = CONTEXT_LEVELS.includes(doc?.contextLevel) ? doc.contextLevel : 'request'
  const notes = Array.isArray(packed?.notes) ? packed.notes : []
  const wanted = new Set((Array.isArray(selection) ? selection : []).filter((id) => typeof id === 'string'))
  const chosen = notes.filter((note) => wanted.has(packed?.aliases?.[note.ref]))
  const { text, notes: count } = notesContent(chosen.length ? chosen : notes)
  if (!count) {
    if (level === 'request') return { missing: `${name} sees only what you type, so it has no notes to work from. Open ${name} in Agents under the canvas, set It may see to the notes you select or every note on this slate, then ask again.` }
    if (level === 'selection') return { missing: `Select the notes for ${name} to use, then ask again.` }
    return { missing: `This slate has no notes with words for ${name} to use yet.` }
  }
  const where = chosen.length ? (count === 1 ? 'the selected note' : `${count} selected notes`) : `${count === 1 ? 'one note' : `${count} notes`} on this slate`
  // Frozen when asked: the card sends these words, not the notes as they read when it is approved.
  return { text, words: `the text of ${where} as they read when this was asked (${text.length.toLocaleString('en-US')} characters)` }
}

/**
 * The arguments a known change always sends: its fixed ones (write.args, a dotted key naming an
 * object's field: nestArgs, feat/gamma-embed) and, for one made from the slate's notes, those notes in
 * its content argument. null when it has neither.
 */
export const knownWriteArgs = (write, content = null) =>
  write?.args || content ? { ...nestArgs(write?.args || {}), ...(content && write?.content && { [write.content]: content.text }) } : null

/**
 * One call of a change as a proposal (an action card's makings), or why not:
 *   { proposal: { tool, args, hash, title, destructive, money?, unsure?, write, content? } }, { refused: 'too_long' },
 *   or { refused: 'private', say } (a card number or a postal address: say is why, in plain words).
 * address: its server's.
 * tool: the allowed tool's definition (its hash is what approving checks again); filled: the notes
 * Slatebox filled in ({ key, words }), named on the card by count.
 */
export function proposalOf({ tool, args, write = null, filled = null, address = null }) {
  const verdict = judgeCall(tool, args, address)
  if (verdict.refused) return { refused: 'private', say: verdict.refused }
  // Shown in full or not proposed: a card never sends what it does not show.
  if (!fitsOnCard(args, write?.fields || {}, filled)) return { refused: 'too_long' }
  return { proposal: { tool: tool.name, args, hash: tool.hash, title: tool.title, destructive: Boolean(tool.destructive) || destructiveArgs(args), ...(verdict.money && { money: true }), ...(verdict.unsure && { unsure: true }), write, ...(filled && { content: filled }) } }
}

/**
 * A known change proposed with no planner (a place entry: a click has no words): its fixed arguments,
 * the notes it is made from (write.content), and the few values the entry fills itself (extra: the
 * title from the slate's name). -> { proposal } | { missing } | { refused }.
 *   doc     the invited agent (its name and It may see)
 *   write   the recipe's known change (checkAgentPlan)
 *   tool    the allowed tool it calls (from reconcile: writable, with the consented hash)
 *   packed  the slate as the agent may see it (context.mjs packContext); ids: the selection
 */
export function proposeKnownWrite({ doc, write, tool, packed, ids = [], extra = {} }) {
  if (!write || !tool) return { refused: 'unknown' }
  const content = write.content ? slateContent(packed, ids, doc) : null
  if (content?.missing) return { missing: content.missing }
  const filled = content ? { key: write.content, words: content.words } : null
  // The entry's own values never replace a fixed argument or the notes.
  const args = { ...extra, ...(knownWriteArgs(write, content) || {}) }
  const made = proposalOf({ tool, args, write, filled, address: doc?.address || null })
  if (made.refused) return made
  // A place entry never proposes a destructive change, whatever its arguments say.
  if (made.proposal.destructive) return { refused: 'destructive' }
  if (made.proposal.money) return { refused: 'money', ...(made.proposal.unsure && { unsure: true }) }
  return made
}
