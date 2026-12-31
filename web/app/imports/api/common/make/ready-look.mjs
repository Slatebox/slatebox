// Looking through the finished pages (server/design/ready, which stays on the server): their families as a person says them, the kinds
// of "What should we make?" they are for, where their small pictures are, and "show me your newsletters" read as a sentence. The list
// itself (ready-list.mjs) comes with the gallery. Pure and small: the start page and Ask Slatebox read it.

/** id: the family of a template. make: the kind a press on one makes. words: what people call them. */
export const LOOKS = Object.freeze([
  { id: 'news', label: 'Newsletters', make: 'newsletter', kinds: ['newsletter'], words: ['newsletters?', 'news ?letters?', 'bulletins?', 'gazettes?'] },
  { id: 'event', label: 'Flyers', make: 'flyer', kinds: ['flyer', 'poster'], words: ['flyers?', 'fliers?', 'leaflets?', 'posters?', 'handouts?'] },
  { id: 'invite', label: 'Invitations', make: 'invitation', kinds: ['invitation'], words: ['invitations?', 'invites?', 'save the dates?', 'announcements?'] },
  { id: 'post', label: 'Posts', make: 'post', kinds: ['post', 'story'], words: ['(?:social |instagram |facebook )?posts?', '(?:instagram )?stor(?:y|ies)'] },
  { id: 'list', label: 'Menus', make: 'menu', kinds: ['menu'], words: ['menus?', 'price lists?'] },
  { id: 'cover', label: 'Covers', make: 'cover', kinds: ['cover'], words: ['(?:presentation |report )?covers?'] },
  { id: 'card', label: 'Cards', make: 'card', kinds: ['card'], words: ['(?:greeting |birthday |thank[- ]you |holiday )?cards?'] },
  { id: 'business', label: 'Business cards', make: 'business-card', kinds: ['business-card'], words: ['(?:business|visiting|calling) cards?'] },
  { id: 'resume', label: 'Resumes', make: 'resume', kinds: ['resume'], words: ['resumes?', 'cvs?'] },
  { id: 'certificate', label: 'Certificates', make: 'certificate', kinds: ['certificate'], words: ['certificates?', 'diplomas?', 'award certificates?'] },
].map(Object.freeze))
const BY_ID = new Map(LOOKS.map((one) => [one.id, one]))
export const lookOf = (id) => BY_ID.get(id) ?? null
/** The family that has finished pages of a kind, or null. */
export const lookFor = (kind) => LOOKS.find(({ kinds }) => kinds.includes(kind))?.id ?? null

/** A page's small picture. v: what it was drawn from, so a new one is fetched when a page changes. */
export const pictureUrl = ({ id, v }) => `/finished/${id.replace('/', '-')}.webp?v=${v}`

const START = String.raw`(?:please\s+|(?:can|could|may|would)\s+(?:i|you|we)\s+(?:please\s+)?|(?:i|we)(?:['’]d|\s+would)?\s+(?:like|want)\s+to\s+)?`
const SHOW = String.raw`(?:show(?:\s+(?:me|us))?|see|look\s+(?:through|at)|browse|view)`
const WHOSE = String.raw`(?:(?:all|some)\s+(?:of\s+)?)?(?:(?:the|your|some|any|a\s+few)\s+)?(?:(?:finished|ready(?:[- ]made)?|example|sample)\s+)?`
const PAGES = String.raw`(?:finished\s+pages|templates?|designs|examples|pages)`
const END = String.raw`(?:\s+(?:you\s+have|to\s+(?:start\s+from|pick\s+from|choose\s+from|look\s+(?:at|through))|please|first))*`
const WHAT = LOOKS.map(({ words }) => `(${words.join('|')})`).join('|')
const OF_KIND = new RegExp(`^${START}${SHOW}\\s+${WHOSE}(?:${WHAT})(?:\\s+${PAGES})?${END}$`, 'i')
const KIND_OF = new RegExp(`^${START}${SHOW}\\s+${WHOSE}${PAGES}\\s+(?:for|of)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:${WHAT})${END}$`, 'i')
const WHICH = new RegExp(`^(?:what|which)\\s+(?:kinds?\\s+of\\s+)?(?:${WHAT})(?:\\s+${PAGES})?\\s+(?:do\\s+you\\s+have|are\\s+there|have\\s+you\\s+got)$`, 'i')
const HAVE = new RegExp(`^do\\s+you\\s+have\\s+(?:any\\s+|some\\s+)?(?:(?:finished|ready(?:[- ]made)?|example|sample)\\s+)?(?:${WHAT})(?:\\s+${PAGES})?$`, 'i')
const ANY = new RegExp(`^(?:${START}${SHOW}\\s+${WHOSE}(?:finished\\s+pages|templates|template\\s+gallery|gallery(?:\\s+of\\s+templates)?)${END}|(?:what|which)\\s+templates\\s+(?:do\\s+you\\s+have|are\\s+there)|template\\s+gallery)$`, 'i')
// "show me the newsletter", "show my cards", "open the menu": something of theirs, or a part of this app
const ONE = /\b(?:the|this|that)\s+(?:finished\s+)?(?:newsletter|flyer|flier|leaflet|poster|handout|invitation|invite|post|story|menu|cover|card|resume|cv|certificate|diploma|bulletin|gazette|price list|cards|posts|stories|menus)$/i
const OURS = /\b(?:you|your|templates?|designs|examples?|finished|ready|sample)\b/i
/**
 * "Show me your newsletters", "what flyers do you have", "browse templates" → { family } (null: all of them), or null when the
 * words ask for anything else: something of their own ("show me the menu", "show my cards"), or something to be made.
 */
export function lookAsk(text) {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?\s]+$/, '')
  if (!said || said.length > 90 || ONE.test(said)) return null
  if (ANY.test(said)) return { family: null }
  for (const pattern of [OF_KIND, KIND_OF, WHICH, HAVE]) {
    const found = pattern.exec(said)
    if (!found) continue
    const at = LOOKS.findIndex((_one, i) => found[i + 1]), word = found[at + 1]
    // (one of a thing is theirs or to be made: "show me a card"; more of them are ours to show)
    if (pattern === OF_KIND && !/s$/i.test(word) && !new RegExp(`${PAGES}${END}$`, 'i').test(said)) return null
    // ("show cards", "view stories" on a board that is full of them: ours only when they say so)
    if (['post', 'cover', 'card', 'resume', 'certificate'].includes(LOOKS[at].id) && !OURS.test(said)) return null
    return { family: LOOKS[at].id }
  }
  return null
}
/** What is said over them. */
export const lookLine = (family) => (family ? `Here are the ${lookOf(family).label.toLowerCase()}. Press one to put it on this slate: its words are samples that say what goes there.` : 'Here are the finished pages. Press one to put it on this slate: its words are samples that say what goes there.')
/** The same, where a press puts what they have written on it. */
export const wordedLine = (family) => `Press one of the ${lookOf(family).label.toLowerCase()} to put it on this slate with your own words on it.`
export const LOOK_WORDS = Object.freeze({ title: 'Finished pages', button: 'Look through finished pages', line: 'Press one to open it. Every word on it is a sample that says what goes there.', worded: 'Press one to open it with your words. What you have not said yet stands there as a sample.', back: 'Back to the choices' })
