'use strict'

const { listProjects } = require('../triggers/hidden')
const shape = require('../lib/shape')
const samples = require('../lib/samples')

const norm = (text) => String(text || '').trim().toLowerCase()

async function perform(z, bundle) {
  const wanted = norm(bundle.inputData.name)
  const rows = await listProjects(z)
  const exact = rows.filter((row) => row.name === bundle.inputData.name.trim())
  const same = rows.filter((row) => !exact.includes(row) && norm(row.name) === wanted)
  const contains = rows.filter((row) => !exact.includes(row) && !same.includes(row) && norm(row.name).includes(wanted))
  return [...exact, ...same, ...contains]
}

module.exports = {
  key: 'find_project',
  noun: 'Project',
  display: {
    label: 'Find Project',
    description: 'Finds a project by name.',
  },
  operation: {
    inputFields: [{ key: 'name', label: 'Name', required: true, helpText: 'The whole name or part of it.' }],
    perform,
    sample: samples.find_project,
    outputFields: shape.projectOutputFields,
  },
}
