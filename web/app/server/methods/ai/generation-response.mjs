const isNothing = (value) => value == null || value === false || (typeof value === 'string' && !value.trim())
  || (typeof value === 'object' && Object.values(value).every(isNothing))

/** Whether an answer holds a note or category the page can draw: one with an id, and words or a picture. */
export const drawsSomething = (args) => [args?.notes, args?.categories].some((list) => Array.isArray(list)
  && list.some((one) => one?.id && !one.templateDetails && !isNothing([one.description, one.noun, one.imageSearch, one.textLines])))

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

export default function validateGenerationResponse({ toolCall } = {}) {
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

  if (typeof args.suggestion !== 'string' || !args.suggestion.trim()) {
    return validationError(
      'generationSuggestionMissing',
      'Call respond again and include a concise, non-empty suggestion.'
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
  'Draw this now: your whole answer is one call of the respond function with every note in it. Write nothing outside that call, no outline and no introduction. The only exception: when the request does not say what the drawing is about, send no notes and ask the person one short question in suggestion instead.'

/**
 * Whether an answer in plain text is one short question to the person: a single line that ends by asking. An outline or an
 * introduction is never one.
 */
export function shortQuestion(text) {
  const said = typeof text === 'string' ? text.trim() : ''
  return said.length <= 200 && /[?\uff1f\u061f\u037e]$/.test(said) && !/\n/.test(said) && !/(^|\s)(\d+[.)]|[-*\u2022])\s/.test(said)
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
