'use strict'

const { call, compact, slateUrl } = require('../lib/api')
const { projectField } = require('../lib/fields')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const { name, content, format = 'outline', project_id: projectId } = bundle.inputData
  const body = { name, projectId }
  if (format === 'mermaid') body.mermaid = content
  else body.outline = content
  const data = await call(z, { method: 'POST', path: '/slates/mermaid', write: true, body: compact(body) })
  return {
    id: data.shareId,
    share_id: data.shareId,
    name,
    url: data.url || slateUrl(data.shareId),
    kind: data.kind,
    notes: data.notes,
    lines: data.lines,
    frames: data.frames ?? 0,
    revision: data.revision ?? null,
  }
}

module.exports = {
  key: 'create_slate',
  noun: 'Slate',
  display: {
    label: 'Create Slate',
    description: 'Creates a slate from an outline, steps or a Mermaid diagram.',
  },
  operation: {
    inputFields: [
      { key: 'name', label: 'Name', required: true, helpText: 'Up to 200 characters.' },
      {
        key: 'content',
        label: 'Content',
        required: true,
        type: 'text',
        helpText: 'An outline (one item per line; indent an item to put it under the one above) or a Mermaid flowchart, mind map or Gantt chart. Up to 20,000 characters for an outline.',
      },
      {
        key: 'format',
        label: 'Format',
        required: true,
        default: 'outline',
        choices: {
          outline: 'Outline (one item per line, indent for children)',
          mermaid: 'Mermaid (flowchart, mind map or Gantt)',
        },
      },
      projectField({ helpText: 'Put the slate in this project or folder. Leave empty for your own slates.', altersDynamicFields: false }),
    ],
    perform,
    sample: samples.create_slate,
    outputFields: [
      { key: 'id', label: 'Slate ID' },
      { key: 'share_id', label: 'Share ID' },
      { key: 'name', label: 'Name' },
      { key: 'url', label: 'Slate URL' },
      { key: 'kind', label: 'Kind (flowchart, mind map or Gantt)' },
      { key: 'notes', label: 'Notes', type: 'integer' },
      { key: 'lines', label: 'Lines', type: 'integer' },
      { key: 'frames', label: 'Frames', type: 'integer' },
      { key: 'revision', label: 'Revision', type: 'integer' },
    ],
  },
}
