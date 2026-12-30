// What a slate's options hold of its maker's own work on it: what they typed or gave the agent, and what it planned
// from that. The one list: opening a slate, reading one, copying one, the library and signed versions all use it.
//   startTalk       the talk on /new: their first words, the plan made from them, the drawing's brief
//   creationBrief   the words the slate was made from; briefSource, the source text pasted with them
//   templatePrompt  the prompt a template was run with
//   welcomeAid      the older agent conversation; uploadedFiles, the files given to it
//   boardSource     where a board's cards came from: the tool read for it, its owner's organizations (tool-boards.mjs)
//   ai              its settings: the documents attached and the answers given (state flags stay: agentState)
// Who gets what (slateForReader): the owner all of it; someone who may edit all but the talk, which is its owner's
// (they get its state, which the page reads) and boardSource; anyone else none of it. A copy and a library version hold none.
import { isUserSelectableTemplate } from './template-policy.mjs'
import { withPageTouches } from './touches.mjs'

export const MAKERS_WORDS = Object.freeze(['startTalk', 'creationBrief', 'briefSource', 'templatePrompt', 'welcomeAid', 'uploadedFiles', 'boardSource', 'ai'])

const record = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Whether the options hold any of it. */
export const holdsMakersWords = (options) => record(options) && MAKERS_WORDS.some((key) => options[key] !== undefined && options[key] !== null)

const empty = (value) => value === undefined || value === null || value === '' || (typeof value === 'object' && Object.keys(value).length === 0)

/**
 * Whether the options say something a reader is not sent: any of it that is not empty and not only the state of a
 * conversation, or the address of the slate above (up). A version signed off with that in its file is told by this.
 */
export function saysMakersWords(options) {
  if (!record(options)) return false
  if (!empty(options.up)) return true
  return MAKERS_WORDS.some((key) => {
    if (empty(options[key])) return false
    if (key !== 'ai' || !record(options.ai)) return true
    const { aid: _aid, isConversation, ...rest } = options.ai
    if (Object.values(rest).some((value) => !empty(value))) return true
    if (empty(isConversation)) return false
    if (!record(isConversation)) return true
    const { id: _id, active: _active, dormant: _dormant, ...more } = isConversation
    return Object.values(more).some((value) => !empty(value))
  })
}

/** The options without any of it (and without the keys in `also`), the stored ones untouched. */
export function withoutMakersWords(options, also = []) {
  if (!record(options)) return options
  const kept = { ...options }
  for (const key of [...MAKERS_WORDS, ...also]) delete kept[key]
  return kept
}

// Whether a conversation runs on the slate, for a page that only watches it.
function agentState(ai) {
  const talk = record(ai) && record(ai.isConversation) ? ai.isConversation : null
  if (!talk) return null
  const state = Object.fromEntries(['id', 'active', 'dormant'].filter((key) => ['string', 'boolean'].includes(typeof talk[key])).map((key) => [key, talk[key]]))
  return { ...(typeof ai.aid === 'string' && { aid: ai.aid }), isConversation: state }
}

const sorted = (value) => JSON.stringify(value, (_key, inner) => (record(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner))

/**
 * Whether a page's `ai` is only the state a reader was sent of the stored one. A page opened to read and given edit
 * rights since holds that; its undo gives it to every page in the room, so any of them may save it: it says nothing new.
 */
export const isReadersAi = (sent, stored) => record(sent) && sorted(sent) === sorted(agentState(stored) ?? null)

/**
 * A slate as this reader may have it. isOwner, canEdit: what the slate's own rule answered for them. The original from
 * before its first style (styleOriginal) may hold notes deleted since: editors only. `up`, the address of the slate
 * above, is the owner's: a page's trail comes from trail.get, which asks whether its reader may open each slate.
 */
export function slateForReader(slate, { isOwner = false, canEdit = false } = {}) {
  if (isOwner === true || !record(slate) || !record(slate.options)) return slate
  const { startTalk, ai } = slate.options
  if (canEdit === true) {
    const { startTalk: _talk, up: _up, boardSource: _source, ...options } = slate.options
    if (record(startTalk)) options.startTalk = { v: startTalk.v, state: startTalk.state }
    return { ...slate, options }
  }
  const options = withoutMakersWords(slate.options, ['styleOriginal', 'up'])
  // an approved template's prompt is for whoever starts from it (SlateAIRunner loadTemplateIntoSlate, initAIConversation)
  if (isUserSelectableTemplate(slate) && slate.options.templatePrompt !== undefined) options.templatePrompt = slate.options.templatePrompt
  const state = agentState(ai)
  if (state) options.ai = state
  return { ...slate, options }
}

/** What slates.open answers, for the person who asked: one slate (slateBase, accessLevel), a list (slates), or neither. */
export function openAnswerFor(answer, userId) {
  if (!record(answer)) return answer
  const own = (slate) => Boolean(userId) && slate?.userId === userId
  // a list says who owns each slate, not who may edit it: another person's slate is listed as a reader has it
  if (Array.isArray(answer.slates)) return { ...answer, slates: answer.slates.map((slate) => withPageTouches(slateForReader(slate, { isOwner: own(slate) }))) }
  if (!answer.slateBase) return answer
  return { ...answer, slateBase: withPageTouches(slateForReader(answer.slateBase, { isOwner: own(answer.slateBase), canEdit: answer.accessLevel === 'EDIT' })) }
}

/** A library version's content as anyone may have it: an older one is read without them too. */
export function libraryContentForReader(content) {
  if (!record(content) || !record(content.slate) || !record(content.slate.options)) return content
  if (!holdsMakersWords(content.slate.options) && content.slate.options.up === undefined) return content
  return { ...content, slate: { ...content.slate, options: withoutMakersWords(content.slate.options, ['up']) } }
}
