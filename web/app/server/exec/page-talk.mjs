// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What is said when fewer pages stand than a person asked for, in their language, and the sentence that brings the missing one:
//   pageWords(turns, count)            what they gave for each page, where they told them apart: [{ subject, words } | null]
//   subjectOf(words)                   what a page is about, in a few of those
//   pagesSaid({ turns, noun, made, asked, wanted, heads, missing, around })   "I made 3 of the 4 slides. The slide about ... "
//   uncountedSaid, maybeMoreSaid(turns, around)   that it costs nothing; that more pages can be had
//   pageAdded({ message, history, board })   the pages such a sentence asks for, or "go on with the rest": { label, asked, pages } | null
// Pure: no Meteor, no engine, no model.
import { briefTurns, designOf, designSpec } from '../../imports/api/common/design/request.mjs'
import { MOST_PAGES, ORDINALS, pageNames } from '../../imports/api/common/design/pages-asked.mjs'

// ---- their language ---------------------------------------------------------------------------------------------------

// {m} made, {n} asked, {them} pages, {it} the page with its article, {one} the bare word, {k} its number, {s} what it is about, {list} several, {q} {qs} what it is about in quotation marks
const SPEECH = {
  en: { common: 'the and for with our is of at on we two three four five six about make add front back menu slides', slide: ['slides', 'the slide', 'slide'], page: ['pages', 'the page', 'page'], here: 'Here are {m} {them}', some: 'I made {m} of the {n} {them}.', about: 'about', add: 'add {it}', nth: '{one} {k}', quote: '“{s}”', lost: '{It} {about} “{s}” didn’t work out; say “{add} {about} {s}” and I’ll draw it.', numbered: '{One} {k} didn’t work out; say “add {one} {k}” and I’ll draw it.', several: '{List} didn’t work out; say “add the missing {them}” and I’ll draw them.', unfound: 'I couldn’t find a {one} about {q}; please check. If it isn’t there, say “{add} {about} {s}” and I’ll draw it.', unfounds: 'I couldn’t find a {one} for each of these: {qs}; please check. If they aren’t there, say “add the missing {them}” and I’ll draw them.', more: 'I can make up to {max} {them} at a time; here are the first {m}. Say “go on with the rest” for the others.', maybe: 'This is one page; if you want more, tell me how many and what goes on them.', free: 'This request wasn’t counted.', and: 'and' },
  es: { common: 'el la los las para con una de del en y que dos tres cuatro cinco seis sobre haz necesito diapositivas página páginas menú carta folleto cartel lados caras nuestra nuestro', slide: ['diapositivas', 'la diapositiva', 'diapositiva'], page: ['páginas', 'la página', 'página'], here: 'Aquí tienes {m} {them}', some: 'Hice {m} de las {n} {them}.', about: 'sobre', add: 'añade {it}', nth: '{it} {k}', quote: '«{s}»', lost: '{It} {about} «{s}» no salió bien; di «{add} {about} {s}» y la dibujo.', numbered: '{It} {k} no salió bien; di «{add} {k}» y la dibujo.', several: '{List} no salieron bien; di «añade las {them} que faltan» y las dibujo.', unfound: 'No encuentro una {one} sobre {q}; compruébalo, por favor. Si no está, di «{add} {about} {s}» y la dibujo.', unfounds: 'No encuentro una {one} para cada uno de estos temas: {qs}; compruébalo, por favor. Si no están, di «añade las {them} que faltan» y las dibujo.', more: 'Puedo hacer hasta {max} {them} a la vez; aquí están las primeras {m}. Di «sigue con el resto» para las demás.', maybe: 'Es una sola página; si quieres más, dime cuántas y qué va en ellas.', free: 'Esta petición no se ha contado.', and: 'y' },
  fr: { common: 'le la les des pour avec une un du et est au aux deux trois quatre cinq six sur fais diapos diapositives recto notre nos carte affiche dépliant', slide: ['diapositives', 'la diapositive', 'diapositive'], page: ['pages', 'la page', 'page'], here: 'Voici {m} {them}', some: 'J’ai fait {m} des {n} {them}.', about: 'sur', add: 'ajoute {it}', nth: '{it} {k}', quote: '« {s} »', lost: '{It} {about} « {s} » n’est pas réussie ; dites « {add} {about} {s} » et je la dessine.', numbered: '{It} {k} n’est pas réussie ; dites « {add} {k} » et je la dessine.', several: '{List} ne sont pas réussies ; dites « ajoute les {them} qui manquent » et je les dessine.', unfound: 'Je ne trouve pas de {one} sur {q} ; vérifiez, s’il vous plaît. Si elle n’y est pas, dites « {add} {about} {s} » et je la dessine.', unfounds: 'Je ne trouve pas de {one} pour chacun de ces sujets : {qs} ; vérifiez, s’il vous plaît. Si elles n’y sont pas, dites « ajoute les {them} qui manquent » et je les dessine.', more: 'Je peux faire jusqu’à {max} {them} à la fois ; voici les {m} premières. Dites « continue avec le reste » pour les autres.', maybe: 'C’est une seule page ; si vous en voulez plus, dites-moi combien et ce qu’il faut y mettre.', free: 'Cette demande n’a pas été comptée.', and: 'et' },
  de: { common: 'der die das und für mit ein eine am im ist wir zwei drei vier fünf sechs über von zum zur mach folien seiten speisekarte rückseite unser unsere', slide: ['Folien', 'die Folie', 'Folie'], page: ['Seiten', 'die Seite', 'Seite'], here: 'Hier sind {m} {them}', some: 'Fertig: {m} von {n} {them}.', about: 'über', add: 'zeichne {it}', nth: '{one} {k}', quote: '„{s}“', lost: '{It} {about} „{s}“ ist nicht gelungen; sag „{add} {about} {s}“, dann zeichne ich sie.', numbered: '{One} {k} ist nicht gelungen; sag „zeichne {one} {k}“, dann zeichne ich sie.', several: '{List} sind nicht gelungen; sag „zeichne die fehlenden {them}“, dann zeichne ich sie.', unfound: 'Ich finde keine {one} über {q}; schau bitte nach. Fehlt sie, sag „{add} {about} {s}“, dann zeichne ich sie.', unfounds: 'Ich finde nicht zu jedem dieser Punkte eine {one}: {qs}; schau bitte nach. Fehlen sie, sag „zeichne die fehlenden {them}“, dann zeichne ich sie.', more: 'Ich kann bis zu {max} {them} auf einmal machen; hier sind die ersten {m}. Sag „mach weiter mit dem Rest“ für die übrigen.', maybe: 'Das ist eine Seite; wenn du mehr willst, sag mir, wie viele und was darauf steht.', free: 'Diese Anfrage wurde nicht gezählt.', and: 'und' },
  pt: { common: 'o os as para com uma um do da em e que nós dois duas três quatro cinco seis sobre faz faça lâminas página páginas cardápio folheto frente nossa nosso', slide: ['lâminas', 'a lâmina', 'lâmina'], page: ['páginas', 'a página', 'página'], here: 'Aqui estão {m} {them}', some: 'Fiz {m} das {n} {them}.', about: 'sobre', add: 'adicione {it}', nth: '{it} {k}', quote: '“{s}”', lost: '{It} {about} “{s}” não deu certo; diga “{add} {about} {s}” e eu desenho.', numbered: '{It} {k} não deu certo; diga “{add} {k}” e eu desenho.', several: '{List} não deram certo; diga “adicione as {them} que faltam” e eu desenho.', unfound: 'Não encontrei uma {one} sobre {q}; confira, por favor. Se ela não estiver aí, diga “{add} {about} {s}” e eu desenho.', unfounds: 'Não encontrei uma {one} para cada um destes temas: {qs}; confira, por favor. Se não estiverem aí, diga “adicione as {them} que faltam” e eu desenho.', more: 'Posso fazer até {max} {them} de cada vez; aqui estão as primeiras {m}. Diga “continue com o resto” para as outras.', maybe: 'É uma página só; se quiser mais, diga quantas e o que vai nelas.', free: 'Este pedido não foi contado.', and: 'e' },
  it: { common: 'il lo gli per con una un del della e è di alle due tre quattro cinque sei sulle sulla diapositive pagine fronte volantino nostro nostra', slide: ['diapositive', 'la diapositiva', 'diapositiva'], page: ['pagine', 'la pagina', 'pagina'], here: 'Ecco {m} {them}', some: 'Ho fatto {m} {them} su {n}.', about: 'su', add: 'aggiungi {it}', nth: '{it} {k}', quote: '«{s}»', lost: '{It} {about} «{s}» non è riuscita; di’ «{add} {about} {s}» e la disegno.', numbered: '{It} {k} non è riuscita; di’ «{add} {k}» e la disegno.', several: '{List} non sono riuscite; di’ «aggiungi le {them} che mancano» e le disegno.', unfound: 'Non trovo una {one} su {q}; controlla, per favore. Se non c’è, di’ «{add} {about} {s}» e la disegno.', unfounds: 'Non trovo una {one} per ognuno di questi temi: {qs}; controlla, per favore. Se non ci sono, di’ «aggiungi le {them} che mancano» e le disegno.', more: 'Posso fare fino a {max} {them} alla volta; ecco le prime {m}. Di’ «continua con il resto» per le altre.', maybe: 'È una sola pagina; se ne vuoi altre, dimmi quante e che cosa ci va.', free: 'Questa richiesta non è stata contata.', and: 'e' },
  nl: { common: 'de het een en voor met van op is wij onze twee drie vier vijf zes over maak dia pagina achterkant kaart', slide: ['dia’s', 'de dia', 'dia'], page: ['pagina’s', 'de pagina', 'pagina'], here: 'Hier zijn {m} {them}', some: 'Ik heb {m} van de {n} {them} gemaakt.', about: 'over', add: 'teken {it}', nth: '{one} {k}', quote: '‘{s}’', lost: '{It} {about} ‘{s}’ is niet gelukt; zeg ‘{add} {about} {s}’ en ik teken hem.', numbered: '{One} {k} is niet gelukt; zeg ‘teken {one} {k}’ en ik teken hem.', several: '{List} zijn niet gelukt; zeg ‘teken de ontbrekende {them}’ en ik teken ze.', unfound: 'Ik vind geen {one} over {q}; kijk het even na. Staat hij er niet, zeg dan ‘{add} {about} {s}’ en ik teken hem.', unfounds: 'Ik vind niet voor elk van deze punten een {one}: {qs}; kijk het even na. Staan ze er niet, zeg dan ‘teken de ontbrekende {them}’ en ik teken ze.', more: 'Ik kan tot {max} {them} tegelijk maken; hier zijn de eerste {m}. Zeg ‘ga verder met de rest’ voor de andere.', maybe: 'Dit is één pagina; wil je er meer, zeg dan hoeveel en wat erop komt.', free: 'Dit verzoek is niet meegeteld.', and: 'en' },
}
/** The language of what they wrote, among those above. around: what else was said in the chat, the agent's own answer among it, read when their words leave it open. English when nothing says so. */
export function speechOf(text, around = '') {
  for (const from of [text, around]) {
    const words = [...new Set(String(from ?? '').toLowerCase().match(/\p{L}+/gu) ?? [])]
    const said = Object.entries(SPEECH).map(([code, { common }]) => { const set = new Set(common.split(' ')); return [code, words.filter((word) => set.has(word)).length] }).toSorted((a, b) => b[1] - a[1])
    if (said[0][1] > said[1][1]) return said[0][0]
  }
  return 'en'
}

// ---- what they gave for each page --------------------------------------------------------------------------------------

const NOUN = '(?:slides?|pages?|sides?|diapositivas?|diapositives?|láminas?|lâminas?|páginas?|paginas?|pagina|folie|seite|dia)'
const NTH = ['one|first|uno|una|primera|primero|première|premier|un|une|eins|erste|primeira|prima|primo|eerste|een', 'two|second|dos|segunda|segundo|deuxième|deux|zwei|zweite|dois|duas|seconda|due|twee|tweede', 'three|third|tres|tercera|tercero|troisième|trois|drei|dritte|três|terceira|tre|terza|drie|derde',
  'four|fourth|cuatro|cuarta|quatrième|quatre|vier|vierte|quatro|quarta|quattro|vierde', 'five|fifth|cinco|quinta|cinquième|cinq|fünf|fünfte|cinque|vijf|vijfde', 'six|sixth|seis|sexta|sixième|sechs|sechste|sei|sesta|zes|zesde', 'seven|seventh|siete|séptima|sept|sieben|sete|sette|zeven', 'eight|eighth|ocho|octava|huit|acht|oito|otto', 'nine|ninth|nueve|neuf|neun|nove|negen', 'ten|tenth|diez|dix|zehn|dez|dieci|tien']
const SIDE = ['front|recto|frente|anverso|vorderseite|vorne|fronte|voorkant', 'back|verso|reverso|dorso|rückseite|hinten|retro|achterkant']
const STARTS = '(?:^|[.;:!?\\n]\\s*|\\s[–—-]\\s)(?:(?:on|in|en|sur|à|auf|em|no|na|op|der|die|de|the|la|el|le|il|a|o)\\s+){0,2}'
const markOf = (i) => new RegExp(`(?:${STARTS}(?:(?:${NOUN}\\s*${i + 1}(?!\\d))${NTH[i] ? `|(?:(?:${NTH[i]})(?:\\s+${NOUN})?)` : ''}${SIDE[i] ? `|(?:${SIDE[i]})` : ''}))(?=\\s*(?:[:.,–—-]|(?:is|es|est|ist|è|é)(?!\\p{L})))\\s*(?:[:.,–—-]|(?:is|es|est|ist|è|é)\\s+(?:the|the cover)?)?\\s*`, 'iu')
/** What a page is about, in a few words of theirs, or null. */
export const subjectOf = (words) => {
  const clause = words.split(/[;!?\n(]|[.:,](?!\d)/)[0].replace(/["“”«»„‘]/g, '').replace(/\s+/g, ' ').trim()
  // (cut at a whole word, and never after one that leads to the next: "sign up at the")
  const short = clause.length > 44 ? clause.slice(0, 44).replace(/\s+\S*$/, '').replace(/(?:\s+\p{L}{1,3})+$/u, '') : clause
  return (short.match(/\p{L}/gu) ?? []).length >= 3 ? short : null
}
export function pageWords(turns, count) {
  const text = [turns].flat().join('\n'), marks = []
  let from = 0
  for (let i = 0; i < count; i += 1) {
    const match = markOf(i).exec(text.slice(from))
    if (!match) break
    marks.push({ start: from + match.index, end: from + match.index + match[0].length })
    // (the stop before the next mark is part of it)
    from = Math.max(marks.at(-1).end - 1, marks.at(-1).start + 1)
  }
  if (marks.length < count) return Array.from({ length: count }, () => null)
  return marks.map(({ end }, i) => { const words = text.slice(end, marks[i + 1]?.start ?? text.length).trim(); return { subject: subjectOf(words), words } })
}

// ---- said -------------------------------------------------------------------------------------------------------------

const fill = (line, values) => line.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '')
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** heads: how the pages that stand are headed. wanted: how many they want in all, when one drawing does not hold them. missing: { subject?, k, sure? } of each page left out; with sure false
 * nobody found it in the words that stand (pagesFound), so it is asked to be looked for and never said to be missing, and made is every page there. around: speechOf. */
export function pagesSaid({ turns, noun, made, asked = made, wanted = asked, heads = [], missing = [], around = '' }) {
  const speech = SPEECH[speechOf([turns].flat().join('\n'), around)], [them, it, one] = speech[noun], about = speech.about
  const unsure = missing.filter(({ sure }) => sure === false)
  if (made >= asked && wanted > asked && !unsure.length) return fill(speech.more, { max: MOST_PAGES, m: made, them })
  const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${speech.and} ${names.at(-1)}` : names[0])
  if (made >= asked && !unsure.length) {
    const named = heads.filter(Boolean)
    return `${fill(speech.here, { m: made, them })}${named.length === made && made > 1 ? `: ${listed(named.map((head) => `“${head}”`))}` : ''}.`
  }
  const words = { them, it, It: capital(it), one, One: capital(one), about, add: fill(speech.add, { it }) }
  const lost = (those) => {
    // (many with nothing to call them by: "slides 2–10")
    const row = those.length > 2 && those.every(({ subject, k }, i) => !subject && k === those[0].k + i)
    const each = row ? [`${them} ${those[0].k}–${those.at(-1).k}`] : those.map(({ subject: s, k }) => (s ? `${it} ${about} ${fill(speech.quote, { s })}` : fill(speech.nth, { it, one, k })))
    const [{ subject: s, k } = {}] = those
    return each.length > 1 || row ? fill(speech.several, { ...words, List: capital(listed(each)) }) : each.length ? fill(s ? speech.lost : speech.numbered, { ...words, s, k }) : ''
  }
  if (!unsure.length) return [fill(speech.some, { m: made, n: wanted, them }), lost(missing)].filter(Boolean).join(' ')
  const quoted = unsure.map(({ subject, words: given }) => fill(speech.quote, { s: subject ?? given })), [{ subject: s }] = unsure
  return [made < asked && (made === 1 || missing.length === asked - made) ? fill(speech.some, { m: made, n: wanted, them }) : `${fill(speech.here, { m: made, them })}.`, lost(missing.filter((page) => !unsure.includes(page))), fill(quoted.length > 1 || !s ? speech.unfounds : speech.unfound, { ...words, s, q: quoted[0], qs: listed(quoted) })].filter(Boolean).join(' ')
}
/** That a request with a page missing costs nothing, for whoever sees to it that it does (metering/context.mjs paidWhenWhole). */
export const uncountedSaid = (turns, around = '') => SPEECH[speechOf([turns].flat().join('\n'), around)].free
/** That one page was drawn and more can be, when it was not sure how many they want. */
export const maybeMoreSaid = (turns, around = '') => SPEECH[speechOf([turns].flat().join('\n'), around)].maybe
/** The same in a language that is known (design/ready/make.mjs). */
export const moreSaid = (lang) => (SPEECH[lang] ?? SPEECH.en).maybe

// ---- "add the page about ...", "go on with the rest" -------------------------------------------------------------------

const ADDING = 'add|draw|añade|agrega|dibuja|ajoute[rz]?|dessine[rz]?|zeichne|ergänze|adicione|adiciona|desenhe|desenha|aggiungi|disegna|teken|voeg'
const AGAIN = 'try|retry|redo|intenta|repite|réessaie|refais|versuche?|refaz|refaça|riprova|rifai|probeer'
const THE = 'the|la|las|el|die|as?|o|de|le|les|une?|eine|uma|una|another|otra|outra|un’altra'
const ONE_OF = 'slides?|pages?|front|back|diapositivas?|diapositives?|láminas?|lâminas?|páginas?|pagine|paginas?|pagina[’\']s|folien?|seiten?|dia(?:[’\']s)?|recto|verso|reverso|rückseite|vorderseite|achterkant|voorkant'
const ADD = new RegExp(`^\\s*(?:please,?\\s+)?(${ADDING}|${AGAIN})\\s+(?:(?:${THE})\\s+)?((?:[^\\s.,:;]+\\s+){0,5}?)(${ONE_OF})(?!\\p{L})\\s*(.*)$`, 'iu')
const GO_ON = /^\s*(?:please\s+)?(?:go on|carry on|continue|keep going|sigue|continúa|mach weiter|weiter|continua|ga (?:verder|door)|(?:make |draw |add |and )?the rest)(?:\s+(?:with|con|avec|mit|com|met)(?:\s+\p{L}+){1,3})?(?:,? please)?\s*[.!]*\s*$/iu
const YES = /^\s*(?:yes|yeah|yep|sure|ok(?:ay)?|do (?:it|that)|go ahead|sí|si|vale|claro|oui|d’accord|d'accord|ja|gerne|gern|sim|pode ser|sì|va bene|graag)(?:,? (?:please|do(?: it)?|add (?:it|them)|por favor|gracias|s’il (?:te|vous) plaît|bitte|per favore|graag))?\s*[.!]*\s*$/iu
// said of the page itself, before it or behind it: "the missing slide", "las páginas que faltan"; never "the missing comma on slide 1"
const LACKS = '(?:missing|remaining|faltan?|manquante?s?|manquent?|manque|fehlende[nr]?|fehlen|fehlt|faltam?|mancano?|mancante|mancanti|ontbrekende|ontbreekt|ontbreken)'
const MISSING = [new RegExp(`(?:^|\\s)${LACKS}$`, 'iu'), new RegExp(`^(?:(?:that|which|que|qui|che|die)\\s+(?:(?:is|are|was|were)\\s+)?(?:still\\s+)?)?${LACKS}$`, 'iu')]
const ABOUT = /^(?:about|on|for|with|sobre|de|con|sur|über|mit|zu|su|di|over|met)\s+/iu
const SUBJECT = /^(?:about|sobre|sur|über|zum?|zur|su|sulle?|sulla|over)\s+/iu
const PLACED = /(?<!\p{L})(?:to|on|in|around|of|from|over|under|a|en|sur|auf|um|em|su|op|number|border|title)(?!\p{L})/iu
const PLEASE = /^,?\s*(?:please|bitte|por favor|s’il (?:te|vous) plaît|per favore|alsjeblieft)(?=[\s,]|$)[\s,]*/iu
// (from the end, each letter once: a long run of blanks or commas costs no more than a short one)
const POLITE = /(?:please|again|too|otra vez|por favor|bitte|noch ?mal|encore|de nouveau|s’il (?:te|vous) plaît|di nuovo|opnieuw|de novo)$/iu
const without = (text, form) => { let end = text.length; while (end && form.test(text[end - 1])) end -= 1; return text.slice(0, end) }
const withoutPolite = (text) => without(without(text, /[\s.!]/).replace(POLITE, ''), /[\s,]/)
/** The figures of a text, a small number only with the word before it ("step 2": alone it is the page's own). Each word is read once. */
function figuresIn(text) {
  const found = []
  let before = ''
  for (const [word] of String(text ?? '').toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    const at = word.search(/\p{N}/u)
    if (at < 0) { before = word; continue }
    // ("a4" by itself is the letter and its number, behind a word it is one figure)
    const figure = before ? word : word.slice(at)
    found.push(/^\p{N}{1,2}$/u.test(figure) ? `${before || word.slice(0, at)} ${figure}` : figure)
    before = ''
  }
  return found
}
const PAGE_AT = /^(design-page(?:-of\d+)?)(?:-(\d{1,3}))?$/
const SMALL = new Set(Object.values(SPEECH).flatMap(({ common }) => common.split(' ')))
const wordsIn = (text) => new Set((String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((word) => !SMALL.has(word)))
const inBoth = (a, b) => [...a].filter((word) => b.has(word)).length
/** Whether what stands on a page is what they gave for one: half of its words at least. */
export const saysTheSame = (text, given) => { const theirs = wordsIn(given); return theirs.size > 0 && inBoth(theirs, wordsIn(text)) * 2 >= theirs.size }

/**
 * Which page each thing they asked for stands on. Pages move when the agent puts a cover before them, an agenda, or two for one thing, so
 * the words a page bears say it first; a page said in other words is known by its place between those, and by its own id where nothing else is.
 *   sheets: every page of the drawing in its order, { id, text, ok } (ok: somebody can use it). pages: [{ id }] as asked for. given: the words for each, or null.
 *   others: a page of any other name stands for one never drawn, where no words tell.
 * → [{ i, sure }] of the ones that do not stand. sure: its page is empty, unreadable or left out; else its words were only not found.
 */
export function pagesFound(sheets, pages, given, { others = true } = {}) {
  // ("prices for adults", "prices for children": what they share tells nothing, so a word or a figure only that one has must be there too)
  const marks = (text) => new Set([...wordsIn(text), ...figuresIn(text)]), all = pages.map((_, i) => marks(given[i]))
  const own = all.map((words, i) => [...words].filter((word) => !all.some((others, k) => k !== i && others.has(word)))), alike = (i) => own[i].length > 0 && own[i].length < all[i].size
  const says = sheets.map(({ text }) => { const there = marks(text); return pages.flatMap((_, i) => ((alike(i) ? own[i].some((word) => there.has(word)) && inBoth(all[i], there) * 2 >= all[i].size : saysTheSame(text, given[i])) ? [i] : [])) }), at = pages.map(() => -1), used = new Set()
  const take = (i, n) => { if (n >= 0) { at[i] = n; used.add(n) } }
  // (a page with the words of several is an agenda or a summary, and tells nothing)
  for (const fits of [(n, id) => sheets[n].ok && sheets[n].id === id, (n) => sheets[n].ok, () => true]) for (const [i, { id }] of pages.entries()) if (at[i] < 0) take(i, says.findIndex((said, n) => said.length === 1 && said[0] === i && !used.has(n) && fits(n, id)))
  const known = at.map((n) => n >= 0), doubt = new Set()
  // (a page with the words of another alone is not this one)
  const near = (n, i) => !given[i] || !says[n].some((k) => known[k]) || inBoth(wordsIn(given[i]), wordsIn(sheets[n].text)) > 0
  if (known.some(Boolean)) for (let i = 0; i < pages.length; i += 1) {
    if (known[i]) continue
    let end = i
    while (end + 1 < pages.length && !known[end + 1]) end += 1
    const run = pages.map((_, k) => k).slice(i, end + 1), from = i ? at[i - 1] : -1, next = at[end + 1] ?? sheets.length, to = next > from ? next : sheets.length
    // what lies between the ones known; a second page about one of those only where no other is left, and it has a word of these too
    const between = sheets.map((_, n) => n).filter((n) => n > from && n < to && !used.has(n)), free = between.filter((n) => !says[n].some((k) => known[k]) || says[n].some((k) => run.includes(k) && says[n].length < pages.length))
    const pool = free.length < run.length ? between.filter((n) => free.includes(n) || run.some((k) => near(n, k))) : free, useless = pool.filter((n) => !sheets[n].ok)
    const these = useless.length >= run.length ? useless.slice(0, run.length) : pool.length > run.length ? (i ? pool.slice(0, run.length) : pool.slice(-run.length)) : pool
    // (fewer than there should be: each by its own id, the rest in their order)
    const left = these.filter((n) => these.length === run.length || !run.some((k) => pages[k].id === sheets[n].id && (take(k, n), true)))
    for (const k of run) if (at[k] < 0 && left.length) take(k, left.shift())
    // (one of the others there may be it, said in other words; and with a page there that nobody can use, one that seems to stand may be the one lost)
    const spare = free.filter((n) => !used.has(n)), told = (k) => at[k] < 0 || says[at[k]].includes(k)
    for (const k of run) if (!told(k) && spare.some((n) => sheets[n].ok !== sheets[at[k]].ok)) doubt.add(k)
    i = end
  }
  for (const [i, { id }] of pages.entries()) if (at[i] < 0) take(i, sheets.findIndex((sheet, n) => sheet.id === id && !used.has(n) && near(n, i)))
  if (others && !known.some(Boolean)) for (const i of pages.keys()) if (at[i] < 0) take(i, sheets.findIndex(({ id, ok }, n) => ok && !used.has(n) && !pages.some((page) => page.id === id)))
  const stranger = !known.some(Boolean) && sheets.some(({ ok }, n) => ok && !used.has(n))
  const gone = pages.flatMap((_, i) => (sheets[at[i]]?.ok && !doubt.has(i) ? [] : [i])), fewer = sheets.filter(({ ok }) => ok).length + gone.length <= pages.length
  // (one is gone for sure where fewer stand; which one, only where each that stands says what it is)
  const plain = sheets.every(({ ok }, n) => !ok || says[n].length === 1)
  // (a page nobody can use is never passed over: with none found gone, the point nearest to its place, from the nearer end, whose words stand nowhere)
  const blank = gone.length || !given.some(Boolean) ? -1 : sheets.findIndex(({ ok }) => !ok), place = blank * 2 < sheets.length ? blank : pages.length - sheets.length + blank
  const open = blank < 0 ? [] : [...pages.keys()].filter((i) => !says[at[i]].includes(i)).toSorted((a, b) => Math.abs(a - place) - Math.abs(b - place))
  if (open.length) return [{ i: open[0], sure: false }]
  return gone.map((i) => ({ i, sure: !given[i] || (fewer && plain) || (at[i] >= 0 && !doubt.has(i) && !stranger) }))
}

/** The number (from 0) of the page a sentence points at: "slide 2", "the second page", "the back"; or null. */
function pointedAt(before, noun, after) {
  const number = /^(\d{1,3})(?!\d)/.exec(after)
  if (number) return { i: Number(number[1]) - 1, rest: after.slice(number[0].length).replace(PLEASE, '') }
  // ("slide two")
  const spelled = NTH.findIndex((names) => new RegExp(`^(?:${names})(?!\\p{L})`, 'iu').test(after))
  if (spelled >= 0) return { i: spelled, rest: after.replace(/^\p{L}+/u, '').replace(PLEASE, '') }
  const side = SIDE.findIndex((names) => new RegExp(`^(?:${names})$`, 'iu').test(noun))
  if (side >= 0) return { i: side, rest: after }
  const nth = ORDINALS.findIndex((names) => new RegExp(`(?<!\\p{L})(?:${names})(?!\\p{L})`, 'iu').test(before))
  return nth >= 0 ? { i: nth, rest: after } : null
}
/** What was offered in a reply, as sentences to say: what stands in its quotation marks. */
// (in German the mark that opens in English closes)
const offered = (reply) => [...String(reply ?? '').matchAll(/„\s?([^„“]+?)\s?“|“\s?([^“”]+?)\s?”|«\s?([^«»]+?)\s?»|‘\s?(.+?)\s?’(?!\p{L})/gu)].map((match) => match.slice(1).find(Boolean)).toReversed()

/**
 * The pages such a sentence asks for, of a request whose others stand on the slate: the ones left out of it, or a new one about
 * something else ("add the slide about parking"). A change to a page that is there is never one. "yes" to the offer is the offer's own sentence.
 * → { label, asked, pages: [{ id, label, about, x, y, width, height, said }] } | null
 */
export function pageAdded({ message, history = [], board = null }) {
  // (several blanks read as one; an end of line stays one)
  const text = String(message ?? '').replace(/[^\S\n\r\u2028\u2029]+/g, ' ')
  if (YES.test(text)) { for (const words of offered((history ?? []).at(-1)?.reply)) { const found = YES.test(words) ? null : pageAdded({ message: words, history, board }); if (found) return found } return null }
  const match = ADD.exec(text), rest = !match && GO_ON.test(text)
  if (!match && !rest) return null
  // the request the pages were made for: said in this talk, or what the start conversation planned
  const before = [board?.options?.startTalk?.drawBrief, ...(history ?? []).map((turn) => turn?.message)].filter((words) => typeof words === 'string')
  const from = before.toReversed().map((words) => {
    const { turns } = briefTurns(words), label = /^Draw an? ([^:,]+):/.exec(words)?.[1]?.toLowerCase() ?? null
    const spec = designSpec(turns, designOf(label ?? 'slide'))
    return spec?.asked ? { label: label ?? 'slide', turns, spec } : null
  }).find(Boolean)
  if (!from) return null
  const { spec, turns, label } = from, total = spec.wanted ?? spec.asked, names = total === spec.asked ? spec.pieces.map((piece) => piece.label) : pageNames(label, { count: total })
  const there = (board?.nodes ?? []).map(({ options }) => ({ o: options, at: PAGE_AT.exec(options?.id ?? '') })).filter(({ at }) => at).map(({ o, at }) => ({ o, base: at[1], n: Number(at[2] ?? 1) }))
  const base = there.at(-1)?.base, its = there.filter((one) => one.base === base)
  if (!its.length) return null
  const words = pageWords(turns, total)
  // which of them stand: by what is on the pages there, whose numbers a cover before them moves (pagesFound), else by their numbers
  const boxAt = ({ o }) => ({ x: Number(o.xPos), y: Number(o.yPos), w: Number(o.width), h: Number(o.height) })
  const textOn = (sheet) => { const p = boxAt(sheet); return board.nodes.map(({ options: o }) => ({ text: o?.text, x: Number(o?.xPos) + Number(o?.width) / 2, y: Number(o?.yPos) + Number(o?.height) / 2 })).filter(({ text: said, x, y }) => said && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h).map(({ text: said }) => said).join(' ') }
  const gone = pagesFound(its.map((sheet) => ({ id: `${base}-${sheet.n}`, text: words.some(Boolean) ? textOn(sheet) : '', ok: true })), names.map((_, i) => ({ id: `${base}-${i + 1}` })), words.map((given) => given?.words), { others: false }).map(({ i }) => i)
  // (a number another page has by now: the first that is free)
  const taken = new Set(its.map(({ n }) => n)), numbered = (i) => { let n = i; if (taken.has(i + 1)) for (n = 0; taken.has(n + 1);) n += 1; taken.add(n + 1); return n }
  const page = (i, about) => { const { o, n } = its[0], place = numbered(i), width = Number(o.width), height = Number(o.height); return { ...spec.page, width, height, asked: true, id: `${base}-${place + 1}`, label: names[i] ?? `${label}, page ${i + 1}`, about, x: Number(o.xPos) + (place + 1 - n) * (width + 80), y: Number(o.yPos) } }
  const these = (list) => (list.length ? { label, asked: turns.join('\n'), pages: list.map((i) => page(i, words[i]?.words ?? null)) } : null)
  if (rest) return these(gone.slice(0, MOST_PAGES))
  const [, verb, first, noun, last] = match, lead = first.trim(), tail = withoutPolite(last), again = new RegExp(`^(?:${AGAIN})$`, 'iu').test(verb)
  if (!(tail && lead && MISSING[0].test(lead)) && (MISSING[0].test(lead) || MISSING[1].test(tail))) return these(gone.slice(0, MOST_PAGES))
  const at = pointedAt(lead, noun, tail)
  if (at) return !PLACED.test(lead) && gone.includes(at.i) && (/^\s*(?:$|[:,(–—-])/u.test(at.rest) || ABOUT.test(at.rest.trim())) ? these([at.i]) : null
  const named = ABOUT.test(tail) ? wordsIn(tail.replace(ABOUT, '')) : !tail && lead && !PLACED.test(lead) ? wordsIn(lead) : null
  if (!named) return !tail && !lead && gone.length === 1 ? these(gone) : null
  if (!named.size) return null
  const fits = (i) => inBoth(named, wordsIn(words[i]?.words)), best = gone.reduce((top, i) => (fits(i) > top.n ? { i, n: fits(i) } : top), { i: -1, n: 0 })
  // (a page that stands and has more of these words is the one they mean)
  if (best.n && names.some((_, i) => !gone.includes(i) && fits(i) > best.n)) return null
  if (best.n) return these([best.i])
  // (said in another language than the request: its words are not to be found there)
  if (gone.length === 1 && speechOf(text) !== speechOf(turns.join('\n'))) return these(gone)
  // about something nobody has a page for yet: a page of its own after the others
  if (again || !SUBJECT.test(tail) || names.some((_, i) => !gone.includes(i) && fits(i))) return null
  const next = Math.max(total, ...its.map(({ n }) => n))
  return { label, asked: turns.join('\n'), pages: [page(next, tail.replace(SUBJECT, ''))] }
}
