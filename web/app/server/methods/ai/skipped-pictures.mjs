// The welcome kinds build every chart and diagram from notes (shapes, labels, icons, lines) and are never offered
// raw SVG any more (generation-kinds-data.mjs). A model that still sends a note drawn as SVG (templateDetails) gets
// that note left out, never silently: the server logs it and the conversation says so in plain words.
export const SKIPPED_PICTURE_WORDS = 'A picture was skipped.'

/** The notes of a response that came as raw SVG pictures (templateDetails), which are not drawn. */
export function skippedPictureNotes(notes) {
  return (Array.isArray(notes) ? notes : []).filter((note) => note && typeof note === 'object' && note.templateDetails)
}

/** The log line for skipped pictures: how many, and which kind of slate asked (no note content). */
export function skippedPictureLog(count, { kind = null, conversation = null, shareId = null } = {}) {
  return `[welcome] ${count} picture${count === 1 ? '' : 's'} the model drew as raw SVG skipped ${JSON.stringify({ kind, conversation, shareId })}`
}

// Someone asked for a drawing with pictures and it got none: no search here, none for this person, or nothing found. Said once,
// in the conversation, in place of a drawing that quietly leaves them out.
export const NO_PICTURES_WORDS = "I couldn't add pictures to this drawing. To add your own, select a note and open More › Picture."

// The same for a guest, where an account is what is missing.
export const NO_PICTURES_GUEST_WORDS = "I couldn't add pictures to this drawing: that takes an account, which is free."

const PICTURES = '(?:pictures|photos|photographs|images)'
const ASKED = new RegExp(`\\band\\s+(?:some\\s+)?${PICTURES}\\b|\\b(?:with|plus|add|adding|include|including|use|using|show|showing|find|want|need)\\s+(?:[\\w'-]+\\s+){0,3}?${PICTURES}\\b|\\b${PICTURES}\\s+(?:of|for|from)\\b|\\b(?:a|one)\\s+(?:picture|photo|photograph|image)\\s+(?:for|per|on|in|next to|beside)\\s+(?:each|every)\\b|\\beach\\s+with\\s+(?:a|its|their)\\s+(?:own\\s+)?(?:picture|photo|photograph|image)\\b`, 'i')
const DECLINED = new RegExp(`\\b(?:no|not|without|never|don'?t|do not|avoid|skip)\\s+(?:[\\w'-]+\\s+){0,3}?${PICTURES}\\b`, 'i')
/** Whether someone's words ask for pictures in the drawing ("dog breeds with pictures"), not for a drawing called a picture. */
export const asksForPictures = (words) => { const said = String(words ?? '').replace(/[’]/g, "'"); return ASKED.test(said) && !DECLINED.test(said) }

/** The words of the last turn a person took in a request's prompts, whatever shape the provider wants them in. */
export function lastWords(prompts) {
  const last = (Array.isArray(prompts) ? prompts : []).filter((one) => one?.role === 'user').at(-1)?.content
  return (Array.isArray(last) ? last : [last]).map((part) => (typeof part === 'string' ? part : part?.text ?? '')).join('\n')
}

/**
 * What the agent handed on about a new slate (its instructions and the gathered items), with the person's own wish for
 * pictures kept: the drawing's request is written from these alone, and an agent that shortens "a farm, with pictures" to
 * "a farm" would leave the pictures out without a word. Said in the instructions, or in the idea for a kind that takes none.
 * on: whether this server has the open collections on; without them it is what the agent handed on, as it always was.
 */
export function picturesHandedOn({ instructions, intentionItems } = {}, words, kind, { on = false } = {}) {
  const handed = [instructions, ...(Array.isArray(intentionItems) ? intentionItems : []).map((item) => item?.value)].join('\n')
  if (!on || !asksForPictures(words) || asksForPictures(handed)) return { instructions, intentionItems }
  if (JSON.stringify(kind?.ai ?? '').includes('{{instructions}}')) return { instructions: `${instructions ?? ''} Draw it with pictures.`.trim(), intentionItems }
  return { instructions, intentionItems: (intentionItems ?? []).map((item) => (item?.key === 'idea' ? { ...item, value: `${item.value}, with pictures` } : item)) }
}
