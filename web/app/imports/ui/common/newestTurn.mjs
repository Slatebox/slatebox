// Ask Slatebox's conversation, anchored at its foot: where to scroll when it grows.
import { designHere } from '../../api/common/design/flag.mjs'

/** Where designs are on, the buttons under a reply (Try again, Sign in) count as what there is to choose from: a phone shows them, not half of them. */
export const buttonsInSight = () => (designHere() ? { 'data-turn-choices': '' } : null)

/** Whether the newest turn is a refusal that asks for Pro or a balance (PayNotice.jsx InlinePay): its buttons are at its foot. */
export function paysHere(el) {
  const turns = el.querySelectorAll('[data-chat-turn]')
  return Boolean(turns[turns.length - 1]?.querySelector?.('[data-inline-pay]'))
}

// How far the turns are drawn from where they stand while they glide (glide.mjs): what is measured then is that far off.
const glided = (box) => {
  const moved = box && typeof DOMMatrixReadOnly !== 'undefined' ? getComputedStyle(box).transform : 'none'
  return moved === 'none' ? 0 : new DOMMatrixReadOnly(moved).m42
}

// What has to be seen of an answer: its first three lines or so.
const LINES = 80

/**
 * Where to scroll when the newest exchange is taller than the conversation's area (a long reply on a
 * phone): its start, the person's own words just above Slatebox's answer, so the question the answer
 * belongs to stays in sight, as chat apps do. Null when it fits, or when it asks for Pro or a balance
 * (paysHere): then the foot is in sight, with the buttons.
 * Where that leaves no room for the first lines of the answer (over Keep and Discard, on a phone), the answer itself is at the top.
 * What the person has to choose from ([data-turn-choices]) comes before the question: as much of it as fits is in sight.
 * It is null too when that exchange ends in a choice that waits for the person (SuggestionChoice): Keep and Discard are at the foot.
 */
export function newestTop(el) {
  const gone = glided(el.firstElementChild)
  const turns = el.querySelectorAll('[data-chat-turn]')
  const last = turns[turns.length - 1]
  if (!last || last.querySelector('[data-suggestion-choice="pending"]')) return null
  const before = turns[turns.length - 2]
  const start = last.dataset.chatTurn !== 'you' && before?.dataset.chatTurn === 'you' ? before : last
  const top = start.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - gone
  if (el.scrollHeight - Math.max(0, gone) - top <= el.clientHeight || paysHere(el)) return null
  const keep = el.querySelector?.('[data-keep-row]')?.parentElement.getBoundingClientRect().height ?? 0
  const choices = [...last.querySelectorAll?.('[data-turn-choices]') ?? []].map((one) => one.getBoundingClientRect())
  if (!choices.length) {
    const answer = last.getBoundingClientRect(), under = answer.top - start.getBoundingClientRect().top
    const hidden = start !== last && el.clientHeight - keep - under < Math.min(LINES, answer.height)
    return Math.max(0, top + (hidden ? under : 0) - 8)
  }
  // (all of them: the answers, or Build it, and the line under them that goes on by itself; Keep and Discard stand over the foot)
  const first = choices[0].top - el.getBoundingClientRect().top + el.scrollTop - gone
  const height = Math.max(...choices.map((one) => one.top + one.height)) - choices[0].top
  return Math.max(0, top - 8, Math.min(first, first + height + 8 + keep - el.clientHeight))
}
