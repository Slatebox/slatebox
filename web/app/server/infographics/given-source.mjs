// Where a number comes from, said by the person in words ("The numbers come from EPA WaterSense, Fix a Leak Week: https://…").
// The facts take that source, so the page prints it as it prints any other: no mark at the number, and the source once at its foot,
// its name in words and its address as the link. Nobody opens the address or checks it, and nothing here says so.
// Only a message that plainly names somebody or something one can look up, and plainly says which numbers, is read here; everything else
// is the agent's to read, and it may ask: a source missing harms nobody, a wrong one does. Pure: no Meteor, no model.
import { plain } from '../../imports/api/common/design/lang.mjs'
import { MARK_WORDS } from '../../imports/api/common/infographics/components/parts.mjs'

const MOST_NAME = 160, MOST_URL = 2000
/** An http(s) address that can be a link, or null: another scheme is words, and so is an address with a password in it. */
export function linkOf(text) {
  const said = String(text ?? '').trim()
  if (!/^https?:\/\/\S+$/i.test(said) || said.length > MOST_URL) return null
  try { const { href, username, password } = new URL(said); return username || password ? null : href } catch { return null }
}
/** A source as the fact sheet keeps it, from its name and its address (either may be missing), or null where both are. */
export function sourceAs({ name = '', url = '' } = {}) {
  const link = linkOf(url), title = [name, !link && url].filter(Boolean).join(', ').replace(/\s+/g, ' ').trim().slice(0, MOST_NAME)
  if (link) return { kind: 'url', ref: link, ...(title && { title }) }
  return title ? { kind: 'document', ref: title, title } : null
}
/** What is printed of it: its name, or its site. */
export const sourceName = (source) => source.title || new URL(source.ref).hostname.replace(/^www\./, '')

/** The page with these facts' source as the person gave it. Its foot lists sources again, had it been told not to. */
export function withSource(content, ids, source) {
  const given = new Set(ids)
  return {
    ...content,
    facts: content.facts.map((fact) => { if (!given.has(fact.id)) return fact; const { approved: _yes, ...rest } = fact; return { ...rest, source: { ...source }, status: 'sourced' } }),
    sections: content.sections.map((section) => { if (section.kind !== 'footer' || section.data?.sources !== false) return section; const { sources: _off, ...data } = section.data; return { ...section, data } }),
  }
}

// ---------- which numbers ----------

const key = (text) => plain(text).replace(/\s+/g, ' ').trim()
/** The facts that wait for a source (also those the person had said yes to without one). */
export const withoutSource = (content) => (content?.facts ?? []).filter(({ status }) => status === 'unsourced')
/** What is printed, with its signs (key drops them: "14%" and "14 days" are not alike) */
const shape = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').replace(/(?<=\d) (?=[%€$£°])/gu, '').trim()
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The number in what is printed ("10,000 gallons per year" → "10,000"), or '' where it holds none, or several. */
const numberIn = (display) => { const all = key(display).match(/\d+(?:[.,]\d+)*/gu) ?? []; return all.length === 1 ? all[0] : '' }
/** The facts whose number this is, said without its measure: "the 10,000". */
const byNumber = (facts, said) => facts.filter(({ display }) => (key(display).match(/\d+(?:[.,]\d+)*/gu) ?? []).includes(said))
/** What a caller names a number by, its id, the number as it is printed or the number alone → { ids } or { wrong: what names none, or more than one, like: the facts it may mean } */
export function numbersNamed(content, named) {
  const facts = content?.facts ?? [], ids = []
  for (const one of named) {
    const printedSo = facts.filter(({ display }) => shape(display) === shape(one)), alone = /^\d+(?:[.,]\d+)*$/u.test(shape(one)) && !printedSo.length ? byNumber(facts, shape(one)) : printedSo
    const hits = facts.some(({ id }) => id === one) ? [one] : alone.map(({ id }) => id)
    if (hits.length !== 1) return { wrong: one, several: hits.length > 1, like: hits.length ? facts.filter(({ id }) => hits.includes(id)) : facts }
    ids.push(hits[0])
  }
  return { ids: [...new Set(ids)] }
}

const words = (list) => `(?:${list})`
// every number there is, in the six languages (written as plain() gives the words back: no accents, no capitals)
const EVERY = new RegExp(`^${words([
  '(?:all )?(?:of )?(?:(?:the|these|those|our|my|your|its) )?(?:numbers|figures|stats|statistics|data|facts)(?: (?:here|there|on (?:it|the page|the infographic|the slate)|in (?:it|the infographic)))?',
  '(?:tod[oa]s )?(?:(?:l[oa]s|est[oa]s|es[oa]s|nuestr[oa]s) )?(?:numeros|datos|cifras)(?: tod[oa]s)?',
  '(?:tous |toutes )?(?:(?:les|ces|nos) )?(?:chiffres|nombres|donnees)',
  '(?:all )?(?:(?:die|diese|alle|unsere) )?(?:zahlen|werte|daten|angaben)',
  '(?:tod[oa]s )?(?:(?:[oa]s|ess[ea]s|est[ea]s|noss[oa]s) )?(?:numeros|dados|cifras|estatisticas)',
  '(?:tutti |tutte )?(?:(?:i|le|questi|queste|nostri) )?(?:numeri|dati|cifre)',
].join('|'))}$`, 'u')
// the same, said of what was just spoken of: read only where the numbers were
const THEY = /^(?:they all|all of (?:them|these|those)|(?:they|these|those) both|tod[oa]s(?: ell[oa]s)?|tous|toutes|sie alle|alle|tutti|tutte|they|these|those|it|this|that|this one|that one|ell[oa]s|est[oa]s|es[oa]s?|ils|elles|ceux-ci|celles-ci|il|elle|ca|cela|c'|ce|sie|diese|die|das|es|eles|elas|ess[ea]s|isso|isto|essi|esse|questi|queste|questo|the number|that number|this number|(?:el|ese|este) numero|(?:la|esa|esta) cifra|(?:le|ce) chiffre|die zahl|diese zahl|(?:o|esse|este) numero|il numero)?$/u
// ("all four numbers" says how many: it is every one only where there are four)
const COUNTS = ['two dos deux zwei dois duas due', 'three tres trois drei tre', 'four cuatro quatre vier quatro quattro', 'five cinco cinq funf cinque', 'six seis sechs sei', 'seven siete sept sieben sete sette', 'eight ocho huit acht oito otto'].map((row) => row.split(' '))
const FILLER = new Set('the and or of all both a an number numbers figure figures stat stats value on for el la los las y e de del numero numeros cifra cifras le les et du des chiffre chiffres nombre die der das und von zahl zahlen wert o os as i gli numeri'.split(' '))
/** The facts a subject names: { all: true }, { they: true }, { ids }, or null where it is anything else. */
function subjectOf(said, content) {
  const words = key(said).replace(/[,;:]+(?!\d)/g, ' ').replace(/\s+/g, ' ').trim()
  const open = withoutSource(content).length, all = words.replace(/(?<![\p{L}\p{N}.,])(\p{L}+|\d)(?= (?:\p{L}+)$)/u, (word) => (word === String(open) || COUNTS[open - 2]?.includes(word) ? '' : word)).replace(/\s+/g, ' ').trim()
  if (EVERY.test(all)) return { all: true }
  if (THEY.test(words)) return { they: true }
  let text = shape(said)
  const ids = [], facts = [...(content?.facts ?? [])].sort((a, b) => b.display.length - a.display.length), spoken = new Set()
  // (as it is printed, and then the number alone: "the 10,000")
  for (const [fact, shown] of [...facts.map((fact) => [fact, shape(fact.display)]), ...facts.map((fact) => [fact, numberIn(fact.display)])]) {
    const at = shown && !ids.includes(fact.id) ? text.search(new RegExp(`(?<![\\p{L}\\p{N}.,$€£-])${escaped(shown)}(?![\\p{L}\\p{N}%€$£°]|[.,]\\d)`, 'u')) : -1
    if (at < 0) continue
    // (two numbers that are printed alike: nobody can say which is meant)
    if (facts.filter(({ display }) => shape(display) === shown).length > 1 || (shown !== shape(fact.display) && byNumber(facts, shown).length > 1)) return null
    text = `${text.slice(0, at)} ${text.slice(at + shown.length)}`
    ids.push(fact.id)
    for (const word of key(`${fact.text} ${fact.display}`).match(/\p{L}+/gu) ?? []) spoken.add(word)
  }
  if (!ids.length || /\p{N}/u.test(text) || (key(text).match(/\p{L}+/gu) ?? []).some((word) => !FILLER.has(word) && !spoken.has(word))) return null
  return { ids }
}

// ---------- what the person said ----------

const FROM = [
  "(?:(?:do |did )?(?:all |both )?(?:come|comes|came|are|is|were|was)|['’](?:re|s))(?: all| both)?(?: taken| sourced| straight)? from",
  '(?:vienen|viene|provienen|proviene|salen|sale|son|es)(?: tod[oa]s)? (?:del|de)',
  "(?:viennent|vient|proviennent|provient|sortent|sont|est)(?: tous| toutes)?(?: tir[ée]s?| tir[ée]es?| issu(?:e?s)?)? (?:de la|de l['’]|du|des|de|d['’])",
  '(?:stammen|stammt|kommen|kommt|sind|ist)(?: alle)? (?:vom|von der|von den|von|aus dem|aus der|aus den|aus)',
  '(?:v[êe]m|prov[êe]m|sa[íi]ram|saem|vieram|veio|s[ãa]o|[ée])(?: tod[oa]s)? (?:dos|das|do|da|de)',
  "(?:vengono|viene|provengono|proviene|sono|[èe])(?: tutt[ie])?(?: pres[ie]| tratt[ie])? (?:dall['’]|dalla|dallo|dalle|dagli|dai|dal|da)",
]
const IS = [
  ['(?:the |their |its |our |my )?sources?', '(?:for|of|on)', '(?:is|are)'], ['(?:la |su |nuestra )?fuente', '(?:de|del|para)', 'es', 'face'], ['(?:la |leur |notre )?source', '(?:de|des|du|pour)', 'est'],
  ['(?:die |ihre |unsere )?quelle', '(?:f[üu]r|von|der)', 'ist'], ['(?:a |sua |nossa )?fonte', '(?:de|dos|das|do|da|para)', '[ée]', 'face'], ['(?:la |loro )?fonte', '(?:di|dei|delle|del|per)', '[èe]', 'face'],
]
const SAYS = [
  ...FROM.map((from) => [new RegExp(`^(?<who>.{0,120}?)\\s*(?:(?<![\\p{L}\\p{N}])|(?=['’]))${from}(?:(?<=['’])|\\s+|\\s*:\\s*)(?<what>\\S.*)$`, 'isu'), 'from']),
  ...IS.map(([source, of, is, kind]) => [new RegExp(`^${source}(?:\\s+${of}\\s+(?<who>.{1,120}?))?(?:\\s+${is}\\s*:?\\s+|\\s*:\\s*)(?<what>\\S.*)$`, 'isu'), kind]),
]
const URLS = /https?:\/\/[^\s<>"“”«»]+/giu
// (small: "Le Monde" and "Los Angeles Times" are names)
const ARTICLE = /^(?:the|an?|el|la|los|las|le|les|l['’]|der|die|das|dem|den|os?|as?|il|lo|gli|i)(?:\s+|(?<=['’]))(?=[\p{L}\p{N}])/u
// another wish in the same breath
const ALSO = /(?:[,;.]|(?<!\p{L})(?:and|but|so|then|y|pero|et|mais|und|aber|e|mas|ma))\s+(?:(?:please|also|then|now|por favor|tambi[ée]n|aussi|bitte|auch|tamb[ée]m|anche)\s+)*(?:make|change|remove|delete|add|draw|use|take|put|set|show|write|move|leave|keep|call|turn|haz|cambia|quita|a[ñn]ade|pon|usa|borra|fais|change[zr]?|enl[èe]ve|ajoute|mets|utilise|mach|[äa]nder\p{L}*|nimm|f[üu]g\p{L}*|setz\p{L}*|l[öo]sch\p{L}*|faz|fa[çc]a|mude|tire|adicione|coloque|use|fai|cambia|togli|aggiungi|metti)(?!\p{L})/iu
const COURTESY = /[\s,.!]*(?:please|thanks(?: a lot)?|thank you|ok|por favor|gracias|merci|s['’]il (?:te|vous) pla[iî]t|danke|bitte|obrigad[oa]|grazie|per favore)[\s.!]*$/iu

// ---------- what is plainly a name ----------

// small words inside a name ("Ministry of Health", "Fix a Leak Week"); any other word that is not written as a name is no part of one
const INSIDE = new Set("a an and at by for in of on the to de del la las los el y e en du des le les et l' d' der die das dem den des für und von vom zu zur im do da dos das no na di dei della delle il lo gli & - –".split(' '))
const LETTERS = /^\p{Lu}{2,}(?:[-&/]\p{Lu}+)*$/u
// letters that name a place, a measure or a thing made from numbers, never who counted them
const NOT_WHO = new Set('US USA UK EU UE EUA EEUU UAE NYC LA DC TV AI IA KI GPT LLM PDF CSV URL WWW FAQ OK ID HR IT PR QA CEO CFO CTO GDP PIB BIP IVA VAT IPC CPI KPI KPIS ROI EBITDA CO NO NOT TBD TBA FYI ASAP AM PM BC AD CRM ERP API HQ MY OUR ME'.split(' '))
const KNOWN = new Set(['Eurostat', 'Wikipedia', 'Destatis', 'Statista', 'Ipsos', 'Umweltbundesamt'])
const HOUSE = '(?:Bureau|Agency|Institutes?|Department|Ministry|University|Organi[sz]ation|Foundation|Association|Society|Academy|Commission|Observatory|Geological Survey|Instituto|Ministerio|Universidad|Organización|Fundación|Asociación|Agencia|Institut|Ministère|Université|Fondation|Agence|Observatoire|Bundesamt|Landesamt|Ministério|Universidade|Organização|Fundação|Agência|Istituto|Ministero|Università|Organizzazione|Fondazione|Agenzia)'
const A_HOUSE = new RegExp(`(?:\\p{Lu}[\\p{L}.]*\\s+${HOUSE}$|(?:^|\\s)${HOUSE}\\s+(?:of|for|de|del|des|du|für|der|do|da|di|della|per|para|pour)\\s+(?:\\p{Ll}+\\s+)?\\p{Lu})`, 'u')
// (somebody's doubt, an exception, a second source, a day: the agent's to hear)
const DOUBT = /(?<![\p{L}])(?:but|except|excluding|without|not|other|others|rest|remaining|think|guess|maybe|perhaps|probably|approximately|mine|yesterday|today|pero|excepto|salvo|menos|otr[oa]s?|resto|creo|quiz[áa]s?|mais|sauf|autres?|reste|crois|peut-[êe]tre|aber|außer|ohne|nicht|andere[nrs]?|glaube|vielleicht|mas|exceto|outr[oa]s?|acho|talvez|tranne|eccetto|altr[ie]|credo|forse)(?![\p{L}])/iu
/** Whether these words are written as a name from the first to the last: each begins with a capital, or is a small word inside it, or a year after it. */
const isName = (name) => name.split(/[\s,:()]+/u).filter(Boolean).every((word, i) => /^\p{Lu}[\p{L}.'’&/-]*$/u.test(word) || (i > 0 && (INSIDE.has(word) || /^(?:19|20)\d\d$/.test(word))))
/** Whether a name is one of somebody who can be looked up, by itself. */
const isSomebody = (name) => name.split(/[\s,:()]+/u).some((word) => KNOWN.has(word) || (LETTERS.test(word) && !NOT_WHO.has(word))) || name.split(/\s*[,:]\s*/u).some((part) => A_HOUSE.test(part))

/** A name and an address out of what stands where the source is said → { name, url }, or null where that is not plainly one source. */
function readSource(what) {
  const urls = what.match(URLS) ?? [], raw = urls[0] ?? '', after = what[what.indexOf(raw) + raw.length] ?? '', before = what[what.indexOf(raw) - 1] ?? ''
  // (an address with a < or a quote in it was cut there)
  if (urls.length > 1 || /[<>;?]/u.test(what.replace(raw, '')) || (raw && /["“”«»]/u.test(after) && !/["“”«»]/u.test(before))) return null
  const bare = raw.replace(/[.,;:!'’]+$/u, ''), url = linkOf(/\)$/.test(bare) && !bare.includes('(') ? bare.slice(0, -1) : bare)
  if (raw && !url) return null
  let name = (url ? what.replace(raw, ' ') : what).replace(COURTESY, '')
  if (DOUBT.test(name) || ALSO.test(name)) return null
  name = name.replace(/\]\s*\(\s*\)?/gu, ' ').replace(/\(\s*\)/gu, ' ').replace(/\s+/gu, ' ').replace(/^[\s,.:()[\]"“”„«»–—-]+|[\s,:([\]"“”„«»–—-]+$/gu, '').replace(/(?<!\.\p{Lu})\.$/u, '').replace(/^\((.*)\)$/u, '$1').trim()
  name = name.replace(ARTICLE, '').trim()
  if (!name) return url ? { name: '', url } : null
  // ("EPA and NOAA": which number is whose?)
  if (name.split(/\s*[,:]\s*|\s+(?:and|or|y|o|et|ou|und|oder|e|&)\s+/u).filter(isSomebody).length > 1) return null
  return name.length <= MOST_NAME && isName(name) && (url || isSomebody(name)) ? { name, ...(url && { url }) } : null
}

/**
 * The source a message gives the numbers of a page, when it says that and nothing else. told: whether the numbers were what was just
 * spoken of ("they come from…" says it then, and only then). → { ids, source } or null: the agent reads it.
 */
export function sourceSaid(message, content, { told = false } = {}) {
  const said = String(message ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim(), open = withoutSource(content), capitals = said.replace(URLS, '').match(/\p{Lu}/gu)?.length ?? 0
  // (all in capitals nothing is written as a name)
  if (!open.length || said.length < 6 || said.length > 2400 || capitals > (said.replace(URLS, '').match(/\p{L}/gu)?.length ?? 0) / 2) return null
  for (const [pattern, kind] of SAYS) {
    const found = pattern.exec(said)?.groups
    if (!found) continue
    const who = subjectOf(found.who ?? '', content), named = who && readSource(found.what)
    if (!named) continue
    // ("son del INE" may say what they are of, "la fuente es IBM Plex" names the typeface: there an address has to say that it is a source)
    const verb = said.slice((found.who ?? '').length, said.length - found.what.length)
    if (!named.url && (kind === 'face' || (kind === 'from' && OF.test(verb)))) continue
    // (a name that prints a number of the page, or says "from" once more, gives two numbers two sources)
    if (FROM.some((from) => new RegExp(`(?<![\\p{L}])${from}(?![\\p{L}])`, 'iu').test(named.name)) || (content.facts ?? []).some(({ display }) => printed(display, named.name))) continue
    if (who.they && (!told || (/^(?:it|this|that|es[oa]|il|elle|es|das|isso|questo|.*(?:number|numero|cifra|chiffre|zahl))$/u.test(key(found.who ?? '')) && open.length > 1))) continue
    const ids = who.ids ? who.ids.filter((id) => open.some((fact) => fact.id === id)) : open.map(({ id }) => id), source = sourceAs(named)
    if (ids.length && source) return { ids, source }
  }
  return null
}
const OF = /^\s*(?:son|es|sont|est|sind|ist|s[ãa]o|[ée]|sono|[èe])(?![\p{L}])/iu
const printed = (display, text) => { const shown = key(display); return Boolean(shown) && new RegExp(`(?<![\\p{L}\\p{N}])${escaped(shown)}(?![\\p{L}\\p{N}])`, 'u').test(key(text)) }

/** Why what a caller gives as a source is none (a year, a memory, nothing one could look up), or null. Only the plainest: the caller read the message. */
export function noSourceName({ name = '', url = '' } = {}) {
  const said = key(name)
  return linkOf(url) || (/\p{L}{2}/u.test(said) && !NOTHING.test(said)) ? null : 'That names nobody and nothing one could look up, so it is no source.'
}
const NOTHING = /^(?:(?:the|my|our|an?|last|this|early|late|el|la|los|mi|le|les|ma|mon|die|der|das|meine?r?|o|a|minha|il|mia?) )*(?:(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|fall|winter|year|month|week|years|yesterday|today)(?: (?:19|20)?\d\d)?|memory|(?:top of (?:my|our|the) )?head|internet|web|online|estimates?|guess(?:es)?|examples?|unknown|somewhere|various(?: sources)?|source|memoria|cabeza|ejemplos?|estimacion(?:es)?|ano(?: pasado)?|memoire|tete|exemples?|estimations?|an dernier|annee(?: derniere)?|erinnerung|kopf|beispiele?|schatzung(?:en)?|jahr|vorjahr|gestern|luft|cabeca|exemplos?|estimativas?|testa|esemp[io]o?|stim[ae]|anno(?: scorso)?)$/u

// ---------- the mark is no place for other words ----------

const MARKS = new Set(Object.values(MARK_WORDS).map(({ one }) => key(one)))
const isMark = (options) => (options?.sbPart ?? options?.part)?.slot === 'flag'
/** Whether words may stand in a mark: one of our own, in any language, or its own words in a slate whose words are all changed (a translation). */
const isMarkText = (text, most) => MARKS.has(key(text)) || (most && String(text).length <= 48 && !/[:/]/.test(String(text)))
/**
 * The marks ("No source yet") a plan would write other words into, by the slate before and after it: a source put there is small and
 * unreadable, and the number would still have none. before, after: the notes. → [text]
 */
export function wordsInMarks(before = [], after = []) {
  const was = new Map(before.map(({ options }) => [options?.id, options])), pairs = after.flatMap(({ options }) => (was.has(options?.id) ? [[was.get(options.id), options]] : []))
  const words = pairs.filter(([old]) => /\p{L}/u.test(String(old?.text ?? ''))), most = words.filter(([old, now]) => old.text !== now.text).length > words.length / 2
  return pairs.filter(([old, now]) => isMark(old) && String(now.text ?? '').trim() && now.text !== old.text && !isMarkText(now.text, most)).map(([, now]) => now.text)
}
/** Whether a slate has such marks at all. */
export const hasMarks = (nodes) => (nodes ?? []).some(({ options }) => isMark(options))
