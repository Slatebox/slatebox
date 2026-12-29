// Whether what an agent's run was asked for is there, when its server stopped before it could say so (metering/open-charges.mjs): the
// slate was changed by it, a suggestion of it waits on the slate, or its task was answered or waits for a yes. Pure.
import { deriveKey } from '../exec/keys.mjs'

/** How the keys of everything one run of the Slatebox agent saves begin (teammate.mjs save). */
export const runKeys = (tokenId, execId) => deriveKey(tokenId, execId, '')

/** runs, suggestions, tasks: the raw MongoDB collections slateOperationRuns, agentSuggestions and agentTasks. what: { slateId, tokenId, runId, keys?, taskId? } */
export const createRunThere = ({ runs, suggestions, tasks }) => async ({ what: { slateId, tokenId, runId, keys = null, taskId = null } }) => {
  if (keys && await runs.findOne({ tokenId, idempotencyKey: { $regex: `^${keys.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` } }, { projection: { _id: 1 } })) return true
  if (await suggestions.findOne({ slateId, runId }, { projection: { _id: 1 } })) return true
  return Boolean(taskId && await tasks.findOne({ _id: taskId, status: { $in: ['completed', 'input-required'] } }, { projection: { _id: 1 } }))
}
