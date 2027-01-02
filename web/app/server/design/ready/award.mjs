// A sentence that asks for a certificate, as its parts: what it is called, who it is for, for what, whose it is, the day, who signs.
// Only what they wrote, in their own words; what is not said stays empty (complete.mjs). Pure.
import { plain } from './kinds.mjs'

const NAME = String.raw`(?:(?:Dr|Mr|Mrs|Ms|Mx|Prof|Sr|Sra)\.? )?\p{Lu}[\p{L}'’.-]*(?: (?:(?:de|da|dos|del|la|van|von|der|bin|al) )*\p{Lu}[\p{L}'’.-]*){0,3}`
const title = (text) => text.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (letter) => letter.toUpperCase()).replace(/(?<=\S )(Of|The|And|For|In|A|An|To|At|On)(?= )/g, (word) => word.toLowerCase())
/** What is written over it where they did not say: from the reason they gave, else the plain one. */
const OVER = {
  thanks: ['Certificate of Appreciation', 'Certificado de agradecimiento', 'Certificado de agradecimento', 'Certificat de remerciement', 'Dankurkunde'], done: ['Certificate of Completion', 'Certificado de finalización', 'Certificado de conclusão', 'Attestation de réussite', 'Teilnahmezertifikat'],
  part: ['Certificate of Participation', 'Certificado de participación', 'Certificado de participação', 'Certificat de participation', 'Teilnahmeurkunde'], any: ['Certificate of Achievement', 'Certificado de reconocimiento', 'Certificado de reconhecimento', 'Certificat de mérite', 'Ehrenurkunde', 'Attestato di merito'],
}
const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'it'], inLang = (row, lang) => row[Math.max(0, LANGS.indexOf(lang))] ?? row[0]
export const LEAD = { given: ['Presented to', 'Se otorga a', 'Concedido a', 'Décerné à', 'Verliehen an', 'Conferito a'], thanks: ['With thanks to', 'Con gratitud a', 'Com gratidão a', 'Avec nos remerciements à', 'Mit Dank an'] }
const THANKS = /\b(?:thank\w*|appreciat\w*|gratitude|years of service|retir\w+|volunteer\w*|agradec\w+|gracias|gratidao|obrigad[oa]|remerci\w*|merci|dank\w*)\b/, DONE = /\b(?:complet\w+|finish\w*|passed|course|training|class in|workshop|hours|curso|capacitacion|formacion|formacao|conclu\w+|terminad\w+|formation|stage|kurs|lehrgang|schulung|bestanden|abgeschlossen)\b/, PART = /\b(?:participat\w+|taking part|took part|particip\w+|teilnahme|teilgenommen)\b/
/** A heading any certificate may have, whoever writes it: it names nobody and says nothing of them. */
export const isHeading = (text) => /^(?:certificate|diploma|award) of (?:appreciation|achievement|completion|participation|recognition|attendance|merit|excellence|thanks|training|service)$/i.test(text) || Object.values(OVER).flat().some((one) => plain(one) === plain(text))
/** "In recognition of ten years of service": how such a line begins is no praise; what follows is held to their words. */
export const reasonOf = (text) => text.replace(/^(?:in (?:grateful )?(?:recognition|appreciation) (?:of|for)|with (?:our )?thanks for|for having|en reconocimiento (?:de|a|por)|en agradecimiento por|em reconhecimento (?:a|de|por)|en reconnaissance de|in anerkennung (?:für|von)|als dank für)\s+/iu, '')
/** The heading by itself, in this language: for what they asked for, and nothing of a number in it. */
export const headingFor = (words, lang) => inLang(OVER[toneOf(words)], lang)
/** → the kind of heading and of first line these words call for. */
export const toneOf = (words) => (THANKS.test(plain(words)) ? 'thanks' : PART.test(plain(words)) ? 'part' : DONE.test(plain(words)) ? 'done' : 'any')
export const headingOf = (words, lang) => inLang(OVER[toneOf(words)], lang)
export const leadOf = (words, lang) => inLang(LEAD[toneOf(words) === 'thanks' ? 'thanks' : 'given'], lang)
/** The name is to be written on it by hand: "leave the name empty". */
export const BLANK = /\b(?:leave|keep) (?:(?:the|a|some) )?(?:names?|name line|space for (?:the )?names?|room for (?:the )?names?)\b(?:.{0,18}\b(?:empty|blank|open|free))?|\bblank (?:name|line for the name)|\b(?:space|room|line) (?:for|to write) (?:the |a |each )?names?\b|\bno name\b/i

const TITLE = String.raw`(?:head|vice|assistant|lead|senior|deputy|chief|instructor|teacher|coach|principal|director|manager|trainer|headteacher|president|chair\p{Ll}*|supervisor|pastor|captain|founder|owner|dean|nurse|doctor|secretary|treasurer|CEO)`
const IS_OFFICE = new RegExp(String.raw`^${TITLE}(?!\p{L})`, 'iu')
// "signed by the director Ana Ruiz", "signed by Omar Haddad, head of operations", "instructor Luis Ferrer", "and Head of nursing Tom Bell"
const SIGNED = new RegExp(String.raw`(?<!\p{L})(?:to be |is )?(?:[Ss]igned|[Ss]ignature|[Ss]igns)(?: (?:by|of|is))?:? (?:the |our )?(?:(\p{L}[\p{L} ]{2,34}?) )??(${NAME})(?:, (?:the |our )?(${TITLE}(?: (?:of |for )?\p{Ll}+){0,4}))?(?=$|[\s,.;)])`, 'u')
const OFFICER = new RegExp(String.raw`(?<=^|[\s,;(])(?:and |& |y |e |et |und )?(?:by )?(?:[Tt]he |[Oo]ur )?((?:${TITLE.slice(3, -1).split('|').map((one) => `${one[0] === 'C' ? 'C' : `[${one[0].toUpperCase()}${one[0]}]`}${one.slice(1)}`).join('|')})(?: (?:of |for )?\p{Ll}+){0,3}):? (${NAME})(?=$|[\s,.;)])`, 'u')
const PLACE = /(?<!\p{L})(?:school|elementary|academy|college|university|clinic|hospital|center|centre|club|bank|church|library|company|group|team|society|foundation|association|inc|llc|gmbh|ltd|works|studio|choir|league|department|office|preschool|kindergarten|middle|high|bakery|rail|escuela|colegio|instituto|escola|école|ecole|schule|\p{L}*verein|verein|kita)(?!\p{L})|\p{L}(?:schule|verein|club)(?!\p{L})|\d/iu
const NAMED = [/\b((?:certificate|diploma) of (?!the\b)[a-z]+)\b/i, /\b((?:employee|student|reader|teacher|player|volunteer|artist|athlete|star|helper|citizen|colleague|team member|nurse|driver|seller) of the (?:month|week|year|quarter|season|term|day))\b/i, /\b(perfect attendance(?: award)?)\b/i,
  // ("a kindness award", "a swim certificate": what it is called; "an award", "a school certificate" are only how it is asked for)
  /\b((?!(?:an?|the|this|that|student|school|class|employee|staff|work|new|nice|simple|quick|pretty|fancy|formal|printable|blank|gift|make|create|design|draw|print|one|two|award|certificate|for|with|my|our|me|us|as|to|you|need|want|and|or)\b)[a-z'’-]{3,}(?: (?!for\b)[a-z'’-]{3,})? award|(?!(?:an?|the|this|that|student|school|class|employee|staff|work|new|nice|simple|quick|pretty|fancy|formal|printable|blank|gift|make|create|design|draw|print|one|two|award|certificate|for|with|my|our|me|us|as|to|you|need|want|and|or)\b)[a-z'’-]{3,}(?: (?!for\b|award\b)[a-z'’-]{3,})? certificate)\b(?! ceremony)/i]
// how it is asked for, at the front of the sentence or of a piece of it
const ASKED = /^(?:(?:please|can you|could you|i need|we need|i want|we want|i'd like|make|create|design|draw|write|do|print|me|us|an?|the|my|our|some|another|new|nice|simple|quick|pretty|fancy|formal|printable|blank|award|school|student|class|work|training|course|gift|thank[- ]you|crea|hazme|haz|una?|uma?|une|eine?|erstelle|mach|certificates?|diplom[ae]?s?|awards?|certificados?|reconocimiento|constancia|certificats?|attestations?|urkunden?|zertifikate?|teilnahmebescheinigung)(?!\p{L})[:,]?\s*)+/iu
const CLOSED = /^(?:letter|a4|landscape|portrait|wide|in \w+(?: and \w+)?|\d+(?:\.\d+)? ?x ?\d+.*|and|for|to|with|the|date|on|in|at|who|an?|of|from|by)$/i
const FOR = String.raw`(?:for|to|is|awarded to|presented to|goes to|name:?|para|pour|à|für|an)`

/** design: what designContext makes of the request. → { title?, who?, why?, more?, host?, day?, signs?, blank? } */
export function awardOf(design) {
  const out = {}, signs = []
  let rest = String(design.words ?? '').replace(/\s*\n+\s*/g, '. ').replace(/[ \t]+/g, ' ').trim()
  const cut = (at, long) => { rest = `${rest.slice(0, at)} | ${rest.slice(at + long)}`.replace(/ {2,}/g, ' ') }, whole = (text) => text.replace(/[.,]+$/, ''), first = (text) => text[0].toUpperCase() + text.slice(1)
  if (BLANK.test(rest)) { out.blank = true; const found = BLANK.exec(rest); cut(found.index, found[0].length) }
  // (a day in numbers stands as they wrote it: which of them is the month is theirs to know)
  const date = design.dates?.[0]?.said ?? /(?<![\d/.-])(?:\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d\d)|\d{4}-\d\d-\d\d)(?![\d/-])/.exec(rest)?.[0], dated = date ? rest.indexOf(date) : -1
  if (dated >= 0) { out.day = first(date); const lead = /(?:\b(?:on|dated?|the|el|am|le)[: ]+)+$/i.exec(rest.slice(0, dated))?.[0].length ?? 0; cut(dated - lead, date.length + lead) }
  const put = (name, office) => { let own = whole(name), what = office?.trim() || null; for (let word = own.split(' ')[0]; IS_OFFICE.test(word) && own.includes(' '); word = own.split(' ')[0]) { what = [what, word].filter(Boolean).join(' '); own = own.slice(word.length + 1) } if (!signs.some((one) => one.name === own)) signs.push({ name: own, ...(what && { role: first(what) }) }) }
  const by = SIGNED.exec(rest)
  if (by) { put(by[2], by[1] ?? by[3]); cut(by.index, by[0].length) }
  for (let found = OFFICER.exec(rest); found && signs.length < 2; found = OFFICER.exec(rest)) { put(found[2], found[1]); cut(found.index, found[0].length) }
  if (signs.length) out.signs = signs
  for (const pattern of NAMED) { const found = pattern.exec(rest); if (found) { out.title = title(found[1]); cut(found.index, found[1].length); break } }
  // piece by piece: how it was asked for, whose name it is, whose it is, and the rest is what it is for
  const pieces = rest.split(/[|;]|,(?=\s|$)|:(?=\s)|[.!?](?=\s|$)(?<!\b(?:Dr|Mr|Ms|Mrs|Sr|Sra|Prof)\.)/).map((piece) => piece.trim().replace(ASKED, (asked) => (/^(?:the|an?)\s$/i.test(asked) ? asked : '')).replace(/^[\s,:.-]+|[\s,:-]+$/g, '')).filter(Boolean), why = [], more = []
  const isName = new RegExp(`^${NAME}$`, 'u'), isHost = new RegExp(String.raw`^(?:from |at |by |with |von |vom |de )?(?:the |der |la |el )?(${NAME}(?: \d+)?(?: (?:&|and|of|for|for the|of the|y|und|et) ${NAME})?)$`, 'u')
  for (const piece of pieces) {
    let said = piece
    const named = !out.who && !out.blank && new RegExp(String.raw`(?:^|\s)${FOR} (?:(?:my|our|the) [\p{Ll} ]{2,20}? )?(${NAME})(?=$|\s)`, 'u').exec(said)
    if (named && !PLACE.test(named[1])) { out.who = whole(named[1]); said = `${said.slice(0, named.index)} ${said.slice(named.index + named[0].length)}`.trim() } else if (!out.who && !out.blank && isName.test(said) && !PLACE.test(said)) { out.who = whole(said); continue }
    const from = !out.host && (isHost.exec(said) ?? new RegExp(String.raw`(?:^|\s)(?:from|at|by|with|von|vom|bei) (?:the )?(${NAME}(?: \d+)?)$`, 'u').exec(said))
    if (from && (from[1].includes(' ') || PLACE.test(from[1]))) { out.host = whole(from[1]); said = said.slice(0, from.index).trim() }
    said = said.replace(/^(?:who|because|that|which|and)\s+/i, '')
    if (!said || CLOSED.test(said)) continue
    ;(/^(?:for|in recognition|por|pour|für)\s/i.test(piece) || /^(?:who|because)\s/i.test(piece) || (!why.length && said.split(' ').length > 2) ? why : more).push(said)
  }
  if (!why.length && more.length) why.push(more.splice(0).join(', '))
  if (why.length) out.why = first(why.join(', '))
  if (more.length) out.more = first(more.join(', '))
  return out
}
