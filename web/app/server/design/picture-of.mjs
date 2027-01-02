// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "With a picture of a lighthouse": they want a picture of some thing, and it is ours to draw. "With our photo", "a photo of us", "room for
// a picture" is a photo of their own: its place is theirs to fill (photo-place.mjs). The two are told apart here. A page never shows an
// empty place for the first kind: what we have a drawing of is taken from there, the rest is drawn (thing-drawn.mjs), and where that fails the
// page has no place for it at all and the reply says so.
//
//   picturesIn(words)      every place that asks for a picture of something: [{ said, what, from, to }]
//   askedPicture(design)   the first: { said, what, thing } or null. thing: the key of our drawing of it, null when we have none
//
// Pure.
import { THINGS } from './things/index.mjs'
import { thingsIn } from './things/pick.mjs'
import { aboutOne } from './photo-place.mjs'

const NOUN = '(?:pictures?|pics?|images?|photo(?:graph)?s?|drawings?|illustrations?|graphics?|sketch(?:es)?|im[aá]gen(?:es)?|imagem|imagens|fotos?|fotograf[ií]as?|dibujos?|ilustraci[oó]n(?:es)?|desenhos?|ilustraç(?:ão|ões)|dessins?|bild(?:er|es)?|zeichnung(?:en)?|abbildung(?:en)?)'
const A = '(?:an?|one|some|un|una|unos|unas|uma?|uns|umas|une|des|eine?[mnrs]?)', LIKE = "(?:(?!(?:our|my|your|his|her|their|the|this|a|an|for|of|in|on|and|or|no|not|with|without|put|add|includ\\p{L}*|us(?:e|ing)|take|taking|paint|draw|bring|send|buy|sell|win|place|space|room|spot|frame|flyers?|posters?|cards?|invit\\p{L}*|signs?|menus?|con|sin|avec|sans|mit|ohne|com|sem)(?!\\p{L}))[\\p{L}-]+\\s+)"
// what says that it is to be on the page. (Who takes, paints or sells pictures says so with another word before it.)
const ON_IT = '(?:with|put|add|include|includes|including|use|using|has|have|having|want|need|like|show|shows|featuring|plus|draw|con|pon|poner|añade|agrega|incluye|usa|lleve|com|coloque|adicione|inclua|ponha|avec|ajoute[rz]?|mets|mettez|mettre|mit|füge|nutze|verwende|setze|zeige)'
const OF = "(?:of|showing|with|de|del|da|do|d['’]|du|von|vom|mit|que muestre)"
// where the thing ends: a mark, the day, or the word that begins what the page is for
const STOP = "(?=\\s*(?:[.,;:!?)\\n]|[-–—](?=\\s|$)|$|\\d)|\\s+(?:for|and|to|that|which|please|on|in|at|with|from|by|near|above|below|under|beside|behind|it|this|para|por|sobre|en|con|y|que|no|na|em|com|e|pour|sur|dans|avec|et|au|à|für|auf|in|im|am|an|mit|und|zu[mr]?|unter|über|hinein|hinzu|ein|darauf|drauf|bitte)(?!\\p{L}))"
const ARTICLE = "(?:an?|the|some|two|three|several|un|una|unos|unas|el|la|los|las|uma?|uns|umas|os?|as|une|des|les?|l['’]|eine?[mnrs]?|der|die|das|dem|den)"
// "a cat in a hat", "a dog on a skateboard": all of it is the picture, but not the paper it is on or the day
const NOT_THERE = '(?:flyer|poster|sign|card|page|front|top|bottom|side|corner|middle|cover|invitation|menu|banner|background|monday|tuesday|wednesday|thursday|friday|saturday|sunday)'
const WHERE = `(?:\\s+(?:in|on|with|under|wearing|holding|riding|eating|playing|reading)\\s+(?:an?|its|the)\\s+(?!${NOT_THERE}(?!\\p{L}))[\\p{L}-]+)?`
const LONG = `(?:${ARTICLE}\\s*)?[\\p{L}'’-]+(?:\\s+(?!${ARTICLE}(?!\\p{L}))[\\p{L}'’-]+){0,3}?${WHERE}`
const FIRST = new RegExp(`(?!\\s)(?<=(?<!\\p{L})${ON_IT}\\s+(?:(?:on|in|us|me|it)\\s+)?|(?:^|[.,;:!?\\n])\\s*|(?<!\\p{L})(?:and|y|e|et|und)\\s+)((?:${A}\\s+)?${LIKE}{0,2}?${NOUN}\\s+${OF}\\s*(?<![\\p{L}])(${LONG}))${STOP}`, 'giu')
// "a lighthouse picture on it", "mit einem Leuchtturm-Bild"
const SECOND = new RegExp(`(?<=(?<!\\p{L})${ON_IT}\\s+)(${A}\\s+((?:[\\p{L}-]+\\s+){1,3}?)(?:picture|image|drawing|illustration|photo))${STOP}`, 'giu')
const JOINED = new RegExp(`(?<=(?<!\\p{L})mit\\s+)(eine[mnr]?\\s+(\\p{L}{4,}?)s?-?(?:bild|foto|zeichnung))${STOP}`, 'giu')

// whose it is: theirs, and nobody else can draw it
const THEIRS = /^(?:(?:my|our|your|his|her|their|its|me|us|him|them|you|myself|ourselves|everyone|everybody|this|that|these|those|mis?|nuestr[ao]s?|tu|sus?|nosotr[ao]s|meus?|minhas?|noss[ao]s?|mon|ma|mes|notre|nos|nous|moi|unser\p{L}*|mein\p{L}*|uns|mich)(?!\p{L})|(?:the|el|la|los|las|os?|as?|le|les|l['’]|der|die|das|dem|den)\s*(?:\p{L}+\s+)?(?:team|kids|children|staff|class|family|couple|band|owner|founder|crew|winner|winners|student|students|teacher|speaker|author|house|home|place|venue|building|shop|store|product|products|event|bride|groom|birthday (?:girl|boy)|equipo|familia|niñ[oa]s|pareja|equipe|turma|família|équipe|famille|enfants|mannschaft|familie|kinder)(?!\p{L}))/iu
const HERSELF = /\p{L}['’]s?(?=\s|$)|\s(?:and|&)\s+(?:me|i)$/iu
// (a thing that is sold, or made in a class, is what the page is about)
const WARES = /(?<!\p{L})(?:sell(?:s|ing)?|sold|buy|paint|draw|bring|send|take|win|vend\p{L}+|verkauf\p{L}+|class|workshop|contest|exhibition|exhibit|gallery|auction|book|books|cards?|t-?shirts?|shirts?|mugs?|quilts?|puzzles?|calendars?|coloring)(?!\p{L})[^.!?\n]*$/iu, ORDER = /(?<!\p{L})(?:flyers?|posters?|signs?|cards?|invitations?|invites?|menus?|newsletters?|posts?|banners?|covers?|programs?|cartel|volante|tarjeta|invitación|cartaz|convite|cartão|affiche|carte|invitation|plakat|flugblatt|einladung|karte)(?!\p{L})\s+$/iu
// "a profile picture with a dark background", "una imagen de fondo": how it looks is a wish for the page (ready/wishes.mjs), nothing to draw
const LOOK = /(?<!\p{L})(?:backgrounds?|backdrops?|borders?|logos?|fonts?|typefaces?|lettering|letters|text|headlines?|captions?|colou?rs?|colou?r schemes?|gradients?|fondos?(?! del? mar)|bordes?|logotipos?|letras?|textos?|colores|t[ií]tulos?|fundos?|bordas?|molduras?|cores|fonds?(?! de (?:la )?mer)|bordures?|lettres|texte|couleurs|titres?|\p{L}*hintergr(?:und|ünde)\p{L}*|(?:gold|silber|zier)?rand|rahmen|schrift\p{L}*|buchstaben|farben)(?!\p{L})/iu
const PRICED = /^[\s.,;:]*(?:only |for )?[$€£]\s?\d/u
// a noun is written large in German, a name everywhere else
const GERMAN = /(?<!\p{L})(?:mit|für|und|ein\p{L}*|bild|unser\p{L}*)(?!\p{L})/iu

export function picturesIn(text) {
  const words = String(text ?? ''), out = []
  for (const pattern of [FIRST, SECOND, JOINED]) for (const match of words.matchAll(pattern)) {
    const [, said, named] = match, what = named.trim().replace(/\s+/g, ' '), from = match.index, to = from + said.length, before = words.slice(0, from), front = before.replace(new RegExp(`(?<!\\p{L})${ON_IT}\\s+$`, 'iu'), '')
    if (/^(?:an?\s+)?(?:place|space|room|spot|frame)\s/iu.test(said)) continue
    if (THEIRS.test(what) || HERSELF.test(what) || LOOK.test(what)) continue
    // ("a picture of Leo Park": somebody's name)
    if (!GERMAN.test(words) && /^\p{Lu}\p{Ll}/u.test(what) && !/^(?:A|An|The|Some|Un|Una|Uma?)\s/u.test(what)) continue
    if (/(?<!\p{L})(?:no|not|without|never|sin|sem|sans|ohne|kein\p{L}*)\s+(?:\p{L}+\s+)?$/iu.test(before) || PRICED.test(words.slice(to))) continue
    if (/(?<!\p{L})(?:quilts?|class|workshop|contest|exhibition|exhibit|gallery|auction|book|books|shirts?|t-?shirts?|mugs?|puzzles?|calendars?|night)\s+$/iu.test(front) || (WARES.test(front.split(/[.!?\n]/).at(-1)) && !ORDER.test(front) && !/(?<!\p{L})(?:cards?|book|books|class|workshop|contest|auction|exhibition|gallery)(?!\p{L})/iu.test(front))) continue
    if (!out.some((one) => from < one.to && one.from < to)) out.push({ said, what, from, to })
  }
  return out.sort((a, b) => a.from - b.from)
}

/** The article before a thing's name. */
export const BARE = new RegExp(`^(?:${ARTICLE}\\s+|[ld]['’]\\s*)(?=\\p{L})`, 'iu'), SCENE = /\s(?:in|on|with|under|wearing|holding|riding|eating|playing|reading)\s/iu
// what may stand before a thing and leave it that thing: "a big red car", "a slice of pizza". "A ferris wheel" is no wheel
const PLAIN = /^(?:(?:big|large|huge|small|little|tiny|cute|nice|pretty|beautiful|happy|smiling|old|new|simple|single|colou?rful|bright|dark|light|red|blue|green|yellow|orange|purple|pink|brown|black|white|gr[ae]y|gold|golden|silver|tall|round|fresh|ripe|warm|hot|slice|piece|bowl|cup|mug|glass|plate|bunch|basket|pile|stack|loaf|pot|of|two|three|four|five|gro(?:ß|ss)e[rsnm]?|klein\p{L}*|schön\p{L}*|grande?s?|petite?s?|jolie?s?|beaux?|belle|bonit[ao]s?|pequeñ[ao]s?|pequen[ao]s?)\s+)*$/iu
// words that only bring one of our drawings to mind: a pan for eggs, a satchel for a school
const TO_MIND = new Set('egg eggs school harbor harbour hafen chef cook cooks garden party library doctor teacher farm kitchen birthday wedding baby music movie film beach playa praia plage strand escuela escola ecole schule jardin jardim garten fiesta festa fete'.split(' '))
const folded = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Our drawing of a thing, or null: the thing by its own name, with nothing around it that the drawing would not show. A wrong picture is worse than one drawn anew. */
function ownOf(what, english) {
  const bare = folded(what.replace(BARE, ''))
  if (SCENE.test(bare)) return null
  // (the same word is a lantern in Spanish)
  if (/^um farol$/iu.test(what)) return 'lighthouse'
  const last = thingsIn(bare).at(-1), one = last && THINGS[last.key]
  if (!last || TO_MIND.has(last.word) || bare.length - (last.at + last.word.length) > 2 || !PLAIN.test(bare.slice(0, last.at))) return null
  return !english || last.word === folded(last.key) || one.names.slice(0, 3).some((name) => folded(name) === last.word) ? last.key : null
}
const ENGLISH = /(?<!\p{L})(?:pictures?|pics?|images? of|photo(?:graph)?s? of|drawings?|illustrations? of|an? \p{L}+ (?:image|photo))(?!\p{L})/iu, known = new WeakMap()
export function askedPicture(design) {
  // (the words that ask for it are off the page by then: make.mjs)
  if (design.pictured !== undefined) return design.pictured
  // (a lost cat, a house for sale: only its own photo says anything)
  if (design.noPictures || !design.words || aboutOne(design)) return null
  if (!known.has(design)) {
    const quoted = (design.quoted ?? []).map((quote) => String(quote?.said ?? quote).toLowerCase()), one = picturesIn(design.words).find(({ said }) => !quoted.some((quote) => quote.includes(said.toLowerCase())))
    known.set(design, one ? { said: one.said, what: one.what, thing: ownOf(one.what, ENGLISH.test(one.said)) } : null)
  }
  return known.get(design)
}
