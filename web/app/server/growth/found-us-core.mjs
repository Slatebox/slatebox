// The server side of "How did you hear about Slatebox?" (imports/api/common/found-us.mjs), on the users collection,
// apart from Meteor so it can be tested. Each change is one conditional update, so two tabs (or a retry) never ask
// twice, never take a second answer and never move an account back to 'due'.
//
//   (no field) --ask--> due --shown--> shown --answer--> answered (which agent or the short line: within FOUND_US_DETAIL_MS)
//                        \______________\______skip---> skipped
import { FOUND_US_ANSWER_MS, FOUND_US_DETAIL_MS, readFoundUsAnswer } from '../../imports/api/common/found-us.mjs'

export class FoundUsProblem extends Error {
  constructor(message) {
    super(message)
    this.name = 'FoundUsProblem'
  }
}

/**
 * users: the raw users collection (updateOne, findOne). on(): whether to ask at all (Slatebox Cloud with the funnel
 * on). record(userId, step, kind): the funnel's side step (growthStep), never awaited for the answer.
 */
export function createFoundUs({ users, on = () => false, record = () => {}, now = () => Date.now() }) {
  const modified = (result) => (result?.modifiedCount ?? 0) === 1

  /** A new account: mark it to be asked once. A guest, a student, or an account asked before: nothing. */
  async function ask(userId) {
    if (!on() || typeof userId !== 'string' || !userId) return false
    const result = await users.updateOne(
      { _id: userId, isAnonymous: false, 'classroom.student': { $ne: true }, foundUs: { $exists: false }, foundUsAsk: { $exists: false } },
      { $set: { foundUsAsk: 'due' } },
    )
    return modified(result)
  }

  /** The card is about to show: true for the one call that moves the account from 'due' (only that card shows). */
  async function shown(userId) {
    if (typeof userId !== 'string' || !userId) return false
    const result = await users.updateOne({ _id: userId, foundUsAsk: 'due' }, { $set: { foundUsAsk: 'shown', foundUsShownAt: new Date(now()) } })
    return modified(result)
  }

  /** Skip or ×: the question is put away for good (from 'due' too: a second tab's card closed before it showed). */
  async function skip(userId) {
    if (typeof userId !== 'string' || !userId) return false
    const result = await users.updateOne({ _id: userId, foundUsAsk: { $in: ['due', 'shown'] } }, { $set: { foundUsAsk: 'skipped' } })
    return modified(result)
  }

  /**
   * An answer: the first one, while the card is up (FOUND_US_ANSWER_MS from showing); then, for the same choice and
   * within FOUND_US_DETAIL_MS of the first tap, which agent or the short line. Counted in the funnel once each: the
   * choice, and which agent. Throws FoundUsProblem for anything else. → { saved: true, first }
   */
  async function answer(userId, input) {
    if (typeof userId !== 'string' || !userId) throw new FoundUsProblem('Sign in first.')
    const read = readFoundUsAnswer(input)
    if (read.problem) throw new FoundUsProblem(read.problem)
    const { choice, agent = null, other = null } = read.answer
    const at = now()
    const first = await users.updateOne(
      { _id: userId, isAnonymous: false, foundUsAsk: 'shown', foundUsShownAt: { $gte: new Date(at - FOUND_US_ANSWER_MS) } },
      { $set: { foundUsAsk: 'answered', foundUs: { ...read.answer, at: new Date(at) } } },
    )
    if (modified(first)) {
      record(userId, 'found-us', choice)
      if (agent) record(userId, 'found-us-agent', agent)
      return { saved: true, first: true }
    }
    // the second tap: which agent, or the short line, for the choice already given (nothing else changes)
    if ((choice === 'agent' && agent) || (choice === 'other' && other)) {
      const detail = await users.updateOne(
        { _id: userId, foundUsAsk: 'answered', 'foundUs.choice': choice, 'foundUs.at': { $gte: new Date(at - FOUND_US_DETAIL_MS) } },
        { $set: agent ? { 'foundUs.agent': agent } : { 'foundUs.other': other } },
      )
      if (modified(detail)) {
        if (agent) record(userId, 'found-us-agent', agent)
        return { saved: true, first: false }
      }
    }
    throw new FoundUsProblem('This question was answered or put away already.')
  }

  return { ask, shown, skip, answer }
}
