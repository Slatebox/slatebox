// brand.get and brand.apply: a team's brand kit (Team settings > Branding) read by an agent, and put on a slate by
// Ask Slatebox ("apply our brand kit") or an agent, with a preview first. The kit stays a team admin's to
// change, in the app; these never write it. brand.apply in mode "preview" saves nothing: it answers the
// canvas operations Keep would save. A person's Keep saves them as their own edit; an agent's save is a
// suggestion people keep or discard, unless a person lets that agent edit directly (canvasEdit).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { applyToCanvas, canvasEdit } from './slate-operations.mjs'
import { ourKit } from '../teams/kit-team.mjs'
import { brandKitFrom, brandPlan, brandPlanWords } from '../../imports/api/common/brand-apply.mjs'
import { namedTeam } from '../teams/named-team.mjs'

const teamIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const pairOut = { type: ['object', 'null'], properties: { backgroundColor: { type: 'string' }, foregroundColor: { type: ['string', 'null'] } } }
const kitOut = {
  type: 'object',
  properties: {
    teamId: { type: ['string', 'null'] },
    hasKit: { type: 'boolean' },
    colors: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, value: { type: 'string' }, role: { type: ['string', 'null'] } }, required: ['value'] } },
    logo: { type: ['object', 'null'], properties: { name: { type: 'string' }, url: { type: 'string' } } },
    style: {
      type: ['object', 'null'],
      properties: { background: { type: ['string', 'null'] }, heading: pairOut, note: pairOut, headingFont: { type: ['string', 'null'] }, noteFont: { type: ['string', 'null'] } },
    },
  },
  required: ['teamId', 'hasKit', 'colors', 'logo', 'style'],
}

// A page says which team it shows (ctx.teamId, and the page's session of Ask Slatebox): once they have another open, that is said and no kit
// is read. → the team it shows, or undefined where it names none.
function openTeam(user, principal, ctx) {
  const shown = String(principal.tokenId ?? '').startsWith('session:') ? principal.teamId : principal.tokenId ? undefined : ctx.teamId
  if (shown !== undefined) namedTeam(user?.orgId || null, shown, { here: true })
  return shown
}

// The caller's team kit: the team they belong to, never another (teamId, when given, must be theirs).
async function kitFor(principal, teamId, ctx) {
  const { deps } = ctx
  const user = await deps.loadUser(principal.userId)
  const orgId = user?.orgId || null
  if (teamId && teamId !== orgId) throw problem(403, 'forbidden', 'You can read only your own team\'s brand kit.')
  openTeam(user, principal, ctx)
  if (!orgId || !deps.teamBrand) return { teamId: orgId, ...brandKitFrom({}) }
  return { teamId: orgId, ...brandKitFrom(await deps.teamBrand(orgId, principal.userId)) }
}

export const brandGet = defineAction({
  id: 'brand.get',
  title: 'Brand kit',
  description:
    'Your team\'s brand kit, as its admins set it in Team settings: its colors (with their roles: primary for headings, accent for notes, neutral for the background), the square logo, and the one slate style (background, heading and note colors, fonts). hasKit false when the team set none, or you are on no team. Read-only: only a team admin changes the kit, in the app.',
  // tool-only (client-render.mjs TOOL_ONLY_TOOLSETS): a typed tool of its own beside style_presentation, out of exec's description
  toolset: 'presenting',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/brand', operationId: 'getBrandKit' } },
  tool: { name: 'get_brand_kit', title: 'Read the brand kit', description: 'Read the person\'s team brand kit: its colors, logo and slate style, to make slates and presentations on brand.' },
  input: { type: 'object', properties: { teamId: teamIdInput }, additionalProperties: false },
  output: kitOut,
  async handler(principal, input, ctx) {
    return kitFor(principal, input.teamId, ctx)
  },
})

export const brandApply = defineAction({
  id: 'brand.apply',
  title: 'Apply the brand kit',
  description:
    'Put your team\'s brand kit on a slate: its background, its heading notes (a note with notes under it) and its other notes take the kit\'s colors and fonts. mode "preview" saves nothing and answers the canvas operations and a summary, to show before keeping; then call again in mode "save" with the expectedRevision the preview answered. A person\'s save is their own edit; an agent\'s is a suggestion people on the slate keep or discard, unless a person lets it edit directly. 409 slate_changed when a note it changes moved on since the preview. A slate already on brand, or a team with no kit: no operations, and reason says why.',
  // tool-only (client-render.mjs TOOL_ONLY_TOOLSETS): a typed tool of its own beside style_presentation, out of exec's description
  toolset: 'presenting',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  modes: ['save', 'preview'],
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/brand', operationId: 'applyBrandKit' } },
  tool: { name: 'apply_brand_kit', title: 'Apply the brand kit to a slate', description: 'Dress a slate in the team\'s brand kit (background, heading and note colors, fonts). Preview first (mode "preview"), then save; people keep or discard an agent\'s change.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision the preview answered. Left out, the slate\'s revision now.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      mode: { type: 'string', enum: ['save', 'preview'] },
      revision: { type: 'integer', minimum: 0 },
      operations: { type: 'array', items: { type: 'object' } },
      summary: { type: 'object', properties: { background: { type: ['string', 'null'] }, headings: { type: 'integer' }, notes: { type: 'integer' } } },
      words: { type: 'string' },
      reason: { type: ['string', 'null'] },
      outcome: { type: 'string', description: 'save: saved, or suggested (an agent\'s change waiting for people to keep).' },
    },
    required: ['shareId', 'mode', 'revision', 'operations', 'summary'],
  },
  load: loadSlateForCaller(true, { byProjectLink: true }),
  async handler(principal, input, ctx) {
    const { deps, mode, resource: slate } = ctx
    // The slate's own team decides whose kit it is (teams/kit-team.mjs), for an agent's token too, whichever of its person's teams it was made in:
    // it may change this slate already, and gets the kit only where its person is a full member. brand.get, which names a team and no slate, keeps to the token's.
    // (and a page left open on another team is told so first)
    const user = await deps.loadUser(principal.userId), shown = openTeam(user, principal, ctx)
    const kit = await ourKit(user, slate, { userId: principal.userId, shown, teamBrand: deps.teamBrand })
    const plan = brandPlan(slate, kit)
    const base = { shareId: slate.shareId, operations: plan.operations, summary: plan.summary, words: brandPlanWords(plan.summary), reason: plan.reason }
    // A preview reads; it never saves (and a plan with nothing in it saves nothing either).
    if (mode === 'preview' || !plan.operations.length) return { ...base, mode: mode === 'preview' ? 'preview' : 'save', revision: slate.revision ?? 0 }
    const edit = { plan: { message: 'Apply the brand kit', operations: plan.operations }, userMessage: 'Apply our brand kit: its colors, fonts and background', expectedRevision: input.expectedRevision ?? slate.revision ?? 0 }
    // The team's admins made the kit, not the caller: the save log says so (a sign-off reads it).
    const saving = { ...ctx, source: 'brand' }
    const result = principal.kind === 'agent' ? await canvasEdit(principal, edit, saving) : await applyToCanvas(principal, edit, saving)
    return { ...base, mode: 'save', revision: result.body?.revision ?? slate.revision ?? 0, outcome: result.body?.outcome === 'suggested' || result.status === 202 ? 'suggested' : 'saved' }
  },
})

export default [brandGet, brandApply]
