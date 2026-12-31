// The language a start conversation's plan is in ("German"): the agent says it once, with the plan, from the person's own words or their wish
// ("in Spanish"). It goes along with every board and the drawing made from that plan, so none of them guesses it again.
const NAME = /^\p{L}[\p{L}\p{M} ()'’-]{1,39}$/u
// (said in the field where no language is meant)
const NO_NAME = /^(?:(?:none|unknown|any|auto|default|null|undefined|same)\b|not |the (?:language|same|person))/i

/** The language's name as the agent gave it, or '' when it is no such name. */
export const languageName = (raw) => (typeof raw === 'string' && NAME.test(raw.trim()) && !NO_NAME.test(raw.trim()) ? raw.trim() : '')

/** What is asked of whatever makes a part of the plan, or '' where the plan names no language. */
export function writtenIn(language) {
  const name = languageName(language)
  return name && `Write every title, heading, label, card and note in ${name}, also where this request is in another language. Keep the names of products, companies, people and places as they are.`
}

/** The same for the drawing a talk's plan asked for (server/start/talk-build.mjs keeps both on the slate): '' for any message a person writes. */
export function drawingLanguage(board, message) {
  const talk = board?.options?.startTalk
  return talk?.state === 'built' && talk.drawBrief === String(message ?? '').trim() ? writtenIn(talk.plan?.language) : ''
}
