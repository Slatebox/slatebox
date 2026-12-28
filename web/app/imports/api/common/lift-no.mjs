// Whose no it is (lift-ask.mjs). "In 3D, but don't change my words" is a clear wish for 3D: the don't belongs to the words, and
// how a step is shown changes none. Only a no that belongs to 3D itself ("3D? no", "3D but not now", "not on step 2") makes a
// sentence unclear. A part of a sentence is set aside only where it surely names something else; any other stays, and is asked about.
//
// ownWords(text) → { text, left }
//     text  the sentence without those parts, and a short German one about 3D as the English one it is
//     left  "not too fast": what this does not do, as it was said
const D3 = String.raw`(?:3[- ]?d|three[- ]?d(?:imensions?|imensional)?)`
const re = (source) => new RegExp(source, 'i')
const HAS_3D = re(String.raw`\b${D3}\b`), BARE = re(String.raw`^${D3}$`)

// What lies on a slate or is heard with it. Left out on purpose, for each may be 3D itself or a step: look, view, perspective, depth,
// effects, transitions, the title, a part, a step by any name.
const THING = String.raw`(?:words?|texts?|wording|captions?|titles|headings?|lines?|sentences?|names?|notes?|cards?|shapes?|arrows?|numbers|figures|data|contents?|colou?rs?|fonts?|styles?|layouts?|positions?|order|sizes?|backgrounds?|pictures?|images?|photos?|icons?|logos?|music|sounds?|voices?)`
const CHANGE = String.raw`(?:chang(?:e|es|ed|ing)|touch(?:ing|ed)?|alter(?:ing|ed)?|edit(?:ing|ed)?|modify(?:ing)?|rewrit(?:e|ing|ten)|reword(?:ing)?|rephras(?:e|ing)|renam(?:e|ing)|translat(?:e|ing)|shorten(?:ing)?|cut(?:ting)?|crop(?:ping)?|trim(?:ming)?|mov(?:e|ing|ed)|shift(?:ing)?|reorder(?:ing)?|rearrang(?:e|ing)|mess(?:ing)?|ruin(?:ing)?|break(?:ing)?|los(?:e|ing|t)|remov(?:e|ing|ed)|delet(?:e|ing|ed)|drop(?:ping)?|add(?:ing)?|replac(?:e|ing|ed)|swap(?:ping)?|recolou?r(?:ing)?|resiz(?:e|ing)|hid(?:e|ing|den)|cover(?:ing|ed)?)`
/** Every word a part may have that is set aside. One that is not here ("the pricing step", "that effect", "my audience") keeps it. */
const KNOWN = re(String.raw`^(?:do|not|don't|never|no|without|i|want|you|should|shouldn't|must|mustn't|may|to|be|any|anything|else|at|all|the|a|an|my|our|its|of|from|up|with|single|new|other|extra|more|different|additional|and|or|please|${THING}|${CHANGE})$`)
const START = re(String.raw`^(?:(?:but|and|or|yet|just|please|only|so|also|then|aber|und|oder|doch|nur|bitte|dabei|jedoch)\s+)+`)
/** "don't change my words", "without touching the colors", "I don't want the colors to change", "don't change anything". */
const LEAVE = re(String.raw`^(?:do\s+not|don't|never|without|i\s+(?:do\s+not|don't)\s+want(?:\s+you\s+to)?|you\s+(?:shouldn't|(?:should|must)\s+not))\s+(?=.*\b${CHANGE}\b).*\b(?:anything|${THING})\b`)
const NO_THING = re(String.raw`^no\s+(?:(?:new|other|extra|more|different|additional)\s+)?(?:${THING}|changes)$`)
const STAYS = re(String.raw`^(?:(?:the|my|our|its|all)\s+)*${THING}\s+(?:shouldn't|mustn't|(?:should|must|may)\s+not)\s+(?:be\s+)?${CHANGE}$`)
/** The pace, the light, the size of it. Not "so much", "so cool", "so good", and not "not so fast", which is a no. */
const NOT_TOO = re(String.raw`^(?:(?:do\s+not|don't)\s+make\s+it\s+|not\s+)(?:too\s+(?:fast|quick)|(?:too|so|as|overly)\s+(?:slow|dark|bright|light|wild|strong|steep|deep|high|low|close|far|big|large|small|loud|flashy|busy|bold|colou?rful|dramatic|extreme|playful|shiny|heavy|long|tilted|hectic|jumpy|shaky|warm|cold))$`)
/** The rest of a list: "don't change the words, the colors or the layout". */
const MORE = re(String.raw`^(?:(?:the|my|our|its)\s+)?${THING}$`)

// The same in German, read without its umlauts.
const G_THING = String.raw`(?:texte?s?|worte?n?|woerter[n]?|farben?|notiz(?:en)?|karten?|schrift(?:en|art|arten)?|ueberschrift(?:en)?|bild(?:er|ern)?|reihenfolge|anordnung|musik|zahlen|formen|pfeile?|linien|inhalte?|hintergrund|namen?)`
const G_CHANGE = String.raw`(?:(?:zu\s+)?(?:ver)?aender[ent]*|fass(?:e|en)?|an(?:zu)?fassen|anruehren|beruehren|verschieb(?:e|en)?|loesch(?:e|en)?|kuerz(?:e|en)?|um(?:zu)?schreiben|beweg(?:e|en)?|entfern(?:e|en)?|verlier(?:e|en)?|(?:aus)?tausch(?:e|en)?|ersetz(?:e|en)?|(?:ueber|ver)deck(?:e|en)?)`
const G_KNOWN = re(String.raw`^(?:nicht|nichts|kein|keine[nr]?|ohne|nie|niemals|zu|an|am|die|der|den|das|dem|des|meine?[nmrs]?|unsere?[nmrs]?|eine?[nmr]?|neue?[nr]?|andere?[nr]?|weitere?[nr]?|sonst|und|oder|bitte|${G_THING}|${G_CHANGE})$`)
const G_LEAVE = re(String.raw`^(?=.*\b(?:nicht|nichts|keine?[nr]?|ohne|nie|niemals)\b)(?=.*\b${G_CHANGE}\b).*\b(?:${G_THING}|sonst\s+nichts|nichts\s+sonst|nichts)\b`)
const G_NO_THING = re(String.raw`^keine?n?\s+(?:neue[nr]?|andere[nr]?|weitere[nr]?)\s+${G_THING}$`)
const G_NOT_TOO = re(String.raw`^(?:mache?\s+(?:es|das)\s+)?nicht\s+(?:(?:zu|allzu)\s+schnell|(?:zu|so|allzu)\s+(?:langsam|dunkel|hell|wild|stark|steil|tief|hoch|nah|weit|gross|klein|laut|bunt|extrem|hektisch|lang|kurz|warm|kalt))$`)
const G_MORE = re(String.raw`^(?:(?:die|den|das|meine?n?|unsere?n?)\s+)?${G_THING}$`)

const all = (words, known) => words.split(/[^\w']+/).every((word) => !word || known.test(word))
const plain = (text) => String(text ?? '').replace(/[’`]/g, "'").replace(/\bdont\b/gi, "don't").replace(/[“”„"]/g, ' ').replace(/\s+/g, ' ').trim()
const latin = (text) => text.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')

/** 'left' (said, but not done), true (nothing here would do it anyway) or false (it may be a no to 3D, or to one step of it). */
function ofOthers(part, after) {
  if (NOT_TOO.test(part) || G_NOT_TOO.test(part)) return 'left'
  if (all(part, KNOWN) && (LEAVE.test(part) || STAYS.test(part))) return true
  if (NO_THING.test(part) || G_NO_THING.test(part) || (all(part, G_KNOWN) && G_LEAVE.test(part))) return true
  return after && (MORE.test(part) || G_MORE.test(part))
}

const G_IT = String.raw`(es|das(?:\s+hier)?|dies(?:e[ns]?)?(?:\s+(?:hier|schritt|folie))?|alles|(?:schritt|folie)\s+\d{1,3}|(?:die|meine|unsere)\s+(?:ganze\s+)?praesentation|(?:den|meinen|unseren)\s+(?:ganzen\s+)?vortrag|alle\s+(?:schritte|folien))`
const G_SHOW = String.raw`(?:mach|zeig|stell|setz|bring|praesentier|spiel)(?:e|en\s+sie)?`
const G_SHOWN = String.raw`(?:(?:an)?zeigen|darstellen|praesentieren|abspielen|machen|haben)`
const G_ASK = [
  re(String.raw`^${G_SHOW}\s+${G_IT}\s+(nicht\s+)?(?:(?:in|auf)\s+)?${D3}(?:\s+(?:dar|an|ab))?$`),
  re(String.raw`^(?:(?:ich\s+)?(?:will|moechte)\s+)?(?:${G_IT}\s+)?(nicht\s+)?(?:in\s+)?${D3}(?:\s+${G_SHOWN})?$`),
]
const G_OFF = re(String.raw`^(?:(?:kein|ohne)\s+${D3}(?:\s+mehr)?|(?:schalt|mach|stell)e?\s+(?:das\s+)?${D3}\s+(?:aus|weg|ab)|(?:das\s+)?${D3}\s+(?:aus|weg|ausschalten|abschalten)|nicht\s+(?:mehr\s+)?in\s+${D3}(?:\s+${G_SHOWN})?)$`)
const GERMAN = /\b(?:es|das|dies\w*|alles|alle|schritte?|folien?|praesentation|vortrag|nicht|kein|ohne|aus|weg|ausschalten|abschalten|bitte|mal|zeigen|anzeigen|darstellen|praesentieren|abspielen|machen|haben|will|moechte)\b/i
/** A short German sentence about 3D and nothing else, in English: "zeig es in 3D" → "show it in 3D". Any other: null. */
function inEnglish(text) {
  if (!GERMAN.test(text)) return null
  const words = text.replace(/\b(?:bitte|mal|doch|jetzt|einfach|nur|lieber)\b/gi, ' ').replace(/[.!]+\s*$/, '').replace(/\s+/g, ' ').trim()
  if (G_OFF.test(words)) return 'turn 3D off'
  const said = G_ASK.map((one) => one.exec(words)).find(Boolean)
  if (!said) return null
  const [, it = '', no] = said, step = /\d+/.exec(it)?.[0]
  if (!it) return no ? 'turn 3D off' : words.replace(/\s+\w+$/, '').match(HAS_3D) ? 'show it in 3D' : '3D'
  const what = step ? `step ${step}` : /\b(?:schritt|folie)\b/i.test(it) ? 'this step' : /^(?:das|dies)/i.test(it) ? 'this' : /^es$/i.test(it) ? 'it' : 'the whole presentation'
  return no ? (what === 'the whole presentation' ? 'turn 3D off' : `don't put ${what} in 3D`) : `put ${what} in 3D`
}

/** See above. */
export function ownWords(said) {
  const text = plain(said), whole = { text: said, left: [] }
  if (!HAS_3D.test(text) || text.length > 400) return whole
  const left = [], kept = []
  let cut = false, after = false
  // ("in 3D? not too fast": 3D itself is in question there)
  if (!/\?.*\w/.test(text)) for (const piece of latin(text).split(/(?=[,;.!])|\s+(?=(?:but|and|or|yet|without|aber|und|oder|doch|jedoch|ohne)\s)/i)) {
    const part = piece.replace(/^[,;.!\s]+/, '').replace(/[?\s]+$/, '').replace(START, '').replace(/\s+(?:please|bitte)$/i, ''), others = part && ofOthers(part, after)
    if (others === 'left') left.push(part)
    // what follows such a part and is neither one itself nor the wish may belong to it: "the words or the opening"
    if (part && !others && after && !HAS_3D.test(part)) return whole
    // and its no may reach on to 3D: "don't change the colors or put it in 3D", "don't add pictures, music, 3D"
    if (part && !others && after && (/^(?:or|and|oder|und)\s/i.test(piece) || (/^,/.test(piece) && BARE.test(part)))) return whole
    if (part) after = Boolean(others)
    if (others) cut = true; else kept.push(piece.trim())
  }
  const rest = cut ? kept.join(' ').replace(/\s+([,;.!?])/g, '$1').replace(/^[,;.!\s]+/, '').replace(START, '').replace(/[,;.\s]+$/, '') : latin(text)
  const german = inEnglish(rest)
  return german ? { text: german, left } : cut ? { text: rest, left } : whole
}
