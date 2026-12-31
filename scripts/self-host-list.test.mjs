// GitHub's "Self-host image scripts" job runs most of test:self-host in a checkout with no packages at all. With the app
// installed a file that needs one of its packages passes, so nobody saw it here before the push (2026-12-31:
// own-counts-doors.test.mjs asked for slateboxjs there). This runs the job's own list, read from the workflow, in a copy of
// the tracked files without any node_modules. A file that goes red here belongs in a suite whose runner has the app.
// A change in 'scripts', 'self-host', 'web/app', 'packages' or '.github/workflows' can turn it red (changed-tests.mjs reads these names).
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const copy = mkdtempSync(join(tmpdir(), 'self-host-list-'))
after(() => rmSync(copy, { recursive: true, force: true }))

/** The files the job runs: the suite's, less those its workflow takes out by name. */
function jobList() {
  const step = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').split('- name: Self-host tests\n')[1]?.split('- name:')[0] ?? ''
  const out = /scripts\['test:self-host'\][\s\S]*\| grep -vE '([^']+)'\)\n\s+node --test "\$\{files\[@\]\}"/.exec(step)?.[1]
  assert.ok(out, 'the job in .github/workflows/ci.yml is written another way now: read its list here the same way')
  const files = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['test:self-host'].split(' ').filter((f) => f.endsWith('.test.mjs'))
  return files.filter((f) => !new RegExp(out).test(f))
}

/** The tracked files as they are here now, and git's list of them: what a fresh checkout has. */
function checkout() {
  for (const file of git('ls-files', '-z').split('\0').filter(Boolean)) {
    const from = join(root, file), to = join(copy, file), kind = lstatSync(from, { throwIfNoEntry: false })
    if (!kind || kind.isDirectory()) continue
    mkdirSync(dirname(to), { recursive: true })
    if (kind.isSymbolicLink()) symlinkSync(readlinkSync(from), to)
    else copyFileSync(from, to, constants.COPYFILE_FICLONE)
  }
  execFileSync('git', ['init', '--quiet', copy])
  const at = (...args) => resolve(root, git('rev-parse', ...args).trim())
  writeFileSync(join(copy, '.git/objects/info/alternates'), `${join(at('--git-common-dir'), 'objects')}\n`)
  copyFileSync(at('--git-path', 'index'), join(copy, '.git/index'))
}

test('every file of the self-host job runs where no package is installed', () => {
  checkout()
  const files = jobList(), env = { ...process.env }
  assert.ok(files.length)
  for (const name of ['NODE_PATH', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT']) delete env[name]
  // (asked by a node of its own: this one finds slateboxjs from anywhere, through one-engine.mjs)
  for (const from of ['.', 'web/app']) {
    const found = spawnSync(process.execPath, ['-p', "require.resolve('slateboxjs')"], { cwd: join(copy, from), env, encoding: 'utf8' })
    assert.match(found.stderr, /MODULE_NOT_FOUND/, `a package is within reach of the copy, so this would prove nothing: ${found.stdout}`)
  }
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: copy, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const red = run.stdout.split('\n').filter((line) => /^not ok|Cannot find (package|module)/.test(line.trim())).slice(0, 12).join('\n')
  assert.equal(run.status, 0, `red without packages:\n${red || run.stderr.slice(-1500)}`)
  assert.ok(Number(/^# pass (\d+)/m.exec(run.stdout)?.[1]) >= files.length, 'fewer tests ran than the job has files')
})

test('a push that changes the list or the workflow starts the job', () => {
  const paths = /\n {12}selfhost:\n((?: {14}- .*\n)+)/.exec(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'))?.[1] ?? ''
  for (const path of ['package.json', '.github/workflows/ci.yml', 'self-host/**']) assert.ok(paths.includes(`- '${path}'`), `${path} starts it`)
})
