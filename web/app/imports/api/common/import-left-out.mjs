// What an import or a move to Slatebox Cloud left out, for the person who made it: which slate, item or presentation (by its
// name), why in a plain sentence, and what to do. The codes (hash_mismatch) stay in the report file, for us. Whatever was left
// out, neither page calls the import a success; only what never moves by design (NEVER_COMES) counts as nothing left out.
import { LEFT_OUT } from './left-out.mjs'
import { RULES_BACK_ON } from './team-move-words.mjs'

export const REPORT_TO = 'info@slatebox.com'
const NEVER_COMES = new Set(['events', 'tokens', 'sharedLinks'])
const EXPORT = 'left_out_by_export:'

// [one, many, without a name]: these are listed one by one
const NAMED = {
  slates: ['slate', 'slates', 'Untitled slate'],
  presentations: ['presentation', 'presentations', 'Untitled presentation'],
  library: ['library item', 'library items', 'Untitled library item'],
  members: ['person', 'people', 'Person without a name'],
  files: ['file', 'files', 'File without a name'],
}
// and these only counted: they belong to something with a name, or have none to say
const COUNTED = {
  quizAnswers: ["quiz's answers", "quizzes' answers"],
  results: ['quiz score', 'quiz scores'],
  versions: ['saved version', 'saved versions'],
  comments: ['comment', 'comments'],
  heldWords: ["presentation's kept lines", "presentations' kept lines"],
  presentationChats: ['presentation conversation', 'presentation conversations'],
  links: ['sharing setting', 'sharing settings'],
  settings: ['team setting', 'team settings'],
  ai: ['agent connection', 'agent connections'],
}
const OTHER = ['other item', 'other items']

const DAMAGED = "It didn't arrive whole, so it wasn't imported."
const UNREAD = "It holds something this server can't read, so it wasn't imported."
const WHY = {
  hash_mismatch: DAMAGED,
  invalid_board: "It has a board this server can't read, so it wasn't imported.",
  drawing_unreadable: "It has a drawing this server can't read, so it wasn't imported.",
  too_large: "It is too large, so it wasn't imported.",
  slate_missing: "Its slate wasn't imported, so it wasn't either.",
  too_many: 'The file has more people than this server takes at once.',
  role_refused: "The file gives this person a role that can't come from a file.",
  carries_secrets: "The file holds this person's sign-in details, which are never taken.",
  not_supported: "This server doesn't take library items.",
  server_busy: 'This server was too busy to read it.',
  not_allowed_kind: "It isn't a kind of file that can be imported.",
  missing: 'The server it came from no longer had it.',
  not_open: "You can't open it on this server now, so it wasn't sent.",
  another_team: 'Another team there owns it, so it stays on the server it came from.',
}

// gone there already, or not that team's: nothing to do about it here, and not in the team any more
const NOT_THERE = new Set(['missing', 'another_team'])

const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`
const joined = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)
const codeOf = (reason) => String(reason ?? '').replace(EXPORT, '')

/** The name a person reads for a row of report.skipped. A report from before names were kept says so, not "Untitled". */
function nameOf({ section, id, name }) {
  const [one, , none] = NAMED[section]
  if (typeof name === 'string') return name.trim() || none
  if (section === 'files' && typeof id === 'string' && id) return id.split(/[?#]/)[0].split('/').filter(Boolean).pop() || none
  return `One ${one} (the report has no name for it)`
}

/**
 * What was left out, or null when everything came.
 * report: an import's report, or a move's check (service.mjs verify): { sections, skipped, warnings }. A section there may also
 * say how many were sent, so one that arrived in neither count is told too.
 * → { words: '2 slates and 1 presentation', one, named: [{ key, name, why }], more, also: '3 comments', still, again, warnings }
 *   words: '' when only warnings are left. one: words is about a single thing. more: how many of them the report doesn't list.
 *   still: which of it is still in the team it came from: 'all', 'rest' (not a file that was gone there already) or 'none'.
 *   again: whether another try could bring some of it.
 */
export function importLeftOut(report) {
  const rows = (Array.isArray(report?.skipped) ? report.skipped : []).filter((row) => row && !NEVER_COMES.has(row.section) && !(row.section === 'results' && row.reason === 'update_command'))
  const amount = {}
  for (const { section } of rows) amount[section] = (amount[section] || 0) + 1
  for (const [section, count] of Object.entries(report?.sections || {})) {
    if (NEVER_COMES.has(section)) continue
    const skipped = count?.skipped || 0
    const lost = Number.isInteger(count?.sent) && Number.isInteger(count?.arrived) ? Math.max(0, count.sent - count.arrived - skipped) : 0
    amount[section] = Math.max(amount[section] || 0, skipped + lost)
  }
  if (report?.ai?.skipped?.length) amount.ai = (amount.ai || 0) + report.ai.skipped.length
  const said = (names) => Object.keys(names).filter((section) => amount[section]).map((section) => plural(amount[section], names[section]))
  const total = (sections) => sections.reduce((sum, section) => sum + (amount[section] || 0), 0)
  const others = total(Object.keys(amount).filter((section) => !NAMED[section] && !COUNTED[section]))
  const main = said(NAMED)
  const also = [...said(COUNTED), ...(others ? [plural(others, OTHER)] : [])]
  const warnings = (Array.isArray(report?.warnings) ? report.warnings : []).filter((line) => typeof line === 'string')
    .map((line) => (line === LEFT_OUT && (main.length || also.length) ? "Some pictures or drawings in what came couldn't be kept." : line))
  if (!main.length && !also.length && !warnings.length) return null
  const listed = Object.keys(NAMED).flatMap((section) => rows.filter((row) => row.section === section))
  const gone = listed.filter((row) => NOT_THERE.has(codeOf(row.reason))).length
  const all = total(Object.keys(amount))
  return {
    words: joined(main.length ? main : also),
    one: (main.length ? total(Object.keys(NAMED)) : all) === 1,
    named: listed.map((row, at) => ({ key: `${row.section}|${row.id ?? ''}|${at}`, name: nameOf(row), why: WHY[codeOf(row.reason)] || UNREAD })),
    more: total(Object.keys(NAMED)) - listed.length,
    also: main.length ? joined(also) : '',
    still: all === gone ? 'none' : gone ? 'rest' : 'all',
    again: all > gone,
    warnings,
  }
}

// (scores an older slatebox command left out are no count: resultsMoved says it in a sentence of its own, team-move-words.mjs)

/** The slates and library items of an import's report that came with rules switched off, a quiz without its answers, or without their link. */
export const unfinished = (report) => [[report?.slates, ''], [report?.library, NAMED.library[2]]].flatMap(([rows, none]) => (Array.isArray(rows) ? rows : []).map((row) => ({ ...row, none }))).filter((row) => row?.rulesSwitchedOff || row?.quizzesWithoutAnswers || row?.linkClosed)
  .map((row) => ({ name: row.name || row.title || row.none, ...(row.rulesSwitchedOff && { rulesSwitchedOff: row.rulesSwitchedOff }), ...(row.quizzesWithoutAnswers && { quizzesWithoutAnswers: row.quizzesWithoutAnswers }), ...(row.linkClosed && { linkClosed: true }) }))

/**
 * What came and still needs somebody, or null: quizzes without their answers (report.quizAnswers says why) and board rules, which
 * arrive switched off. Links with a key from a Share window: a file never holds one, so they still open the old server. And slates
 * that arrived private because no file can hold their link's password or end date (import-core closeLinks).
 * report: an import's report, or a move's check with its `unfinished` rows; where: the server it came to.
 * → { quizzes, rules, links?, closed? }, each null or { line: said first, names: where, todo }
 */
export function toFinish(report, where = 'here') {
  const { quizzesWithoutAnswers: quizzes = 0, rulesSwitchedOff: rules = 0 } = report || {}
  const keyed = report?.links?.withKey || 0
  const closed = report?.links?.closed || 0
  if (!quizzes && !rules && !keyed && !closed) return null
  const rows = Array.isArray(report.unfinished) ? report.unfinished : unfinished(report)
  const on = (field) => rows.filter((row) => row[field]).map((row) => `${row.name || 'Untitled slate'}${row[field] > 1 ? ` (${row[field]})` : ''}`)
  const one = quizzes === 1
  return {
    quizzes: quizzes ? {
      line: `${plural(quizzes, ['quiz', 'quizzes'])} came without ${one ? 'its' : 'their'} answers, so ${one ? "it can't" : "they can't"} check what people answer yet`,
      names: on('quizzesWithoutAnswers'),
      todo: report.quizAnswers === 'needs_passphrase'
        ? `The file has no passphrase, so the answers stayed in the team ${one ? 'it' : 'they'} came from. To bring them, export that team again with a passphrase, discard this import and import the new file.`
        : report.quizAnswers
          ? `The team ${one ? 'it' : 'they'} came from had no answer for some questions, or one that didn't fit its question. Ask an agent connected here to set them, and type "${RULES_BACK_ON}" to Slatebox on the slate. The agent needs someone who can edit it.`
          : `The answers are still in the team ${one ? 'it' : 'they'} came from. Ask an agent connected to that server for them, have it set them on the new slate, and type "${RULES_BACK_ON}" to Slatebox there. The agent needs someone who can edit both slates.`,
    } : null,
    rules: rules ? {
      line: `${plural(rules, ['board rule is', 'board rules are'])} switched off ${where}`,
      names: on('rulesSwitchedOff'),
      todo: `To turn a board's rules on, open its slate and type "${RULES_BACK_ON}" to Slatebox.`,
    } : null,
    ...(keyed && {
      links: {
        line: `${plural(keyed, ['link', 'links'])} with a key still ${keyed === 1 ? 'opens' : 'open'} the old server`,
        names: [],
        todo: `Copy ${keyed === 1 ? 'it' : 'them'} again from the slate's Share window ${where}.`,
      },
    }),
    ...(closed && {
      closed: {
        line: `${plural(closed, ['slate is', 'slates are'])} private ${where}, and ${closed === 1 ? 'its link was' : 'their links were'} not moved`,
        names: on('linkClosed'),
        todo: `${closed === 1 ? 'The link' : 'Each link'} had a password or an end date, or was turned off. Make it again in the slate's Share window ${where}, with its password or end date.`,
      },
    }),
  }
}

/** The sentence said first: '2 slates were skipped.' how: ['was skipped', 'were skipped']. */
export const leftOutLine = (left, how) => (left.words ? `${left.words} ${left.one ? how[0] : how[1]}.` : left.warnings[0])
