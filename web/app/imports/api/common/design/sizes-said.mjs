// The other sizes a sentence asks of a design: "make a post, a story and an 18 x 24 poster of this too", "also for Instagram and
// LinkedIn", "all the usual sizes", "mach daraus auch eine Story". English, German and Spanish. A closed reading: what stands
// around the sizes is taken away, and what is left has to be sizes and nothing else. Pure.
//
//   sizesSaid(clean, page)  → { sizes: [{ name, width, height, said, page, as }] }   once each, in the order they were said
//                           → { sizes, unknown: 'zeppelin' }                         sizes, and one name nobody knows the size of
//                           → null                                                    it asks for something else
//   oneSize(text, page)     → one of them, or null: the answer to "How big is a zeppelin?"
import { SIZES, boxOf, pageChange, saidSize, typedSize } from './sizes.mjs'

const listed = (id) => { const { name, ...size } = SIZES.find((one) => one.id === id); return { name, page: pageChange(size) } }
const px = (name, w, h, more = {}) => ({ name, page: pageChange({ w, h, unit: 'px', ...more }) })
const paper = (name, w, h, unit) => ({ name, page: pageChange({ w, h, unit, bleed: unit === 'mm' ? 3 : 0.125, margin: unit === 'mm' ? 6 : 0.25 }) })
const ISO = { a0: [841, 1189], a1: [594, 841], a2: [420, 594], a3: [297, 420], a4: [210, 297], a5: [148, 210], a6: [105, 148], b4: [250, 353], b5: [176, 250] }
const cards = (metric) => listed(metric ? 'business-card-eu' : 'business-card-us')

// [what it is called, the page it is, a picture or a sheet: a size that is asked for without "of this"]
const NAMES = [
  ['(?:(?:instagram|insta|ig|facebook|fb|whatsapp|snapchat)[- ])?(?:stor(?:y|ies|ys)|historias?)|(?:instagram|insta|whatsapp)[- ]status', () => listed('story'), true],
  ['(?:(?:instagram|insta|ig|facebook|fb|tiktok)[- ])?(?:reels?|shorts?)(?:[- ](?:covers?|titelbild(?:er)?))?|(?:portadas? (?:de|para) )?(?:el )?reels?|tiktok(?:[- ](?:covers?|videos?|posts?))?|portadas? (?:de|para) tiktok', () => px('Reel cover', 1080, 1920, { safe: 'story' }), true],
  ['(?:(?:x|twitter)[- ])(?:posts?|beitr(?:ag|äge))|tweets?|twitter', () => px('X post', 1600, 900), true],
  ['linked ?in(?:[- ](?:posts?|beitr(?:ag|äge)|pictures?|images?|bild(?:er)?))?|(?:posts?|publicaci(?:ón|ones)) (?:de|para) linked ?in', () => px('LinkedIn post', 1200, 627), true],
  ['pinterest(?:[- ](?:pins?|posts?))?|pins?', () => px('Pin', 1000, 1500), true],
  ['(?:youtube|video)(?:[- ](?:thumbnails?|covers?|vorschaubild(?:er)?))?|thumbnails?|miniaturas?(?: (?:de|para) youtube)?', () => px('Thumbnail', 1280, 720), true],
  ['squares?|(?:square|quadratische[rs]?) (?:posts?|pictures?|images?|bild(?:er)?|beitr(?:ag|äge))|quadrate?|cuadrados?|posts? cuadrados?', () => listed('square'), true],
  ['(?:(?:instagram|insta|ig|facebook|fb|social(?:[- ]media)?|portrait)[- ])?(?:posts?|beitr(?:ag|äge)|publicaci(?:ón|ones))|(?:posts?|publicaci(?:ón|ones)) (?:de|para) (?:instagram|facebook)|instagram|insta|ig|facebook|fb', () => listed('post'), true],
  ['wide (?:pictures?|images?|posts?)|screens?|bildschirm(?:bild)?(?:er)?|pantallas?', () => listed('wide'), true],
  ['(?:web(?:site)?[- ])?banners?|header(?:bild(?:er)?)?s?|webbanner', () => listed('banner'), true],
  ['(?:us )?letters?|carta', () => listed('letter'), true], ['legal', () => paper('Legal', 8.5, 14, 'in'), true], ['tabloid|ledger', () => paper('Tabloid', 11, 17, 'in'), true],
  ['(?:din )?(?<iso>a[0-6]|b[45])', (metric, { iso }) => (SIZES.some(({ id }) => id === iso.toLowerCase()) ? listed(iso.toLowerCase()) : paper(iso.toUpperCase(), ...ISO[iso.toLowerCase()], 'mm')), true],
  ['posters?|plakate?|p[óo]sters?|(?<!\\p{L})carteles|cartel|afiches?', () => listed('poster-18x24'), true],
  ['fl[iy]ers?|leaflets?|handouts?|flugbl(?:att|ätter)|handzettel|volantes?|folletos?', (metric) => ({ ...listed(metric ? 'a5' : 'letter'), name: 'Flyer' }), true],
  ['business[- ]cards?|visitenkarten?|tarjetas? de (?:visita|presentaci[óo]n)', (metric) => ({ ...cards(metric), name: 'Business card' }), false],
  ['invitations?|invites?|einladung(?:en|skarten?)?|invitaci(?:ón|on|ones)', () => listed('invitation-5x7'), false],
  ['postcards?|postkarten?|(?:tarjetas? )?postal(?:es)?', () => listed('postcard'), false], ['(?:greeting )?cards?|gru(?:ß|ss)karten?|karten?|tarjetas?', () => listed('card-5x7'), false],
  ['tickets?|eintrittskarten?|entradas?|boletos?', () => listed('ticket'), false], ['(?:name )?badges?|name ?tags?|namensschild(?:er)?', () => listed('badge'), false],
  ['labels?|etiketten?|etiquetas?', () => listed('label'), false], ['stickers?|aufkleber|pegatinas?', () => listed('sticker'), false],
  ['bookmarks?|lesezeichen|marcap[áa]ginas|separador(?:es)?', () => listed('bookmark'), false], ['door hangers?|türanhänger|colgador(?:es)?', () => listed('door-hanger'), false],
  ['menus?|speisekarten?|men[úu]s?', () => ({ ...listed('letter'), name: 'Menu' }), false], ['signs?|schild(?:er)?|letreros?', () => ({ ...listed('letter'), name: 'Sign' }), false],
  ['certificates?|urkunden?|certificados?', () => ({ ...listed('letter-wide'), name: 'Certificate' }), false], ['(?:book|album|podcast) covers?', () => ({ ...listed('photo-8x8'), name: 'Cover' }), false],
].map(([source, make, sheet]) => ({ is: new RegExp(`^(?:${source})$`, 'iu'), make, sheet }))
const USUAL = ['post', 'story', 'square', 'poster-18x24']

const NUMBER = '\\d{1,4}(?:[.,]\\d{1,3})?', UNIT = '(?:inch(?:es)?|in|["”″]|zoll|pulgadas|cm|mm|px|pixels?|p[íi]xeles)'
const MEASURE = new RegExp(`(?<![\\p{L}\\d])(?<w>${NUMBER}) ?(?<a>${UNIT})? ?(?:x|×|by|mal|por|auf) ?(?<h>${NUMBER})(?: ?(?<b>${UNIT}))?(?![\\p{L}\\d])`, 'iu')
/** A size in numbers: "18 x 24", "5 by 7 inches", "10,5 x 14,8 cm", "1080 x 1350 px". */
function measured(text) {
  const match = MEASURE.exec(text)
  if (!match) return null
  const [w, h] = [match.groups.w, match.groups.h].map((n) => Number(n.replace(',', '.'))), said = (match.groups.b ?? match.groups.a ?? '').toLowerCase()
  const unit = /^(?:cm|mm)$/.test(said) ? said : /^p[ixí]/.test(said) && said !== 'pulgadas' ? 'px' : said ? 'in' : Math.min(w, h) >= 150 ? 'px' : 'in', by = unit === 'cm' ? 10 : 1
  const { size } = typedSize({ w: w * by, h: h * by, unit: unit === 'cm' ? 'mm' : unit })
  return size ? { size, rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim(), words: `${match.groups.w} x ${match.groups.h}${unit === 'in' ? '' : ` ${unit}`}` } : null
}
const capital = (words) => words.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), an = (words) => `${/^(?:[aeiou]|8|11|18(?!\d))/i.test(words) && !/^(?:one|us)/i.test(words) ? 'an' : 'a'} ${words}`
const lower = (name) => (/^(?:[AB]\d|LinkedIn|X )/.test(name) ? name : name === 'Letter' ? 'letter page' : name.toLowerCase())
const whole = (name, page, as = an(lower(name))) => ({ name, page, ...boxOf(page), said: saidSize(page), as })

const WIDE = /(?<!\p{L})(?:wide|landscape|horizontal|quer(?:format)?|apaisad[oa]s?)(?!\p{L})/iu, TALL = /(?<!\p{L})(?:tall|portrait|vertical(?:es)?|hochformat)(?!\p{L})/iu
const turned = (page, text) => { const lying = page.w > page.h; return WIDE.test(text) && !lying || TALL.test(text) && lying ? { ...page, w: page.h, h: page.w } : page }
const ARTICLE = /^(?:an?|the|one|another|our|my|some|ein(?:e[nmrs]?)?|noch|de[rnm]|das|die|un[ao]?s?|el|la|los|las|otr[ao]s?|1)(?: (?:other|more|weitere[nrs]?|extra))? (?=\S)/iu
const FILLER = /(?<!\p{L})(?:(?:in|im|auf|en) )?(?:sizes?|formats?|versions?|gr(?:ö|oe)(?:ß|ss)en?|version(?:en|es)?|tama(?:ñ|n)os?|formatos?|sized)(?!\p{L})/giu, LINK = /^(?:in|for|as|für|als|para|como|en|de)(?:$| )|(?: (?:in|de|en|im|auf))$/giu
const PRINTED = /^(?:print(?:ed|able)?|paper|gedruckte[nrs]?|impres[oa]s?|big|large|small|little|große[nrs]?|kleine[nrs]?|grandes?|pequeñ[oa]s?|matching) (?=\S)/iu, PLACE = /(?<!\p{L})(?:(?<ig>instagram|insta|ig)|(?<fb>facebook|fb))(?!\p{L})/iu
function read(part, metric) {
  let text = part.trim(), before
  do { before = text; text = text.replace(ARTICLE, '').replace(/^(?:for|as|in|für|als|para|como|en) (?=\S)/iu, '').trim() } while (text !== before)
  const number = measured(text), way = (number?.rest ?? text)
  const bare = way.replace(PRINTED, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim().replace(LINK, '').replace(ARTICLE, '').trim()
  if (number && !bare) return { ...whole(number.words, number.size, an(number.words)), sheet: true }
  const known = (words) => { for (const { is, make, sheet } of NAMES) { const match = is.exec(words); if (match) return { ...make(metric, match.groups ?? {}), sheet } } return null }
  const plain = bare.replace(WIDE, ' ').replace(TALL, ' ').replace(/\s+/g, ' ').trim(), [, iso, rest] = /^(?:din )?(a[0-6]|b[45])[- ]?(.*)$/iu.exec(plain) ?? [], [, first, last] = /^(.*?) (?:(?:in|en|im) )?(?:din )?(a[0-6]|b[45])$/iu.exec(plain) ?? []
  const one = known(bare) ?? known(plain)
  // ("an A3 poster", "a poster in A3": the sheet is the size, and what it is called is the name)
  const on = !one && !number && (rest || first) ? { sheet: known(iso ?? last), as: known(rest || first) } : null
  if (on?.sheet && on.as) return { ...whole(on.as.name, turned(on.sheet.page, plain), an(`${(iso ?? last).toUpperCase()} ${lower(on.as.name)}`)), sheet: on.as.sheet }
  if (!one) return null
  const page = number ? number.size : turned(one.page, bare)
  const place = PLACE.exec(bare)?.groups, on_ = one.name === 'Post' && place ? (place.ig ? 'Instagram' : 'Facebook') : null
  return { ...whole(one.name, page, an(number ? `${number.words} ${lower(one.name)}` : `${on_ ? `${on_} ` : ''}${lower(one.name)}`)), sheet: one.sheet, ...(on_ && { place: on_ }) }
}

// ---- what stands around them ------------------------------------------------------------------------------------------------
const PIECE = '(?:design|page|poster|flyer|invitation|card|post|story|menu|sign|ticket|one)', ENTWURF = '(?:entwurf|design|seite|plakat|flyer|einladung|karte)', DISENO = '(?:diseño|página|cartel|póster|volante|invitación|tarjeta)'
const IT = `(?:it|this|that|these|the same(?: (?:thing|design|one))?|same(?: (?:thing|design|one))?|(?:this|the|my|our) ${PIECE}|es|das|dies(?:es|en|e)?(?: ${ENTWURF})?|(?:den|das|die) ${ENTWURF}|dasselbe|das ?gleiche|esto|lo mismo|(?:este|esta|el|la) ${DISENO})`
const start = (source) => new RegExp(`^${source}(?=$|[\\s,:])[\\s,:]*`, 'iu'), end = (source) => new RegExp(`[\\s,]*(?<!\\p{L})${source}$`, 'iu')
const POLITE_WORDS = start('(?:please|bitte|por favor|now|then|and|und|y|ok(?:ay)?|jetzt|ahora|maybe|(?:can|could|would|will) (?:you|we|i)|(?:kannst|könntest) du|(?:können|könnten) (?:sie|wir)|(?:puedes|podrías|podemos)|let[\'’]?s|i(?:[\'’]d| would) like|we(?:[\'’]d| would) like)')
const VERB = start('(?:(?:make|create|do|give|get|draw|design|build|prepare|produce|have|show|need|want|add|lay out|generate)|(?:i|we) (?:also )?(?:need|want)|mach(?:e|en|t)?|erstell(?:e|en|t)?|gib|brauch(?:e|en)?|(?:ich|wir) (?:brauchen?|möchten?|will|wollen|hätten? gerne?)|haz(?:lo|me|nos|la|melo)?|hacer(?:lo|me|nos)?|crea(?:r|me|lo)?|genera(?:r|me|lo)?|dame|danos|(?:lo |la )?(?:necesito|necesitamos|quiero|queremos)|prepara(?:r|me|lo)?)')
const INTO = start('(?:turn|convert|transform|verwandle|wandle|convi[eé]rte(?:lo|la)?|convertir(?:lo)?|pasa(?:lo)?)'), ANEW = start('(?:resize|change|set|put|adapt|ändere|cambia(?:lo|r)?|adapta(?:lo|r)?)')
const ME = start('(?:me|us|mir|uns|nos)'), THIS = start(IT), OF_IT = start('(?:daraus|davon|hieraus|hiervon|de esto|con esto|a partir de esto)')
const AS = start('(?<link>into|as|for|to|in|als|für|zu|im|como|para|en)'), ALSO = start('(?:also|too|as well|as|auch|noch|außerdem|zusätzlich|también|además)')
const END_OF = end(`(?:(?:of|from|out of|for|with|by using|using|von|aus|de|con|a partir de) (?:${IT}|diesem ${ENTWURF}|diesem|dem ${ENTWURF}|dieser ${ENTWURF}|este ${DISENO})|daraus|davon|hiervon|hieraus)`)
const END_ALSO = end('(?:too|as well|also|(?:please|pls|bitte|por favor|now|jetzt|ahora)|auch|noch|dazu|außerdem|también|además|at once|in one go|auf einmal|de una vez)'), END_DO = end('(?:machen|erstellen|haben|bekommen|gestalten|umwandeln|um|hacer|crear)')
const ALL = /^(?:(?:in|for|to|as|für|en|para) )?(?:all(?: of)?|every|each|alle[nr]?|jede[nmrs]?|tod[oa]s|cada) ?(?:the |our |your |die |los |las )?(?:other |anderen |otros )?(?:(?:usual|common|normal|standard|typical|social(?:[- ]media)?|regular|main|üblichen?|gängigen?|normalen?|habituales|usuales|comunes|normales)(?: social(?:[- ]media)?)? )?(?:sizes?|formats?|gr(?:ö|oe)(?:ß|ss)en?|formate?n?|tama(?:ñ|n)os|formatos|networks|netzwerke|redes)(?: (?:habituales|usuales|comunes|normales|de siempre))?$|^(?:(?:in|for|en|para) )?(?:the|die|den|los) (?:usual|common|normal|standard|üblichen|gängigen) (?:sizes|formats|größen|formate|formaten|ones)$|^(?:(?:in|en) )?(?:los )?(?:tamaños|formatos) (?:habituales|usuales|de siempre|comunes)$/iu
// what "a … of this" is when it is no size: another part of Slatebox makes it, or the agent does
const NO_SIZE = /(?<!\p{L})(?:cop(?:y|ies)|versions?|presentations?|decks?|slides?|videos?|films?|movies?|pdfs?|pngs?|jpe?gs?|svgs?|files?|boards?|lists?|tables?|summar(?:y|ies)|translations?|photos?|drawings?|sketch(?:es)?|plans?|courses?|quiz(?:zes)?|polls?|votes?|links?|notes?|maps?|charts?|diagrams?|infographics?|songs?|e-?mails?|websites?|templates?|kopien?|präsentation(?:en)?|liste|tabelle|zusammenfassung|copias?|presentaci(?:ón|ones)|listas?|resumen|colou?rs?|fonts?|headlines?|titles?|backs?|pages?|half|pieces?|shirts?|mockups?|(?:bigger|smaller|better|darker|lighter|other|different|simpler|new|spanish|german|french|english) .+|.+ (?:for|about|with|that|to|on|at|von|für|mit|para|sobre|con) .+)(?!\p{L})/iu

/** One size, as somebody answers "How big is that?": "5 x 7", "A5", "like a postcard", "10 by 20 cm". */
export function oneSize(text, page = null) {
  const words = String(text ?? '').normalize('NFKC').replace(/[.!?]+$/, '').replace(/^(?:(?:it['’]?s|it is|about|around|like|make it|so groß wie|es ist|como|unos|sobre|etwa)[ ,]+)+/iu, '').trim()
  const one = words && words.length < 60 ? read(words, page?.size?.unit === 'mm') : null
  if (!one) return null
  const { sheet, place, ...size } = one // eslint-disable-line no-unused-vars
  return size
}

export function sizesSaid(clean, page = null) {
  let left = String(clean ?? '').normalize('NFKC').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim()
  if (!left || left.length > 200 || /["“”„«»](?!\s*(?:x|×|by|,|$))/u.test(left.replace(/\d ?["”]/g, ''))) return null
  const about = { it: false, first: false, also: false, verb: false, into: false, anew: false, link: null }
  const take = (pattern, then) => { const next = left.replace(pattern, ''); if (next === left) return false; const match = pattern.exec(left); left = next; then?.(match); return true }
  while (take(END_ALSO, ([said]) => { if (!/please|pls|bitte|favor|now|jetzt|ahora/i.test(said)) about.also = true }) || take(END_DO, () => { about.verb = true }) || !about.it && take(END_OF, () => { about.it = true }));
  while (take(POLITE_WORDS) || take(VERB, ([said]) => { about.verb = true; if (/(?:lo|la)\s*$|^(?:lo|la) /iu.test(said)) about.first = true }) || take(INTO, ([said]) => { about.into = true; if (/(?:lo|la)\s*$/iu.test(said)) about.first = true }) || take(ANEW, ([said]) => { about.anew = true; if (/(?:lo|la)\s*$/iu.test(said)) about.first = true })
    || take(ALSO, () => { about.also = true }) || take(ME) || take(OF_IT, () => { about.it = true }) || !about.link && take(THIS, () => { about.first = true }) || !ALL.test(left) && take(AS, ({ groups }) => { about.link = groups.link.toLowerCase() }));
  const metric = page?.size?.unit === 'mm' || page?.size?.unit !== 'in' && /(?<!\p{L})(?:mach|erstell|brauche|daraus|davon|auch|eine?n?|und|haz|una?|también|tamaños)(?!\p{L})/iu.test(clean)
  const own = page?.size && { ...page.size, ...boxOf(page.size) }
  if (ALL.test(left) && (about.it || about.first || about.also || about.verb || about.link || /^(?:in|for|en|für|para|all|every|the|alle|tod)/iu.test(left))) {
    // the design's own size is there; a sheet beside the pictures is the one people print at home
    const sizes = [...USUAL.slice(0, 3), metric ? 'a4' : 'letter', ...USUAL.slice(3)].map(listed).filter((one) => !own || !(one.page.unit === own.unit && one.page.w === own.w && one.page.h === own.h)).map(({ name, page: its }) => whole(name, its))
    return { sizes, usual: true }
  }
  const parts = left.split(/\s*(?:,(?!\d)|;|\+|&)\s*(?:(?:and|und|y|e|plus|also|auch|también)(?= ))?\s*|\s+(?:and|und|y|e|plus|as well as|sowie|or|oder|o)\s+/iu).map((one) => one.replace(/^(?:also|auch|también|then)\s+/iu, '').trim()).filter(Boolean)
  if (!parts.length || parts.length > 8) return null
  // ("a poster, 18 x 24, of this": the numbers are the poster's)
  for (let i = parts.length - 1; i > 0; i -= 1) if (measured(parts[i])?.rest === '' && !MEASURE.test(parts[i - 1])) parts.splice(i - 1, 2, `${parts[i]} ${parts[i - 1].replace(ARTICLE, '')}`)
  const found = parts.map((part) => read(part, metric)), known = found.filter(Boolean), asked = about.it || about.also || about.into
  if (!known.length) return null
  const missing = parts.filter((_, i) => !found[i])
  if (missing.length) {
    const word = missing[0].replace(ARTICLE, '').trim()
    if (missing.length > 1 || !(asked || about.first) || NO_SIZE.test(` ${word} `) || !/^\p{L}[\p{L}'’ -]{2,30}$/u.test(word) || word.split(' ').length > 3) return null
  }
  // ("make it a story" turns the page itself; "make it A5" too. One size beside it is asked for with "of", "also", "into a story" or "I need this as")
  if (parts.length === 1 && !about.it && !about.also) {
    const numbers = MEASURE.test(parts[0]) || /^(?:din )?[ab]\d$/iu.test(parts[0].replace(ARTICLE, ''))
    const platform = /^(?:for|für|para)$/.test(about.link ?? '') && about.first
    if (!(about.into && !numbers || platform || about.first && about.verb && /^(?:as|als|como)$/.test(about.link ?? ''))) return null
  }
  if (parts.length === 1 && about.anew && !about.it && !about.also) return null
  // (several said with no "of this": pictures and sheets of the design in view, never "a menu and a ticket", which are pieces of their own)
  if (parts.length > 1 && !about.it && !about.also && !about.first && !about.into && !(known.every(({ sheet }) => sheet) && (about.verb || about.link || parts.length > 2 || parts.some((part) => MEASURE.test(part))))) return null
  // one of each: Instagram and Facebook take the same picture
  const sizes = []
  for (const { sheet, place, ...one } of known) { // eslint-disable-line no-unused-vars
    const twin = sizes.find((other) => other.name === one.name && other.width === one.width && other.height === one.height)
    if (!twin) sizes.push({ ...one, ...(place && { places: [place] }) })
    else if (place) { twin.places = [...new Set([...(twin.places ?? []), place])]; twin.as = twin.places.length > 1 ? `a post for ${twin.places.join(' and ')}` : twin.as }
  }
  for (const one of sizes) delete one.places
  return missing.length ? { sizes, unknown: missing[0].replace(ARTICLE, '').trim() } : { sizes }
}
export { an, capital }
