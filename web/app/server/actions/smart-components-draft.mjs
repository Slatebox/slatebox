// smartComponents.draft: build a custom smart component from plain words. Slatebox drafts it (a board of lanes,
// its cards and its drag rules; or, kind grid, a printable page) through the board builder's own drafting and
// quality gate, and opens it on a new private builder slate of the caller's, as library.branch opens one.
// From there it is grown with workshop_edits (slates.applyOperations), kept with library.saveDraft, and
// shared with library.setAudience or library.submit: the same steps a person takes in the app.
// The work is server/library/component-draft.mjs (deps.componentDrafts).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { COMPONENT_DRAFT_KINDS, COMPONENT_DRAFT_LIMITS } from '../library/component-draft.mjs'

const serviceOf = (deps) => {
  if (!deps.componentDrafts) throw problem(501, 'not_available', 'Drafting smart components is not available on this server.')
  return deps.componentDrafts
}

export const smartComponentsDraft = defineAction({
  id: 'smartComponents.draft',
  title: 'Draft a smart component',
  description:
    'Builds a custom smart component (a board of lanes, cards and drag rules) from plain words. Say what the board is for, its lanes, what the cards are and the drag rules ("a hiring pipeline: Applied, Screen, Onsite, Offer; Onsite holds five; a card moves one step at a time"). The agent drafts it (metered as a board draft; one a minute, a wait shared with your own board builder; refused first once the daily smart components are used up), held to the same quality gate, and it opens on a new private builder slate of yours (shareId). Change it there with workshop_edits (apply_operations), then keep it with library.saveDraft (private to you) and share it with library.setAudience or library.submit. kind grid drafts a printable page instead. A draft the gate turns down is refused with 422 weak_draft and the problems it found (details.problems): say more and try again.',
  // a tool of its own, not a line of exec's description (client-render.mjs TOOL_ONLY_TOOLSETS)
  toolset: 'drafting',
  kind: 'write',
  scope: 'slates:write',
  // An agent's door: a person builds on a builder slate by chat in the app (library.branch, workshops.draft).
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/smart-components/drafts', operationId: 'draftSmartComponent' } },
  idempotency: 'optional',
  replay: 'stored',
  input: {
    type: 'object',
    properties: {
      description: { type: 'string', minLength: COMPONENT_DRAFT_LIMITS.descriptionMin, maxLength: COMPONENT_DRAFT_LIMITS.descriptionMax, description: 'What the component is for, in plain words: its lanes, its cards and the rules for moving them.' },
      title: { type: 'string', minLength: 1, maxLength: COMPONENT_DRAFT_LIMITS.title, description: 'Its name (the draft names it otherwise).' },
      kind: { type: 'string', enum: [...COMPONENT_DRAFT_KINDS], description: 'component (by default): a board of lanes with drag rules; grid: a printable page.' },
    },
    required: ['description'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string', description: 'The new private builder slate it opened on.' },
      revision: { type: 'integer' },
      boardId: { type: 'string', description: 'Its board on that slate (for workshop_edits and library.saveDraft).' },
      kind: { type: 'string', enum: [...COMPONENT_DRAFT_KINDS] },
      title: { type: 'string' },
      outline: {
        type: 'object',
        properties: { lanes: { type: 'array', items: { type: 'string' } }, cards: { type: 'integer' }, rules: { type: 'integer' } },
        description: 'What was drafted, in brief: its lanes, and how many cards and rules.',
      },
    },
    required: ['shareId', 'revision', 'boardId', 'kind', 'title', 'outline'],
  },
  failure: { code: 'draft_failed', message: 'That could not be drafted just now. Try again.' },
  tool: { name: 'draft_smart_component', title: 'Build a smart component from words', description: 'Build a custom smart component (a board of lanes, cards and drag rules) or a printable page from plain words, on a new private builder slate; then change it with edit_slate and save it with save_library_draft.' },
  handler: (principal, input, { deps }) => serviceOf(deps).draft(principal, input),
})

export default [smartComponentsDraft]
