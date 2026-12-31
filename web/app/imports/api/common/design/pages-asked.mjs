// How many pages a person asks a design to have: "two slides", "a menu, front and back", "a carousel of five", "slide 1: ...
// slide 2: ...". Read by code, so the pages asked for are the pages made (server/exec/design-sheets.mjs holds the drawing to it).
// Only a number they gave for this design counts, never one of what it is about ("a flyer for our 8-page zine"): a folded sheet or a carousel with none is the agent's to lay out.
//
//   pagesUnsure(turns, kind) whether a number was given that may be this design's or not, or only "a few"
//   pagesAsked(turns, kind)  { count, wanted?, sides? } | null   the latest turn that says how many pages this design has, two at
//                            least; wanted: what they said, when that is more than one drawing holds
//   slidesAsked(turns)       the same for slides, whatever else is in the words
//   slidesListed(text)       whether a message gives them one by one
//   givesWords(turns)        whether they gave the words of the pages, or only the subject
//   opensSlides(text)        the same for a message that opens by asking for new ones ("make two slides about the budget")
//   pageNames(kind, asked)   what each page is called: "slide 1", "menu, front"
//
// Pure, and small: request.mjs brings it to the start page.

/** The most pages one drawing holds: a plan has room for fifty notes. */
export const MOST_PAGES = 10

const WORDS = ['two dos deux dois duas zwei due twee', 'three tres trois três drei tre drie', 'four cuatro quatre quatro vier quattro', 'five cinco cinq fünf cinque vijf',
  'six seis sechs sei zes', 'seven siete sept sete sieben sette zeven', 'eight ocho huit oito acht otto', 'nine nueve neuf nove neun negen', 'ten diez dix dez zehn dieci tien', 'eleven once onze elf undici', 'twelve doce douze doze zwölf dodici twaalf dozen docena douzaine dutzend dozzina dúzia dozijn', 'thirteen trece treize treze dreizehn tredici dertien',
  'fourteen catorce quatorze catorze vierzehn quattordici veertien', 'fifteen quince quinze fünfzehn quindici vijftien', 'sixteen dieciséis seize dezesseis sechzehn sedici zestien']
const NUMBER = new Map(WORDS.flatMap((line, i) => line.split(' ').map((word) => [word, i + 2])).concat([['couple of', 2], ['couple', 2], ['pair of', 2], ['par de', 2], ['docena de', 12], ['douzaine de', 12], ['dúzia de', 12], ['dozzina di', 12]]))
const COUNT = `(?<![\\p{L}\\d.,$€£#-])(\\d{1,3}|${[...NUMBER.keys()].toSorted((a, b) => b.length - a.length).join('|')})`
// "two big clear slides": at most two words between, and none that starts another part of the sentence
const BETWEEN = '(?:[ -](?!(?:and|or|for|per|of|the|to|at|in|on|am|pm|y|e|et|und|oder|ou|de|x|a)(?!\\p{L}))[\\p{L}\'’]+){0,2}[ -]'
const SLIDE = '(?:slides?|diapositivas?|diapositives?|diapos?|folien?|dia[\'’]s|láminas?|lâminas?)(?!\\p{L})'
const PAGE = '(?:pages?|páginas?|paginas?|seiten?|pagine|pagina[\'’]s)(?!\\p{L})'
const PICTURE = '(?:images?|frames?|panels?|cards?|imágenes|imagens|bilder|immagini)(?!\\p{L})'
const CAROUSEL = /(?<!\p{L})(?:carousel|carrusel|carrossel|carrousel|karussell|carosello)(?!\p{L})/iu
// a thing with pages of its own that a design is about: "a flyer for our 8-page zine", "a poster for the book, 200 pages"
const OTHER_THING = /(?<!\p{L})(?:zines?|booklets?|resumes?|résumés?|cvs?|letters?(?!\s*(?:size|paper|page|format))|broschüren?|folleto|cuadernillo|livret|opuscolo|boekje|fanzines?|schülerzeitung|zeitung|periódicos?|journa(?:l|ux)|jornal|giornal[ei]|krant|(?:maga|fan)zines?|books?|notebooks?|cookbooks?|workbooks?|novels?|comics?|catalog(?:ue)?s?|newsletters?|boletín|boletim|bollettino|nieuwsbrief|newspapers?|journals|reports?|essays?|papers?|guides?|manuals?|(?:web)?sites?|scripts?|libros?|revistas?|livres?|revues?|bücher|buch|heft|zeitschrift|livros?|libri|libro|rivista|boeken|boek|tijdschrift)(?!\p{L})/iu
// what is printed or posted as several pages, and what is one unless its number stands right beside it
const MANY = new Set(['program', 'menu', 'post', 'story', 'card', 'invitation', 'photo-page', 'announcement'])
const PIECE = '(?:program(?:me)?s?|menus?|cards?|invitations?|invites?|flyers?|fliers?|leaflets?|brochures?|posters?|signs?|handouts?|bulletins?|posts?|carousels?|postcards?|programas?|carta|cartas|menús?|programm|speisekarte|karte|flugblatt|faltblatt|dépliants?|carte|tract|cardápio|cartel(?:es)?|cartaz(?:es)?|affiches?|plakate?|aushang|locandin[ae]|einladung|invitación|convite|folhetos?|folletos?|volantini?|folders?|kaart)'
const NAMES_PIECE = new RegExp(`(?<!\\p{L})${PIECE}(?!\\p{L})`, 'iu')
// after the number: nothing, a stop, or a word that goes on about the pages; never the noun they belong to ("a 5 page website")
const GOES_ON = new RegExp(`^\\s*(?:$|[.,:;!?)\\n–—-]|${PIECE}(?!\\p{L})|(?:please|for|about|on|with|that|in|and|total|long|para|sobre|con|y|pour|sur|avec|et|für|über|mit|und|per|com|e|voor|over|met|en|altogether|each with|machen|drucken|gestalten|erstellen|maken)(?!\\p{L}))`, 'iu')
// "100 pages for $5": a price, never how many this has
const MONEY = /^\s*(?:for|at|from|only|por|für|à|per|a|voor)?\s*(?:[$€£]\s?\d|\d+(?:[.,]\d+)?\s?(?:[$€£]|dollars|euros?))/iu
const OF_IT = /^\s+of\s+(?:it|the\s+(?:card|page|sheet|paper|menu|flyer|program))(?!\p{L})/iu
const READ = /(?:read|reads|first|last|next|top|over|under|than|up to|every|a further)\s*$/i
const TWO_FACES = /(?<!\p{L})(?:front (?:and|&|\+) back|(?:on )?both sides|(?:two|double|2)[- ]sided|recto[- ]?verso|(?:por )?(?:los |las )?(?:dos|ambos|ambas) (?:lados|caras)|(?:frente|anverso) y (?:reverso|dorso|vuelta)|frente e verso|vorder- und rückseite|beidseitig|doppelseitig|fronte[- ]?(?:e )?retro|voor- en achterkant|dubbelzijdig)(?!\p{L})/iu
const ALWAYS_PRINT = /sided|recto|verso|beidseitig|doppelseitig|dubbelzijdig/i
// the noun they are the faces of: "both sides of the street", "front and back doors"
const OF_ANOTHER = /^\s+(?:of(?!\p{L})(?!\s+(?:it|the (?:card|page|sheet|paper|menu|flyer|program))(?!\p{L}))|(?:doors?|yards?|gardens?|seats?|porch|rows?|entrances?|gates?|rooms?|lawns?|teeth|legs|pages? of|de la (?:calle|rue)|der stra)(?!\p{L}))/iu
/** "first", "second" ... of a page, in the languages read here. */
export const ORDINALS = ['first|primera|première|primeira|erste|prima|eerste', 'second|segunda|deuxième|seconde|zweite|seconda|tweede', 'third|tercera|troisième|terceira|dritte|terza|derde', 'fourth|cuarta|quatrième|quarta|vierte|vierde', 'fifth|quinta|cinquième|fünfte|vijfde', 'sixth|sexta|sixième|sechste|sesta|zesde']

// "just one page", "no, one slide please": fewer than before. "One page about prices" is a page among others
const ONE_ONLY = new RegExp(`(?<!\\p{L})(?:just|only|make it|make that|keep it (?:to|on)|fit (?:it )?on(?:to)?|no,?|solo|sólo|seulement|juste|une seule|nur|apenas|só|soltanto|maar|alleen)\\s+(?:in |en |auf |em |su |op |sur )?(?:(?:a|an) single|one|1|una|un|une|eine|einer|uma|één|een)?\\s*(?:single )?(?:${PAGE}|${SLIDE})(?!\\s+(?:per|for each|about|sobre|sur|über|su|over)(?!\\p{L}))`, 'iu')

// "a program with 8 pages of songs", "a flyer for the fair with 2 pages" (and no other thing with pages in between)
const WITH = new RegExp(`(?<!\\p{L})${PIECE}(?!\\p{L})(?:(?!${OTHER_THING.source})[^.!?;:\\n])*?\\s(?:with|of|mit|con|avec|com|met|di|de)\\s+$`, 'iu')
const OTHER_START = new RegExp(`^[- ]*${OTHER_THING.source}`, 'iu')
const MAKE = '(?:make|create|design|draw|prepare|build|need|want|haz|hazme|haznos|crea|créame|creame|diseña|dibuja|prepara|necesito|necesitamos|quiero|fais|fais-moi|faites|crée|créez|dessine|prépare|faz|faça|cria|crie|desenha|preciso|precisamos|mach|mache|erstelle|gestalte|zeichne|brauche|brauchen|fai|fammi|disegna|maak|ontwerp)'
// "a 4-page newsletter", "a zine, 8 pages, about bees": the thing they ask for has the pages itself. Not "our 8-page zine", nor one that comes after what is asked for
const LED = /(?<!\p{L})(?:for|about|on|of|in|from|to|at|the|our|my|your|his|her|their|its|this|that|para|sobre|de|del|nuestr[oa]s?|mis?|tus?|sus?|pour|sur|notre|nos|mon|ma|mes|votre|für|über|von|vom|zum|zur|unser\p{L}*|mein\p{L}*|euer|eure|noss[oa]s?|meu|minha|per|di|del|della|nostr[oaie]|voor|over|van|onze|mijn)(?!\p{L})/iu
// "We make an 8-page zine every month", "wir drucken", "hacemos": what they do anyway, told and not asked for. ("Can we make ..." asks.)
const WE = "(?<!(?:can|could|shall|should|may|let) )(?<!\\p{L})(?:we|i|they|he|she|wir|ich|nous|je|nós|eu|noi|io|wij|ik)(?:['’](?:re|m|ll|ve))?(?:\\s+(?:are|am|will|also|usually|always|just|now|already|have|going to|auch|gerade|immer|werden))*\\s+"
const TELLS = new RegExp(`${WE}(?:make|makes|making|made|create|creates|creating|created|design|designed|draw|drew|build|built|prepare|print|prints|printing|printed|publish|published|write|writes|wrote|finished|completed|run|send|sent|do|sell|have|put out|machen?|mache|drucken?|schreiben?|haben?|habe|faisons|fais|imprimons|publions|avons|fazemos|imprimimos|temos|facciamo|stampiamo|abbiamo|maken?|drukken|hebben)(?!\\p{L}|\\s+(?:it|them|us|this|that|es|sie|das|le|les|la|lo)(?!\\p{L}))|(?<!\\p{L})(?:hacemos|imprimimos|publicamos|sacamos|escribimos|tenemos|fazemos|facciamo|stampiamo)(?!\\p{L})`, 'giu')
// ... asked for after all: "They want a 4-page newsletter, make it please", "We have a 4-page newsletter to make"
const MAKE_IT = new RegExp(`(?<!\\p{L})${MAKE}\\s+(?:it|this|that|one|es|sie|das|lo|la|le|o|a|het)(?!\\p{L})(?!\\s+\\p{L}+ (?:flyer|poster|card))|^[^.!?]*?\\sto (?:make|create|design|prepare|do|write|print)(?!\\p{L})`, 'iu')
// another piece asked for after it ("Make a flyer for it", "A flyer for my table, please"), and one that is a part of it ("a card on page 3")
const THEN_MAKE = new RegExp(`(?<!\\p{L})(?:${MAKE}|like|necesitamos)(?!\\p{L})(?:\\s+[\\p{L}'’-]+){0,4}?\\s+${PIECE}(?!\\p{L})`, 'giu')
const THEN_NAMED = new RegExp(`[.!?]\\s*(?:(?:and|now|so|then|y|ahora|und|jetzt|et|maintenant|e|agora|en|nu)\\s+)?(?:(?:an?|one|einen?|eine|un|una|une|um|uma|een)\\s+(?:[\\p{L}'’-]+\\s+)?)?${PIECE}(?!\\p{L})`, 'giu')
const A_PART = new RegExp(`(?<!\\p{L})(?:on|in|at|inside|auf|in|en|sur|au|à|na|no|nella|sul|op)\\s+(?:the |its |der |dem |la |el |le |última |a |het )?(?:${PAGE}|back|front|middle|center|inside|last|first|rückseite|vorderseite|mitte|última|portada|contraportada|medio|centro|milieu|dos|verso|meio|achterkant|midden)`, 'iu')
const asksIn = (text) => [...text.matchAll(new RegExp(`(?<!\\p{L})${MAKE}(?!\\p{L})`, 'giu'))]
const THEY_TELL = /\p{L}\s+(?:makes|prints|writes|wrote|made|printed|publishes|published|finished|macht|druckt|schreibt|fait|imprime|publie|hace|publica|faz|stampa|maakt|drukt)(?!\p{L})/iu
const IS_OUT = /^[^.!?]*?\s(?:(?:is|are|comes?|came|goes|went)\s+(?:out|ready|done|finished|here|on sale)|(?:ist|sind)\s+(?:da|fertig|erschienen)|erscheint|est (?:sortie?|prête?)|sale|está list[oa])(?!\p{L})/iu
// a wish, which the next sentence may turn into what it is for: "we want to make an 8-page zine. Make a flyer for it"
const WISH = /^(?:need|want|necesito|necesitamos|quiero|preciso|precisamos|brauchen?|wollen|will|möchten?|müssen|muss|sollen)$/iu
const WISHED = /(?<!\p{L})(?:need|want|have|like|plan|hope|quiero|queremos|querría|voulons|veux|voudrais|quero|vogliamo|vorrei|willen)\s+(?:to\s+)?$/iu
// (German says what is done with it at the end: "wir wollen ein Heft mit 8 Seiten machen")
const WILL_DE = /(?<!\p{L})(?:(?:ich|wir) (?:wollen|will|möchten?|müssen|muss|sollen))(?!\p{L})/iu
/**
 * How the thing with pages is meant: 'asked' (the design is that thing), 'told' (they make one anyway: whose the number is stays
 * open), 'doubt' (wished for, and then another piece asked for), 'other' (the number is not this design's), or null.
 */
function meantBy(text) {
  const thing = OTHER_THING.exec(text), piece = NAMES_PIECE.exec(text)
  if (!thing || (piece && piece.index < thing.index)) return null
  const { from } = sentenceAt(text, thing.index), before = text.slice(from, thing.index), after = text.slice(thing.index + thing[0].length)
  const part = ({ index, 0: words }) => A_PART.test(sentenceAt(after, index + words.length - 1).words.replace(/^\s+/, ''))
  const makes = [...after.matchAll(THEN_MAKE)].filter((one) => !part(one)), named = [...after.matchAll(THEN_NAMED)].filter((one) => !part(one))
  const told = [...before.matchAll(TELLS)].at(-1), asks = asksIn(before).filter(({ index }) => !told || index >= told.index + told[0].length).at(-1), will = WILL_DE.exec(before)
  if (told && !asks) return makes.length || named.length ? 'other' : MAKE_IT.test(after) ? 'asked' : 'told'
  // (from the word that asks for it: "to thank everyone, make a 4-page newsletter")
  const led = LED.test(asks ? before.slice(asks.index + asks[0].length).replace(/^\s+to\s+\p{L}+/iu, '') : before)
  if (led) return makes.length || named.length ? 'other' : null
  // (nothing asks for it: "Our class makes a 4-page paper", "A 12-page zine comes out on Friday" tell; "a 4-page newsletter, and I would like a card in it" may be asked for)
  if (!asks && !will) return !makes.length && !named.length ? 'asked' : THEY_TELL.test(before) || IS_OUT.test(after) ? 'other' : 'doubt'
  return makes.length && (will || WISH.test(asks[0]) || WISHED.test(before.slice(0, asks.index))) ? 'doubt' : 'asked'
}
const isItself = (text) => meantBy(text) === 'asked'

// "two dozen slides", "half a dozen", "dos docenas de diapositivas": a number like any other
const DOZENS = new RegExp(`(?<![\\p{L}\\d.,])(?:(half(?:[ -]a)?|media|meia|(?:une )?demi|(?:ein )?halbes|mezza|een half)|(\\d{1,2}|${[...NUMBER.keys()].filter((word) => NUMBER.get(word) < 12).toSorted((a, b) => b.length - a.length).join('|')}))[ -](?:dozens?|docenas?|douzaines?|dutzend|dozzin[ae]|dúzias?|dozijn)(?:\\s+(?:de|di)(?!\\p{L})|\\s+d['’])?(?!\\p{L})`, 'giu')
const inNumbers = (text) => String(text ?? '').replace(/(?<=\d|\p{L}) or so(?= \p{L})/giu, '').replace(DOZENS, (_, half, n) => (half ? '6' : String(12 * valueOf(n))))
// a number in one language and a word of its own in another: "once slides are ready", "elf pages", "due pages"
const OF_ONE = [['once', /diapos|láminas|páginas|paginas|imágenes/iu], ['elf', /folie|seite|bilder|pagina|dia/iu], ['due', /diapositive|slide$|pagine|immagini/iu]]
const FEW = new RegExp(`(?<!\\p{L})(?:(?:a few|several|unas cuantas|varias|algunas|plusieurs|quelques|mehrere|einige|ein paar|várias|algumas|diverse|alcune|enkele|meerdere|een paar)${BETWEEN})(?:${SLIDE}|${PAGE})(?!\\s+(?:every|each|per|a (?:day|night|week)|cada|jeden|jede|chaque|of (?:the|our|my|his|her|their|a))(?!\\p{L}))`, 'iu')
const valueOf = (said) => NUMBER.get(said.toLowerCase()) ?? Number(said)
const sentenceAt = (text, at) => { const from = Math.max(...['. ', '! ', '? ', '\n'].map((stop) => { const found = text.lastIndexOf(stop, at - 1); return found < 0 ? 0 : found + 1 })); const to = text.slice(at).search(/[.!?](?:\s|$)|\n/); return { from, words: text.slice(from, to < 0 ? undefined : at + to) } }
/** The number of `noun` a text gives, or 0. fits(match, sentence): whether it is a number of this design's own pages. */
function counted(text, noun, fits = () => true) {
  for (const match of text.matchAll(new RegExp(`${COUNT}${BETWEEN}${noun}`, 'giu'))) {
    const n = valueOf(match[1]), after = text.slice(match.index + match[0].length)
    const own = OF_ONE.find(([word]) => word === match[1].toLowerCase())
    if (/^couple$/i.test(match[1]) && !(/(?<!\p{L})a\s+$/iu.test(text.slice(0, match.index)) && /^couple\s\S+$/i.test(match[0]))) continue
    if (own && !own[1].test(match[0].slice(match[1].length))) continue
    if (n >= 1 && !READ.test(text.slice(0, match.index)) && fits({ after, at: match.index, sentence: sentenceAt(text, match.index) })) return n
  }
  return 0
}
/** "slide 1: ... slide 2: ...", "on the first page ... on the second page": the last of a row that begins at one, or 0. */
function numbered(text, noun) {
  const seen = new Set([...text.matchAll(new RegExp(`(?<!\\p{L})${noun}\\s*(\\d{1,2})(?=\\s*(?:[:.,)–—-]|(?:is|has|with|should|shows|es|est|ist|è|é)(?!\\p{L})))`, 'giu'))].map((match) => Number(match[1])))
  ORDINALS.forEach((names, i) => { if (new RegExp(`(?<!\\p{L})(?:${names})\\s${noun}(?!\\s+of(?!\\p{L}))`, 'iu').test(text)) seen.add(i + 1) })
  let n = 0
  while (seen.has(n + 1)) n += 1
  return n > 1 ? n : 0
}
const within = (count, more = {}) => (count > 1 ? { count: Math.min(count, MOST_PAGES), ...(count > MOST_PAGES && { wanted: count }), ...more } : null)
const latest = (turns, read) => { for (const turn of [turns].flat().toReversed()) { const found = read(inNumbers(String(turn ?? '').slice(0, 6000))); if (found !== undefined) return found } return null }

// what has one face, whatever its words count
const ONE_FACE = new Set(['cover', 'logo', 'shirt', 'thumbnail'])
export function pagesAsked(turns, kind) {
  if (kind === 'slide') return slidesAsked(turns)
  if (ONE_FACE.has(kind)) return null
  return latest(turns, (text) => {
    const itself = isItself(text)
    // (three slides are a playground's on a flyer, and a carousel's own pages on a post)
    const strip = CAROUSEL.test(text)
    const of = strip ? new RegExp(`${CAROUSEL.source}\\s+(?:of|with|de|con|com|avec|mit|aus|von|di|van|met)\\s+${COUNT}`, 'iu').exec(text) : null
    // a number of pages is this design's when the design is named just before it, or it is of a kind that has pages and
    // they speak of nothing else that has them. What is unsure is one page
    const own = ({ after, at, sentence }) => {
      const before = text.slice(sentence.from, at)
      if (WITH.test(before)) return true
      if (!GOES_ON.test(after) && !(itself && OTHER_START.test(after))) return false
      if (itself) return true
      const beside = new RegExp(`(?<!\\p{L})${PIECE}(?:,|:|\\s+(?:of|with|on|de|con|en|avec|mit|auf|com|di|met))?\\s+$`, 'iu').test(before) || new RegExp(`^[- ]*${PIECE}(?!\\p{L})`, 'iu').test(after)
      return beside || (MANY.has(kind) && !OTHER_THING.test(text))
    }
    const count = Math.max(of ? valueOf(of[1]) : 0, strip ? counted(text, `(?:${SLIDE}|${PAGE}|${PICTURE})`) : counted(text, PAGE, own), OTHER_THING.test(text) && !itself && meantBy(text) !== 'told' ? 0 : numbered(text, strip ? `(?:${SLIDE}|${PAGE})` : PAGE))
    const faces = TWO_FACES.exec(text), told = faces && sentenceAt(text, faces.index).words
    const after = faces && text.slice(faces.index + faces[0].length)
    const beside = faces && new RegExp(`(?<!\\p{L})${PIECE}[,:]?\\s+$`, 'iu').test(text.slice(0, faces.index))
    const both = faces && !OF_ANOTHER.test(after) && (beside || GOES_ON.test(after) || OF_IT.test(after) || /^\s+(?:design|version|print)(?!\p{L})/i.test(after)) && !MONEY.test(after) && (new RegExp(`^\\s+${PIECE}(?!\\p{L})`, 'iu').test(after) || !OTHER_THING.test(told)) && (ALWAYS_PRINT.test(faces[0]) || NAMES_PIECE.test(told) || /(?<!\p{L})(?:print|page|sheet|paper|imprim|druck|stampa|papier|hoja|feuille)/iu.test(told) || told.trim().split(/\s+/).length <= 6)
    if (both && count <= 2) return within(2, { sides: true })
    return count || ONE_ONLY.test(text) ? within(count) : undefined
  })
}
/** Whether they gave a number of pages that may be this design's or not: one is drawn, and they are told that more can be. */
export function pagesUnsure(turns, kind) {
  if (ONE_FACE.has(kind) || pagesAsked(turns, kind)) return false
  return latest(turns, (text) => {
    if (ONE_ONLY.test(text)) return false
    if (FEW.test(text)) return true
    // ("a poster for the book, 200 pages": as many as that are the book's)
    // (another piece is asked for after it: the number is the thing's, and there is no doubt about it)
    const meant = kind === 'slide' ? null : meantBy(text)
    if (meant === 'other') return undefined
    if (['told', 'doubt'].includes(meant) && counted(text, PAGE, ({ after }) => OTHER_START.test(after) || GOES_ON.test(after)) > 1) return true
    const n = kind === 'slide' ? 0 : counted(text, PAGE, ({ after }) => GOES_ON.test(after) && !MONEY.test(after))
    return n > 1 && n <= 24 ? true : undefined
  }) === true
}
export const slidesAsked = (turns) => latest(turns, (text) => { const count = Math.max(counted(text, SLIDE), numbered(text, SLIDE)); return count || ONE_ONLY.test(text) ? within(count) : undefined })
/** Whether one message gives slides one by one ("slide 1: ... slide 2: ..."). */
export const slidesListed = (text) => numbered(String(text ?? ''), SLIDE) > 0

const OPENS = new RegExp(`^(?:[^.:;!?\\n]{0,40}?(?<!\\p{L})${MAKE}(?!\\p{L})(?:(?!(?<!\\p{L})(?:with|con|mit|avec|com|met)(?!\\p{L}))[^.:;!?\\n\\d]){0,24}?(?:(?:presentation|slide ?show|deck|presentación|présentation|präsentation|apresentação|presentazione|presentatie) (?:with|of|con|de|avec|mit|aus|com|di|met|van) )?)?${COUNT}${BETWEEN}${SLIDE}(?=\\s*(?:$|[.,:;!?(\\n–—-])|[- ](?:presentation|slide ?show|deck)(?!\\p{L})|\\s+(?:for|about|on|with|that|from|to|para|sobre|con|de|del|que|pour|sur|avec|für|über|mit|zum|zur|su|per|com|voor|over|met)(?!\\p{L}))`, 'iu')
// "we need two slides for the new playground": ones to slide down
const TO_SLIDE_DOWN = /(?<!\p{L})slides?\s+(?:for|in|at|near|by)\s+(?:the|our|a)\s+(?:\p{L}+\s+)?(?:play(?:ground|area)s?|play area|(?:swimming )?pool(?: area| deck)?|water ?park|park|school ?yard|back ?yard|garden|bounce house)\s*(?:$|[.,;!?])/iu
export const opensSlides = (text) => (OPENS.test(String(text ?? '').trim()) && !TO_SLIDE_DOWN.test(String(text)) ? slidesAsked(text) : null)
/** Whether words give what goes on the pages, or only what they are about ("two slides about photosynthesis"). */
export function givesWords(turns) {
  const rest = [turns].flat().join('\n').replace(new RegExp(`${COUNT}${BETWEEN}(?:${SLIDE}|${PAGE})`, 'giu'), '')
  return /\d/.test(rest) || /[:\n]\s*\S+\s+\S+\s+\S/.test(rest) || (rest.match(/[\p{L}\p{N}]+/gu) ?? []).length >= 20
}

export const pageNames = (label, { count, sides = false }) => Array.from({ length: count }, (_, i) => (sides ? `${label}, ${['front', 'back'][i]}` : label === 'slide' ? `slide ${i + 1}` : `${label}, page ${i + 1}`))

/** Every number of pages or slides a sentence names ("dos diapositivas grandes" → [2]), to hold what is said to what is there. */
export const countedPages = (text) => [...inNumbers(text).matchAll(new RegExp(`${COUNT}${BETWEEN}(?:${SLIDE}|${PAGE})`, 'giu'))].map((match) => valueOf(match[1]))
