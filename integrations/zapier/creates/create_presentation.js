'use strict'

const { call, enc } = require('../lib/api')
const { slateField } = require('../lib/fields')
const samples = require('../lib/samples')

const STYLES = ['voyage', 'stage', 'editorial', 'neon', 'sketch', 'blueprint', 'journey', 'calm']

async function perform(z, bundle) {
  const { share_id: shareId, style, brief } = bundle.inputData
  const body = {}
  if (style) body.style = style
  if (brief) body.brief = brief
  const data = await call(z, { method: 'POST', path: `/slates/${enc(shareId)}/presentation`, write: true, body })
  return {
    id: data.presentationId,
    name: data.name || '',
    style: data.style,
    steps: Array.isArray(data.steps) ? data.steps.length : 0,
    link: data.link,
    version: data.version ?? null,
    share_id: shareId,
  }
}

module.exports = {
  key: 'create_presentation',
  noun: 'Presentation',
  display: {
    label: 'Create Presentation',
    description: 'Creates a presentation of a slate, with the Slatebox agent choosing the steps.',
  },
  operation: {
    inputFields: [
      slateField({ helpText: 'You need edit access to this slate. It uses agent credits, like Present in Slatebox.' }),
      {
        key: 'style',
        label: 'Style',
        required: false,
        choices: Object.fromEntries(STYLES.map((id) => [id, id[0].toUpperCase() + id.slice(1)])),
        helpText: 'Leave empty to let the agent choose.',
      },
      { key: 'brief', label: 'Focus', type: 'text', required: false, helpText: 'What the presentation should focus on (up to 4,000 characters).' },
    ],
    perform,
    sample: samples.create_presentation,
    outputFields: [
      { key: 'id', label: 'Presentation ID' },
      { key: 'name', label: 'Name' },
      { key: 'style', label: 'Style' },
      { key: 'steps', label: 'Steps', type: 'integer' },
      { key: 'link', label: 'Presentation Link' },
      { key: 'version', label: 'Version', type: 'integer' },
      { key: 'share_id', label: 'Slate ID' },
    ],
  },
}
