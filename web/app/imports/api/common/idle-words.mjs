// A sentence that says nothing of the thing itself: "I don't know, just show me something", "surprise me", "keine Ahnung", "lo que quieras".
// It is never what a page or a presentation is about, and never printed on one. In the six languages people write here. Pure.
const flat = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/[’‘`´']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const SAYS_NOTHING = Object.entries({
  en: '(?:i |we )?(?:really |honestly )?(?:dont|do not) (?:really |even )?(?:know|care|mind)(?: yet)?(?: what (?:to (?:do|write|say|put|make|ask)|i want|it is about))?|(?:i |we )?(?:dont |do not )?(?:have |got )?(?:no|any|an) (?:idea|clue)(?: yet)?|(?:im |i am |we are )?not (?:really )?sure(?: yet)?|(?:show|give|make) (?:me|us) (?:something|anything|whatever|some examples?|an example)(?: nice| good| random| cool)?|surprise (?:me|us)|whatever(?: you (?:like|want|think|prefer))?|anything(?: you (?:like|want)| goes| will do| is fine)?|you (?:choose|decide|pick)(?: (?:one|something))?(?: for me)?|(?:its )?up to you|(?:its )?your (?:choice|call)|(?:pick|choose) (?:something|one|anything)(?: for me)?|something random',
  de: '(?:ich )?weiss (?:ich )?(?:es )?(?:noch |auch )?(?:nicht|nix)(?: genau)?|(?:ich )?(?:hab(?:e)? )?keine (?:ahnung|idee)|(?:mir )?(?:ganz )?egal|zeige? (?:mir|uns) (?:einfach )?(?:mal )?(?:et)?was|zeige? (?:mir|uns) (?:einfach )?(?:irgendwas|irgendetwas|ein beispiel)|uberrasche? (?:mich|uns)|(?:was|wie) (?:du|ihr) (?:willst|mochtest|magst|wollt|mochtet)|irgendwas|irgendetwas|(?:du entscheidest|entscheide du|such du (?:et)?was aus)',
  es: '(?:yo )?no (?:lo )?se(?: todavia| aun)?|(?:no tengo )?(?:ni )?idea|(?:muestrame|ensename|dame|hazme) (?:algo|cualquier cosa|un ejemplo)|sorprendeme|sorprendenos|lo que (?:tu )?(?:quieras|sea|prefieras)|cualquier cosa|(?:elige|decide|escoge) tu|tu (?:eliges|decides|escoges)|(?:me )?da igual',
  pt: '(?:eu )?nao sei(?: ainda)?|(?:eu )?nao (?:tenho|faco) (?:a minima |nenhuma )?ideia|(?:sem|nenhuma) ideia|(?:me )?(?:mostra|mostre|faca|faz) (?:me )?(?:algo|alguma coisa|qualquer coisa|um exemplo)|(?:me )?surpreend[ae](?: me)?|qualquer coisa|o que (?:voce )?(?:quiser|preferir|achar melhor)|tanto faz|(?:voce )?(?:escolhe|decide)|escolha (?:voce|por mim)',
  fr: '(?:je )?(?:ne )?sais pas(?: encore)?|(?:je nen sais rien)|(?:je nai )?(?:aucune|pas d) ?idee|(?:montre|montrez|fais|faites|donne|donnez) (?:moi|nous) (?:juste |simplement )?(?:quelque chose|nimporte quoi|un exemple)|surprends moi|surprenez moi|(?:comme|ce que) (?:tu (?:veux|preferes)|vous (?:voulez|preferez))|nimporte quoi|peu importe|(?:a (?:toi|vous) de (?:choisir|voir))|(?:choisis|choisissez)(?: pour moi)?',
  it: '(?:io )?non (?:lo )?so(?: ancora)?|(?:non ho )?(?:nessuna|alcuna) idea|non (?:ne )?ho idea|(?:mostrami|fammi vedere|fammi|dammi) (?:solo )?(?:qualcosa|un esempio)|sorprendimi|(?:quello|cio) che (?:vuoi|preferisci)|come vuoi|qualsiasi cosa|qualunque cosa|(?:scegli|decidi|fai) tu',
}).map(([lang, ways]) => [lang, new RegExp(`^(?:(?:well|hmm+|um|oh|ok|okay|sorry|honestly|so|and|then|just|but|simply|please|also|naja|einfach|bitte|aber|und|dann|pues|bueno|pero|solo|simplemente|y|bem|mas|so|apenas|e|bof|euh|mais|juste|et|beh|ma|allora) )*(?:${ways})(?: (?:please|thanks|bitte|danke|por favor|gracias|obrigad[oa]|merci|sil (?:te|vous) plait|per favore|grazie|then|first|for now))*$`, 'u')])
// (an "und", "pero" or "and" between two of them, where no comma stands)
const PARTS = /[.,;!?…\n–—]+|\s-\s|(?<=\s)(?=(?:but|just|und|aber|pero|mas|mais|ma)\s)/iu
/** The language such words are in, or null where one of them says something. */
export function idleIn(text) {
  const words = String(text ?? '').trim()
  if (!words || words.length > 200) return null
  const whole = SAYS_NOTHING.find(([, one]) => one.test(flat(words)))?.[0]
  if (whole) return whole
  const parts = words.split(PARTS).map(flat).filter(Boolean), langs = parts.map((part) => SAYS_NOTHING.find(([, one]) => one.test(part))?.[0] ?? null)
  return parts.length && langs.every(Boolean) ? langs[0] : null
}
// "Surprise Me" in capitals is the name of something, and what stands in quotation marks or behind a colon is theirs
// (a German noun has its capital wherever it stands)
const asTitle = (part, mark) => (/^[,;]/.test(mark) && /^(?!I(?!\p{L}))\p{Lu}/u.test(part)) || (idleIn(part) === 'en' && /\s(?!I(?!\p{L}))\p{Lu}/u.test(part))
// (the page's own words before theirs: make/message.mjs)
const OURS = /^make an? [\p{L} -]{2,40}: (?=\S)/iu
const open = (text) => ((text.match(/["“”„«»]/gu) ?? []).length % 2) === 1
/** A wish without such a sentence at its end or its beginning: "a flyer, surprise me" → "a flyer". Where nothing else is said it stays as it is. */
export function withoutIdle(text) {
  const whole = String(text ?? '')
  const ours = OURS.exec(whole)?.[0] ?? ''
  let rest = whole.slice(ours.length)
  for (let i = 0; i < 4; i += 1) {
    const tail = rest.slice(-140), at = Math.max(...[...tail.matchAll(/[.,;!?…\n–—]+(?=\s*[\p{L}])|\s-\s/gu)].map(({ index }) => index), -1)
    if (at < 0) break
    const mark = tail.slice(at).trim(), part = tail.slice(at).replace(/^[.,;!?…\n–—\s-]+/u, ''), before = rest.slice(0, rest.length - tail.length + at)
    if (asTitle(part, mark) || !idleIn(part) || open(before) || /:\s*$/.test(before)) break
    rest = before
  }
  for (let i = 0; i < 3; i += 1) {
    const found = /^([^.,;!?…\n–—:]{2,80})[.,;!?…\n–—]+\s*(?=\p{L})/u.exec(rest)
    if (!found || !idleIn(found[1])) break
    rest = rest.slice(found[0].length)
  }
  return ours.length + rest.length < whole.length && /\p{L}/u.test(rest) && !idleIn(rest) ? `${ours}${rest.trim()}` : whole
}

// ---- an answer to three things offered: "yes", "the second one", "el último", "das mit dem Kaffee" --------------------------------------
const YES = /^(?:yes|yeah|yep|yup|sure|both|all|all (?:three|of (?:them|these|those))|ok|okay|fine|sounds good|go ahead|either|any|any (?:one )?(?:of (?:them|these|those))|whichever|all good|please do|do it|one|one of (?:them|these|those)|si|claro|vale|dale|bueno|de acuerdo|cualquiera(?: de (?:ellos|estos))?|uno de (?:ellos|estos)|sim|pode ser|ta bom|beleza|qualquer um(?: deles| destes)?|um deles|oui|daccord|bien sur|volontiers|nimporte lequel|lun ou lautre|lun deux|un de ceux ci|ja|gerne?|klar|passt|egal welche[srn]?|irgendein(?:e|es|s)?|eine?s davon|beliebig|beide|alle(?: drei)?|todos|todas|los tres|ambos|os tres|tous|toutes|les trois|tutti|tutte|entrambi|tutti e tre|certo|va bene|uno qualsiasi|uno a caso|uno di (?:questi|loro))$/
const NONE = /^(?:no|nope|none|neither|no thanks|no thank you|not (?:these|those|really)|none of (?:them|these|those)|no gracias|ningun[oa](?: de (?:estos|ellos))?|nao|nao obrigad[oa]|nenhum(?: deles| destes)?|non|non merci|aucun(?: de ceux ci| deux)?|nein|nein danke|keine?[srn]?(?: davon| von (?:diesen|denen))?|no grazie|nessuno(?: di (?:questi|loro))?)$/
const OTHER = /^(?:(?:the )?others?(?: ones?)?|another(?: one)?|something different|(?:the )?(?:4th|fourth|5th|fifth|4|5|6)(?: one)?|(?:das |die )?andere[srn]?|(?:das |die )?vierte|(?:el |la |lo )?otr[oa]s?|(?:el |la )?cuart[oa]|(?:o |a )?outr[oa]s?|(?:o |a )?quart[oa]|l?autres?|un autre|(?:le |la )?quatrieme|(?:il |la )?quart[oa]|l?altr[oa]|un altr[oa])$/
/** Whether an answer only says yes. */
export const onlyYes = (text) => YES.test(flat(text))
const PLACES = [
  /^(?:first|1st|1|primer[oa]?|primeir[oa]|premi(?:er|ere)|erste[srn]?|eins|prim[oa])$/,
  /^(?:second|2nd|2|two|middle|segund[oa]|dos|dois|deuxieme|deux|zweite[srn]?|zwei|mittlere[srn]?|second[oa]|due)$/,
  /^(?:third|3rd|3|three|last|tercer[oa]?|l?ultim[oa]|tres|terceir[oa]|troisieme|trois|derni(?:er|ere)|dritte[srn]?|drei|letzte[srn]?|terz[oa]|tre)$/,
]
const ROUND = new Set('the one ones please option number no topic thanks thank you ill i id will want would like take go with lets let us do make it that this about a an of yes yeah yep sure ok okay then maybe el la lo los las opcion numero tema por favor quiero me gusta de del si claro vale gracias una un uno sobre o a os as opcao quero do da sim um uma obrigado obrigada le les l option numero celui celle sur du des oui je prends veux merci das die der den dem nummer bitte nehme nimm ich thema mit uber von ja gerne danke il gli i opzione prendo vorrei per favore grazie su sul sulla dei delle dello della quello quella con'.split(' '))
/** Which of the topics offered an answer chooses: its place, 'none' where it wants none of them, or null where it says something of its own. */
export function chosenFrom(topics, text) {
  const said = flat(text)
  if (!said || said.length > 80) return null
  if (NONE.test(said) || OTHER.test(said)) return 'none'
  const words = said.split(' '), bare = words.filter((word) => !ROUND.has(word))
  const whole = said.replace(/ (?:please|thanks|thank you|bitte|danke|por favor|gracias|obrigad[oa]|merci|sil (?:te|vous) plait|per favore|grazie)$/, '')
  if (YES.test(whole)) return 0
  if (!bare.length) return words.some((word) => YES.test(word)) ? 0 : null
  const place = PLACES.findIndex((one) => bare.every((word) => one.test(word)))
  if (place >= 0) return place
  // ("the coffee one": the words of one of them and of no other)
  const fits = topics.map((topic) => { const own = flat(topic).split(' '); return bare.every((word) => word.length > 2 && own.some((each) => each === word || each.startsWith(word) || (word.length > 4 && word.startsWith(each) && each.length > 4))) })
  return fits.filter(Boolean).length === 1 ? fits.indexOf(true) : null
}
