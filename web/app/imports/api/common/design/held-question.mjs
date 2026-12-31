// "“555-0133” is on the page. Take it off or leave it on?": what a reply ends with when nobody could tell whether something may stand on a page,
// in five languages, with the two buttons under it, and "Put it back" once it was taken off. What a button says is what it does, and what it sends is
// read by no agent. And how plain typed answers are read. Pure, and small: the page has it too (held-asked.mjs reads the rest, on the server).
const SAID = {
  en: { ask: ['{} is on the page. Take it off or leave it on?', '{} are on the page. Take them off or leave them on?'], off: ['Take it off', 'Take them off'], on: ['Leave it on', 'Leave them on'], back: ['Put it back', 'Put them back'], took: 'I took {} off the page. Say “put it back” if you want it there.', stays: 'OK, still on the page: {}.', again: 'Back on the page: {}.', offer: ['{} is off the page. Put it back or leave it off?', '{} are off the page. Put them back or leave them off?'], out: ['Leave it off', 'Leave them off'] },
  es: { ask: ['En la página está {}. ¿Quitar o dejar?', 'En la página están {}. ¿Quitar o dejar?'], off: ['Quitar'], on: ['Dejar'], back: ['Volver a poner'], took: 'Quité {} de la página. Di “vuelve a ponerlo” si lo quieres ahí.', stays: 'De acuerdo, sigue en la página: {}.', again: 'De nuevo en la página: {}.', offer: ['{} no está en la página. ¿Volver a poner o dejar fuera?', '{} no están en la página. ¿Volver a poner o dejar fuera?'], out: ['Dejar fuera'] },
  pt: { ask: ['{} está na página. Tirar ou deixar?', '{} estão na página. Tirar ou deixar?'], off: ['Tirar'], on: ['Deixar'], back: ['Colocar de volta'], took: 'Tirei {} da página. Diga “coloca de volta” se quiser que apareça.', stays: 'Certo, continua na página: {}.', again: 'De volta na página: {}.', offer: ['{} está fora da página. Colocar de volta ou deixar fora?', '{} estão fora da página. Colocar de volta ou deixar fora?'], out: ['Deixar fora'] },
  fr: { ask: ['{} figure sur la page. Enlever ou laisser ?', '{} figurent sur la page. Enlever ou laisser ?'], off: ['Enlever'], on: ['Laisser'], back: ['Remettre'], took: 'J’ai enlevé {} de la page. Dites “remets-le” si vous le voulez.', stays: 'D’accord, toujours sur la page : {}.', again: 'De nouveau sur la page : {}.', offer: ['{} n’est pas sur la page. Remettre ou laisser de côté ?', '{} ne sont pas sur la page. Remettre ou laisser de côté ?'], out: ['Laisser de côté'] },
  de: { ask: ['{} steht auf der Seite. Wegnehmen oder stehen lassen?', '{} stehen auf der Seite. Wegnehmen oder stehen lassen?'], off: ['Wegnehmen'], on: ['Stehen lassen'], back: ['Wieder drauf'], took: 'Ich habe {} von der Seite genommen. Sag “wieder drauf”, wenn es dort stehen soll.', stays: 'Gut, bleibt auf der Seite: {}.', again: 'Wieder auf der Seite: {}.', offer: ['{} steht nicht auf der Seite. Wieder drauf oder weglassen?', '{} stehen nicht auf der Seite. Wieder drauf oder weglassen?'], out: ['Weglassen'] },
}
const MOST = 12, said = (lang) => SAID[lang] ?? SAID.en, listOf = (values) => values.slice(0, MOST).map((value) => `“${value}”`).join(', '), one = (list, values) => list[values.length > 1 ? 1 : 0] ?? list[0]
export const questionSaid = (values, lang) => (values.length ? one(said(lang).ask, values).replace('{}', () => listOf(values)) : '')
/** After it was taken off: that it is, and the way back. */
export const tookSaid = (values, lang) => (values.length ? said(lang).took.replace('{}', () => listOf(values)) : '')
export const staysSaid = (values, lang) => (values.length ? said(lang).stays.replace('{}', () => listOf(values)) : '')
/** When it was taken off and they may want it again, but nobody can tell: they are asked, and it stays off meanwhile. */
export const offerSaid = (values, lang) => (values.length ? one(said(lang).offer, values).replace('{}', () => listOf(values)) : '')
export const againSaid = (values, lang) => (values.length ? said(lang).again.replace('{}', () => listOf(values)) : '')

const LIST = `(“[^“”]{1,200}”(?:, “[^“”]{1,200}”){0,${MOST - 1}})`, escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), formOf = (text) => new RegExp(text.split('{}').map(escaped).join(LIST), 'u')
const valuesOf = (list) => [...list.matchAll(/“([^“”]*)”/g)].map(([, value]) => value)
const formsOf = (key) => Object.entries(SAID).flatMap(([lang, words]) => [words[key]].flat().map((text) => [lang, formOf(text)])), ASKED = formsOf('ask'), TOOK = formsOf('took'), STAYED = formsOf('stays'), AGAIN = formsOf('again'), OFFERED = formsOf('offer')
const PRESSED = Object.entries(SAID).flatMap(([lang, { off, on, back, out }]) => [[off, 'yes'], [on, 'no'], [back, 'back'], [out, 'yes']].flatMap(([labels, may]) => labels.map((label) => [lang, may, new RegExp(`^${escaped(label)}: ${LIST}$`, 'u')])))
const found = (forms, text) => { for (const [lang, form] of forms) { const at = form.exec(String(text ?? '')); if (at) return { lang, values: valuesOf(at[1]) } } return null }
/** What a reply asks about, says it took off, or says is back: { values, lang } or null. */
export const askedIn = (reply) => found(ASKED, reply)
export const tookIn = (reply) => found(TOOK, reply)
export const againIn = (reply) => found(AGAIN, reply)
export const offeredIn = (reply) => found(OFFERED, reply)
export const staysIn = (reply) => found(STAYED, reply)
/** Of what a preview says, the sentence about that value: it is never left out for another line, and the talk keeps it. */
export function heldLine(text) { const asked = askedIn(text), took = tookIn(text), offered = offeredIn(text); return [took && tookSaid(took.values, took.lang), offered && offerSaid(offered.values, offered.lang), asked && questionSaid(asked.values, asked.lang)].filter(Boolean).join(' ') }
/** What a press sent: { may: 'yes' (take it off) | 'no' (leave it) | 'back', values, lang } or null. */
export function pressedIn(message) {
  const text = String(message ?? '').trim()
  for (const [lang, may, form] of PRESSED) { const at = form.exec(text); if (at) return { lang, may, values: valuesOf(at[1]) } }
  return null
}

// ---- how plain words are read
const L = '(?<!\\p{L})', R = '(?!\\p{L})', form = (words) => new RegExp(`${L}(?:${words})${R}`, 'iu')
// how an answer begins: with these it is one, whatever comes behind them. "no", "si" and "pode" begin other things too ("no parking on Oak Street", "si puedes, ...", "pode mudar a cor?")
const BEGINS = new RegExp(`^(?:nope|nah|yes|yep|yeah|yup|sure|absolutely|definitely|go ahead|nein|nee|nö|ja|jep|klar|gerne|sí|claro|non|oui|ouais|não|nao|sim)${R}|^(?:no|si|pode|dale|jo)(?=\\s*(?:[,.;:!?\\n–-]|$)|\\s+(?:no|thanks?|thank|please|way|need|gracias|por favor|nobody|it|that|this|i|my|the|people|please|take|leave|put|make|don['’]?t|do|just|never|es|lo|la|me|gracias|obrigad[oa]|sim|sí|claro)${R}(?!\\s+(?:puedes|podr[íi]as))|\\s*[\\p{So}])|^(?:please|please do|do it|do that|bitte|por favor|s['’]il te plaît|s['’]il vous plaît)[.! ]*$`, 'iu')
const REMOVE = form("take|remove|delete|hide|get rid|erase|strike|scrap|drop|cut|lose|skip|streich\\p{L}*|rausnehmen|elimin\\p{L}*|elimín\\p{L}*|tach\\p{L}*|tách\\p{L}*|effac\\p{L}*|vire[rz]?|risc\\p{L}*|escond\\p{L}*|wegnehmen|wegnimmst|weg|entfern\\p{L}*|l[öo]sch\\p{L}*|quit(?:a|e|es|ar|en|ad)(?:l[oa]s?)?|quítal[oa]s?|borr(?:a|e|es|ar|en)(?:l[oa]s?)?|bórral[oa]s?|sa(?:ca|que|ques|car|quen)(?:l[oa]s?)?|sácal[oa]s?|enl[eè]v\\p{L}*|supprim\\p{L}*|retir\\p{L}*|tir(?:a|e|ar|em|es)|apag(?:a|ar|ue|uem)|remov(?:a|e|er|am)")
const OFF = form("take|remove|delete|hide|hidden|rid|off|out|away|private|privately|secret|weg|raus|runter|wegnehmen|entfern\\p{L}*|l[öo]sch\\p{L}*|privat|geheim|quit(?:a|e|es|ar|en)\\p{L}*|quítal\\p{L}*|borra\\p{L}*|bórral\\p{L}*|saca\\p{L}*|sácal\\p{L}*|fuera|privad[oa]|enl[eè]v\\p{L}*|supprim\\p{L}*|retir\\p{L}*|priv[ée]e?|hors|tir[aeo]\\p{L}*|without|ohne|sans|sin|sem|apag\\p{L}*|remov\\p{L}*|fora")
const NOT = form("not|(?:do|does|did|should|must|can|wo)n['’]t|dont|cannot|never|nicht|nie|kein\\p{L}*|ne|n|pas|jamais|nunca|nem"), NO = form('no|não|nao')
// ("no lo quites", "não tira", "não tirar": said not to; "no quítalo" is a no and then a wish)
const NOT_TO = form("no (?:me |nos )?(?:(?:l[oa]s?|el|la|mi|nuestro) )?(?:(?:n[úu]mero|tel[ée]fono|correo) )?(?:quit(?:es?|en|ar(?:l[oa]s?)?)|borr(?:es?|en|ar(?:l[oa]s?)?)|sa(?:ques?|quen|car(?:l[oa]s?)?))|n[ãa]o (?:[oa]s? )?(?:tir(?:a|e|es|em|ar)|apag(?:a|ue|uem|ar)|remov(?:a|am|er|e))")
const STAYS = form("leave|keep|stays?|lass|lassen|lasst|bleib\\p{L}*|behalt\\p{L}*|d[ée]ja(?:l[oa]s?|r|rl[oa]s?)?|quede|queda|laisse[rz]?|garde[rz]?|reste[rz]?|deix[aeo]r?|mant[ée]m|manter|fica|ficar|fique")
// ("yes, it should be there")
const SHOULD = form("should (?:not )?be (?:on )?(?:there|here)|belongs (?:on )?(?:there|here)|(?:soll|darf) (?:(?:da|dort|ruhig|nicht) )*(?:drauf|stehen|hin)|(?:debe|puede) estar|(?:doit|peut) (?:y )?(?:être|rester)|(?:deve|pode) (?:estar|aparecer)")
// all that may stand beside "leave" or "take off" when it is said clearly: "no, please leave my number on there"
const PLAINLY = new Set("like way touch nah no nope yes yep yeah ok okay sure please just can may should could you i we want it to that they them this these the my our your a on there in up as is thanks thank page do again still ruhig bitte nein ja doch es sie das die der den ihn meine unsere auf von seite drauf stehen da dort so kann darf soll gut nimm nehmt nehmen lo la los las el mi nuestro nuestra en de página ahí ahi allí así sí si por favor que se le les l ma mon notre sur là la-dessus comme ça oui non s il te vous meant be belongs dare hin debe puede estar doit peut y être deve aparecer plaît plait surtout o os as a meu minha nosso nossa na da aí assim pode sim não nao isso pls svp there's fine".split(' '))
const NUMBERS = "phone|cell|mobile|telephone|numbers?|nummer|telefonnummer|handynummer|telefon|n[úu]mero|tel[ée]fono|num[ée]ro|t[ée]l[ée]phone|telefone", MAILS = 'e-?mails?|mails?|correo|courriel', STREETS = "address|street|adresse|anschrift|direcci[óo]n|calle|endere[çc]o|rua"
const THINGS = { number: form(NUMBERS), email: form(`${MAILS}|e`), address: form(STREETS) }, THING = form(`${NUMBERS}|${MAILS}|e|${STREETS}|contacts?`)
const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’]\p{L}+)?/gu) ?? []
export const clausesIn = (text) => text.split(/[,.;:!?\n](?=\s|$)|\s(?:and|but|und|aber|y|pero|et|mais|e|mas)\s/iu).map((one) => one?.trim()).filter(Boolean)
const plain = (word) => PLAINLY.has(word) || STAYS.test(word) || THING.test(word) || NOT.test(word) || OFF.test(word) || REMOVE.test(word)
export const speaksAgainst = (text) => NOT.test(text) || OFF.test(text) || REMOVE.test(text) || /^(?:no|nope|nah|nein|nee|nö|non|não|nao)(?!\p{L})/iu.test(text)
/** Which kind a value is, and the kinds some words name. */
const kindOf = (value) => (/@/.test(value) ? 'email' : /\p{L}/u.test(value) ? 'address' : 'number'), kindsIn = (text) => Object.keys(THINGS).filter((kind) => THINGS[kind].test(text) && !(kind === 'email' && !form(MAILS).test(text)))
/** Whether words that name a thing name another than this value. */
export const namesAnother = (text, value) => { const kinds = kindsIn(text); return !text.includes(value) && kinds.length > 0 && !kinds.includes(kindOf(value)) }
/** What a clause says of a value in so many words: 'no' (it stays: "leave it on", "please don't take it off"), 'yes' ("don't leave it on", "take it off") or null. */
export function plainlyIn(clause, value) {
  const here = clause.includes(value), rest = here ? clause.replace(value, ' ') : clause, words = wordsOf(rest)
  if (namesAnother(clause, value) || /[\d@]/.test(rest)) return null
  if (/^(?:it )?(?:on|drauf)$/iu.test(rest) || /^(?:(?:my|the|our|die|meine|das|el|mi|la|le|mon|o|meu) )?\p{L}+ (?:on|stays|bleibt|drauf)$/iu.test(rest) && THING.test(rest)) return 'no'
  if (!words.every((word) => plain(word) || /^(?:get|of|damit|mach|macht|mal|lieber|besser|better|rather|mejor|plutôt|mieux|melhor|moi|me|svp)$/.test(word))) return null
  const not = NOT.test(rest) || NOT_TO.test(rest), remove = REMOVE.test(rest), off = remove || OFF.test(rest), stay = STAYS.test(rest) || SHOULD.test(rest)
  if ((remove || /touch/i.test(rest)) && not && !stay) return 'no'
  if (stay) return (not || NO.test(rest.replace(/^no\s+(?=\p{L})/iu, (first) => (/^no\s+(?:please|just|leave|keep|it)/iu.test(rest) ? '' : first)))) !== off ? 'yes' : 'no'
  return off && !not ? 'yes' : null
}
/** Whether an answer begins here, and whether it is nothing but that. */
export const beginsAnswer = (text) => BEGINS.test(text), onlyBegins = (text) => BEGINS.test(text) && wordsOf(text.replace(BEGINS, ' ')).every((word) => plain(word) || BEGINS.test(word))
// ---- after it was taken off: whether words ask for it again
// what gives a thing to the page, what says by itself that it is to return, and what makes any of these a return
const GIVE = "show|include|put|bring|get|add|give|stell\\p{L}*|turn|switch|stick|have|want|need|hol\\p{L}*|bring\\p{L}*|gib|setz\\p{L}*|f[üu]g\\p{L}*|nimm|nehm\\p{L}*|will|möchte|brauch\\p{L}*|hätte|p[óo]n\\p{L}*|agr[ée]g\\p{L}*|añ[áa]d\\p{L}*|incl[uú]\\p{L}*|tr[áa]e\\p{L}*|quiero|necesito|met[sz]?|mettez|mettre|ajout\\p{L}*|veux|voudrais|coloc\\p{L}*|põe|poe|bot[ae]|traz\\p{L}*|quero|preciso|adicion\\p{L}*"
const RETURNS = "undo|restor\\p{L}*|return|reinstate|rückgängig|wiederherstell\\p{L}*|zurückhol\\p{L}*|devu[ée]lv\\p{L}*|devolv\\p{L}*|restaur\\p{L}*|recuper\\p{L}*|deshaz\\p{L}*|desfaz\\p{L}*|remet\\p{L}*|rajout\\p{L}*|rétabli\\p{L}*|annule[rz]?|rends"
const AGAIN_WORDS = "(?<!the )back|again|wieder|zurück|nuevo|nuevamente|otra vez|vuelta|vuelv\\p{L}*|volver|nouveau|retour|volta|novo|outra vez|novamente"
// (what stands on the page is written and shown too; "show it again" is about the page)
const WRITES = "mach\\p{L}*|show|write|print|include|schreib\\p{L}*|zeig\\p{L}*|pack\\p{L}*|escrib\\p{L}*|muestra\\p{L}*|affiche\\p{L}*|écri[st]\\p{L}*|escrev\\p{L}*|mostr\\p{L}*"
const ON = "(?:leave|keep|put|get|turn|switch|have|want|need|add|stays?|back|number|phone|email|address|it|them)\\s+(?:\\S+\\s+){0,4}?on(?=\\s*$|\\s+(?:there|here|it|the page|my page|this page|that page|please|too|again|after all|thanks|then|now|anyway|still)(?!\\p{L}))"
const GIVES = form(GIVE), RETURNED = form(RETURNS), RETURNING = form(AGAIN_WORDS), WANTED = form("want|need|will|möchte|brauch\\p{L}*|quiero|necesito|veux|voudrais|quero|preciso"), SPOT = form("there|drauf|hin|rein|her|dazu|auf (?:der|die) seite|en la p[áa]gina|sur la page|na p[áa]gina|ahí|là|aí")
// the thing itself, as what is to be put there: "put back my phone number", never "put the title above the number" or "add the number of guests"
const BETWEEN = "back|again|please|me|us|in|on|wieder|bitte|doch|mir|uns|de nuevo|otra vez|à nouveau|de volta|de novo|a|to have|to see", OWN = "my|the|our|your|her|his|their|that|die|der|das|meine|unsere|diese|el|la|mi|nuestro|nuestra|le|l['’]|mon|notre|o|meu|minha|nosso|nossa", OF_THAT = "phone|cell|mobile|telephone|contact|street|home|e-?mail"
const FOLLOWS = "(?=\\s*(?:$|[,.;:!?])|\\s+(?:back|on|in|at|again|there|here|where|onto|please|after all|now|too|also|though|as well|for|with|because|so|instead|to|wieder|zurück|hin|rein|drauf|dazu|auf|doch|bitte|otra vez|en|ahí|allí|por favor|nuevamente|là|sur|à|encore|svp|s['’]il|na|aí|novamente|outra vez|de (?:nuevo|vuelta|nouveau|volta|novo))(?!\\p{L}))"
const NAMED = `(?:(?:${OF_THAT})\\s+){0,2}(?:VALUE|${NUMBERS}|${MAILS}|${STREETS})(?:\\s+de\\s+(?:tel[ée]fono|telefone|t[ée]l[ée]phone|celular))?`
const THING_FIRST = `(?:(?:${OWN})\\s*)?${NAMED}${FOLLOWS}`, OBJECT = `(?:${L}(?:${GIVE}|${RETURNS}|${WRITES}|vuelv\\p{L}* a \\p{L}+|volver a \\p{L}+)(?:[-\\s]+(?:${BETWEEN})(?!\\p{L}))*[-\\s]+${THING_FIRST})`, ALONE = `(?:^(?:(?:please|bitte|and|und|but|no|oh|ja|nein)\\s+)*${THING_FIRST}(?=.*${L}(?:${AGAIN_WORDS})${R}))`
const objectOf = (value) => new RegExp(`${OBJECT}|${ALONE}`.replaceAll('VALUE', () => escaped(value)), 'iu')
const BESIDE = new Set("where was were had before exactly just i'd love like i've changed mind all after how page up can't again s'il can't kannst könntest du mir uns mach mache ich gern gerne hätte puedes podrías a otra vez me que il elle peux pourrais tu puis je j'ai besoin vous ele ela eu poderia você seite der actually then now instead though too them it's le la les lo los las".split(' '))
const ofIt = (word) => PLAINLY.has(word) || BESIDE.has(word) || GIVES.test(word) || RETURNED.test(word) || RETURNING.test(word) || SPOT.test(word) || word === 'on' || /^(?:schreib|zurück|zurückholen)$/.test(word)
// "it" alone: with a word of return, and nothing in it that speaks of something else ("put it back to blue")
function itBack(clause) {
  const words = wordsOf(clause.replace(/’/g, "'")), spot = SPOT.test(clause) || form(ON).test(clause), again = RETURNING.test(clause), returned = RETURNED.test(clause)
  if (!words.length || !words.every(ofIt)) return false
  if (form('so|like (?:this|that)|así|asi|comme|assim').test(clause)) return false
  return returned || (again && (GIVES.test(clause) || spot)) || (WANTED.test(clause) && (spot || form('it|them|l[oa]s?|l[ea]s?').test(clause)))
}
// Right after "I took it off", "keep it" and "leave it like that" are about the page as it is now. What was taken off is meant by its place ("leave it on"),
// by its name ("keep my number"), or by "don't take it off". (French "on" is no place: "on peut garder ça".)
const PLACE = form(`${ON}|drauf|sie (?:\\p{L}+ )?stehen|auf (?:der|die) seite|en la p[áa]gina|sur la page|na p[áa]gina`), AS_IT_IS = form("so|like (?:it|this|that)|as (?:it|is)|that way|this way|así|asi|comme|assim")
const not = (clause) => NOT.test(clause) || NOT_TO.test(clause)
function oneBack(clause, value) {
  if (namesAnother(clause, value)) return false
  if (plainlyIn(clause, value) === 'no') return !AS_IT_IS.test(clause) && (clause.includes(value) || kindsIn(clause).includes(kindOf(value)) || PLACE.test(clause) || SHOULD.test(clause) || (REMOVE.test(clause) && not(clause)))
  return !not(clause) && !/\d/.test(clause.replace(value, '')) && !OFF.test(clause) && !REMOVE.test(clause) && (objectOf(value).test(clause) || itBack(clause))
}
/** Whether words name this value, or what it is, as the thing they are about: "restore my number", never "the number of guests". */
export const namesIt = (text, value) => clausesIn(String(text ?? '')).some((part) => part.includes(value) || (kindsIn(part).includes(kindOf(value)) && new RegExp(THING_FIRST.replaceAll('VALUE', () => escaped(value)), 'iu').test(part)))
const NO_NEED = form('no (?:need|way|reason|point)|not necessary|rather not|nicht nötig|no hace falta|pas besoin|pas la peine|n[ãa]o precisa')
// ("put my email instead of the number": something else is to stand there, and that is for who makes the page)
export const INSTEAD = form('instead|in place of|replac\\p{L}*|rather than|(?:an)?statt|anstelle|ersetz\\p{L}*|en vez|en lugar|reempla\\p{L}*|à la place|au lieu|remplac\\p{L}*|no lugar|em vez|substitu\\p{L}*')
/** Whether words sound like asking for what was taken off again, anywhere in them. Nothing comes back by that: they are asked. */
export function soundsBack(text, value) { const said = String(text ?? '').trim(), parts = clausesIn(said); return !NO_NEED.test(said) && !INSTEAD.test(said) && parts.some((part) => oneBack(part, value)) && !parts.some((part) => plainlyIn(part, value) === 'yes') }

// What does come back by itself is asked for by the whole message, and that is one short command: "please put my number back". A question, a second thing
// or a second sentence is none (one tap more does no harm, a private number on the page does).
const KINDS = { number: '(?:(?:phone|cell|mobile|telephone|contact) )?(?:number|phone)|(?:telefon|handy|mobil)?nummer|telefon|(?:n[úu]mero|tel[ée]fono)(?: de tel[ée]fono)?|(?:num[ée]ro|t[ée]l[ée]phone)(?: de t[ée]l[ée]phone)?|(?:n[úu]mero|telefone)(?: de telefone)?', email: '(?:e-?)?mail(?: address)?|(?:e-?)?mail-?adresse|correo(?: electr[óo]nico)?|adresse (?:e-?)?mail|courriel', address: '(?:street )?address|adresse|anschrift|direcci[óo]n|endere[çc]o' }
// ("no" is a greeting only with a comma behind it: "não coloca de volta", "no vuelvas a ponerlo")
const DET = "(?:(?:my|the|our|die|meine|unsere|das|mein|el|la|mi|nuestro|nuestra|le|ma|mon|notre|(?:[oa] )?(?:meu|minha|nosso|nossa)|o|a) |l['’])?", HEAD = "(?:(?:hi|hey|hello|hallo|hola|salut|bonjour|ol[áa]|oi|ok|okay|yes|yeah|yep|ja|sí|si|oui|sim|oh|oops|sorry|actually|please|bitte|por favor|doch|and|but)(?: there)?[,.!]? |(?:no|nein|non|n[ãa]o)[,.!] )*", TAIL = "(?:,? (?:please|thanks|thank you|bitte|danke|por favor|gracias|svp|s['’]il (?:te|vous) pla[iî]t|merci|obrigad[oa]|after all))*[.! ]*"
const PAGE_AT = "(?: (?:to|on|onto) (?:the|my) page| auf die seite| (?:en|a) la p[áa]gina| sur la page| na p[áa]gina)?"
const COMMANDS = ["(?:get|turn) IT back (?:on|in)PAGE", "(?:put|bring|add) IT (?:back(?: (?:on|in|again))?|again|on again|on there(?: again)?|on(?= the| my))PAGE", "(?:put|bring|add|get) back THINGPAGE", "(?:put|turn) IT (?:back )?on", "(?:show|include) THING again", "(?:restore|reinstate|return) ITPAGE", "(?:leave|keep) IT on(?: (?:there|the page))?",
  "(?:setz|setze|mach|mache|pack|tu|nimm|schreib|schreibe|stell|stelle|füg|füge) DEIT (?:bitte )?wieder (?:drauf|hin|rein|dazu|hinzu|ein|her|auf die seite)", "(?:zeig|zeige) THING (?:bitte )?wieder", "(?:hol|hole|bring|bringe) DEIT (?:bitte )?(?:wieder )?zurück", "(?:THING (?:bitte )?)?wieder (?:drauf|hin|rein|auf die seite)", "lass DEIT (?:bitte )?(?:drauf|auf der seite)",
  "(?:vuelve|vuelva|volver) a (?:poner|incluir|agregar|añadir)(?:l[oa]|(?: THING)?)PAGE", "(?:p[óo]n|ponga|p[óo]nga|agrega|agr[ée]ga|añade|añ[áa]de|incluye|incl[úu]ye|trae|tr[áa]e)(?:l[oa]| THING) (?:de nuevo|otra vez|de vuelta)PAGE", "(?:devuelve|restaura|recupera) THINGPAGE", "(?:devu[ée]lve|rest[áa]ura|recup[ée]ra)l[oa]PAGE",
  "(?:remets|remettez|remettre|rajoute|rajoutez|rétablis)(?:[- ]l[ea]| THING)PAGE", "(?:mets|mettez)(?:[- ]l[ea]| THING) (?:à|de) nouveauPAGE", "laisse[rz]?[- ]l[ea] sur la page",
  "(?:coloca|coloque|colocar|põe|ponha|bota|bote|traz|traga|adiciona|adicione)(?:-[oa]| el[ea]| THING)? (?:de volta|de novo|novamente|outra vez)PAGE", "(?:restaura|restaure|devolve|devolva)(?:-[oa]| THING)PAGE"]
const COMMAND = COMMANDS.map((one) => one.replaceAll('DEIT', '(?:sie|es|ihn|THING)').replaceAll('IT', '(?:it|them|that|THING)').replaceAll('PAGE', () => PAGE_AT)).join('|')
/** Whether their words name one thing where more than one was taken off ("put the number back"): they are asked, unless they wrote out the thing itself. */
export const oneOfSome = (text, value, values) => namesIt(text, value) && !String(text).includes(value) && values.some((other) => other !== value)
/** Whether a message is nothing but the command to put this value back. */
export function putsBack(text, value) {
  const thing = `(?:${DET}(?:${KINDS[kindOf(value)]})(?: ${escaped(value)})?|${escaped(value)})`
  return new RegExp(`^${HEAD}(?:${COMMAND.replaceAll('THING', () => thing)})${TAIL}$`, 'iu').test(String(text ?? '').trim().replace(/\s+/g, ' '))
}
const REGRET = /^(?:(?:no|oh|oops|wait|sorry|hmm|ach|oh nein|ay|perdón|pardon|desculpa) ?)*(?:that was (?:wrong|a mistake|not right)|that(?: is|['’]s) (?:wrong|not right|not what i meant)|i did(?: not|n['’]t) mean (?:that|it|this)|my (?:mistake|bad)|das war (?:falsch|ein fehler|nicht gemeint)|(?:eso )?(?:fue|es) un error|c['’](?:était|est) une erreur|foi (?:um )?(?:erro|engano)|oh|oops|wait|sorry|hmm|warte|doch|entschuldigung|espera|attends|perdón|pardon|desculpa|actually)$/iu
/** Whether they are about that and nothing else ("wait, that was wrong, put it back", "should I put it back?"): then no agent is needed to ask them. */
export const onlySoundsBack = (text, values) => values.length > 0 && clausesIn(String(text ?? '')).every((part) => REGRET.test(part) || onlyBegins(part) || values.every((value) => oneBack(part, value) && wordsOf(part.replace(new RegExp(THING_FIRST.replaceAll('VALUE', () => escaped(value)), 'iu'), ' it ').replace(/’/g, "'")).every(ofIt))) && values.every((value) => soundsBack(text, value))
const GOOD = /^(?:ok|okay|okey|fine|good|great|perfect|nice|thanks|thank you|looks good|gut|super|perfekt|passt|danke|vale|bien|perfecto|gracias|parfait|merci|d['’]accord|bom|perfeito|ótimo|obrigad[oa]|certo)$/iu
/** Whether a message only says that it is good so: "yes", "leave it like that", "so lassen". Then the page stays as it is now. */
export const fineSo = (text, values) => { const parts = clausesIn(String(text ?? '')).filter((part) => !GOOD.test(part)); return parts.length > 0 && !/^(?:please|bitte|por favor|s['’]il)/iu.test(parts[0]) && !values.some((value) => soundsBack(text, value)) && parts.every((part) => !speaksAgainst(part) && (onlyBegins(part) || values.every((value) => plainlyIn(part, value) === 'no'))) }

// ---- for the page
/** Whether a message was that answer and nothing else, so that all its preview does is take it off. */
export const onlyAnswers = (message, values) => Boolean(pressedIn(message)) || clausesIn(String(message ?? '')).every((part) => onlyBegins(part) || values.every((value) => plainlyIn(part, value)))
/**
 * What of a talk is still to be answered, or was taken off by the last reply (took): { values, lang, asks, fresh } or null. turns: [{ message, reply }], oldest first.
 * asks: the question, where the last reply doesn't say it itself. fresh: the last reply asks nothing else, so a bare "no" is about this.
 */
export function openIn(turns) {
  let open = null
  for (const { reply } of turns ?? []) { const now = askedIn(reply); if (now) open = now; else if (open && [TOOK, STAYED, AGAIN].some((forms) => found(forms, reply))) open = null }
  const last = String(turns?.at(-1)?.reply ?? ''), took = tookIn(last)
  const offered = offeredIn(last)
  if (offered && !askedIn(last)) return { ...offered, took: true, offered: true, fresh: true }
  if (took && !askedIn(last)) return { ...took, took: true, fresh: true }
  return open && { ...open, asks: askedIn(last) ? '' : questionSaid(open.values, open.lang), fresh: Boolean(askedIn(last)) || !/[?？]["”’)]*\s*$/.test(last) }
}
/** Whether one step back brings back exactly these values: the change that waits (what it says, and the words it was made of) took them off, no other, and did nothing else. */
export function stepTook(tell, message, values) { const off = tookIn(tell)?.values ?? []; return off.length > 0 && off.length === new Set(values).size && off.every((value) => values.includes(value)) && onlyAnswers(message, values) }
/** The buttons for it: [{ label, message }], what a press sends. */
export function choicesIn(open) {
  if (!open) return []
  const { off, on, back, out } = said(open.lang)
  return (open.offered ? [back, out] : open.took ? [back] : [off, on]).map((labels) => { const label = one(labels, open.values); return { label, message: `${label}: ${listOf(open.values)}` } })
}
/** Whether a message answers it, by its words alone: that goes where designs are made. All else goes where it always goes. */
export function answersIt(open, message) {
  const text = String(message ?? '').trim()
  if (pressedIn(text)) return true
  if (!open) return false
  return open.took ? open.values.some((value) => putsBack(text, value) || soundsBack(text, value))
    : (open.fresh && BEGINS.test(text)) || clausesIn(text).some((part) => open.values.some((value) => plainlyIn(part, value) || (THINGS[kindOf(value)].test(part) && (speaksAgainst(part) || STAYS.test(part)))))
}
