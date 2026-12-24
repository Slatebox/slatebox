// The source-wide guard (named us-spelling-guard: scripts/us-spelling.test.mjs is the start conversation's usSpelling).
// US spelling in every sentence the app shows, says, seeds or sends a model (owner rule 2026-11-24:
// American spelling everywhere). A cheap guard: it reads the string literals of the source that holds
// UI words, library and course seeds, prompts and server messages, and fails on a British spelling in
// any literal with a space in it (a sentence). Single-word literals are keys and search synonyms
// ('prioritise' next to 'prioritize' so either finds the board), so they are left alone; comments
// and identifiers are code, not copy.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

// The spellings Slatebox never writes, as whole words (colour, colours, coloured; organise, organised, organisation ...).
export const FORBIDDEN = [
  'colour(s|ed|ing|ful)?', 'behaviours?', 'behavioural', 'favour(s|ed|ite|ites|able)?',
  'honour(s|ed|ing)?', 'neighbour(s|ing|hood)?', 'flavours?', 'humour', 'labour', 'licences?', 'cent(re|res|red|ring)',
  'catalogues?', 'catalogued', 'programmes?', 'grey(s|ed|ish|scale)?', 'judgements?', 'whilst', 'amongst',
  'travell(ed|ing|er|ers)', 'modell(ed|ing)', 'labell(ed|ing)', 'analys(e|ed|es|ing)',
  '(organ|priorit|visual|recogn|summar|minim|maxim|normal|custom|optim|personal|categor|standard|util|apolog|special|author|initial|final|memor|synchron|capital)is(e|ed|es|ing|ation|ations)',
  'realis(e|ed|es|ing)', 'emphasis(e|ed|es|ing)',
]
const WORD = new RegExp(`(?<![A-Za-z0-9_$/-])(?:${FORBIDDEN.join('|')})(?![A-Za-z0-9_$])`, 'gi')

// Words that stay: proper names, quoted legal terms, and words a person may type that Slatebox reads.
export const ALLOW = [
  { file: /learn\/library-courses\/security-awareness/, word: /^Centre$/, why: "the UK's National Cyber Security Centre (a proper name)" },
  { file: /library-decks\/p2-passkeys\.mjs$/, word: /^(Centre|Licence)$/, why: "the deck's attribution: National Cyber Security Centre (UK) and the Open Government Licence v3.0 (proper names)" },
  { file: /learn\/library-courses\/ai-literacy-at-work(\.script)?\.mjs$/, word: /^analyse$/, why: 'a check phrase quoted word for word from the EU AI Act, Annex III ("to analyse and filter job applications"): source re-verification matches the law text' },
  { file: /learn\/library-courses\/badges\.mjs$/, word: /^(Centre|Licence)$/, why: "the badge standards' attribution: NCSC (National Cyber Security Centre) and the Open Government Licence v3.0 (proper names)" },
  { file: /learn\/library-courses\/(catalog-badges|personal-data-at-work(\.script)?)\.mjs$/, word: /^Licence$/, why: "F1's ICO attribution, in the form the ICO asks for: the Open Government Licence v3.0 (a proper name)" },
  { file: /learn\/library-courses\/(catalog-badges|personal-data-at-work(\.script)?)\.mjs$/, word: /^minimisation$/, why: 'the UK GDPR principle "data minimisation", named as the ICO page title it is quoted from' },
  { file: /learn\/library-courses\/(catalog-badges|personal-data-at-work)\.mjs$/, word: /^recognised$/, why: 'the UK statutory lawful basis "recognised legitimate interest" (Data (Use and Access) Act 2025), quoted' },
  { file: /library-decks\/p6-govuk\.mjs$/, word: /^(Licence|Minimise)$/, why: 'the GOV.UK deck\'s attribution, the Open Government Licence v3.0 (a proper name), and the principle title "Minimise environmental impact", quoted as GOV.UK names it' },
  { file: /api\/common\/security\/templates\.mjs$/, word: /^harmonised$/, why: 'the EU Cyber Resilience Act term "harmonised standards", quoted' },
  { file: /chat-intents\/facilitation\.mjs$/, word: /^grey$/, why: 'color words a person may type ("light grey") read as gray' },
  { file: /api\/common\/drawing-words\.mjs$/, word: /^(grey|colourful)$/, why: 'words a person may type for how a picture looks ("draw a grey blobfish"), never shown' },
]

// Where the copy lives (tests, fixtures, generated files and vendored code are not copy).
const SCOPE = ['web/app/imports', 'web/app/server', 'web/app/client', 'enterprise', 'packages/slatebox/src', 'packages/slatebox-mcp/src', 'packages/make-slatebox']
// slate-viewer-html.mjs holds a whole page's source as one string: its words there are code comments.
const SKIP = /(slate-viewer-html\.mjs$|\.test\.|\.spec\.|\/generated\/|\/fixtures\/|\/vendor|node_modules|\/dist\/|\/tests?\/|\.d\.ts$)/

/** The string literals of JavaScript source as [offset, text, isTemplate]: quoted strings and template text, never comments or regular expressions. */
export function literals(src) {
  const out = []
  const stack = []
  let i = 0, prev = ''
  const n = src.length
  while (i < n) {
    const c = src[i]
    if (stack.at(-1) === 'tpl') {
      let j = i
      while (j < n && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) j += src[j] === '\\' ? 2 : 1
      out.push([i, src.slice(i, j), true])
      if (src[j] === '`') { stack.pop(); i = j + 1; prev = 'a' } else { stack.push('expr'); i = j + 2; prev = '(' }
      continue
    }
    if (c === '}' && stack.at(-1) === 'expr') { stack.pop(); i++; continue }
    if (c === '{' && (stack.at(-1) === 'expr' || stack.at(-1) === 'brace')) { stack.push('brace'); i++; prev = '{'; continue }
    if (c === '}' && stack.at(-1) === 'brace') { stack.pop(); i++; prev = '}'; continue }
    if (src.startsWith('//', i)) { const j = src.indexOf('\n', i); i = j < 0 ? n : j; continue }
    if (src.startsWith('/*', i)) { const j = src.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; continue }
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1
      out.push([i + 1, src.slice(i + 1, j)]); i = j + 1; prev = 'a'; continue
    }
    if (c === '`') { stack.push('tpl'); i++; continue }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let j = i + 1, inClass = false
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue }
        if (src[j] === '[') inClass = true
        else if (src[j] === ']') inClass = false
        else if (src[j] === '/' && !inClass) break
        j++
      }
      i = j + 1; prev = 'a'; continue
    }
    if (/[A-Za-z0-9_$]/.test(c)) {
      const m = /[A-Za-z0-9_$]+/y; m.lastIndex = i
      const w = m.exec(src)[0]
      prev = ['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'yield', 'await'].includes(w) ? '(' : 'a'
      i += w.length; continue
    }
    if (!/\s/.test(c)) prev = c
    i++
  }
  return out
}

// Quoted text inside a sentence is someone else's words, kept verbatim: a law's phrase, a page title,
// what a person typed. Double quotes (straight, escaped or curly) and curly single quotes only: a straight
// single quote is an apostrophe as often as a quote ("don't"), so it never opens a quotation.
const QUOTED = /\\?"[^"\n]*?\\?"|\u201c[^\u201d\n]*\u201d|\u2018[^\u2019\n]*\u2019/g

/** The [start, end) spans of `text` that sit inside quotation marks (the marks included). */
export function quotedSpans(text) {
  return [...text.matchAll(QUOTED)].map((m) => [m.index, m.index + m[0].length])
}

/** Every British spelling in a sentence literal of `src`, outside quoted text: [{ line, word, text }]. */
export function britishIn(src, file = '') {
  const found = []
  for (const [at, text, template] of literals(src)) {
    // a template's text sits beside its values, so it is a sentence even as one word
    if (!template && !/\s/.test(text.trim())) continue
    const quoted = quotedSpans(text)
    for (const m of text.matchAll(WORD)) {
      if (quoted.some(([a, b]) => m.index >= a && m.index + m[0].length <= b)) continue
      if (ALLOW.some((a) => a.file.test(file) && a.word.test(m[0]))) continue
      found.push({ line: src.slice(0, at + m.index).split('\n').length, word: m[0], text: text.slice(Math.max(0, m.index - 40), m.index + 40) })
    }
  }
  return found
}

test('the guard reads sentences, not keys, synonyms, identifiers, comments or patterns', () => {
  const src = [
    "const colour = pick('colour')            // a colour in a comment",
    "const words = ['prioritise', 'prioritize']",
    "const re = /\\b(colour|centre)\\b/i",
    "say('Pick a colour for the centre note')",
    'say(`Organise ${n} notes`)',
  ].join('\n')
  assert.deepEqual(britishIn(src).map((f) => [f.line, f.word]), [[4, 'colour'], [4, 'centre'], [5, 'Organise']])
})

test('quoted text in a sentence is kept verbatim; the words around it are still checked', () => {
  const src = [
    `say('The EU AI Act lists systems "to analyse and filter job applications" as high risk')`,
    'say("The ICO calls it \\"data minimisation\\" on its page")',
    "say('NCSC names it \u201cthe National Cyber Security Centre\u201d and \u2018Licence\u2019 stays')",
    `say('You typed "light grey", so we organise it as gray')`,
    "say('Don\\'t colour outside the lines, it\\'s fine')",
    `say('A "colour" quote "never closed colour')`,
  ].join('\n')
  assert.deepEqual(britishIn(src).map((f) => [f.line, f.word]), [[4, 'organise'], [5, 'colour'], [6, 'colour']])
  assert.deepEqual(quotedSpans('a "b c" d \u201ce\u201d'), [[2, 7], [10, 13]])
})

test('every sentence the app shows, seeds or sends uses US spelling', () => {
  const files = execFileSync('git', ['ls-files', '--', ...SCOPE], { cwd: root, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(m?js|jsx|cjs|ts|tsx)$/.test(f) && !SKIP.test(f))
  assert.ok(files.length > 500, 'the scope still holds the app source')
  const problems = files.flatMap((file) => britishIn(readFileSync(root + file, 'utf8'), file).map((f) => `${file}:${f.line} "${f.word}" in …${f.text}…`))
  assert.deepEqual(problems, [], 'US spelling (color, center, license, behavior, prioritize, gray ...); a proper name or quoted legal term goes in ALLOW')
})

// Copy rule (owner 2026-11-24): "agent", not "AI", in what people read. The token permissions are shown word for word
// in Profile → Developer and on the consent page an MCP app sends a person to (wave-3 walk 2026-12-11 found
// "my own AI connections" and "this server's AI control" there). Scope ids (ai:settings) are keys, not copy.
test('token permission labels and explanations say agent, not AI', async () => {
  const { tokenPermissions } = await import('../web/app/imports/api/common/token-permissions.mjs')
  assert.ok(tokenPermissions.some(({ scope }) => scope.startsWith('ai:')), 'the agent-model scopes are still listed')
  const problems = tokenPermissions.flatMap(({ scope, label, explain }) =>
    [['label', label], ['explain', explain]].filter(([, text]) => /\bAI\b/.test(text)).map(([field, text]) => `${scope} ${field}: ${text}`))
  assert.deepEqual(problems, [], 'say "agent" (or "model") in permission words, never "AI"')
  for (const { label, explain } of tokenPermissions) assert.deepEqual(britishIn(`x('${label.replace(/'/g, "\\'")}', '${explain.replace(/'/g, "\\'")}')`), [])
})
