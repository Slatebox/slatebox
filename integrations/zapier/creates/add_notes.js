'use strict'

const crypto = require('node:crypto')
const { call, enc, slateUrl } = require('../lib/api')
const { slateField, readSlate } = require('../lib/fields')
const samples = require('../lib/samples')

const MAX_NOTES = 20
const MAX_TEXT = 10000

const asList = (value) => {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null || value === '') return []
  return [value]
}

async function perform(z, bundle) {
  const { share_id: shareId } = bundle.inputData
  const texts = asList(bundle.inputData.notes).map((text) => String(text).trim()).filter(Boolean)
  if (!texts.length) throw new z.errors.Error('Add at least one note.', 'no_notes', 400)
  if (texts.length > MAX_NOTES) throw new z.errors.Error(`Add up to ${MAX_NOTES} notes at a time (this step has ${texts.length}).`, 'too_many_notes', 400)
  const long = texts.findIndex((text) => text.length > MAX_TEXT)
  if (long >= 0) throw new z.errors.Error(`Note ${long + 1} is longer than ${MAX_TEXT.toLocaleString('en-US')} characters.`, 'note_too_long', 400)
  const connect = bundle.inputData.connect === true || bundle.inputData.connect === 'true'
  // A canvas plan names the revision it was made on (adding notes never conflicts with later edits).
  const slate = await readSlate(z, shareId)

  const ids = texts.map(() => `zap_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`)
  const operations = texts.map((text, index) => ({
    kind: 'add_nodes',
    count: 1,
    ids: [ids[index]],
    text,
    preset: 'sticky',
    // Each note after the first goes to the right of the one before (with a line when asked).
    ...(index > 0 ? { placement: { relativeTo: ids[index - 1], direction: 'right', connect } } : {}),
  }))
  const data = await call(z, {
    method: 'POST',
    path: `/slates/${enc(shareId)}/operations`,
    write: true,
    body: { expectedRevision: slate.revision, plan: { message: bundle.inputData.message || 'Added from Zapier', operations } },
  })
  return {
    id: `${shareId}:${data.revision ?? ids[0]}`,
    share_id: shareId,
    outcome: data.outcome || 'saved',
    note_ids: ids,
    revision: data.revision ?? null,
    message: data.message || '',
    url: slateUrl(shareId),
  }
}

module.exports = {
  key: 'add_notes',
  noun: 'Notes',
  display: {
    label: 'Add Notes to Slate',
    description: 'Adds sticky notes to a slate.',
  },
  operation: {
    inputFields: [
      slateField(),
      {
        key: 'notes',
        label: 'Notes',
        required: true,
        list: true,
        helpText: 'One note per item: 1 to 20 notes, up to 10,000 characters each. Notes show as suggestions until someone on the slate keeps them, or until you let Zapier edit this slate directly from its pointer.',
      },
      { key: 'connect', label: 'Connect in Order', type: 'boolean', required: false, default: 'false', helpText: 'Draw a line from each note to the next.' },
      { key: 'message', label: 'Change Message', required: false, helpText: 'Shown in the slate\'s history. Defaults to "Added from Zapier".' },
    ],
    perform,
    sample: samples.add_notes,
    outputFields: [
      { key: 'id', label: 'Change ID' },
      { key: 'share_id', label: 'Slate ID' },
      { key: 'outcome', label: 'Outcome (saved or suggested)' },
      { key: 'note_ids', label: 'Note IDs', list: true },
      { key: 'revision', label: 'Revision', type: 'integer' },
      { key: 'message', label: 'Message' },
      { key: 'url', label: 'Slate URL' },
    ],
  },
}
