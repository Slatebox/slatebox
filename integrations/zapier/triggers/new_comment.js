'use strict'

const { call, enc } = require('../lib/api')
const { slateField, noteField } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const { share_id: shareId, note_id: noteId, unresolved_only: unresolved } = bundle.inputData
  const data = await call(z, {
    path: `/slates/${enc(shareId)}/comments`,
    params: { noteId, unresolved: unresolved === true || unresolved === 'true' ? 'true' : undefined },
  })
  // Slatebox lists comments oldest first; Zapier wants the newest first.
  return (data.comments || []).slice().reverse().slice(0, 100).map((row) => shape.comment(row, shareId))
}

module.exports = {
  key: 'new_comment',
  noun: 'Comment',
  display: {
    label: 'New Comment',
    description: 'Triggers when someone comments on a note in a slate.',
  },
  operation: {
    inputFields: [
      slateField(),
      noteField({ helpText: 'Only comments on this note. Leave empty for every note on the slate.' }),
      { key: 'unresolved_only', label: 'Only Unresolved Comments', type: 'boolean', required: false, default: 'false' },
    ],
    perform,
    sample: samples.new_comment,
    outputFields: shape.commentOutputFields,
  },
}
