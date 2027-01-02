// What a person wrote themselves, without the text they pasted or quoted beside it (an email, a message, notes). The names, companies and addresses
// inside such a text are somebody else's: they are drawn from, never looked up and never opened (site-guess.mjs, site-reader.mjs). When it is unclear
// where the pasted part ends, all that follows counts as pasted: the drawing still has every word of it, only no address is opened for it.
//   ownPart(text)   the same text, the pasted parts blanked (same length)
import { FIRST_NAMES } from './first-names.mjs'

const blank = (text) => text.replace(/[^\n]/g, ' ')

// a quotation of five words or more, or of more than a line, or one that is never closed ("acme.com" and "Juniper" in quotes are the person's own)
const QUOTED = /(?<!\d)(["“„«])([^"“”„«»]*)(["”“»]|$)/g
const long = (inside) => inside.trim().split(/\s+/).length >= 5 || /\n/.test(inside.trim())

const NOTE = 'e-?mails?|mails?|messages?|letters?|notes|transcript|minutes|thread|chat|reply|text|nachricht|brief|notizen|correo|mensaje|carta|notas|courriel|message|lettre'
const HEAD = 'from|to|cc|date|subject|sent|von|an|datum|betreff|gesendet|de|para|asunto|fecha|objet|à|oggetto'
const TO_THE_END = [
  // "this email: ...", "the message below ...", "aus dieser E-Mail: ..."
  new RegExp(`\\b(?:this|these|the|following|my|our|her|his|their|dies\\p{L}*|die|der|folgende\\p{L}*|este|esta|estas|estos|ce|cette)\\s+(?:\\p{L}+\\s+){0,2}?(?:${NOTE})\\b[^:\\n.!?]{0,60}(?::(?!//|\\s*(?:https?://|(?:[a-z0-9-]+\\.)+[a-z]{2,}(?![a-z])))|\\n)`, 'iu'),
  // an email's own head (two such lines, one under the other), a forwarded or an answered one
  new RegExp(`^[ \\t]*(?:${HEAD})[ \\t]*:.*\\n(?:[ \\t]*\\n)?[ \\t]*(?:${HEAD})[ \\t]*:`, 'im'),
  /^.{0,20}(?:original message|forwarded message|ursprüngliche nachricht)/im,
  /^[ \t]*on .{4,80} wrote:/im,
  // "Meeting notes", "Notes from today: ..."
  /^[ \t]*(?:(?:meeting|call|team|today['’]s) )?(?:notes|minutes|transcript)\b(?!\s+(?:on|for|about)\b)[^:\n.]{0,40}(?::(?!\s*(?:https?:|\S+\.[a-z]{2,}(?![a-z])))|\n)/im,
  // a letter that opens with a name alone on its line: "Marcus,"
  /^[ \t]*[A-Z][\p{L}'’-]+(?: [A-Z][\p{L}'’-]+)?,[ \t]*\n(?=.*\p{Ll})/mu,
  // a greeting that opens a letter: "Hi Theo," on its own line, after a colon, or at the very start when it is not to Slatebox
  /(?:^|[:\n])[ \t]*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|hallo|buenos días|buenas tardes|buongiorno|liebe[rs]?|sehr geehrte[rs]?|guten (?:tag|morgen)|hola|estimad[oa]s?|bonjour|cher|chère|ciao)[ \t]+(?!(?:there|slatebox|agent)\b|(?:all|team|everyone|everybody|guys|folks|zusammen|leute|alle|todos|equipo|a todos)[ \t]*[,!:]\s*(?:please|can you|could you|bitte|kannst|por favor|puedes|draw|make|create|explain|build|show|turn|map|plan|zeichne|erstelle|mach|dibuja|haz|crea|dessine)\b)[\p{L}.'’-]+(?:[ \t]+[\p{L}.'’-]+){0,3}[ \t]*[,!:\n]/iu,
]

// a line of a chat: "[10:42] Theo: ...", "Theo: ..."
const SPOKEN = /^[ \t]*(\[?\d{1,2}[:.]\d\d(?:[:.]\d\d)?(?:\s?[ap]m)?\]?[ \t,–-]*)?(\p{Lu}[\p{L}'’-]+)(?: \p{Lu}[\p{L}'’.-]*)?[ \t]*:[ \t]*\S/gmu
/** Where a pasted chat begins, or -1: a line somebody says at a time, one opened by a first name, or two by the same speaker. */
function chatFrom(text) {
  const lines = [...text.matchAll(SPOKEN)], who = lines.map((line) => line[2].toLowerCase())
  return lines.some((line, i) => line[1] || FIRST_NAMES.has(who[i]) || who.indexOf(who[i]) !== i) ? lines[0].index : -1
}

/** The text with everything pasted or quoted in it blanked. */
export function ownPart(text) {
  let own = String(text ?? '')
  for (const start of TO_THE_END) {
    const found = start.exec(own)
    if (found) own = own.slice(0, found.index) + blank(own.slice(found.index))
  }
  const chat = chatFrom(own)
  if (chat >= 0) own = own.slice(0, chat) + blank(own.slice(chat))
  return own
    .replace(QUOTED, (all, open, inside, close) => (long(inside) ? blank(all) : all))
    .replace(/^[ \t]*>.*$/gm, blank)
}
