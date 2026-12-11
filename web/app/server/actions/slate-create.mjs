import { defineAction } from './registry.mjs'
import { tokenLike } from './principal.mjs'
import { ref } from './slate-schemas.mjs'
import { nativeDiagramSources } from '../../imports/api/common/native-diagram-brief.mjs'
import { problem } from './errors.mjs'

const projectIdField = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the slate in this project or folder (you need to be an editor of it).' }

const created = { shareId: { type: 'string' }, url: { type: 'string', format: 'uri' } }

export default defineAction({
  id: 'slates.create',
  title: 'Create a slate',
  description:
    'Omitting kind creates a playable decision map from a brief of up to 160 characters. kind diagram draws a flowchart of editable notes and connections from your own steps (up to 1200 characters, one path per line, connect two steps with → or ->, words on a line as ->|yes|; a step ending in ? is a decision, a diamond whose two lines read Yes and No unless labeled; a first line "Name:" names the slate), laid out in layers as an imported Mermaid flowchart is, or from a named source. The token owner owns the new private slate. With projectId it is made in that project or folder, where the project\'s people can open it.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates', operationId: 'createSlate' } },
  idempotency: 'required',
  // The core keeps a receipt in the same transaction as the slate, and on a repeat says
  // whether that slate is still there (410 when it is not). The repeat runs it again.
  replay: 'rerun',
  // Two request forms. properties lists every field; oneOf says which combinations exist.
  input: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['map', 'diagram'] },
      brief: { type: 'string', minLength: 1, maxLength: 1200 },
      source: { type: 'string', enum: nativeDiagramSources },
      projectId: projectIdField,
    },
    required: ['brief'],
    additionalProperties: false,
    oneOf: [
      {
        type: 'object',
        properties: {
          kind: { const: 'map' },
          brief: { type: 'string', minLength: 1, maxLength: 160, pattern: '^[^<>\\x00-\\x1f\\x7f]+$', example: 'Who can approve a customer refund?' },
          projectId: projectIdField,
        },
        required: ['brief'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: {
          kind: { const: 'diagram' },
          source: { type: 'string', enum: nativeDiagramSources },
          brief: {
            type: 'string', minLength: 1, maxLength: 1200,
            description: 'Plain text, one path of steps per line; a first line ending in a colon ("Signup flow:") is the slate\'s name. Connect two named steps using → or ->; put words on a line as ->|yes|. A step named again is the same note, so a branch or a loop back is a line of its own. A step ending in ? is a decision (a diamond; its two lines read Yes and No unless labeled). Use up to 24 distinct notes including source notes.',
            example: 'Signup flow:\nVisit site -> Sign up -> Email delivered?\nEmail delivered? ->|yes| Onboarding\nEmail delivered? ->|no| Fix email address -> Sign up',
          },
          projectId: projectIdField,
        },
        required: ['kind', 'brief'],
        additionalProperties: false,
      },
    ],
  },
  output: {
    oneOf: [
      { type: 'object', properties: { ...created, workshop: ref('Workshop') }, required: ['shareId', 'url', 'workshop'] },
      { type: 'object', properties: { ...created, diagram: ref('DiagramSummary') }, required: ['shareId', 'url', 'diagram'] },
    ],
  },
  failure: { code: 'slate_create_failed', message: 'The slate could not be created. Retry with the same key.' },
  tool: { name: 'create_slate', core: true, title: 'Draw a flowchart, diagram or decision map', description: 'Draw a flowchart, process diagram or decision map on a new private slate (a canvas the team can edit live) and return its link: kind "diagram" with the slate\'s name on the first line ("Signup flow:"), then one path of steps per line written as "A -> B", a decision as a step ending in ? with its branches "->|yes|" and "->|no|" (laid out in layers); or a decision map from a one-line question. Mind maps and Gantt project plans are drawn from Mermaid by import_mermaid. show_slate shows it in the conversation. The result names the link that opens it in Slatebox.' },
  async handler(principal, input, { deps, idempotencyKey }) {
    const { projectId, ...body } = input
    let placement = null
    if (projectId !== undefined) {
      const user = await deps.loadUser(principal.userId)
      if (!user || user.isAnonymous) throw problem(403, 'registration_required', 'Create an account to do this.')
      placement = await deps.placeSlate(user, projectId, { token: principal.kind === 'agent' })
    }
    return deps.createPrivateSlate({ token: tokenLike(principal), key: idempotencyKey, body, placement })
  },
})
