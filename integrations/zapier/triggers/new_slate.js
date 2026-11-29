'use strict'

const { call } = require('../lib/api')
const { projectField } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const projectId = bundle.inputData.project_id
  const scope = projectId ? 'project' : bundle.inputData.scope || 'mine'
  const data = await call(z, { path: '/slates', params: { scope, projectId, sort: 'created', limit: 100 } })
  // Slates whose creation time is not known (made long ago) never count as new.
  return (data.slates || [])
    .filter((row) => row.created)
    .map(shape.slate)
    .sort((a, b) => String(b.created).localeCompare(String(a.created)))
}

module.exports = {
  key: 'new_slate',
  noun: 'Slate',
  display: {
    label: 'New Slate',
    description: 'Triggers when a slate is created in your Slatebox account, your team or a project.',
  },
  operation: {
    inputFields: [
      {
        key: 'scope',
        label: 'Whose Slates',
        required: true,
        default: 'mine',
        choices: { mine: 'My slates', team: "My team's slates" },
        helpText: 'Ignored when you choose a project.',
      },
      projectField({ helpText: 'Only slates in this project or folder.', altersDynamicFields: false }),
    ],
    perform,
    sample: samples.new_slate,
    outputFields: shape.slateOutputFields,
  },
}
