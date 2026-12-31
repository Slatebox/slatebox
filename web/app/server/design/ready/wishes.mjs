// What somebody wishes of the look when they ask for a page made from a template, and which of it the page does not do. A wish is done or
// it is named in the reply (reply.mjs); none goes without a word. Certain ones only: whether a page is "fun" is for them to say, and the
// agent chose the template with that in view. Pure.
//
// The same words can be what they sell or teach: "posters with a black frame, $20". So a wish is read only in what they ask of us, never in
// what they pasted (asked.mjs), and it is sure only where its place says so (judged). A sure one is done, told to the agent as a
// wish, and owed by no page. One that is not sure is their words like any other, and named when it stands nowhere.
import { asidesOf } from '../asides.mjs'
import { picturesIn } from '../picture-of.mjs'
import { rgbOf } from '../color.mjs'
import { THINGS } from '../things/index.mjs'
import { thingsIn } from '../things/pick.mjs'
import { ordersUs, pastedAt } from './asked.mjs'
import { LIST } from './kinds-list.mjs'
import { plain } from './kinds.mjs'

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const REFUSED = /(?<!\p{L})(?:no|not|without|never|don't|sin|sem|sans|ohne|nicht|kein\p{L}*)(?:\s+(?:on|with|use|add|put|en|em|con|com|avec|auf|mit|an?|the|un|une|um|uma|einem?|einen))*\s*$/iu
const turnsOf = (design) => (design.turns?.length && design.turns.join('\n') === design.words ? design.turns : [String(design.words ?? '')])
const blank = (text, { from, to }) => text.slice(0, from) + text.slice(from, to).replace(/[^\n]/g, ' ') + text.slice(to)
/** The sentences and lines of a stretch of text: [{ from, to }]. */
const sentencesIn = (text, { from, to }) => [...text.slice(from, to).matchAll(/[^\n]+?(?:[.!?]+(?=\s|$)|(?=\n|$))/gu)].map((one) => ({ from: from + one.index, to: from + one.index + one[0].length })).filter((one) => text.slice(one.from, one.to).trim())
/** Whether a sentence is nothing but a wish: "Dark background, gold letters", "- our logo at the top", "in blue". */
function onlyWish(design, sentence) {
  const alone = { ...design, words: sentence, turns: null, ask: sentence }, all = found(alone), rest = letters(all.reduce(blank, sentence)), tint = (word) => (design.colors ?? []).some(({ said }) => plain(said).split(' ').includes(plain(word)))
  return !OF_THEIRS.test(sentence) && (all.length > 0 || (/^\s*(?:[-•*]\s*)?(?:in|en|em|auf)\s/iu.test(sentence) && rest.some(tint))) && rest.every((word) => filler(word) || tint(word))
}
/** What in a message they pasted is said to us all the same: a sentence that is only a wish, or an order to us. In a resume that is no line but the last ones. */
const saidToUs = (design, turn, pasted) => (pasted.resume ? (pasted.last ? sentencesIn(turn, pasted.last) : []) : sentencesIn(turn, pasted)).filter((one) => { const sentence = turn.slice(one.from, one.to); return ordersUs(sentence) || onlyWish(design, sentence) })
/** Their words with what they pasted blanked out (asked.mjs): every place stays where it is. */
const blanked = (design) => turnsOf(design).map((turn) => {
  const pasted = pastedAt(turn)
  if (!pasted) return turn
  const said = saidToUs(design, turn, pasted), all = turn.slice(0, pasted.from) + turn.slice(pasted.from, pasted.to).replace(/[^\n.!?]/g, ' ') + turn.slice(pasted.to)
  let text = '', at = 0
  for (const { from, to } of said) { text += all.slice(at, from) + turn.slice(from, to); at = to }
  return text + all.slice(at)
}).join('\n')
/**
 * A text without long gaps: { text, back }, back: a place in it → the place in the whole. A long gap says no more
 * than a short one, and takes long to read: four blanks and an empty line say all that more of them do (design-draft.mjs withoutGaps).
 */
function shortened(whole) {
  const cuts = []
  for (const { 0: gap, index } of whole.matchAll(/\s{5,}/g)) {
    // (the first and the last blanks of a line of them stay, and the first and the last end of a line)
    const lines = gap.split('\n'), kept = (line, at) => (line.length > 4 ? [[at + 2, at + line.length - 2]] : [])
    if (lines.length < 4) { let at = index; for (const line of lines) { cuts.push(...kept(line, at)); at += line.length + 1 } continue }
    const last = lines.at(-1), end = index + gap.length - last.length
    cuts.push(...kept(lines[0], index), [index + lines[0].length + 1, end - 1], ...kept(last, end))
  }
  if (!cuts.length) return { text: whole, back: (at) => at }
  let text = '', at = 0
  const from = [] // (where each kept piece begins: in the short text and in the whole)
  for (const [a, b] of [...cuts, [whole.length, whole.length]]) { from.push([text.length, at]); text += whole.slice(at, a); at = b }
  return { text, back: (place) => { let low = 0, high = from.length - 1; while (low < high) { const middle = (low + high + 1) >> 1; if (from[middle][0] <= place) low = middle; else high = middle - 1 } return from[low][1] + place - from[low][0] } }
}
const ASKED = new WeakMap()
/** The same as the rules read it: { text, back }. */
function askedShort(design) {
  if (typeof design.ask === 'string') return { text: design.ask, back: (at) => at }
  if (!ASKED.has(design)) ASKED.set(design, shortened(blanked(design)))
  return ASKED.get(design)
}
const askOf = (design) => askedShort(design).text
/** A resume they pasted without what they ask below it, and that: { text, ask } (ask '' when there is none). */
export function askedLast(design) {
  const words = String(design.words ?? ''), pasted = pastedAt(words), said = pasted?.resume && pasted.last ? saidToUs({ ...design, turns: null }, words, pasted) : []
  // (all of those lines, or none: half a paragraph is a line of the resume)
  if (!said.length || said.length < sentencesIn(words, pasted.last).length) return { text: words, ask: '' }
  return { text: words.slice(0, pasted.last.from).trimEnd(), ask: words.slice(pasted.last.from).trim() }
}
/** Their request with only the colors they ask for: one in what they pasted is none for the page. given: all of them, for amongTheirs. */
export function ownLook(design) {
  const words = askOf(design)
  if (words === design.words || !design.colors?.length) return design
  return { ...design, given: design.colors, colors: design.colors.filter(({ said }) => new RegExp(`(?<!\\p{L})${escaped(said)}`, 'iu').test(words)) }
}
/** Where the words they want printed stand, and only there: 'a poster "Glitter and Gold", with glitter' wishes for glitter. */
const quotesIn = (design, words) => (design.quoted ?? []).flatMap((quote) => { const said = String(quote?.said ?? quote).toLowerCase(), all = words.toLowerCase(), out = []; for (let at = all.indexOf(said); said && at >= 0; at = all.indexOf(said, at + said.length)) out.push({ from: at, to: at + said.length }); return out })
// ("our band The Dark Background")
const NAMED_THE = /\p{Ll}\s+The\s+$/u
const RULES = new Map()
/** A rule by its words, built once: the ones with a color of theirs come and go. */
function ruleOf(pattern) {
  if (!RULES.has(pattern)) { if (RULES.size > 200) RULES.clear(); RULES.set(pattern, new RegExp(pattern, 'giu')) }
  return RULES.get(pattern)
}
/** The words right before a place, as many as a rule looks back at. */
const upTo = (words, at) => (at > 400 ? words.slice(at - 400, at).replace(/^\S+/, '') : words.slice(0, at))
/** Where these words stand as a wish: [{ said, from, to }], not refused, and not in words they want printed. */
function wishes(design, pattern) {
  const words = askOf(design), found = [...words.matchAll(ruleOf(pattern))]
  if (!found.length) return []
  const quotes = quotesIn(design, words)
  return found.filter((match) => !REFUSED.test(upTo(words, match.index)) && !(NAMED_THE.test(upTo(words, match.index)) && /^\p{Lu}/u.test(match[0].trim())) && !quotes.some(({ from, to }) => match.index < to && match.index + match[0].length > from)).map((match) => {
    const said = match[0].trim(), from = match.index + match[0].indexOf(said)
    return { said, from, to: from + said.length }
  })
}

const GROUND = '(?:background|backdrop|fondo|fundo|fond|hintergrund)', IS = '(?:(?:is|in|of|should|be|to|a|de|en|em|color)\\s+){0,3}'
// ("a dark background story")
const OF_ANOTHER = '(?!\\s+(?:stor(?:y|ies)|checks?|music|noise|info|information|actors?|singers?|vocals?|knowledge|check))'
const DARK = [`(?:very |really )?dark(?: \\p{L}+)?\\s+(?:background|backdrop|page|paper)(?!\\p{L})${OF_ANOTHER}`, `(?:dunkl|schwarz)\\p{L}*\\s+hintergrund(?!\\p{L})`, `(?<!\\p{L})${GROUND}\\s+${IS}(?:dark|black|oscuro|negro|escuro|preto|sombre|noir|foncé|dunkel|schwarz)(?!\\p{L})`,
  '(?<!\\p{L})(?:white|light) (?:text|letters|lettering|type|words) on (?:an? )?(?:dark|black)(?: background| page)?(?!\\p{L})', '(?<!\\p{L})make (?:it|this|the page) (?:very |really )?dark(?=\\s*(?:[.,;!?\\n]|$))'].join('|')
const ON = '(?:put|set|print|make|do) (?:it|this|the page|everything) (?:all )?(?:on|in front of) (?:an? )?(?:solid |plain )?'
// a color as its adjective bends it: "mit blauem Hintergrund", "borda dourada" (request.mjs reads a color by its plain name)
const BENT = { schwarz: '#141414', blau: '#2b62b8', grün: '#2f7d4f', gelb: '#f5cf2f', weiß: '#ffffff', weiss: '#ffffff', rot: '#c8372d', rosa: '#e98bab', braun: '#6f4a2f', grau: '#7d828a', golden: '#c39a3a', silbern: '#b9bec5' }
const ROMANCE = '(?:dorado|dourado|doré|plateado|prateado|argenté|blanco|branco|blanc|rojo|vermelho|rouge|azul|bleu|verde|vert|amarillo|amarelo|jaune|rosa|rose|naranja|laranja|orange|morado|roxo|violet|marrón|marrom|gris|cinza)'
const TINTS = [[/hellblau/i, '#a9cdec'], [/dunkelblau/i, '#17325c'], [/dunkelgrün/i, '#1f3d2b'], ...Object.entries(BENT).map(([name, hex]) => [new RegExp(name, 'i'), hex]), [/gold|dorad|dourad|doré/i, '#c39a3a'], [/silver|silber|platead|pratead|argent/i, '#b9bec5'], [/negr|pret[ao]|noir/i, '#141414'], [/blanc|branc/i, '#ffffff'], [/roj|vermelh|rouge/i, '#c8372d'], [/azul|bleu/i, '#2b62b8'], [/verd|vert/i, '#2f7d4f'], [/amarill|amarel|jaune/i, '#f5cf2f'], [/rose/i, '#e98bab'], [/naranja|laranja|orange/i, '#ec7a1c'], [/morad|rox|violet/i, '#6d3fa0'], [/marr/i, '#6f4a2f'], [/gris|cinza/i, '#7d828a']]
const tintOf = (said) => TINTS.find(([word]) => word.test(said))?.[1] ?? null
/** Every place that names a background: [{ said, from, to, hex, exact }], the ones in a color of theirs first. */
function groundsOf(design) {
  const inColor = (design.colors ?? []).flatMap(({ said, hex, exact }) => {
    const color = `${escaped(said)}\\p{L}{0,3}`
    return wishes(design, `(?<!\\p{L})${color}\\s+${GROUND}(?!\\p{L})${OF_ANOTHER}|(?<=(?<!\\p{L})(?:on|in|with|as)\\s+(?:an?\\s+)?)${color}\\s+(?:page|paper)(?!\\p{L})|(?<!\\p{L})${GROUND}(?:\\s*[:=]\\s*|\\s+)${IS}${color}(?!\\p{L})|(?<!\\p{L})${ON}${color}(?=\\s*(?:[.,;!?\\n]|$))`).map((one) => ({ ...one, hex, exact: exact === true }))
  })
  const bent = wishes(design, `(?<!\\p{L})(?:hell|dunkel)?(?:${Object.keys(BENT).join('|')})(?:e[mnrs]?)?\\s+hintergrund(?!\\p{L})|(?<!\\p{L})(?:fondo|fundo|fond)\\s+(?:de color |en |em |de cor )?${ROMANCE}(?!\\p{L})`).filter((one) => !inColor.some((other) => one.from < other.to && other.from < one.to)).map((one) => ({ ...one, hex: tintOf(one.said) }))
  inColor.push(...bent)
  return [...inColor, ...wishes(design, DARK).filter((one) => !inColor.some((other) => one.from < other.to && other.from < one.to)).map((one) => ({ ...one, hex: (design.colors ?? []).find(({ said }) => !/^(?:white|black)$/.test(said) && plain(one.said).includes(plain(said)))?.hex ?? null }))]
}
/**
 * The background they ask for: { said, hex, exact, guess? }, hex null where they say no more than "dark"; or null. guess: it may belong to
 * something of theirs. It is made all the same and the reply says so: a blue page nobody meant is one sentence away from the old one.
 */
export function groundAsked(design) {
  const all = allOf(design).filter(({ ground }) => ground), one = all.find(({ sure }) => sure) ?? all.find(({ unsure }) => unsure)
  return one ? { said: one.said, hex: one.hex, ...(one.hex && { exact: one.exact === true }), ...(!one.sure && { guess: true }) } : null
}

// The words around a wish, in the five languages. A wish is known by them: "in watercolor" is one, "a watercolor class" is what the page is
// about, and since a wish is taken off the page, what may be content stays (scripts/design-wishes.test.mjs has both).
const USE = '(?:with|in|on|add|and|use|using|put|include|con|en|sobre|usa|usar|usando|utiliza|añade|agrega|pon|incluye|y|com|em|nas|usem|adicione|coloque|inclua|avec|sur|dans|aux|utilise[rz]?|ajoute[rz]?|mets|mettez|mettre|et|e|mit|auf|nutze|verwende|benutze|füge|setze|und)'
const ART = '(?:an?|the|some|un|una|unos|unas|el|la|los|las|uma?|uns|os?|as|une|des|le|les|eine?|einem|einer|einen|der|die|das|dem|den)'
const DAY = '(?:mon|tues?|wed|wednes|thu|thurs|fri|sat|satur|sun)(?:day)?|january|february|march|april|may|june|july|august|september|october|november|december|lunes|martes|miércoles|jueves|viernes|sábado|domingo|segunda|terça|quarta|quinta|sexta|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag'
const END = `(?=\\s*(?:[.,;:!?)\\n]|[-–—](?=\\s|$)|$|\\d|(?:and|around|please|for|on|with|y|para|por favor|con|en|alrededor|e|com|em|et|pour|avec|sur|s['’]il|und|für|mit|auf|bitte|machen|erstellen|gestalten|entwerfen|haben|${DAY})(?!\\p{L})))`
const after = (words) => `(?<=(?<!\\p{L})${words}\\s+(?:${ART}\\s+)?)`, USED = after(USE), OWN_LINE = `(?:${USED}|(?<=[,.;:]\\s*))`
// a border is also a place, and Marco a name: those need "with a", or how it is to look
const WITH = '(?:with|add|and|use|using|put|include|con|usa|añade|agrega|pon|incluye|y|com|use|adicione|coloque|inclua|e|avec|utilise[rz]?|ajoute[rz]?|mets|mettez|et|mit|nutze|verwende|füge|setze|und)', A = '(?:an?|un|una|uma?|une|eine[mnr]?)'
const WITH_A = `(?<=(?<!\\p{L})${WITH}\\s+${A}\\s+)`, WITH_ANY = `(?<=(?<!\\p{L})${WITH}\\s+(?:${A}\\s+)?)`

const OURS = '(?:our|my|the|his|her|their|nuestro|mi|nosso|o nosso|meu|notre|mon|unser\\p{L}{0,2}|mein\\p{L}{0,2})'
const LOGO = `(?:(?<!\\p{L})${OURS}\\s+(?:(?!(?:new|neue[sn]?|nuevo|novo|nouveau)\\b)[\\p{L}'’-]+\\s+){0,2}|${USED}(?:${OURS}\\s+)?(?:(?:new|neue[sn]?|nuevo|novo|nouveau)\\s+)?)(?:\\p{L}+-?)?logo(?:tipo)?(?!\\p{L}|\\s+(?:design|contest|competition|reveal|launch))(?:\\s+(?:de la|del|da|do|du|der|des|de l[’'])\\s*\\p{L}+)?`
const NEW_LOGO = /(?<!\p{L})(?:unveil|reveal|launch|vote|design(?:ing)?(?=\s+(?:(?:an?|our|the|my|new)\s+)*logo)|contest|concurso|concours|wettbewerb|present(?:amos|ación|ação)|estren|lanzamiento|lançamento|dévoil|lancement|enthüll|abstimm)\p{L}*/iu
const LOGO_AT = '|(?<=(?:^|[.,;\\n])\\s*)logo(?=\\s+(?:(?:at|in|on|to) (?:the )?)?(?:top|bottom|upper|lower|left|right|cent(?:er|re)|oben|unten|links|rechts|arriba|abajo|en haut|en bas|em cima|embaixo)(?!\\p{L}))'
/** Whether they want their logo on it. An evening that shows a new logo is what the page is about. */
export const logoAsked = (design) => sureOf(design).find(({ logo }) => logo)?.said ?? null
// whose logo it is, by the words before it: "our logo", "the school's logo", "unser Vereinslogo". "The sponsor's logo" is somebody else's
const GROUPS = '(?:own|eigene[ns]?|propio|próprio|team|school|company|club|church|business|brand|organi[sz]ation|group|firm|office|store|shop|restaurant|studio|department|equipo|escuela|empresa|equipe|escola|école|entreprise)'
const TEAM_LOGO = new RegExp(`^(?:(?:o |a )?(?:our|my|the|nuestro|mi|nosso|meu|notre|mon|unser\\p{L}{0,2}|mein\\p{L}{0,2})\\s+)?(?:${GROUPS}(?:['’]s)?\\s+){0,2}(?:(?:firmen|vereins|schul|team|club|unternehmens|praxis|gemeinde)-?)?logo(?:tipo)?(?:\\s+(?:de la|del|da|do|du|de l[’'])\\s*${GROUPS})?$`, 'iu')
const ROOM_FOR = /(?<!\p{L})(?:room|space|place|spot|platz|raum|sitio|espacio|lugar|hueco|espaço|place|espace)\s+(?:for|für|para|pour|à|a)\s+(?:(?:the|o|a|el|le|la|das)\s+)?$/iu
/** Whether the logo of their team goes on the page by itself: they ask for theirs, and for the logo, not for a place that it will have. */
export const teamLogoAsked = (design) => { const words = askOf(design); return sureOf(design).some(({ logo, said, from }) => logo && TEAM_LOGO.test(said.trim()) && !ROOM_FOR.test(words.slice(Math.max(0, from - 60), from))) }

// ways of drawing a page that no template takes from a request, by the words people use for them; `has`: a template that is so already
const LOOK = '(?:gold|silver|silber|black|white|red|blue|green|pink|yellow|orange|purple|brown|thin|thick|fancy|decorative|ornate|floral|flower|rustic|double|simple|nice|dark|light|colorful|dorad|platead|negr|blanc|roj|azul|verde|ros|amarill|grues|sencill|decorativ|dourad|pratead|pret|branc|vermelh|amarel|gross|doré|argenté|noir|rouge|bleu|vert|jaune|épais|décorati|fleuri|élégant|elegant|schwarz|weiß|rot|blau|grün|gelb|dünn|dick|dekorativ|schlicht|doppelt|verziert|bunt)\\p{L}*'
const STUFF = '(?:wood(?:en|grain)?|marble|starry|stars?|space|floral|flower|confetti|gradient|striped|stripes|checkered|polka[- ]dot|plaid|brick|chalkboard|cloudy?|galaxy|leather|linen|paper|parchment|vintage|textured|patterned|blurred|glitter|gold|silver)'
const DE = '(?:de |du |des |d[’\']|à |aux? |con |com |avec )?', MATTER = '(?:madera|mármol|mármore|madeira|papel|estrellas|estrelas|flores|rayas|cuadros|lunares|nubes|nuvens|listras|bolinhas|xadrez|acuarela|aquarela|ladrillos?|tijolos?|degradado|degradê|bois|marbre|papier|étoiles|étoilé|fleurs|rayures|carreaux|pois|nuages|briques?|aquarelle|dégradé|galaxia|galáxia|galaxie|confeti|confete|confettis|brillantina|purpurina|paillettes|glitter)'
const HAND = '(?:cursiv[ao]|manuscrit[ao]|manuscrite|gótic[ao]|gothique|cursive|caligráfic[ao]|calligraphique|redond[ao]|con serifas?|sin serifas?|com serifas?|sem serifas?|avec empattements?|sans empattements?|escrit[ao] a mano|escrit[ao] à mão|à la main)s?'
const SPAN = '(?:de la marca|de la empresa|de la escuela|del colegio|da marca|da empresa|da escola|de la marque|de l[’\']entreprise|de l[’\']école)'
// ("a slime class with glitter and glue" is about glitter)
const SPARKLE_END = `(?=\\s*(?:[.,;:!?)\\n]|$|\\d|(?:please|por favor|bitte|s['’]il|${DAY})(?!\\p{L})|(?:and|y|e|et|und)\\s+(?:${ART}\\s+)?(?:${LOOK}|glitter|sparkles|emojis?|émojis?|purpurina|paillettes|glitzer|border|frame|logo|our|nuestr|noss|notre|unser)))`
const ALONE = `(?<=(?:^|[.,;:!?(\\n]|(?:^|\\s)[-–—•*])\\s*(?:${A}\\s+)?)`
const MANNERS = [
  { has: 'border', says: `(?:${WITH_A}(?:(?:[\\p{L}-]+\\s+){0,2}border|(?:${LOOK}\\s+){0,2}frame|(?:borde|borda|bordure)(?:\\s+(?:de\\s+)?[\\p{L}-]+){0,2}|(?:marco|moldura|cadre|encadrement)(?:\\s+(?:de (?:flores|fleurs|oro|ouro)|${LOOK})){0,2})|${WITH_ANY}(?:(?:${LOOK}\\s+){0,2}border|(?:${LOOK}\\s+){1,2}frame|(?:borde|borda|bordure)s?\\s+${LOOK}|(?:marco|moldura|cadre)\\s+(?:dorad|platead|dourad|pratead|doré|argenté)\\p{L}*|(?:${LOOK}\\s+){0,2}(?:(?:gold|silber|blumen|schmuck|zier)?(?:rahmen|rand)|umrandung)))${END}` },
  // ("Gold border, and big letters", "- gold border -": a part of its own. A gold frame may be one of the things there are)
  { has: 'border', says: `${ALONE}(?:(?:${LOOK}[\\s-]+){1,3}border|(?:borde|borda|bordure)s?\\s+${LOOK}|${LOOK}\\s+(?:rand|umrandung))${END}` },
  { maybe: true, has: 'border', says: `${ALONE}(?:(?:${LOOK}\\s+){1,2}frame|(?:marco|moldura|cadre)\\s+${LOOK}|${LOOK}\\s+rahmen)${END}` },
  { says: `(?:comic sans|times new roman)(?!\\p{L})|(?:${USED}|(?<!\\p{L})(?:font|typeface|fuente|fonte|police|schriftart|schrift):?\\s+)(?:helvetica|arial|garamond|papyrus|futura|calibri|verdana)(?:\\s+(?:font|typeface))?${END}|(?<!\\p{L})(?:helvetica|arial|garamond|papyrus|futura|calibri|verdana)\\s+(?:font|typeface)(?!\\p{L})` },
  { says: `(?<!\\p{L})(?:cursive|handwritten|script|gothic|serif|sans[- ]serif|bubble|block) (?:font|letters|lettering|type)${END}|${OWN_LINE}(?:letras?|fuente|fonte|tipografía|tipografia|écriture|police|typographie|lettres?)\\s+${HAND}${END}|${OWN_LINE}(?:(?:schreib|hand|serifen|fraktur|druck)schrift|(?:geschwungen|handschriftlich|gotisch|kursiv|serifenlos|rund)\\p{L}*\\s+(?:schrift|schriftart|buchstaben|lettern))${END}` },
  { says: `${OWN_LINE}(?:letras?|lettres?)\\s+(?:muy |bem |très )?(?:grandes?|grosses?)${END}|${OWN_LINE}(?:grandes|grosses) lettres${END}|${OWN_LINE}(?:sehr )?(?:groß|gross)e[nr]? (?:schrift|buchstaben)${END}` },
  { says: `(?:${OWN_LINE}|(?<=(?<!\\p{L})(?:a|à)\\s+))(?:(?:two|three|four|[2-4])[- ](?:columns|column (?:layout|page|design))|(?:dos|tres|cuatro|[2-4]) columnas|(?:duas|três|quatro|[2-4]) colunas|(?:deux|trois|quatre|[2-4]) colonnes|(?:zwei|drei|vier|[2-4]) spalten|(?:zwei|drei|vier)spaltig\\p{L}*)${END}` },
  { has: 'pattern', says: `${USED}(?:(?:[\\p{L}-]+\\s+)?${STUFF}\\s+(?:background|backdrop|texture|pattern)|gradient|(?:fondo|fundo|fond|textura|texture)\\s+${DE}${MATTER}|degradado|degradê|dégradé|(?:holz|marmor|stern\\p{L}*|blumen|papier|ziegel|aquarell|streifen)-?(?:hintergrund|muster|textur)|farbverlauf)${END}` },
  // ("our bake sale, Helvetica" may be the typeface, and "Mia Cole, Futura, Friday" the band)
  { maybe: true, says: `(?<=[,;\\n]\\s*)(?:helvetica|arial|garamond|papyrus|futura|calibri|verdana)(?=\\s*(?:[,.;\\n]|$))` },
  { stuff: true, has: 'watercolor', says: `${USED}(?:glitter|sparkles|gold foil|silver foil|emojis?|émojis?|purpurina|brillantina|folha de ouro|paillettes|feuille d[’']or|glitzer|goldfolie|silberfolie)${SPARKLE_END}|(?<=(?<!\\p{L})(?:in|en|em|in|als|à l[’'])\\s*)(?:watercolou?rs?|acuarela|aquarela|aquarelle|aquarell)${END}|(?<!\\p{L})watercolou?r (?:style|look)(?!\\p{L})` },
  { stuff: true, says: `${USED}(?:qr(?:[- ]codes?)?|códigos? qr|codes? qr)(?!\\p{L})(?:\\s+(?:to|for|linking to|para|a|vers|pour|zu|für)\\s+(?:our|my|the|nuestr[ao]|mi|noss[ao]|notre|mon|unsere[rn]?)\\s+(?:website|site|page|menu|web|página|menú|cardápio|carte|seite|speisekarte|karte))?` },
  { says: `(?<=(?:^|[.,;\\n])\\s*(?:(?:in|use|with|make it|put it in)\\s+)?)(?:all[- ]caps|(?:all )?(?:capital|uppercase) letters|cent(?:er|re)(?:ed)? (?:the |all )?(?:text|words|type)|(?:rounded|round) corners|drop shadows?)(?=\\s*(?:[.,;!?\\n]|$|please))|${WITH_A}watermark${END}|${WITH_ANY}(?:rounded corners|borders|drop shadows?)${END}` },
  { colors: true, says: `${OWN_LINE}?(?<!\\p{L})(?:use |using |in |with )(?:our|my) (?:\\p{L}+ ){0,2}colou?rs${END}|(?<!\\p{L})(?:con|en|usa|usar|usando|utiliza) (?:(?:nuestros|mis) colores|los colores ${SPAN})${END}|(?<!\\p{L})(?:com|nas|usem?|usar|usando)(?: as)? (?:(?:nossas|minhas) cores|cores ${SPAN})${END}|(?<!\\p{L})(?:avec|à|aux|dans|utilise[rz]?) (?:(?:nos|mes) couleurs|(?:les )?couleurs ${SPAN})${END}|(?<!\\p{L})(?:mit|in|nutze|verwende|benutze) (?:unsere|meine)n? (?:\\p{L}*farben)${END}` },
]

// ---- which of them are sure ------------------------------------------------------------------------------------------------------

const PAPER = '(?:flyer|poster|sign|banner|invitation|invite|card|menu|newsletter|post|story|cover|certificate|award|resume|résumé|cv|page|brochure|leaflet|booklet|program(?:me|a|m)?|label|ticket|postcard|bookmark|calendar|badge|design|volante|cartel|folleto|invitación|tarjeta|menú|boletín|certificado|panfleto|cartaz|convite|cartão|cardápio|affiche|dépliant|carte|faire-part|flugblatt|plakat|einladung|karte|speisekarte|urkunde|lebenslauf)s?'
const THEIRS = "(?:our|my|the|this|his|her|their|nuestr[ao]s?|mis?|el|la|los|las|noss[ao]s?|minhas?|meus?|(?<=(?:para|sobre)\\s+)[ao]s?|notre|nos|mon|ma|mes|les?|la|l['’]|unser\\p{L}{0,2}|mein\\p{L}{0,2}|der|die|das|den|dem)"
const EVENT = '(?:sale|party|wedding|festival|fair|market|concert|game|match|tournament|meeting|dinner|lunch|breakfast|brunch|picnic|barbecue|bbq|gala|ball|show|opening|fundraiser|reunion|graduation|birthday|anniversary|race|run|walk|parade|night|evening|day|church|school|shop|store|cafe|café|bakery|restaurant|salon|club|band|team|fiesta|feria|boda|mercado|concierto|partido|cena|escuela|tienda|festa|feira|casamento|jogo|jantar|escola|loja|fête|marché|mariage|match|dîner|école|magasin|fest|markt|hochzeit|konzert|spiel|schule|laden)'
// (what is taught or talked of comes in the same words: "a class in watercolor", "a workshop on QR codes")
const TAUGHT = /(?<!\p{L})(?:class|classes|course|courses|workshops?|lessons?|talk|lecture|seminar|clases?|cursos?|taller|talleres|charla|aulas?|oficina|palestra|cours|ateliers?|leçons?|conférence|kurse?|vortrag|unterricht|exhibition|exposición|exposição|exposition|ausstellung)\s*$/iu
const PRICE = /^[\s.,;:]*(?:(?:from|only|just|for|each|ab|nur|desde|solo|a partir de|dès)\s+)?(?:[$€£]\s?\d|\d+(?:[.,]\d+)?\s?(?:[$€£¢]|euros?|dollars?|reais|pesos|pounds?|bucks)(?!\p{L}))/iu
const FILL = new Set(`i we i'd we'd id would like want need please add make put set leave keep have give use using include with in on at to for of a an the and or it its this that is be should all my our his her their page space room place some
  top bottom left right upper lower corner center middle side around attached sent uploaded bigger larger smaller above below behind there here nice very really big small simple plain solid whole just also maybe printed print done style look font letters lettering text type
  design create love prefer thanks thank you so much if possible can could would do make me us
  quiero queremos quisiera gustaría gracias si es posible quero queremos gostaria obrigado obrigada se possível je nous voudrais voudrions veux voulons merci si possible ich wir möchte möchten hätte hätten gern gerne danke wenn möglich
  con en un una el la los las y por favor usa usar añade agrega pon incluye arriba abajo izquierda derecha com em um uma o os e as nas no na cima embaixo use coloque adicione inclua avec sur dans le les des et ajoute ajoutez mets mettez haut bas gauche droite une la l à au aux du
  mit auf ein eine einem einen einer der die das den dem und bitte füge setze nutze verwende hinzu oben unten links rechts white black red blue green yellow orange purple pink brown gold silver navy teal gray dark light`.split(/\s+/))
// ("We use a white background": what they do, and nothing asked of us)
const OF_THEIRS = /^[^\p{L}]*(?:we|i|you|they|he|she)\s+(?:(?:also|always|only|just|all)\s+)*(?:use|put|add|make|print|include)(?!\p{L})/iu
const filler = (word) => FILL.has(word.replace(/['’]$/, '')) || /^(?:cent(?:er|re)|gr[ae]y)$/.test(word)
// (the day, the hour and the place that stand behind what it is for)
const WHEN_WHERE = new RegExp(`\\s(?:on|at|from|this|next|in|until|am|um|ab|im|el|en|le|à|às|em|no|na|dès)\\s|\\d|\\s(?=(?:${DAY})(?!\\p{L}))`, 'iu')
const letters = (text) => String(text).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? []
// ("am 9. Mai": the dot of a day ends no sentence)
const BREAK = /[,;:!?\n()]|\.(?=\s|$)(?!(?<=\d\.)\s+(?:jan|feb|märz|apr|mai|jun|jul|aug|sep|okt|nov|dez))|(?<=^|\s)[-–—](?=\s|$)/gimu
/** The piece of their words around a place, from one mark to the next: { from, to }. A colon behind the word itself is no mark ("background: navy"). */
function pieceAt(words, { from, to }) {
  const marks = [...words.matchAll(BREAK)].map(({ index }) => index)
  return { from: (marks.filter((at) => at < from).at(-1) ?? -1) + 1, to: marks.find((at) => at >= to) ?? words.length }
}
const LEAD = new RegExp(`(?:[ \\t]*(?<!\\p{L})${USE}(?!\\p{L}))*[ \\t]*(?:(?<!\\p{L})(?:${ART}|${OURS})(?!\\p{L})[ \\t]*)?$`, 'iu')
// the kinds we make, by every name people use (kinds-list.mjs): the first one in a request is what they order, and nothing they sell
const ORDERED = new RegExp(`(?<!\\p{L})(?!design\\s+(?:an?|me|us|the|our|my|some)(?!\\p{L}))(?:${[...new Set(LIST.filter((kind) => kind[5] !== 'elsewhere').flatMap((kind) => Object.values(kind[3]).flat()))].sort((a, b) => b.length - a.length).map(escaped).join('|')}|${PAPER})(?!\\p{L})`, 'giu')
const ASKS = /(?<!\p{L})(?:need|want|like|(?<!(?:we|i)\s+(?:(?:also|only|mostly|hand)\s+)?)(?:make(?: me| us)?|create|design)|necesit(?:o|amos)|quiero|queremos|haz(?:me|nos)?|crea|diseña|quero|precis(?:o|amos)(?: de)?|faça|crie|veux|voulons|voudrais|voudrions|besoin|fais(?:-moi)?|crée|brauchen?|möchten?|wollen|mach|erstelle|gestalte)\s+(?:(?:an?|some|un[ae]?|uma?|eine?n?|d['’]une?|de)\s+)?(?:(?:new|nice|simple|big|small)\s+)?$/iu
/**
 * The kind they order, of all that are named: the first one, unless their words begin with something else ("For our card shop, a flyer",
 * "We printed a menu last year. Now we need a poster"): then the one they ask for, or the one a part begins with.
 */
function orderedIn(words) {
  const all = [...words.matchAll(ORDERED)], [first] = all
  if (!first || (letters(words.slice(0, first.index)).every(filler) && !/(?<!\p{L})printed(?!\p{L})/iu.test(words.slice(0, first.index)))) return first ?? null
  return all.find(({ index }) => ASKS.test(words.slice(0, index))) ?? all.find(({ index }) => /(?:^|[.,;:!?\n])\s*(?:an?|un[ae]?|uma?|eine?n?)\s+$/iu.test(words.slice(0, index))) ?? first
}
/** Their words without the name of what they order: "a launch post" launches no logo, and "a white paper" is not to be white. */
const beside = (words) => { const kind = orderedIn(words); return kind ? blank(words, { from: kind.index, to: kind.index + kind[0].length }) : words }
const SELL = /(?<!\p{L})(?:sell|sells|selling|sold|buy|offer|offers|carry|stock|vendemos|vendo|ofrecemos|oferecemos|vendons|vends|verkaufen|verkaufe|(?:we|i)\s+(?:(?:also|only|mostly|hand)\s+)?(?:make|print|design|create|paint|photograph))(?!\p{L})/iu
// what may be sold or shown, by its last word before the wish: "posters with a black frame", "photos on a white background"
const GOODS = /(?<!\p{L})(?:posters?|prints?|photos?|photographs?|pictures?|portraits?|headshots?|paintings?|drawings?|cards?|mirrors?|mugs?|cups?|t-?shirts?|shirts?|hoodies|hats?|caps?|dress(?:es)?|rugs?|floors?|tiles?|wallpaper|cakes?|cupcakes?|plates?|vases?|quilts?|balloons|fotos?|cuadros?|tazas?|camisetas?|canecas?|quadros?|tableaux?|tasses?|bild(?:er)?|\p{L}*fotos?|tassen?)\s*$/iu
const WORN = /(?<!\p{L})(?:(?:everyone|everybody|all)|(?:come|wear|wearing|dress|dressed)(?:\s+\p{L}+)?)\s*$/iu
const A_PIECE = /^[\s.,;:]*(?:[$€£]\s?)?\d[\d.,]*\s?[$€£]?\s*(?:a|an|per|the)\s+(?:set|pack|roll|piece|print|sheet|pair|box|dozen)(?!\p{L})|^[\s.,;:]*[$€£]\s?\d[\d.,]*\s+(?:each|apiece)(?!\p{L})/iu
// (what stands before "and use our logo": nothing, what they order, or an order to us that is about the page)
const toUs = (head, ordering) => !OF_THEIRS.test(head) && !SELL.test(head) && (ordering || letters(head).every(filler) || (ordersUs(head) && !/^[^\p{L}]*(?:(?:please|por favor|bitte)\s+)?(?:use|put|add|usa|pon|añade|coloque|adicione|utilise[rz]?|mets|mettez|ajoute[rz]?|nutze|verwende|setze)(?!\p{L})/iu.test(head)))
const OF_THE_PAGE = new RegExp(`(?<!\\p{L})(?:the|this|my|our|el|la|o|a|le|der|die|das|den|dem)\\s+${PAPER}(?<!s)(?!\\p{L})`, 'giu')
const MONTH = '(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|januar|februar|märz|juni|juli|oktober|dezember)'
const HOUR = '(?:\\d{1,4}(?:[:.h]\\d{2})?(?:st|nd|rd|th|\\.|h)?|am|pm|a\\.m\\.?|p\\.m\\.?|noon|midnight|uhr|heures?|horas?|o[\'’]clock)'
// ("Saturday May 9", "May 9 at 7 pm at Town Hall", "sábado 9 de mayo a las 7 en el Salón Azul")
const WHEN = new RegExp(`^\\s*(?:(?:on|at|from|to|until|and|the|this|next|de|del|a|à|às|as|las|los|el|en|em|no|na|le|am|um|ab|im|von|bis|den|der|[-–])\\s+)*(?:${DAY}|${MONTH}|${HOUR})(?!\\p{L})`, 'iu')
const PLACE = /^\s*(?:(?:at|in|en|em|no|na|à|au|im|in|bei)\s+(?:(?:the|el|la|los|las|o|a|le|la|der|die|das|den|dem)\s+)?\p{Lu}[\p{L}\p{N}.'’-]*(?:\s+(?:de|del|da|do|du|des|la|of|the|and|\p{Lu}[\p{L}.'’-]*|\d+)){0,5})?\s*$/u
function whenOnly(text) {
  let rest = text, day
  while ((day = WHEN.exec(rest))) rest = rest.slice(day[0].length)
  return Boolean(text.trim()) && PLACE.test(rest)
}
const THEIRS_IT_IS = { theirs: true }, UNSURE = { unsure: true }
/**
 * What the words at a place are: { sure, piece?, till? } (till: to where it goes on), { unsure } or { theirs }.
 *   sure     a sentence or a part of its own ("dark background, please"), right behind what they order ("a poster with a dark background for
 *            ..."), or at the end of what it is for ("a flyer for our bake sale with a dark background"). It is done or named.
 *   theirs   surely what they sell, wear or teach: "photos on a white background, $10", "we sell posters with a black frame", "a class in
 *            watercolor". Nothing is said of it, so it needs its proof: a price, a list, a word for selling.
 *   unsure   everything else. A background is made, the rest is not; it stays in their words, and the reply says so.
 */
function judged(words, one, all) {
  if (one.picture) { const piece = pieceAt(words, one); return letters(blank(words, one).slice(piece.from, piece.to)).every(filler) ? { sure: true, piece } : { sure: true } }
  const piece = pieceAt(words, one), others = all.filter((other) => other !== one).reduce(blank, words), rest = blank(others, one).slice(piece.from, piece.to), behind = words.slice(one.to)
  // ("our nail salon with glitter, gel and acrylic": one of the things there are)
  const next = one.stuff && /^\s*,\s*(\p{Ll}+(?:\s+\p{Ll}+)?)(?:\s*,|\s+(?:and|y|e|et|und)\s)/u.exec(others.slice(one.to))
  if (next && !letters(next[1]).every(filler) && !new RegExp(`^(?:${DAY})(?!\\p{L})`, 'iu').test(next[1])) return THEIRS_IT_IS
  if (one.maybe) return UNSURE
  // ("a flyer for a class: gothic lettering": behind a colon stands what they have, unless it is the thing asked for that has it)
  const listed = words[piece.from - 1] === ':' && !new RegExp(`(?<!\\p{L})(?:${PAPER}|${GROUND})\\s*$`, 'iu').test(words.slice(0, piece.from - 1)) && !new RegExp(`^\\s*${USE}(?!\\p{L})`, 'iu').test(words.slice(piece.from))
  if (letters(rest).every(filler)) return listed || OF_THEIRS.test(words.slice(piece.from)) || A_PIECE.test(behind) ? UNSURE : { sure: true, piece }
  const front = others.slice(0, one.from), ordered = orderedIn(words), upTo = ordered ? ordered.index + ordered[0].length : 0
  const lead = Math.max(LEAD.exec(front)?.index ?? front.length, upTo <= one.from ? upTo : 0), before = front.slice(0, lead).trimEnd(), head = before.slice(piece.from)
  // ("an invitation card with ...", "un cartel grande con ...": the thing and what sort of thing it is)
  if (ordered && upTo <= one.from && !SELL.test(words.slice(0, ordered.index)) && /^(?:\s+(?!(?:for|of|to|about|from|at|by|para|de|sobre|por|pour|du|des|für|zu[rm]?|von|über)(?!\p{L}))\p{L}[\p{L}'’-]*){0,3}$/iu.test(before.slice(upTo))) return { sure: true }
  const priced = PRICE.test(behind), told = before.slice(upTo)
  // ("a flyer: a mirror with a gold frame", "a workshop on QR codes", "come in our team colors")
  if ((GOODS.test(head) && (priced || told.includes(':') || SELL.test(told))) || WORN.test(head) || (TAUGHT.test(head) && !one.ground && !one.logo && one.has !== 'border')) return THEIRS_IT_IS
  // ("make it fun and use our logo": told to us. "Put our logo on the shirts by Monday", "we always use a white background for your photos" and
  // "bring a card and add a gold border" are told to others)
  if (/(?<!\p{L})(?:use|put|add|include|usa|añade|agrega|pon|incluye|adicione|coloque|inclua|utilise[rz]?|ajoute[rz]?|mets|mettez|nutze|verwende|füge|setze)(?!\p{L})/iu.test(front.slice(lead)) && toUs(head, upTo > piece.from && upTo <= one.from) && letters(others.slice(one.to, piece.to).replace(OF_THE_PAGE, ' ')).every(filler) && !/^\s*to\s+(?:it|an?)(?!\p{L})/iu.test(others.slice(one.to))) return { sure: true, ...(letters(head).every(filler) ? { piece } : { till: piece.to }) }
  // ("May 9 at 7 pm at Town Hall with a gold border": behind the day, the hour and the place)
  if (!one.stuff && !priced && whenOnly(head) && !GOODS.test(head)) return { sure: true }
  // ("a mirror and a gold frame", "a talk about faith and a dark background": the second of two things, unless the first is a wish too)
  if (/^\s*(?:and|y|e|et|und)(?!\p{L})/iu.test(front.slice(lead)) && !all.some((other) => other.to <= one.from && !words.slice(other.to, lead).trim())) return priced ? THEIRS_IT_IS : UNSURE
  const about = new RegExp(`(?<!\\p{L})${PAPER}\\s+(?:for|about|of|to|para|de|sobre|pour|für|zu[rm]?|von)\\s+(${THEIRS}\\s+)?(.+)$`, 'iu').exec(head)
  if (about && letters(about[2].split(WHEN_WHERE)[0]).length <= 8 && !TAUGHT.test(head) && !new RegExp(`(?<!\\p{L})${WITH}(?!\\p{L})`, 'iu').test(about[2])
    && (about[1] || (!one.stuff && new RegExp(`(?<!\\p{L})${EVENT}s?(?!\\p{L})`, 'iu').test(about[2])))) return { sure: true }
  return priced ? THEIRS_IT_IS : UNSURE
}
// "a lighthouse picture on a flyer for our walk", and the place for a photo of theirs: "leave room for the team's photo"
const ON_PAPER = new RegExp(`^\\s+(?:on|en|em|auf|sur)\\s+(?:an?|the|un|una|uma?|une|eine[mnr]?)\\s+${PAPER}(?!\\p{L})`, 'iu')
const OWN_PLACE = `(?<!\\p{L})(?:(?:please\\s+)?leave\\s+|(?:with|and|include|add)\\s+)(?:an?\\s+|some\\s+)?(?:room|space|place|spot|frame)\\s+for\\s+(?:(?:an?|my|our|your|his|her|their|the)\\s+)?(?:[\\p{L}]+['’]s?\\s+)?(?:photo|picture|image|portrait)s?${END}`
/** Everything that may be a wish: [{ said, from, to, ground?, logo?, has?, stuff? }], each place once. */
function found(design) {
  const grounds = groundsOf(design).map((one) => ({ ...one, ground: true })), logos = NEW_LOGO.test(beside(askOf(design))) ? [] : wishes(design, LOGO + LOGO_AT).map((one) => ({ ...one, logo: true }))
  const manners = MANNERS.flatMap(({ says, colors, ...manner }) => (colors && (design.colors ?? []).some(({ said }) => plain(beside(askOf(design))).includes(plain(said))) ? [] : wishes(design, says).map((one) => ({ ...manner, ...one }))))
  // ("gold letters": the color is on the page, and the words are none for it)
  const tints = (design.colors ?? []).flatMap(({ said }) => wishes(design, `(?<!\\p{L})${escaped(said)}\\p{L}{0,3}\\s+(?:letters|lettering|text|type|font|writing|letras|lettres|schrift|buchstaben)(?!\\p{L})`).map((one) => ({ ...one, tint: true })))
  // ("with a picture of a lighthouse": drawn, or the reply says that it is not)
  const pictures = picturesIn(askOf(design)).filter(({ from, to }) => !quotesIn(design, askOf(design)).some((quote) => from < quote.to && quote.from < to)).map((one) => ({ from: one.from, to: one.to + (ON_PAPER.exec(askOf(design).slice(one.to))?.[0].length ?? 0) })).concat(wishes(design, OWN_PLACE)).map(({ from, to }) => ({ said: askOf(design).slice(from, to), from, to, picture: true }))
  return [...pictures, ...grounds, ...logos, ...manners, ...tints].filter((one, i, all) => !all.some((other, j) => j !== i && other.from <= one.from && other.to >= one.to && (j < i || other.to - other.from > one.to - one.from)))
}
/** The same with what each is (judged). */
const KNOWN = new WeakMap()
/** The same with what each is (judged): worked out once for a request, however many pages are made of it. */
function allOf(design) {
  if (!KNOWN.has(design)) { const words = askOf(design), all = found(design); KNOWN.set(design, all.map((one) => ({ ...one, ...judged(words, one, all) }))) }
  return KNOWN.get(design)
}
const sureOf = (design) => allOf(design).filter(({ sure }) => sure)
/** A wish that stands by itself among words they gave to print, in a line with others: it may be one and may be none. */
function amongTheirs(design) {
  const raw = turnsOf(design).join('\n'), bare = blanked(design)
  if (raw === bare) return []
  const at = [], whole = { ...design, ask: raw, colors: design.given ?? design.colors }
  let start = 0
  for (const turn of turnsOf(design)) { const pasted = pastedAt(turn); if (pasted && !pasted.resume && !pasted.quoted) at.push({ from: start + pasted.from, to: start + pasted.to }); start += turn.length + 1 }
  const tints = (whole.colors ?? []).flatMap(({ said }) => wishes(whole, `(?<=(?:^|[.,;:!?\\n])\\s*(?:in|en|em|auf)\\s+)${escaped(said)}(?=\\s*(?:[.,;!?\\n]|$))`)).map((one) => ({ ...one, piece: true }))
  return [...allOf(whole), ...tints].filter((one) => one.piece && at.some(({ from, to }) => one.from >= from && one.to <= to) && !bare.slice(one.from, one.to).trim())
}
/** The sure ones as the agent is told of them, beside all of their words (ask.mjs). */
export const wishesTold = (design) => [...new Set(sureOf(design).map(({ said }) => said))]

/** Their request without the sure wishes, each taken out at its own place and nothing else touched: what a page owes them, and all that is set where no agent writes. */
export function unwished(design) {
  const words = askOf(design), sure = sureOf(design)
  if (!sure.length) return design
  const TAIL = /^(?:[ \t,]+(?:on (?:it|there)|around it|please|por favor|bitte|hinzu|ein|s['’]il (?:vous|te) plaît|(?:that |which )?(?:i|we) (?:attached|sent|uploaded|added)|(?:(?:at|in|on|to) the )?(?:very )?(?:top|bottom|upper|lower|middle|cent(?:er|re))(?: (?:left|right|middle|cent(?:er|re)|corner))*|(?:oben|unten)(?: (?:links|rechts))?|arriba|abajo|en haut|en bas|em cima|embaixo)(?!\p{L}))*(?:[ \t]+(?:to|for|a|para|vers|pour|zu|für)(?=[ \t]+\S*\.\p{L}{2,}))?/iu
  const spans = sure.map(({ from, to, piece, till }) => (piece ? { from: piece.from, to: piece.to, whole: true } : { from: LEAD.exec(words.slice(0, from))?.index ?? from, to: till ?? to + TAIL.exec(words.slice(to))[0].length }))
    .sort((a, b) => a.from - b.from || b.to - a.to).reduce((all, one) => { const last = all.at(-1); if (last && one.from <= last.to) { last.to = Math.max(last.to, one.to); last.whole ||= one.whole } else all.push({ ...one }); return all }, [])
  // (a line of a list that is only a wish goes with its dash)
  for (const span of spans) if (span.whole && /^[ \t]*(?:\n|$)/.test(words.slice(span.to))) span.from -= /(?:^|\n)([ \t]*[-–—•*][ \t]*)$/.exec(words.slice(0, span.from))?.[1].length ?? 0
  // (", please" behind a sentence that goes is said with it)
  for (const span of spans) if (span.whole) span.to += /^\s*,\s*(?:please|por favor|bitte|s['’]il (?:vous|te) plaît)(?=\s*(?:[.,;!?\n]|$))/iu.exec(words.slice(span.to))?.[0].length ?? 0
  const { back } = askedShort(design)
  for (const span of spans) { span.from = back(span.from); span.to = back(span.to) }
  let start = 0
  const turns = turnsOf(design).map((turn) => {
    const at = start, end = at + turn.length
    start = end + 1
    return spans.filter(({ from, to }) => from < end && to > at).reverse().reduce((text, { from, to }) => {
      let left = text.slice(0, Math.max(0, from - at)).replace(/[ \t]+$/, ''), right = text.slice(Math.min(turn.length, to - at)).replace(/^[ \t]+/, '')
      // the marks around it: one of the two goes, the stronger one stays
      if (/^[-–—](?=\s|$)/.test(right) && /(?:^|\s)[-–—]$/.test(left)) { right = right.slice(1).trimStart(); if (!right || /^[.,;:!?\n]/.test(right)) left = left.slice(0, -1).trimEnd() }
      else if (/^\)/.test(right) && /\($/.test(left)) { right = right.slice(1).trimStart(); left = left.slice(0, -1).trimEnd() }
      if (/^[.,;:!?]/.test(right) && (!left || /[.,;:!?\n]$/.test(left))) { if (/[,;:]$/.test(left) && /^[.!?]/.test(right)) left = left.slice(0, -1); else right = right.slice(1).replace(/^[ \t]+/, '') }
      else if (/[,;:]$/.test(left) && (!right || right[0] === '\n')) left = left.slice(0, -1)
      // ("Gold border, and big letters": no sentence begins with the "and")
      if (!left || /[.!?:\n]$/.test(left)) right = right.replace(/^(?:and|y|e|et|und)\s+/iu, '')
      return left && right && !/\n$/.test(left) && !/^[.,;:!?\n]/.test(right) ? `${left} ${right}` : left + right
    }, turn).replace(/^\s*\n|\n\s*$/g, '')
  })
  return { ...design, words: turns.join('\n'), ...(design.turns && { turns }) }
}
const VAGUE = /\b(?:nice|good|great|cool|beautiful|pretty|special|lovely|amazing|awesome|perfect|professional)\b/

/**
 * What they wished and this page does not do: { logo, left: [their words], unsure?: [their words], took? } unsure: what may have been a wish,
 * took: a background that may have been none, and was made.
 * ground: whether its background is the one they asked for, big, photo: what was done of those, facts: the template's (index.mjs),
 * drawn: what its drawings say they show, chosen: whether the agent chose the template with the wishes in view, on: the words on the page;
 * what stands there is no wish that was left undone, paper: the color of the page, asksLarge: (said) → whether it wishes for large letters (choose.mjs).
 */
export function undone(design, { ground = true, big = false, photo = false, facts = {}, drawn = '', chosen = false, on = null, paper = null, border = null, asksLarge = () => false } = {}) {
  const near = (a, b, most = 60) => Math.hypot(...rgbOf(a).map((v, i) => v - rgbOf(b)[i])) < most, isPaper = (hex) => Boolean(paper && hex) && near(paper, hex, 30)
  // ("a dark background" names no color: any dark page is one)
  const isDark = (one) => one.hex === null && Boolean(paper) && rgbOf(paper).reduce((sum, v, i) => sum + v * [0.3, 0.59, 0.11][i], 0) < 80, isGround = (one) => isPaper(one.hex) || isDark(one)
  const left = [], add = (said) => { if (said && !left.some((other) => plain(other).includes(plain(said)) || plain(said).includes(plain(other)))) left.push(said) }
  const all = allOf(design), at = plain(on ?? ''), printed = (said) => at.includes(plain(said))
  const asked = groundAsked(design), logo = logoAsked(design), is = plain(`${facts.is ?? ''} ${facts.good ?? ''} ${(facts.tags ?? []).join(' ')}`), shown = plain(drawn)
  const covers = (said, other) => Boolean(other) && (plain(said).includes(plain(other)) || plain(other).includes(plain(said)))
  const done = (said) => {
    const words = plain(said), things = thingsIn(said, { asked: true }).filter(({ faint }) => !faint)
    if (/\b(?:photo|picture|image)s?\b/.test(words)) return photo
    if (things.length) return things.some(({ key }) => shown.includes(plain(THINGS[key]?.says ?? key)))
    return (design.colors ?? []).some((color) => words.includes(plain(color.said)))
  }
  if (asked && !asked.guess && !ground && !isGround(asked)) add(asked.said)
  // ("Gold border, and big letters": each for itself)
  const each = ({ said, sort }) => (sort === 'taste' && all.some((one) => plain(said).includes(plain(one.said)) && plain(said) !== plain(one.said)) ? said.split(/\s*[,;]\s*(?:(?:and|y|e|et|und)\s+)?|\s+(?:and|y|e|et|und)\s+/iu).filter(Boolean) : [said]).map((part) => ({ said: part, sort }))
  for (const { said, sort } of asidesOf({ ...design, words: askOf(design), ...(design.turns && { turns: askOf(design).split('\n') }) }).flatMap(each)) {
    if (sort !== 'taste' || covers(said, asked?.said) || covers(said, logo) || done(said) || (big && asksLarge(said))) continue
    if (/\b(?:big|bigger|large|huge|bold|clear|readable)\b.*\b(?:letters|type|text|print|font|writing)\b/.test(plain(said)) ? big : chosen && !/\b(?:colou?rs?|letters|type|text|print|font|writing|space)\b/.test(plain(said))) continue
    if (VAGUE.test(plain(said)) || plain(said).split(' ').some((word) => word.length > 4 && is.includes(word) && !/^(?:something|please)$/.test(word))) continue
    add(said)
  }
  // ("a gold border": one is there, and it is brown)
  const other = (said, has) => { const hex = has === 'border' && ((design.colors ?? []).find((one) => plain(said).includes(plain(one.said)))?.hex ?? tintOf(said)); return hex && !(border && near(border, hex)) }
  const looked = ({ said, has, tint, hex, unsure, ground: back }) => tint || (big && asksLarge(said)) || isPaper(hex) || (back && isDark({ hex })) || (covers(said, asked?.said) && !(unsure && asked.guess && !ground)) || (has && is.includes(has) && !other(said, has))
  for (const one of all) if (one.sure && !one.ground && !one.logo && !one.picture && !looked(one) && !(/pattern|background|backdrop/i.test(one.said) && done(one.said))) add(one.said)
  // (what is theirs, and nowhere on the page: whoever wrote it took it for a wish. One among the words they gave is said on a page that
  // happens to be like it too: those words are not on it)
  const open = [...all.filter((one) => one.unsure || (one.theirs && on !== null && !printed(one.said))).filter((one) => !looked(one)), ...amongTheirs(design)].map(({ said }) => said)
  const unsure = [...new Set(open)].filter((said) => !left.some((other) => covers(said, other)) && !covers(said, logo))
  return { logo: Boolean(logo), left, ...(unsure.length && { unsure }), ...(asked?.guess && ground && { took: asked.said }) }
}
