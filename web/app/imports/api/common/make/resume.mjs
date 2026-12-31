// A whole resume, pasted as people keep it, into the parts of a resume page (families.mjs, `resume`): their jobs newest first with
// their own years and words, their schools, their skills. Every line of it stands in a part or is given back in `left`; nothing is
// made up, and a line that is not plainly one thing stands as they wrote it. By rule, no agent. Pure.
import { EMAIL, JOB, NOW, ORG, PAPER, PHONE, SITE, STREET, TOWN, YEARS, asked, headOf, tidy, whoOf } from './resume-card.mjs'

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|januar|februar|m[äa]rz|mai|juni|juli|oktober|dezember|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|janvier|f[ée]vrier|mars|avril|juin|juillet|ao[ûu]t|septembre|octobre|d[ée]cembre|spring|summer|summers|fall|autumn|winter)\\.?'
const DAY = `(?:(?:${MONTH} |(?<=(?:^|[,|(–—-])\\s*)${MONTH}, |\\d{1,2}\\/|\\d{1,2}\\.)?(?:19|20)\\d\\d)`
/** When, as they wrote it: "March 2019 – Present", "2012-2017", "06/2014 to 02/2019", "Summer 2023". */
const WHEN = new RegExp(`(?<![\\p{L}\\d/.])\\(?(?:(?:since|seit|desde|depuis|expected|graduated|class of) )?${DAY}(?: ?(?:-|–|—|to|until|till|bis|a|à|al|tot|and|&) ?(?:${NOW}|${DAY}|\\d\\d(?!\\d)))?\\)?(?![\\p{L}\\d])`, 'iu')
const BULLET = /^\s*(?:[•·▪◦●○■*‣⁃–—-]|\d{1,2}[.)])\s+/u
const DEGREE = /(?<!\p{L})(?:b\.?[as]c?|m\.?[as]c?|ph\.?d|j\.?d|m\.?d|mba|bsn|msn|meng|beng|ged|nvq|aas|bachelor\p{L}*|master\p{L}*|doctor\p{L}*|associate\p{L}*|diploma|degree|certificate|certification|abitur|licen\p{L}+|bachillerato|grado|t[ií]tulo|major|minor|honou?rs|apprenticeship|training|program(?:me)?|course|coursework|laurea|baccalaur\p{L}+)(?!\p{L})/iu
const SPEAKS = /^(?:languages?|sprachen|idiomas|langues|lingue|talen|语言|언어)$/iu
const ABOUT = /summary|profile|profil|perfil|profilo|objective|about/iu
const SKILL = /skill|kenntnisse|habilidades|aptitudes|comp[ée]ten|vaardigheden|スキル|技能/iu
// a part's own name goes with its lines where the page has no such part: "Volunteer: food bank, Saturdays"
const NAMED = (head) => head.replace(/[:：]\s*$/, '').replace(/^\p{Lu}[\p{Lu} ]+$/u, (all) => `${all[0]}${all.slice(1).toLowerCase()}`)

// whose language it is, by the headings
const TONGUES = { de: /erfahrung|ausbildung|werdegang|kenntnisse|sprachen|berufspraxis/iu, pt: /experiência|formação|educação|competências/iu, es: /experiencia|formación|educación|idiomas|estudios|habilidades/iu, fr: /expérience|formation|compétences|langues|parcours|études/iu, en: /experience|education|employment|work|school|skills/iu }

/** Their lines: a bullet marked as one; two columns, each with headings of its own, one after the other. */
function linesOf(text) {
  const cells = text.split('\n').map((line) => line.trimEnd().split(/(?<=\S)(?:\t+| {3,})/)), columns = cells.some(([, ...more]) => more.some((cell) => headOf(tidy(cell))))
  const order = columns ? [...cells.map(([one]) => [one]), ...cells.flatMap(([, ...more]) => more.map((cell) => [cell]))] : cells
  return order.map((row) => ({ bullet: BULLET.test(row[0]), parts: row.flatMap((cell) => cell.replace(BULLET, '').split(/\s*\|\s*|\s+[•·]\s+/)).map(tidy).filter(Boolean) })).filter(({ parts }) => parts.length).map((line) => ({ ...line, t: line.parts.join(' | ') }))
}
// a school or a company by a word of its own, and not by "of", "in" or "and" alone
const FIRM = new RegExp(ORG.source.replace('|of|and|und|the|with|for|at|in|my|this|here|is|by)', ')'), 'iu')
// "Roofer", "Laborer": what somebody is, by how the word ends
const DOES = /^(?:\p{L}+ ){0,3}\p{L}{2,}(?:er|or|ist|ian|ant|man|woman|erin|euse|ero|era)$/u
const words = (text) => text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.+#-]*/gu) ?? []
const yearsOf = (when) => { const [, from, until] = YEARS.exec((when ?? '').replace(new RegExp(MONTH, 'giu'), ' ').replace(/\d{1,2}[/.](?=(?:19|20)\d\d)/g, '').replace(/\s+/g, ' ')) ?? []; return !from ? null : [!until ? Number(from) : /^\d+$/.test(until) ? Number(until.length === 2 ? from.slice(0, 2) + until : until) : 9999, Number(from)] }
/** A line that says what somebody did, and no name of a job, a company or a place. */
const isDuty = ({ bullet, t }) => bullet || /[.!]$/.test(t) && words(t).length > 4 || words(t).length > 3 && !new RegExp(WHEN).test(t) && words(t).slice(1).filter((word) => /^\p{Ll}/u.test(word)).length > words(t).length / 2 && !/[|]/.test(t)
/** A heading line of an entry in its pieces, without its date: "Store Manager, Green Leaf Market (Austin, TX)". */
const piecesOf = (parts) => parts.flatMap((part) => part.split(/\s+[–—-]\s+|\s+@\s+|,\s+(?!(?:\p{Lu}{2}(?=$|,|\s+\d)|(?:Inc|LLC|Ltd|LLP|Co)\.?(?=$|,|\s)))|(?<=\p{L}{2}):\s+/u)).map(tidy).filter(Boolean)

/** The entries of a part, each with its one date: [{ heads: [pieces of its lines], when, did: [lines] }]. */
function entriesOf(lines) {
  const out = []
  let now = null
  const begin = () => { now = { heads: [], when: null, did: [], closed: false }; out.push(now) }
  // ("Welding Certificate, Harbor College" over "2019", again and again: a line with a date alone under it begins an entry of its own)
  const dated = (line) => Boolean(line && WHEN.test(line.t) && !tidy(line.t.replace(WHEN, ' ').replace(/[()|,\s–—-]/g, '')))
  for (const [k, line] of lines.entries()) {
    if (isDuty(line) && (now || line.bullet)) { if (!now) begin(); now.did.push(line.t); now.closed = true; continue }
    const when = WHEN.exec(line.t)?.[0] ?? null, rest = when ? line.parts.map((part) => tidy(part.replace(when, ' ').replace(/\(\s*\)/g, ' '))).filter(Boolean) : line.parts
    const lead = when && !rest.length
    // a date of its own belongs to the lines above it, or begins the next when those have one (where they worked, when, and then as what: one entry)
    if (!now || now.closed || when && now.when || !when && now.when && (now.heads.length > (now.led ? 1 : 0)) && !(now.lone && now.heads.length === 1 && (!JOB.test(line.t) || !JOB.test(now.heads[0].join(' '))) && !dated(lines[k + 1]))) begin()
    if (when) { now.when = when.replace(/^\(|\)$/g, ''); now.led = !now.heads.length && lead; now.lone = lead }
    if (rest.length) now.heads.push(rest)
  }
  return out
}
/** What they were, where, from an entry's own lines: a title only when it is plainly one. */
function jobsOf(entries) {
  const rows = entries.map(({ heads, when, did }) => ({ pieces: heads.flatMap(piecesOf).flatMap((one) => { const [, what, where] = /^(.+?) (?:at|bei|chez|en) (\p{Lu}.*)$/u.exec(one) ?? []; return what && (JOB.test(what) || DOES.test(what)) ? [what, where] : [one] }), when, did })), firm = (one) => FIRM.test(one) && !JOB.test(one)
  const sure = ({ pieces }) => { const known = pieces.findIndex((one) => JOB.test(one) && !firm(one)), one = pieces.filter((piece) => !firm(piece)); return known >= 0 ? known : pieces.length === 1 && !firm(pieces[0]) ? 0 : pieces.length > 1 && one.length === 1 ? pieces.indexOf(one[0]) : pieces.filter((piece) => DOES.test(piece) && !firm(piece)).length === 1 ? pieces.findIndex((piece) => DOES.test(piece) && !firm(piece)) : -1 }
  // (all the others have it in the same place: so has this one)
  const at = rows.map(sure), places = [...new Set(at.filter((n, i) => n >= 0 && rows[i].pieces.length > 1))]
  return rows.map(({ pieces, when, did }, i) => {
    const n = at[i] >= 0 ? at[i] : places.length === 1 && places[0] < pieces.length ? places[0] : -1, own = { when, did: did.map((text) => ({ text })) }
    return n < 0 ? { title: pieces.join(', ') || null, at: null, ...own } : { title: pieces[n], at: pieces.filter((_, k) => k !== n).join(', ') || null, ...own }
  })
}
function schoolOf({ heads, when, did }) {
  const pieces = heads.flatMap(piecesOf), plain = pieces.filter((one) => !DEGREE.test(one)), known = pieces.filter((one) => FIRM.test(one) && !/^(?:b\.?[as]|m\.?[as]|bachelor|master|(?:high school )?diploma|certificate|training)(?!\p{L})/iu.test(one)).flatMap((one) => { const next = pieces[pieces.indexOf(one) + 1]; return next && TOWN.test(next) ? [one, next] : [one] })
  // ("Georgia Tech, BS Computer Science": beside a degree, the one other name is where)
  const at = known.length ? known : pieces.length > 1 && plain.length === 1 ? plain : [], what = [...pieces.filter((one) => !at.includes(one)), ...did]
  // (nothing there is plainly a school: as they wrote it)
  return at.length ? { what: what.join(', ') || null, at: at.join(', '), when } : { what: [...pieces, ...did].join(', ') || null, at: null, when }
}
const newestFirst = (list) => { const at = list.map(({ when }) => yearsOf(when)); return at.some((one) => !one) ? list : list.map((one, i) => ({ one, at: at[i], i })).sort((a, b) => b.at[0] - a.at[0] || b.at[1] - a.at[1] || a.i - b.i).map(({ one }) => one) }
const listOf = (lines) => lines.flatMap(({ parts }) => parts.flatMap((part) => (/^[^,;]{2,30}:\s/u.test(part) ? [part] : part.split(/[,;，、]\s*(?![^()]*\))/u)))).map((one) => tidy(one).replace(/\.$/, '')).filter(Boolean).map((text) => ({ text }))

/** text → { content, left: [what stands in no part, as they wrote it] } or null when it is no resume. */
export function resumeOf(text) {
  const { person, words: all } = asked(String(text ?? '').replace(/\r\n?/g, '\n').slice(0, 20000).replace(/^[^\n]{0,120}(?<!\p{L})(?:r[eé]sum[eé]|cv)(?!\p{L})[^\n]{0,60}:?[ \t]*(?=\n)/iu, (line) => (/(?<!\p{L})(?:make|create|need|want|write|build|turn|design|here|this)(?!\p{L})/iu.test(line) ? '' : line)))
  const lines = linesOf(all), parts = [{ head: null, name: '', lines: [] }]
  for (const line of lines) {
    const head = line.bullet ? null : headOf(line.t), [, label, own] = /^([\p{L} ]{4,28}):\s+(\S.*)$/u.exec(line.t) ?? []
    if (head) parts.push({ head, name: line.t, lines: [] })
    // ("Languages: Spanish, French" in one line)
    else if (label && !line.bullet && headOf(label) && headOf(label) !== 'reach' && headOf(label) !== 'work') { const on = parts.at(-1); parts.push({ head: headOf(label), name: label, lines: [{ bullet: false, parts: [tidy(own)], t: tidy(own) }] }, { ...on, lines: [], name: on.name }) }
    else parts.at(-1).lines.push(line)
  }
  if (lines.length < 4 || !parts.some(({ head, lines: own }) => ['work', 'school'].includes(head) && own.length)) return null
  // ---- who they are, and how to reach them: from the lines above the first heading, under "Contact", and at the very end
  const emails = [...new Set([...all.matchAll(EMAIL)].map(([one]) => one))], tops = parts.filter(({ head }) => !head || head === 'reach').flatMap(({ lines: own }) => own)
  const pieces = parts.flatMap(({ head, lines: own }, n) => own.flatMap((line, k) => line.parts.flatMap((part) => part.split(/,\s+/)).map((t) => ({ t: tidy(t), line: n * 1000 + k, head: null, of: head })))), flat = parts.flatMap(({ head, name, lines: own }, n) => [...(head ? [{ t: name, line: n * 1000 + 999, head }] : []), ...pieces.filter(({ line }) => Math.floor(line / 1000) === n)])
  const mine = tops.map(({ t }) => t).join('\n'), phone = [...mine.matchAll(PHONE)].map(([one]) => one.trim()).find((one) => one.replace(/\D/g, '').length >= 7) ?? null
  const name = whoOf(flat, { person, words: all, emails, phone }), content = { jobs: [], school: [], skills: [], languages: [], more: [] }, left = []
  if (name) content.name = name
  // a line the name closes: it, and what stands around it, is the end of the resume and no part of what is above it
  for (const part of parts.filter(({ head }) => head && head !== 'others')) { const at = part.lines.findIndex(({ t }) => name && tidy(t.split(/[|,]/)[0]) === name); if (at >= 0) tops.push(...part.lines.splice(at)) }
  for (const part of parts.filter(({ head }) => head && head !== 'reach' && head !== 'others')) for (const line of [...part.lines]) if (line.parts.length && tidy(line.t.replace(WHEN, '')) && !tidy(line.t.replace(EMAIL, '').replace(PHONE, '').replace(/^(?:phone|tel|mobile|cell|e-?mail)\s*:?/iu, '').replace(/[|,;]/g, ''))) { part.lines.splice(part.lines.indexOf(line), 1); tops.push(line) }
  const about = []
  for (const line of tops) {
    let rest = line.t
    const take = (key, pattern) => { const found = pattern.exec(rest)?.[0]; pattern.lastIndex = 0; if (!found) return; if (!content[key]) content[key] = found.trim(); else content.more.push({ text: found.trim() }); rest = rest.replace(found, ' ') }
    if (name) rest = rest.replace(name, ' ')
    for (let k = 0; k < 3; k += 1) take('email', new RegExp(EMAIL.source, 'u'))
    for (let k = 0; k < 3; k += 1) if (!STREET.test(tidy(rest))) take('phone', new RegExp(PHONE.source, 'u'))
    take('link', SITE)
    rest = rest.replace(/(?:^|(?<=[|,]))\s*(?:(?:phone|tel(?:ephone)?|mobile|cell|e-?mail|website|web|site|address|location|name|linkedin)\s*(?:[:.]\s*|(?=$|[|,(+\d])))/giu, ' ')
    for (const one of rest.split('|').map((part) => tidy(part.replace(/^(?:\s*,)+|(?:,\s*)+$/g, ''))).filter((part) => /[\p{L}\p{N}]/u.test(part))) {
      if (PAPER.test(one) && words(one).length < 4) continue
      if (!content.place && (TOWN.test(one) || STREET.test(one))) content.place = one
      else if (content.place && !content.more.length && TOWN.test(one) && STREET.test(content.place)) content.place += `, ${one}`
      else if (!content.role && JOB.test(one) && words(one).length < 7 && !/[.!]$/.test(one)) content.role = one
      else if (words(one).length > 5) about.push(one)
      else if (!content.role && name && tops.indexOf(line) < 3 && !/\d/.test(one) && !ORG.test(one)) content.role = one
      else content.more.push({ text: one })
    }
  }
  for (const { head, name: said, lines: own } of parts) {
    if (!own.length || !head || head === 'reach') continue
    const label = NAMED(said)
    if (head === 'work') content.jobs.push(...jobsOf(entriesOf(own)))
    else if (head === 'school') content.school.push(...entriesOf(own.map((line) => ({ ...line, bullet: false }))).map(schoolOf))
    else if (SPEAKS.test(label)) content.languages.push(...listOf(own))
    else if (SKILL.test(label)) content.skills.push(...listOf(own))
    else if (ABOUT.test(label)) about.push(...own.map(({ t }) => t))
    else content.more.push(...own.map(({ t }, i) => ({ text: i ? t : `${label}: ${t}` })))
  }
  // under the headings they gave them, when one of ours would stand there
  const heads = parts.filter(({ head, lines: own }) => head && own.length), named = (fits) => { const [one, two] = heads.filter(fits).map(({ name: said }) => NAMED(said)); return one && !two && one.length < 19 ? one : null }
  const headings = { jobs: named(({ head }) => head === 'work'), school: named(({ head }) => head === 'school'), about: named(({ head, name: said }) => head === 'rest' && ABOUT.test(said)), skills: named(({ head, name: said }) => head === 'rest' && SKILL.test(said) && !SPEAKS.test(NAMED(said))), languages: named(({ name: said }) => SPEAKS.test(NAMED(said))) }
  content.headings = Object.fromEntries(Object.entries(headings).filter(([, said]) => said))
  const titles = parts.map(({ name: said }) => said).join('\n').normalize('NFC'), lang = Object.keys(TONGUES).find((id) => TONGUES[id].test(titles)) ?? null
  content.jobs = newestFirst(content.jobs); content.school = newestFirst(content.school)
  if (about.length) content.about = about.join(' ')
  // every word of theirs is accounted for: a line with one that stands nowhere is given back whole
  const on = new Set(words(JSON.stringify(content).toLowerCase().replace(/\\n|"/g, ' ')))
  for (const { t: line } of lines) { const [, label] = /^([\p{L} ]{4,28}):\s/u.exec(line) ?? [], t = tidy(line.replace(PAPER, (said, at) => (at ? said : '')).replace(/^\s*(?:of|for|von)(?!\p{L})/u, '').slice(0)).replace(label && headOf(label) ? `${label}:` : '\0', ''); if (!headOf(t) && !(PAPER.test(t) && words(t).length < 4) && words(t.replace(/^(?:phone|tel|telephone|mobile|cell|e-?mail|website|web|address|location|name)\s*:/iu, '').toLowerCase()).some((word) => !on.has(word) && ![...on].some((one) => one.replace(/[.]$/, '') === word.replace(/[.]$/, '')))) left.push(line) }
  return { content, left, lang }
}
