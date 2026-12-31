// Which of the finished templates a request may have, and in which order: by code, from what each template says of itself (index.mjs).
// The agent then puts three of at most six in its order, or its answer is no use and code's order stands. Pure.
import { plain, quietAsk } from './kinds.mjs'
import { groupIn } from './samples.mjs'
import { aboutOne } from '../photo-place.mjs'
import { asidesOf } from '../asides.mjs'
import { askedPicture } from '../picture-of.mjs'
import { LIKELY, matchOf, SURE } from '../things/match.mjs'
import { thingsIn } from '../things/pick.mjs'
import { mix } from './lib/theme.mjs'
import { groundAsked } from './wishes.mjs'

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whether some folded words have this word in them, whole ("sled" is in "sledding tournament", "ski" is not in "skirt"). */
export const has = (words, word) => new RegExp(`(?<!\\p{L})${escaped(plain(word))}${plain(word).length > 3 ? '\\p{L}{0,4}' : ''}(?!\\p{L})`, 'u').test(words)

// what a scene may say about whose page it is, and what speaks against it
const AGAINST = { 'a fair': /\b(?:science|stem|job|career|book|health|college|wellness|housing) fairs?\b|\b(?:feria|foire|messe) (?:de|del|des|du) (?:ciencias?|empleo|libros?|sciences?|emplois?)\b/, 'a book': /\b(?:swim\w*|dive|diving|driving|flight|flying|dance|dancing|ballet|cooking|culinary|surf|ski|sailing|riding|music|art|puppy|dog|obedience|yoga|pottery|beauty|barber) (?:school|class(?:es)?|academy)\b/, church: /\b(?:mosque|masjid|synagogue|shul|temple|islamic|muslim|jewish|hindu|sikh|buddhist|school|company|office|startup|mezquita|sinagoga|mesquita|moschee|synagoge)\b/, school: /\b(?:church|parish|company|office)\b/ }
/** The scenes a request may have, the one its words call for first. A scene that shows whose page it is needs their word for it. */
const ITS_PRICE = /(?:[$€£] ?\d[\d.,]*|\d[\d.,]* ?(?:[$€£]|euros?|dollars?))(?: ?(?:each|a piece|the pair))?/giu
/** A text without what has a price, and the price: from the last mark before it. */
function unpriced(text) {
  let out = '', at = 0
  for (const { 0: price, index } of text.matchAll(ITS_PRICE)) { let from = index; while (from > at && !',;:.!?\n'.includes(text[from - 1])) from -= 1; out += `${text.slice(at, from)} `; at = index + price.length }
  return out + text.slice(at)
}
// words that say when it is, not what it is
const SEASON = new Set('winter spring summer autumn fall january february march april may june july august september october november december'.split(' '))
export function scenesFor(template, design) {
  // (a table of lost and found things looks for nobody)
  // (what is on a price list is what the work is done on, not what the work is: "garden shears $12" is a sharpener's)
  const goods = template.family === 'list' ? (text) => unpriced(String(text)) : (text) => text
  const read = (text) => plain(ownWords(goods(text))).replace(/\blost (?:and|&|n|or) found\b/g, ' '), words = read(`${design.words}\n${design.known ?? ''}`), subject = read(design.words), last = design.turns?.length > 1 ? read(design.turns.at(-1)) : '', all = Object.entries(template.scenes ?? {})
  const fine = all.filter(([, { shows = [], on = [] }]) => shows.every((one) => !AGAINST[one]?.test(words) && (has(words, one) || groupIn(words) === one || on.some((word) => has(words, word)))))
  // (what they answered last is what it is about: "a newsletter for our street", then "the block party")
  // (with a church on the hill the hill is enough: `on` calls a scene, `shows` alone may forbid it)
  const called = ([, { on = [], shows = [] }]) => on.filter((word) => !shows.includes(word) && has(subject, word)).length * 2 + (on.some((word) => !shows.includes(word) && has(last, word)) ? 1 : 0) + on.filter((word) => has(words, word)).length
  return fine.map((one, i) => ({ one, i, k: called(one) })).sort((a, b) => b.k - a.k || a.i - b.i).map(({ one: [name, scene], k }) => ({ name, theme: scene.theme ?? null, called: k > 0, season: k > 0 && !(scene.on ?? []).some((word) => !SEASON.has(word) && has(words, word)) }))
}

/** A name says what it is by its last word alone: "Orchard View School" is a school and no orchard, "Cannon Beach" is a beach. */
const PLACE_IS = /(?<!\p{L})(?:\p{Lu}[\p{L}'’.&-]* ){1,4}(?=(?:School|Elementary|Academy|College|University|Institute|Church|Chapel|Library|Hall|Hotel|Hospital|Center|Centre|Road|Rd|Street|St|Lane|Ln|Avenue|Ave|Drive|Court|Way|Mews)(?!\p{L}))/gu
const ownWords = (text) => String(text).replace(PLACE_IS, '')
/** What they asked to see by its name: "something with pencils", "ducks but tasteful", and on a card "he sails". One of our drawings, or null. */
/** The thing a cover is about, by their own words ("my presentation on owls"), or null. */
export const namedThing = (design, kind) => thingsIn(about(design, kind), { asked: true }).find(({ faint }) => !faint)?.key ?? null
function about(design, kind) {
  const names = Object.values(kind?.words ?? {}).flat().map(plain), said = plain(ownWords(design.turns?.at(-1) ?? design.words)).replace(/\b(?:book|science|school|lab|annual|research) (?:report|project|paper)s?\b/g, ' ')
  return names.sort((a, b) => b.length - a.length).reduce((text, name) => text.split(name).join(' '), said).replace(/^.*?\b(?:on|about|of|over|sobre|sur|uber)\b/, '')
}
const BIG = /\b(?:big|bigger|large|larger|huge|giant) (?:letter\w*|print|type|text|fonts?|words?|writing)\b|\blarge-print\b|\bletras? (?:muy )?grandes?\b|\bgro(?:ss|ß)er? (?:schrift|buchstaben)\b|\bletras (?:muito |bem )?grandes\b|\bgrands? caract[eè]res\b|\bgrandes? lettres?\b|\b(?:gut|leicht|von weitem) (?:zu )?les(?:bar|en)\b|\b(?:easy|clear) to read\b|\b(?:readable|legible|read(?:ing)?|seen) from (?:across|afar|far|a distance|the)\b|\bque se (?:lea|vea) (?:bien|de lejos)\b|\bbien (?:lisible|legible)\b|\bf[aá]cil de l(?:eer|er)\b/i
/** Whether a wish is one for large letters, in the five languages. */
export const asksLarge = (said) => BIG.test(said) && !/(?<!\p{L})(?:not?|without|less|kein\p{L}*|nicht|ohne|sin|sem|sans|pas|não)(?!\p{L})/iu.test(said)
/** Whether they want it read by somebody who sees poorly, or from far: "Big letters!" */
export const wantsBig = (design) => asidesOf(design).some(({ sort, said }) => sort === 'taste' && BIG.test(said) && !/\b(?:not|no|without|less)\b/i.test(said)) || saysBig(design.words)
// (said in the request itself: "a price list in big letters for the salon", and as a sentence: "Make the letters large". What stands among the things on it, "Large print $20", is one of them)
const IN_BIG = /(?<!\p{L})(?:in|with|con|en|em|com|mit|avec) (?:(?:very|really|nice|muy|muito|sehr|tr[eè]s|extra) )?(?:(?:big|large|huge|giant) (?:letters?|lettering|print|type|text|fonts?|writing)|letras? (?:(?:muy|muito|bem) )?grandes?|gro(?:ss|ß)e[nr]? (?:schrift|buchstaben)|grand(?:e?s)? (?:lettres?|caract[eè]res?))(?= (?:for|para|für|fuer|pour|f[uú]r)(?!\p{L})|\s*$)/iu, MAKE_BIG = /^(?:please )?(?:make|set|print) (?:the |all (?:the )?)?(?:letters?|lettering|print|type|text|fonts?|writing|words) (?:(?:very|really|nice and|extra) )?(?:big|large|huge)(?: please)?$/iu
// ("Schrift bitte groß", "the letters should be large", "la letra grande, por favor": a sentence of its own that says how large)
const LARGE_IT_IS = [
  /^(?:please )?(?:the |all (?:the )?)?(?:letters?|lettering|print|text|fonts?|writing) (?:(?:should|must|has to|have to|needs? to) be )?(?:(?:very|really|nice and|extra|quite) )?(?:big|large|huge)(?: please)?$/iu,
  /^(?:bitte )?(?:die |alle )?(?:schrift(?:gr(?:ö|oe?)(?:ß|ss)e)?|buchstaben|texte?)(?: (?:bitte|sollte?n?|muss|müssen|darf|sehr|schön|möglichst|ganz|recht|richtig|extra))* (?:groß|gross)(?: (?:bitte|sein|werden|machen|drucken|schreiben))*$/iu,
  /^(?:por favor )?(?:que )?(?:(?:las? )?letras?|el texto|as? letras?|o texto)(?: (?:sea|sean|seja|sejam|debe ser|deben ser|deve ser|devem ser|tiene que ser))?(?: (?:bien|muy|bem|muito))? grandes?(?: por favor)?$/iu,
  // ("große Schrift bitte", "gros caractères s'il vous plaît": asked for politely, so it is no thing on the list, as "large print" may be)
  /^(?:please |bitte |por favor )?(?:(?:very|sehr|tr[eè]s|extra) )?(?:(?:big|large|huge) (?:letters?|lettering|print|type|text|writing)|gro(?:ß|ss)e[rn]? (?:schrift|buchstaben)|gro(?:s|sses?) (?:caract[eè]res?|lettres?)|grands? caract[eè]res?)(?:,? (?:please|bitte|s['’]il (?:vous|te) pla[iî]t|svp))$/iu,
  /^(?:s'il (?:vous|te) pla[iî]t )?(?:[eé]cri(?:s|t|re|vez) (?:tr[eè]s |bien )?(?:en )?gros|(?:les |des )?lettres (?:bien |tr[eè]s )?grandes|(?:les |des )?grandes lettres)(?: s'il (?:vous|te) pla[iî]t| svp)?$/iu,
]
const clausesOf = (words) => String(words ?? '').split(/[.!?;,:\n]+/).map((one) => one.trim()).filter(Boolean)
// ("make the letters big so older people can read it": the wish, and who it is for)
const FOR_WHOM = /\s(?=(?:so|because|since|as|for|para|porque|pois|damit|weil|für|fuer|pour|car|parce que)\s)/iu
const isWish = (one) => MAKE_BIG.test(one) || LARGE_IT_IS.some((says) => says.test(one)), wishThen = (one) => { const at = FOR_WHOM.exec(one); return at && isWish(one.slice(0, at.index)) ? one.slice(at.index + 1) : null }
// ("large type, many of our guests are seniors": two words that may be a thing on the list, unless who it is for stands right behind them)
const BARE = /^(?:(?:very|sehr|tr[eè]s|extra) )?(?:(?:big|large|huge) (?:letters?|lettering|print|type|text|writing)|gro(?:ß|ss)e[rn]? (?:schrift|buchstaben)|gro(?:s|sses?) (?:caract[eè]res?|lettres?)|grands? caract[eè]res?)$/iu
const bareWish = (one, next) => BARE.test(one) && Boolean(next) && saysWhoReads(next)
const saysBig = (words) => { const clauses = clausesOf(words); return IN_BIG.test(clauses[0] ?? '') || clauses.some((one, i) => isWish(one) || bareWish(one, clauses[i + 1]) || (wishThen(one) !== null && saysWhoReads(wishThen(one)))) }
/** Whether a sentence of theirs only asks for large letters, with or without its reason ("Schrift bitte groß, die Gäste sind älter"): done, and nothing left out. */
// (only a sentence that says who reads it and that they are old or see poorly, and nothing more. "Seniors eat for half" and "bring your own glasses" are facts: named)
const OLD = 'old older elderly senior seniors aging ageing alt alte alten alter altere alteren betagt senior senioren seniorinnen mayor mayores anciano ancianos ancianas viejo viejos vieja viejas idoso idosos idosa idosas velho velhos velha velhas age ages agee agees vieux vieille vieilles'.split(' ')
const EYES = 'glasses eyes eyesight sight vision brille brillen augen vista ojos gafas lentes oculos visao olhos lunettes yeux vue'.split(' '), SEES = 'see sees read reads reading sehen sieht sehe lesen lean lea leiam leia puedan possam puissent liest lese ver ve veo ven leer lee leo leen ler le leio leem enxergar enxergo enxerga enxergam voir voit vois voient lire lit lis lisent'.split(' ')
const WHO_READS = new Set([...OLD, ...EYES, ...SEES, ...`please bitte favor por s il vous te plait svp thanks danke gracias obrigado obrigada merci because since as so that for weil damit denn da fur para porque pois pour car parce que qu
  i we you they he she it my our the their his her a an of and all most many some mostly very quite rather bit little are is am re have has with without who can cannot could can't cant don't dont not no well better badly poorly hardly barely bad poor weak tired good easily small
  guest guests customer customers client clients people person visitors members residents readers patients neighbors regulars folks parents grandparents mom mum mother dad father grandma grandmother grandpa grandfather aunt uncle wife husband ones
  ich wir sie er es man mein meine meiner unser unsere unserer die der das den ein eine einen und viel viele alle meist meistens sehr recht ganz schon etwas sind ist bin haben hat habe kann konnen nicht mehr kein keine gut schlecht schlechte schwer kaum ohne mit gaste kunden kundinnen leute menschen besucher bewohner mitglieder patienten oma opa mutter vater eltern grosseltern
  yo nosotros ellos mi mis nuestro nuestra nuestros nuestras los las el la lo un una unos muchos muchas todos todas casi muy son es soy tengo tenemos tienen tiene hay puedo pueden puede podemos no bien mal mala malos sin con clientes huespedes invitados gente personas abuela abuelo abuelos madre padre papa mama padres vecinos
  eu nos eles meu meus minha minhas nosso nossa nossos nossas o os um uma muitos muitas quase muito sao sou tenho temos tem posso podem pode nao bem ruim sem hospedes convidados gente pessoas avo avos mae pai pais vizinhos
  je nous ils elles on mon ma mes notre nos leur leurs le les un une des beaucoup tous toutes tres assez sont est suis ai avons ont a peux peut peuvent pas ne n bien mal mauvaise mauvais sans avec clients invites gens personnes grand mere pere parents voisins plus`.split(/\s+/)])
const allOf = (text) => plain(text).replace(/[’]/g, "'").split(/[^\p{L}\d']+/u).filter(Boolean)
// (in doubt it is no reason, and the reply names it: a reason has somebody in it, says of them that they are old or find it hard to see, and nothing that could be meant for who reads the page: "seniors only", "for seniors", "no glasses", "we have reading glasses")
const SOMEBODY = new Set(`i we they he she my our ich wir sie er es mein meine meiner unser unsere unserer yo nosotros ellos mi mis nuestro nuestra nuestros nuestras eu nos eles meu meus minha minhas nosso nossa nossos nossas je nous ils elles mon ma mes notre
  guest guests customer customers client clients people visitors members residents readers patients neighbors regulars folks parents grandparents mom mum mother dad father grandma grandmother grandpa grandfather aunt uncle wife husband
  gaste kunden kundinnen leute menschen besucher bewohner mitglieder patienten oma opa mutter vater eltern grosseltern clientes huespedes invitados gente personas abuela abuelo abuelos madre padre padres vecinos hospedes convidados pessoas avo avos mae pai pais vizinhos invites gens personnes mere pere voisins
  seniors senioren seniorinnen mayores ancianos ancianas idosos idosas`.split(/\s+/)), HARD = new Set("not cannot can't cant don't dont well better badly poorly hardly barely bad poor weak tired nicht schlecht schlechte schwer kaum mal mala malos nao ruim pas mauvaise mauvais so that damit que bien bem".split(' ')), IS = new Set('is are am have ist sind bin haben son es soy tengo tenemos sao sou temos tenho est sont suis avons ont'.split(' '))
const TO_TELL = /(?<!\p{L})(?:only|nur|solo|sólo|só|seulement|uniquement)(?!\p{L})|(?<!\p{L})(?:have|has|haben|hat|habe|tengo|tenemos|tienen|tiene|hay|tenho|temos|tem|ai|avons|ont|a)\s+(?:\p{L}+\s+)?(?:glasses|brillen?|gafas|lentes|óculos|lunettes)(?!\p{L})|(?<!\p{L})(?:old|alten?|viejas?|velhos?|vieilles)\s+(?:glasses|brillen?|gafas|óculos|lunettes)/iu
const saysWhoReads = (text) => {
  const words = allOf(text), has = (set) => words.some((word) => set.has(word)), no = words.some((word) => /^(?:not?|kein|keine|nicht|ohne|without|sin|nao|sem|sans|pas)$/.test(word))
  if (words.length > 10 || !words.every((word) => WHO_READS.has(word)) || !has(SOMEBODY) || TO_TELL.test(text)) return false
  return ((words.some((word) => EYES.includes(word) || SEES.includes(word))) && has(HARD)) || (words.some((word) => OLD.includes(word)) && has(IS) && !no)
}
const SMALL_TALK = new Set('please bitte favor por svp thanks danke gracias obrigado merci a an the it und and y e et make print set menu price list prices'.split(' '))
/** there: (a word) → whether it stands on the page. */
export const onlyBig = (text, there = () => false) => !/\d/.test(String(text ?? '')) && saysBig(text) && clausesOf(text).every((one, i, all) => {
  if (isWish(one) || bareWish(one, all[i + 1]) || (wishThen(one) !== null && saysWhoReads(wishThen(one)))) return true
  const rest = one.replace(IN_BIG, ' ')
  return (rest !== one && allOf(rest).every((word) => SMALL_TALK.has(word) || there(word))) || saysWhoReads(rest)
})
export const askedThing = (design) => askedPicture(design)?.thing ?? asidesOf(design).filter(({ sort }) => sort === 'taste' || sort === 'about').flatMap(({ said }) => thingsIn(said, { asked: true })).find(({ faint }) => !faint)?.key ?? null
// the templates that show the thing itself and not only a mark of it
export const SHOWS_IT = new Set(['card/the-thing', 'event/one-big-thing', 'event/pattern-night', 'event/photo-notice', 'event/sale-window', 'invite/garland', 'invite/typed', 'post/shop-card'])
// the templates that are nothing without a drawing of what it is about
const NEEDS_ONE = new Set(['event/one-big-thing', 'event/pattern-night', 'card/the-thing'])
/** (A cart in chalk sells food.) How far a page is from what it is about: 0 it shows the thing, or a scene of it; 0.9 a scene their words call for (snow in January); 1.7 neither. */
function apart({ facts, scene }, thing) {
  // (nothing of ours is that thing: a scene their words call for, boats for a rowing club, is still nearer than houses)
  if (!thing && facts.family === 'news') return facts.called && scene === facts.first ? 0 : 0.9
  if (!thing || !['event', 'post', 'news', 'list'].includes(facts.family) || SHOWS_IT.has(facts.id) || (facts.family === 'list' && facts.id !== 'list/chalk-cart')) return 0
  const on = facts.scenes?.[scene]?.on ?? []
  // (the season alone called it: snowy firs say nothing of a quilt show in winter)
  return on.some((word) => thingsIn(word, { asked: true }).some(({ key }) => key === thing)) ? 0 : facts.called && scene === facts.first ? (facts.season ? 1.5 : 0.9) : 1.7
}
const COVERS_IT = new Set(['cover/photo-side', 'cover/book'])
// a look that is one template's own: "chalky" is the blackboard, and three blackboards are nearer to it than one beside two printed menus
const MANNER = [[/\b(?:chalk(?:y|board)?|blackboard|pizarra|lousa|ardoise|kreidetafel|tafelkreide)\b/, /^list\/chalk-cart$/], [/\b(?:neon|moody|gritty)\b/, /^post\/night$|^event\/lantern-night$/], [/\b(?:elegant\w*|upscale|fine dining)\b/, /^list\/set-menu$/, 16], [/\b(?:typewriter|typewritten|telegram)\b/, /^invite\/typed$/], [/\b(?:art deco|gatsby|roaring twenties)\b/, /^invite\/deco$/]]
const CALM = /\b(?:tasteful|elegant\w*|classy|understated|sober|minimal\w*|not (?:too )?(?:loud|tacky|cheesy|childish|busy)|but not (?:tacky|cheesy|loud|childish)|elegante|elegant)\b/
// a day that is holy to them, and people who come because they work together
const HOME = /\b(?:house ?warming|new (?:house|home|apartment|flat|place)|open house|inauguracion de (?:la )?casa|pendaison de cremaillere|einweihung\w*|einzugs\w*|cha de casa nova)\b/, BLESSED = /\b(?:baptism|christening|first communion|communion|confirmation|bar mitzvah|bat mitzvah|ordination|bautizo|bautismo|comunion|confirmacion|batizado|batismo|comunhao|bapteme|taufe|kommunion|konfirmation)\b/, AT_WORK = /\b(?:team|off ?site|company|staff|colleagues|coworkers|clients?|kick ?off|all hands|department|empresa|equipo|equipe|entreprise|firma|kollegen)\b/, DRESSED = /\b(?:gala|party|dinner|awards?|holiday|anniversary|fiesta|cena|festa|jantar|soiree|fete|feier)\b/

/** The size of a design as a template writes it: 'letter', 'post', … or { width, height, unit, w, h } for one they gave in numbers. */
const SIZES = [['letter', 816, 1056], ['a4', 794, 1123], ['booklet', 528, 816], ['a5', 559, 794], ['5x7', 480, 672], ['a6', 397, 559], ['poster', 1728, 2304], ['a3', 1123, 1587], ['wide11', 1056, 816], ['a4wide', 1123, 794], ['business-card-us', 336, 192], ['business-card-eu', 321, 208], ['voucher-us', 816, 352], ['voucher', 794, 374], ['post', 1080, 1350], ['square', 1080, 1080], ['story', 1080, 1920], ['wide', 1920, 1080]]
export const sizeName = ({ width, height }) => SIZES.find(([, w, h]) => Math.abs(w - width) < 3 && Math.abs(h - height) < 3)?.[0] ?? null
const LIKE = { a5: 'booklet', a6: '5x7', a3: 'poster' } // near enough in shape to be laid out by the same arrangements

/** page: the design's. → { size, page } the size as the template takes it, or null when it is not laid out for it. */
export function sizeFor(template, page) {
  const name = sizeName(page), px = /px$/.test(page.said ?? '') || ['post', 'square', 'story', 'wide'].includes(name)
  if (name && template.sizes.includes(name)) return name
  if (LIKE[name] && template.sizes.includes(LIKE[name])) return own(page, px)
  // a size of their own: the shape nearest to one it knows, within a tenth
  const ratio = page.width / page.height, near = SIZES.filter(([id]) => template.sizes.includes(id)).find(([id, w, h]) => ['post', 'square', 'story', 'wide'].includes(id) === px && Math.abs(ratio / (w / h) - 1) < 0.1)
  return near ? own(page, px) : null
}
function own({ width, height, said = '' }, px) {
  const unit = px ? 'px' : /mm|^a\d/i.test(said) ? 'mm' : 'in', per = { px: 1, in: 96, mm: 96 / 25.4 }[unit], r = (n) => Math.round((n / per) * 100) / 100
  return { width, height, unit, w: r(width), h: r(height) }
}

// a page of lanterns or neon is for something in the evening
const BY_DAY = /\b(?:[6-9]|1[01])(?:[:.]\d\d)? ?(?:am|a\.m)\b|\b(?:morning|breakfast|brunch|noon|lunch|picnic|por la manana|de la manana|desayuno|almuerzo|pela manha|da manha|almoco|matin|petit-dejeuner|midi|vormittags?|fruhstuck|mittags?)\b/, AT_NIGHT = /\b(?:evening|night|tonight|gala|midnight|dinner|concert|dj|disco|noche|cena|noite|jantar|soir|soiree|nuit|abend\w*|nacht)\b/, NIGHTLY = new Set(['evening', 'night'])
const LATE = /\b(?:[5-9]|1[01])(?:[:.][0-5]\d)? ?(?:pm|p\.m)|\b(?:1[7-9]|2[0-3])[:.h][0-5]\d\b|\b(?:dance|prom|ball|musical|play|show|music|band|bands|jazz|singing|open mic|karaoke|trivia|quiz|movie|film|part(?:y|ies)|celebration|festival|lanterns?|stars|poetry|reunion|baile|bal|fiesta|musica|pelicula|cine|festa|filme|fete|musique|fest|musik|party)\b/
// hills and a barn are for something outside, a shop's window for something that is sold or opened
const INSIDE = /\b(?:concert|choir|recital|office|gala|theat(?:er|re)|play|lecture|reading|quiz|trivia|exhibition|workshop|lessons?|classes|computers?|phones|room \d+|(?:community|senior|youth) center|bookbinding|pottery|seminar|webinar|dinner|clases|aulas|cours|kurs|taller|atelier|reliure|concierto|coro|oficina|coral|escritorio|chorale|bureau|konzert|chor|buro)\b/, SOLD = /\b(?:sales?|shop|store|market|opening|opens|bakery|cafe|coffee|restaurant|boutique|salon|hiring|offer|off|discount|deals?|closed|florist|bar|pub|gifts?|sell\w*|buy|venta|tienda|mercado|loja|venda|feira|marche|boutique|magasin|laden|markt|verkauf|flohmarkt)\b/
const SAD = /sad|festive only|mourning|funeral/i, LOUD = new Set(['party', 'loud', 'festive', 'candy', 'joke', 'neon', 'funny'])
const OUTSIDE = /\b(?:outdoors?|outside|open air|park|garden|field|farm|beach|lawn|al aire libre|ao ar livre|plein air|im freien)\b/
/**
 * → the templates a design may have, the likeliest first, six at most: [{ …facts, scenes: the ones allowed, first: the scene for it }].
 * turn: a number that changes with the slate, so two churches do not get the same page. used: ids they have seen already, last.
 */
export function offer(templates, { family, kind, design, turn = 0, used = [], photo = false, most = 6 }) {
  const words = plain(`${design.words}\n${design.known ?? ''}`), quiet = quietAsk(design), group = groupIn(words), subject = tokens(design.words), light = BY_DAY.test(words) && !AT_NIGHT.test(words)
  const kept = templates.filter((one) => one.family === family && (one.kinds.includes(kind.id) || one.kinds.length === 0 || !templates.some((other) => other.family === family && other.kinds.includes(kind.id)))
    && sizeFor(one, design.page) && (!Object.keys(one.scenes ?? {}).length || scenesFor(one, design).length) && !unfit(one, { words, family, design }) && !(quiet && (SAD.test(one.not ?? '') || one.tags.some((tag) => LOUD.has(tag)))) && !(one.needs.includes('photo') && !photo))
  // (what they asked for by its name comes before what would fit as well, as long as anything of ours has it)
  const manner = MANNER.filter(([said, , most = Infinity]) => said.test(words) && (words.match(/\d+/g) ?? []).length <= most && !new RegExp(`\\b(?:not|no|nothing) (?:too |so )?(?:${said.source})`).test(words)).map(([, own]) => own), thing = askedThing(design)
  const nearest = [(one) => manner.some((own) => own.test(one.id)), (one) => thing && SHOWS_IT.has(one.id)].reduce((all, own) => { const some = all.filter(own); return some.length ? some : all }, kept)
  // (nothing of ours surely shows it: a page that needs no drawing first)
  const { sure } = matchOf(design), drawn = sure >= SURE ? 0.8 : sure >= LIKELY ? 0 : -4
  const rows = nearest.flatMap((one, i) => {
    const scenes = scenesFor(one, design), named = Object.keys(one.scenes ?? {}).length
    if (named && !scenes.length) return []
    // (a photo's place with no photo and no drawing is an empty box, but where it waits for the photo of their own dog)
    const needy = NEEDS_ONE.has(one.id), bare = needy || (one.id === 'event/photo-notice' && !photo && !aboutOne(design))
    const said = plain(`${one.is} ${one.good} ${one.tags.join(' ')}`), against = plain(one.not ?? '')
    const k = (scenes[0]?.called ? 3 : 0) + (group && has(said, group) ? 1.5 : 0) + subject.filter((word) => has(said, word)).length * 0.7 - (subject.some((word) => has(against, word)) ? 1.6 : 0)
      - (family === 'event' && !SOLD.test(words) && one.tags.includes('shop') ? 2.5 : 0) - (light && (family === 'event' || family === 'post') && one.tags.some((tag) => NIGHTLY.has(tag)) ? 5 : 0) - (group && has(against, group) ? 4 : 0) - (used.includes(one.id) ? 20 : 0) + (one.kinds.includes(kind.id) ? 1 : 0) + (((i * 7 + turn * 5) % 11) / 11) * 0.9 + (needy || (bare && drawn < 0) ? drawn : 0)
    return [{ ...one, scenes: Object.fromEntries(scenes.map(({ name }) => [name, one.scenes[name]])), first: scenes[0]?.name ?? null, called: scenes[0]?.called ?? false, season: scenes[0]?.season ?? false, bare, k }]
  })
  // (a cover on bees begins with one that has the bee on it)
  const shows = family === 'cover' && namedThing(design, kind) ? rows.filter(({ id }) => COVERS_IT.has(id)) : []
  for (const row of shows) row.wanted = true
  rows.sort((a, b) => b.k - a.k)
  // (what they want a picture of is still to be drawn: half of the pages show it, and half are there for when it comes to nothing)
  const asked = askedPicture(design)
  if (asked && !asked.thing) { const half = Math.ceil(most / 2), show = rows.filter(({ id }) => SHOWS_IT.has(id)), other = rows.filter(({ id, bare }) => !SHOWS_IT.has(id) && !bare); return [...show.slice(0, half), ...other.slice(0, most - Math.min(half, show.length))] }
  return rows.slice(0, most)
}
/** What no order of anybody's puts right: hills for a concert in a hall, a birthday table for a baptism. */
function unfit({ id, tags, scenes }, { words, family, design }) {
  // (half of it is the picture: its facts stay small)
  if (id === 'event/photo-notice' && wantsBig(design)) return true
  // (a yard is no shop, and a shop's window no yard)
  if (family === 'event' && tags.includes('shop') && /\b(?:yard|garage|rummage|tag|estate|moving) sale\b/.test(words)) return true
  // (a workshop is no shop, and lanterns are for something that says it is in the evening, or is a feast)
  if (family === 'event' && tags.includes('shop') && !SOLD.test(words)) return true
  if (family === 'event' && tags.includes('evening') && !AT_NIGHT.test(words) && !LATE.test(words)) return true
  if (family === 'event') return tags.includes('outdoor') && INSIDE.test(words) && !OUTSIDE.test(words)
  // (no champagne at the party of a six-year-old)
  if (id === 'invite/deco' && CHILD.test(words)) return true
  if (CALM.test(words) && tags.some((tag) => LOUD.has(tag))) return true
  if (family !== 'invite') return false
  // (two names under white flowers are a wedding, whatever is written below)
  if (HOME.test(words)) return tags.includes('children') || (tags.includes('formal') && tags.includes('natural'))
  if (BLESSED.test(words)) return tags.includes('children') || tags.includes('loud')
  // (flowers for the team at the beach only where their words call for the beach)
  return AT_WORK.test(words) && (tags.includes('children') || (tags.includes('evening') && !DRESSED.test(words)) || (['tender', 'baby'].some((tag) => tags.includes(tag)) && !scenesFor({ id, scenes }, design)[0]?.called))
}
const CHILD = /\b(?:[1-9]|1[0-2])(?:st|nd|rd|th) (?:birthday|bday)|\b(?:turn(?:s|ing)?|is) (?:[1-9]|1[0-2])\b(?! ?(?:am|pm|:|p\.|a\.))|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) birthday|\b(?:unicorns?|dinosaurs?|princess\w*|superhero\w*|bouncy|pinata|unicornios?|dinosaurios?|princesas?|einhorn|licornes?)\b|\b(?:[1-9]|1[0-2]) (?:anos|ans|jahre)\b/
const SMALL = new Set('the and for our your with from that this make need want please flyer poster card post menu page day'.split(' '))
const tokens = (text) => [...new Set(plain(text).match(/\p{L}{4,}/gu) ?? [])].filter((word) => !SMALL.has(word))

/** The agent's three, where they are among what was offered, then the rest in code's order: [{ template, scene }]. drawn: whether a drawing of ours surely shows what it is about. */
export function orderOf(offered, choices, drawn = true) {
  const out = []
  for (const { template, scene } of choices ?? []) {
    const one = offered.find(({ id, name }) => id === template || plain(name) === plain(template) || id.split('/')[1] === template)
    // (a scene their own words call for stands, whatever the agent names)
    // (and the tools of a trade only where their words call for them: nobody's word else puts a globe over a riding school)
    if (one && !out.some((other) => other.template === one)) out.push({ template: one, scene: !one.called && one.scenes[scene] && !one.scenes.plain ? scene : one.first })
  }
  for (const one of offered) if (!out.some((other) => other.template === one)) out.push({ template: one, scene: one.first })
  if (!drawn) out.sort((a, b) => Boolean(a.template.bare) - Boolean(b.template.bare))
  // (a story has its picture on a printed book, anything else larger)
  const large = out.findIndex(({ template }) => template.wanted && template.id === 'cover/photo-side'), at = large >= 0 && !out.some(({ template, scene }) => template.id === 'cover/book' && template.called && scene === template.first) ? large : out.findIndex(({ template }) => template.wanted)
  if (at > 0) out.unshift(...out.splice(at, 1))
  return out
}

/**
 * The laid out pages, the best first. What the agent chose first weighs most; a page that asks for much, leaves a large field empty or shows
 * nothing of what it is about goes behind one that does not. built: { facts, content, sheets: [{ sheet, field }] }
 */
export function rankOf(ready) {
  return ready.map((row, i) => {
    const { facts, content, sheets } = row.built, words = sheets.flatMap(({ sheet }) => sheet.notes.filter((note) => note.words)), open = new Set(words.filter(({ sample }) => sample).map(({ text }) => text)).size
    const field = Math.max(0, ...sheets.map(({ field }) => (field ? field.w * field.h : 0)))
    return { row, cost: i * 0.55 + open * 0.3 + Math.max(0, field - 0.1) * 9 + (facts.picks === 'thing' && !content.thing ? 1.2 : 0) + (facts.wanted ? -2 : 0) + apart(row.built, content.thing) }
  }).sort((a, b) => a.cost - b.cost).map(({ row }) => row)
}
/** Which of its themes a template without scenes wears for this request: always the same for the same words, another for others. The first of them where nothing calls for more. */
export function themeFor(template, design) {
  // (a dark page only where it is the template's own first look)
  const names = (Array.isArray(template.themes) ? template.themes : Object.keys(template.themes ?? {})).filter((name, i) => !i || !/^(?:night|club)$/.test(name))
  if (Object.keys(template.scenes ?? {}).length || names.length < 2 || !VARIED.has(template.family)) return null
  let sum = 7
  for (const letter of plain(design.turns?.[0] ?? design.words)) sum = (sum * 31 + letter.codePointAt(0)) % 100_003
  return names[sum % names.length]
}
const VARIED = new Set(['event', 'post', 'invite'])

const shines = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r > 170 && g / r > 0.68 && b / r < 0.6 }
/**
 * A theme in their colors, or null when they named none: the strongest is the page's main color, a light one its paper. The background
 * they asked for is the paper, whatever its color, and what stands on a dark one is light; dark: a dark one of the template's own
 * (darkened). lum: color.mjs luminance. ground: false, without the background, for a template that cannot have it.
 */
const gray = (hex) => { const all = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...all) - Math.min(...all) < 12 }
const INK_ONLY = /\b(?:print\w*|copi\w+|copy|photocop\w*|copier)\b[^.!?\n]{0,40}\b(?:black (?:and|&|n) white|b ?[&/] ?w|bw|grayscale|greyscale)\b|\b(?:in|only|just|all) (?:black (?:and|&) white|b&w|grayscale|greyscale)\b(?! (?:photo|picture|film|movie|cat|dog|ball|cookie))|\b(?:solo|imprim\w*)\b[^.!?\n]{0,24}\bblanco y negro\b|\bpreto e branco\b|\bnoir et blanc\b|\bschwarz ?wei(?:ss|ß)\b/
export function themeOf(design, lum, { ground: may = true } = {}) {
  const named = design.colors.map(({ hex }) => hex), ground = may ? groundAsked(design) : null
  if (ground) {
    const paper = (ground.exact ? ground.hex : deepened(ground.hex, lum)) ?? named.find((hex) => lum(hex) < 0.2) ?? null, others = named.filter((hex) => hex !== paper && hex !== ground.hex), night = !paper || lum(paper) < 0.2
    const main = night ? others.find((hex) => lum(hex) > 0.3) ?? (paper ? '#f0e6d0' : null) : others.find((hex) => lum(hex) < 0.3), accent = others.find((hex) => hex !== main)
    return { ...(paper ? { paper } : { dark: true }), ...(main && { main }), ...(accent && { accent }) }
  }
  // ("we can only print in black": then no color of ours is on it)
  if ((INK_ONLY.test(plain(`${design.words}\n${design.told ?? ''}`)) && !named.some((hex) => !gray(hex))) || (named.length > 1 && named.every(gray))) return { main: '#1c1c1c', accent: '#4a4a4a', sun: '#c4c4c4', paper: '#ffffff' }
  if (!named.length) return null
  // (gold and yellow by themselves are what shines on a page, never its dark: made dark they are mud)
  if (named.length === 1 && shines(named[0])) return { main: '#3d3423', accent: named[0], sun: named[0] }
  const by = [...named].sort((a, b) => lum(a) - lum(b)), dark = by.filter((hex) => lum(hex) < 0.45), light = by.filter((hex) => lum(hex) > 0.75), mid = by.filter((hex) => !dark.includes(hex) && !light.includes(hex))
  const main = dark[0] ?? mid[0], accent = named.find((hex) => hex !== main && !light.includes(hex))
  return { ...(main && { main }), ...(accent && { accent }), ...(mid.length > 1 && { sun: mid.at(-1) }), ...(light[0] && { paper: light[0] }) }
}
/** "Blue" for a whole page is a blue that words can be read on: a middle one is made deeper. */
function deepened(hex, lum) {
  let out = hex
  for (let k = 0; hex && lum(hex) < 0.2 && k < 20 && lum(out) > 0.08; k += 1) out = mix(out, '#000000', 0.08)
  return out
}
/** "With a dark background", on a template in these colors: its own dark ones where it has them, else its main color made dark. */
export function darkened(base, { dark, ...theirs }, lum) {
  if (!dark || lum(base.paper) < 0.2) return { ...(dark && base), ...theirs }
  let paper = base.main
  for (let k = 0; k < 20 && lum(paper) > 0.03; k += 1) paper = mix(paper, '#000000', 0.12)
  return { paper, main: '#f0e6d0', ...theirs }
}
