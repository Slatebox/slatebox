// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What somebody asks to keep off a page: "do not print my number", "leave Karen out of it", "nicht meine Adresse". The agent that writes the
// page reads all they wrote, and names in its answer what they hold back, with their own words for it (server/design/ready/ask.mjs keepOff).
// It understands every way to say so. Here is what code does with that:
//
//   heldBack({ messages, keepOff, mayPrint, before, beside })   what is kept off: { values: [{ value, sort }], wishes: [their words], open, unsure }
//   unheld(text, held)     their words without it, for what a page owes them and for a page made without the agent
//   offPage(text, held, known)   a line of a page without it: the value alone goes, never the day or the sentence round it. What is no number,
//                          address or name ("the gym", "$8") goes with its own part of the line, or stays where it is: no word is cut out of it
//   openOn({ texts, messages, held })   a number, an e-mail or a street of theirs that stands on the page while a sentence of theirs may speak of
//                          keeping it off, and nobody named it: the agent is asked about that value alone (server/design/held.mjs mayStand)
//   standsIn(value, text)  whether it stands there, compared as a number, an address, a name: 555-0133 and (612) 555-0133 are one
//
// A net lies under the agent: the plain cases are read here too, so that a page cannot slip when it forgets one. They are "don't print" with
// their own number, e-mail or address right beside it, or with "it" right behind the number, and a thing of theirs that is called private
// (held-private.mjs). Nothing else is guessed at.
//
// What was held back comes on again (mayPrint) only when the agent says so and their words, said later, ask for that very thing. An icon of a
// phone, "everything but my number" or a new page never do. Pure.
import { CONTACT } from './facts.mjs'
import { ALLOW, AWAY, MAY_SPEAK, NOT_OFF, WISH, WITHOUT_MY, FOR_US, KEPT_SO, TAKES, PAPER, TIRED, LOOKS, ONLY, MAYBE_PRIVATE } from './held-words.mjs'
import { NOT_SHOWN, ONLY_PRIVATE, priceWritten, privateReader } from './held-private.mjs'

const WISHES = new RegExp(WISH.source, 'giu')
const NUMBER = "(?:(?:phone|cell|mobile|telephone|contact|private|home) ){0,2}numbers?(?! (?:of(?!\\p{L})|\\d{1,3}(?!\\d)))|(?:phone|cell|mobile|telephone)(?! (?:case|shop|store|repair|bank|icon|picture|booth))|digits|(?:telefon|handy|mobil)?nummer(?! \\d{1,3}(?!\\d))|telefon|handy|n[úu]mero(?: de (?:tel[ée]fono|telefone|celular|m[óo]vil))?(?! (?:de(?!\\p{L})|\\d{1,3}(?!\\d)))|tel[ée]fono|celular|num[ée]ro(?: de (?:t[ée]l[ée]phone|portable))?(?! (?:de(?!\\p{L})|\\d{1,3}(?!\\d)))|t[ée]l[ée]phone|telefone"
const MAILS = "e-?mails?(?: address)?|(?:e-?)?mail-?adresse|correo(?: electr[óo]nico)?|adresse (?:e-?mail|[ée]lectronique)|courriel|endere[çc]o de e-?mail"
const STREETS = "(?:home |street |postal )?address|adresse|anschrift|direcci[óo]n|domicilio|endere[çc]o|indirizzo"
const THING = `(?:${MAILS}|${NUMBER}|${STREETS})(?!\\p{L})`
const POSS = "my|our|meine?[nrs]?|unsere?[nrs]?|mi|nuestr[oa]|mon|ma|notre|(?:o |a )?(?:meu|minha|nosso|nossa)|mio|mia|nostro", POINTS = "that|this|diese[rsn]?|es[ea]|est[ea]|ce|cette|ess[ea]"
const WHOSE = `(?:(?:${POSS}|${POINTS}|the|die|das|der|el|la|le|o) (?:own |private |eigene )?|l['’])`
// ("my number or my e-mail": both of them)
const THINGS = new RegExp(`(?<!\\p{L})${WHOSE}${THING}(?:,? (?:or|and|nor|oder|und|noch|o|y|e|ni|ou|et|nem) (?:${WHOSE})?${THING}){0,3}`, 'iu'), MINE_IS = new RegExp(`(?<!\\p{L})(?:${POSS}) (?:own |private |eigene )?${THING}`, 'giu')
const LISTED = new RegExp(`^\\s*(?:(?:or|and|nor|oder|und|o|y|ni|ou|et|e|nem) )?${THINGS.source}\\s*[.,!?;]*\\s*$`, 'iu')
const re = (words) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu'), MAIL = re(MAILS), PHONE = re(NUMBER), STREET = re(STREETS), DEICTIC = new RegExp(`^(?:${POINTS}) `, 'iu')
export const sortsIn = (said) => sortsOf(said)
const sortsOf = (said) => { const rest = said.replace(new RegExp(MAIL.source, 'giu'), ' '), more = rest.replace(new RegExp(STREET.source, 'giu'), ' '); return [...(MAIL.test(said) ? ['email'] : []), ...(STREET.test(rest) ? ['address'] : []), ...(PHONE.test(more) ? ['number'] : [])] }
// ("don't show the number twice", "not too small": how it is printed)
const HOW = /^\s*(?:twice|again|two times|at the (?:top|bottom)|(?:so|too|very|tan|demasiado|muy|trop|aussi|t[ãa]o|muito) \p{L}+|in (?:small|big|large|tiny|bold|red|italics)|in the (?:title|headline|heading)|with|zweimal|doppelt|(?:so|zu) (?:klein|groß)|oben|unten|dos veces|arriba|abajo|deux fois|en (?:haut|bas|petit|gros)|duas vezes|no topo)(?!\p{L})/iu
const TOO = /(?<!\p{L})nicht (?:so|zu|zweimal|doppelt|oben|unten)(?!\p{L})/iu
// a wish that is none: "if you print my number", "print everything but my number", "a line where my number goes"
const UNSURE = /^\s*(?:and |but |so )?(?:if|when|did|has|have|had|why|who|where|wenn|falls|hast|habt|haben|warum|wer|si|cuando|por qu[ée]|quando|se|pourquoi|as-tu|avez-vous|tu as|vous avez)(?!\p{L})|(?<=\p{L}[^.]{0,3})(?<!\p{L})(?:but|where|instead|aber|pero|mais|mas|sondern|sino)(?!\p{L})|(?<!\p{L})(?:without|ohne|sin|sans|sem|senza|off|except|apart from|aside from|other than|rather than|in place of|instead of|außer|bis auf|statt|anstatt|anstelle|wo|menos|excepto|salvo|en (?:lugar|vez) de|donde|sauf|excepté|au lieu|à la place|où|exceto|em vez|no lugar|onde|tranne|invece)(?!\p{L})/iu
const NEGATED = /(?<!\p{L})(?:not|never|no|nobody|none|nicht|keine?[nrs]?|nie|niemals|nunca|jamás|jamais|ne|pas|n[ãa]o|nem|non|mai)(?!\p{L})|n['’]t(?!\p{L})|(?<!\p{L})dont(?!\p{L})|(?<!\p{L})n['’](?=\p{L})/iu
const WITHOUT = /(?<!\p{L})(?:without|ohne|sin|sans|sem|senza)(?!\p{L})/iu
const AFTER_ALL = /(?<!\p{L})(?:after all|anyway|doch|finalement|al final|despu[ée]s de todo|afinal|no fim(?: das contas)?|alla fine)(?!\p{L})/iu
// ("do not print it": what they said right before)
const IT = /(?<!\p{L})(?:print|publish|show|put|include|list|add|share|give out|write|mention|use|post) (?:it|them|(?:that|this)(?: one)?(?=\s*(?:$|[.,;!?]|(?:on|in|at|to)(?!\p{L}))))(?!\p{L})|(?<!\p{L})no l[oa]s? \p{L}|(?<!\p{L})n(?:e l[ea]s? |e l['’])\p{L}|(?<!\p{L})não [oa]s? \p{L}|(?<!\p{L})(?:sie|ihn|es|das|die) (?:bitte |auch )?nicht(?!\p{L})/iu
// (nothing behind "do not print" but where, and please)
const LITTLE = new Set('please bitte por favor s il vous te plaît plait and but so aber pero mais mas also just y e et und on in at of the a an my our this that it auf dem den der die das ein einen im el la en del un una sur le l dans une au no na nos do da um uma flyer poster page card invitation sign menu banner newsletter post design slate plakat einladung karte seite cartel volante folleto invitación tarjeta página affiche invitation carte cartaz panfleto folheto convite cartão'.split(' '))
const TELLS = /(?<!\p{L})(?:mention|say|tell|erwähn\p{L}*|mencion\p{L}*|mentionn\p{L}*|menzion\p{L}*)(?!\p{L})/iu
// ("Mia's number" is a girl's, and "mia" is Italian for mine)
const MINE = new RegExp(`^\\s*(?:and |but |so |ps:? |btw,? )?(?:${POSS})(?!\\p{L}|['’]s(?!\\p{L}))`, 'iu')
const LIVES = /(?<!\p{L})(?:i|we) (?:live|am|are) at(?!\p{L})|(?<!\p{L})(?:ich|wir) wohnen? |(?<!\p{L})viv(?:o|imos) en|(?<!\p{L})(?:j['’]habite|nous habitons)|(?<!\p{L})mor(?:o|amos) (?:na|no|em)/iu
const CALLS = "(?:call|text|phone|ring|e-?mail|write|contact|reach|rsvp|ask|tel|anruf\\p{L}*|ruft?|llam\\p{L}*|appel\\p{L}*|lig\\p{L}*|chiam\\p{L}*)"
const LEAD = `(?:(?:(?:or|and|oder|und|ou|y|e|et|at|on|under|unter|al|au|para) )?(?:${CALLS}(?: or ${CALLS})?[.:]?(?: (?:me|us|to|at|on|by|an|uns|mich|unter|al|au|para|\\p{Lu}\\p{L}{1,24})){0,4}\\s?:?\\s?)?)?`
// Somebody else's: "call the school at", "Mia's number is", "Front desk: ". "Call me at" and "for tickets call" are their own.
const OTHERS = new RegExp(`(?<!\\p{L})${CALLS} (?:to |a |à |para )?(?:the |our |die |das |den |la |el |le |a |o |l['’])?(?!(?:me|us|at|on|by|or|and|now|today|for|to|with|info|my|the|our|uns|mich|unter|an|al|au|para|pour|a|à|o|le|la|el|les|no|n[ou]s|[^\\p{L}])(?!\\p{L}))\\p{L}{2,24}(?!\\p{L})(?=[^@]{0,24}$)|\\p{L}['’]s (?:(?:phone|cell|mobile) )?number|(?<!\\p{L})(?:the|die|der|das|la|el|le|o) \\p{L}{2,24} (?:phone|number|nummer) is|^\\s*(?:(?:the|our|die|der|das|la|el|le|a|o) )?(?!(?:${CALLS}|phone|cell|mobile|telefon|telephone|number|contact|info\\p{L}*|questions?|fragen|preguntas|d[úu]vidas|nummer|e-?mail|mail|n[úu]mero|num[ée]ro|t[ée]l(?:[ée]phone)?|tel[ée]fono|telefone|cel|fon|ph|kontakt|contacto|contato)(?!\\p{L}))\\p{L}{2,24}(?: \\p{L}{2,24}){0,3}:? ?$`, 'iu')

/** Each clause of a text with the mark behind it: a comma or a dot inside a number, and the dot of "9. August", part nothing. */
const clausesOf = (text) => String(text).match(CLAUSE) ?? [String(text)]
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flat = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), realWords = (text) => (text.match(/\p{L}{3,}/gu) ?? []).length

// ---- a value: how it is told apart, and every way it may be written
// (a word with several @ in it is no address, and a long row without a space would be read again from each letter)
const readable = (text) => (text.length > 120 || text.includes('@') ? text.split(/(\s+)/).map((word) => (word.length > 120 || word.split('@').length > 2 ? ' '.repeat(word.length) : word)).join('') : text)
const CONTACTS = new RegExp(CONTACT.source, 'giu')
const WAY = { street: 'street|st', avenue: 'avenue|ave', road: 'road|rd', drive: 'drive|dr', lane: 'lane|ln', boulevard: 'boulevard|blvd', court: 'court|ct', place: 'place|pl', square: 'square|sq', straße: 'straße|strasse|str', highway: 'highway|hwy' }, wayOf = (word) => Object.values(WAY).find((ways) => ways.split('|').includes(word.toLowerCase()))
const PLACE = /(?<![\p{L}\d:.,/-])\d{1,5}[a-z]?,? (?:(?:rue|bis|ter|de|du|la|des|le|N|S|E|W)\.? ){0,3}\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*){0,3}|(?<!\p{L})(?:\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|platz|gasse|allee|ring|damm)|(?:Calle|Avenida|Rua|Plaza|Praça|Via|Carrera|Paseo) (?:\p{L}+ ){0,3}\p{L}+)[ ,]+\d{1,4}[a-z]?(?![\p{L}\d])/gu
// (a whole word: "12 Main" and "Hauptstr. 12" begin like a month and an hour and are neither)
const MONTH = /^(?:jan(?:uary|uar|vier|eiro)?|feb(?:ruary|ruar|rero)?|f[ée]v(?:rier|ereiro)?|mar(?:ch|zo|s|[çc]o)?|m[äa]r(?:z)?|apr(?:il)?|avr(?:il)?|abr(?:il)?|may(?:o)?|mai(?:o)?|june?|juni|juin|jun(?:io|ho)|july?|juli|juillet|jul(?:io|ho)|aug(?:ust)?|ago(?:sto)?|ao[ûu]t|sept?(?:ember|iembre|embre)?|set(?:embro)?|oct(?:ober|ubre|obre)?|okt(?:ober)?|out(?:ubro)?|nov(?:ember|iembre|embre|embro)?|dec(?:ember)?|dez(?:ember|embro)?|dic(?:iembre)?|d[ée]c(?:embre)?|ene(?:ro)?|am|pm|uhr|h)(?!\p{L})/iu
const WEEKDAY = /^(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?|(?:mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|sonnabends?|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|segunda|ter[çc]a|quarta|quinta|sexta|today|tonight|tomorrow|heute|morgen|hoy|ma[ñn]ana|demain|hoje|amanh[ãa])$/iu
const CLAUSE = new RegExp(`(?:[^.!?;,\\n]|[.,](?=\\S)|(?<=\\d)\\.(?=\\s${MONTH.source.slice(1).replace('|am|pm|uhr|h)', ')')}))+(?:[.!?;,\\n]+\\s*|$)`, 'giu')
const placesIn = (text) => [...String(text).matchAll(PLACE)].map(([found]) => found.trim()).filter((found) => !MONTH.test(found.replace(/^\d+[a-z]?,? /i, '')) || wayOf(found.split(' ').at(-1).replace('.', '')))
const contactsIn = (text) => [...readable(text).matchAll(CONTACTS)].map(([found]) => found).filter((found) => /@/.test(found) || !/\p{L}/u.test(found)).map((value) => ({ value, sort: value.includes('@') ? 'email' : 'number' }))
/** The figures of a number that say whose it is: without the country and the 0 in front of the town. */
const figures = (contact) => { const plus = /^\s*\+(\d{1,3})[\s.()-]/.exec(contact), all = (plus ? contact.slice(plus[0].length) : contact).replace(/\D/g, ''); return all.length === 11 && all[0] === '1' ? all.slice(1) : all.replace(/^0+/, '') }
/** What sort of thing it is, by itself. A name is one to four words that begin with a capital. */
export function sortOf(value) {
  const text = String(value).trim()
  if (/^[^\s@]+@[^\s@]+$/.test(text)) return 'email'
  if (/^[+(]?\d[\d\s().\-/]*$/.test(text) && text.replace(/\D/g, '').length >= 6) return 'number'
  if (placesIn(text).some((one) => text.startsWith(one))) return 'address'
  return /^\p{Lu}[\p{L}'’.-]*(?: (?:(?:de|da|di|do|von|van|del|la|le) )?\p{Lu}[\p{L}'’.-]*){0,3}$/u.test(text) && !/['’]s /.test(text) ? 'name' : 'words'
}
// ("12 Oak St. Karen bakes": a street, and no Saint Karen)
const BEFORE = '(?<!(?<!\\p{L})(?:Santa|Santo|San|Saint|Sainte|(?<!\\d[a-z]? (?:\\p{Lu}[\\p{L}\'’.-]*\\s){1,3})St\\.?|Ste\\.?|Sankt|São|Plaza|Plazuela|Calle|Avenida|Parque|Iglesia|Colegio|Escuela|Rue|Place|Église|École|Rua|Praça|Igreja|Escola|Platz)[\\s-](?:(?:de|da|do|del|di|dos|das|la|las|los|el|der|des|du)\\s){0,2})'
const SITES = 'Church|Chapel|Street|Avenue|Road|Square|School|College|University|Center|Centre|Library|Museum|Hospital|Studio|Theater|Theatre|Beach|Island|County|Day', SURNAMES = 'Park|Hall|Lane|Lake|Falls|Bay', PERSON = "(?<!\\p{L})(?:[Ww]ith|[Bb]y|[Ff]or|[Mm]it|[Vv]on|[Cc]on|[Pp]or|[Aa]vec|[Pp]ar|[Cc]om)"
/** Every way it may be written, as a pattern. */
function written(value, sort, but, family) {
  if (sort === 'email') return `(?<![\\p{L}\\d._%+-])${escaped(value)}(?![\\p{L}\\d])`
  if (sort === 'number') {
    const own = figures(value), row = (digits) => [...digits].join('[\\s().\\-\\/]{0,3}'), town = "(?:\\+\\d{1,3}[\\s.\\-]{0,2}(?:\\(0\\)\\s?)?|1[\\s.\\-])?(?:\\(\\d{2,4}\\)\\s?|\\d{3}[\\s.\\-])?\\(?0?"
    return `(?<![\\d\\p{Sc}])(?<!\\d[.,:])${town}(?:${[own, ...(own.length === 10 ? [own.slice(3)] : [])].map(row).join('|')})(?!\\d)`
  }
  if (sort === 'address') {
    const words = value.split(/[\s,.]+/).filter(Boolean), last = words.findIndex((word, i) => i > 0 && wayOf(word)), core = last > 0 ? words.slice(0, last) : words, rest = last > 0 ? words.slice(last + 1) : []
    const one = (word) => { const way = /^(.{3,})(?:straße|strasse|str)$/iu.exec(word); return way ? `${escaped(way[1])}(?:straße|strasse|str\\.?)` : escaped(word) }
    return `(?<![\\p{L}\\d])${core.map(one).join('[\\s,.]+')}${last > 0 ? `(?:[\\s,]+(?:${wayOf(words[last])})\\.?(?!\\p{L}))?` : `(?:\\s+(?:${Object.values(WAY).join('|')})\\.?(?!\\p{L}))?`}${rest.length ? `(?:[\\s,.]+${rest.map(one).join('[\\s,.]+')})?` : ''}(?![\\p{L}\\d])`
  }
  if (sort === 'price') return priceWritten(value)
  const words = value.trim().split(/\s+/).map(escaped)
  if (sort !== 'name') return `(?<![\\p{L}\\d])${words.join('\\s+')}(?![\\p{L}\\d]|[.,]\\d)`
  // ("June 5", "9. August", "in May" are a day and a month, whoever is called so)
  const month = words.length === 1 && MONTH.test(value) ? ["(?<!\\d(?:st|nd|rd|th|er|\\.|º)?\\s(?:of\\s|de\\s)?)(?<!(?<!\\p{L})(?:[Ii]n|[Ii]m|[Ee]n|[Ee]m|[Tt]his|[Nn]ext|[Ll]ast|[Ee]very|[Aa]ll|[Ss]ince|[Uu]ntil|[Tt]ill|[Ee]arly|[Ll]ate|[Mm]id|Anfang|Ende|Mitte|[Aa]b|[Bb]is|[Ss]eit)\\s(?:\\p{Lu}\\p{L}{2,9}\\s(?:and|or|und|oder|y|o|et|ou|e)\\s)?)(?<!\\p{Lu}\\p{L}{2,9}(?:\\s?[–-]\\s?|\\s(?:to|through|bis)\\s))", '(?!\\.?,?\\s\\d|\\s?[–-]\\s?\\p{Lu}|\\s(?:to|through|bis)\\s\\p{Lu})'] : ['', '']
  // (Grace is not Grace Church, nor what they wrote of as a place: placesOf. "With Grace Miller" is her, whatever is called so)
  const spared = (but ?? []).map(({ pre, post }) => `(?!${pre ? `(?<=(?<!\\p{L})${escaped(pre)}\\s)` : `(?<!${PERSON}\\s)`}${words[0]}${post ? `\\s+${escaped(post)}(?!\\p{L})` : ''})`).join('') + (words.length === 1 ? `(?!${words[0]}\\s+(?:\\p{Lu}[\\p{L}'’-]*\\s+)?(?:${SITES})(?!\\p{L}))(?!${words[0]}\\s+\\p{Lu}[\\p{L}'’-]*\\s+(?:${SURNAMES})(?!\\p{L}))(?!(?<!${PERSON}\\s)${words[0]}\\s+(?:${SURNAMES})(?!\\p{L}))` : '')
  // ("Karen Bell", or Karen alone. Karen Hall is somebody or something else)
  const placed = words.length === 1 ? BEFORE : ''
  const name = words.length > 1 ? `(?:${words.join('\\s+')}(?!\\s+(?:${SITES}|${SURNAMES})(?!\\p{L}))|${words[0]}(?! \\p{Lu}))` : `${words[0]}${family?.length ? `(?:\\s+(?:${family.map(escaped).join('|')})(?!\\p{L}))?` : ''}(?:(?<=${PERSON}\\s${words[0]})\\s+(?:${SURNAMES})(?!\\p{L}))?`
  return `(?<![\\p{L}\\d@._-])${month[0]}${placed}${spared}${name}(?:['’]s?(?!\\p{L}))?(?![\\p{L}\\d@_-]|\\.\\p{L})${month[1]}`
}
const patternOf = ({ value, sort, but, family }, before = '', behind = '') => new RegExp(`${before}${written(value, sort, but, family)}${behind}`, sort === 'name' ? 'gu' : 'giu')
export const standsIn = (one, text) => { const it = typeof one === 'string' ? { value: one, sort: sortOf(one) } : one; return patternOf(it).test(String(text ?? '')) }
const PLACED = /(?<!\p{L})(?:(?:at|in|near|im|am|en|em|na|no|à|au)(?: (?:the|der|dem|la|el|le|o|a))?|the|in der)$/iu, CAPITAL = /^\p{Lu}[\p{L}'’-]*$/u
/** The places in their words that have this name in them: "at Grace Church", "the Ann Arbor plant sale", "en Santa Rosa". "At Grace Miller's" is hers. → [{ pre, post }] */
function placesOf(name, texts) {
  if (/\s/.test(name)) return []
  const found = []
  for (const text of texts) for (const line of text.split('\n')) for (const { index } of line.matchAll(new RegExp(`(?<![\\p{L}\\d@._-])${escaped(name)}(?![\\p{L}\\d@_'’-])`, 'gu'))) {
    const front = line.slice(Math.max(0, index - 80), index).trimEnd(), last = /(?:^|\s)(\S+)$/u.exec(front)?.[1] ?? '', next = /^ (\S+)/u.exec(line.slice(index + name.length))?.[1].replace(/[.,;:!?]+$/, '') ?? ''
    const pre = CAPITAL.test(last) && !PLACED.test(last) ? last : '', post = CAPITAL.test(next) && !/['’]s?$/.test(next) && !MONTH.test(next) ? next : ''
    if ((pre || post) && PLACED.test(pre ? front.slice(0, front.length - pre.length).trimEnd() : front) && !found.some((one) => one.pre === pre && one.post === post)) found.push({ pre, post })
    if (found.length > 5) return found
  }
  return found
}
/** The family names that stand behind it in their words ("Grace Miller"): on a page they go with it. */
const familyOf = (name, texts) => (/\s/.test(name) ? [] : [...new Set(texts.flatMap((text) => [...text.matchAll(new RegExp(`(?<![\\p{L}\\d@._-])${escaped(name)}[^\\S\\n](\\p{Lu}\\p{Ll}[\\p{L}'’-]*)`, 'gu'))].map(([, next]) => next.replace(/['’]s?$/, ''))))].filter((next) => !MONTH.test(next) && !WEEKDAY.test(next) && !new RegExp(`^(?:${SITES}|${SURNAMES})$`, 'u').test(next)).slice(0, 5))
// (the agent knows a price as words)
const kindOf = ({ sort }) => (sort === 'price' ? 'words' : sort), same = (a, b) => kindOf(a) === kindOf(b) && (flat(a.value) === flat(b.value) || standsIn(a, b.value) || standsIn(b, a.value))

// ---- the net
/** "Don't leave my number out", "not without my number": they want it there. */
const asksFor = (said, wish) => (AWAY.test(wish[0]) ? new RegExp(`(?:${NEGATED.source})(?:\\s+\\p{L}+)?\\s*$`, 'iu').test(said.slice(0, wish.index)) : WITHOUT_MY.test(wish[0]) && NEGATED.test(said.slice(0, wish.index)))
/**
 * "Remove my number", "make it without my number": only as an order. In "the last one went out without my number", "why did you take my number
 * off?" and "remove my number from the title" they want it on the page, and "without my number, nobody calls" says so too. So nothing stands
 * before it but asking and making, and nothing behind it but the page and please. "Leave my number off" is an order but for a question.
 */
const ASKING = new Set('can could would will you please just i we want need like to d kindly now then ok okay yes no actually rather me us have get kannst könntest können könnten du sie ihr ich wir möchte möchten will wollen lieber mir uns nur jetzt ja nein puedes podrías puede pueden quiero queremos que solo ahora sí tu peux pourrais pouvez pourriez je nous veux voudrais voulons moi juste maintenant oui pode poderia podem você quero queremos só agora sim make create design draw do redo print build send mach macht mache machen erstell erstelle erstellen gestalte druck drucke haz hazlo hazme haga crea créalo diseña imprime fais faites faire crée créez dessine imprimez faz faça fazer cria crie imprima version copy one new another same again nochmal nochmals einmal encore dasselbe gleiche mismo misma même mesmo mesma coisa cosa chose es lo'.split(' '))
const BEHIND = new Set('from off thanks thank you danke vielen dank von vom raus gracias de del svp stp merci du obrigado obrigada same time now jetzt ahora maintenant agora machen drucken erstellen hacer hacerlo hacerla faire fazer'.split(' ')), REASON = /(?<!\p{L})(?:because|since|weil|denn|porque|parce que|car|pois)(?!\p{L})[^]*$/iu
// ("I have one without my number", "you print it without my number": what is so, and no order)
const IS_SO = /^\s*(?:(?:and|but|so|now|then|und|aber|jetzt)\s+)?(?:(?:i|we|you|they)(?:['’]ve)?\s+(?:have|got|get|print|make|send|do)|(?:ich|wir|du|ihr|sie)\s+(?:druck\p{L}*|mach\p{L}*|erstell\p{L}*|send\p{L}*))(?!\p{L})(?!\s+to(?!\p{L}))/iu
const small = (text, more) => flat(text).split(' ').every((word) => !word || LITTLE.has(word) || more?.has(word))
const QUESTION = /^\s*(?:and |but |so |und |y |et |e )?(?:if|when|did|has|have|had|why|who|wenn|falls|hast|habt|haben|warum|wer|wieso|si|cuando|por qu[ée]|qui[ée]n|quando|se|pourquoi|qui|as-tu|avez-vous|quem)(?!\p{L})/iu
function isOrder(said, wish, then) {
  if (NEGATED.test(wish[0]) || QUESTION.test(said) || (WITHOUT_MY.test(wish[0]) && IS_SO.test(said))) return false
  if (/^\s*(?:keep|leave)(?!\p{L})/iu.test(wish[0])) return true
  const thing = THINGS.exec(said.slice(wish.index)), end = wish.index + Math.max(wish[0].length, thing ? thing.index + thing[0].length : 0)
  // ("without my number, nobody calls", and "without my number, please")
  return small(said.slice(0, wish.index), ASKING) && small(said.slice(end).replace(REASON, ''), BEHIND) && !(WITHOUT_MY.test(wish[0]) && /,\s*$/.test(said) && !small(then, BEHIND))
}
/** The first wish of a clause that is one. */
const wishIn = (said, then = '') => [...said.matchAll(WISHES)].slice(0, 20).find((wish) => !(AWAY.test(wish[0]) || WITHOUT_MY.test(wish[0])) || asksFor(said, wish) || isOrder(said, wish, then)) ?? null
const theirs = (said, value) => MINE.test(said) || !OTHERS.test(said.slice(0, said.indexOf(value)).slice(-160))
/** How far a wish goes in its clause: from the "and" before it to where the page is named. What else they told in it is no part of it. */
function spanOf(said, from, to) {
  const head = said.slice(0, from).replace(/(?:[\s,]*(?<!\p{L})(?:and|but|so|please|bitte|por favor|just|also|und|aber|y|pero|et|mais|mas|e))*[\s,]*$/iu, '')
  const personal = /^\s*(?:i|we|you|he|she|my|our|can|could|would|will|please|if|it|that|this|ich|wir|du|kannst|bitte|yo|me|quiero|je|nous|vous|eu|gostaria|and|but|und)(?!\p{L})/iu.test(head), keeps = /\d/.test(head) || /(?<!\p{L})(?:flyers?|poster|card|invitation|sign|menu|plakat|einladung|cartel|volante|affiche|cartaz)(?!\p{L})/iu.test(head) || (realWords(head) > 1 && !personal)
  const tail = said.slice(to), stays = /\d/.test(tail) || realWords(tail) > 4
  return said.slice(keeps ? head.length : 0, stays ? to : said.length).trim()
}
let reader = null
const privateIn = (...of) => (reader ??= privateReader({ number: NUMBER, email: MAILS, address: STREETS }, given, { negated: NEGATED, question: QUESTION, lives: LIVES }))(...of)
function netOf(messages, beside) {
  const all = messages.flatMap((text, at) => clausesOf(text).map((said) => ({ said, at, has: [...contactsIn(said), ...placesIn(said).map((value) => ({ value, sort: 'address' }))] })))
  all.forEach((one, i) => { one.i = i })
  const values = [], wishes = [], open = new Set()
  let unsure = false, listing = false
  const hold = (one, list) => list.forEach((each) => values.push({ ...each, at: one.at }))
  function meant(one, sort, points) {
    const can = all.filter((each) => each.has.some((has) => has.sort === sort && theirs(each.said, has.value))), last = can.findLast((each) => each.i <= one.i), of = (each) => {
      const list = each.has.filter((has) => has.sort === sort), mine = list.length > 1 && [...each.said.matchAll(MINE_IS)][0]
      if (!mine) return list
      // ("my cell is 555-0133 and the office is 555-0100": the one behind their own, and what is only added to it)
      const from = list.findIndex(({ value }) => each.said.indexOf(value) > mine.index), own = from < 0 ? list : list.slice(from)
      const over = own.findIndex(({ value }, i) => i > 0 && !/^\s*(?:,|\/|&|or|and|oder|und|o|y|ou|et|e)?\s*$/iu.test(each.said.slice(each.said.indexOf(own[i - 1].value) + own[i - 1].value.length, each.said.indexOf(value))))
      return over < 0 ? own : own.slice(0, over)
    }
    // (an address is theirs when they say so, or when they gave no other)
    if (sort === 'address') { const own = can.filter((each) => LIVES.test(each.said) || [...each.said.matchAll(MINE_IS)].some(([found]) => STREET.test(found.replace(new RegExp(MAIL.source, 'giu'), ' ')))), list = (own.length ? own : can).flatMap(of); return list.length && list.every((each) => same(each, list[0])) ? [list[0]] : [] }
    const found = (points && last) || can.find((each) => MINE.test(each.said)) || can.find((each) => each.i === one.i + 1) || last || can[0]
    if (found) return of(found)
    // (no message says it: a file or a note may. Of several nobody can tell here which is theirs)
    const near = beside.flatMap((text) => clausesOf(text ?? '')).flatMap((said) => contactsIn(said).filter((has) => has.sort === sort).map((has) => ({ ...has, own: theirs(said, has.value) }))).filter((has, i, list) => list.findIndex((other) => same(other, has)) === i)
    const own = near.filter((has) => has.own)
    return (own.length === 1 ? own : near.length === 1 ? near : []).map(({ value, sort: is }) => ({ value, sort: is }))
  }
  for (const one of all) {
    const listed = listing && LISTED.test(one.said) && !one.has.length, next = all[one.i + 1]?.at === one.at ? all[one.i + 1].said : '', wish = wishIn(one.said, next)
    listing = false
    const own = !wish && !listed && MAYBE_PRIVATE.test(one.said) ? privateIn(all, one.i, sortsOf) : null, after = /,\s*$/.test(one.said) ? next : ''
    // ("my number is private, but you can print it")
    if (own && !(IT.test(after) && ALLOW.test(after) && !NEGATED.test(after))) {
      hold(one, own.values)
      for (const sort of own.sorts) { const told = meant(one, sort, false), found = told.length ? told : own.told?.[sort] ?? []; if (found.length) hold(one, found); else open.add(sort) }
      if (own.values.length || own.sorts.length) wishes.push({ said: spanOf(one.said, own.start, own.end), at: one.at })
      continue
    }
    if ((!wish && !listed) || (wish && asksFor(one.said, wish))) continue
    // ("don't print my name", "do not show the price", "do not print, 9 Quarry Road")
    const other = wish && !HOW.test(one.said.slice(wish.index + wish[0].length).replace(/^.*?(?:name|price|nam\p{L}*|preis|nombre|precio|nom|prix|nome|preço|prezzo)(?=\s)/iu, '')) && !TOO.test(one.said) ? privateIn(all, one.i, sortsOf, { start: wish.index, end: wish.index + wish[0].length, little: small(`${one.said.slice(0, wish.index)} ${one.said.slice(wish.index + wish[0].length).replace(/^\s*(?:it|them)(?!\p{L})/iu, '')}`) }) : null, named = other?.values.filter(({ sort }) => sort === 'name' || sort === 'price' || (sort === 'address' && !THINGS.test(one.said))) ?? []
    if (named.length) { hold(one, named); wishes.push({ said: spanOf(one.said, Math.min(wish.index, other.start), Math.max(wish.index + wish[0].length, other.end)), at: one.at }) }
    const things = THINGS.exec(one.said), from = wish?.index ?? 0, end = wish ? from + wish[0].length : 0, gap = !things || listed ? 0 : Math.max(things.index - end, from - (things.index + things[0].length))
    if (things && gap <= (wish && WITHOUT_MY.test(wish[0]) ? 0 : 40)) {
      const start = Math.min(from, things.index), to = Math.max(end, things.index + things[0].length)
      if (HOW.test(one.said.slice(to)) || TOO.test(one.said) || (!(wish && WITHOUT_MY.test(wish[0])) && WITHOUT.test(one.said.slice(start, to)))) continue
      // ("do not put it on the front, put it on the back": where it goes)
      const then = /,\s*$/.test(one.said) ? next : ''
      if (IT.test(then) && ALLOW.test(then) && !NEGATED.test(then)) continue
      const inside = one.has.filter(({ value }) => one.said.indexOf(value) >= start)
      for (const sort of sortsOf(things[0])) { const found = inside.some((has) => has.sort === sort) ? inside.filter((has) => has.sort === sort) : meant(one, sort, DEICTIC.test(things[0])), less = found.length ? [] : other?.values.filter((has) => has.sort === sort) ?? [], far = found.length || less.length ? less : other?.told?.[sort] ?? []; found.push(...far); if (found.length) hold(one, found); else open.add(sort) }
      wishes.push({ said: spanOf(one.said, start, to), at: one.at })
      listing = /,\s*$/.test(one.said)
      continue
    }
    if (wish && (AWAY.test(wish[0]) || WITHOUT_MY.test(wish[0]))) continue
    const rest = one.said.slice(end), direct = one.has.find(({ value }) => /^\s{0,3}$/.test(one.said.slice(end, one.said.indexOf(value))) && one.said.indexOf(value) >= end), before = all[one.i - 1]
    if (direct) { hold(one, [direct]); wishes.push({ said: spanOf(one.said, from, one.said.indexOf(direct.value) + direct.value.length), at: one.at }) } else if (before?.has.some(({ sort }) => sort !== 'address') && !HOW.test(rest.replace(/^\s*(?:it|them)(?!\p{L})/iu, '')) && !WITHOUT.test(rest) && (IT.test(one.said) || flat(`${one.said.slice(0, from)} ${rest}`).split(' ').every((word) => !word || LITTLE.has(word)))) {
      hold(one, before.has.filter(({ sort, value }) => sort !== 'address' && theirs(before.said, value)))
      wishes.push({ said: spanOf(one.said, from, end), at: one.at })
    } else if (TELLS.test(wish[0])) unsure = true
  }
  return { values, wishes, open, unsure }
}

// ---- what the agent named, and what comes on again
/** The message their words stand in, letter for letter but for marks and spaces, or -1. */
const saidIn = (said, messages) => { const words = flat(said); return words.length < 3 ? -1 : messages.findLastIndex((text) => ` ${flat(text)} `.includes(` ${words} `)) }
const list = (value) => (Array.isArray(value) ? value : []).filter((one) => one && typeof one.thing === 'string' && typeof one.said === 'string' && one.thing.trim() && one.thing.length <= 200).slice(0, 12)
/** (a whole sentence with a day or a number in it is no one thing: what it is about stays) */
const isOne = ({ value, sort }) => (sort === 'words' ? !(/\d/.test(value) && realWords(value) > 1) && value.split(/\s+/).length <= 8 : true)
/** Whether their words can be a wish at all: "call 555-0133" is the number and nothing about it, "don't leave my number out" is the other way round. */
function asksOff(one, messages) {
  const wish = WISH.exec(one.said)
  if (wish && asksFor(one.said, wish)) return false
  if (!['number', 'email', 'address'].includes(one.sort) || !standsIn(one, one.said)) return true
  const bare = (said) => !/\p{L}{2}/u.test(takeOut(said, one)), whole = clausesOf(messages[one.at]).filter((said) => standsIn(one, said))
  return !bare(one.said) || whole.some((said) => !bare(said))
}
/** Whether these words of theirs let this very thing on a page. */
function allows(said, one) {
  if (!ALLOW.test(said) || NEGATED.test(said) || UNSURE.test(said)) return false
  if (standsIn(one, said)) return true
  if (!['number', 'email', 'address'].includes(one.sort)) return false
  if ([...said.matchAll(MINE_IS)].some(([found]) => sortsOf(found).includes(one.sort))) return true
  const things = THINGS.exec(said)
  return Boolean(things) && sortsOf(things[0]).includes(one.sort) && AFTER_ALL.test(said)
}
/**
 * messages: all they wrote to us, the request last. keepOff, mayPrint: of the agent's answer, each [{ thing, said }]. before: what was kept off
 * the page that is changed now. beside: a file and notes, read only to know which number is theirs when no message tells one.
 */
// answers: what they said to "Take it off or leave it on?" (held-asked.mjs): those values alone, and the newest word on each counts. took: what this
// message took off, stays: what it left there, backs: what of it was off before, asked: what is still to be answered, maybe: what is off and they may want again, answered: their words that were answers.
export function heldBack({ messages, keepOff = [], mayPrint = [], before = [], beside = [], answers = [] }) {
  const texts = messages.map((text) => String(text ?? '')), net = texts.some((text) => WISH.test(text) || MAYBE_PRIVATE.test(text)) ? netOf(texts, beside) : { values: [], wishes: [], open: new Set(), unsure: false }
  const named = list(keepOff).map(({ thing, said }) => ({ value: thing.trim(), sort: sortOf(thing), said, at: saidIn(said, texts) })).filter((one) => one.at >= 0 && isOne(one) && asksOff(one, texts)), all = [...before.map((value) => ({ value, sort: sortOf(value), at: -1 })), ...net.values]
  const allowed = list(mayPrint).map(({ thing, said }) => ({ value: thing.trim(), sort: sortOf(thing), said, at: saidIn(said, texts) })).filter((one) => one.at >= 0), may = allowed.filter((one) => clausesOf(one.said).some((said) => allows(said, one)))
  // answers: a press is what it says. In typed words the value stays where they say that and nothing else (sure), or say so and the agent has not read the same words otherwise,
  // or where the agent reads that it stays and nothing speaks against it (clear). What is off already comes back by their own plain words, never by the agent's reading: then they are asked (maybe). All else about it takes it off, and the reply says so
  const at = (words) => Math.max(0, [(text) => flat(text) === flat(words), (text) => ` ${flat(text)} `.includes(` ${flat(words)} `)].map((is) => texts.findLastIndex(is)).find((i) => i >= 0) ?? 0), read = (list, one) => list.some((other) => same(other, one) && other.at === one.at)
  const said = answers.map(({ value, may, said: words, press = false, back = false, clear = false, fine = false, sure = false, ask = false }) => ({ value, sort: sortOf(value), may, press, back, clear, fine, sure, ask, words, at: at(words) })).map((one) => (one.press || one.sure || one.back ? one
    : { ...one, may: one.may !== 'yes' && read(named, one) ? 'yes' : one.may === 'open' && (read(may, one) || (one.clear && read(allowed, one))) ? 'no' : one.may }))
  const told = said.filter(({ may }) => may !== 'open').filter((one, i, every) => !every.slice(i + 1).some((other) => same(other, one)))
  // (asked about, and not answered yet)
  const open = said.filter((one, i) => one.may === 'open' && !one.back && !said.slice(i + 1).some((other) => same(other, one)))
  const off = told.filter(({ may }) => may === 'yes'), settled = told.filter(({ may }) => may === 'no'), now = (list) => list.filter((one) => one.at === texts.length - 1).map(({ value }) => value), took = now(off.filter(({ back }) => !back)), stays = now(settled), backs = now(settled.filter(({ back }) => back))
  const maybe = now(said.filter((one) => one.may === 'open' && one.back && !one.fine && (one.ask || read(allowed, one)) && !read(named, one)))
  const answered = said.filter((one) => one.may !== 'open' || (one.at === texts.length - 1 && maybe.includes(one.value))).map(({ value, words }) => ({ value, said: words }))
  for (let i = named.length - 1; i >= 0; i -= 1) if (settled.some((one) => same(one, named[i]) && one.at >= named[i].at)) named.splice(i, 1)
  const free = [...settled, ...may.filter((one) => !said.some((of) => of.back && of.may === 'open' && of.at === one.at && same(of, one)))]
  // (what they ask to keep off once more, later, stays off)
  const stay = all.filter((one) => !free.some((other) => same(other, one) && other.at >= one.at && !all.some((again) => same(again, one) && again.at > other.at)))
  const values = [...named, ...off.filter((one) => !free.some((other) => same(other, one) && other.at > one.at)), ...stay].map(({ value, sort, said }) => { const but = sort === 'name' ? placesOf(value, texts) : [], family = sort === 'name' ? familyOf(value, texts) : []; return { value, sort, ...(but.length && { but }), ...(family.length && { family }), ...(sort === 'words' && said && { said }) } }).filter((one, i, every) => every.findIndex((other) => same(other, one)) === i)
  // ("no, leave the number", read by the agent: it is not asked about again)
  const done = [...settled, ...may].filter((one) => !values.some((other) => same(other, one))), left = open.filter((one) => ![...values, ...settled, ...may].some((other) => same(other, one)))
  const lifted = all.filter((one) => !stay.includes(one)), wishes = [...named.map(({ said }) => said.trim()), ...net.wishes.map(({ said }) => said)].filter((said, i, every) => said && every.indexOf(said) === i)
  return values.length || wishes.length || net.open.size || done.length || left.length || maybe.length ? { values, wishes, ...(done.length && { settled: done.map(({ value, sort, at }) => ({ value, sort, at })) }), ...(took.length && { took }), ...(stays.length && { stays }), ...(backs.length && { backs }), ...(maybe.length && { maybe }), ...(answered.length && { answered }), ...(left.length && { asked: left.map(({ value }) => value) }), ...(net.open.size && { open: [...net.open].filter((sort) => !free.some((one) => one.sort === sort) && !values.some((one) => one.sort === sort)) }), ...(net.unsure && { unsure: true }), ...(lifted.length && { lifted: lifted.map(({ value }) => value) }) } : net.unsure ? { values, wishes, unsure: true } : null
}

// ---- what nobody named, though they may have asked for it
const SORTS = ['number', 'email', 'address']
// ("I'd prefer blue", "only one page please" are about something else: these need a word for how to reach them, or for what is to stand there)
const OF_IT = /(?<!\p{L})(?:calls?|come|show up|day|date|time|place|name|anruf\p{L}*|kommen|tag|datum|uhrzeit|ort|namen?|llam\p{L}*|vengan|venir|d[ií]a|fecha|hora|lugar|nombre|appel\p{L}*|viennent|viens|jour|date|heure|lieu|nom|ligu\p{L}*|liga[çc]\p{L}*|venham|vir|data|local|nome)(?!\p{L})/iu
// ("delete that", never "delete that picture")
const ALONE = /(?<!\p{L})(?:it|them|(?:that|this|those|das|die|diese?[rsn]?|es|eso|esto|ese|esa|ell?o|ça|cela|celui-ci|isso|isto|esse|essa)(?!\s+(?!(?:off|out|away|please|on|there|is|are|stays?|remains?|to|for|and|with|private|needs?|should|can|goes|just|only|between|secret|from|weg|raus|runter|drauf|bitte|bleibt|ist|geht|braucht|nur|nicht|unter|fuera|por|queda|no|solo|sólo|para|entre|reste|svp|ne|n|pour|fica|é|não|só|por)(?!\p{L}))\p{L}))(?!\p{L})/iu
const DETAILS = /(?<!\p{L})(?:contacts?|contact details|details|kontakt(?:daten)?|contacto|coordonn[ée]es|contato|(?:last|letzte|[úu]ltim[oa]|derni[èe]re?) (?:bit|part|line|teil|zeile|parte|línea|partie|ligne|linha))(?!\p{L})/iu
const RINGS = /(?<!\p{L})(?:calls?|(?:me )?(?:llame|ligue|appelle)|anrufe?|llamadas?|appels?|liga[çc][õo]es)(?!\p{L})/iu
// (in Portuguese "no" is "in the": "no salão", "no dia 5")
const IN_PORTUGUESE = /[ãõ]|(?<!\p{L})(?:ligue|em|uma|com|voc[êe]s?|meu|minha|nosso|nossa|às|rua|dia|da|do)(?!\p{L})/iu
const NOT_THIS = "(?<!\\p{L})(?:not|no|nicht|kein|keine|pas|plus|n[ãa]o)(?:\\s+(?:longer|more|mehr|anymore|the|die|der|el|la|le|a|o))?\\s+"
const given = (text) => [...contactsIn(text), ...placesIn(text).map((value) => ({ value, sort: 'address' }))]
// (an Italian mobile number, "333 5550192", for the question)
const ITALIAN = /(?<![\p{L}\d.,:/-])3\d\d[ .]?\d{3}[ .]?\d{3,4}(?![\p{L}\d]|[.,:/-]\d| \d)/gu
const givenThere = (text) => [...given(text), ...[...String(text).matchAll(ITALIAN)].map(([value]) => ({ value, sort: 'number' })).filter((one) => !contactsIn(text).some((other) => standsIn(one, other.value) || same(one, other)))]
/** "my number is 555-0199 now, not 555-0123" speaks of the old number alone: those values, and the text without them. */
function notThis(text) {
  const found = givenThere(text)
  let rest = text, values = []
  // (only where another of its sort is given beside it, so that something is left to print)
  for (const one of found) if (found.some((other) => other.sort === one.sort && !same(other, one))) {
    const next = rest.replace(patternOf(one, NOT_THIS), ' ')
    if (next !== rest) { rest = next; values = [...values, one] }
  }
  return { rest, values }
}
/**
 * What a sentence may ask to keep off the page. near: something of the kind was given just before. late: this is not the message that gives it.
 * → { sorts } it can be about, or { values } alone; null when it is about nothing of the kind. Anything said of the number, the e-mail or the street
 * beyond giving it and how it looks is asked about. Where only the value stands ("Drop off your cans at 12 Oak St") it takes words about the page.
 */
function speaksOf(said, { near, late }) {
  const left = (IN_PORTUGUESE.test(said) ? said.replace(/(?<!\p{L})no(?!\p{L})/giu, ' ') : said).replace(NOT_OFF, ' '), begged = left !== said && NOT_OFF.test(said)
  NOT_OFF.lastIndex = 0
  const own = givenThere(said), sorts = sortsOf(left), no = MAY_SPEAK.test(left), takes = TAKES.test(left)
  if (own.length) return KEPT_SO.test(left) || takes || (no && (sorts.length || PAPER.test(left))) ? { values: own } : null
  if (late && ONLY.test(left) && (sorts.length || OF_IT.test(left))) return { sorts: SORTS }
  if (RINGS.test(left) && (no || TIRED.test(left)) && !/\d/.test(left)) return { sorts: [...new Set(['number', ...sorts])] }
  if (sorts.length) return no || takes || FOR_US.test(left) || (THINGS.test(left) && !begged && !ALLOW.test(left) && !LOOKS.test(left)) ? { sorts } : null
  const all = (DETAILS.test(left) && (no || takes || FOR_US.test(left))) || (late && TIRED.test(left) && OF_IT.test(left)) || ((near || late) && ALONE.test(left) && (KEPT_SO.test(left) || takes || (near && no && PAPER.test(left))))
  return all ? { sorts: SORTS } : null
}
/**
 * texts: what the page says. messages: all they wrote to us. from: the first of them whose wishes are still open (what was said before a finished page
 * was settled with it). held: what is kept off already. → [{ value, sort }], what has to be asked about, or null: nothing of theirs stands there that a
 * sentence of theirs may speak against, as on nearly every page.
 */
export function openOn({ texts, messages, held = null, from = 0 }) {
  const page = texts.map((text) => String(text ?? '')).join('\n'), said = messages.map((text) => String(text ?? '')), all = said.join('\n')
  const there = givenThere(page).filter((one, i, list) => list.findIndex((other) => same(other, one)) === i && standsIn(one, all) && !(held?.lifted ?? []).some((value) => standsIn(one, value)))
  if (!there.length) return null
  // (what they said may stay is not asked about again, unless they speak of it once more)
  const since = (one) => (held?.settled ?? []).filter((other) => same(other, one)).reduce((most, { at }) => Math.max(most, at), -1)
  const those = said.map(notThis), found = [], first = said.findIndex((text) => givenThere(text).length)
  let before = []
  those.forEach(({ rest, values }, at) => {
    if (at >= from && values.length) found.push({ values, at })
    const clauses = clausesOf(rest)
    for (const [i, clause] of clauses.entries()) {
      // ("555-0175, strictly confidential", "confidential: 555-0175")
      const its = givenThere(clause), beside = its.length ? its : [...givenThere(clauses[i - 1] ?? ''), ...givenThere(clauses[i + 1] ?? '')]
      if (at >= from && beside.length && (NOT_SHOWN.test(clause) || ONLY_PRIVATE.test(its.reduce((left, one) => left.replace(patternOf(one), ' '), clause)))) found.push({ values: beside, at })
      before = [...before.slice(-2), givenThere(clause).length > 0]
      const about = at >= from && speaksOf(clause, { near: before.some(Boolean) || (at > 0 && givenThere(said[at - 1]).length > 0), late: first >= 0 && at > first })
      // (a preview drawn again brings its first words along: what stands in those was said then)
      const then = said.findIndex((text, i) => i < at && text.length < said[at].length && said[at].startsWith(text) && text.includes(clause.trim()))
      if (about) found.push({ ...about, at: then < 0 ? at : then })
    }
  })
  const open = there.filter((one) => found.some(({ sorts, values, at }) => at > since(one) && (values ? values.some((other) => same(other, one)) : sorts.includes(one.sort)))).slice(0, 12)
  return open.length ? open : null
}
/** Whether some words may speak of keeping off what stands there, said right after somebody was asked about it. */
export const speaksOfIt = (text) => clausesOf(notThis(String(text ?? '')).rest).some((clause) => Boolean(speaksOf(clause, { near: true, late: true })))
/** What is kept off, with these values too. */
export const alsoHeld = (held, values) => (values.length ? { wishes: [], ...held, values: [...(held?.values ?? []), ...values].filter((one, i, all) => all.findIndex((other) => same(other, one)) === i) } : held)

// ---- without it
const tidy = (text) => text.replace(/(?<!\s)\s{1,9}(?=[,.;:!?])/g, '').replace(/,(?:\s{0,9},)+/g, ',').replace(/[^\S\n]{2,9}/g, ' ').replace(/^[\s,;:&–-]+|[\s,;:&–-]+$/gu, '')
const LINKS = "(?:and|und|y|e|et|with|mit|con|com|avec|by|von|por|par|&|\\+)"
const AT = "(?:at|in|on|by|for|from|near|bei|im|am|in|auf|für|von|en|por|para|de|à|au|chez|pour|no|na|em|a)(?:\\s+(?:the|a|an|der|dem|den|die|das|la|el|le|les|o|a))?"
/**
 * What is no number, address or name, taken out of a text by its parts: "June 5, 2 pm at the gym" without the gym, "$8 a plate, kids free" without the
 * price. Out of the middle of a part no word is cut: "Karen quit" goes whole. It stays when a day or a number is in it too, or when it is what the
 * agent took for their wish ("No dogs allowed").
 */
function partsWithout(text, one) {
  const parts = text.split(/(\s*(?:[;·|•\n]|,(?=\s|$)|\s[–-](?=\s)|[.!?](?=\s|$))\s*)/u), at = patternOf(one), behind = patternOf(one, `(?:(?:^|\\s+)${AT})?(?:^|\\s+)`, '\\s*$')
  let out = ''
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i], mark = parts[i + 1] ?? ''
    at.lastIndex = 0
    if (!at.test(part)) { out += part + mark; continue }
    const rest = part.replace(at, ' '), cut = part.replace(behind, ''), placed = new RegExp(`(?:^|\\s)${AT}\\s*$`, 'iu').test(part.slice(0, part.search(new RegExp(at.source, 'iu'))))
    if (!/\d/.test(rest) && (/\d/.test(one.value) || realWords(rest) < 1)) continue
    const ends = cut !== part && (placed || /\d/.test(one.value))
    if (!ends && !/\d/.test(part) && !(one.said && !WISH.test(one.said) && flat(part).includes(flat(one.said)))) continue
    out += (ends ? cut : /\d/.test(one.value) ? rest : part) + mark
  }
  return out
}
// ("at", "behind the", "cerca de": the word that led to it goes with it, so that no "Drop off your cans at by June 5" is left)
const TO_IT = "(?:(?<!\\p{L})(?:at|in|on|by|near|behind|outside|opposite|around|from|to|of|under|via|bei|im|am|an|auf|hinter|vor|neben|von|nach|zu[rm]?|unter|en|a|al|de|frente a|cerca de|junto a|por|à|au|chez|devant|derrière|près de|sur|na|no|em|ao|perto d[aeo]|pel[ao]|pour)(?:\\s+(?:the|der|dem|den|die|das|la|el|le|les|o|a|us|me|uns|mich|this|number|der nummer|número|numéro))?\\s+)?"
// (what goes on from there: "Call 555-0133 by June 5" leaves "Call by June 5", never "by June 5")
const GOES_ON = /^\s*(?:by|before|until|till|if|in case|after|between|when|bis|vor|wenn|falls|nach|zwischen|antes|hasta|si|después|entre|cuando|avant|jusqu['’]\p{L}*|après|quand|até|se|depois|quando)(?!\p{L})/iu
// (in a sentence about somebody: where it is, or when. "on Facebook", "with Tom Petty", "auf Euch" are about them)
const LEADS = /(?<=\s)(?:(at|in|bei|beim|im|am|en|à|au|na|no|em)|on|el|le)\s+(?:(?:the|der|dem|la|el|le|o|a)\s+)?(?=([\p{L}\d][^\s,.;:!?]*))/gu
const whereIn = (said) => { const at = [...said.matchAll(LEADS)].find(([, place, next]) => /^\d/.test(next) || WEEKDAY.test(next) || (MONTH.test(next) && !/^(?:am|pm|uhr|h)$/i.test(next)) || (place && /^\p{Lu}/u.test(next))); return at ? said.slice(at.index) : '' }
/** The value alone taken out of a text, with "Call" before a number and "and" before a name, or all but the verb where the sentence goes on. */
function takeOut(text, one) {
  if (kindOf(one) === 'words') return partsWithout(text, one)
  // ("12 Oak St. Karen bakes": a sentence about her goes whole where another stands before it, and no "bakes" is left. Of "Karen hosts it at Grace Hall" the place stays, or the day)
  if (one.sort === 'name') text = text.replace(patternOf(one, '(?<=[.!?;]\\s+)', `(?:,[^,.!?;\\n]{1,60},)?\\s+(?!(?:and|und|y|e|et)\\s)\\p{Ll}[^.!?;,\\n]*(?:[.!?;](?=\\s|$)|(?=\\n|$))`), (found) => {
    const kept = whereIn(found)
    return kept ? (contactsIn(kept).some(({ sort }) => sort !== 'address') ? '' : kept.replace(/^\p{Ll}/u, (first) => first.toUpperCase())) : /\d/.test(found) ? found : ''
  })
  if (one.sort === 'name') return text.replace(patternOf(one, '', `(?:\\s+(?:and|und|y|e|et|&)\\s+)`), '').replace(patternOf(one, `(?:(?:\\s*,|(?<!\\p{L})\\s*(?:${LINKS}|${PERSON}))\\s+)?`), '')
  const onlyIt = patternOf(one, TO_IT), lead = one.sort !== 'address' && patternOf(one, LEAD)
  return text.replace(onlyIt, (found, ...rest) => { const at = rest.findLast((each) => typeof each === 'number'); return lead && !GOES_ON.test(text.slice(at + found.length)) ? found : '' }).replace(lead || onlyIt, '')
}
const ITSELF = /(?<!\p{L})(?:it|that|this|es|c['’]est|é|è) ?(?:is|['’]s|ist)?(?!\p{L})/giu
export function unheld(text, held) {
  if (!held || !text || typeof text !== 'string') return text
  let out = text
  for (const said of held.wishes) {
    // (a wish with another number in it, a day or a price, goes without that: it is told, whatever else is said there)
    const rest = held.values.reduce((left, one) => takeOut(left, one), said)
    if (/\d|@/.test(rest) || said.length > 600) continue
    const at = new RegExp(`(?:[\\s,;]*(?<!\\p{L})(?:and|but|so|und|aber|y|pero|et|mais|mas|e))?[^\\S\\n]*${said.split(/\s+/).map(escaped).join('\\s+')}[.!;,]?`, 'giu')
    out = out.replace(at, (found) => (/[.!;]$/.test(found) && /\p{L}/u.test(said) ? '' : ''))
  }
  // (a clause about nothing but the number goes with it: "My number is 555-0133")
  if (held.values.some((one) => standsIn(one, out))) out = clausesOf(out).map((said) => {
    let left = said, contact = false
    for (const one of held.values) { const next = takeOut(left, one); if (next !== left) { contact ||= ['number', 'email', 'address'].includes(one.sort); left = next } }
    return left === said ? said : (contact && MINE.test(said) && !/\d/.test(left)) || !/\p{L}{3}|\d/u.test(left.replace(ITSELF, '')) ? '' : left
  }).join('')
  return out === text ? text : tidy(out)
}
/** What of a text of a page is kept off and stands there all the same. known: all they gave, for a number nobody could tell us. */
export const heldIn = (text, held, known = '') => (!held ? [] : [...held.values.filter((one) => standsIn(one, text)), ...(held.open?.length ? contactsIn(String(text ?? '')).filter((one) => held.open.includes(one.sort) && !standsIn(one, known)) : [])])
export function offPage(text, held, known = '') {
  const found = heldIn(text, held, known)
  if (!found.length) return text
  const out = tidy(found.reduce((left, one) => takeOut(left, one), text)), contact = found.some((one) => one.sort !== 'name' && kindOf(one) !== 'words')
  // (of "Call 555-0133 to sign up" nothing is left to say)
  if (!(/\d/.test(out) || realWords(out) > (contact ? 1 : 0))) return ''
  return /^\p{Lu}/u.test(text) ? out.replace(/^\p{Ll}/u, (first) => first.toUpperCase()) : out
}
