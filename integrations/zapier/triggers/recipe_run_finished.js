'use strict'

// Instant: a REST hook on one recipe. Slatebox POSTs a signed event to Zapier's address when a run
// finishes (run.finished) or fails (run.failed); the hook's secret is kept in subscribeData and an
// event that Slatebox did not sign is dropped. Turning the Zap off deletes the hook, and a 410 from
// Zapier turns a forgotten hook off at once.

const { call, enc, errorCode } = require('../lib/api')
const { SIGNATURE, headerOf, signedBy } = require('../lib/signature')
const { projectField } = require('../lib/fields')
const samples = require('../lib/samples')

const EVENTS = ['run.finished', 'run.failed']
const FINISHED_RUN_STATES = ['done', 'partial', 'failed', 'skipped', 'cancelled']

const list = (value) => (Array.isArray(value) ? value.join(',') : value ?? '')

/** One Slatebox event (the webhook envelope) as a Zap record. */
function fromEvent(event) {
  const data = event.data || {}
  return {
    id: event.id,
    event: event.type,
    at: event.at,
    recipe_id: event.instance?.id ?? null,
    recipe_kind: event.instance?.recipeId ?? null,
    recipe_name: event.instance?.name ?? '',
    run_id: event.run?.id ?? null,
    state: event.type === 'run.failed' ? 'failed' : data.state ?? null,
    duration_ms: Number.isInteger(data.durationMs) ? data.durationMs : null,
    slates_changed: list(data.slatesChanged),
    error_code: event.type === 'run.failed' ? data.code ?? null : null,
    project_id: event.project?.id ?? null,
  }
}

/** One run from the recipe's run list, in the same shape (for the sample a person tests with). */
function fromRun(run, instanceId, projectId) {
  return {
    id: `run_${run.runId}`,
    event: run.state === 'failed' ? 'run.failed' : 'run.finished',
    at: run.finishedAt || run.created,
    recipe_id: instanceId,
    recipe_kind: null,
    recipe_name: '',
    run_id: run.runId,
    state: run.state,
    duration_ms: Number.isInteger(run.durationMs) ? run.durationMs : null,
    slates_changed: list(run.stats?.slatesChanged),
    error_code: run.state === 'failed' ? run.error?.code ?? null : null,
    project_id: projectId || null,
  }
}

const wanted = (bundle, state) => {
  const choice = bundle.inputData.state || 'any'
  if (choice === 'any') return true
  if (choice === 'failed') return state === 'failed'
  return state === 'done' || state === 'partial'
}

async function performSubscribe(z, bundle) {
  const data = await call(z, {
    method: 'POST',
    path: '/recipes/hooks',
    write: true,
    body: { direction: 'outbound', url: bundle.targetUrl, events: EVENTS, instanceId: bundle.inputData.instance_id },
  })
  // The hook's id (to remove it) and its signing secret (to check each event really is Slatebox's).
  return { id: data.hook?.hookId, secret: data.secret }
}

async function performUnsubscribe(z, bundle) {
  const hookId = bundle.subscribeData?.id
  if (!hookId) return {}
  try {
    return await call(z, { method: 'DELETE', path: `/recipes/hooks/${enc(hookId)}`, write: true })
  } catch (error) {
    // Already gone (removed in Slatebox, or the recipe was deleted): the Zap is off either way.
    if (errorCode(error) === 'not_found') return { removed: true }
    throw error
  }
}

function perform(z, bundle) {
  const event = bundle.cleanedRequest || {}
  const secret = bundle.subscribeData?.secret
  const raw = bundle.rawRequest
  // Anyone who learns the Zap's address could post to it: with the hook's secret, only a body
  // Slatebox signed counts.
  if (secret && raw && typeof raw.content === 'string' && !signedBy(secret, headerOf(raw.headers, SIGNATURE), raw.content)) return []
  if (!EVENTS.includes(event.type)) return []
  const item = fromEvent(event)
  return wanted(bundle, item.state) ? [item] : []
}

async function performList(z, bundle) {
  const { instance_id: instanceId, project_id: projectId } = bundle.inputData
  const data = await call(z, { path: `/recipes/${enc(instanceId)}/runs`, params: { limit: 10 } })
  return (data.runs || [])
    .filter((run) => FINISHED_RUN_STATES.includes(run.state))
    .map((run) => fromRun(run, instanceId, projectId))
    .filter((item) => wanted(bundle, item.state))
}

module.exports = {
  key: 'recipe_run_finished',
  noun: 'Recipe Run',
  display: {
    label: 'Recipe Run Finished',
    description: 'Triggers when a recipe in one of your projects finishes a run.',
  },
  operation: {
    type: 'hook',
    inputFields: [
      projectField({ required: true, helpText: 'The project the recipe runs in.' }),
      {
        key: 'instance_id',
        label: 'Recipe',
        required: true,
        dynamic: 'recipe_list.id.name',
        helpText: 'A recipe in the project you picked.',
      },
      {
        key: 'state',
        label: 'Result',
        required: false,
        default: 'any',
        choices: { any: 'Any result', done: 'Finished', failed: 'Failed' },
      },
    ],
    performSubscribe,
    performUnsubscribe,
    perform,
    performList,
    sample: samples.recipe_run_finished,
    outputFields: [
      { key: 'id', label: 'Event ID' },
      { key: 'event', label: 'Event' },
      { key: 'at', label: 'Time', type: 'datetime' },
      { key: 'recipe_id', label: 'Recipe ID' },
      { key: 'recipe_kind', label: 'Recipe Kind' },
      { key: 'recipe_name', label: 'Recipe Name' },
      { key: 'run_id', label: 'Run ID' },
      { key: 'state', label: 'Result' },
      { key: 'duration_ms', label: 'Duration (ms)', type: 'integer' },
      { key: 'slates_changed', label: 'Slates Changed' },
      { key: 'error_code', label: 'Error Code' },
      { key: 'project_id', label: 'Project ID' },
    ],
  },
}
