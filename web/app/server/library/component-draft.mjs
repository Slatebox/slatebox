// smartComponents.draft, without Meteor (server/library/component-draft-meteor.js wires the real drafting; the
// tests use a stand-in). A smart component (a board of lanes, its cards and its drag rules) or a printable
// page, drafted from a person's words by their agent, through the same drafting and quality gate as the
// board builder's own chat and For you's Build it, and opened on a new private builder slate of theirs,
// as library.branch opens one. From there the agent changes it with workshop_edits (slates.applyOperations)
// and keeps it with library.saveDraft, library.setAudience and library.submit, as the person would.
//
// Nothing more than the person may do: their own slate, their own draft (never a guest's: save the account
// first), the board builder's one-draft-a-minute wait (one wait per person: the agent's drafts and the person's
// own board builder share it) and its meter (the drafting's), and the library's daily branch allowance, checked
// before the drafting so a refused draft is never billed.
import { buildProblems } from '../personal/core.mjs'
import { repairComponent } from '../../imports/api/common/builder-freeform.mjs'

export const COMPONENT_DRAFT_KINDS = Object.freeze(['component', 'grid'])
export const COMPONENT_DRAFT_LIMITS = Object.freeze({ descriptionMin: 10, descriptionMax: 1200, title: 120 })
export const COMPONENT_DRAFT_WORDS = Object.freeze({
  guest: 'Sign up to keep your own smart components.',
  weakDraft: 'The draft was not good enough to keep. Say more about the lanes, the cards and the rules, and try again.',
})

const fail = (status, code, message, details) => Object.assign(new Error(message), { status, code, ...(details !== undefined && { details }) })

/**
 * deps: {
 *   draft({ userId, brief, format })   → the drafted board (workshops.js draftForAgent), or throws the drafting's refusal
 *   library                            canBuildDrafted(principal) (throws when today's branches are spent),
 *                                      buildDrafted(principal, { workshop, title }) → { shareId, revision, boardId }
 *   chat({ userId, map, input })       smartComponents.refine: one turn of the board's own conversation (workshops.js
 *                                      chatForAgent) → { reply, workshop | null, override?, action? }
 *   editsBetween(before, after)        the workshop_edits that turn one board into the other (the engine's kits)
 * }
 */
export const REFINE_LIMITS = Object.freeze({ words: 1200 })
export function createComponentDrafts({ draft, library, chat = null, editsBetween = null }) {
  async function draftComponent(principal, input = {}) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', COMPONENT_DRAFT_WORDS.guest)
    const kind = input.kind || 'component'
    if (!COMPONENT_DRAFT_KINDS.includes(kind)) throw fail(400, 'invalid_request', 'kind is component or grid.', { field: 'kind' })
    const description = typeof input.description === 'string' ? input.description.trim() : ''
    if (description.length < COMPONENT_DRAFT_LIMITS.descriptionMin || description.length > COMPONENT_DRAFT_LIMITS.descriptionMax)
      throw fail(400, 'invalid_request', `Describe it in ${COMPONENT_DRAFT_LIMITS.descriptionMin} to ${COMPONENT_DRAFT_LIMITS.descriptionMax} characters.`, { field: 'description' })
    // today's branch allowance first: the drafting is billed, so a draft that would be refused is never made
    await library.canBuildDrafted(principal)
    const drafted = await draft({ userId: principal.userId, brief: description, format: kind })
    const problems = buildProblems(drafted, kind, description)
    // what the quality gate found is written for an agent: it goes back in details, for the next try
    if (problems.length) throw fail(422, 'weak_draft', COMPONENT_DRAFT_WORDS.weakDraft, { problems: problems.map((problem) => String(problem).slice(0, 400)).slice(0, 12) })
    const board = kind === 'grid' ? drafted : repairComponent(drafted, { message: description }).workshop
    const title = (typeof input.title === 'string' && input.title.trim() ? input.title.trim() : board.title || 'Untitled smart component').slice(0, COMPONENT_DRAFT_LIMITS.title)
    const made = await library.buildDrafted(principal, { workshop: { ...board, title }, title })
    return { shareId: made.shareId, revision: made.revision, boardId: made.boardId, kind, title, outline: outlineOf(board, kind) }
  }
  /**
   * smartComponents.refine: the person's agent asks a board in plain words, as the person asks it in its
   * conversation (Change this board: "add a Blocked lane that holds three", "cards move one step at a time").
   * → { reply, edits (workshop_edits that make the board's proposal; none when it only answers), needsPerson }.
   * The edits are saved by slates.applyOperations, by the rules every edit meets.
   */
  async function refineComponent(principal, { shareId, boardId, revision, words, map, workshop }) {
    if (!principal?.userId || principal.kind === 'guest') throw fail(403, 'sign_in_to_publish', COMPONENT_DRAFT_WORDS.guest)
    if (!chat || !editsBetween) throw fail(501, 'not_available', 'Changing a board in words is not available on this server.')
    const message = typeof words === 'string' ? words.trim() : ''
    if (!message || message.length > REFINE_LIMITS.words) throw fail(400, 'invalid_request', `Say the change in 1 to ${REFINE_LIMITS.words} characters.`, { field: 'words' })
    const turn = await chat({ userId: principal.userId, map: Boolean(map), input: { shareId, boardId, revision, message } })
    const reply = typeof turn?.reply === 'string' ? turn.reply : ''
    // a move the board's rules refuse ("Move anyway") is a person's call: said, never made here
    if (turn?.override) return { reply, edits: [], needsPerson: true }
    if (!turn?.workshop) return { reply, edits: [], needsPerson: false }
    return { reply, edits: editsBetween(workshop, turn.workshop), needsPerson: false }
  }
  return { draft: draftComponent, refine: refineComponent }
}

// What was drafted, in brief, so the agent can say it back without reading the slate: lane names, card and rule counts.
function outlineOf(board, kind) {
  if (kind === 'grid') return { lanes: [], cards: 0, rules: 0 }
  return {
    lanes: (board.lanes || []).map((lane) => String(lane.label || '').slice(0, 80)).slice(0, 24),
    cards: Array.isArray(board.cards) ? board.cards.length : 0,
    rules: Array.isArray(board.behaviour?.rules) ? board.behaviour.rules.length : 0,
  }
}
