// Ask Slatebox's conversation, anchored at its foot: where to scroll when it grows.
import { designHere } from '../../api/common/design/flag.mjs'

/** Where designs are on, the buttons under a reply (Try again, Sign in) count as what there is to choose from: a phone shows them, not half of them. */
export const buttonsInSight = () => (designHere() ? { 'data-turn-choices': '' } : null)

/** Whether the newest turn is a refusal that asks for Pro or a balance (PayNotice.jsx InlinePay): its buttons are at its foot. */
export function paysHere(el) {
  const turns = el.querySelectorAll('[data-chat-turn]')
  return Boolean(turns[turns.length - 1]?.querySelector?.('[data-inline-pay]'))
}

/**
 * Where to scroll when the newest exchange is taller than the conversation's area (a long reply on a
 * phone): its start, the person's own words just above Slatebox's answer, so the question the answer
 * belongs to stays in sight, as chat apps do. Null when it fits, or when it asks for Pro or a balance
 * (paysHere): then the foot is in sight, with the buttons.
 * What the person has to choose from ([data-turn-choices]) comes before the question: as much of it as fits is in sight.
 */
export function newestTop(el) {
  const turns = el.querySelectorAll('[data-chat-turn]')
  const last = turns[turns.length - 1]
  if (!last) return null
  const before = turns[turns.length - 2]
  const start = last.dataset.chatTurn !== 'you' && before?.dataset.chatTurn === 'you' ? before : last
  const top = start.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
  if (el.scrollHeight - top <= el.clientHeight || paysHere(el)) return null
  const choices = last.querySelector?.('[data-turn-choices]')?.getBoundingClientRect()
  if (!choices) return Math.max(0, top - 8)
  const first = choices.top - el.getBoundingClientRect().top + el.scrollTop
  return Math.max(0, top - 8, Math.min(first, first + choices.height + 8 - el.clientHeight))
}
