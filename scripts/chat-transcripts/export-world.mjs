// A slate world for the export transcripts (conversational parity, unit 3): Ada's slate, with Gamma
// connected and on the slate, Google Drive connected, and Canva as the Canva service says it (ready,
// connect or unset), all through the real connector service (places.list, places.saveTo, places.run,
// places.pending, places.settlePending), so a transcript's Save to card resolves exactly as the app's does.
import { INVITE_CARDS, GALLERY, NATIVE_ADDRESSES } from '../../enterprise/common/gallery.mjs'
import { checkAgentPlan } from '../../enterprise/server/agent-plans.mjs'
import { createConnectorService, memoryStore } from '../../enterprise/server/service.mjs'
import { normalizeTools } from '../../enterprise/server/tools.mjs'
import { DRIVE_TOOL_KINDS, DRIVE_TOOLS } from '../../enterprise/server/google/google.mjs'
import { connectorSuggestions } from '../connector-suggestions-world.mjs'

const GAMMA = GALLERY.find((c) => c.id === 'gamma')
const GAMMA_ADDRESS = 'https://mcp.gamma.app/mcp'
const CANVA_ADDRESS = 'canva://account'
const GAMMA_RAW = [
  { name: 'generate', description: 'Create a presentation, document, social post or webpage.', inputSchema: { type: 'object', properties: { inputText: { type: 'string' }, title: { type: 'string' }, format: { type: 'string' } }, required: ['inputText'] } },
  { name: 'get_generation_status', description: 'Poll a generation.', inputSchema: { type: 'object', properties: { generationId: { type: 'string' } }, required: ['generationId'] }, annotations: { readOnlyHint: true } },
]
const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })
const consent = (raw, kinds) => normalizeTools(raw, kinds).map(({ name, title, description, group, destructive, hash }) => ({ name, title, description, group, ...(destructive && { destructive }), hash, policy: destructive ? 'off' : 'allow' }))

export function exportWorld({ canva = 'ready', drive = true } = {}) {
  const slate = { _id: 'slateX', shareId: 'shareX', userId: 'ada', revision: 1, options: { name: 'Q1 plan' }, nodes: [
    { options: { id: 'n1', text: 'Launch plan', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } },
  ] }
  const live = connectorSuggestions(slate)
  const outsideCalls = []
  const session = {
    discover: async (address) => ({ tools: structuredClone(address === NATIVE_ADDRESSES.googledrive ? DRIVE_TOOLS : GAMMA_RAW), serverInfo: { name: 'x' } }),
    callTool: async (address, _fetch, { name, args, check }) => {
      check?.(structuredClone(address === NATIVE_ADDRESSES.googledrive ? DRIVE_TOOLS : GAMMA_RAW))
      outsideCalls.push({ address, name, args })
      if (name === 'generate') return json({ generationId: 'gen_1', status: 'pending' })
      if (name === 'get_generation_status') return json({ status: 'completed', gammaUrl: 'https://gamma.app/docs/q1' })
      return json({})
    },
  }
  const connections = memoryStore()
  const integrations = memoryStore()
  const gammaTools = consent(GAMMA_RAW, checkAgentPlan(GAMMA.recipe).tools)
  integrations.rows.push({ _id: 'ig', ownerId: 'ada', kind: 'mcp', address: GAMMA_ADDRESS, host: 'mcp.gamma.app', galleryId: 'gamma', name: 'Gamma', tools: gammaTools, status: 'active', defaultContextLevel: 'request', colorIndex: 2 })
  connections.rows.push({ _id: 'cg', ownerId: 'ada', inviterName: 'Ada', slateId: 'slateX', shareId: 'shareX', name: 'Gamma', address: GAMMA_ADDRESS, host: 'mcp.gamma.app', galleryId: 'gamma', integrationId: 'ig', tools: gammaTools, contextLevel: 'slate', mode: 'suggest', colorIndex: 2, agentId: 'agent-cg', status: 'active' })
  if (drive) integrations.rows.push({ _id: 'id', ownerId: 'ada', kind: 'native', address: NATIVE_ADDRESSES.googledrive, host: 'drive', galleryId: 'googledrive', name: 'Google Drive', tools: consent(DRIVE_TOOLS, DRIVE_TOOL_KINDS), status: 'active', defaultContextLevel: 'request', colorIndex: 3 })
  const service = createConnectorService({
    connections,
    outside: memoryStore(),
    integrations,
    slateSettings: memoryStore(),
    suggestions: { ...live.suggestions, retext: (s, change) => live.store.retext(s, change), keep: async () => null },
    fetch: async () => { throw new Error('no network in this test') },
    session,
    model: async () => { throw new Error('a place entry never asks the planner') },
    applyOperations: live.applyOperations,
    access: { forUser: async (shareId, userId) => (shareId === 'shareX' && ['ada', 'sam'].includes(userId) ? { slate, canRead: true, canEdit: true } : null), reload: async () => slate },
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: (name) => name,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    gallery: async () => INVITE_CARDS,
    nativeState: async (address, userId) => (address === CANVA_ADDRESS && userId === 'ada' ? canva : null),
    origin: () => 'https://test.slatebox.com',
    sleep: async () => {},
    later: () => {},
    audit: () => {},
  })
  const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
  const token = (userId, tokenName = 'Claude') => ({ kind: 'agent', userId, tokenId: 't-' + userId, tokenName, scopes: ['slates:read', 'slates:write'] })
  return { service, slate, outsideCalls, ada: person('ada'), sam: person('sam'), adaToken: token('ada') }
}
