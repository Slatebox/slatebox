// What the agent says of its own change, beside Keep and Discard: in the same call as the change, so it costs nothing more. What the
// change does to what is there is said by code (imports/api/common/what-changed.mjs); this is the why, and what could not be done.
export const TELL_MOST = 260

const TELL = 'What you say to the person about this change, in their language: one or two short sentences, as a colleague at the table would say them. The card already names each change to what was there, so say why it is better this way, or for something new what it is; when they asked for something you could not do, say that first, plainly. When they asked a question (how much, how many, which one, does it fit), answer it first, with the number: what stands on the slate is no answer to them. Always give it with a new drawing. Never thank them, praise the request, ask whether they like it, or name ids, coordinates, methods or notes by number. Nothing is saved until they keep it, so never say that it is done, saved or added. What you draw does nothing by itself: never call it live, never say that anybody can tap, vote, answer, join, sign up or pay on it, that it runs, counts or updates, and never make up a code or a number of answers. A poll, timer, form, sign-up sheet, calendar or payment button you drew is called a drawing of one.'

/** The conversation's exec tool, with room for that. The tool other agents are served is not this one. */
export const withTell = (tool) => ({ ...tool, parameters: { ...tool.parameters, properties: { ...tool.parameters?.properties, tell: { type: 'string', maxLength: 400, description: TELL } } } })

// words of the machine room: a sentence with one of them is left out
const MACHINE = /\b(?:applyOperations|slates?\.(?:get|apply)|slatebox\.|expectedRevision|shareId|nodeIds?|note ids?|JSON|xPos|yPos|px|undefined|NaN|preview-|as an AI|language model)\b|[{}<>]|\b[xy]\s*[=:]\s*-?\d/i
// and of a person's own subject as well ("the program for the theater evening", "what the kidney's function is"): left out unless they, or the
// notes it is about, say the word themselves
const EITHER = /\b(?:revision|API|payload|operation|coordinate|pixel|script|program|function|null)s?\b/gi
const said = (word, theirs) => new RegExp(`\\b${word.toLowerCase().replace(/s$/, '')}`, 'i').test(theirs)
// and what was never true of a preview, or says nothing
const EMPTY = /^(?:sure|certainly|of course|absolutely|great(?: question| idea)?|happy to help|here you go|done|all set|i hope|let me know|feel free|would you like|do you (?:like|want)|how does (?:this|that))\b[^.!?…]*[.!?…]*$/i
const CLAIMS = /\b(?:has|have|is|are|was|were|i(?:'|’)?ve|i)\s+(?:now\s+|been\s+|already\s+)*(?:saved|kept|published)\b/i

// Keep and Discard are said by the card when something waits, and what lands on an empty slate has neither ("you can keep or discard the preview. It's on your slate now.")
// Only the thing itself may stand between keep and discard: "You can keep receipts for seven years, then discard them." is the answer.
const THING = "(?:it|this|that|them|these|(?:the|this|that|these|my)\\s+(?:previews?|changes?|drawing|result|version|slate|update)(?:\\s+below)?)"
const OFFER = `(?:you can|you may|please)\\s+(?:now\\s+|then\\s+|either\\s+)*(?:(?:keep|accept)(?:\\s+${THING})?\\s+or\\s+(?:discard|reject)(?:\\s+${THING})?|review\\s+the preview(?:\\s+(?:and|then)\\s+keep(?:\\s+or\\s+discard)?\\s+it)?)(?:\\s+(?:now|below|when you(?:'|’)?re ready|as you like))?`
const CHOICE = new RegExp(`(?:\\s?[—–;,:-]\\s?(?:(?:and|so) )?| (?:and|so) )${OFFER}(?=[.!?…]|$)|(?<=^|[.!?…] )${OFFER}(?:[.!?…]+ ?|$)`, 'gi')

/** That as it is shown: plain words, whole sentences, at most TELL_MOST characters; '' when nothing of it can be. theirs: what the person said, and the words of the notes. */
export function tellOf(words, theirs = '') {
  if (typeof words !== 'string') return ''
  const plain = words.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim().replace(CHOICE, '')
  const sentences = plain.match(/[^.!?…。！？]+(?:[.!?…。！？]+["”’)]*(?=\s|$|[^\d\s])|[.!?…。！？]+(?=\d)|$)/g) ?? []
  // ("2.5 degrees" is no end of a sentence)
  const joined = sentences.reduce((all, one) => { if (all.length && /\d[.]$/.test(all.at(-1)) && /^\d/.test(one)) all[all.length - 1] += one; else all.push(one); return all }, []).map((one) => one.trim()).filter(Boolean)
  let out = ''
  for (const one of joined) {
    if (MACHINE.test(one) || (one.match(EITHER) ?? []).some((word) => !said(word, theirs)) || EMPTY.test(one) || CLAIMS.test(one)) continue
    const next = out ? `${out} ${one}` : one
    if (next.length > TELL_MOST) break
    out = next
  }
  return out && !/[.!?…。！？]["”’)]*$/.test(out) ? `${out}.` : out
}
