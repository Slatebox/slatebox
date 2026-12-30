// The lists people download (web/app/imports/api/common/csv.mjs): what stands in one reads as it was written, in a
// spreadsheet of any country; and every list the server or a page makes is written there.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { csvCell, csvLine, csvOf } from '../web/app/imports/api/common/csv.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

/** A list as a spreadsheet reads it, split at `mark`: quotes hold a value together only where it begins with one. */
function read(text, mark) {
  const rows = [[]]
  let at = 0
  while (at < text.length) {
    let value = ''
    if (text[at] === '"') {
      for (at += 1; at < text.length; at += 1) {
        if (text[at] !== '"') value += text[at]
        else if (text[at + 1] === '"') { value += '"'; at += 1 } else { at += 1; break }
      }
    }
    while (at < text.length && text[at] !== mark && text[at] !== '\r' && text[at] !== '\n') { value += text[at]; at += 1 }
    rows.at(-1).push(value)
    if (text[at] === mark) { at += 1; if (at === text.length) rows.at(-1).push('') } else if (at < text.length) { at += text.startsWith('\r\n', at) ? 2 : 1; if (at < text.length) rows.push([]) }
  }
  return rows
}
const worksOut = (said) => { const value = said.replace(/[\u200b\u2060]/g, ''); return /^[\s"]*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(value) && (/^[\s"]*[=\uff1d]/.test(value) || /[|[]|[\p{L}][\d_.]*\s*\(|'\s*!|#[\p{L}$']/u.test(value)) }

test('what people write every day stands in a list as it was written', () => {
  for (const said of ['Jo-Ann O\'Neil', 'a + b = c', 'see you @ 5', 'Lee; Kim', 'Kim, -2 this year', 'call; +1 555 010 9999', 'office, +1 (555) 010-9999', 'One\n- two\n- three', 'Thanks, - see you!', 'bring; - a cake, #12', 'hi; @kim', '3 - 2', '-5', '-12.5', '-3%', '']) {
    assert.deepEqual(read(csvLine([said, 'Yes', 'next']), ',')[0], [said, 'Yes', 'next'], JSON.stringify(said))
  }
  assert.deepEqual(read(csvLine([-5, 0, -0.5, 1e21, null, undefined, new Date(0), true]), ',')[0], ['-5', '0', '-0.5', '1e+21', '', '', '1970-01-01T00:00:00.000Z', 'true'])
})

test('a value that begins with a sign and is no number stays words, whole, with the mark it always had', () => {
  for (const said of ['+1 555 010 9999', '+15550109999', '+1-555-010-9999', '- bring a cake', '-1+5', '=1+1', '@kim', ' =1+1', '\t=1', '\rnext', '\uff1d1+1', '"=1+1"', '-5 (two)']) {
    const [[value]] = read(csvCell(said), ',')
    assert.equal(value.replaceAll("'", ''), said, JSON.stringify(said)) // nothing of it is lost
    assert.match(value, /^\s?'/, JSON.stringify(said))
  }
})

test('split at commas, semicolons or tabs, no part of a list is a sum', () => {
  const said = ['see you;=1+1', 'a\t=1', 'one\n=1+1', 'x;"=1+1"', 'x; " " -SUM(A1)', 'b;\t=1', 'x;+SUM (A1)', 'x;@SUM(A1)', 'x,-LOG10(5)', "x;-'other'#$a.A1", "x;+'other'!a", 'x;+[other]a!A1', `x;-SUM${' '.repeat(500)}(A1)`, `x;${' '.repeat(500)}=1`, `x;+LOG${'1'.repeat(500)}(A1)`, 'x;+file:///a.ods#a.A1', '=1;=1;=1', '\uff1dSUM(A1)', '  =1', 'x;\u200b=1', '\ufeff=1', 'x;\u00a0\u2060+SUM(A1)', '-SUM(A1)']
  for (const one of said) {
    const list = csvOf([['Name', 'Note', 'At'], [one, 'fine', 1], ['Kim', one, 2], ['Kim', 'fine', one]])
    for (const mark of [',', ';', '\t']) assert.deepEqual(read(list, mark).flat().filter(worksOut), [], `${JSON.stringify(one)} split at ${JSON.stringify(mark)}`)
  }
  // a value that runs on into the next ones, where a comma is a decimal mark
  for (const row of [['x;-2', '1+SUM(A1)'], ['-2', '1+SUM(A1)'], ['x;+1', '5', '1*[a]b!c']]) for (const mark of [';', '\t']) assert.deepEqual(read(csvOf([row]), mark).flat().filter(worksOut), [], JSON.stringify(row))
})

test('a long value is written quickly', () => {
  const long = [';-'.repeat(20000), 'a'.repeat(200000), ' '.repeat(200000) + '=', '"'.repeat(100000), ';'.repeat(100000), 'a1'.repeat(100000), "' ".repeat(100000)], from = performance.now()
  for (const one of long) csvLine([one, one])
  assert.ok(performance.now() - from < 2000, `${Math.round(performance.now() - from)} ms`)
})

// ---- one writer ---------------------------------------------------------------------------------------------------------

const WRITER = 'web/app/imports/api/common/csv.mjs'
/** Files that make a list. Each writes it with csv.mjs, or hands on one that a file named here wrote. */
const LISTS = {
  'web/app/imports/api/common/learn/report.mjs': 'a course\'s learners',
  'web/app/imports/ui/components/projects/CourseLearners.jsx': 'report.mjs',
  'enterprise/common/learn-report.mjs': 'a team\'s learning report',
  'enterprise/client/TeamLearningReport.jsx': 'learn-report.mjs',
  'web/app/server/audit/export.mjs': 'the activity log',
  'web/app/server/audit/meteor.js': 'export.mjs',
  'web/app/imports/ui/pages/admin/ai/audit-diff.mjs': 'changes to the agent\'s settings',
  'web/app/imports/ui/pages/admin/ai/Audit.jsx': 'audit-diff.mjs',
  'enterprise/server/learn/evidence.mjs': 'training evidence',
}
/** Files with the same signs that make no list for a person. */
const NOT_LISTS = {
  'web/app/imports/api/common/mermaid/export.mjs': 'writes a diagram as text',
  'web/app/imports/api/common/suggestion-view.mjs': 'writes style rules for the page',
  'web/app/server/chat-files/kinds.mjs': 'reads files people attach',
  'web/app/server/profile/import-archive.mjs': 'reads an archive a person brings',
  'web/app/server/roster/oneroster-csv.mjs': 'reads a school\'s roster',
}
const SIGNS = [
  [/replace(?:All)?\(\s*(?:\/"\/g|'"'|"\\"")\s*,\s*(['"`])(?:\\?"){2}\1\s*\)/, 'doubles quotes as a list does'],
  [/['"`]text\/(?:csv|tab-separated-values|comma-separated-values)\b/i, 'names the type of a list'],
  [/[\w}%)-]\.(?:csv|tsv)['"`]/i, 'names a list\'s file'],
  [/join\(\s*(['"`])(?:\\t|;)\1\s*\)[\s\S]{0,80}?join\(\s*(['"`])(?:\\r)?\\n\2/, 'joins values and lines'],
  [/join\(\s*(['"`]),\1\s*\)[\s\S]{0,80}?join\(\s*(['"`])(?:\\r)?\\n\2/, 'joins values and lines'],
]
const signsOf = (text) => SIGNS.filter(([sign]) => sign.test(text)).map(([, why]) => why)

test('every list the server or a page makes is written by csv.mjs', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'web/app', 'enterprise', 'packages', 'self-host'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')
    .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !/(^|\/)(?:public|generated|dist|node_modules|test|tests|fixtures)\//.test(file) && !/\.(?:test|spec)\.|(?:^|\/)worker\.cjs$/.test(file) && file !== WRITER)
  assert.ok(files.length > 1000, `${files.length} files`)
  const found = files.map((file) => ({ file, text: readFileSync(new URL(file, new URL('..', import.meta.url)), 'utf8') })).map(({ file, text }) => ({ file, text, signs: signsOf(text) })).filter(({ file, signs }) => signs.length || LISTS[file])
  assert.deepEqual(found.filter(({ file }) => !LISTS[file] && !NOT_LISTS[file]).map(({ file, signs }) => `${file}: ${signs.join(', ')}`), [], 'a list is written with csvOf or csvLine of imports/api/common/csv.mjs; then name it in LISTS')
  for (const file of [...Object.keys(LISTS), ...Object.keys(NOT_LISTS)]) assert.ok(files.includes(file), `${file} is gone: take it out`)
  for (const file of Object.keys(NOT_LISTS)) assert.ok(found.some((one) => one.file === file), `${file} has no such sign any more: take it out`)
  for (const { file, text } of found.filter((one) => LISTS[one.file])) {
    const other = Object.keys(LISTS).find((one) => one.endsWith(`/${LISTS[file]}`))
    assert.match(text, new RegExp(`from ['"][^'"]*${(other ? LISTS[file] : 'common/csv.mjs|/csv.mjs').replaceAll('.', '\\.')}['"]|from ['"][^'"]*/csv\\.mjs['"]`), `${file} takes its lines from ${other ?? WRITER}`)
    assert.doesNotMatch(text, SIGNS[0][0], `${file} doubles quotes itself`)
  }
})

test('the search sees a list written by hand', () => {
  for (const text of ['x.replace(/"/g, \'""\')', "new Blob([rows], { type: 'text/csv' })", "a.download = 'people.csv'", 'a.download = `${name}.tsv`', "rows.map((r) => r.join('\\t')).join('\\n')", "rows.map((r) => r.join(',')).join('\\r\\n')"]) assert.notDeepEqual(signsOf(text), [], text)
})
