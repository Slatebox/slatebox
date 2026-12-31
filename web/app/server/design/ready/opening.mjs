// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How people begin when they ask for a page: "Hello! Could you please make a flyer for our food drive?", "hey so i need a flyer for the
// chess club", "Die Schule braucht ein Plakat für den Flohmarkt". What they greet and who asks is no headline; what the page is for is.
//
//   withoutOpening(words)   → { words, from, name }   the request from its paper on ("flyer for our food drive?"), and what was told before
//                                               it ("This is our last week.") with whose request it is, when
//                                               that is more than a person of theirs ("The chess club").
//                                               name: who they say they are ("Hi, this is Ann from the library."), or null
//
// Pure.
const w = (all) => `(?:${all.trim().split(/\s*\|\s*|\n\s*/).filter(Boolean).join('|')})(?!\\p{L})`
const HELLO = new RegExp(`^\\s*[¡]?${w("hi|hello|hey|hiya|yo|(?:morning|afternoon|evening)(?=[!.])|good (?:morning|afternoon|evening|day)|greetings|hallo|guten (?:tag|morgen|abend)|moin|servus|hola|buenos días|buenas(?: tardes| noches)?|bonjour|bonsoir|salut|coucou|olá|ola|oi|bom dia|boa (?:tarde|noite)|ciao|salve|buongiorno|buonasera")}(?: ${w('there|all|everyone|everybody|team|folks|zusammen|a todos|à tous|a tutti|pessoal')})?(?<mark>\\s*[!.,:–-]+)?\\s+`, 'iu')
const FILLER = new RegExp(`^(?:${w("ok|okay|so|um|well|yes|please|also|excuse me|bitte|entschuldigung|bueno|perdón|disculpa|alors|pardon|excusez-moi|então|desculpe?|scusa|scusi")}[,!.]?\\s+)+`, 'iu')
// (a sentence that says who writes or how things are: it is no headline, and it is not lost)
const INTRO = new RegExp(`^${w("this is|it['’]s|my name is|i am|i'm|i’m|ich bin|mein name ist|soy|me llamo|je suis|je m['’]appelle|sou|meu nome é|sono|mi chiamo")}(?<name>[^.!?,\\n]{0,90})[.!?,]\\s+`, 'iu')
// a pleasantry ends at its first mark or "and": "Sorry for the short notice, the venue changed to Mill Hall." tells where it is
const POLITE = "(?:(?! (?:[–—-]|and|but|so|und|aber|y|pero|et|mais|e|mas|ma) )[^.!?,;:–—\\n]){0,60}(?:[.!?,;:–—]+\\s+| (?:[–—-]|and|but|so|und|aber|y|pero|et|mais|e|mas|ma) )"
// (nobody misses these)
const NICE = new RegExp(`^${w("(?:i )?hope (?=(?:you|all|this|that|everyone|everything)(?!\\p{L})[^.!?,;\\n]{0,50}(?<!\\p{L})(?:well|good|fine|great|okay|ok|week|weekend|day|morning|evening)\\s*(?:[.!?,;–-]|and |but |so ))\\p{L}+|how are you|how is it going|wie geht(?: es|['’]s)?|ich hoffe|cómo estás?|espero que|ça va|comment (?:ça va|vas|allez)|j['’]espère|tudo bem|como vai|come stai|come va|spero")}${POLITE}`, 'iu')
// ("Sorry to bother you. Make a flyer ...", "I need this by tomorrow.": said to us, when the asking comes behind it)
const TALK = new RegExp(`^${w("sorry (?:to bother|to ask|for (?:the|my|asking|bothering)|if this|i(?:['’]m| am) (?:late|new))|i(?:['’]m| am) (?:really |just )?not (?:very |so |too |really )?(?:good|great) (?:at|with) (?:this|these|it|computers|design)|i(?:['’]m| am) (?:so |really |very )?(?:sorry|bad at this|new (?:to|at) this)|i need (?:this|it) (?:by|today|tonight|tomorrow|asap|soon|quickly|fast)|(?:i need (?:your |some )?help|(?:can|could) you help(?: me| us)?)(?=(?: please)?[.!?])|thanks in advance|quick (?:question|favor)|i have a (?:favor to ask|request|question)(?=[.!?])|ich brauche hilfe(?=[.!?])|kannst du (?:mir )?helfen|necesito ayuda(?=[.!?])|me puedes ayudar|j['’]ai besoin d['’]aide|preciso de ajuda(?=[.!?])|mi serve aiuto")}${POLITE}`, 'iu')
// who wants one ("the PTA needs", "my boss would like"), and who makes one: "make a flyer" asks us, "we make posters for bands" tells what they do
const WANTS = "needs?|wants?|wanted|likes?|love|help me with|help us with|help with|looking for|hoping to get|trying to get|(?:we['’]re |are |is )?after|requires?|kannst|könn\\p{L}*|würd\\p{L}*|brauch\\p{L}*|bräucht\\p{L}*|möcht\\p{L}*|wollen|will(?! (?:make|have|get|create|design|see|be|do|write|draw|build)(?!\\p{L}))|hätt\\p{L}*|benötig\\p{L}*|suchen?|sucht|necesit\\p{L}*|quier\\p{L}*|queremos|quisier\\p{L}*|ayud\\p{L}* con|busc\\p{L}*|precis\\p{L}*|quer\\p{L}*|quero|besoin d['’]une?|besoin de|faut|faudrait|veux|veut|voulons|voudr\\p{L}*|aimer\\p{L}*|cherch\\p{L}*|serv\\p{L}*|vorre\\p{L}*|vogli\\p{L}*|vuole|bisogno di|cerc\\p{L}*"
const MAKE = "make|making|create|design|draw|write|build|put together|put up|mach\\p{L}*|erstell\\p{L}*|gestalt\\p{L}*|haz(?:me)?|haga|hacer(?:me|nos)?|crear?|diseñar?|faz|faça|fazer|criar?|fais|faites|faire|créer|crée|fare|farmi|fammi|creare", MAKES = `${MAKE}|do|get|have|prepare`
const VERB = w(`${WANTS}|${MAKES}`), WANTED = new RegExp(`^[¿]?${w(WANTS)}`, 'iu')
// ("can you", "my teacher told me to", "trying to": then the making is asked of us)
const ASKED = new RegExp(`(?<!\\p{L})${w("(?:can|could|would|will|may) (?:you|someone|somebody|anyone|i|we)|please|you|someone|somebody|asked|told|tells?|said|has to|have to|must|trying|supposed|need|needs|want|wants|kannst|könn\\p{L}*|würd\\p{L}*|bitte|jemand|soll\\p{L}*|puedes?|pueden|podr\\p{L}*|pode[ms]?|poderia\\p{L}*|peux|peut|pouv\\p{L}*|pourr\\p{L}*|puoi|può|potre\\p{L}*|potete|favor")}`, 'iu')
const LITTLE = w("me|us|to|make|have|get|create|design|see|up|de|du|sie|ihr|jemand|a|an|the|some|another|one|new|nice|simple|quick|small|little|short|big|great|good|cute|fun|pretty|colou?rful|printable|mir|uns|bitte|gerne?|einen|eine|ein|den|das|die|neuen?|neues|schönen?|schönes|kleinen?|kleines|un|una|uno|unos|el|la|nuevo|nueva|bonito|bonita|sencillo|por favor|um|uma|o|novo|nova|simples|une|le|petite|petit|belle|joli|jolie|nouvelle|bella|bel|nuovo|nuova|semplice|piccolo|piccola")
const PAPER = w("flyers?|flier|fliers|posters?|signs?|leaflets?|handouts?|invitations?|invites?|invite|announcements?|notices?|cards?|posts?|volantes?|carteles?|cartel|folletos?|invitación|invitaciones|aviso|cartaz|cartazes|panfletos?|folheto|convites?|affiches?|tracts?|invitation|prospectus|plakate?|flugbl[aä]tt(?:er)?|aushang|einladung(?:en)?|volantin[oi]|locandin[ae]|manifest[oi]|invit[oi]")
const ABOUT = w("for|about|announcing|to announce|on|für|über|zu|zum|zur|para|sobre|por|pour|sur|per|su")
// ("a flyer for it", "a poster for Friday", "a sign for the door": what it is about was said before)
const NOT_IT = `(?!${w("it|that|this|them|me|us|you|him|her|eso|esto|ello|isso|isto|ça|cela|das|es|dies|questo|quello")}\\s*(?:[.,;!?]|$)|(?:(?:on|this|next|the) )?(?:\\d|(?:mon|tues|wednes|thurs|fri|satur|sun)days?(?!\\p{L} \\p{L})|tomorrow|tonight|today)|[^.,;!?\\n]{0,40}(?<!\\p{L})(?<!offenen |open )(?:window|door|wall|fridge|hallway|lobby|board|corridor|fenster|tür|puerta|ventana|porta|janela|porte|vitrine|finestra)s?\\s*(?:[.,;!?]|$))`
const ASK = new RegExp(`^(?<who>(?:[¿]?[\\p{L}'’-]+,? ){0,14}?)(?<verb>[¿]?${VERB}) ?(?:${LITTLE} )*(?=${PAPER}\\s+${ABOUT}\\s+${NOT_IT})`, 'iu')
// a person who asks, and the words around the asking: nothing of it belongs on the page
const PEOPLE = new RegExp(`(?<!\\p{L})${w("yo|dear|slatebox|not|sure|possible|this|but|in|of|for|with|get|got|make|put|together|kind|help|love|basically|so|like|need|needs|want|wants|asap|quick|quickly|i|we|you|someone|somebody|anyone|he|she|they|my|our|the|his|her|a|an|me|us|to|if|can|could|would|will|was|were|am|is|are|just|really|also|please|wondering|asked|asks|told|tells|said|says|think|hoping|hope|trying|going|have|had|has|be|able|been|that|it|there|here|when|get|d|ll|m|boss|manager|sister|brother|mom|mum|mother|dad|father|wife|husband|son|daughter|friend|teacher|principal|neighbou?r|kid|kids|child|aunt|uncle|grandma|grandpa|cousin|partner|coworker|colleague|school|class|office|work|company|team|church|ich|wir|du|ihr|sie|er|man|mir|uns|könnte|könntest|könnten|könnt|kannst|können|kann|würde|würdest|bitte|mein|meine|meiner|unser|unsere|der|die|das|chef|chefin|lehrer|lehrerin|schule|firma|mutter|vater|schwester|bruder|freund|freundin|yo|nosotros|tú|usted|me|nos|te|se|puedes|puede|podrías|podría|pueden|que|mi|nuestro|nuestra|el|la|jefe|jefa|maestra|maestro|escuela|hermana|hermano|mamá|papá|por|favor|eu|nós|você|vocês|pode|poderia|podes|que|meu|minha|nossa|nosso|o|chefe|professora|professor|escola|irmã|irmão|mãe|pai|je|nous|tu|vous|il|elle|on|j['’]ai|ai|avons|a|pouvez-vous|peux-tu|pourriez-vous|pourrais-tu|pouvez|peux|mon|ma|notre|patron|école|mère|père|sœur|frère|io|noi|puoi|può|potresti|potete|mi|ci|ho|abbiamo|mio|mia|nostra|il|capo|scuola|sorella|fratello")}`, 'giu')
const ITALIAN = /^(?:volantin[oi]|locandin[ae]|manifest[oi]|invit[oi]) (?:per|su) (?:(?:la|il|lo|le|i|gli|una?) |l['’])?/iu
const TWO = /(?<!\p{L})(?:so|because|but|since|weil|aber|porque|pero|mas|parce|mais|perché|ma)(?!\p{L})/iu
// ("einen Flyer für unser Sommerfest machen?": the verb behind it)
const LAST_VERB = /^([^.,;!?\n]+?) (?:machen|erstellen|gestalten|entwerfen|designen|basteln|please|bitte)(?=\s*(?:[.,;!?]|$))/iu

// (what asks us and not the reader, in front of any words: "can you make a bake sale flyer")
const BEGS = new RegExp(`^(?:[¿]?${w("can you|could you|can i|could i|i need|we need|i want|we want|i['’]d like|we['’]d like|please|make me|make us|make a|kannst du|könn(?:t|te|test|ten) (?:ihr|du|sie)|ich brauche|wir brauchen|mach|necesito|necesitamos|quiero|haz(?:me)?|puedes|me (?:puedes|haces|ayudas)|preciso|precisamos|quero|você pode|faz|j['’]ai besoin|il me faut|je voudrais|peux-tu|tu peux|pouvez-vous|fais|faites|mi serve|vorrei|puoi")})`, 'iu')
// ("mach ein Schild dafür", "make one for that": somebody makes one page for what was said before, and that is all of it. "We need helpers for
// this" and "macht einen Kuchen dafür" tell something)
const FOR_IT = new RegExp(`^(?:${w("please|bitte|por favor|and|und|y|e|et")},? )*${w(MAKE)} (?:${LITTLE} )+(?:(?:${PAPER}|${w("eins|schild|schilder|letrero|placa|pancarte|cartello")}) )?(?:${ABOUT} )?${w("that|this|them|it|these|those|eso|esto|ello|isso|isto|ça|cela|questo|quello|dafür|dazu|davon|darüber")}(?:,? ${w("please|bitte|por favor|s'il (?:te|vous) plaît")})?$`, 'iu')
export const makesItFor = (text) => FOR_IT.test(text.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, ''))
/** The asking at the beginning of a text, or null: somebody wants a paper, or we are to make one. */
function asking(text) {
  const found = ASK.exec(text)
  if (!found) return null
  const { who, verb } = found.groups
  // ("We need volunteers to make signs for the march", "You can design posters with us": that is what they tell)
  if (/^you can /iu.test(who) || (/(?<!\p{L})(?:needs?|wants?|looking for) (?:\p{L}+ ){1,3}to $/iu.test(who) && !/ (?:you|someone|somebody|anyone|me|us|him|her|them|help|have|get|be|try) (?:\p{L}+ )*to $/iu.test(who))) return null
  return WANTED.test(verb) || !who.trim() || ASKED.test(who) ? found : null
}

/** A text without the pleasantries in front of it. One with a number or a name in it stays: "Hope you like the new hall, Mill Hall" is no such thing. */
function unpolite(text) {
  let rest = text
  for (let i = 0; i < 6; i += 1) {
    const found = (TALK.exec(rest) ?? NICE.exec(rest))?.[0]
    if (!found || (/\d|\p{L}[^\p{L}]+\p{Lu}\p{L}{2,}/u.test(found) && !/^i need (?:this|it) by (?:\p{L}+ ){0,2}\p{L}+[.!?,]\s+$/iu.test(found))) return rest
    rest = rest.slice(found.length)
  }
  return rest
}
// (behind a pleasantry, one sentence and then the asking: it is told, and no headline)
const TOLD = /^(?<name>)[^.!?\n]{1,200}[.!?]\s+/u

export function withoutOpening(said) {
  const words = String(said ?? ''), hello = HELLO.exec(words)
  let rest = words
  // ("Hello! Bake sale": a mark parts them. "hello kitty party", "Good morning yoga", "Hello, Dolly!" are names, unless an asking follows)
  if (hello) { const next = words.slice(hello[0].length), mark = hello.groups.mark ?? '', then = next.replace(FILLER, ''); if (asking(then) || /[!.]/.test(mark) || BEGS.test(then) || (mark && !/^(?:\p{Lu}|\S+(?: \S+)?!)/u.test(next))) rest = next }
  // ("Excuse me, the meeting moved": with a mark behind it it is no part of what they say; "So long party" is)
  const filler = FILLER.exec(rest)?.[0] ?? '', greeted = rest !== words || /[,!.]\s+$/.test(filler)
  rest = rest.slice(filler.length)
  const plain = unpolite(rest), intro = INTRO.exec(plain) ?? (plain === rest ? null : TOLD.exec(plain)), past = unpolite(intro ? plain.slice(intro[0].length) : plain).replace(FILLER, '')
  const at = [past, plain].find((one) => asking(one)) ?? rest, ask = asking(at)
  if (!ask) return { words: greeted && rest.trim().split(/\s+/).length > 1 ? rest : words, from: [], name: null }
  // ("Hi, this is Ann from the library." is named to them, "This is our last week." is a line)
  const first = intro && at === past ? intro[0].trim().replace(/^(?:and|but|so) |,$/giu, '') : null, name = first && /^\s+\p{Lu}/u.test(intro.groups.name) ? intro.groups.name.trim() : null
  // ("our band needs new drums so we want a poster for the auction": what comes before is told too)
  const [told, ...then] = ask.groups.who.trim().split(TWO), who = (then.length ? told : ask.groups.who).trim().replace(/(?: (?:and|und|y|e|et))?(?: (?:would|could|also|just|really))*(?: (?:and|und|y|e|et))?$/iu, ''), others = (text) => text.replace(PEOPLE, '').replace(/[^\p{L}\d]+/gu, '').length > 1
  const group = who.replace(/ (?:would|could|can|will|asked|told|needs?|wants?|is|are|has|have)(?: .*)?$/iu, ''), whose = others(who) ? (others(who.slice(group.length)) ? who : group) : null
  return { words: at.slice(ask[0].length).replace(LAST_VERB, '$1').replace(/^(\S+ (?:for|about)) (?:her|his|their) /i, '$1 the ').replace(/^(\S+ für) (?:den|einen|unseren|meinen) /iu, '$1 ').replace(ITALIAN, '').replace(/^flier/i, 'flyer'), from: [name ? null : first, whose].filter(Boolean), name }
}

const SUBJECT = new RegExp(`^(?:${LITTLE}\\s+)*${PAPER}\\s+${ABOUT}\\s+${NOT_IT}(?:(?:our|my|the|a|an|unser\\p{L}*|mein\\p{L}*|das|den|die|nuestr[oa]s?|mis?|el|la|los|las|notre|mon|ma|le|noss[oa]s?|o|a)\\s+)?(?<of>.+)$`, 'iu')
// ("Garage sale flyer", "can you make a bake sale poster please": what stands in front of the paper, without the asking)
const BEFORE = new RegExp(`^(?<of>.+?)\\s+${PAPER}(?:\\s+${w('please|bitte|por favor')})?$`, 'iu'), ASKS_US = new RegExp(`(?<!\\p{L})(?:${VERB}|${LITTLE})`, 'giu')
/** What a piece that asks for a page says the page is for ("Make a flyer for our science fair": "science fair"), or null. */
export function subjectIn(piece) {
  const rest = withoutOpening(piece).words.trim(), of = SUBJECT.exec(rest)?.groups.of ?? BEFORE.exec(rest)?.groups.of.replace(ASKS_US, ' ').replace(PEOPLE, ' ').replace(/\s+/g, ' ')
  return of?.trim() && /\p{L}{3}/u.test(of) ? of.trim() : null
}
