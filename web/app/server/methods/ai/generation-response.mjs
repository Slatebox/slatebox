import { holdsNote, leaveOutEmpty, PARTLY, readLists } from './note-lists.mjs'

const isNothing = (value) => value == null || value === false || (typeof value === 'string' && !value.trim())
  || (typeof value === 'object' && Object.values(value).every(isNothing))

/** Whether an answer holds nothing whatever: no note, change, removal, style or word. */
export const holdsNothing = (args) => isNothing(args)

/** Whether an answer holds a note or category the page can draw: one with an id, and words or a picture. */
export const drawsSomething = (args) => [args?.notes, args?.categories].some((list) => Array.isArray(list)
  && list.some((one) => one?.id && !one.templateDetails && !isNothing([one.description, one.noun, one.imageSearch, one.textLines])))

// Words that ask the person for something without a question mark ("Tell me which month").
const ASKS = /\b(tell me|let me know|please (tell|say|share|give|choose|pick|describe|specify|provide)|i need to know|which one)\b/i

/**
 * Whether an answer without a drawing asks the person something back: that is an answer, shown and charged. Other words where
 * a drawing was asked for are not one ("Here is your plan."). doubt: a request without a question mark counts too.
 */
export const asksBack = (args, { doubt = false } = {}) => typeof args?.suggestion === 'string'
  && (/[?\uff1f\u061f\u037e\u055e]/.test(args.suggestion) || (doubt && (args.waiting === true || ASKS.test(args.suggestion))) && !isNothing(args.suggestion))

/** A kind's own check on a new slate's first drawing: one that only misses its line for the chat is drawn, not thrown away. */
export const firstDrawingCheck = (check) => (answer) => {
  const wrong = check(answer), args = answer?.toolCall?.arguments
  if (wrong?.code !== 'generationSuggestionMissing' || !drawsSomething(args)) return wrong
  return check({ ...answer, toolCall: { ...answer.toolCall, arguments: { ...args, suggestion: '-' } } })
}

const PICTURE = 'imageSearch'
/** Whether a request's tools let the agent ask for searched pictures. */
export const offersPictures = (tools) => Array.isArray(tools) && JSON.stringify(tools).includes(`"${PICTURE}":`)
/** The same request for someone who can't have them: the tools without the field, and the kind's own words about it answered.
 *  say: what the agent tells whoever asks for pictures there (a class slate has none). */
export function withoutPictures({ functions, prompts }, { say = null } = {}) {
  return {
    functions: JSON.parse(JSON.stringify(functions, (key, value) => {
      if (key === PICTURE) return undefined
      return key === 'required' && Array.isArray(value) ? value.filter((name) => name !== PICTURE) : value
    })),
    prompts: [{ role: 'system', content: `Pictures can't be searched for on this slate: never use ${PICTURE}, and say it with words, shapes and emoji instead.${say ? ` If you are asked for pictures or photos, tell them exactly this in your suggestion: "${say}"` : ''}` }, ...prompts],
  }
}

/** The same functions where a drawing's pictures are searched for in few words alone (server/pictures/words.mjs mayGoOut): said where the
 *  words are asked for. */
export function withFewWords(functions) {
  if (!Array.isArray(functions)) return functions
  const given = JSON.parse(JSON.stringify(functions))
  for (const one of given) for (const list of ['notes', 'categories']) {
    const field = one?.parameters?.properties?.[list]?.items?.properties?.[PICTURE]
    if (field && typeof field === 'object') field.description = `${field.description ? `${String(field.description).replace(/\.?\s*$/, '.')} ` : ''}One to three plain English words for the thing to see, never a name.`
  }
  return given
}
/** The most pictures a drawing gets from the open collections. */
export const MOST_PICTURES = 6
/** The same request where a drawing may have a few pictures from the open collections (images.js ownPicturesOpen): every note may
 *  name one, also of a kind that has no such field, none must, and the agent is told how. */
export function withFewPictures({ functions, prompts }, most = MOST_PICTURES) {
  const field = { type: 'string', description: 'Only where a picture helps this note: the one thing to see in it, in one to three plain English words.' }
  const given = Array.isArray(functions) ? JSON.parse(JSON.stringify(functions)) : functions
  for (const one of Array.isArray(given) ? given : []) for (const list of ['notes', 'categories']) {
    const items = one?.parameters?.properties?.[list]?.items
    if (!items?.properties || (list === 'categories' && !(PICTURE in items.properties))) continue
    items.properties[PICTURE] = field
    if (Array.isArray(items.required)) items.required = items.required.filter((name) => name !== PICTURE)
  }
  return {
    functions: given,
    prompts: [{ role: 'system', content: `Up to ${most} notes of this drawing may have a picture. Give those notes ${PICTURE}: the one thing to see, in one to three plain English words, such as "beagle", "sunflower" or "lighthouse". Name it as an encyclopedia would name its article: an animal, a plant, a landscape, a building or an object, never a person, a brand or an idea. Every note also keeps its own words, for a picture may not be found. Don't write about the pictures.` }, ...prompts],
  }
}

function validationError(code, retryPrompt) {
  return { code, retryPrompt }
}

function validateNodeCollection(nodes, collectionName, seenIds) {
  if (nodes == null) return null
  if (!Array.isArray(nodes)) {
    return validationError(
      `generation${collectionName}Invalid`,
      `Call respond again with ${collectionName.toLowerCase()} as an array.`
    )
  }

  return (
    nodes
      .map((node) => {
        if (!node || typeof node !== 'object' || Array.isArray(node)) {
          return validationError(
            'generationNodeInvalid',
            `Every ${collectionName.toLowerCase()} item must be an object.`
          )
        }

        if (
          typeof node.id !== 'string' ||
          !node.id.trim() ||
          node.id.trim().toLowerCase() === 'main' ||
          typeof node.description !== 'string' ||
          !node.description.trim() ||
          typeof node.isUpdate !== 'boolean'
        ) {
          return validationError(
            'generationNodeInvalid',
            'Every category and note must include a unique non-main id, a non-empty description, and a boolean isUpdate value.'
          )
        }

        const normalizedId = node.id.trim().toLowerCase()
        if (seenIds.has(normalizedId)) {
          return validationError(
            'generationDuplicateNodeId',
            'Call respond again with a unique id for every category and note.'
          )
        }
        seenIds.add(normalizedId)

        if (
          !Array.isArray(node.parentCategoryIds) ||
          node.parentCategoryIds.some(
            (parentId) => typeof parentId !== 'string' || !parentId.trim()
          )
        ) {
          return validationError(
            'generationParentReferencesInvalid',
            'Every category and note must include parentCategoryIds as an array of non-empty ids. Use main for the root topic.'
          )
        }
        return null
      })
      .find(Boolean) || null
  )
}

function validateDeleteIds(value, propertyName) {
  if (value == null) return null
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== 'string' || !id.trim())
  ) {
    return validationError(
      'generationDeleteIdsInvalid',
      `${propertyName} must be an array of non-empty ids.`
    )
  }
  return null
}

export function normalizeGenerationParentIds(
  parentCategoryIds = [],
  {
    mainNodeId,
    noteIds = [],
    forceNoteParents = false,
    attachOrphansToMain = false,
  } = {}
) {
  const normalizedNoteIds = new Set(
    noteIds.map((noteId) => `${noteId}`.replace(/^(note_|category_)/, ''))
  )
  const normalizedParents = [
    ...new Set(
      parentCategoryIds
        .filter((parentId) => typeof parentId === 'string' && parentId.trim())
        .map((parentId) => {
          const rawParentId = parentId.trim()
          const unprefixedParentId = rawParentId.replace(
            /^(note_|category_)/,
            ''
          )
          if (['none', 'null'].includes(unprefixedParentId.toLowerCase())) {
            return null
          }
          if (
            ['main', 'main_category'].includes(
              unprefixedParentId.toLowerCase()
            )
          ) {
            return mainNodeId || 'category_main'
          }
          const prefix =
            forceNoteParents || normalizedNoteIds.has(unprefixedParentId)
              ? 'note_'
              : 'category_'
          return `${prefix}${unprefixedParentId}`
        })
        .filter(Boolean)
    ),
  ]
  if (
    normalizedParents.length === 0 &&
    attachOrphansToMain &&
    mainNodeId
  ) {
    return [mainNodeId]
  }
  return normalizedParents
}

export function shouldAttachGenerationOrphansToMain({
  mainNodeId,
  isAdhoc,
  layoutType,
} = {}) {
  return Boolean(mainNodeId) && !isAdhoc && layoutType?.val !== 'none'
}

// first: a new slate's first drawing, which isn't thrown away for what is missing beside its notes
export default function validateGenerationResponse({ toolCall, first = false } = {}) {
  if (toolCall?.name !== 'respond') {
    return validationError(
      'generationToolMissing',
      'Call the respond tool now. Do not answer with plain text.'
    )
  }

  const args = toolCall.arguments
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return validationError(
      'generationArgumentsInvalid',
      'Call respond again with one valid JSON object as its arguments.'
    )
  }

  readLists(args)
  leaveOutEmpty(args)
  const drawn = first && holdsNote(args)
  if (!drawn && (typeof args.suggestion !== 'string' || !args.suggestion.trim())) {
    return validationError(
      'generationSuggestionMissing',
      'Call respond again and include a concise, non-empty suggestion.'
    )
  }

  // a change that names no note, or a list that is none, and nothing beside it: said here, or the agent's words tell of what
  // never happened (beside others it is said in the chat, and they are kept)
  if (args[PARTLY] === 'lists' && ![args.notes, args.categories].some((list) => list?.length > 0)) {
    return validationError(
      'generationListsUnreadable',
      'Call respond again. "notes" and "categories" are lists of objects, and every change (isUpdate) needs the id of the note it changes.'
    )
  }

  const seenIds = new Set()
  return (
    validateNodeCollection(args.categories, 'Categories', seenIds) ||
    validateNodeCollection(args.notes, 'Notes', seenIds) ||
    validateDeleteIds(args.deleteCategoryIds, 'deleteCategoryIds') ||
    validateDeleteIds(args.deleteNoteIds, 'deleteNoteIds') ||
    null
  )
}

// The sentence a new slate's first drawing is asked with. Some providers take no named tool (Meta answers 400 to any tool choice but "auto"
// (dev.meta.ai/docs/tool-calling), so the words say what the name says to the others.
// The one exception is a question for the person, for a request without a subject; it has its place in the call.
export const DRAW_NOW =
  'What is said above about layout, style, colors and mood is for you: follow it, and never write it on the slate. Draw this now: your whole answer is one call of the respond function with every note in it. Write nothing outside that call, no outline and no introduction. The only exception: when the request does not say what the drawing is about, send no notes and ask the person one short question in suggestion instead.'

/**
 * Whether an answer in plain text is one short question to the person: a single line that ends by asking. An outline or an
 * introduction is never one.
 */
export function shortQuestion(text) {
  const said = typeof text === 'string' ? text.trim() : ''
  return said.length <= 200 && /[?\uff1f\u061f\u037e]$/.test(said) && !/\n/.test(said) && !/(^|\s)(\d+[.)]|[-*\u2022])\s/.test(said)
}

/**
 * The second and last time a first drawing is asked for, after an answer without a note: not the same way again, but as plain
 * text instead of the tool. drawingIn (note-lists.mjs) reads it.
 */
export function secondDrawingAsk({ functions, prompts } = {}) {
  const tool = functions?.find((one) => one?.name === 'respond')
  if (!tool) return {}
  return { functions: undefined, function_call: undefined, prompts: [...(prompts ?? []), { role: 'user',
    content: `Draw this now. Write the drawing itself as plain text: one JSON object and nothing before or after it, with every note in its "notes" list, each with only the few words people are to read there and nothing of what this request says about layout or style. No tool is needed. The object's form, as a JSON schema: ${JSON.stringify(tool.parameters)}` }] }
}

/**
 * What a new slate's first drawing changes in its request, for a kind that draws with `respond`, whatever the kind's own
 * prompt or tool choice says: the tool is named, and the last words ask for it. Nothing for a kind without that tool.
 * The prompts are a new list: what is kept for later turns stays as it was, so the agent may answer those in words.
 */
export function firstDrawingAsk({ functions, prompts } = {}) {
  if (!functions?.some((tool) => tool?.name === 'respond')) return {}
  return { function_call: { name: 'respond' }, prompts: [...(prompts ?? []), { role: 'user', content: DRAW_NOW }] }
}
