// An axis board's own sentences (round 2: a timeline, an estimate, a spectrum): "Put AlexNet at 2012", "Place GPT-3 at
// 175 billion", "Set my guess to 175 billion", "Set my range to 10 to 20", "Set my answer to 70", "Take AlexNet back to
// the tray". Each is one of the engine's edits (place_card, set_value), made by the one reducer (board-chat.mjs make),
// so a sentence, a drag and an agent's exec are decided by the same rules. Read from the model only.
import { axisAnswerCards, workshopReferences } from 'slateboxjs/workshops/model'

const SCALES = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, mn: 1e6, billion: 1e9, b: 1e9, bn: 1e9, trillion: 1e12, t: 1e12 }
const NUMBER = '(-?\\d[\\d,]*(?:\\.\\d+)?)\\s*(thousand|million|billion|trillion|bn|mn|k|m|b|t)?\\s*%?'

/** A number as people say it on a line: "2012", "175 billion", "1.5B", "15%", "-18%". null when it is not one. */
export function axisNumber(text) {
  const m = new RegExp('^' + NUMBER + '$', 'i').exec(String(text ?? '').trim())
  if (!m) return null
  const value = Number(m[1].replace(/,/g, '')) * (m[2] ? SCALES[m[2].toLowerCase()] : 1)
  return Number.isFinite(value) ? value : null
}

/** The commands an agent's lane chat proposes on an axis board. */
export const axisEditFormats = ['Put CHIP at VALUE [on ROW]', 'Set my guess|my answer|CHIP to VALUE', 'Set my range to LOW to HIGH', 'Take CHIP back to the tray']

/** An axis board's sentence as edits: { edits }, or null when it is not one of its own. */
export function axisChat(board, text) {
  if (board?.kind !== 'axis' || !board.axis) return null
  const refs = workshopReferences(board)
  const cardOf = (words) => {
    const said = String(words ?? '').trim().replace(/^["“'‘](.+)["”'’]$/, '$1')
    if (/^(?:my|the|our)\s+(?:guess|answer|marker|estimate|range|chip)$|^me$/i.test(said)) {
      const own = axisAnswerCards(board)
      return own.length === 1 ? { id: own[0] } : null
    }
    const card = refs.cards.attempt(said)
    return card ? { id: card.id } : null
  }
  let m = /^(?:take|put|move|send)\s+(.+?)\s+back(?:\s+(?:to|in|into)\s+(?:the\s+)?(?:tray|start))?$/i.exec(text)
  if (m && cardOf(m[1])) return { edits: [{ kind: 'place_card', card: cardOf(m[1]), tray: true }] }
  m = new RegExp('^(?:set|move|put|drag)\\s+(.+?)\\s+(?:to|at)\\s+' + NUMBER + '\\s*(?:to|-|–|and)\\s*' + NUMBER + '$', 'i').exec(text)
  if (m && board.axis.range && cardOf(m[1])) {
    const low = axisNumber(m[2] + (m[3] ? ' ' + m[3] : '')), high = axisNumber(m[4] + (m[5] ? ' ' + m[5] : ''))
    if (low !== null && high !== null) return { edits: [{ kind: 'set_value', card: cardOf(m[1]), low, high }] }
  }
  m = new RegExp('^(?:put|place|move|drag|set|drop)\\s+(.+?)\\s+(?:at|on|in|to)\\s+' + NUMBER + '(?:\\s+(?:on|in)\\s+(?:the\\s+)?(.+?)(?:\\s+row)?)?$', 'i').exec(text)
  if (!m) return null
  const card = cardOf(m[1])
  const value = axisNumber(m[2] + (m[3] ? ' ' + m[3] : ''))
  if (!card || value === null) return null
  // an estimate's or a spectrum's marker is set; a timeline's chip is placed (on a row when the timeline has rows)
  if (board.axis.mode !== 'place' && !m[4]) return { edits: [{ kind: 'set_value', card, value }] }
  return { edits: [{ kind: 'place_card', card, at: value, ...(m[4] && { row: m[4] }) }] }
}
