// All the boards a team can start from, under Boards on "What should we make?" and one of each group on its first page: the
// ones it makes at once (make/list.mjs) and the library's own, in a few plain groups by what people want to do. Which boards
// there are and how many comes from the library, never from here. Pure (ui/components/make/Boards.jsx draws).
import { makesIn } from './list.mjs'
import { inTurn, one, wordsOf } from './ready.mjs'

export const BOARDS = Object.freeze({
  heading: 'Boards for your team',
  all: (count) => (count ? `All ${count} boards` : 'All boards'),
  said: (shown, count, none) => (!count ? '' : none ? `None by that name. All ${count} are here.` : shown < count ? `${shown} of ${count} boards` : `${count} boards`),
})
/** By what people want to do; from: the library's categories in each. A board of any other category is something to teach or hand out with. */
export const BOARD_GROUPS = Object.freeze([
  ['plan', 'Plan the work', ['plan']], ['decide', 'Decide together', ['decide']], ['meet', 'Run a meeting', ['meetings']],
  ['track', 'Track how it goes', ['track']], ['map', 'Map how it fits', ['map']], ['teach', 'Teach and check', ['learn', 'make']],
].map(([id, label, from]) => Object.freeze({ id, label, from })))
/** The boards this page makes at once: the library's board that is the same one, which then does not stand there twice, and the group. */
export const TWINS = Object.freeze({
  ship: ['launch-plan', 'plan'], plan: ['now-next-later', 'plan'], golive: ['customer-go-live', 'plan'], money: ['budget', 'plan'], decision: ['pros-cons', 'decide'],
  feedback: ['sort-evidence', 'decide'], lookback: ['retro', 'meet'], week: ['team-board', 'track'], deals: ['sales-pipeline', 'track'],
})

/** What each ready-made board is for, in the two short lines its card has room for (40 letters at most: start-boards.test.mjs). */
export const LINES = Object.freeze({
  'must-should-could': 'Sort what to build by need', 'decision-path': 'Walk through a choice, step by step', triage: 'Sort new requests as they come in',
  'hiring-plan': 'Hires over the year, with runway', 'discovery-tree': 'From a goal to what to build', 'break-down-problem': 'Ask why until you find the cause',
  'incident-review': 'What broke, why, and what to fix', 'impact-effort': 'Find the quick wins', 'reorg-sandbox': 'Try who reports to whom',
  'goals-owners': 'Goals, key results and who owns them', 'printable-page': 'Tiles on a page, ready to print', 'quick-poll': 'Everyone votes, then sees the result',
  'confidence-scale': 'How sure the room is, in five steps', predict: 'Guess first, then see the answer', reflect: 'A private card for your own thoughts',
  'graded-sort': 'Sort cards, then check your answers', timeline: 'Put events where they belong in time', estimate: 'Commit to a number, then compare',
  spectrum: 'Say where you stand between two ends', rank: 'Put things in order, first to last', tree: 'What is a kind of what', pipeline: 'Put the steps in their order',
  'quarterly-roadmap': 'One quarter on one page', 'project-kickoff': 'What a team agrees on before it starts', 'decision-record': 'Three options, scored, and the choice',
  'rfc-review': 'From a draft to a decision', 'weekly-team-sync': 'Thirty minutes, with action items', 'one-on-one-check-in': 'Before, during and after you meet',
  'okr-health-check': 'Goals and progress at a glance', 'release-readiness-tracker': 'From code freeze to go or no-go', 'start-stop-continue-retro': 'What to start, stop and keep doing',
  'sprint-planning': 'A goal, the capacity and a board', 'brainstorm-with-votes': 'Ideas, votes and the top picks', 'swot-analysis': 'Strengths, risks and next moves',
  'lean-canvas': 'A business on one page', 'user-story-map': 'User stories under each step', 'mind-map': 'One idea and all that belongs to it', flowchart: 'A process from start to end',
  'customer-journey-map': 'Five stages, and how people feel', 'meeting-agenda-and-notes': 'Agenda, notes, decisions, actions', 'decision-log': 'Every team decision in one table',
  'raci-chart': 'Who does what, and who signs off', 'threat-model-data-flow-diagram': 'Data flows and trust boundaries', 'eu-cyber-resilience-act-annex-vii': 'The documents Annex VII asks for',
  'fda-premarket-security-architecture-views': 'The four views the FDA asks for',
})
const MADE = makesIn('boards').filter(({ id }) => TWINS[id]).map((row) => Object.freeze({
  id: `make-${row.id}`, slug: TWINS[row.id][0], in: TWINS[row.id][1], row, title: row.label, line: row.line, find: Object.freeze(wordsOf([row.label, row.line, ...row.words].join(' '))),
}))
// a name, and the line of a board somebody made, end at the colon, so they read at a glance (the item's page says the rest)
const brief = (words, least) => { const [, first] = new RegExp(`^(.{${least},}?)[:;] `).exec(words) ?? []; return (first ?? words).replace(/\.$/, '') }
/** cards: readyCards('boards', …), or nothing yet. → [{ id, label, cards }], every board once: the ones made at once first in each group. */
export function boardGroups(cards) {
  const theirs = new Set(MADE.map(({ slug }) => slug)), rest = (cards ?? []).filter(({ slug, builtin }) => !(builtin && theirs.has(slug)))
  const twin = (made) => cards?.find(({ slug, builtin }) => builtin && slug === made.slug)
  return BOARD_GROUPS.map(({ id, label, from }, at) => {
    const own = rest.filter(({ category }) => from.includes(category) || (at === BOARD_GROUPS.length - 1 && !BOARD_GROUPS.some((group) => group.from.includes(category))))
    // smart boards and finished slates by turns, what the team shared after them
    const looked = own.filter(({ team }) => !team)
    return { id, label, cards: [
      ...MADE.filter((made) => made.in === id).map((made) => ({ ...made, find: [...made.find, ...(twin(made)?.find ?? [])] })),
      ...inTurn([looked.filter(({ smart }) => !smart), looked.filter(({ smart }) => smart)]).map((card) => ({ ...card, title: brief(card.title, 6), line: (card.builtin && LINES[card.slug]) || brief(card.line, 12) })), ...own.filter(({ team }) => team),
    ] }
  }).filter((group) => group.cards.length)
}
export const countBoards = (groups) => groups.reduce((sum, { cards }) => sum + cards.length, 0)
/** One from each group for the first page: a finished one, or where the library gave none, one to make that does not stand there already (here: their ids). */
export const boardStrip = (groups, here = []) => groups.map(({ cards }) => cards.find(({ row }) => !row) ?? cards.find(({ row }) => !here.includes(row.id))).filter(Boolean)

const FILLER = new Set(('a am an and are as at about be but by can could create do does for from get give go good he help how i if in into is it its let like make me my need of on or our please set show so some something start template that the their them this to up us use using want we what when where which who will with would you your'
  + ' board boards new').split(' '))
const meets = (word, token) => token === word || (word.length > 2 && token.startsWith(word)) || (token.length > 3 && word.startsWith(token))
/** The groups with only the boards that meet the most of the words; all of them, and none true, when no board does. on: kinds the words name (read.mjs). */
export function boardsFor(text, groups, on = []) {
  const words = [...new Set(wordsOf(text).filter((word) => !FILLER.has(word)).map(one))].slice(0, 12)
  if (!words.length) return { groups, none: false }
  const met = ({ find }) => words.filter((word) => find.some((token) => meets(word, token))).length
  const most = Math.max(...groups.flatMap(({ cards }) => cards.map(met)))
  const kept = ({ row, ...card }) => (most > 0 && met(card) === most) || (row && on.includes(row.id))
  const found = groups.map((group) => ({ ...group, cards: group.cards.filter(kept) })).filter(({ cards }) => cards.length)
  return found.length ? { groups: found, none: false } : { groups, none: true }
}
