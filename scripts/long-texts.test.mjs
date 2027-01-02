// Texts, files and addresses of any length are read in about the time their length says. The texts are made up from a seed
// (generated-texts.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { boardInMessage, forTheSlate } from '../web/app/imports/api/common/board-pick.mjs'
import { headingOf, upTo, withoutLinks } from '../web/app/imports/api/common/mermaid/text-scan.mjs'
import { withoutExpressions } from '../enterprise/recipes/github-infrastructure/extract.mjs'
import { parseChallenge } from '../enterprise/server/oauth.mjs'
import { longTexts, mixed, numbers } from './generated-texts.mjs'

const LONG = 128 * 1024
const MERMAID = 99_000
const TIME_MS = 1500
const context = vm.createContext({})
const script = new vm.Script('read(text)')
/** Whether read(text) ends within the time (a busy machine gets a second try). */
function inTime(read, text) {
  for (const _try of [1, 2]) {
    context.read = (value) => { try { read(value) } catch { /* refused: read all the same */ } }
    context.text = text
    const t = performance.now()
    try { script.runInContext(context, { timeout: TIME_MS }) } catch (error) { if (error.code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error }
    if (performance.now() - t < TIME_MS) return true
  }
  return false
}

const SHARED = '../web/app/imports/api/common/'
const SERVER = '../web/app/server/'
const PAID = '../enterprise/'
const file = (kind) => SHARED + `architecture/extract/${kind}.mjs`
const workflow = (text) => `jobs:\n  a:\n    steps:\n      - run: |\n          ${text.replace(/\s+/g, ' ')}\n`
const extract = (path) => (m, text) => m.extract(path, text)
const mermaid = (m, text) => m.parseMermaid(text)
const chart = (name, start) => [name, SHARED + 'mermaid/parse.mjs', mermaid, start, MERMAID]
const rowsOf = (text) => Array.from({ length: 40 }, (_, i) => ({ options: { id: `n${i}`, text: `Order\n${text.slice(i * 10_000, (i + 1) * 10_000).replace(/\n/g, ' ')}`, xPos: i * 100, yPos: 0, width: 90, height: 90 } }))
const imported = (format) => (m, text) => m.readDiagram(format, Buffer.from(text))
const noteOf = (text) => ({ options: {}, nodes: [{ options: { id: 'a', text, xPos: 0, yPos: 0, width: 9, height: 9 } }] })

// group: [name, module, (module, text) => read it, what the text begins with, its length], …
const GROUPS = {
  'a repository\'s files': [
    ['go', file('go'), extract('a.go'), 'package a\nimport "b"\n'],
    ['java', file('java'), extract('A.java'), 'package a;\nimport b.C;\n'],
    ['js', file('js'), extract('a.js'), 'import a from "b"\n'],
    ['proto', file('proto'), extract('a.proto'), 'service A {\n'],
    ['python', file('python'), extract('a.py'), 'from a import b\n'],
    ['ruby', file('ruby'), extract('a.rb'), 'require "a"\n'],
    ['rust', file('rust'), extract('a.rs'), 'use a::b;\n'],
    ['terraform', file('terraform'), extract('a.tf'), 'module "a" {\n'],
    ['graphql', file('graphql'), extract('a.graphql'), 'type Query {\n'],
    ['a flask app', file('routes'), extract('a.py'), '@app.route("/a")\n'],
    ['rails routes', file('routes'), extract('config/routes.rb'), 'get "/a"\n'],
    ['a meteor app', file('meteor'), extract('a.js'), 'Meteor.methods({\n'],
    ['openapi', file('openapi'), extract('openapi.yaml'), 'openapi: 3\npaths:\n'],
    ['env keys', file('envkeys'), extract('.env.example'), 'A=1\n'],
    ['readme', file('readme'), extract('README.md'), '# A\n'],
    ['docs pages', file('pages'), extract('docs/a.md'), '# A\n'],
    ['serverless', file('serverless'), extract('serverless.yml'), 'service: a\n'],
    ['codeowners', file('codeowners'), extract('CODEOWNERS'), '* @a\n'],
    ['dockerfile', file('dockerfile'), extract('Dockerfile'), 'FROM a\n'],
    ['package.json', file('entrypoints'), (m, text) => m.extract('package.json', JSON.stringify({ name: 'a', scripts: { start: text } })), 'node ', 4000],
    ['yaml', SHARED + 'architecture/yaml.mjs', (m, text) => m.parseYamlAll(text), 'a: b\n'],
    ['a toml file', SHARED + 'architecture/context.mjs', (m, text) => m.readContext(new Map([['Cargo.toml', text]])), '[workspace]\n'],
  ],
  'mermaid': [
    ['any text', SHARED + 'mermaid/parse.mjs', (m, text) => m.extractMermaid(text), ''],
    chart('a flowchart', 'flowchart LR\n'), chart('a gantt', 'gantt\n'), chart('a quadrant chart', 'quadrantChart\n'), chart('a kanban', 'kanban\n'),
    chart('an architecture', 'architecture-beta\n'), chart('a class diagram', 'classDiagram\n'), chart('an entity diagram', 'erDiagram\n'),
    chart('a state diagram', 'stateDiagram-v2\n'), chart('a C4 diagram', 'C4Context\n'), chart('a mind map', 'mindmap\n'),
    ['a slate as mermaid', SHARED + 'mermaid/export.mjs', (m, text) => { for (const format of ['auto', 'er']) m.slateToMermaid(noteOf(text), { format }) }, 'a'],
    ['a slate of rows', SHARED + 'mermaid/export.mjs', (m, text) => m.slateToMermaid({ options: {}, nodes: rowsOf(text) }, { format: 'er' }), 'a', 400_000],
  ],
  'files and texts people bring': [
    ['a graphviz file', SERVER + 'diagram-import/index.mjs', imported('dot'), 'digraph {\n', 400_000],
    ['a plantuml file', SERVER + 'diagram-import/index.mjs', imported('plantuml'), '@startuml\n', 400_000],
    ['a plantuml mind map', SERVER + 'diagram-import/index.mjs', imported('plantuml'), '@startmindmap\n', 400_000],
    ['a lucid file', SERVER + 'diagram-import/index.mjs', imported('lucid'), 'Id,Name,Line Source,Line Destination\n', 400_000],
    ['a mermaid file', SERVER + 'diagram-import/readers/mermaid.mjs', (m, text) => m.sniffMermaid(text), ''],
    ['the words of a link', SHARED + 'slate-links.mjs', (m, text) => m.linkText(text), 'a'],
    ['a slate as an outline', SHARED + 'markdown/outline-md.mjs', (m, text) => m.outlineToMarkdown(m.outlineOfSlate(noteOf(text))), 'a'],
    ['a board as words', SHARED + 'markdown/board-md.mjs', (m, text) => m.mdText(text, LONG), 'a'],
    ['a profile archive', SERVER + 'profile/import-archive.mjs', (m, text) => m.scrub(text), 'a'],
    ['a number', SHARED + 'infographics/model.mjs', (m, text) => m.parseNumber(text), '1'],
    ['an answer to a question', SHARED + 'interview.mjs', (m, text) => m.asksSensitive(text), 'a'],
    ['a likely homepage\'s name', SERVER + 'common/site-guess.mjs', (m, text) => m.chipFor({ host: 'site.example', title: text, description: text }), 'a'],
    ['a source\'s words', SERVER + 'learn/source-verify.mjs', (m, text) => { m.pageWords(text); m.pageDate(text) }, '<p>'],
    ['a course request', SERVER + 'learn/public-builder.mjs', (m, text) => m.forPerson(text), 'a'],
    ['a public copy', SERVER + 'library/refine-ai.mjs', (m, text) => m.personalDataChecks({ title: text }), 'a'],
    ['a message about a board', SHARED + 'board-pick.mjs', (m, text) => { m.forTheSlate(text); m.boardInMessage([{ boardId: 'a', model: { title: 'Retro', lanes: [] } }], text) }, 'add '],
    ['notes for the slate', SHARED + 'board-pick.mjs', (m, text) => m.pickBoard(['a', 'b'].map((boardId) => ({ boardId, model: { title: boardId, lanes: [{ label: 'Doing' }] } })), text), 'add notes under '],
    ['the language of some words', SHARED + 'design/lang.mjs', (m, text) => { m.langOf(text); m.langOf(text.replace(/\s/g, '’')) }, 'a'],
    ['a thing to make', SHARED + 'make/read.mjs', (m, text) => m.readMake(text.slice(0, 20_000)), 'make a '],
    ['a request for notes', SHARED + 'note-requests.mjs', (m, text) => { m.noteRequest(text); m.noteRequestProblem(text) }, 'add a note '],
  ],
  'addresses and headers': [
    ['a course\'s address', SERVER + 'library/item-meta.mjs', (m, text) => { m.coursesAppHead(text); m.librarySlugOf(text) }, '/library/a'],
    ['any address', SERVER + 'seo/noindex-routes.mjs', (m, text) => { m.normalPath(text); m.pageRobots(text) }, '/a'],
    ['a class service\'s next page', SERVER + 'lti/services.mjs', (m, text) => m.nextPage(text), ''],
    ['how to sign in', PAID + 'server/oauth.mjs', (m, text) => m.parseChallenge(text), 'Bearer '],
  ],
  'recipes and clouds': [
    ['terraform and kubernetes', PAID + 'recipes/github-infrastructure/extract.mjs', (m, text) => { m.terraformFacts('a.tf', text); m.k8sFacts('a.yaml', text) }, 'resource "aws_b" "c" {\n'],
    ['a workflow', PAID + 'recipes/github-infrastructure/extract.mjs', (m, text) => m.workflowFacts('.github/workflows/a.yml', workflow(text)), 'docker push '],
  ],
}

for (const [group, cases] of Object.entries(GROUPS))
  test(`texts of any length: ${group}`, async () => {
    const slow = []
    for (const [name, path, read, start, length = LONG] of cases) {
      const module = await import(path)
      longTexts(length, { start }).forEach((text, i) => { if (!inTime((value) => read(module, value), text)) slow.push(`${name}: text ${i}`) })
    }
    assert.deepEqual(slow, [])
  })

test('what somebody types and the files they bring are read at once, whatever they begin with', async () => {
  const MESSAGE = 6400, FILLS = [' ', '\u00a0', '\n', '\t ', 'a', '7', 'a ', 'a, ', '. ', '-', '@a', 'a.', '@', ':a@', '7@', '!', '…']
  const GREETINGS = ['hi', 'hello', 'hey', 'dear', 'good morning', 'hallo', 'buenos días', 'buongiorno', 'liebe', 'lieber', 'sehr geehrte', 'guten tag', 'hola', 'estimada', 'bonjour', 'cher', 'ciao']
  const READERS = [
    ['a message of one\'s own', SERVER + 'common/pasted.mjs', (m, text) => m.ownPart(text), ['', ...GREETINGS.map((word) => `${word} `), 'hi all ', 'hi team, ', 'subject: a\nhi '], MESSAGE],
    ['a likely homepage', SERVER + 'common/site-guess.mjs', (m, text) => { m.nameCandidates(text); m.nameLabel(text); m.occasion(text); m.techWords(text) }, ['', 'hi ', 'we are ', 'my company is '], MESSAGE],
    ['a board by its lanes', SHARED + 'native-lane-brief.mjs', (m, text) => m.workshopFromLaneBrief(text), ['Make a workshop with Ideas', 'Build a lane workshop using lanes: To do', 'Create a workshop with Ideas and Pilot'], MESSAGE],
    ['how to reach somebody', SHARED + 'design/facts.mjs', (m, text) => { m.isSite(text); m.sameKind(text, 'ana@example.org'); m.CONTACT.test(text) }, ['', 'Write to ', 'mailto:', 'ana@', 'Call 555 0142', 'https://example.org'], MESSAGE],
    ['a picture asked for', SERVER + 'design/picture-of.mjs', (m, text) => m.picturesIn(text), ['Make a flyer, Saturday 9 am'], 20_000],
    ['a page by its rules', SERVER + 'design/ready/complete.mjs', (m, text) => m.byRule({ words: text }, { id: 'event-flyer' }, 'event'), ['Make a flyer, Saturday 9 am'], 12_000],
    ['a graphviz file, or not', SERVER + 'diagram-import/readers/dot.mjs', (m, text) => m.sniffDot(text), ['graph', 'digraph', 'strict graph', 'strict digraph', 'graph a', 'digraph "a"'], 64 * 1024],
  ]
  const slow = []
  for (const [name, path, read, starts, length] of READERS) {
    const module = await import(path)
    for (const start of starts) for (const fill of FILLS) {
      const text = (start + fill.repeat(length)).slice(0, length - 1) + 'x'
      if (!inTime((value) => read(module, value), text)) slow.push(`${name}: ${JSON.stringify(start + fill)}`)
    }
  }
  assert.deepEqual(slow, [])
})

test('a workflow\'s images are read from its steps', async () => {
  const { workflowFacts } = await import(PAID + 'recipes/github-infrastructure/extract.mjs')
  assert.deepEqual(workflowFacts('.github/workflows/a.yml', workflow('docker push ghcr.io/a/b:1')).workflow.jobs[0].images, ['ghcr.io/a/b'])
})

test('marks, links and headings are found the way the patterns say', () => {
  const next = numbers(3)
  const parts = ['[', '![', '](', ')', ']', 'a', ' b', '#', '# ', '## ', ' #', ' ', '\t']
  for (let i = 0; i < 20000; i++) {
    const text = mixed(next, parts, 10)
    assert.equal(withoutLinks(text, '![', 0, () => ''), text.replace(/!\[[^\]]*\]\([^)]*\)/g, ''), text)
    assert.equal(withoutLinks(text, '[', 1, (words) => words), text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'), text)
    for (const level of [1, 3]) assert.equal(headingOf(text, level), text.match(new RegExp(`^#{1,${level}}\\s+(.+?)\\s*#*\\s*$`))?.[1]?.trim() || null, text)
    assert.equal(/\[[^\]]*\]/.exec(upTo(text, ']'))?.[0], /\[[^\]]*\]/.exec(text)?.[0], text)
  }
})

test('an expression, a way to sign in and a message about a board are read the way the patterns say', () => {
  const next = numbers(9)
  const challenge = (text) => Object.fromEntries([...text.matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g)].map((m) => [m[1].toLowerCase(), m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3]]))
  for (let i = 0; i < 20000; i++) {
    const steps = mixed(next, ['${{', '}}', '}', '{', '$', ' env.A ', 'a', ' '])
    assert.equal(withoutExpressions(steps), steps.replace(/\$\{\{[^}]*\}\}/g, ''), steps)
    const header = mixed(next, ['realm', '=', '"', ' ', ',', '\\', 'x-y', '9', '="v"', 'é'])
    assert.deepEqual(parseChallenge(`Bearer ${header}`), challenge(` ${header}`), header)
  }
  const into = /\s(?:to|into|in|under|on|onto)\s+(?:the\s+|this\s+|that\s+)?[^,]*\b(?:lanes?|columns?|stages?|stations?|cards?|boards?)\b/i
  for (let i = 0; i < 20000; i++) {
    const text = 'draw a' + mixed(next, [' to', ' in ', ' on ', ' the ', ' Doing', ' lane', ' cards', ',', 'x', ' '])
    assert.equal(forTheSlate(text), !into.test(text.trim()), text)
  }
  assert.equal(boardInMessage([{ boardId: 'a', model: { title: 'Retro', lanes: [] } }], 'add a card  on the Retro board.').rest, 'add a card')
})
