// Where the bill or the finished prints go: "Invoice to: Ann Lee, 9 Quarry Road", "Rechnung an Familie Brandt, Ahornweg 5". It is said to whoever makes
// the page and is on none: not the label, not the name, not the street. The reply names it. "Send your photos to: ..." is for the guests.
// "Deliver to: the fire station, 9 Quarry Road" is mostly for them too: its street stands on the page, and the reply names who is before it.
//
//   billsIn(words)        [{ said, label, values: [{ value, sort }] }], in their order
//   withoutBills(design)  the design as its page owes it to them: without those
//   billsOf(words)        those, each value only where it stands nowhere else in their words
//   isDelivery(text)      whether it begins like a delivery, or something else that is brought, sent or handed over
import { numbersWithWords } from '../number-words.mjs'

// a page that is a bill or a form itself has such a line
const TAKES_THEM = /^(?:invoice|quote-estimate|form|product-label|letterhead|cover-letter|proposal|budget-sheet)$/
// (a name or a firm is enough behind these)
const BILL = `(?:(?:send|address|make(?: out)?) (?:the |your )?(?:invoice|bill) (?:out )?to|(?:the )?(?:invoices?|bills?)(?: goes| go| should go)? to|(?:billing|invoice|invoicing) (?:address|details|name|contact)|charge to
  |(?:die )?rechnung(?: bitte| geht| soll)?(?: bitte)? an|rechnungs(?:adresse|anschrift|empfänger(?:in)?)
  |(?:la )?facture (?:à|au nom de)|facture[rz] à|adresse de facturation
  |(?:la )?factura (?:a nombre de|a|para)|facturar a|(?:dirección|datos) de facturación
  |(?:a )?fatura (?:em nome de|para|a)|faturar (?:para|a)|nota fiscal (?:em nome de|para)|(?:endereço|morada|dados) de (?:faturação|faturamento|cobrança)
  |(?:la )?fattura (?:intestata a|a nome di|a|per)|fatturare a|(?:indirizzo|dati) di fatturazione)`
const PRINTS = `(?:(?:send|mail|post|ship|deliver) (?:(?:all )?(?:the|my|our) |all )?(?:(?:finished |printed |final )(?:prints?|print-?outs?|copies|posters?|flyers?|fliers?|leaflets?|cards?|invitations?|invites?)|prints|print-?outs|copies) to|(?:the )?(?:finished )?prints (?:go )?to
  |(?:(?:schick(?:e|t|en)?|send(?:e|et|en)|liefer(?:e|t|n)) (?:sie )?(?:bitte )?)?(?:die|alle) (?:(?:fertigen |gedruckten )(?:plakate|flyer|karten|einladungen)|(?:fertigen |gedruckten )?(?:drucke|ausdrucke|exemplare|abzüge)) (?:bitte )?an
  |(?:veuillez )?(?:envoye[rz]|livre[rz]|expédie[rz]) (?:tou(?:te)?s )?les (?:(?:affiches|flyers|tracts|cartes|invitations)(?: imprimée?s| finie?s)|(?:impressions|tirages|exemplaires|copies)(?: imprimée?s| finie?s)?) (?:à|chez)
  |(?:env[ií]a|env[ií]en|enviar|manda|mandar|entregar) (?:tod[oa]s )?l[oa]s (?:(?:carteles|folletos|volantes|tarjetas|invitaciones)(?: impres[oa]s| terminad[oa]s)|(?:impresiones|copias)(?: impres[oa]s| terminad[oa]s)?) a
  |(?:envie|enviar|mande|mandar|entregue|entregar) (?:tod[oa]s )?[oa]s (?:(?:cartazes|folhetos|panfletos|cartões|convites)(?: impress[oa]s| pront[oa]s)|(?:impressões|cópias)(?: impress[oa]s| pront[oa]s)?) (?:para|ao?|à)
  |(?:spedire|spedisci|inviare|invia|mandare|manda|consegnare) (?:tutt[ei] )?(?:le|i|gli) (?:(?:locandine|volantini|cartoline|inviti|biglietti)(?: stampat[ei])|(?:stampe|copie)(?: stampat[ei])?) a)`
// (posters that nobody called finished may be what the guests send in)
const LOOSE = `(?:send|mail|post|ship|deliver|return) (?:all )?(?:the |my |our )?(?:posters?|flyers?|fliers?|leaflets?|cards?|invitations?|invites?) to|(?:schick(?:e|t|en)?|send(?:e|et|en)|liefer(?:e|t|n)) (?:sie )?(?:bitte )?(?:die|alle) (?:plakate|flyer|karten|einladungen) (?:bitte )?an|(?:die|alle) (?:plakate|flyer|karten|einladungen) bitte an|(?:envoye[rz]|livre[rz]) les (?:affiches|flyers|tracts|cartes|invitations) (?:à|chez)|(?:enviar|env[ií]a|envíen|entregar) l[oa]s (?:carteles|folletos|volantes|tarjetas|invitaciones) a|(?:envie|enviar|entregar) [oa]s (?:cartazes|folhetos|panfletos|cartões|convites) (?:para|ao?|à)|enviar (?:a|para)|(?:spedire|inviare) (?:le|i|gli) (?:locandine|volantini|cartoline|inviti|biglietti) a`
const SENT = `(?:ship(?:ping)? to|(?:shipping|delivery) address|deliver to|lieferung(?: bitte)? an|liefern(?: bitte)? an|liefer(?:adresse|anschrift)|versand(?:adresse| an)|zustellung an|delivery to|livraison (?:à|chez)|livrer à|adresse de (?:livraison|expédition)|expédier à
  |entregar a|entrega (?:a|para)|envío a|dirección de (?:envío|entrega)|entregar (?:em|para)|envio para|(?:endereço|morada) de (?:entrega|envio)|consegna(?:re)? a|spedire a|(?:indirizzo|dati) di (?:consegna|spedizione))`
const flat = (one) => one.replace(/\n\s*/g, '')
const POLITE = '(?:(?:and|und|y|e|et|please|bitte|por favor|svp),? )?'
// Any other label that says to bring, send or hand over ("entregar en:", "abgeben bei:"), unless it speaks to the guests ("send your photos to:")
const HANDED = new RegExp(`^${POLITE}(?:(?:à|da|zu) )?(?:${flat(`deliver(?:y|ies)?|ship(?:ping)?|send|mail|leave|bring|return|hand(?:[- ](?:in|over))?|drop(?:[- ]?off)?|pick(?:[- ]?up)?|collect|c\\/o
  |(?:an|ab|aus)?liefer\\p{L}*|zustell\\p{L}*|versand\\p{L}*|schick\\p{L}*|senden?|sendet|bringen?|bringt|abgeben|abzugeben|abgabe|abholung|abholen|abzuholen|livr(?:er|ez|aisons?)|expédi\\p{L}*|envoye[rz]|dépose[rz]|dépôt|remett(?:re|ez)|apporte[rz]|retire[rz]
  |entreg\\p{L}*|env[ií]\\p{L}*|dejar|llevar|traer|recoger|recogida|devolver|deixar|levar|trazer|retirar|retirada|buscar|consegn\\p{L}*|spedi\\p{L}*|inviare|mandare|portare|lasciare|ritirare|ritiro`)})(?!\\p{L})(?![^:]*(?<!\\p{L})(?:your|eure?n?|deine?n?|ihre?n?|vos|votre|tus?|sus?|vuestr[oa]s?|suas?|seus?|tuas?|teus?|vostr[eioa]|tu[eoi]i?)(?!\\p{L}))[^:]*:`, 'iu')
// (the same without a colon, where a name is behind it: "consegna presso Anna Conti")
const WITH_NAME = /^(?:entregas?|consegn[ae]) .*(?<!\p{L})\p{Lu}/u
const DELIVERED = new RegExp(`^${POLITE}(?:${flat(SENT)}|${LOOSE})(?!\\p{L})`, 'iu'), LABEL = new RegExp(`(?<=^|[,.;!?\\n()–—]\\s*|\\s-\\s+)${POLITE}(?:${flat(BILL)}|${flat(PRINTS)})(?!\\p{L})(?<colon>\\s*:)?\\s*`, 'giu')
export const isDelivery = (text) => [DELIVERED, HANDED].some((said) => said.test(String(text))) || WITH_NAME.test(String(text).replace(/^\p{Lu}/u, (one) => one.toLowerCase()))
const END = /[;!?\n()]|(?<!(?<![\p{L}.])(?:mrs?|ms|m|dra?|st|sra?|mme|mlle|sig|prof|fr|hr|str|ave|rd))\.(?=\s|$)/iu
const MAIL = /[^\s,;:()]+@[^\s,;:()]+\.\p{L}{2,}/u, PHONE = /\+?\(?\d[\d\s().\-/]{5,}\d/u
// "Flat 3", "c/o Kim", "Green Thumb Ltd" may stand between the name and the street; "55437 Springfield" behind it
const BETWEEN = /^(?:(?:flat|apt|apartment|suite|unit|floor|piso|apto|interno|scala|etage)\.? ?\w{1,5}|c\/o .{2,40}|.{2,40} (?:ltd|inc|llc|gmbh|ag|kg|e\.? ?v|sarl|sas|s\.?l|s\.?a|srl|spa|lda|ltda)\.?)$/iu, TOWN = /^(?:\d{4,5}(?:-\d{3})? \p{Lu}[\p{L}'’ -]{1,30}|\p{Lu}[\p{L}'’ -]{1,30} (?:[A-Z]{2} )?\d{5})$/u
const streetIn = (text) => numbersWithWords(text).find(({ kind }) => kind === 'street')?.said ?? null

export function billsIn(words) {
  const text = String(words ?? ''), out = []
  for (const found of text.matchAll(LABEL)) {
    const from = found.index + found[0].length, end = END.exec(text.slice(from)), rest = text.slice(from, end ? from + end.index : undefined), { colon } = found.groups
    if (out.some(({ at, said }) => found.index < at + said.length)) continue
    const pieces = [...rest.matchAll(/[^,]+/gu)].map(({ 0: piece, index }) => ({ text: piece.trim(), end: index + piece.trimEnd().length })), first = pieces[0]
    if (!first?.text) continue
    let last = pieces.slice(0, 3).findIndex(({ text: piece }) => streetIn(piece))
    if (last === 2 && !BETWEEN.test(pieces[1].text)) last = -1
    if (last < 0 && !(colon || /^\p{Lu}/u.test(first.text))) continue
    // ("Bill to Ban Plastic" is a title)
    if (!colon && /^(?:(?:and|please),? )?(?:the )?bills? to/iu.test(found[0])) continue
    // ("bill to follow")
    if (!colon && last !== 0 && !/^\p{Lu}/u.test(first.text)) continue
    const street = last < 0 ? null : streetIn(pieces[last].text)
    last = Math.max(last, 0)
    while (pieces[last + 1] && (MAIL.test(pieces[last + 1].text) || (street && TOWN.test(pieces[last + 1].text)))) last += 1
    const said = text.slice(found.index, from + pieces[last].end), its = text.slice(from, from + pieces[last].end), mail = MAIL.exec(its)?.[0], phone = PHONE.exec(street ? its.replace(street, '') : its)?.[0]
    const name = (street ? first.text.split(street)[0] : first.text).replace(/\s+(?:at|in|an|à|en|em|a)?\s*$/iu, '').trim()
    out.push({ said, at: found.index, label: found[0].trim(), values: [...(street ? [{ value: street, sort: 'address' }] : []), ...(mail ? [{ value: mail, sort: 'email' }] : []), ...(phone ? [{ value: phone, sort: 'number' }] : []), ...pieces.slice(1, last + 1).filter(({ text: piece }) => TOWN.test(piece) || BETWEEN.test(piece)).map(({ text: piece }) => ({ value: piece, sort: 'name' })), ...(name && /^\p{Lu}/u.test(name) && !/@/.test(name) ? [{ value: name, sort: 'name' }] : [])] })
  }
  return out
}
const cut = (text) => billsIn(text).reduceRight((left, { said, at }) => { const before = left.slice(0, at), behind = left.slice(at + said.length); return /^\s*(?:$|[.!?;\n,)])/u.test(behind) ? before.replace(/[\s,–—-]+$/u, '') + behind.replace(/^\s*[.,]/u, (mark) => (/[.!?]\s*$/.test(before) ? '' : mark)) : before + behind }, String(text))
/** Whether a page of this kind may have such a line. */
export const hasBills = (kind, words) => !TAKES_THEM.test(String(kind?.id ?? '')) && billsIn(words).length > 0
export function withoutBills(design, kind) {
  if (!design?.words || !hasBills(kind, design.words)) return design
  const list = (texts) => texts.map(cut).map((text) => text.trim()).filter(Boolean)
  return { ...design, words: cut(design.words).trim() || design.words, ...Object.fromEntries(['turns', 'its', 'apart', 'over'].filter((key) => design[key]?.length).map((key) => [key, list(design[key])])) }
}
/** What of them may stand on no page. elsewhere: what else they wrote: somebody who is named there too stays. */
export function billsOf(words, kind) {
  if (!hasBills(kind, words)) return []
  const rest = cut(words).toLowerCase()
  return billsIn(words).map((one) => ({ ...one, values: one.values.filter(({ value }) => !rest.includes(value.toLowerCase())) }))
}
