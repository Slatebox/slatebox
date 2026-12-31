// A whole resume pasted where a business card is asked for: who it is, what they do and how to reach them, so no school, heading or
// year of it stands on the card, and what is not on it is told in one sentence. Everything by rule, before the words are read
// (said.mjs here, and the finished pages of design/ready). What is not sure is left out and never guessed. Pure.
const HEADS = {
  work: 'work|jobs|(?:(?:work|professional|relevant|other|job|employment) )*(?:experience|employment|history)|berufserfahrung|beruflicher werdegang|berufspraxis|experiencia(?: laboral| profesional)?|experience professionnelle|experiences(?: professionnelles)?|parcours professionnel|esperienz[ae](?: lavorativ[ae]| professional[ei])?|experiencia profissional|werkervaring|職歴|工作经[历验]|工作經[歷驗]|경력',
  school: 'schools?|schooling|education(?: and training)?|training|academic background|(?:schul)?ausbildung|bildung(?:sweg)?|studium|formacion(?: academica)?|educacion|estudios|formation|etudes|istruzione(?: e formazione)?|formazione|formacao(?: academica)?|educacao|opleiding(?:en)?|学歴|教育(?:背景)?|학력',
  others: 'references|referees|referenzen|referencias|referenze',
  rest: '(?:(?:key|core|technical|additional|professional|language) )*skills|qualifications|certifications?|certificates|licenses?|languages|(?:professional |career )?summary|(?:career )?profile|(?:career )?objective|about me|awards|projects|volunteer(?:ing| work| experience)?|(?:professional )?(?:memberships?|affiliations?|associations?)|community(?: service)?|coursework|patents|exhibitions|sprachkenntnisse|interests|hobbies|activities|achievements|publications|bar admissions|kenntnisse|sprachen|interessen|profil|habilidades|aptitudes|idiomas|perfil|competences|langues|loisirs|competenze|lingue|profilo|competencias|vaardigheden|talen|スキル|技能|언어',
  reach: 'contact(?: (?:details|information|info|me))?|personal (?:details|information|data)|kontakt(?:daten)?|personliche daten|contacto|datos personales|coordonnees|contatti|contato|persoonlijke gegevens',
}
export const HEAD = Object.fromEntries(Object.entries(HEADS).map(([is, words]) => [is, new RegExp(`^(?:${words})\\s*[:：]?$`, 'iu')]))
export const PAPER = /(?<!\p{L})(?:resum[eé]|résumé|cv|curr[ií]culum(?: vitae)?|vitae|lebenslauf|hoja de vida|履歴書|简历|이력서)(?!\p{L})/iu
export const NOW = '(?:present|now|today|current(?:ly)?|heute|actualidad|actual(?:mente)?|hoy|present|présent|aujourd[\'’]hui|oggi|attuale|atual(?:mente)?|heden|nu|現在|现在|至今|현재)'
export const YEARS = new RegExp(`(?<!\\d)((?:19|20)\\d\\d)(?: ?(?:-|–|—|to|until|till|bis|a|à|al|tot) ?(${NOW}|(?:19|20)\\d\\d|\\d\\d(?!\\d)))?(?![\\p{L}\\d])`, 'iu')
export const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu
export const PHONE = /(?<![\p{L}\d@.])\+?\(?\d[\d ().-]{5,}\d(?!\d)/gu
export const SITE = /(?<![@\p{L}\p{N}.])(?:https?:\/\/)?(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:\/[^\s,|]*)?(?![@\p{L}])/iu
export const ORG = /(?<!\p{L})(?:universi\p{L}+|colleges?|coll[eè]ge|schools?|\p{L}*(?:schule|gymnasium)|escuela|colegio|instituto|[eé]cole|lyc[eé]e|liceo|scuola|escola|high|institute?|academy|polytechnic|faculty|department|dept|career|market|inc|llc|llp|ltd|lda|srl|bv|gmbh|ag|sarl|s\.?a|company|corp(?:oration)?|\p{L}*(?:hospital|klinik|krankenhaus)|h[oô]pital|clinic|cent(?:er|re)|church|bank|stores?|shop|barn|yard|kaufhaus|restaurant|diner|caf[eé]|kitchen|books|builders|bakery|hotel|dentistry|staffing|agency|group|services?|solutions|systems|foundation|library|studios?|works|partners|associates|county|city|state|street|avenue|road|lane|drive|of|and|und|the|with|for|at|in|my|this|here|is|by)(?!\p{L})/iu
export const JOB = /(?<!\p{L})(?:manager|engineer|nurse|cook|chef|teacher|welder|electrician|plumber|designer|developer|assistant|director|lead|leader|supervisor|clerk|driver|analyst|accountant|bookkeeper|consultant|technician|specialist|coordinator|officer|representative|associate|cashier|server|bartender|barista|writer|editor|journalist|photographer|therapist|pharmacist|lawyer|attorney|paralegal|architect|carpenter|joiner|mechanic|operator|administrator|secretary|receptionist|artist|musician|producer|scientist|researcher|professor|lecturer|tutor|instructor|trainer|coach|nanny|caregiver|carer|housekeeper|cleaner|janitor|custodian|guard|intern|apprentice|foreman|contractor|builder|painter|landscaper|gardener|baker|butcher|caterer|groomer|buyer|planner|broker|agent|banker|teller|librarian|curator|translator|interpreter|stylist|barber|hairdresser|dentist|doctor|physician|surgeon|veterinarian|paramedic|firefighter|pilot|captain|farmer|founder|owner|president|ceo|cto|cfo|advis[eo]r|counsell?or|psychologist|handyman|dishwasher|picker|host|hostess|waiter|waitress|programmer|tester|marketer|strategist|recruiter|salesperson|seamstress|tailor)(?!\p{L})/iu
const A_NAME = /^(?:(?:dr|mr|mrs|ms|prof)\.? )?\p{Lu}[\p{L}'’.-]*(?: (?:\p{Lu}[\p{L}'’.-]*|de|da|van|von|bin|al|la|del|der|den|di|dos|y)){1,4}$/u
const NAMED = "(\\p{Lu}[\\p{L}'’-]*(?: \\p{Lu}[\\p{L}'’.-]*){1,3})"
export const TOWN = /^(\p{Lu}[\p{L} .'’-]{1,30}, ?(?:\p{Lu}{2}(?!\p{L})|\p{Lu}[\p{L} ]{2,20}?))(?: \d{5})?$/u
export const STREET = /^\d{1,5}[a-z]? \p{Lu}[\p{L}\d .'’-]+(?:, ?[^\n]*)?$/u
const NO_NAME = /^(?:an?|the|my|of|on|in|at|to|by|for|with|too|very|so|not|no|still|really|now|needs?|should|must|is|be|was|bigger|smaller|small|big|large|bold|wrong|right|missing|spelled|spelt|misspelled|here|there|up|down|and|or|it|this|that|same|as|left|center|centered|line|font|color)$/iu
export const tidy = (text) => text.replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim()
export const plain = (text) => text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
/** "jordan blake" as names are written; one with a capital of its own stays as it is. */
export const written = (name) => (/\p{Lu}|\p{Lo}/u.test(name) ? name : name.replace(/(?<![\p{L}'’])\p{L}/gu, (letter) => letter.toUpperCase()))
const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])
export const headOf = (row) => { const said = plain(row).normalize('NFC'); return Object.keys(HEAD).find((is) => HEAD[is].test(said) || HEAD[is].test(row)) ?? null }

/** What stands where a name goes until they say one. */
export const NO_ONE = 'Your name'
/**
 * "the name is Emily Washington", "add the name Emily", "it is Emily Washington" or the name alone, said when a card was made without
 * one → the name, or null. Never what may be another line ("add Free Estimates") or a wish ("it is perfect", "the name is too small").
 */
export function nameSaid(words) {
  const line = tidy(String(words ?? '')), plainly = (name) => (A_NAME.test(name) || /^\p{Lu}\p{Ll}+$/u.test(name)) && !ORG.test(name) && !JOB.test(name)
  const [, told] = /^(?:(?:add|put|use|write) )?(?:(?:the|her|his|their|my) )?name(?: is|['’]s|:)? (\p{L}[\p{L}'’. -]{1,48})$/iu.exec(line) ?? []
  if (told) return /^\p{Lu}/u.test(told) && told.split(' ').length <= 5 || /^\p{L}+(?: \p{L}+){1,2}$/u.test(told) && !told.split(' ').some((word) => NO_NAME.test(word)) ? written(told) : null
  const [, alone] = /^(?:it(?:['’]s| is) )?(\p{Lu}[\p{L}'’. -]{1,48})$/u.exec(line) ?? []
  return alone && plainly(alone) ? alone : null
}

// Asking for a card is said in these words, and how it should look in those. A line of a resume has others in it: a school, a street,
// a shop. So what is handed on as their request is made of these alone, and nothing of the resume can go along with it.
const setOf = (words) => new Set(words.split(' '))
const ASKS = setOf('a an the my our your her his their this that these it its me us i we you for from of out with without in on to into onto and or but please pls thanks thank then also now just only can could would will do make create design draw turn build give get need want like keep use put have has be is should let lets let\'s i\'d i\'m there here attached below above following using based new another one two some both any no not nothing resume résumé resumé cv curriculum vitae really very more less nice good great business visiting calling biz card cards')
const LOOKS = setOf('red crimson scarlet burgundy maroon wine pink rose magenta purple violet lavender lilac plum blue navy teal turquoise aqua cyan sky royal indigo green olive mint sage emerald forest lime yellow gold golden mustard orange coral peach amber copper bronze brown tan beige cream ivory sand gray grey silver charcoal slate black white dark light bright pale deep soft pastel colorful colourful neon bold thin thick big bigger large larger small smaller tiny simple clean modern minimal minimalist minimalistic plain elegant classic classy fancy playful fun professional sleek beautiful pretty warm cool vintage retro color colors colour colours background text letters lettering font fonts serif sans-serif script handwritten border borders frame line lines photo photos picture pictures image images drawing drawings illustration icon icons logo pattern shape shapes size style side sides front back double-sided two-sided one-sided sided rounded corners square horizontal vertical portrait landscape space centered center standard')
const OPENS = /^(?:(?:and|then|also|please|pls|but) )*(?:make|keep|use|put|in|with|without|no|not|more|less|have|give|i want|i would like|i'd like)(?! \p{L}+ed )(?!\p{L})/iu
const CARD = /(?:business|visiting|calling|biz) cards?(?!\p{L})/iu, LAST = /[\s,;–—-]*(?:(?<!\p{L})(?:a|an|the|my|our|her|his|their|for|from|of|out|with|without|in|on|to|into|and|or|but|is|i|using)[\s,;–—-]*)+$/iu
/** How much of a text, from its start, says nothing but a request. who: a name that may stand behind "for". */
function known(text, who = null) {
  let at = 0, before = ''
  for (;;) {
    const [, gap, word] = /^([\s,.:;!?()"“”–—-]*)([\p{L}\p{M}'’-]+)/u.exec(text.slice(at)) ?? []
    if (!word) break
    if (who && /^(?:for|of|from)$/.test(before) && text.slice(at + gap.length).toLowerCase().startsWith(who.toLowerCase()) && !/^\p{L}/u.test(text.slice(at + gap.length + who.length))) { at += gap.length + who.length; before = ''; continue }
    const said = word.toLowerCase().replace(/’/g, "'")
    // ("business card Rose Brown": a color with a capital, and no "in" before it, is a name)
    if (!ASKS.has(said) && !(LOOKS.has(said) && (!/^\p{Lu}/u.test(word) || /^(?:in|with|and|a|an|the|dark|light)$/.test(before)))) break
    at += gap.length + word.length; before = said
  }
  return at
}
/** A line → { ask: the words a card is asked for with, or null, wishes: what else it says of how the card should look, rest: the line behind the request }. */
export function requestIn(row, who = null) {
  const found = CARD.exec(row), wishesIn = (text) => text.split(/[,.;:!?](?:\s+|$)|\s[–—-]\s/u).map((one) => one.trim()).filter((one) => one && OPENS.test(one) && known(one) === one.length && one.toLowerCase().split(/[^\p{L}\p{M}'’-]+/u).some((word) => LOOKS.has(word)))
  if (found) {
    const front = row.slice(0, found.index), start = Math.max(0, ...[...front.matchAll(/[.:;!?]\s+/gu)].map((one) => one.index + one[0].length)), lead = front.slice(start), long = known(row.slice(found.index), who)
    // ("Designed business cards at Lincoln High" is work they did)
    if (known(lead) === lead.trimEnd().length && (lead.trim() || !start)) {
      const said = row.slice(start, found.index + long), rest = row.slice(found.index + long), end = /^[:.!?]/.exec(rest)?.[0] ?? ''
      return { ask: end ? said + end : said.replace(LAST, ''), wishes: wishesIn(rest.slice(end.length)), rest: rest.slice(end.length) }
    }
  }
  return { ask: null, wishes: known(row) >= row.replace(/[.!?\s]+$/, '').length && wishesIn(row).length ? [row] : wishesIn(row), rest: row }
}

// "make me a resume and a business card": two pages. "here is my resume and a business card is what I need" asks for one
const JOINS = '\\s*(?:and|&|\\+|/|plus)\\s*(?:(?:also|then|an?|my|our|the|some|matching|new) )*', A_CARD = '(?:business|visiting|calling|biz) cards?(?!\\p{L})'
const PAPER_AND_CARD = new RegExp(`${PAPER.source}${JOINS}${A_CARD}|${A_CARD}(?:${JOINS}|[^.!?\\n]{0,30} (?:and|plus|&) (?:also )?an? (?:new )?)${PAPER.source}`, 'iu')
const HANDED_OVER = /(?<!\p{L})(?:here|this|that|these|attached|below|above|from|out of|using|use|with)(?!\p{L})/iu
const asksBoth = (row) => { const found = PAPER_AND_CARD.exec(row), lead = found && row.slice(0, found.index); return Boolean(found) && known(lead) === lead.trimEnd().length && !HANDED_OVER.test(lead) }
/** Whether what is asked in these lines is the resume itself as well as a card: every line of them that asks for a card says so. */
export function wantsBoth(rows, who = null) {
  const asks = rows.map((row) => asksBoth(row) || (requestIn(row, who).ask ? false : null)).filter((one) => one !== null)
  return asks.length > 0 && asks.every(Boolean)
}

/** The words the card is asked for with, off the front or the end: { person: whom they name there, or null, words }. */
export function asked(text) {
  const person = new RegExp(`(?:for|of|from) ${NAMED}(?=['’]s |[,.:\\n]| (?:from|using|out)|$)`, 'u')
  let named = null
  const words = text.split('\n').map((line) => {
    const found = /^.*?(?:business|visiting|calling|biz) cards?(?!\p{L})(?<rest>[^\n]*)$/iu.exec(line)
    if (!found) return line
    const [front = '', ...rest] = found.groups.rest.split(/(?<=[:.])\s+/)
    named ??= person.exec(found.groups.rest)?.[1] ?? null
    // (all of it in one line: the request ends where other words than a request's begin)
    const { ask, rest: behind } = requestIn(line), own = tidy(behind)
    if (front.length > 60) return ask ? own : found.groups.rest
    return ask && A_NAME.test(tidy(own.split(/[.:]/)[0])) && !/(?:for|of|from)\s*$/iu.test(line.slice(0, line.length - behind.length)) ? own : rest.join(' ')
  }).join('\n')
  return { person: named && !ORG.test(named) ? named : null, words }
}
/** The lines in the order they are read: of two columns, each with headings of its own, the left one first; years set at the right margin stay in their line. */
function linesOf(text) {
  const cells = text.split('\n').map((line) => line.trimEnd().split(/\t+| {3,}/)), columns = cells.some(([, ...more]) => more.some((cell) => headOf(tidy(cell)))), left = [], right = []
  for (const [one, ...more] of cells) { left.push(columns ? one : [one, ...more].filter((cell) => cell.trim()).join(', ')); if (columns) right.push(...more) }
  const lines = [...left, ...right].flatMap((line) => line.split(/[|•·]/)).map(tidy).filter(Boolean)
  // (all of it in one line: its commas and full stops part it)
  return lines.length > 3 ? lines : lines.flatMap((line) => line.split(/,\s+(?!\p{Lu}{2}(?: \d{5})?(?:,|$))|(?<=\p{L}{2})\.\s+/u)).map(tidy).filter(Boolean)
}
/** Whose it is, only when the resume shows it: said in the request, by a label or in a sentence, the one the email is called after, or the top line of a person. */
export function whoOf(pieces, { person, words, emails, phone }) {
  // ("Resume of Imani Brooks")
  const said = person ?? new RegExp(`(?:^|\\n) *(?:[Rr]esum[eé]|[Rr]ésumé|RESUME|CV|[Cc]urriculum [Vv]itae|CURRICULUM VITAE|Lebenslauf)(?: (?:of|for|von)| ?[:|–—-]) *${NAMED} *(?=\\n|$)`, 'u').exec(words)?.[1] ?? /(?:^|\n)\s*(?:(?:full )?name|nombre|nom|nome|naam) ?[:：] *([^\n,|]{3,60})/iu.exec(words)?.[1].trim() ?? new RegExp(`(?:^|[\\n.] *)(?:I['’]?m|I am|My name is|Ich bin|Me llamo|Soy|Je suis|Je m['’]appelle) ${NAMED}`, 'u').exec(words)?.[1]
  if (said) return said
  const could = ({ t, head }) => !head && !/\d|@/.test(t) && !PAPER.test(t) && !ORG.test(t) && !JOB.test(t) && t.includes(' ') && t.split(' ').length <= 5
  // (whom they worked for stands beside its years)
  const dated = new Set(pieces.filter(({ t }) => YEARS.test(t)).map(({ line }) => line))
  const boxes = emails.map((one) => plain(one.split('@')[0])), mails = ({ t }) => plain(t).split(/[^\p{L}]+/u).some((word) => word.length > 2 && boxes.some((box) => box.includes(word)))
  const called = [...new Set(pieces.filter((one) => could(one) && !dated.has(one.line) && mails(one)).map(({ t }) => t))]
  // ("Jane Porter" and "Jane Porter Catering": she is the shorter one)
  if (called.length) return called.find((one) => called.every((other) => other.startsWith(one))) ?? null
  const start = pieces.findIndex(({ t }) => !PAPER.test(t)), first = pieces.findIndex(({ head }) => head), top = pieces.slice(start, first < 0 ? start + 6 : Math.max(start, first))
  const [opens, ...next] = top, reached = next.slice(0, 4).some(({ t }) => emails.includes(t) || JOB.test(t) || phone && t.includes(phone))
  // (a second name in the lines above the first heading: whose card it is, nobody can tell)
  return opens && could(opens) && A_NAME.test(opens.t) && reached && !next.some((one) => could(one) && A_NAME.test(one.t)) ? opens.t : null
}
/** The newest job it names, and never a school or whom they work for. */
function jobOf(pieces, who) {
  const from = pieces.findIndex(({ head }) => head === 'work'), end = pieces.findIndex(({ head }, i) => i > from && head && head !== 'work'), part = from < 0 ? [] : pieces.slice(from + 1, end < 0 ? undefined : end)
  const short = ({ t }) => !/\d|@/.test(t) && t !== who && t.length <= 40 && t.split(' ').length <= 5, isJob = (one) => short(one) && JOB.test(one.t)
  let jobs = part.filter(isJob)
  // (a job in another language: the one piece beside a company and its years)
  if (!jobs.length) jobs = part.filter((one) => { const row = part.filter(({ line }) => line === one.line), free = row.filter(({ t }) => !YEARS.test(t) && !ORG.test(t)); return short(one) && free.length === 1 && free[0] === one && row.some(({ t }) => ORG.test(t)) && row.some(({ t }) => YEARS.test(t)) })
  // (nor known by its word, and said twice: under their name and in the list)
  const under = pieces[pieces.findIndex(({ t }) => t === who) + 1]
  if (!jobs.length && who && under && !under.head) jobs = part.filter((one) => short(one) && !ORG.test(one.t) && plain(one.t) === plain(under.t))
  const when = (one) => {
    const at = part.indexOf(one), row = part.filter(({ line }) => line === one.line), after = part.slice(at + 1, at + 5), next = after.findIndex((other) => jobs.includes(other))
    const [, start, until] = [...row, ...(next < 0 ? after : after.slice(0, next)), ...part.slice(Math.max(0, at - 1), at)].map(({ t }) => YEARS.exec(t)).find(Boolean) ?? []
    return !start ? [0, 0] : [!until ? Number(start) : /^\d+$/.test(until) ? Number(until.length === 2 ? start.slice(0, 2) + until : until) : 9999, Number(start)]
  }
  const newest = jobs.map((one) => ({ t: one.t, at: when(one) })).reduce((best, one) => (!best || one.at[0] > best.at[0] || one.at[0] === best.at[0] && one.at[1] > best.at[1] ? one : best), null)?.t ?? null
  // what stands under their name: as good when the newest job says the same with fewer words, or none is named
  const at = pieces.findIndex(({ t }) => t === who), first = pieces.findIndex(({ head }) => head), head = at < 0 ? null : pieces.slice(at + 1, at + 3).find((one, i) => !one.head && isJob(one) && (first < at || at + 1 + i < first))?.t ?? null
  return head && (!newest || plain(head).includes(plain(newest))) ? head : newest ?? (who ? null : pieces.slice(0, Math.max(0, first)).find(isJob)?.t ?? null)
}

/**
 * text → { text: the same request with who, what and how to reach them alone, name: whether it is known who (NO_ONE stands there
 * otherwise), facts, resume: { says, asks }: the sentences for what is not on the card and for a name that is missing }, or null when it
 * is no resume.
 */
export function cardOfResume(text) {
  const { person, words: all } = asked(String(text ?? '').replace(/\r\n?/g, '\n').slice(0, 20000)), every = linesOf(all), kinds = every.map(headOf)
  const heads = kinds.filter(Boolean).length, dated = every.some((row) => YEARS.exec(row)?.[2])
  if (every.length < 5 || !(heads > 1 || (heads || dated) && PAPER.test(text) || heads && dated)) return null
  // (whose phone stands under "References" is not theirs)
  let others = false
  const rows = every.flatMap((t, i) => { if (kinds[i]) others = kinds[i] === 'others'; return others && !kinds[i] ? [] : [{ t, head: kinds[i] }] }), words = rows.map(({ t }) => t).join('\n')
  const pieces = rows.flatMap(({ t: row, head }, line) => row.split(new RegExp(`[,，、]\\s*|:\\s+|(?<!\\d)\\s+[–—-]\\s+|(?<=\\d)\\s+[–—-]\\s+(?!\\d|${NOW})`, 'iu')).map((piece) => ({ t: tidy(piece), line, head }))).filter(({ t }) => t)
  const emails = [...new Set([...words.matchAll(EMAIL)].map(([one]) => one))], calls = words.split('\n').flatMap((row) => [...row.matchAll(PHONE)].map(([one]) => one.trim())).filter((one) => one.replace(/\D/g, '').length >= 7 && !YEARS.test(one))
  const phone = calls[0] ?? null, who = whoOf(pieces, { person, words, emails, phone }), what = jobOf(pieces, who)
  // (two addresses and nobody known: whose is whose, nobody can tell)
  const mine = who && emails.find((one) => plain(who).split(/[^\p{L}]+/u).some((word) => word.length > 2 && plain(one).includes(word))), email = mine ?? (who || emails.length === 1 ? emails[0] ?? null : null)
  const site = SITE.exec(words.replace(EMAIL, ' '))?.[0] ?? null
  // where somebody lives is not put on what they hand out: the town alone, when it stands before the first heading or under "Contact"
  const near = rows.filter((_, i) => { const head = rows.slice(0, i + 1).findLast((row) => row.head)?.head; return !head || head === 'reach' }).map(({ t }) => t)
  const street = near.find((row) => STREET.test(row) && !/^[\d ().+-]+$/.test(row)) ?? null, town = !who ? null : near.map((row) => TOWN.exec(STREET.test(row) ? row.replace(/^[^,]*, */, '') : row)?.[1]).find((one) => one && !ORG.test(one) && !JOB.test(one) && !one.includes(who)) ?? null
  if (!who && !what && !email && !phone) return null
  const on = [who && 'the name', what && 'the job', (email || phone || site) && 'how to reach them'].filter(Boolean)
  const left = [...new Set([...(street ? ['home address'] : []), ...rows.filter(({ head }) => head && head !== 'reach').map(({ t, head }) => (head === 'others' ? 'references' : /^[\p{ASCII}]+$/u.test(t) ? tidy(t).toLowerCase() : `“${tidy(t)}”`))])]
  return {
    text: ['business card', who ? written(who) : NO_ONE, what, phone, email, site, town].filter(Boolean).join('\n'), name: Boolean(who),
    // the same, each where it goes on a card of design/ready
    facts: Object.fromEntries(Object.entries({ who: who && written(who), role: what, phone, email, web: site, address: town }).filter(([, one]) => one)),
    resume: {
      says: `A business card is small, so ${listed(on)} ${on.length > 1 ? 'are' : 'is'} on it. Everything else in the resume is left off${left.length ? `, like the ${listed(left.slice(0, 6))}` : ''}.`,
      asks: who ? null : `I could not tell for sure whose resume it is, so “${NO_ONE}” holds the place. What name goes on the card?`,
    },
  }
}
