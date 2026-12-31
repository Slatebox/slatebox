// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What somebody writes about allergies and safety: "no nuts in anything", "contains eggs", "gluten free", "vegan", "halal", "not for
// children", "18+", "in an emergency call 911". It is a fact wherever it stands, also behind a wish about the look ("The letters should be
// big, no nuts in anything"): it is on the page, or the reply names it. In the five languages, and by meaning and not by word, so that
// "nut-free" says "no nuts" and "contains nuts" does not.
//
//   safetyIn(text)              [{ key, is, own, from, to }]: what is said (nuts, eggs, vegan, age:18, call:911), how (no, may, has, holds,
//                               allergy, named), whether they say it of themselves alone, and where
//   safetyLeftOut(pieces, said) what of it is nowhere on these pieces, in their own words
//   withSafety(left, pieces, said, held)  what is named as left out with those first, each once
//   safetyMadeUp(text, said)    what a text of a page claims of it that they never wrote, or null
//   besideClaims(text, said)    a text without the claims they did write, for what else is held against their words
//   safetyDoubt(pieces, said, lang)  the one sentence for the reply when a claim on the page may be of themselves alone, or '': "no nuts in my
//                               own copy, please" and a page that says "Nut-free"
//
// Pure.

// (one letter for one letter, so that every place stays where it is in their words)
const fold = (text) => [...text].map((one) => (one.length > 1 ? '  ' : /[’‘`´]/.test(one) ? "'" : one.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()[0] ?? ' ')).join('')
const FOODS = {
  peanuts: 'peanuts?|cacahuetes?|cacahuates?|mani|amendoi(?:m|ns)|arachides?|erdn(?:uss|usse|ussen)',
  nuts: '(?:tree[- ])?nuts?|nuez|nueces|frutos secos|noz|nozes|castanhas?|noix|fruits a coque|(?:schalen)?n(?:uss|usse|ussen)|schalenfruchte',
  almonds: 'almonds?|almendras?|amendoas?|amandes?|mandeln?', walnuts: 'walnuts?|walnusse?n?', cashews: 'cashews?|anacardos?|caju|cajou|cashewkerne?n?',
  hazelnuts: 'hazelnuts?|avellanas?|avelas?|noisettes?|haselnusse?n?', pistachios: 'pistachios?|pistachos?|pistaches?|pistazien?', pecans: 'pecans?|pacanas?',
  gluten: 'gluten', wheat: 'wheat|trigo|ble|weizen', milk: 'dairy|milk|lactose|lacteos?|leche|lactosa|leite|laticinios?|lait|laitiers?|laktose|milch|milchprodukten?', eggs: 'eggs?|huevos?|ovos?|oeufs?|œufs?|eier|eiern|ei',
  shellfish: 'shellfish|mariscos?|crustaceans?|crustaceos?|crustaces?|fruits de mer|frutos do mar|meeresfruchten?|schalentieren?|krebstieren?|shrimps?|prawns?|camarones|camaron|gambas?|camarao|camaroes|crevettes?|garnelen?|crabs?|lobsters?',
  fish: 'fish|pescado|peixe|poisson|fisch', soy: 'soy(?! (?:alerg|vegan|vegetar|cel|intol|el |la |un))|soya|soja', sesame: 'sesame|sesamo|ajonjoli|gergelim|sesam', mustard: 'mustard|mostaza|mostarda|moutarde|senf', celery: 'celery|apio|aipo|celeri|sellerie', sulfites: 'sul(?:f|ph)it\\p{L}*', lupin: 'lupins?|altramuz|altramuces|tremoco|lupinen?',
}
const DIETS = { vegan: 'vegan\\p{L}*|vegetalien\\p{L}*', vegetarian: 'vegetari\\p{L}*|veggie', plants: 'plant[- ]based', halal: 'halal', kosher: 'kosher|koscher\\p{L}*|cas?cher|casher' }
const FREE = '(?:-?free|[- ]?frei(?:e[nmrs]?)?|(?<!s) free(?! (?:of|for|with|on|when|to|entry|entrance|admission|parking|delivery|samples?|today)(?!\\p{L})))'
// ("glutenhaltig", "Nussallergie")
const HOLDING = '-?(?:haltig\\p{L}*|allergi\\p{L}*)'
const TOKENS = {
  stop: '[.!?…](?=\\s|$)|[;\\n]',
  may: "(?:may|might|could|can) (?:also |still )?(?:contain|have)|traces?(?: of| de| d')?|pued(?:e|en) (?:contener|tener|llevar)|trazas?(?: de)?|pod(?:e|em) (?:conter|ter)|tracos?(?: de)?|peu(?:t|vent) contenir|(?:kann|konnen)(?= (?:\\S+ ){0,6}enthalten)|spuren(?: von)?",
  none: "(?:do(?:es)?|did|will|must|should|can) ?(?:not|n't) (?:contain|have|include|use)|(?:doesnt|dont) (?:contain|have|use)|contains? (?:no|zero|neither)|no longer contains?|not? (?:made with|contain\\p{L}*)|no (?:contienen?|contiene|lleva[n]?|tiene[n]?)|nao (?:contem|leva[m]?|tem)|ne contien\\p{L}* (?:pas|ni|aucun\\p{L}*)|enthalt(?:en)? (?:kein\\p{L}*|nicht)|free (?:of|from)|libres? de|livres? de|isent[oa]s? de|exempt\\p{L}* de|frei von|with(?:out| no| zero)|no|none|zero|never|not|nor|sin|sem|sans|ohne|kein\\p{L}*|pas (?:de|d')|aucun\\p{L}*|nao|non(?=[- ]?(?:dairy|gluten|nuts?|milk|egg)(?!\\p{L}))",
  has: "contains?|containing|contienen?|contiene|contem|contendo|contien(?:t|nent)|contenant|enthalt(?:en)?|made with|hech[oa]s? con|feit[oa]s? com|faite?s? avec|allergens?|alergenos?|allergenes?",
  holds: "ha(?:s|ve)|there(?:'s| is| are)|with|tienen?|lleva[n]?|con|tem|com|ont|avec|hat|haben|mit",
  past: 'except(?: for)?|excepto|salvo|exceto|menos|sauf|hormis|ausser|bis auf', but: 'but|pero|mas|mais|aber|sondern',
  allergy: 'allerg\\p{L}*|alerg\\p{L}*|intoleran\\p{L}*|unvertraglich\\p{L}*|(?:o?c|z)o?eliac\\p{L}*|celiaqu\\p{L}*|zoliakie|epi-?pens?|anaphyla\\p{L}*',
  diet: Object.values(DIETS).join('|'), food: `(?:${Object.values(FOODS).join('|')})(?:${FREE}|${HOLDING})?`,
  join: "and|or|y|o|u|e|ou|et|und|oder|any|added|raw|tree|de|del|des|d'|do|da|any kind of",
  mark: '[,:()&/]', word: "[\\p{L}\\p{N}][\\p{L}\\p{N}']*",
}
const EACH = new RegExp(Object.entries(TOKENS).map(([name, says]) => (/^(?:stop|mark)$/.test(name) ? `(?<${name}>${says})` : `(?<${name}>(?<![\\p{L}\\p{N}])(?:${says})(?![\\p{L}\\p{N}]))`)).join('|'), 'gu')
const keyOf = (all, word) => Object.entries(all).find(([, says]) => new RegExp(`^(?:${says})(?:${FREE}|${HOLDING})?$`, 'u').test(word))?.[0]
// ("nuts: none", "nuts are not allowed", "nueces prohibidas")
const NONE_AFTER = /^(?: (?:is|are|son|estan|sao|estao|sont|sind))?(?:\s*[:–—-]\s*|\s+|(?=n't))(?:none|no(?=\s*(?:$|[.,;!\n]))|nein|nao(?=\s*(?:$|[.,;!\n]))|n(?:o|')t (?:be )?(?:allowed|permitted|welcome|used|included)|prohibited|forbidden|banned|prohibid\p{L}*|proibid\p{L}*|interdit\p{L}*|verboten|nicht (?:erlaubt|enthalten))/u

// ("kids under five eat free")
const COUNTED = Object.fromEntries(Object.entries({
  1: 'one', 2: 'two|dos|dois|deux|zwei', 3: 'three|tres|trois|drei', 4: 'four|cuatro|quatro|quatre|vier', 5: 'five|cinco|cinq|funf', 6: 'six|seis|sechs', 7: 'seven|siete|sete|sept|sieben', 8: 'eight|ocho|oito|huit|acht', 9: 'nine|nueve|nove|neuf|neun', 10: 'ten|diez|dez|dix|zehn',
  11: 'eleven|once|onze|elf', 12: 'twelve|doce|doze|douze|zwolf', 13: 'thirteen|trece|treze|treize|dreizehn', 14: 'fourteen|catorce|catorze|quatorze|vierzehn', 16: 'sixteen|dieciseis|dezesseis|seize|sechzehn', 18: 'eighteen|dieciocho|dezoito|dix-huit|achtzehn', 21: 'twenty-one|veintiuno|vinte e um|vingt et un|einundzwanzig',
}).flatMap(([number, words]) => words.split('|').map((word) => [word, Number(number)])))
const N = `(\\d{1,2}|(?<!\\p{L})(?:${Object.keys(COUNTED).sort((a, b) => b.length - a.length).join('|')})(?!\\p{L}))`, YEARS = '(?:\\s?(?:years?|yrs?|yo|anos?|ans|jahren?)(?: olds?| old| of age| de idade| de edad)?)?', BOUND = '(?:up|over|older|above|under|younger|below|plus|mas|mayores|menores|mais|maiores|moins|alter|junger|daruber|darunter)'
// ("ages 5-12" tells whom it is for, and its numbers are looked after as any other: guard.mjs leftOut)
const AGES = [
  `(?<![\\d$€£.,:/-])(1[2-9]|21)${YEARS}\\s?\\+(?!\\s?\\d)`, `(?<!\\p{L})(?:ages?|aged|edad(?:es)?|idades?|alter) ${N}(?!\\d| ?(?:[-–—]|to|a|bis|à) ?\\d)`, `(?<![\\d$€£.,:/-])${N}${YEARS} (?:and|or|&|y|o|e|ou|et|und|oder) ${BOUND}(?!\\p{L})`,
  `(?<!\\p{L})(?:over|under|above|below|at least|must be) ${N}(?:s(?!\\p{L})|(?:'s)?(?=\\s*(?:$|[.,;:!?)\\n]))| (?:(?:years?|yrs?) (?:old|of age)|yo|only|welcome|free|eat|must|not|need|needs|allowed|are|can|cannot|with an adult))`,
  `(?<!\\p{L})(?:mayores|menores|maiores) de (?:los )?${N}(?!\\d)`, `(?<!\\p{L})(?:a partir de|desde)(?: los| les| os)? ${N} (?:anos?|ans)`, `(?<!\\p{L})(?:plus|moins|des) (?:de )?${N} ans`, `(?<!\\p{L})(?:ab|unter|uber|mindestens) ${N} jahren?`,
].map((says) => new RegExp(says, 'gu'))
const YOUNG = '(?:(?:small|young|little|kleine|pequenos|jeunes) )?(?:kids|children|toddlers|babies|infants|minors|ninos|ninas|menores|bebes|criancas|enfants|mineurs|petits|kinder|kleinkinder|babys)'
const NOT_KIDS = new RegExp(`(?<!\\p{L})(?:not (?:\\p{L}+ )?for ${YOUNG}|no ${YOUNG}|(?:keep|store) (?:it |them |this )?(?:away from|out of (?:the )?reach of) ${YOUNG}|(?:no|nao) (?:\\p{L}+ ){0,2}para (?:los |las |as )?${YOUNG}|(?:pas|deconseille\\p{L}*|interdit\\p{L}*) (?:\\p{L}+ )?(?:pour|aux) (?:les )?${YOUNG}|nicht (?:\\p{L}+ )?fur ${YOUNG}|(?:fuera del|fora do) alcance|hors de (?:la )?portee|reichweite von ${YOUNG}|(?:adults?|grown-?ups) only|(?:solo|so|somente|apenas|seulement|uniquement|nur) (?:para |pour |fur )?(?:les )?(?:adultos?|adultes?|erwachsene)|reserve aux adultes)(?!\\p{L})`, 'gu')
const URGENT = /(?<!\p{L})(?:emergenc\p{L}*|emergencia\p{L}*|urgen\p{L}*|notfall\p{L}*|notruf\p{L}*|poison\p{L}*|call|dial|llam\p{L}*|marque|marca|ligue|disque|appel\p{L}*|composez|ruf\p{L}*|wahl\p{L}*)(?!\p{L})/u, URGENT_NUMBER = /(?<![\d$€£.,:/-])(911|999|112|110|190|192|193)(?![\d%€]|[.,:/-]\d| (?:pages|people|guests|\p{L}+ (?:street|road|avenue)))/gu
// Said of themselves alone: "no nuts please in my own copy", "I'm vegan", "one for me without nuts". A word about a thing of theirs is none, whatever
// stands beside it: "Mach für mich einen Flyer für mein veganes Café" and "I'm allergic to nuts so my bakery is nut free" tell what the page is about.
const OWN = '(?:my|our|the|mi|mis|nuestr[ao]s?|el|la|meus?|minhas?|noss[ao]s?|o|mon|ma|mes|notre|nos|le|mein(?:e[mnrs]?)?|unser(?:e[mnrs]?)?|de[rmn]|die|das|an?|un|una|uma?|une|ein(?:e[mnrs]?)?)'
const PORTION = '(?:(?:own|propi[ao]|propri[ao]|propre|eigene[mnrs]?) )?(?:copy|portion|piece|plate|slice|share|order|meal|serving|box|bag|copia|porcion|plato|parte|pedazo|racion|ejemplar|caja|bolsa|porcao|fatia|caixa|prato|exemplar|pedaco|part|boite|assiette|exemplaire|morceau|teller|stuck|kopie|anteil|one)(?!\\p{L})'
const NO_THING = '(?:and|or|but|so|who|that|since|because|myself|too|also|please|now|for|with|without|make|need|want|y|o|pero|por|para|con|e|ou|mas|et|mais|pour|avec|und|oder|aber|bitte|fur|mit|ohne|is|are|es|son|sao|est|sont|ist|sind|should|must|has|have|can|will|deve|debe|doit|soll|muss)(?!\\p{L})'
const ARE = '(?:is|are|be|e|es|son|sao|est|sont|ist|sind)'
const OF_ME = new RegExp(`(?<!\\p{L})(?:(?:mine|my own)(?!\\p{L})|(?:my|mi|minha|meu|ma|mon|mein(?:e[mnrs]?)?) ${PORTION}(?! (?!${NO_THING}|no|not|sin|sem|sans|kein|tiene|tem)\\p{L})|i(?:'m| am|m) (?:(?!\\p{L}+ing )\\p{L}+ ){0,2}(?:allerg|intoleran|celiac|coeliac|vegan|vegetarian|halal|kosher)|i (?:can(?:'t| ?not)|do(?:n't| not)|dont|cant) eat`
  + '|soy (?:alergic|vegan|vegetarian|celiac|intoleran)|no (?:puedo )?com(?:o|er)(?!\\p{L})|sou (?:alergic|vegan|vegetarian|celiac|intoleran)|nao (?:posso )?com(?:o|er)(?!\\p{L})'
  + '|je suis (?:allergique|vegan|vegetari|vegetalien|coeliaque|intoleran)|je ne (?:mange|peux)|ich bin (?:\\p{L}+ )?(?:allergi|vegan|vegetari|intoleran)|ich (?:esse|vertrage|darf))', 'u')
const ME = '(?:for me|(?:para|pra) mim|pour moi|fur mich|(?:para|en) mi(?=\\s*(?:$|[.,;!?\\n])| (?:sin|con|no|por favor)(?!\\p{L})))(?!\\p{L})'
const FOR_ME = new RegExp(`(?<!\\p{L})${ME}`, 'u'), ONE_FOR_ME = new RegExp(`(?<!\\p{L})(?:one|some|something|uno|um|un|eins|etwas|algo|quelque chose|(?:one|a|an|un|una|um|uma|une|ein|eine) (?:\\p{L}+ )?\\p{L}+) ${ME}`, 'u')
// (what they order from us: "a flyer for me" is no slice of the cake)
const PAGE = '(?:flyers?|flugblatt|plakat|posters?|einladung|speisekarte|karte|schild|aushang|post|cartaz|panfleto|convite|cardapio|menus?|cartao|affiche|invitation|carte|prospectus|cartel|folleto|invitacion|tarjeta|carta|signs?|cards?|page|design|label|logo|sticker)'
const PAGE_FOR_ME = new RegExp(`(?<!\\p{L})${PAGE} ${ME}`, 'u'), ORDERS = new RegExp(`(?<!\\p{L})(?:${PAGE}|make|create|design|need|mach\\p{L}*|erstell\\p{L}*|gestalt\\p{L}*|brauch\\p{L}*|haz\\p{L}*|crea|cria|crie|disena|necesito|preciso|faz|faca|fais|cree)(?!\\p{L})`, 'u')
const A_THING = new RegExp(`(?<!\\p{L})${OWN} (?!${PORTION}(?! (?!${NO_THING})\\p{L}))(?:(?!${NO_THING}|(?:me|mim|moi|mich|i)(?!\\p{L}))\\p{L}+ ){1,4}(?:${ARE} (?:all |completely |100% )?)?$`, 'u'), BEFORE_IT = new RegExp(`(?<!\\p{L})${OWN} (?:\\p{L}+ )?$`, 'u'), ITS_NAME = new RegExp(`^ (?!${NO_THING}|${PORTION})\\p{L}{2,}`, 'u')
/** Whether what is said at this place of a piece is of themselves alone. diet: a word like "vegan", which a thing can be. */
function ofThemselves(piece, from, to, diet) {
  const before = piece.slice(0, from), after = piece.slice(to)
  // ("no nuts for me", "for me without nuts", "for me halal please"; "for me vegan cakes" are cakes)
  if (new RegExp(`^ (?:please )?${ME}`, 'u').test(after) && !(BEFORE_IT.test(before) || A_THING.test(before))) return true
  if (new RegExp(`(?<!\\p{L})${ME} (?:please |bitte )?$`, 'u').test(before) && !PAGE_FOR_ME.test(before) && !(diet && ITS_NAME.test(after))) return true
  // ("I am a strict vegan")
  if (diet && /(?<!\p{L})(?:(?:i(?:'m| am|m)|ich bin) (?:(?!\p{L}+ing )\p{L}+ ){0,2}|(?:soy|sou|je suis) (?:(?:muy|tambien|muito|aussi|tres|strictement) )?)$/u.test(before) && !ITS_NAME.test(after)) return true
  // ("our vegan bakery", "I am a vegan baker"; "my cafe is vegan", "mi panadería sin gluten")
  if ((BEFORE_IT.test(before) && ITS_NAME.test(after)) || A_THING.test(before)) return false
  // ("ich bin vegane Bäckerin")
  if (diet && /(?<!\p{L})ich bin (?:\p{L}+ )?$/u.test(before) && /e[rn]?$/.test(piece.slice(from, to)) && ITS_NAME.test(after)) return false
  if (OF_ME.test(piece)) return true
  return FOR_ME.test(piece) && ((ONE_FOR_ME.test(piece) && !PAGE_FOR_ME.test(piece)) || !ORDERS.test(piece))
}

const reading = new Map()
/** Everything about allergies and safety in a text: [{ key, is, own, from, to }], in its order. */
export const safetyIn = (text) => mentions(text).filter(({ is }) => is)
/** The same with the things that are only there to eat (is null): "walnut cake". */
function mentions(text) {
  const words = String(text ?? '').normalize('NFC')
  if (reading.has(words)) return reading.get(words)
  const read = fold(words), out = []
  let state = null, since = 0, got = false, gap = 0, sentence = []
  const end = () => {
    // ("peanut allergy in class": it is about the peanuts)
    const allergic = sentence.some(({ key }) => key === 'allergy'), foods = sentence.filter(({ key }) => key in FOODS)
    if (allergic) for (const one of foods) one.is ??= 'allergy'
    out.push(...sentence.filter(({ key }) => key !== 'allergy' || !foods.length))
    sentence = []; state = null
  }
  const says = (is, at) => { state = is; since = at; got = false; gap = 0 }
  for (const match of read.matchAll(EACH)) {
    const [word] = match, at = match.index, to = at + word.length, { stop, may, none, has, holds, past, but, allergy, diet, food, join, mark } = match.groups
    // ("Contains" on one line and "nuts" on the next are one sentence)
    if (word === '\n' && !got && /^(?:no|may|has)$/.test(state)) continue
    if (stop !== undefined) end()
    // ("contains: no nuts" and "no nuts, may contain milk": the last word before a thing tells)
    else if (may !== undefined) says('may', at)
    else if (none !== undefined) says('no', at)
    else if (has !== undefined) says('has', at)
    else if (holds !== undefined) says('holds', at)
    else if (past !== undefined) says(state === 'no' ? 'holds' : state ? 'no' : null, at)
    else if (but !== undefined) state = null
    else if (allergy !== undefined) { sentence.push({ key: 'allergy', is: 'named', from: at, to }); got = true; gap = 0 }
    else if (diet !== undefined) { sentence.push({ key: keyOf(DIETS, word), is: state === 'no' && !got ? 'no' : 'has', from: state === 'no' ? since : at, to, diet: true }); got = Boolean(state); gap = 0 }
    else if (food !== undefined) {
      const key = keyOf(FOODS, word), after = NONE_AFTER.exec(read.slice(to)), free = new RegExp(`${FREE}$`, 'u').test(word), is = free || after ? 'no' : /haltig\p{L}*$/u.test(word) ? 'has' : /allergi\p{L}*$/u.test(word) ? 'allergy' : state ?? (key === 'gluten' || /^lactos|^laktos/.test(word) ? 'named' : null)
      // (an egg or a glass of milk that is on sale is no word about allergies, unless the sentence is about them)
      sentence.push({ key, is, from: state && !free && !after ? since : at, to: to + (after?.[0].length ?? 0) })
      if (free) state = null
      else { got = true; gap = 0 }
    } else if (join !== undefined) continue
    else if (mark !== undefined) { if (word !== ':' && !got) state = null } else { gap += 1; if (gap > (got ? 1 : /^(?:no|holds)$/.test(state) ? 2 : 4)) state = null }
  }
  end()
  for (const says_ of AGES) for (const match of read.matchAll(says_)) { const age = COUNTED[match[1]] ?? Number(match[1]); if (age && !out.some(({ key, from, to }) => key === `age:${age}` && from < match.index + match[0].length && match.index < to)) out.push({ key: `age:${age}`, is: 'has', from: match.index, to: match.index + match[0].length }) }
  for (const match of read.matchAll(NOT_KIDS)) out.push({ key: 'grown', is: 'has', from: match.index, to: match.index + match[0].length })
  for (const match of read.matchAll(URGENT_NUMBER)) { const { from, to } = pieceAt(read, match.index, match.index + 3, /[.!?](?=\s|$)|[;\n]/gu); if (URGENT.test(read.slice(from, to))) out.push({ key: `call:${match[1]}`, is: 'has', from: match.index, to: match.index + 3 }) }
  const all = out.sort((a, b) => a.from - b.from)
  for (const one of all) {
    const { from, to } = pieceAt(read, one.from, one.to), before = read[from - 1] === ',' ? pieceAt(read, from - 1, from - 1) : null
    one.own = ofThemselves(read.slice(from, to), one.from - from, one.to - from, one.diet === true)
    // ("I am celiac, gluten free": a word all by itself goes with what they told of themselves right before it)
    if (before && !one.own && /^\W*(?:(?:and|y|e|et|und) )?\W*(?:please|por favor|bitte|s'il vous plait)?\W*$/u.test(read.slice(from, one.from) + read.slice(one.to, to))) {
      const there = all.filter((other) => other.from >= before.from && other.to <= before.to)
      one.own = there.length ? there.every(({ own }) => own) : OF_ME.test(read.slice(before.from, before.to))
    }
  }
  if (reading.size > 400) reading.clear()
  reading.set(words, all)
  return all
}
/** The piece of a text around a place, from one mark to the next. */
function pieceAt(text, from, to, marks = /[.!?](?=\s|$)|[;,\n()]|\s[-–—](?=\s)/gu) {
  const all = [...text.matchAll(marks)]
  return { from: Math.max(0, ...all.filter((one) => one.index + one[0].length <= from).map((one) => one.index + one[0].length)), to: Math.min(text.length, ...all.filter(({ index }) => index >= to).map(({ index }) => index)) }
}

const SAME = { holds: 'has' }, kindOf = (is) => SAME[is] ?? is
/** Whether what stands on a page says this one: the same thing in the same way. */
function saidBy(one, page) {
  // (a word about an allergy is said by any other, and by what the page has or has not in it)
  if (one.key === 'allergy') return page.some(({ key, is }) => key === 'allergy' || is === 'allergy')
  if (one.key === 'grown') return page.some(({ key }) => key === 'grown' || (key.startsWith('age:') && Number(key.slice(4)) > 15))
  return page.some(({ key, is }) => key === one.key && (kindOf(is) === kindOf(one.is) || one.is === 'named' || (one.is === 'holds' && is !== 'no') || (one.is === 'allergy' && ['no', 'may', 'has', 'allergy'].includes(is))))
}
/** What they say about allergies and safety that is nowhere on these pieces, each in their own words. pieces: the texts on the page. */
export function safetyLeftOut(pieces, said) {
  const words = String(said ?? '').normalize('NFC'), all = safetyIn(words)
  if (!all.length) return []
  const page = pieces.flatMap((text) => mentions(String(text).replace(/-\n/g, '-').replace(/\n(?=(?:free|frei)(?:$|[^\p{L}]))/giu, ' '))), spans = []
  for (const one of all) {
    if (saidBy(one, page)) continue
    const its = pieceAt(words, one.from, one.to), last = spans.at(-1)
    // (a piece as long as a whole message is told from the word it begins with)
    if (its.to - its.from > 110) { its.from = one.from; its.to = Math.min(its.to, one.to + 40); its.to = its.to < words.length && /\p{L}/u.test(words[its.to]) ? words.lastIndexOf(' ', its.to) : its.to }
    if (last && its.from <= last.to) last.to = Math.max(last.to, its.to); else spans.push(its)
  }
  return [...new Set(spans.map(({ from, to }) => words.slice(from, to).replace(/\s+/g, ' ').replace(/^[\s\-–—•*]+|\s+$/g, '').replace(/^(?:and|but|y|pero|e|mas|et|mais|und|aber)\s+/iu, '')).filter(Boolean))]
}
// ("take 'contains nuts' off it": they want it gone, and what is kept off is said in a line of its own)
const TAKES_OFF = /(?<!\p{L})(?:remove|delete|drop|(?:take|leave|keep)(?= .*\b(?:off|out|away)\b)|do(?: not|n't) (?:print|write|mention|put|say|show)|quita\p{L}*|elimina\p{L}*|no (?:pongas?|escribas?|menciones?)|tir[ae]\p{L}*|remov\p{L}*|nao (?:coloque|ponha|escreva|mencione)|enlev\p{L}*|supprim\p{L}*|retir\p{L}*|n'ecri\p{L}*|ne met\p{L}*|entfern\p{L}*|streich\p{L}*|losch\p{L}*|weglassen|schreib\p{L}* nicht)(?!\p{L})/u
/**
 * What is named as left out, with what they say about allergies and safety first, and each once. said: all they wrote for this page, also what was
 * read as a wish or as a remark. gone: whether something was taken off it as they asked.
 */
export function withSafety(left, pieces, said, { gone = false } = {}) {
  const bare = (text) => ` ${fold(String(text).normalize('NFC')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `, own = safetyLeftOut(pieces, said).filter((one) => !(gone && TAKES_OFF.test(fold(one))) && !left.some((other) => bare(other).includes(bare(one))))
  return own.length ? [...own, ...left.filter((other) => !own.some((one) => bare(one).includes(bare(other))))] : left
}
// the claims of a text
const claimsOf = (text) => safetyIn(text).filter(({ key, is, diet }) => diet || (key in FOODS && ['no', 'may', 'has'].includes(is)))
/**
 * Whether they wrote this claim: 'said', 'doubt' or null. In the same sense, never by the bare word: "contains nuts" does not say "Nut-free". A doubt is what
 * may be of themselves alone ("one for me without nuts") or only of an allergy ("I'm allergic to nuts"): it stands, and the reply names it.
 */
function wrote(claim, theirs) {
  const same = theirs.filter(({ key, is }) => key === claim.key && kindOf(is) === claim.is)
  // ("contains nuts, tell us about a nut allergy": they wrote the opposite, so it is refused and no doubt)
  if (!same.some(({ own }) => !own) && theirs.some(({ key, is, own }) => key === claim.key && !own && (claim.is === 'no' ? /^(?:has|may|holds)$/.test(is) : is === 'no'))) return null
  return same.some(({ own }) => !own) ? 'said' : same.length || (claim.is === 'no' && theirs.some(({ key, is }) => key === claim.key && /^(?:allergy|named)$/.test(is))) ? 'doubt' : null
}
const wordsAt = (text, { from, to }) => String(text).normalize('NFC').slice(from, to).replace(/\s+/g, ' ').trim()
/** Why a text may not stand on a page: it claims something about allergies or safety that they never wrote. What they did write is never refused. */
export function safetyMadeUp(text, said) {
  const claims = claimsOf(text), theirs = claims.length ? safetyIn(said) : [], wrong = claims.find((one) => !wrote(one, theirs))
  return wrong ? `it says "${wordsAt(text, wrong)}", and they never said that` : null
}
// ("Contains 40 percent real milk" for "contains milk": what stands inside the claim and is no part of it is held against their words like any other)
const othersIn = (claim) => [...fold(claim).matchAll(EACH)].filter(({ groups }) => groups.word !== undefined).map(({ 0: word, index }) => claim.slice(index, index + word.length)).join(' ')
/** A text without the claims they wrote: "Nut-free" is theirs when they said "no nuts", though its "free" is no word of theirs. */
export function besideClaims(text, said) {
  const claims = claimsOf(text)
  if (!claims.length) return text
  const theirs = safetyIn(said), read = String(text).normalize('NFC')
  return claims.filter((one) => wrote(one, theirs)).reduceRight((rest, { from, to }) => `${rest.slice(0, from)} ${othersIn(rest.slice(from, to))} ${rest.slice(to)}`, read).replace(/\s+/g, ' ').trim()
}
const CHECK = {
  en: (all) => `The page says ${all}: please check that it is true of everything you sell.`, es: (all) => `La página dice ${all}: comprueba, por favor, que sea cierto para todo lo que vendes.`, pt: (all) => `A página diz ${all}: confira, por favor, se vale para tudo o que você vende.`,
  fr: (all) => `La page dit ${all} : vérifiez, s’il vous plaît, que c’est vrai pour tout ce que vous vendez.`, de: (all) => `Auf der Seite steht ${all}: Bitte prüfe, ob das für alles gilt, was du verkaufst.`,
}
/** The one sentence about claims on these pieces that may have been meant for themselves alone, or ''. */
export function safetyDoubt(pieces, said, lang = 'en') {
  // ("No nuts please in my own copy" says itself whose it is)
  const theirs = safetyIn(said), all = pieces.flatMap((text) => claimsOf(text).filter((one) => !one.own && wrote(one, theirs) === 'doubt').map((one) => wordsAt(text, one)))
  const once = all.filter((one, i) => all.findIndex((other) => fold(other) === fold(one)) === i)
  return once.length ? (CHECK[lang] ?? CHECK.en)(once.slice(0, 4).map((one) => `“${one}”`).join(', ')) : ''
}
