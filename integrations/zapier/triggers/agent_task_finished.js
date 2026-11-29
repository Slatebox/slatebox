'use strict'

const { call, enc } = require('../lib/api')
const { slateField } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

const FINISHED = ['completed', 'failed', 'canceled']

async function perform(z, bundle) {
  const { share_id: shareId } = bundle.inputData
  const wanted = bundle.inputData.status && bundle.inputData.status !== 'any' ? [bundle.inputData.status] : FINISHED
  const data = await call(z, { path: `/slates/${enc(shareId)}/agent-tasks`, params: { all: 'true' } })
  return (data.tasks || [])
    .filter((task) => wanted.includes(task.status))
    .map((task) => shape.agentTask({ shareId, ...task }))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(0, 100)
}

module.exports = {
  key: 'agent_task_finished',
  noun: 'Agent Task',
  display: {
    label: 'Agent Task Finished',
    description: 'Triggers when a task you or someone else gave an agent on a slate is completed, fails or is canceled.',
  },
  operation: {
    inputFields: [
      slateField({ helpText: 'You need edit access to this slate to see its agent tasks.' }),
      {
        key: 'status',
        label: 'Status',
        required: false,
        default: 'any',
        choices: { any: 'Any finished task', completed: 'Completed', failed: 'Failed', canceled: 'Canceled' },
      },
    ],
    perform,
    sample: samples.agent_task_finished,
    outputFields: shape.agentTaskOutputFields,
  },
}
