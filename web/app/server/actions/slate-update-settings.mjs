// The slate settings the canvas page changes on its own (the AI conversation switch, the welcome
// conversation it started, the files attached to the conversation). The browser used to write
// these straight to the slates collection; now they are saved here, through the save core, by
// anyone who may edit the slate, and by their agent (a token with slates:write, PATCH
// /api/v1/slates/{shareId}/settings) under the same rule. Visibility is not a setting: it changes
// through sharing: slates.issueInvite and slates.revokeInvite, which agents reach too, and Share for a public one.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { loadSlate } from './slate-access.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { canvasEditRoute, refuseWhilePaused, SETTINGS_NEED_DIRECT, SLATE_OPTION_PATHS } from './slate-operations.mjs'

const HEX = '^#[0-9A-Fa-f]{6}$'
// The view and style settings (the Slate settings and Slate style panels): changed through the engine's own
// update_slate operation, the one exec and edit_slate send, so the slate stores them exactly as an agent's edit
// would (a new line color recolors the connectors too). Follow me is not an engine key: it is stored as the
// canvas's own switch stores it (options.followMe), and every screen reads it from there.
const VIEW_KEYS = { showGrid: 'showGrid', snapToObjects: 'snapToObjects', mindMapMode: 'mindMapMode', autoResize: 'autoResizeNodesBasedOnText', background: 'background', defaultLineColor: 'defaultLineColor' }
const LOOKS = ['background', 'defaultLineColor']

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
  title: 'Slate settings',
  description:
    "Turn the slate's agent conversation on or off (aiConversation.active; dormant keeps it but quiet), record the welcome conversation it started, or set the files attached to the conversation (at most 3, each by its web address). The view and style settings too: showGrid, snapToObjects, mindMapMode, autoResize (notes size to their words), followMe (everyone on the slate follows your view), background ({ color }) and defaultLineColor. Only someone who may edit the slate can, and their agent. Who can see the slate is not a setting: slates.issueInvite turns on its link, slates.revokeInvite turns it off, and its owner makes it public in its Share dialog.",
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'PATCH', path: '/slates/{shareId}/settings', operationId: 'updateSlateSettings' } },
  // Sent again with the same Idempotency-Key, it answers as it did and saves nothing more (bound writes declare it).
  idempotency: 'optional',
  replay: 'stored',
  tool: { name: 'update_slate_settings', title: 'Change a slate setting', description: 'Change a slate\'s settings: the grid, snap to objects, mind map mode, auto-size notes, follow me, the background color, the line color, its agent conversation, or the files attached to it. Only on a slate you may edit.' },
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
      showGrid: { type: 'boolean', description: 'Show the grid.' },
      snapToObjects: { type: 'boolean', description: 'Notes snap to other notes as they are moved.' },
      mindMapMode: { type: 'boolean', description: 'Mind map mode.' },
      autoResize: { type: 'boolean', description: 'Notes grow and shrink to fit their words.' },
      followMe: { type: 'boolean', description: 'Everyone on the slate follows your view.' },
      background: { type: 'object', properties: { color: { type: 'string', pattern: HEX } }, required: ['color'], additionalProperties: false, description: 'The slate background, as a #rrggbb color.' },
      defaultLineColor: { type: 'string', pattern: HEX, description: 'The color of lines (connectors), as #rrggbb.' },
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
    const found = await deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.canEdit) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    return found.slate
  },
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    await refuseWhilePaused(principal, ctx)
    const set = {}
    for (const key of ['active', 'dormant'])
      if (input.aiConversation?.[key] !== undefined) set[`options.ai.isConversation.${key}`] = input.aiConversation[key]
    if (input.welcomeAid !== undefined) set['options.welcomeAid'] = input.welcomeAid
    if (input.uploadedFiles !== undefined) set['options.uploadedFiles'] = input.uploadedFiles
    if (input.followMe !== undefined) set['options.followMe'] = input.followMe
    const changes = Object.fromEntries(Object.entries(VIEW_KEYS).filter(([key]) => input[key] !== undefined).map(([key, engineKey]) => [engineKey, input[key]]))
    const viewChanges = Object.keys(changes).length > 0
    if (!Object.keys(set).length && !viewChanges) throw problem(400, 'invalid_request', 'Name a setting to change.')
    // What everyone sees drawn (the background, the color of the lines) has no suggestion to keep, so it is a person's to
    // change, or an agent's a person lets edit: as edit_slate answers. The switches are any editor's agent's.
    if (LOOKS.some((key) => input[key] !== undefined) && (await canvasEditRoute(principal, ctx)).kind === 'suggest') throw problem(409, 'needs_direct_edit', SETTINGS_NEED_DIRECT)
    try {
      const saved = await deps.saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'settings',
        // The edit right was read at load; a collaborator's rests on sharing, so the save holds
        // only while sharing is as it was read (the condition every content writer uses).
        conditions: { userId: slate.userId, ...sharedSaveConditions(slate, principal.userId) },
        // the engine's update_slate on the slate as stored (inside the save), so a save that landed first is built on
        build: (current) => {
          if (!viewChanges) return { set }
          const applied = deps.applySlateOperationPlanToJSON(structuredClone({ ...(current ?? slate), nodes: (current ?? slate).nodes || [] }),
            { message: 'Slate settings', operations: [{ kind: 'update_slate', changes }] }, { requireMatches: false, userMessage: 'Change the slate settings and background' })
          const viewSet = {}
          for (const key of Object.keys(changes)) {
            const path = SLATE_OPTION_PATHS[key]
            viewSet[path] = path.split('.').reduce((value, part) => value?.[part], applied.slate)
          }
          if (changes.defaultLineColor !== undefined) viewSet.nodes = applied.slate.nodes
          return { set: { ...set, ...viewSet } }
        },
      })
      return { shareId: slate.shareId, revision: saved.revision }
    } catch (error) {
      if (error?.code === 'save_refused') throw problem(404, 'not_found', 'Slate not found or unavailable.')
      throw error
    }
  },
})
