// The slate settings the canvas page changes on its own (the AI conversation switch, the welcome
// conversation it started, the files attached to the conversation). The browser used to write
// these straight to the slates collection; now they are saved here, through the save core, by
// anyone who may edit the slate, and by their agent (a token with slates:write, PATCH
// /api/v1/slates/{shareId}/settings) under the same rule. Visibility is not a setting: it changes
// through sharing (security.set, slates.issueInvite), which agents reach too.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { loadSlate } from './slate-access.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'

const uploadedFile = {
  type: 'object',
  properties: {
    fileName: { type: 'string', minLength: 1, maxLength: 260 },
    url: { type: 'string', maxLength: 2048, pattern: '^https?://[^\\s<>"]+$' },
    pending: { type: 'boolean' },
  },
  required: ['fileName'],
  additionalProperties: false,
}

export default defineAction({
  id: 'slates.updateSettings',
  title: 'Change a slate setting',
  description:
    "Turn the slate's agent conversation on or off (aiConversation.active; dormant keeps it but quiet), record the welcome conversation it started, or set the files attached to the conversation (at most 3, each by its web address). Only someone who may edit the slate can, and their agent. Who can see the slate is not a setting: change it through sharing (security.set, slates.issueInvite).",
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'PATCH', path: '/slates/{shareId}/settings', operationId: 'updateSlateSettings' } },
  // Sent again with the same Idempotency-Key, it answers as it did and saves nothing more (bound writes declare it).
  idempotency: 'optional',
  replay: 'stored',
  tool: { name: 'update_slate_settings', title: 'Change a slate setting', description: 'Turn a slate\'s agent conversation on or off, or set the files attached to it. Only on a slate you may edit.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      aiConversation: {
        type: 'object',
        properties: { active: { type: 'boolean' }, dormant: { type: 'boolean' } },
        additionalProperties: false,
      },
      welcomeAid: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' },
      uploadedFiles: { type: 'array', maxItems: 3, items: uploadedFile },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { shareId: { type: 'string' }, revision: { type: 'integer', minimum: 0 } },
    required: ['shareId', 'revision'],
  },
  async load(principal, input, ctx) {
    const { deps } = ctx
    // A token is first held to the slates it may reach (the rule every token's slate action applies).
    if (principal.kind === 'agent') await loadSlate(true)(principal, input, ctx)
    const found = await deps.resolveSlateForUser(input.shareId, principal.userId)
    if (!found?.canEdit) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    return found.slate
  },
  async handler(principal, input, { deps, resource: slate }) {
    const set = {}
    for (const key of ['active', 'dormant'])
      if (input.aiConversation?.[key] !== undefined) set[`options.ai.isConversation.${key}`] = input.aiConversation[key]
    if (input.welcomeAid !== undefined) set['options.welcomeAid'] = input.welcomeAid
    if (input.uploadedFiles !== undefined) set['options.uploadedFiles'] = input.uploadedFiles
    if (!Object.keys(set).length) throw problem(400, 'invalid_request', 'Name a setting to change.')
    try {
      const saved = await deps.saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'settings',
        // The edit right was read at load; a collaborator's rests on sharing, so the save holds
        // only while sharing is as it was read (the condition every content writer uses).
        conditions: { userId: slate.userId, ...sharedSaveConditions(slate, principal.userId) },
        build: () => ({ set }),
      })
      return { shareId: slate.shareId, revision: saved.revision }
    } catch (error) {
      if (error?.code === 'save_refused') throw problem(404, 'not_found', 'Slate not found or unavailable.')
      throw error
    }
  },
})
