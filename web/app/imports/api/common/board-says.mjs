// What a board does by itself, in plain sentences: the first half of "What can this do?" in Ask Slatebox (the second is what
// to say to it, library.mjs boardMoves). No slate a person makes carries a note that explains this (owner, 2026-12-28), so
// here is the place it is said: how its kind works, then its rules, as the rulebook words them. Pure; about the board as it is.
import { rulebook, rulebookLoaded } from 'slateboxjs/workshops/model'

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
const money = (value) => (value >= 1e6 ? `${+(value / 1e6).toFixed(2)}M` : value >= 1e3 ? `${+(value / 1e3).toFixed(1)}k` : String(value))
const RENAME = 'Type on a card or a name to change it.'

/** The first task that others wait on, and everything that waits on it, directly or not. */
function waiting(board) {
  const waits = (id) => board.cards.filter((card) => card.dependsOn?.includes(id))
  const first = board.cards.find((card) => waits(card.id).length)
  if (!first) return 'Drag a task later and what waits on it moves too.'
  const after = [], seen = new Set([first.id])
  for (let queue = waits(first.id); queue.length;) {
    const card = queue.shift()
    if (seen.has(card.id)) continue
    seen.add(card.id); after.push(card.label); queue.push(...waits(card.id))
  }
  return `Drag ${first.label} later and ${listed(after)} ${after.length > 1 ? 'move' : 'moves'} with it.`
}

const OF_KIND = {
  'launch-plan': (board) => [waiting(board), `The red line is ${/go-live/i.test(board.title) ? 'go-live' : 'launch'} day.`],
  pipeline: () => ['Drag a deal across as it moves on.', 'The forecast is each deal times its stage’s odds.'],
  budget: (board) => ['The total stays fixed: give one line more and the rest give way.',
    ...board.lanes.filter((lane) => Number.isFinite(lane.floor) && lane.floor > 0).map((lane) => `${lane.label} can’t drop below ${money(lane.floor)}.`)],
  'hiring-plan': () => ['Drag a hire to another month and the runway follows.'],
  nest: (board) => (board.nest?.layout === 'clusters' ? ['Drag a note onto a pile to sort it.'] : ['Drag a card onto another to put it under it.']),
}

/** Its sentences, none twice. The rulebook is a chunk of its own: not loaded yet, only the kind speaks. */
export function boardSays(board) {
  const own = OF_KIND[board.kind]?.(board) ?? (board.kind || board.experience || board.lanes.some((lane) => lane.station) ? [] : ['Drag a card across as the work moves on.'])
  return [...new Set([...own, ...(rulebookLoaded() ? rulebook().lines(board) : []), RENAME])]
}

/** The answer's own words, over the phrases to tap. */
export const whatItDoes = (board) => `${boardSays(board).map((line) => `• ${line}`).join('\n')}\n\nOr say it. Tap one to use it.`
