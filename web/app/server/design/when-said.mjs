// Whether a word that may name a day or a month does so where it stands. In an English request every "mon", "sat" and "wed" is the day,
// whatever else it could mean: a day lost in silence is worse than one asked for too much, and given.mjs reads those names as it always
// did. The rest is read here: "mon" in French ("chez mon frère" is no Monday), and the short names of the other languages, which count
// beside a date, an hour or another day, in a text of their language ("mar. 5 juin", "Mo-Fr", "cerrado dom", not "el mar"). What cannot
// be told is 'maybe': a page may say that day, and is owed the word as they wrote it. Pure, no agent.
//
//   dayAt(text, at, word)     'day', 'maybe' or 'no'
//   monthAt(text, at, word)   'month', 'maybe' or 'no'
//   daysAt(text)              the short names in a text, each with its place: [{ index, word, day, is }]
//   isEnglish(text)         whether a request is in English, also when only a part of it is
//   countsOther(text, one)   whether the number behind such a name is neither its date nor its hour
//   tongueSaid(text)          the language of some words (en es pt fr de nl it), or null when they do not tell

const set = (words) => new Set(words.trim().split(/\s+/))
const low = (text) => String(text ?? '').toLowerCase().normalize('NFC')

// ---- the language ------------------------------------------------------------------------------------------------------
// (words of one language only, small ones first: "de", "la", "en" and "a" say nothing)
const TELLS = {
  en: set('the and for our your with is we of at on from by my you are have has it be this that they she he his her their will at join us me sunday monday tuesday wednesday thursday friday saturday january february june july october december free open closed every until make create sign an need want yard moved moves everyone no a see come per'),
  fr: set('le les la pour avec une un notre nos votre vos du de en et est nous vous des aux au chez dans ma mes son sur je il elle pas ce cette samedi dimanche lundi mardi mercredi jeudi vendredi janvier février mars avril juin juillet août septembre octobre novembre décembre fête affiche brocante fais faites crée anniversaire rue heures à fermé fermée ouvert ouverte cours atelier cherche marché horaires matin soir'),
  es: set('el los las la con una un nuestra nuestro del de en y no somos por mi mis su sus al para es a lunes martes miércoles jueves viernes sábado enero febrero marzo mayo junio julio septiembre octubre noviembre diciembre fiesta feria calle haz hazme volante cartel clase baile horario tienda abierto cerrado mercado sorteo cumpleaños tarde noche mañana'),
  pt: set('o os a com uma um nossa nosso minha minhas meu meus do da das dos de e em é não no você ao na para segunda terça quarta quinta sexta feira sábado janeiro fevereiro março maio junho julho setembro outubro novembro dezembro festa rua faz faça às até aula horário loja mercado aberto fechado praça convite cartaz toda noite manhã'),
  de: set('der die das den für mit eine einen ein unser unsere und ist wir am im in zum zur mein meine meinem meiner ich nicht auf bei von uhr sonntag montag dienstag mittwoch donnerstag freitag samstag januar februar märz mai juni juli oktober dezember straße kommt feier jeden jeder jede bis ab geschlossen geöffnet offen laden mach mache praxis probe chorprobe flohmarkt kurs yogakurs öffnungszeiten konzert nachmittags abends vormittags'),
  it: set('il lo gli la di della del dei con per una un nostra nostro mio mia mie miei non è e in a sono che alle dal al nel festa compleanno domenica lunedì martedì mercoledì giovedì venerdì sabato gennaio febbraio aprile maggio giugno luglio settembre ottobre novembre dicembre ore volantino fai via piazza chiuso aperto corso orari mercato mercatino negozio lezione sera'),
  nl: set('het een voor met ons onze van wij zijn op bij mijn ik niet naar uur zondag maandag dinsdag woensdag donderdag vrijdag zaterdag januari februari maart mei juni juli augustus oktober straat feest en de is in maak gesloten open openingstijden rommelmarkt avond elke'),
}
// (a word that several languages share says a little for each of them)
const SHARES = new Map()
for (const list of Object.values(TELLS)) for (const word of list) SHARES.set(word, (SHARES.get(word) ?? 0) + 1)
const SAY_LITTLE = /^(?:di|do|so|mi|ma|ter|mar|ven|dom|sa|fr|zo|za)$/
/** The languages that fit some words best: one, several that fit alike, or none. */
function tonguesFit(text) {
  const words = low(text).match(/\p{L}+/gu) ?? []
  const fits = Object.entries(TELLS).map(([lang, list]) => [lang, words.reduce((sum, word) => sum + (list.has(word) ? (SAY_LITTLE.test(word) ? 0.25 : 1) / SHARES.get(word) : 0), 0)])
  const most = Math.max(...fits.map(([, sum]) => sum))
  return most > 0 ? fits.filter(([, sum]) => most - sum < 0.01).map(([lang]) => lang) : []
}
export const tongueSaid = (text) => { const fit = tonguesFit(text); return fit.length === 1 ? fit[0] : null }
// (words of no other language here; "on", "me", "no" and "come" are French or Italian too)
// ("Design a flyer" is an English request, "un design pour mon café" is none)
const ASKS = /(?<!\p{L})(?:make|create|(?<!(?:^|[^\p{L}])(?:un|le|ce|du|mon|notre|votre)\s+)design|draw|build|write|give|need|want|please|can you|could you)(?!\p{L})/iu
const ENGLISH = set('the and for our your with of from this that they she his her is are at by to in we us it until every')
const ENGLISH_THINGS = set('open closed free night nights morning evening afternoon sale class classes school church street kids friends lunch dinner supper starts starting soon moved back join see bring trivia bingo music live show party movie game games practice meeting workshop drinks jam book books room hall yard house shop trash pickup rehearsal choir tryouts tacos beer wine food happy hour story time tickets test exam due rent special tap')
// (a word English has not borrowed: "vélo", not "café" and not "Beyoncé")
const LOOKS_FRENCH = /(?<!\p{L})(?!(?:café|cafés|résumé|résumés|fiancée?s?|crème|brûlée|décor|entrées?|soirée|protégés?|clichés?|purée|sauté|pâté|née|touché|déjà|à|crêpes?|piñata|jalapeño|rosé|séance|naïve|château|gruyère|flambé|crudités|matinée|première|exposé|communiqué|papier-mâché)(?!\p{L}))\p{Ll}*[éèêçàùâîôûœ]\p{Ll}*(?!\p{L})|(?<![\p{L}'’])(?:[ldjcns]|qu)['’]\p{Ll}{2}/u
// ("chez mon frère", "Donne mon canapé"; "Mon anniversaire")
const HERS = /(?<!\p{L})(?:de|pour|à|chez|dans|avec|sur|et|sous|selon|donnez?|vends|vendez|aidez?|loue|garde|prête|cherche|voici|voilà|venez|viens|sauvez|soutenez|visitez|découvrez|rejoignez|aimez|merci|pas|c['’]est)\s+$/iu
const HERS_THERE = /(?<!\p{L})mon (?:\d{1,3}(?:er|e|ère|ème|eme)|ami|amie|amis|amour|cœur|coeur|petit|chat|chien|mari|fils|coiffeur|anniversaire|mariage|premier|dernier|nouveau|nouvel)(?!\p{L})/iu
// (a French "mon" stands before one thing: "mon à la carte", "mon chez Paul", "mon oysters" and "mon pairing" are none)
const NOT_HERS = /^\s+(?:(?:à|chez|de|du|et|en|au|le|la|les|pour|avec|dans|sur)(?!\p{L})|(?!(?:fils|cours|temps|corps|bras|dos|anglais|français|repas|ours|bois|jus|avis|concours|univers|palais|tapis|parcours|devis|succès|accès|discours|sens|pays|puits|poids|colis|bus|campus|express|fitness|business|stress|process|pass|camping|parking|shopping|marketing|coaching|jogging|meeting|dressing|living|smoking|pressing|brushing|casting|booking|training|standing|building|planning|lifting|timing|bowling|footing|string|swing|ring)(?!\p{L}))\p{L}+(?:s|ing)(?!\p{L}))/iu
const english = (text, list) => (low(text).match(/\p{L}+/gu) ?? []).some((word) => list.has(word))
/** Whether a request is in English, also when only a part of it is: "Make a flyer: fête chez mon frère" is, and so is "yard sale mon". French needs proof. */
export const isEnglish = (text) => ASKS.test(text) || english(text, ENGLISH) || english(text, ENGLISH_THINGS) || !(tongueSaid(text) === 'fr' || LOOKS_FRENCH.test(text) || HERS_THERE.test(text))
/** Whether a "mon" is the French one: it stands in no English sentence, and as one of theirs would ("Un flyer pour mon food truck"). */
const isHers = (its, before, after) => !its().plainly && !NOT_HERS.test(after) && (HERS.test(before) || !its().english)
/** What isHers asks of all the words, told once for them: plainly, whether they are English beyond a doubt. */
const englishOf = (text) => { let told = null; return () => (told ??= { plainly: ASKS.test(text) || english(text, ENGLISH), english: isEnglish(text) }) }

// ---- days --------------------------------------------------------------------------------------------------------------
// name: [day, its languages, whether it is a word of its own there]
const SHORT = {
  sun: [0, 'en', true], mon: [1, 'en'], tue: [2, 'en'], tues: [2, 'en'], wed: [3, 'en', true], thu: [4, 'en'], thur: [4, 'en'], thurs: [4, 'en'], fri: [5, 'en'], sat: [6, 'en', true],
  dim: [0, 'fr'], lun: [1, 'fr es it'], mar: [2, 'fr es it', true], mer: [3, 'fr it', true], jeu: [4, 'fr', true], gio: [4, 'it', true], ven: [5, 'fr it'], sam: [6, 'fr', true],
  dom: [0, 'es pt it', true], mié: [3, 'es'], mie: [3, 'es'], jue: [4, 'es'], vie: [5, 'es'], sáb: [6, 'es pt'], sab: [6, 'es pt it'],
  seg: [1, 'pt'], ter: [2, 'pt', true], qua: [3, 'pt'], qui: [4, 'pt'], sex: [5, 'pt'],
  so: [0, 'de', true], mo: [1, 'de'], di: [2, 'de nl'], mi: [3, 'de'], do: [4, 'de nl'], fr: [5, 'de'], sa: [6, 'de'],
  zo: [0, 'nl', true], ma: [1, 'nl'], wo: [3, 'nl'], vr: [5, 'nl'], za: [6, 'nl'],
}
const SURE = set('mié jue sáb lun seg thu vr')
const SHORTS = Object.keys(SHORT).sort((a, b) => b.length - a.length)
const FULL = 'sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|domingos?|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bados?|dimanches?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:-feira)?|sonntags?|montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonnabends?|domenica|luned[ìi]|marted[ìi]|mercoled[ìi]|gioved[ìi]|venerd[ìi]|sabato|zondag|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag'
/** The languages a day's full name is of. */
const OF_FULL = [[/day$/, 'en'], [/^(?:domingo|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado)$/, 'es'], [/^(?:domingo|s[áa]bado|segunda|ter[çc]a|quarta|quinta|sexta|.+-feira)$/, 'pt'], [/di$|^dimanche$/, 'fr'], [/(?:tag|abend|mittwoch)$/, 'de'], [/^(?:domenica|sabato)$|d[ìi]$/, 'it'], [/dag$/, 'nl']]
const tonguesOf = (name) => { const one = name.replace(/(?<=\p{L}{5})s$/u, ''); return OF_FULL.filter(([form]) => form.test(one) || form.test(name)).map(([, lang]) => lang) }
export const ENGLISH_DAYS = new Set(Object.entries(SHORT).filter(([, [, langs]]) => langs === 'en').map(([name]) => name))
export const SHORT_DAYS = Object.freeze(Object.fromEntries(Object.entries(SHORT).map(([name, [day]]) => [name, day])))

const MONTH = '(?:gen(?:naio)?|jan(?:uary|uar|uari|vier|eiro)?|ene(?:ro)?|jänner|feb(?:ruary|ruar|ruari|rero)?|fev(?:ereiro)?|febbraio|f[ée]v(?:rier)?|mar(?:ch|zo|ço|s)?|märz?|maart|mrt|apr(?:il)?|abr(?:il)?|avr(?:il)?|aprile|may|mayo|maio|mag(?:gio)?|mai|mei|june?|jun(?:io|ho|i)|juin|giu(?:gno)?|lug(?:lio)?|july?|jul(?:io|ho|i)|juil(?:let)?|aug(?:ust|ustus)?|ago(?:sto)?|ao[ûu]t|sept?(?:ember|embre|iembre)?|set(?:embro|tembre)?|ott(?:obre)?|oct(?:ober|ubre|obre)?|okt(?:ober)?|out(?:ubro)?|nov(?:ember|iembre|embro|embre)?|dec(?:ember)?|dic(?:iembre|embre)?|d[ée]c(?:embre)?|dez(?:ember|embro)?)'
const A_DAY = '\\d{1,2}(?:st|nd|rd|th|er|e|º|\\.)?'
const START = '^[\\s,]*(?:(?:the|le|el|den|dem|der|dia|día|o) )?'
// a day of a month: "5 juin", "5. Juni", "June 5", "5/6", "5.6."
const DATE = new RegExp(`${START}(?:${A_DAY} ?(?:of |de |do )?${MONTH}(?!\\p{L})|${MONTH}\\.? \\d{1,2}(?!\\d)|\\d{1,2}[./]\\d{1,2}(?!\\d))`, 'iu')
// an hour: "5 pm", "9-2", "20 Uhr", "15 h", "at 9:30", "9 to 4"
const CLOCK = /^[\s,]*(?:(?:at|from|um|ab|von|bis|à|às|as|a las?|até|hasta|de|om|tot|vanaf|starting(?: at)?|@) ?)?\d{1,2}(?:(?:[:.]\d\d)? ?(?:[ap]\.?m(?!\p{L})|uhr|uur|h(?!\p{L})|hrs|heures?|horas?|o['’]clock|noon)|:\d\d|h\d\d|(?:[:.]\d\d)? ?(?:-|–|to|bis|à|a|às|tot|until|till) ?(?:\d|noon|midnight))|^[\s,]*(?:at|um|às|ore|alle|dalle|dalle ore|alle ore|om|a las) \d{1,2}(?!\d)/iu
const ENGLISH_CLOCK = /^[\s,]*(?:(?:at|from) )?\d{1,2}(?:[:.]\d\d)? ?(?:(?:-|–|to) ?\d{1,2}(?:[:.]\d\d)? ?)?[ap]\.?m(?!\p{L})/iu, ENGLISH_DATE = /^[\s,]*(?:(?:jan(?:uary)?|feb(?:ruary)?|march|apr(?:il)?|may|june|july|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? \d|\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:january|february|march|april|may|june|july|august|september|october|november|december)(?!\p{L}))/iu
// a number that is the day of the month: nothing is counted with it
const NUMBER = /^[\s,]*(?:the )?\d{1,2}(?:st|nd|rd|th|\.)?(?=\s*(?:$|[,;.!?)\n–—-](?!\d)))/iu
const PART = /^\s+(?:mornings?|afternoons?|evenings?|nights?|noon|midnight)(?!\p{L})/iu, PART_THERE = /^\.?\s+(?:(?:au|de la|da|alla|di) )?(?:matin|midi|soir|après-midi|mañana|tarde|noche|manhã|noite|mattina|pomeriggio|sera|vormittags?|mittags?|nachmittags?|abends?|morgens|ochtend|middag|avond)(?!\p{L})/iu
// ("Fechado seg", "Mer fermé": a shop is shut or open on a day)
const HOURS_OF = '(?:ouverte?s?|fermée?s?|abiert[oa]s?|cerrad[oa]s?|abert[oa]s?|fechad[oa]s?|apert[oa]|chius[oa]|geöffnet|offen|geschlossen|zu|ruhetag|gesloten|dicht|open|closed|shut)'
const OPENS = new RegExp(`(?<!\\p{L})${HOURS_OF}:?\\s+(?:(?:los|las|les|le|el|il|op|aos?|am) )?$`, 'iu'), OPENS_AFTER = new RegExp(`^\\.?[\\s:]+${HOURS_OF}(?!\\p{L})`, 'iu')
const ENDS = /^\.?\s*(?:$|[,;:!?)\n/&+–—-]|\.(?:\s|$))/u, LITTLE = /^\.?\s+(?:at|for|in|from|until|till?|by|and|or|to|thru|through|only|with|we|is|if|then|@)(?!\p{L})/iu
const BEFORE_THERE = /(?:^|[^\p{L}])(?:am|jeden|jeder|ab|bis|nur|nächsten|diesen|kommenden|immer|elke|iedere|cada|todo|todos|chaque|le|el|los|na|toda|todas)\s+$/iu, THE_SEA = /(?:^|[^\p{L}])(?:la|le|el|al|del|du|un|une|o|a|ao|no|na|ce|en|de|il|avec|et|und|and|y|e)\s+$/iu
const OF_TWO = '(?:\\s*(?:[-–—/&+]|,)\\s*|\\s+(?:and|or|to|thru|through|y|o|et|ou|und|oder|bis|a|à|al|au|até|e|en|of|tot|tm|t/m)\\s+|\\.\\s*|\\s+)(?:(?:le|la|el|los|il|den|am|the|o|a) )?'
const NEXT_DAY = new RegExp(`^\\.?${OF_TWO}(${FULL}|(?:${SHORTS.join('|')}))\\.?(?![\\p{L}'’])`, 'iu'), LAST_DAY = new RegExp(`(?<![\\p{L}'’])(${FULL}|(?:${SHORTS.join('|')}))\\.?${OF_TWO}$`, 'iu')
const MARKED = /^\.?\s*[-–—/&+]/u, MARKED_BEFORE = /[-–—/&+]\s*$/u

/** Whether another day stands beside it, in a language they share: "Mo-Fr", "sat and sun", "lun, mer, ven". Not "Sam et mon frère". */
function besideDay(name, langs, before, after, lang) {
  for (const [form, text, mark] of [[NEXT_DAY, after, MARKED], [LAST_DAY, before, MARKED_BEFORE]]) {
    const other = low(form.exec(text)?.[1])
    if (!other || other === name) continue
    // ("let's do Friday so nobody has school": a Dutch and German "do" stands beside no English day)
    if (!SHORT[other]) { if (tonguesOf(other).some((one) => langs.includes(one))) return true; continue }
    const [, theirs, word] = SHORT[other], own = SHORT[name][2]
    const shared = theirs.split(' ').filter((one) => langs.includes(one))
    // ("cerca del mar. Ven con tus amigos": no pair of Spanish days)
    if (!shared.length || (lang !== null && !shared.includes(lang) && !mark.test(text))) continue
    // ("we sat, mon": two words of their own prove nothing without a mark between them)
    if (mark.test(text) || !own || !word || (form === NEXT_DAY ? /^\.?\s+(?:and|y|et|und|e)\s/iu : /\s(?:and|y|et|und|e)\s+(?:(?:le|la|el|los|il|den|am|the) )?$/iu).test(text)) return true
  }
  return false
}
/** What a word that may be a day is where it stands. A name in full always is one. */
export function dayAt(text, at, word, tongues = () => tonguesFit(text), its = englishOf(text)) {
  const name = low(word), short = SHORT[name] ? name : name.replace(/s$/, '')
  if (!SHORT[short]) return 'day'
  const [, spoken, own] = SHORT[short], langs = spoken.split(' '), ofEnglish = spoken === 'en'
  // (a name is where a mark or a space is: "mon-ami", "so-called", "l'mon")
  const before = text.slice(Math.max(0, at - 40), at), rest = text.slice(at + word.length, at + word.length + 40), dot = /^\.(?!\p{L})/u.test(rest), after = dot ? rest.slice(1) : rest
  // (given.mjs reads the English names, "sun" by a rule of its own)
  if (ofEnglish && (short !== 'mon' || !isHers(its, before, after))) return 'day'
  // ("Fr. Müller")
  if (short === 'fr' && dot && /^\s+\p{Lu}\p{Ll}/u.test(after) && !DATE.test(after)) return 'no'
  if (/[@’']$/u.test(before) || /^(?:['’@]|-\p{L})/u.test(rest) && !NEXT_DAY.test(rest)) return 'no'
  if (text.trim().replace(/\.$/, '') === word) return 'maybe'
  // ("Mercado dom 9 a 14 h" is Spanish or Portuguese, and a Sunday in both)
  const fit = tongues(), lang = fit.length && (fit.length === 1 || fit.every((one) => langs.includes(one))) ? fit[0] : null, big = /^\p{Lu}/u.test(word)
  if (besideDay(short, langs, before, after, lang) && (langs.includes(lang) || lang === null || MARKED.test(after) || MARKED_BEFORE.test(before) || own !== true)) return 'day'
  if (!ofEnglish) {
    if (lang !== null && !langs.includes(lang)) return 'no'
    const comma = /^\s*,/.test(after), dated = DATE.test(after), timed = CLOCK.test(after), part = PART_THERE.test(after), shut = OPENS.test(before) || OPENS_AFTER.test(rest), each = BEFORE_THERE.test(before)
    if (own) {
      if (dot && (dated || timed || part || NUMBER.test(after))) return 'day'
      // ("cerca del mar 5 de junio", "avec Sam 20 h", "la mer, 12 mai")
      if (THE_SEA.test(before) || (comma && short !== 'so')) return 'no'
      if (lang === null) return dated || timed || shut ? 'maybe' : 'no'
      if (shut || (dated && (big || !comma))) return 'day'
      // ("Mercado dom 9 a 14 h"; "so 20 Uhr" may be "about 8 pm", and "so um 20 Uhr" is)
      if (short === 'so' && !big && /^\s+(?:um|gegen|ab)\s/iu.test(after)) return 'no'
      if (timed || part) return lang === 'de' && !big ? 'maybe' : 'day'
      return lang === 'de' && big && each ? 'day' : 'no'
    }
    // ("mié", "jue" and "sáb" are no word in any of the languages)
    if (dated || timed || part) return lang !== null || dot || big || SURE.has(short) ? 'day' : 'maybe'
    if (shut) return lang !== null || big || SURE.has(short) ? 'day' : 'maybe'
    if (NUMBER.test(after)) return dot || big ? 'day' : 'maybe'
    if (ENDS.test(rest) && (SURE.has(short) || (each && lang !== null))) return 'day'
    return each && (dot || (big && lang === 'de') || (lang === 'nl' && short !== 'ma')) ? 'day' : dot || SURE.has(short) ? 'maybe' : 'no'
  }
  // ("mon frère", "mon 5e anniversaire", but "Notre fête, mon 5 pm")
  if (ENGLISH_CLOCK.test(after) || ENGLISH_DATE.test(after) || PART.test(after)) return 'day'
  return /^\s+[\p{L}\d]/u.test(after) ? 'no' : 'maybe'
}

/** Whether the number behind a short English name is no day of a month and no hour: "yard sale sat 12 Oak St". */
export const countsOther = (text, { index, word }) => ENGLISH_DAYS.has(low(word)) && ((after) => /^\.?,?\s+\d{1,2}\s+\p{L}/u.test(after) && !DATE.test(after) && !CLOCK.test(after) && !LITTLE.test(after.replace(/^\.?,?\s+\d{1,2}/, '')))(text.slice(index + word.length))

const SHORT_NAMES = new RegExp(`(?<![\\p{L}\\d])(?:${SHORTS.join('|')})(?!\\p{L})`, 'giu')
/** The short names of days in some words, each with its place and what it is there. */
export function daysAt(text) {
  const words = String(text ?? '').normalize('NFC')
  // (the language is told once for these words, and kept nowhere: what somebody wrote stays in no shared store)
  let fit = null
  const its = englishOf(words)
  const tongues = () => (fit ??= tonguesFit(words))
  return [...words.matchAll(SHORT_NAMES)].map(({ 0: word, index }) => ({ index, word, day: SHORT_DAYS[low(word)], is: dayAt(words, index, word, tongues, its) }))
}

// ---- months ------------------------------------------------------------------------------------------------------------
// (also a name, a verb or another word in one of the languages: "march to the beat", "June Smith", "Julio", "Jan", "sept personnes")
const ALSO_WORDS = set('march mar mars may mai mei mayo maio maggio maja marca marco marzo april abril avril aprile june juni junio juin jun july juli julio jul august augustus aug jan sept sep dec')
const WHEN = /(?:\d(?:st|nd|rd|th|er|e|º|\.)?\s+(?:of\s+|de\s+|do\s+)?|(?:^|[^\p{L}])(?:in|im|en|em|since|until|till?|by|before|after|through|thru|during|from|this|next|last|every|each|early|mid|late|of|de|month of|seit|bis|ab|ende|anfang|mitte|desde|hasta|até|ate|depuis|jusqu['’]en|fin|début|principios de|vanaf|tot|sinds|begin|eind)[\s-]+)$/iu
// (what is counted: "march 5 miles", "august 20 Gäste", "may 3 kids come")
const DAY_OF_IT = /^\.?,?\s+(?:the\s+|den\s+)?(?:\d{1,2}(?:st|nd|rd|th|\.)?(?!\d|[:h%]|\s*(?:[ap]\.?m(?!\p{L})|uhr|miles?|km|k(?!\p{L})|kids|people|guests|children|friends|times|blocks|years?|g[äa]ste|kinder|leute|personnes|enfants|personas|niños|pessoas|crianças|personen|kinderen))|(?:19|20)\d\d(?!\d))/iu
const A_MONTH = new RegExp(`^${MONTH}$`, 'iu'), NEXT_WORD = /^\.?\s*(?:-|–|\/|,|&|to|and|or|y|e|et|und|bis|a|à|en|tot)\s*(\p{L}+)/iu, LAST_WORD = /(\p{L}+)\.?\s*(?:-|–|\/|,|&|\s(?:to|and|or|y|e|et|und|bis|a|à|en|tot))\s*$/iu
/** What a word that may be a month is where it stands. */
export function monthAt(text, at, word) {
  if (!ALSO_WORDS.has(low(word)) || text.trim() === word) return 'month'
  const before = text.slice(Math.max(0, at - 24), at), after = text.slice(at + word.length, at + word.length + 24)
  if (/^-\p{L}/u.test(after) && !A_MONTH.test(/^-(\p{L}+)/u.exec(after)[1])) return 'no'
  if (DAY_OF_IT.test(after) || WHEN.test(before)) return 'month'
  return A_MONTH.test(NEXT_WORD.exec(after)?.[1] ?? '') || A_MONTH.test(LAST_WORD.exec(before)?.[1] ?? '') ? 'month' : 'maybe'
}
