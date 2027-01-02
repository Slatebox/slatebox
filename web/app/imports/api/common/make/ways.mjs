// How people ask for a presentation, an infographic or a course in the six languages they write here, and the few whole sentences that are
// sure: one that asks for it and says nothing more is asked what it is about; one that says "about" has its topic, whatever its words are.
// Every other sentence goes to the agent as it was typed. Pure.

// "on" and "over" before a day or a place say when or where: "a presentation on Monday", "over the weekend", "slides on my desk by Friday". Then it is no topic
// ("on Black Friday", "on time management" and "on Monday blues" are)
const DAY = '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?<!the )(?:mon|tues?|wed|thur?s?|fri|sat|sun)|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?) \\d{1,2}(?:st|nd|rd|th)?|(?:the )?\\d{1,2}(?:st|nd|rd|th)(?: of \\p{L}+)?|\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?)'
const WHEN = `(?:(?:next|this|the(?: next)?) )?(?:${DAY}|weekend|week)(?= ?[.,;!?]*$| ?[,;.] | (?:at|by|from|in|for|about|on|morning|afternoon|evening|night|and|or|please|pls)(?!\\p{L}))|(?:my|your|his|her|their|our|the) desk(?!\\p{L})`
const ON = `over(?! (?:${WHEN}))|on(?! (?:${WHEN}))(?! (?:the|my|our|this) (?:calendar|board|slate|list|timeline|plan|canvas|back|left|right|wall|table)(?!\\p{L}))`

//   said: asking for one; more: the same, known only in a sure sentence; to: what the slate is written in, where that is not English;
//   about: the words its topic follows; near: the other ones; this: not a topic; alone: asking only where nothing more is said ("my presentation about bees is too long" speaks of one there is); sure: its names in a sure sentence, where they are more; on: "on" where that is no place; who: only whom it is for
export const WAYS = [
  { more: '(?:(?:please|pls|hi|hey|hello)[,!]? )*(?:(?:can|could|would|will) (?:you|we) (?:please )?|(?:i|we)(?: (?:need|want|have|would like)|[\'’]d like) to |let[\'’]?s |let us |help me (?:to )?)?(?:make|create|build|design|write|prepare|generate|draft|draw|do|give|have) (?:me |us )?|(?:can|could|may) (?:i|we) (?:have|get) |please ', alone: 'my |our |start ',
    sure: { presentation: 'presentation|pitch deck|slide deck|slide ?show|slides|deck|talk|speech|keynote', infographic: 'infographic|one[- ]pager|fact sheet', course: 'course|lesson|training' }, on: ON, who: 'for (?:kids|children|students|investors|clients|customers|beginners|(?:my|our|the|a) (?:class|team|boss|board|clients?|customers?|students|kids|family|school|company|colleagues|investors))',
    said: '(?:(?:i|we) (?:need|want)|(?:i|we) would like|(?:i|we)[\'’]d like) ', one: '(?:an?|one|some) ', like: 'new|short|quick|simple|small|little|nice|good|great|\\d{1,3}[- ](?:slide|minute|min|page|step)',
    it: 'presentation|pitch deck|slide deck|slide ?show|slides|deck', about: 'about|covering', near: 'on|for|of' },
  { lang: 'de', name: 'Präsentation', more: '(?:bitte )?(?:kannst|könntest) du (?:mir |uns )?(?:bitte )?|(?:ich|wir) (?:muss|müssen) |bitte ', who: 'für (?:kinder|investoren|kunden|(?:die|meine?|unsere?|das) (?:klasse|team|kunden|schüler|kinder|investoren))', to: 'German', said: '(?:bitte )?(?:mache?|erstelle?|gestalte|baue?|schreibe?|(?:ich|wir) (?:brauchen?|möchten?|will|wollen|hätten? gern)) (?:bitte )?(?:mir |uns )?(?:bitte )?', one: 'eine?n? ', like: '(?:kurz|neu|klein|einfach|schön|gut)e[nrs]?',
    it: 'präsentation|vortrag|referat|folien', info: 'infografik(?:en)?', course: '(?:online-?)?kurs|lernkurs|schulung', about: 'über|zum thema|zu dem thema|zum|zur|zu', near: 'für|von|vom', this: 'dies\\p{L}*' },
  { lang: 'es', name: 'presentación', more: '(?:(?:quiero|necesito|queremos|necesitamos|quisiera|tengo que) )?(?:hacer|crear|preparar) |(?:puedes|podrías) (?:hacer|crear)(?:me|nos)? ', who: 'para (?:niños|inversores|clientes|(?:mi|mis|nuestros?|los|el|la) (?:clase|equipo|clientes|alumnos|niños|inversores))', to: 'Spanish', said: '(?:por favor,? )?(?:haz(?:me|nos)?|cr[eé]a(?:me|nos)?|prep[aá]ra(?:me|nos)?|necesit(?:o|amos)|quiero|queremos|quisiera) ', one: '(?:una?|unas) ', like: 'breve|corta|nueva|buena',
    it: 'presentaci[oó]n|diapositivas', info: 'infograf[ií]a', course: 'curso|taller de formación', about: 'sobre|acerca de', near: 'para|del|de', this: 'est[aeo]s?' },
  { lang: 'pt', name: 'apresentação', more: '(?:(?:quero|preciso|queremos|precisamos|tenho que|vou) )?(?:fazer|criar|preparar) |(?:você )?pode (?:fazer|criar) ', who: 'para (?:crianças|investidores|clientes|(?:a minha|minha|o meu|meus?|os) (?:turma|equipe|clientes|alunos|investidores))', to: 'Portuguese', said: '(?:por favor,? )?(?:faça|faz|crie|cria|prepare|prepara|(?:preciso|precisamos) de|quero|queremos|queria) ', one: '(?:uma?|uns) ', like: 'breve|curta|nova|boa',
    it: 'apresenta[cç][aã]o|slides', info: 'infogr[aá]fico', course: 'curso', about: 'sobre', near: 'para|do|da|dos|das|de', this: '(?:est|ess)[ae]s?' },
  { lang: 'fr', name: 'présentation', more: '(?:(?:je (?:dois|veux|voudrais)|nous devons|peux-tu|pouvez-vous) )?(?:me |nous )?(?:faire|créer|préparer) ', who: 'pour (?:(?:ma|mon|mes|les|des|nos) )?(?:classe|équipe|clients|élèves|enfants|investisseurs)', to: 'French', said: '(?:(?:fais|faites|crée|créez|prépare|préparez)(?:[- ](?:moi|nous))?|je (?:veux|voudrais)|nous voulons|il (?:me|nous) faut|(?:j[\'’]ai|nous avons) besoin d[\'’]) ?', one: '(?:une|un|des) ', like: 'courte|petite|nouvelle|belle',
    it: 'pr[eé]sentation|diaporama|exposé', info: 'infographie', course: 'cours|formation', sure: { presentation: 'présentation|diaporama|exposé', infographic: 'infographie', course: 'cours|formation' }, about: 'sur', near: 'pour|du|des|de', this: '(?:ce|cet|cette|ces|ceci|ça)' },
  { lang: 'it', name: 'presentazione', more: '(?:(?:devo|voglio|vorrei|dobbiamo|puoi) )?(?:fare|creare|preparare)(?:mi)? ', who: 'per (?:bambini|investitori|clienti|(?:la mia|il mio|i miei|i|gli) (?:classe|team|clienti|studenti|bambini|investitori))', to: 'Italian', said: '(?:per favore,? )?(?:fa(?:i|mmi|cci)|crea(?:mi|ci)?|prepara(?:mi|ci)?|(?:ho|abbiamo) bisogno di|(?:mi|ci) serve|vorrei|voglio|vogliamo) ', one: '(?:una?|delle) ', like: 'breve|corta|nuova|bella',
    it: 'presentazione|diapositive|slide', info: 'infografica', course: 'corso', about: 'sull[aeo]|sul|sui|sugli|su', near: 'per|della|dello|del|dei|di', this: 'quest[aeio]' },
]

const PLEASE = ' ?,? ?(?:please|pls|bitte|por favor|per favore|s[\'’]il (?:te|vous) pla[iî]t)'
const ORDER = /^(?:how (?:do|can) (?:i|we)|(?:can|could) you|please|pls|bitte|por favor|per favore|s['’]il (?:te|vous) pla[iî]t)(?!\p{L})/iu
const THIS = /^(?:this|these|that|those|it|them)(?!\p{L})/iu
const SURE = WAYS.map(({ lang = 'en', said, more, one, like, it, info, course, sure = { presentation: it, infographic: info, course }, about, on, who, alone, this: these }) => ({
  lang, these: these ? new RegExp(`^${these}(?!\\p{L})`, 'iu') : THIS,
  kinds: Object.fromEntries(Object.entries(sure).map(([kind, nouns]) => {
    const asks = (lead) => `^(?:${lead})?(?:${one})?(?:(?:${like}) ){0,2}(?:${nouns})`, ask = `${said}|${more}`
    return [kind, { bare: new RegExp(`${asks(alone ? `${ask}|${alone}|(?:${said}|${more})(?:${alone})` : ask)}(?: (?<who>${who}))?(?:${lang === 'de' ? ' (?:erstellen|machen|gestalten)' : PLEASE})?(?:${PLEASE})? ?[.!?]*$`, 'iu'), about: new RegExp(`${asks(ask)}(?: (?:${on ? `${about}|${on}` : about}) | ?: ?)(?<topic>\\S.*)$`, 'isu') }]
  })),
}))
/**
 * A presentation, an infographic or a course asked for in a whole sentence that is sure: { asks: true, who } where nothing says what it is
 * about ("can you make me a presentation?", "presentation for investors"), { topic, lang } where it follows "about" or a colon, or null.
 */
export function sureWish(text, kind) {
  const words = String(text ?? '').trim().replace(/\s+/g, ' ')
  for (const { lang, these, kinds } of SURE) {
    const bare = words.length <= 160 && kinds[kind]?.bare.exec(words)
    if (bare) return { asks: true, lang, who: bare.groups.who ?? null }
    const topic = kinds[kind]?.about.exec(words)?.groups.topic
    // ("presentation: please fix it" is no topic either)
    if (topic) return these.test(topic) || ORDER.test(topic) ? null : { topic, lang }
  }
  return null
}

// PowerPoint is a word for a presentation, where a sure sentence asks for one; "open my PowerPoint file" stays as it is
const OFFICE = WAYS.map(({ lang = 'en', name = 'presentation', said, more, one, like, about, near }) => ({
  lang, name, it: new RegExp(`^(?<asks>(?:${said}|${more})?(?:${one})?(?:(?:${like}) ){0,2})(?:power ?point|pptx?)(?: (?:presentation|slides|slide deck|deck|präsentation))?(?=(?<join> (?:${about}|${near}) \\S| ?: ?\\S)|(?:${PLEASE})? ?[.!?]*$)`, 'iu'),
}))
const PORTUGUESE = /(?<!\p{L})(?:uma?|o|os|as|do|dos|das|no|na)(?!\p{L})|[ãõ]/iu
/** The words with "PowerPoint" put as a presentation, where they surely ask for one. */
export function spelledOut(text) {
  const words = String(text ?? '')
  for (const { lang, name, it } of OFFICE) {
    const found = it.exec(words)
    if (found && !(lang === 'es' && PORTUGUESE.test(words.slice(0, 400)))) return `${found.groups.asks}${name}${words.slice(found[0].length)}`
  }
  return words
}
