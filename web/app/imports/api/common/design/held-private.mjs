// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "My number is private, 555-0175", "halte meine Adresse privat", "keep this off the poster: Ann Lee": a thing of theirs is called private, in
// six languages, and that alone keeps it off a page. Read by the net of held-back.mjs, clause by clause. It counts only where the word is about
// the thing itself, by its name ("my number") or as it stands there ("555-0175 (private)"): "private lessons, 555-0175", "a private party, 9
// Quarry Road" and "the address is a private home" keep nothing off. Pure.
import { NOT_PUBLIC, OFF, WORDS } from './held-words.mjs'

const MARK = 0xE000, VALUE = '[\\uE000-\\uE0FF]+', list = (words) => `(?:${words})(?!\\p{L})`
const NAMES = '(?:(?:first|last|full|real|family) )?names?|surname|(?:nach|vor)?namen?|nombre|apellidos?|nome|sobrenome|cognome|nom(?: de famille)?|pr[ée]nom'
const PRICES = '(?:ticket )?price|cost|fee|rate|budget|preis|kosten|betrag|gebühr|precio|coste|costo|importe|tarifa|prix|tarif|montant|co[ûu]t|preço|custo|prezzo|importo'
const DETAILS = 'contact (?:details|info|information|data)|kontaktdaten|datos de contacto|coordonn[ée]es|dados de contato|(?:dati di )?contatt[oi]'
const MOBILE = 'portable|cellulare|telefonino|telem[óo]vel|m[óo]vil|festnetznummer'
const MAIL = '(?<=(?<!\\p{L})(?:my|meine|mon|mia|unsere|notre|nostra) )mail'
const STREET = '(?:street|house number|straße|strasse|hausnummer|morada|resid[êe]ncia|domic[ií]lio|domicile)'
const DET = "(?:(?:(?:my|our|his|her|their|the|this|that|meine?[nrsm]?|unsere?[nrsm]?|seine?[nrsm]?|die|das|der|den|mis?|nuestr[oa]s?|el|la|los|las|mon|ma|mes|notre|nos|son|sa|le|les|meus?|minhas?|nossos?|nossas?|os?|as?|il|lo|i|mio|mia|nostr[oa]) |l['’]|(?:\\p{L}[\\p{L}-]* )?\\p{L}[\\p{L}-]*['’]s |[\\uE000-\\uE0FF]+['’]s ))"
const IT = list("it|this|that|these|those|them|both|all of (?:it|this|that)|es|das|dies|die beiden|beides|sie|lo|la|los|las|esto|eso|ce|ça|cela|le|les|der|er|il|elle|ele|ela|él|ella|isso|isto|[oa]s?|questo|quello|ciò")
const IS = `(?:${list("is|are|stays?|remains?|(?:must|should|has to|have to|needs to|is to) (?:be|stay|remain|be kept)|to (?:stay|remain)|ist|sind|bleibt|bleiben|es|son|est[áa]n?|queda|debe (?:ser|quedar|permanecer)|est|sont|reste|restent|doit rester|é|são|fica|ficam|deve (?:ser|ficar|permanecer)|è|sono|resta|restano|rimane|deve (?:restare|rimanere|essere)")})(?: (?:both|beide|ambos|ambas|tous les deux|toutes les deux|entramb[ie])(?= ))?`
const VERY = '(?:(?:strictly|very|completely|totally|please|kept|still|also|absolutely|just|only|juste|seulement|uniquement|apenas|solamente|soltanto|streng|bitte|auch|nur|muy|estrictamente|totalmente|s[oó]lo|très|strictement|absolument|bem|estritamente|só|molto|strettamente|assolutamente|en|in|em|as|als|comme|como|come|por favor|per favore|svp) ){0,3}'
// (a noun behind it, and it is that noun's: "my address is a private home")
const END = `(?=\\s*(?:$|[.,;!?):]|[–—-]\\s|${VALUE}|(?:please|bitte|por|per|svp|s['’]il|thanks|so|but|aber|also|pero|mais|ma|ou|mas|not|nicht|no|pas|não|non|because|weil|porque|perché|car|(?:and|und|y|et|e)(?! (?:(?:free|open|available|anonymous|kostenlos|kostenfrei|gratis|anonym|gratuit|libre|livre|an[óo]nim)\\p{L}*(?!\\p{L})|(?!(?:${WORDS})(?!\\p{L}))\\p{L}+\\s*(?:$|[.,;!?]))))(?!\\p{L})))`
/** A clause that says no more than that: "strictly confidential", "è riservato", "entre nous". Whom it is said to, nobody can tell: they are asked. */
export const ONLY_PRIVATE = new RegExp(`^[^\\p{L}\\d]*(?:(?:${list("and|und|y|e|et")}) )?(?:(?:${IT}) )?(?:${IS} )?${VERY}(?:confidential|not public|nicht öffentlich|no públic[oa]|pas publi(?:c|que)|não públic[oa]|non pubblic[oa]|between (?:us|you and me)|off the record|(?:nur )?für uns|vertraulich|unter uns|confidencial(?:es)?|confidenciais|entre nosotros|entre n[óo]s|confidentiel(?:le)?s?|entre nous|riservat[oaie]|confidenzial[ei]|tra (?:di )?noi|(?:do(?: not|n['’]?t) )?tell (?:nobody|no one|anyone|anybody)|(?:erzählt?|sagt?|sag) (?:es |das )?(?:niemandem|keinem)|no (?:se )?lo digas a nadie|ne (?:le )?dis(?:tes)? (?:rien )?à personne|não (?:conte|diga) (?:isso )?a ninguém|non dirlo a nessuno)[^\\p{L}\\d]*$`, 'iu')
/** "… should not be shown", "ne doit pas apparaître", "non metterlo", "for you only: …", with a number, an e-mail or a street in it or beside it. */
export const NOT_SHOWN = /(?<!\p{L})(?:(?:should|must|may|shall)(?: not|n['’]?t) (?:be (?:shown|seen|printed|published|visible|listed|there|on)|appear|show up|stand)|soll(?:te)? (?:keiner|niemand) (?:wissen|sehen)|(?:soll(?:te)?|darf) nicht (?:drauf|erscheinen|zu sehen sein|sichtbar sein)|ne (?:doit|devrait) pas (?:appara[iî]tre|figurer|être (?:visible|affich\p{L}+|imprim\p{L}+|publi\p{L}+))|no debe(?:r[ií]a)? (?:aparecer|salir|verse)|não (?:deve|pode|deveria) (?:aparecer|ser (?:mostrad|publicad|impress)\p{L}+)|non metterl[oaie]|non (?:deve|dovrebbe) (?:comparire|apparire|essere (?:visibile|stampat\p{L}|pubblicat\p{L})))(?!\p{L})|^\s*(?:only for you|for you only|nur für (?:dich|euch|sie)|s[oó]lo para ti|só para você|(?:rien que|juste|seulement) pour (?:toi|vous)|solo per (?:te|voi)) ?:/iu
const KEEP = "(?:keep|leave|treat|hold|halten?|haltet|behandeln?|behandle|behandelt|lass(?:t|en)?|gard(?:e[rz]?|ons)|laisse[rz]?|traite[rz]?|mant[ée]n(?:ga|gan|er)?|manten(?:ga|gan|er)|guard(?:a|e|ar|en)|dej(?:a|e|ar|en)|trat(?:a|e|ar|en)|mantenh(?:a|am)|mant[ée]m|manter|deix(?:e|a|ar|em)|tieni|tenete|tenere|tenga|mantieni|mantenete|lascia(?:te)?|conserv\\p{L}{1,4})"
const KEEP_IT = "(?:mant[ée]nl[oa]s?|gu[áa]rdal[oa]s?|d[ée]jal[oa]s?|garde[rz]?-(?:le|la|les)|laisse[rz]?-(?:le|la|les)|tienil[oaie]|tenetel[oaie]|lascial[oaie]|mantenha-[oa]s?|deixe-[oa]s?|guarde-[oa]s?)"
const PLEASE = '(?:(?:please|bitte|por favor|svp|all|me|mir|uns) )?'
const STREETS = new RegExp([
  "\\d{1,5}[a-z]? (?!(?:am|pm|at|on|in|uhr|h|and|to) )(?:[\\p{L}'’.-]{1,24} ){1,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|place|pl|square|sq|way|terrace|close|crescent|highway|hwy)(?!\\p{L})\\.?",
  "\\d{1,4}(?: ?(?:bis|ter))?,? (?:rue|place|avenue|av\\.?|all[ée]e|chemin|impasse|quai|route|boulevard|bd|cours|square|ruelle)(?: (?:de|du|des|la|le|les)(?!\\p{L})){0,3} [\\p{L}'’-]{2,24}",
  "(?:calle|c/|avenida|avda\\.?|plaza|paseo|carrera|rua|av\\.|travessa|praça|largo|via|viale|piazza|corso|vicolo) ?(?:[\\p{L}'’.-]{1,24} ){1,4}?(?:n[.ºo°]* ?)?\\d{1,4}(?!\\d)",
  "[\\p{L}-]{2,30}(?:weg|straße|strasse|str\\.|gasse|allee|platz|damm|ufer|ring) \\d{1,4}(?: ?[a-d](?!\\p{L}))?", "[\\p{L}-]{2,30} (?:straße|strasse|str\\.|weg|gasse|allee|platz) \\d{1,4}", "(?:am|an der|im|in der|auf dem|auf der|zum|zur) [\\p{L}-]{3,30} \\d{1,4}(?!\\d|[.:]\\d| ?uhr)",
].map((one) => `(?<![\\p{L}\\d])(?:${one})`).join('|'), 'giu')
const PRICE = /(?<![\p{L}\d])(?:(?:R\$|US\$|[$€£]) ?\d{1,6}(?:[.,]\d{1,3})*|\d{1,6}(?:[.,]\d{1,3})* ?(?:€|£|\$|(?:euros?|eur|dollars?|usd|bucks|pounds?|pesos|reais)(?!\p{L})))/giu
const CALLED = "\\p{Lu}[\\p{L}'’-]*(?:\\.(?= ))?(?: (?:(?:de|da|di|do|von|van|del|la|le) )?\\p{Lu}[\\p{L}'’-]*){0,3}", TWO = CALLED.replace('{0,3}', '{1,3}')
const NAMED = new RegExp(`(?<=(?<!\\p{L})(?:[Nn]ame|[Nn]amen|[Nn]ombre|[Nn]ome|[Nn]om)(?: (?:is|ist|es|est|é|è))?[ :(]{1,3})${CALLED}|(?<=(?<!\\p{L})(?:I['’]m|I am|[Ii]ch hei(?:ß|ss)e|[Ii]ch bin|[Jj]e m['’]appelle|[Jj]e suis|[Mm]e llamo|[Ss]oy|[Mm]i chiamo|[Ss]ono|[Ss]ou|[Mm]e chamo|[Cc]hamo-me) )${CALLED}|(?<!\\p{L})${CALLED}(?=['’]s (?:(?:first|last|full|real) )?name(?!\\p{L}))|(?<=(?<!\\p{L})(?:[Kk]eep|[Ll]eave|[Gg]arde[rz]?|[Mm]ant[ée]n|[Mm]antenha|[Tt]ieni) (?:a )?)${CALLED}(?= (?:private|confidential|secret|off|out of|away from|priv|confid|secr|riserv|segret))|(?<=(?<!\\p{L})(?:[Hh]alte|[Hh]altet|[Bb]ehandle) )${TWO}(?= (?:bitte )?(?:privat|geheim|vertraulich))`, 'gu')
const I_AM = "i['’]m|i am|ich hei(?:ß|ss)e|ich bin|je m['’]appelle|je suis|me llamo|soy|mi chiamo|sono|(?:eu )?sou|(?:eu )?me chamo|chamo-me"
const PHONE = /(?<![\p{L}\d.,:/-])\+?\(?\d(?:[\s().\-/]{0,2}\d){6,14}(?![\p{L}\d]|[.,:/-]\d)/gu, DATE = /^(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d\d-\d\d)/
const ONLY_NAME = new RegExp(`^\\s*(?:(?:and|und|y|e|et) )?(${TWO})\\s*$`, 'u')
const MONEY = [[/R\$|reais/i, 'R\\$', 'reais'], [/\$|dollar|usd|bucks/i, '(?:US)?\\$', 'dollars?|usd|bucks'], [/€|eur/i, '€', 'euros?|eur'], [/£|pound/i, '£', 'pounds?|gbp'], [/pesos/i, '\\$', 'pesos']]
/** A price in every way a page may write it, as a pattern: "$40", "40 dollars", "40,00 €". */
export function priceWritten(said) {
  const [whole, parts = ''] = (/\d[\d.,]*/.exec(said)?.[0] ?? '').replace(/[.,]$/, '').split(/[.,](?=\d{1,2}$)/), [, sign, word] = MONEY.find(([is]) => is.test(said)) ?? MONEY[1]
  const number = `${whole.replace(/[.,]/g, '').replace(/\B(?=(?:\d{3})+$)/g, '[.,]?')}${/[1-9]/.test(parts) ? `[.,]${parts}` : '(?:[.,]00?)?'}`
  return `(?<![\\p{L}\\d]|\\d[.,])(?:${sign}\\s?${number}(?!\\d|[.,]\\d)|${number}\\s?(?:${sign}|(?:${word})(?!\\p{L})))`
}

/**
 * things: how a number, an e-mail and an address are called, as patterns ({ number, email, address }), and given(text): those that stand in a text.
 * → (clauses, i) => null, or what the clause at i calls private: { start, end, values, sorts } values: [{ value, sort }]. sorts: what it names
 * with no such value in it, before it or right behind it: whose that is, held-back.mjs finds out.
 */
export function privateReader({ number, email, address }, given, { negated, question, lives }) {
  const thing = `(?:${DET}){0,2}(?:(?:own|private|eigene) )?(?:${[email, DETAILS, number, MOBILE, MAIL, address, STREET, NAMES, PRICES].join('|')})(?!\\p{L})`, own = new RegExp(`(?<!\\p{L})(?:${NAMES})(?!\\p{L})`, 'iu'), price = new RegExp(`(?<!\\p{L})(?:${PRICES})(?!\\p{L})`, 'iu'), details = new RegExp(DETAILS, 'iu'), mail = new RegExp(`${MAIL}(?!\\p{L})`, 'iu'), mobile = new RegExp(`(?<!\\p{L})(?:${MOBILE})(?!\\p{L})`, 'iu'), street = new RegExp(`(?<!\\p{L})${STREET}(?!\\p{L})`, 'iu')
  const and = '(?:,? ?(?:and|or|&|und|oder|y|o|e|et|ou) )', some = `${VALUE}(?:${and}${VALUE})?`, each = `${thing}(?: ?(?:${IS} (?:(?:le|el|il|o) )?|[:(] ?)?${some}\\)?)?`, called = `${each}(?:${and}${each}){0,2}`, what = `(?:${called}|(?:${DET})?${some}|${IT})`
  const SAID = [
    // ("my number is private", "555-0175 is just for you")
    `(?<!\\p{L})(?<what>${what})(?:,? (?:which|that|die|der|das|que|qui|che))?(?: ${IS}|['’](?:s|re)(?!\\p{L})) ${VERY}(?:${WORDS})(?!\\p{L})${END}`,
    `(?<!\\p{L})(?<what>${what}) ${NOT_PUBLIC}(?!\\p{L})`, `(?<!\\p{L})(?<what>that|it)s ${VERY}(?:${WORDS})(?!\\p{L})${END}`, `^\\s*(?<what>both|beide|ambos|ambas|tous les deux|toutes les deux|entramb[ie]) ${VERY}(?:${WORDS})(?!\\p{L})${END}`,
    // ("my private number is 555-0175", "555-0175 is my private line". "Call my private number" is for whoever reads the page)
    `^\\s*(?:(?:and|und|y|e|et) )?(?<what>(?:my|meine?|mon|mi|(?:o )?meu|(?:il )?mio) (?:(?:private?|pers[öo]nliche) (?:(?:phone|cell|home) )?(?:${number}|${MOBILE})|(?:${number}|${MOBILE}) (?:priv[ée]|privad[oa]|privat[oa]|particular))(?: ${IS}(?: (?:le|el|il|o))?|:) ${some})`,
    `(?<what>${some}) ${IS} (?:my|meine?|mon|mi|(?:o )?meu|(?:il )?mio) (?:private?r? (?:line|phone|cell|number|nummer|anschluss|handy)|(?:${number}|${MOBILE}) (?:priv[ée]|privad[oa]|privat[oa]|particular))(?!\\p{L})`, `(?<!\\p{L})(?<what>c['’])est ${VERY}(?:${WORDS})(?!\\p{L})${END}`, `^\\s*(?:(?:y|e|et|pero|mas|ma|and|but|und|aber) )?(?<what>)(?:(?:which|die|der|que|qui|che) )?${IS} ${VERY}(?:${WORDS})(?!\\p{L})${END}`,
    // ("keep my number private", "keep this off the poster")
    `(?<!\\p{L})${KEEP} ${PLEASE}(?<what>${what}) ${VERY}(?:(?:${WORDS})(?!\\p{L})${END}|${OFF}(?!\\p{L}))`, `(?<!\\p{L})${KEEP_IT}(?<what>) ${VERY}(?:${WORDS})(?!\\p{L})${END}`,
    `(?<!\\p{L})${KEEP} ${PLEASE}(?<what>${what}) to yoursel(?:f|ves)(?!\\p{L})`,
    `(?<!\\p{L})${KEEP} ${VERY}(?:${WORDS}):? ?(?<what>${called}|${some})`,
    // ("meine Nummer bitte vertraulich behandeln")
    `(?<!\\p{L})(?<what>${what})(?: (?:soll(?:te|en|ten)?|muss|müssen|bitte))? ${VERY}(?:${WORDS}) (?:halten|behandeln|lassen|bleiben|sein)(?!\\p{L})`,
    // ("555-0175 (private)", "confidential: 555-0175", "number private". "Privat: 0351 555012" on a card is the number at home)
    `(?<what>${some}) ?(?:\\(|[–—-] )${VERY}(?!privat(?!\\p{L}))(?:${WORDS})(?!\\p{L})(?:\\)|${END})`, `^\\s*${VERY}(?:${WORDS})(?: [–—-] |: ?)(?<what>${called}|${some})`, `^\\s*(?:(?:and|und|y|e|et) )?(?<what>${called}) ${VERY}(?:${WORDS})(?!\\p{L})(?=\\s*(?:$|[.,;!?)]|(?:please|bitte|por favor|svp)))`,
  ].map((one) => new RegExp(one, 'iu')), ALONE = new RegExp(`^\\s*${VERY}(?:private|privad[oa]|priv[ée]e?|privat[oa])(?: (?:please|bitte|por favor|svp|per favore))?\\s*$`, 'iu')
  const THING = new RegExp(`(?<!\\p{L})(?<what>${called})`, 'iu')
  const NOT_SO = new RegExp(`(?:${negated.source})(?:\\s+(?:have|need|want|has|needs|please|bitte))?(?:\\s+to)?\\s*$`, 'iu')
  // ("call 555-0175, it is confidential", "for your information: 555-0175", "calls to this number are private": said to the guests. These words keep
  // something off only where they are about a thing of their own, or with an order or an "only")
  const SOFT = /confiden|vertraulich|riservat|(?<!\p{L})(?:for (?:you|your|our)|(?:zur|nur zur) info|unter uns|für (?:dich|euch|sie|uns)|para (?:ti|vos|usted|você)|per (?:te|voi|lei)|pour (?:toi|vous))/iu, FIRM = new RegExp(`(?<!\\p{L})(?:${KEEP}|${KEEP_IT}|only|just|juste|nur|s[oó]lo|solamente|soltanto|só|apenas|seulement|uniquement)(?!\\p{L})`, 'iu')
  // ("the number 555-0175 is confidential")
  const THE_ONE = new RegExp(`^\\s*(?:the|die|la|el|le|l['’]|o|a|il) ?(?:${number}|${email}|${MAIL}|${MOBILE}) ${VALUE}`, 'iu')
  const OF_CALLS = /(?<!\p{L})(?:calls?|texts?|messages?|talks?|conversations?|anrufe?|gespräche?|nachrichten|llamadas?|mensajes?|appels?|messages?|liga[çc]\p{L}+|chiamate?|messaggi)(?: \p{L}{1,5}){0,2}\s*$/iu, LABEL = new RegExp(`^\\s*${VERY}(?:${WORDS})(?: [–—-] |: ?)`, 'iu')
  const toGuests = (said, start, whole, sorts, mine) => OF_CALLS.test(whole.slice(0, start)) || (LABEL.test(said) ? !/(?<!\p{L})(?:only|nur|s[oó]lo|só|apenas|seulement|uniquement)(?!\p{L})/iu.test(said) : SOFT.test(said) && !FIRM.test(said) && !((mine || THE_ONE.test(said)) && sorts.length) && !sorts.some((sort) => sort !== 'number' && sort !== 'email'))
  const HOME = new RegExp(`(?:${lives.source}|abit(?:o|iamo))|(?<!\\p{L})(?:${I_AM}|home|my place|bei mir|zuhause|chez (?:moi|nous)|(?:en|in|a|em) casa|casa (?:mia|nostra|mía)|(?:my|our|his|her|their|meine?[mnr]?|unsere?[mnr]?|mon|ma|notre|mi|nuestr[oa]|(?:o |a )?(?:meu|minha|nosso|nossa)|(?:il |la )?(?:mio|mia|nostr[oa])|\\p{L}+(?:['’]s|s['’])) (?:own )?(?:home|house|flat|apartment|haus|wohnung|casa|piso|apartamento|maison|appartement|appartamento))(?=\\s*(?:$|[,:(]|${VALUE}|(?:at|in|on|am|an|en|au|à|na|no|de la|del|is|ist|est|es|é|è)(?!\\p{L})))`, 'iu'), A_PLACE = new RegExp(`(?:^|\\s)${DET}\\p{L}[\\p{L}'’-]*(?: \\p{L}[\\p{L}'’-]*){0,3}\\s*,?\\s*$`, 'iu')
  const OWN_THING = new RegExp(`^\\s*(?:(?:and|und|y|e|et) )?(?:my|meine?|mon|ma|mi|(?:o |a )?(?:meu|minha)|(?:il |la )?(?:mio|mia)) ${thing}\\s*$`, 'iu')
  // ("my number is 555-0175", "I live at 9 Quarry Road": what is said of it in the next clause is said of a thing of their own)
  const OWN_SAID = new RegExp(`^\\s*(?:[^\\uE000-\\uE0FF]*(?<!\\p{L}))?(?:(?:${lives.source}|abit(?:o|iamo)) ?(?:in |a |der |die |na |no |en |au )?|(?:my|meine?|mon|ma|mi|(?:o |a )?(?:meu|minha)|(?:il |la )?(?:mio|mia)) ${thing}(?: ${IS}(?: (?:le|el|il|o|la))?|['’]s|:)? ?)${some}\\s*$`, 'iu'), SAID_ALONE = new RegExp(`^\\s*${VERY}(?:${WORDS})(?: (?:please|bitte|por favor|svp|per favore))?\\s*$`, 'iu')
  const ONLY_THIS = new RegExp(`^\\s*(?:(?:and|und|y|e|et|ps:?|btw) )?(?:(?:tel|fon|ph)\\.?:? |(?:${lives.source}|abit(?:o|iamo)) ?(?:in |a |der |die |na |no |en |au )?|(?:you can )?(?:call|text|reach|ring)(?: or text)? (?:me|us)(?: at| on)? |(?:${I_AM}) |${thing}(?: ${IS}(?: (?:le|el|il|o))?|['’]s|:)? ?)?${some}(?: ${IS} ${thing})?\\s*$`, 'iu')
  const read = new WeakMap()
  /** A clause with each value in it as one letter repeated, so that every place in it stays the same. */
  function marked(one) {
    if (read.has(one)) return read.get(one)
    const text = one.said.replace(/[.!?;,\s]+$/, ''), has = []
    let masked = text
    const mark = (value, sort, at, more) => { if (at < 0 || has.length > 200 || /[\uE000-\uE0FF]/.test(masked.slice(at, at + value.length))) return; masked = masked.slice(0, at) + String.fromCharCode(MARK + has.length).repeat(value.length) + masked.slice(at + value.length); has.push({ value, sort, at, more }) }
    for (const { value, sort } of given(text).sort((a, b) => (a.sort === 'address') - (b.sort === 'address'))) if (sort !== 'address') mark(value, sort, masked.indexOf(value))
    for (const { 0: value, index } of text.matchAll(PHONE)) if (!DATE.test(value)) mark(value, 'number', index, true)
    for (const { 0: value, index } of text.matchAll(PRICE)) mark(value, 'price', index)
    // (the longer of two readings: "9 Quarry road" and "9 Quarry", "73 rue Victor Hugo" and "73 rue Victor")
    const streets = [...[...text.matchAll(STREETS)].map(({ 0: value, index }) => ({ value: value.trim(), at: index })), ...given(text).filter(({ sort }) => sort === 'address').map(({ value }) => ({ value, at: text.indexOf(value) }))]
    for (const { value, at } of streets.sort((a, b) => b.value.length - a.value.length)) mark(value, 'address', at)
    for (const { 0: value, index } of text.matchAll(NAMED)) mark(value, 'name', index)
    const done = { text, masked, has }
    read.set(one, done)
    return done
  }
  const inside = (masked, has) => [...new Set([...masked].map((letter) => letter.charCodeAt(0) - MARK).filter((i) => i >= 0 && i < 256))].map((i) => has[i])
  const sortsOf = (said, sortsIn) => (details.test(said) ? ['number', 'email', 'address'] : [...new Set([...sortsIn(said), ...(street.test(said) ? ['address'] : []), ...(mobile.test(said) ? ['number'] : []), ...(mail.test(said) ? ['email'] : [])]), ...(own.test(said.replace(new RegExp(`(?:${email})`, 'giu'), ' ')) ? ['name'] : []), ...(price.test(said) ? ['price'] : [])])
  const out = (found) => found.map(({ value, sort }) => ({ value, sort }))
  // ("my address is private, Flat 3, 9 Quarry Road, 55437 Springfield": whatever has a number in it and is no day, hour or price)
  const DOOR = /^\s*(?:flat|apt|apartment|suite|unit|floor|box|p\.?o\.? box|piso|apto|scala|interno|haus|etage)\.? ?\d{1,4}[a-z]?\s*$/iu, PART = /^\s*(?:\d{4,5}(?:-\d{3})? \p{Lu}[\p{L}'’. -]{1,30}|\p{Lu}[\p{L}'’. -]{1,30} (?:[A-Z]{2} )?\d{5})\s*$/u
  /** asked: where their words already ask to keep something off ("don't print my name"), for what has no reader of its own there: a name, a price, a street in small letters. little: nothing else is said there. */
  return function privateIn(all, i, sortsIn, asked = null) {
    const one = all[i], { text, masked, has } = marked(one)
    if (text.length > 400 || question.test(text)) return null
    const at = (j) => (all[j]?.at === one.at ? all[j] : null), bare = (j) => { const near = at(j), its = near && marked(near); return its && ONLY_THIS.test(its.masked) ? its.has : null }
    const match = asked ? THING.exec(masked.slice(asked.end)) ?? THING.exec(masked) : ALONE.test(masked) ? null : SAID.map((said) => said.exec(masked)).find((found) => found && !NOT_SO.test(masked.slice(0, found.index)))
    const behind = () => { const more = []; for (let j = i + 1; j < i + 6 && /,\s*$|:\s*$/.test(all[j - 1].said); j += 1) { const its = bare(j), name = at(j) && ONLY_NAME.exec(marked(at(j)).text)?.[1]; if (its) more.push(...its); else if (name) more.push({ value: name, sort: 'name' }); else if (at(j) && [DOOR, PART].some((part) => part.test(marked(at(j)).text))) more.push({ value: marked(at(j)).text.trim(), sort: 'address', part: true }); else break } return more }
    if (asked && !match) { const near = asked.little ? [bare(i - 1) ?? [], behind().slice(0, 1)].find((its) => its.length) : null; return near ? { start: asked.start, end: asked.end, values: out(near), sorts: [] } : null }
    const ownBefore = Boolean(!asked && at(i - 1) && OWN_SAID.test(marked(at(i - 1)).masked))
    if (!match) {
      // ("555-0175, private")
      const before = ALONE.test(masked) || (ownBefore && SAID_ALONE.test(masked) && (FIRM.test(masked) || ONLY_PRIVATE.test(masked))) ? (bare(i - 1) ?? []).filter(({ sort }) => sort !== 'price' && sort !== 'name') : []
      return before.length ? { start: 0, end: text.length, values: out(before), sorts: [] } : null
    }
    const from = asked && match.input.length < masked.length ? asked.end : 0, { what: said } = match.groups, start = from + match.index, rest = masked.slice(start + match[0].length), sorts = (/[\p{L}]{3}/u.test(said) ? sortsOf(said, sortsIn) : []), mine = /(?<!\p{L})(?:my|mein\p{L}*|mis?|mon|ma|meus?|minha|mio|mia)(?!\p{L})/iu.test(said), whose = /['’]s |(?<!\p{L})(?:his|her|their|seine?[nrsm]?)(?!\p{L})/iu.test(said)
    // ("my address, 9 Quarry Road, is confidential")
    const goesOn = !said && at(i - 2) && OWN_THING.test(marked(at(i - 2)).masked), its = goesOn && own.test(at(i - 2).said) && ONLY_NAME.exec(marked(at(i - 1)).text)?.[1]
    if (its) return { start, end: start + match[0].length, values: [{ value: its, sort: 'name' }], sorts: [] }
    if (!asked && !goesOn && !(ownBefore && !masked.slice(0, start).trim() && !LABEL.test(masked)) && toGuests(match[0], start, masked, sorts, mine)) return null
    // ("our studio, 9 Quarry Road, is private", "the garden at 9 Quarry Road is private": that is what stands there, and the guests need the street. "My house" is not)
    if (!asked && !sorts.length && !FIRM.test(match[0])) {
      const held = inside(said, has), lead = held.length ? masked.slice(0, start) : '', before = at(i - 1) && bare(i - 1), its = at(i - 2) && marked(at(i - 2)), streets = (all) => all.length && all.every(({ sort }) => sort === 'address')
      if (streets(held) && /\p{L}/u.test(lead) && !HOME.test(lead)) return null
      if (!held.length && its && !its.has.length && before && streets(before) && A_PLACE.test(its.masked) && !HOME.test(its.masked) && !sortsOf(its.masked, sortsIn).length) return null
    }
    // ("only for you: $5", "Ann Lee - intern")
    if (!asked && LABEL.test(match[0]) && !sorts.length && inside(said, has).every(({ sort }) => sort === 'price')) return null
    if (!asked && /(?<!\p{L})intern$/iu.test(match[0].trim()) && inside(said, has).some(({ sort }) => sort === 'name')) return null
    if (asked && (!sorts.length || Math.max(start - asked.end, asked.start - start - match[0].length) > 40)) return null
    let end = start + match[0].length, values = inside(said, has)
    if (sorts.length) {
      const wanted = sorts.filter((sort) => !values.some((has) => has.sort === sort)), near = inside((asked ? /^(?:[^\uE000-\uE0FF]{0,40}:)?[\s:(–-]*[\uE000-\uE0FF]+/ : /^[\s:(–-]*[\uE000-\uE0FF]+(?: (?:and|or|und|y|e|et|ou|o|oder) [\uE000-\uE0FF]+)?/).exec(rest)?.[0] ?? '', has).filter(({ sort }) => wanted.includes(sort)), next = behind()
      if (near.length) end = text.length
      values.push(...near)
      // ("my name is private: Ann Lee")
      const called = wanted.includes('name') && !near.some(({ sort }) => sort === 'name') && /^\s*[:(–-]/.test(rest) ? ONLY_NAME.exec(text.slice(end).replace(/^[\s:(–-]+|\)\s*$/g, ''))?.[1] : null
      if (called) { near.push({ value: called, sort: 'name' }); values.push(near.at(-1)); end = text.length }
      const open = wanted.filter((sort) => !near.some((has) => has.sort === sort))
      if (open.length || (sorts.includes('address') && /,\s*$/.test(one.said))) values.push(...next.filter(({ sort, part }) => open.includes(sort) || (part && sorts.includes('address'))))
      const still = open.filter((sort) => !values.some((has) => has.sort === sort))
      // ("my name is Ann Lee": said somewhere else)
      if (still.includes('name') && mine) { const told = all.flatMap((each) => marked(each).has.filter((has) => has.sort === 'name' && (new RegExp(`(?<!\\p{L})(?:${I_AM}) $`, 'iu').test(marked(each).text.slice(0, has.at)) || /(?<!\p{L})(?:my|mein|mi|mon|meu|mio) (?:full |last |first )?\p{L}+(?: \p{L}+)?[ :(]{1,3}$/iu.test(marked(each).text.slice(0, has.at))))); values.push(...told.slice(0, 1)) }
      // (the only price there is, and the only street)
      const only = (sort) => { const told = all.flatMap((each) => marked(each).has.filter((has) => has.sort === sort)); return new Set(told.map(({ value }) => value.toLowerCase())).size === 1 ? told.slice(0, 1) : [] }
      if (still.includes('price')) values.push(...only('price'))
      return { start, end, values: out(values), sorts: whose ? [] : still.filter((sort) => ['number', 'email', 'address'].includes(sort)), told: { address: only('address'), number: only('number').filter(({ more }) => more) } }
    }
    if (values.length) return { start, end, values: out(values), sorts: [] }
    // ("surprise party, 9 Quarry Road, keep it secret": that is for the guests)
    if (/secre|geheim|segre/iu.test(match[0]) || (/yoursel/iu.test(match[0]) && !ownBefore)) return null
    // ("keep this private: Ann Lee, 9 Quarry Road")
    if (/^\s*:/.test(rest) || (!rest && /:\s*$/.test(one.said))) {
      const name = ONLY_NAME.exec(text.slice(end).replace(/^\s*:/, ''))?.[1]
      values = [...inside(rest, has), ...(name ? [{ value: name, sort: 'name' }] : []), ...behind()]
      return values.length ? { start, end: text.length, values: out(values), sorts: [] } : null
    }
    // ("my number is 555-0175, keep it private")
    const here = inside(masked.slice(0, start), has).filter(({ sort }) => sort !== 'name'), several = /(?:both|these|those|them|beide|amb[oa]s|deux|entramb|los|las|les|all)/iu.test(said)
    if (here.length) return { start, end, values: out(several ? here : here.slice(-1)), sorts: [] }
    for (let j = i - 1; j >= i - (several ? 4 : 1); j -= 1) { const its = bare(j) ?? (at(j) ? marked(at(j)).has.filter(({ sort }) => sort === 'number' || sort === 'email') : []); if (!its.length) break; values.push(...its) }
    return values.length ? { start, end, values: out(values), sorts: [] } : null
  }
}
