// What a shared link is called and what is said of it, the same in the Share window, the Shared links page, the Export
// window and Ask Slatebox. It reads the answers of links.get, links.share and links.list (server/actions/links.mjs). Pure.

const ANYONE = 'anyone_with_link'
/** What a link can open beside its page, in order, with its name on a tick box or a button. present and pptx need a presentation. */
export const LINK_PARTS = Object.freeze([['png', 'PNG'], ['svg', 'SVG'], ['pdf', 'PDF'], ['present', 'Presentation'], ['pptx', 'PowerPoint']])
const NAMES = Object.freeze({ view: 'Page', ...Object.fromEntries(LINK_PARTS) })
const DECK_PARTS = Object.freeze(['present', 'pptx'])

export const LINK_CARD_WORDS = Object.freeze({
  title: 'Link for anyone',
  off: 'Anyone with the link sees the slate as it is now, without an account. You can turn it off at any time.',
  on: 'Anyone with this link can open it, without an account.',
  paused: 'This link is paused: a board on the slate hides a note that it shows, or asks about cards that it shows. Update the link to open it again, without the note or the answers.',
  outdated: 'The slate changed since. The link still shows it as it was.',
  moved: 'The slate changed just now. Publish it as it is now?',
  copies: 'People can make their own copy',
  create: 'Create link',
  update: 'Update link',
  change: 'Change what it opens',
  turnOff: 'Turn off link',
  sure: 'Turn off this link? It stops working for everyone who has it, and its files with it.',
  keep: 'Keep it',
  turnedOff: 'The link is turned off.',
  guest: 'Save your work first, then make a link that anyone can open.',
  mayNot: 'Only the slate\'s owner, or the owner or a manager of its project, can make this link.',
  noDeck: 'Press Present once to add the presentation.',
  looking: 'Looking for this slate’s link…',
  notFound: 'Slatebox could not see whether this slate has a link. Check your connection and try again.',
  again: 'Try again',
  // making the slate private (ui/components/links/goPrivate.jsx)
  alsoOn: 'This slate also has a link that anyone can open. It keeps working on a private slate until you turn it off.',
  offToo: 'Also turn off the link for anyone',
  privateBoth: 'The slate is private, and its link for anyone is turned off.',
  privateKept: 'The slate is private. Its link for anyone is still on.',
  privateStill: 'The slate is private, but its link for anyone could not be turned off. Turn it off in Share.',
  privateUnknown: 'The slate is private. Slatebox could not see whether it also has a link for anyone: look in Share.',
})

const SAID = Object.freeze({ view: 'a page', png: 'a PNG', svg: 'an SVG', pdf: 'a PDF', present: 'the presentation', pptx: 'a PowerPoint file' })
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
const inOrder = (forms) => ['view', ...LINK_PARTS.map(([form]) => form)].filter((form) => forms.includes(form))

export const partName = (form) => NAMES[form] || form
/** "Page, PNG and Presentation" */
export const partsWords = (forms) => listed(inOrder(forms).map(partName))
/** "a page, a PNG and the presentation" */
export const opensWords = (forms) => listed(inOrder(forms).map((form) => SAID[form]))

/** Whether this person has a presentation of the slate that a link could play (links.get's answer). */
export const hasDeck = (answer) => (answer?.links || []).some((row) => row.kind === 'present' || row.format === 'pptx')
/** The parts a link of this slate could open: all but the presentation's, when there is none. */
export const partsFor = (answer) => LINK_PARTS.filter(([form]) => !DECK_PARTS.includes(form) || hasDeck(answer) || answer?.link?.forms.includes(form))

/**
 * The addresses of the link that is on, for copying: [{ form, name, url }], the page first. A picture's address is the one
 * that shows it, to put in a page or a chat.
 */
export function addressesOf(answer) {
  if (!answer?.link) return []
  const rows = answer.links.filter((row) => row.access === ANYONE)
  return answer.link.forms.map((form) => {
    const row = rows.find((one) => (one.format || one.kind) === form)
    return row ? { form, name: partName(form), url: row.src || row.url } : null
  }).filter(Boolean)
}

export const openedWords = (opens) => (!opens ? 'Not opened yet' : opens === 1 ? 'Opened once' : `Opened ${opens.toLocaleString('en-US')} times`)
const day = (iso, zone) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', ...(zone && { timeZone: zone }) })
export const madeByWords = (madeBy) => (madeBy?.kind === 'agent' ? `Shared by ${madeBy.name || 'an agent'}` : 'Shared in Slatebox')
/** One line about a link: who shared it and when, how often it was opened, and when it ends if it does. */
export function aboutLink(link, { timeZone } = {}) {
  return [
    link.updatedAt ? `${madeByWords(link.madeBy)} on ${day(link.updatedAt, timeZone)}` : madeByWords(link.madeBy),
    link.opens === null || link.opens === undefined ? '' : openedWords(link.opens),
    link.endsAt ? `Works until ${day(link.endsAt, 'UTC')}` : '',
  ].filter(Boolean).join(' · ')
}
