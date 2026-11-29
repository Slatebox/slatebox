'use strict'

const { call, enc, slateUrl } = require('../lib/api')
const { slateField, noteField } = require('../lib/fields')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const { share_id: shareId, text, note_id: nodeId } = bundle.inputData
  const body = { text, assignee: 'slatebox' }
  if (nodeId) body.nodeId = nodeId
  const data = await call(z, { method: 'POST', path: `/slates/${enc(shareId)}/agent-tasks`, write: true, body })
  const task = data.task || {}
  return {
    id: task.id,
    status: task.status,
    text: task.text,
    created_at: task.createdAt ?? null,
    share_id: shareId,
    slate_url: slateUrl(shareId),
  }
}

module.exports = {
  key: 'ask_agent',
  noun: 'Agent Task',
  display: {
    label: 'Ask the Slatebox Agent',
    description: 'Asks the Slatebox agent to do something on a slate, such as drawing a diagram or grouping notes.',
  },
  operation: {
    inputFields: [
      slateField(),
      {
        key: 'text',
        label: 'Request',
        type: 'text',
        required: true,
        helpText: 'What the agent should do, in plain words (up to 500 characters). This step returns at once; use the Agent Task Finished trigger for the result. It uses the same agent credits as asking in Slatebox.',
      },
      noteField({ label: 'About Note', helpText: 'A note the request is about.' }),
    ],
    perform,
    sample: samples.ask_agent,
    outputFields: [
      { key: 'id', label: 'Task ID' },
      { key: 'status', label: 'Status' },
      { key: 'text', label: 'Request' },
      { key: 'created_at', label: 'Created', type: 'datetime' },
      { key: 'share_id', label: 'Slate ID' },
      { key: 'slate_url', label: 'Slate URL' },
    ],
  },
}
