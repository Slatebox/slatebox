// A rule edit that carries a knowledge check's answers (add_rule of an answer rule, set_rule with questions, from
// chat, exec, MCP or a rule control): the answers are taken out of the edit before it reaches the board, checked
// against the board the edit makes, and kept in the key store (server/learn/keys.mjs) once the board is saved. The
// board is never written with an answer: the engine refuses an answer rule that holds one.
import { applyWorkshopEdits, readQuizKey, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { splitAnswerKeys } from '../../imports/api/common/learn/quiz.mjs'
import { LearnError } from './keys.mjs'

/**
 * `edits` without their answers, and the answers by keyRef checked against the board they make on `workshop`
 * ({} when no edit carried one, or when the edits are refused anyway: the save refuses them with its own sentence).
 * Throws a LearnError (422 invalid_key) when an answer does not fit its question.
 */
export function answerKeysOf(workshop, edits, actor = { by: 'Slatebox', via: 'exec' }) {
  const { edits: clean, keys } = splitAnswerKeys(edits)
  if (!Object.keys(keys).length) return { edits: clean, keys }
  let after
  try {
    const result = applyWorkshopEdits(validateWorkshop(structuredClone(workshop)), clean, { actor })
    if (result.refused) return { edits: clean, keys: {} }
    after = result.workshop
  } catch {
    return { edits: clean, keys: {} }
  }
  try {
    return { edits: clean, keys: readQuizKey(after, keys) }
  } catch (error) {
    throw new LearnError(422, 'invalid_key', String(error?.message || 'That answer does not fit its question.').slice(0, 300))
  }
}
