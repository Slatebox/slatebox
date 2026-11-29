'use strict'

const { call, enc } = require('../lib/api')
const { slateField, noteField } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const { share_id: shareId, note_id: noteId, text } = bundle.inputData
  const data = await call(z, { method: 'POST', path: `/slates/${enc(shareId)}/comments`, write: true, body: { noteId, text } })
  return { ...shape.comment(data, shareId), agent_task_id: data.agentTask ?? null }
}

module.exports = {
  key: 'add_comment',
  noun: 'Comment',
  display: {
    label: 'Add Comment',
    description: 'Adds a comment to a note on a slate. Start it with @Slatebox to ask the Slatebox agent.',
  },
  operation: {
    inputFields: [
      slateField(),
      noteField({ required: true }),
      { key: 'text', label: 'Comment', type: 'text', required: true, helpText: 'Up to 4,000 characters. Start with @Slatebox to ask the Slatebox agent about this note.' },
    ],
    perform,
    sample: samples.add_comment,
    outputFields: [...shape.commentOutputFields, { key: 'agent_task_id', label: 'Agent Task ID' }],
  },
}
