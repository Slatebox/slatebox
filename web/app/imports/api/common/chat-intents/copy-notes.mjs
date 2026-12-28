// "Copy these three to my Launch slate" in Ask Slatebox: the notes selected on the canvas, copied onto another slate of the
// person's (chat-cards/CopyNotesCard.jsx; the registry actions slates.notesTo and slates.takeNotes). It does in one sentence
// what Copy here and Paste there do.
// Narrow on purpose, and anchored at both ends: it is about notes ("these", "the selected notes") and names another slate,
// so "copy this slate to my team", "copy the link" and "copy these to Google Drive" go where they went.
// Pure: no Meteor, no React.
const COUNT = String.raw`(?:\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|few|both)`
const NOTES = String.raw`(?:notes?|shapes?|cards?|boxes|things|items|drawings?|pictures?|photos?|stickies|sticky notes?)`
const THESE = String.raw`(?:these|those|them|it|this|both(?:\s+of\s+(?:these|them))?|(?:these|those|the|my)\s+${COUNT}(?:\s+selected)?(?:\s+${NOTES})?|(?:this|these|those)\s+${NOTES}|(?:the|my)\s+(?:selected|highlighted)\s+${NOTES}|(?:the|my)\s+selection|what\s+i(?:'ve|\s+have)?\s+selected|the\s+${NOTES}\s+i(?:'ve|\s+have)?\s+selected)`
const SLATE = String.raw`(?:slate|canvas)`
const VERB = new RegExp(String.raw`^(?:copy|paste|duplicate|bring)\s+${THESE}\s+(?:over\s+)?(?:to|into|onto|on|in)\s+(.+)$`, 'i')
const WHERE = [
  // "another slate", "one of my other slates": which one is chosen on the card
  { find: new RegExp(String.raw`^(?:another|a\s+different|some\s+other|one\s+of\s+my(?:\s+other)?|my\s+other|the\s+other)\s+${SLATE}s?$`, 'i'), name: () => '' },
  // "the slate called Launch", "my slate "Launch""
  { find: new RegExp(String.raw`^(?:the|my|our)\s+${SLATE}\s+(?:(?:called|named)\s+)?(.{1,200})$`, 'i'), name: (found) => found[1] },
  // "my Launch slate", "the "Launch plan" slate", "Launch slate"
  { find: new RegExp(String.raw`^(?:(?:my|the|our)\s+)?(.{1,200}?)\s+${SLATE}$`, 'i'), name: (found) => found[1] },
]
// no name of a slate: "this slate" is where they are, and a new one is made in New slate
const NO_NAME = /^(?:this|that|same|the\s+same|a|an|a?\s*new|a\s+(?:new|blank|fresh|separate|second).*|new|blank|every|all|each)$/i
const unquoted = (name) => name.replace(/^["'“”]+|["'“”]+$/g, '').trim()

/** "copy these three to my Launch slate" → { name: 'Launch' }; "to another slate" → { name: '' }; else null. */
export function matchCopyNotes(text) {
  const to = VERB.exec(String(text ?? '').trim())?.[1]
  if (!to) return null
  for (const { find, name } of WHERE) {
    const found = find.exec(to)
    if (!found) continue
    const said = unquoted(name(found))
    return NO_NAME.test(said) || (!said && name(found)) ? null : { name: said }
  }
  return null
}

export const COPY_NOTES_ROWS = Object.freeze([
  {
    intent: 'notes.copyTo',
    match: (text, ctx) => { const args = ctx?.shareId !== null ? matchCopyNotes(text) : null; return args && { args } },
    actionId: 'slates.takeNotes',
    card: 'copy-notes',
    mcpTool: null,
    personOnly: true,
    personOnlyReason: 'It is about the notes selected on the person\'s own screen, so the person presses the slate they go to. An agent calls slates.takeNotes with the notes\' ids.',
    reply: ({ name }) => (name ? `The notes you selected, onto "${name}".` : 'The notes you selected, onto another slate of yours.'),
  },
])
