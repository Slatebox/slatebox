// skills/draw-diagram: the script that writes a /draw link, run as an agent runs it, from a copy on its own.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readDrawLink } from '../web/app/imports/api/common/draw-link/read.mjs'
import { slateOfDraw } from '../web/app/imports/api/common/draw-link/slate.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { staleCopies } from './sync-draw-skill.mjs'

const SKILL = fileURLToPath(new URL('../skills/draw-diagram/', import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'draw-skill-'))
after(() => rmSync(temp, { recursive: true, force: true }))
// as an installer leaves it: the folder alone, away from the repository
const installed = join(temp, 'draw-diagram')
cpSync(SKILL, installed, { recursive: true })
const run = (input, ...args) => spawnSync(process.execPath, [join(installed, 'scripts/link.mjs'), ...args], { input, encoding: 'utf8', env: { PATH: process.env.PATH } })
const doc = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
const FLOW = 'flowchart LR\n  a[One]:::api --> b[(Two)]'

test('the skill carries the app\'s own reader, byte for byte', () => {
  assert.deepEqual(staleCopies(), [], 'run node scripts/sync-draw-skill.mjs')
})

test('SKILL.md has what installers read: a name that matches its folder and a description', () => {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(doc)[1]
  assert.equal(/^name: (.+)$/m.exec(front)[1], 'draw-diagram')
  const description = /^description: (.+)$/m.exec(front)[1]
  assert.ok(description.length <= 1024, `${description.length}`)
  // an agent's list may cut a description short: what it draws comes first
  assert.match(description.slice(0, 60), /mind map, flowchart, architecture diagram/)
  assert.doesNotMatch(description, /: /, 'a colon and a space would break the YAML')
})

test('a diagram goes in, a link the app opens comes out, and only the link is on standard output', async () => {
  const { stdout, stderr, status } = run(FLOW, '-', '--title', 'Orders')
  assert.equal(status, 0, stderr)
  assert.match(stdout, /^https:\/\/app\.slatebox\.com\/draw#d=1\.[A-Za-z0-9_-]+\n$/)
  const draw = await readDrawLink(new URL(stdout.trim()).hash)
  assert.deepEqual(draw, { mermaid: FLOW, title: 'Orders' })
  assert.equal(slateOfDraw(draw).options.name, 'Orders')
})

test('the example and every role in SKILL.md work as written', async () => {
  const example = /```mermaid\n([\s\S]*?)```/.exec(doc)[1]
  const { stdout, stderr, status } = run(example, '-', '--title', 'Checkout')
  assert.equal(status, 0, stderr)
  assert.doesNotMatch(stderr, /^- /m, 'the example takes none of its own advice')
  assert.ok(slateOfDraw(await readDrawLink(new URL(stdout.trim()).hash)).nodes.length > 8)
  const table = doc.slice(doc.indexOf('| Role | For |'), doc.indexOf('prints every role'))
  const roles = [...table.matchAll(/^\| (`.+?`) \|/gm)].flatMap(([, cell]) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]))
  assert.ok(roles.length > 25)
  for (const role of roles) assert.ok(Object.hasOwn(ROLE_LOOKS, role), role)
  assert.equal(run('', '--roles').stdout.trim().split('\n').length, Object.keys(ROLE_LOOKS).length)
})

test('a self-hosted address, and nothing but a web address', () => {
  assert.match(run(FLOW, '-', '--origin', 'https://boards.example.com/').stdout, /^https:\/\/boards\.example\.com\/draw#/)
  assert.match(run(FLOW, '-', '--origin', 'https://example.com/slatebox/').stdout, /^https:\/\/example\.com\/slatebox\/draw#/)
  for (const origin of ['javascript:alert(1)', 'file:///etc', 'boards.example.com', 'https://a:b@example.com']) {
    const { status, stdout } = run(FLOW, '-', '--origin', origin)
    assert.equal(status, 1, origin)
    assert.equal(stdout, '')
  }
})

test('what the app would refuse is refused here, with what to change', () => {
  for (const [input, words] of [['', /no diagram/], ['sequenceDiagram\n A->>B: hi', /sequence/], ['flowchart LR\n a[[', /Line 2/], ['kanban\n Todo\n  [x]', /not a board/]]) {
    const { status, stdout, stderr } = run(input, '-')
    assert.equal(status, 1)
    assert.equal(stdout, '')
    assert.match(stderr, words)
  }
  assert.match(run('', 'no-such-file.mmd').stderr, /Could not read no-such-file/)
  assert.match(run(FLOW, '-', '--titel', 'x').stderr, /Unknown option --titel/)
})

test('advice on what would look weak', () => {
  const said = (mermaid) => run(mermaid, '-').stderr
  assert.match(said('flowchart LR\n a[A]:::databse --> b[B]:::api'), /Not roles.*databse/)
  assert.match(said('flowchart LR\n a[A]:::api --> b[B]'), /No role.*: b\./)
  assert.match(said('flowchart LR\n a[A] --> b[B] --> c[C] --> d[D] --> e[E] --> f[F]'), /Every box is the same/)
  assert.match(said(`flowchart LR\n a[${'word '.repeat(12)}]:::api`), /Long labels: a/)
  assert.match(said('gantt\n  dateFormat YYYY-MM-DD\n  section One\n  Plan :a, 2026-01-12, 5d'), /no time axis/)
})

test('it installs nothing and reaches no network: only Node\'s own modules and its own files', () => {
  const files = readdirSync(join(SKILL, 'scripts'), { recursive: true }).filter((file) => file.endsWith('.mjs'))
  assert.ok(files.length > 5)
  for (const file of files) {
    const source = readFileSync(join(SKILL, 'scripts', file), 'utf8')
    for (const [, from] of source.matchAll(/^(?:import|export) [^'"\n]*from ['"]([^'"]+)['"]/gm)) {
      assert.match(from, /^(node:(child_process|fs|zlib)|\.{1,2}\/.+)$/, `${file} imports ${from}`)
    }
    assert.doesNotMatch(source, /\bfetch\(|\bimport\(|XMLHttpRequest|node:(https?|net|dns|tls)/, file)
  }
})

test('SKILL.md says a link can be read by anyone who has it', () => {
  assert.match(doc, /anyone with the link can read it/)
  assert.match(doc, /never write a key, password, token, private hostname/)
  assert.ok(doc.indexOf('never write a key') < doc.indexOf('## 3. Make the link'), 'said before the link is made')
})
