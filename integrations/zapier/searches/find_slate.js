'use strict'

const { call } = require('../lib/api')
const { projectField } = require('../lib/fields')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

const norm = (text) => String(text || '').trim().toLowerCase()

async function perform(z, bundle) {
  const { name, project_id: projectId } = bundle.inputData
  const scope = projectId ? 'project' : bundle.inputData.scope || 'mine'
  const data = await call(z, { path: '/slates', params: { q: name, scope, projectId, limit: 25 } })
  const wanted = norm(name)
  const rows = (data.slates || []).map(shape.slate)
  // An exact name comes first; the rest keep Slatebox's order (latest edited first).
  return [...rows.filter((row) => norm(row.name) === wanted), ...rows.filter((row) => norm(row.name) !== wanted)]
}

module.exports = {
  key: 'find_slate',
  noun: 'Slate',
  display: {
    label: 'Find Slate',
    description: 'Finds a slate by name.',
  },
  operation: {
    inputFields: [
      { key: 'name', label: 'Name', required: true, helpText: 'The whole name or part of it.' },
      {
        key: 'scope',
        label: 'Whose Slates',
        required: false,
        default: 'mine',
        choices: { mine: 'My slates', team: "My team's slates" },
      },
      projectField({ helpText: 'Only look in this project or folder.', altersDynamicFields: false }),
    ],
    perform,
    sample: samples.find_slate,
    outputFields: shape.slateOutputFields,
  },
}
