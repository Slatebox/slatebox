// A board without its answers: its chips lie as somebody who starts there finds them (where its author left them says the
// answers), and no question says what is only said once an answer is in. Asked for whoever looks at a library item or copies
// one as a reader (library/content-for-reader.mjs, copy-for-reader.mjs).
import { unansweredBoard } from '../../imports/api/common/learn/check-taking.mjs'

const explains = (workshop) => Array.isArray(workshop?.behaviour?.rules) && workshop.behaviour.rules.some((rule) => Array.isArray(rule?.questions) && rule.questions.some((question) => question?.explain !== undefined))
const without = ({ explain: _explain, ...question }) => question

/** The board with no explanation in it, or the same board when it has none. */
export const unexplainedBoard = (workshop) => (explains(workshop) ? {
  ...workshop, behaviour: { ...workshop.behaviour, rules: workshop.behaviour.rules.map((rule) => (Array.isArray(rule?.questions) ? { ...rule, questions: rule.questions.map(without) } : rule)) },
} : workshop)
/** The board unanswered and with no explanation in it, or the same board when it is so already. */
export const quietBoard = (workshop) => unexplainedBoard(unansweredBoard(workshop))
/** Whether the board says anything only once an answer is in. */
export const holdsExplanations = explains
