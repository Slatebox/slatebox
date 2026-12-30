// The tests a change reaches, and a run of just those (posture-1213 coverage P2-5). AGENTS.md asks for "targeted
// checks only pre-ship (tests for changed files ...)"; until now the ship ran none, and conductors ran union suites
// on the Mac by hand. The ship's preflight (roscoe-k8s scripts/slatebox-ship.sh) runs
//   node scripts/changed-tests.mjs --base community/main --run
// and stops, nothing pushed, when one is red.
//
// A test is chosen when it is in a root `node --test` suite (package.json test:*), or is one of the app's own checks
// (web/app/package.json test:*, each one file run by node: web/app/scripts/test-*.mjs), and
//   - it changed itself, or
//   - a changed file is in its import closure (relative imports and Meteor's root paths /server, /imports, /client,
//     which tests reach through scripts/enterprise-resolve.mjs; helpers under scripts/ count like any file), or
//   - its text names a changed file by path (the shape tests that read a source with readFileSync: 'server/x.js',
//     '../web/app/server/x.js', 'enterprise/server/x.mjs'), or
//   - it reads folders (it or a helper of it under scripts/ lists a folder, or asks git for the files) and a changed file of
//     any kind lies in one its text names ('server', '../web/app/imports/', 'enterprise/**/*.mjs'). Where no folder can be
//     found in its text it is always chosen: a rule kept over every file must see a new one (2026-12-24: a new server
//     timer without its reason reached no gate, for server-timers.test.mjs names no file), or
//   - a changed file has the text the test says it looks for in every file, on a line of its own:
//     // reads every file with: Meteor.methods(
// Each chosen test runs with its suite's own flags (--import ..., --test-concurrency=1). Suites that need a live
// service or a container (*:live, test:self-host-image) and package-local suites (cd packages/... && ...) are left to
// the full post-ship run. Suites run side by side (JOBS at once, a quarter of the machine's cores and at most six): one
// after another they took over 12 minutes of a ship on a build machine that was idle (2026-12-22). Inside a suite its
// own flags still decide. A test file may run for FILE_LIMIT_MS: one that runs longer is ended with everything it
// started and named red, and its suite goes on (a test database that gave up once held a build machine's slot for 45
// minutes). (One node --test per file instead was about a fifth slower.)
//
//   node scripts/changed-tests.mjs --base <ref>          the chosen tests, as JSON
//   node scripts/changed-tests.mjs --base <ref> --run    run them; exit 1 when one fails, 0 when none is chosen
//   node scripts/changed-tests.mjs --files a.js b.mjs    the same for named files instead of a git range
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism, homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SKIPPED_SUITES = /^test:(.*:live|self-host-image|specs|port-container)$/

const posix = (path) => path.split(sep).join('/')
const CODE = /\.(m?js|cjs|jsx|ts|tsx)$/

/** Expands one suite token (a path, or a path with * in its last part) to repo-relative files. */
function expand(root, token) {
  if (!/[*?]/.test(token)) return existsSync(join(root, token)) ? [token] : []
  const dir = dirname(token)
  const pattern = new RegExp(`^${token.slice(dir.length + 1).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`)
  if (!existsSync(join(root, dir))) return []
  return readdirSync(join(root, dir)).filter((name) => pattern.test(name)).sort().map((name) => posix(join(dir, name)))
}

/**
 * The root suites that run `node ... --test <files>`: { name, flags, files }. flags are the node flags of the suite
 * (before and after --test) that are not test files. After them the app's own checks (web/app/package.json `node scripts/x.mjs`),
 * by the name the full run gives them: a caption changed in 2.92.0 and only that run, after the release, asked its check
 * (2026-12-30). A plain script is one test to node --test: red when it ends with an error.
 */
export function nodeSuites(root = ROOT) {
  const scriptsOf = (path) => (existsSync(join(root, path)) ? JSON.parse(readFileSync(join(root, path), 'utf8')).scripts ?? {} : {})
  const scripts = scriptsOf('package.json')
  const suites = []
  for (const [name, command] of Object.entries(scripts)) {
    if (!name.startsWith('test:') || SKIPPED_SUITES.test(name)) continue
    for (const segment of command.split('&&')) {
      const m = /^\s*node\s+(.*?)--test(?:\s+(.*))?$/.exec(segment.trim())
      if (!m) continue
      const flags = m[1].split(/\s+/).filter(Boolean)
      const files = []
      for (const token of (m[2] || '').split(/\s+/).filter(Boolean)) {
        if (token.startsWith('-')) flags.push(token)
        else files.push(...expand(root, token))
      }
      if (files.length) suites.push({ name, flags, files })
    }
  }
  for (const [name, command] of Object.entries(scriptsOf('web/app/package.json'))) {
    const file = name.startsWith('test:') && !SKIPPED_SUITES.test(name) && /^\s*node\s+(scripts\/[\w./-]+\.m?js)\s*$/.exec(command)?.[1]
    if (file && existsSync(join(root, 'web/app', file))) suites.push({ name: `web:${name}`, flags: [], files: [`web/app/${file}`] })
  }
  return suites
}

const IMPORT = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+|require\s*\(\s*|export\s[^'"]*?from\s*)['"]([^'"]+)['"]/g
const EXTENSIONS = ['', '.mjs', '.js', '.jsx', '.ts', '.tsx', '/index.mjs', '/index.js', '/index.jsx', '/index.ts']

function resolveImport(root, from, specifier) {
  let base
  if (specifier.startsWith('.')) base = resolve(dirname(from), specifier)
  else if (/^\/(server|imports|client)\//.test(specifier)) base = join(root, 'web/app', specifier)
  else return null
  for (const ext of EXTENSIONS) {
    const path = base + ext
    if (existsSync(path) && statSync(path).isFile()) return path
  }
  return null
}

/** A reader of import closures over the repo, each file read once. */
export function importGraph(root = ROOT) {
  const direct = new Map()
  const depsOf = (file) => {
    if (direct.has(file)) return direct.get(file)
    let text = ''
    try { text = readFileSync(file, 'utf8') } catch { /* gone */ }
    const out = []
    for (const m of text.matchAll(IMPORT)) {
      const found = resolveImport(root, file, m[1])
      if (found && !found.includes(`${sep}node_modules${sep}`)) out.push(found)
    }
    direct.set(file, out)
    return out
  }
  /** Every repo file the given file imports, directly or through others (repo-relative). */
  return function closure(file) {
    const seen = new Set()
    const stack = [join(root, file)]
    while (stack.length) {
      for (const dep of depsOf(stack.pop())) if (!seen.has(dep)) { seen.add(dep); stack.push(dep) }
    }
    return new Set([...seen].map((path) => posix(relative(root, path))))
  }
}

/** The ways a test's text may name a repo file: its repo path, and its path under web/app/ for app files. */
function namesOf(file) {
  const names = [file]
  if (file.startsWith('web/app/')) names.push(file.slice('web/app/'.length))
  return names
}

function namedIn(text, file) {
  return namesOf(file).some((name) => {
    let at = text.indexOf(name)
    while (at !== -1) {
      const before = text[at - 1]
      const after = text[at + name.length]
      if ((before === undefined || /['"`/(\s]/.test(before)) && (after === undefined || /['"`)\s,]/.test(after))) return true
      at = text.indexOf(name, at + 1)
    }
    return false
  })
}

const LISTS_FOLDERS = /\b(readdirSync|readdir|opendirSync|opendir)\s*\(|\b(?:globSync|glob)\s*\(|\bls-files\b|\bgit grep\b|['"]grep['"]/g
// a folder that is none of the repo's: the home folder, a temporary one, an installed package
const ELSEWHERE = /^(?:(?:os\.)?(?:homedir|tmpdir)\(|(?:await\s+)?(?:fs\.|fsp\.)?mkdtemp(?:Sync)?\(|import\.meta\.resolve\(|(['"`])[^'"`()]*\bnode_modules\b)/
const WRAPPED = /^(?:(?:path\.)?(?:join|resolve|dirname)|new URL|(?:fs\.)?realpathSync|fileURLToPath)\(/
// the folder the source itself is in
const OWN_PLACE = /^(?:(?:path\.)?dirname\(fileURLToPath\(import\.meta\.url\)\)|import\.meta\.dirname|(?:fileURLToPath\()?new URL\(['"]\.\/?['"], import\.meta\.url\)\)?)$/
const QUOTED = /'([^'\n]{1,200})'|"([^"\n]{1,200})"|`([^`\n]{1,200})`/g

/** 'a/{b,c}/x' → ['a/b/x', 'a/c/x'] (the shell's braces, as globs write them). */
function braces(text) {
  const m = /^([^{}]*)\{([^{}]*)\}(.*)$/.exec(text)
  return m ? m[2].split(',').flatMap((one) => braces(m[1] + one + m[3])) : [text]
}

/** The arguments of a call, from what follows its opening bracket; none when it does not end there. */
function argumentsOf(rest) {
  const out = []
  let depth = 0
  for (let i = 0, from = 0; i < rest.length; i += 1) {
    if ('([{'.includes(rest[i])) depth += 1
    else if (depth && ')]}'.includes(rest[i])) depth -= 1
    else if (!depth && (rest[i] === ',' || rest[i] === ')')) {
      out.push(rest.slice(from, i).trim())
      if (rest[i] === ')') return out
      from = i + 1
    }
  }
  return []
}

/**
 * Where a folder a source lists on line `at` surely is: 'elsewhere' (none of the repo's: a test that looks for a database to
 * start reads such ones), 'own' (the folder the source is in), or null when it cannot be told or is any other.
 */
function placeOf(what, lines, at, depth = 0) {
  if (OWN_PLACE.test(what)) return 'own'
  if (ELSEWHERE.test(what)) return 'elsewhere'
  if (depth > 6) return null
  const call = WRAPPED.exec(what)
  if (call) {
    const parts = argumentsOf(what.slice(call[0].length))
    // (join(root, 'web/app/node_modules'))
    if (parts.some((part) => ELSEWHERE.test(part))) return 'elsewhere'
    // (new URL('dist/', base): the base says where)
    const place = placeOf((what.startsWith('new URL') ? parts[1] : parts[0]) ?? '', lines, at, depth + 1)
    return place === 'own' && !/^(?:fs\.)?realpathSync|^fileURLToPath/.test(what) ? null : place
  }
  const said = /^[A-Za-z_$][\w$]*$/.test(what) && saidOf(what, lines, at)
  return said ? placeOf(said.value, lines, said.at, depth + 1) : null
}

/**
 * What a name is on line `at`: the `const` that holds there, found upwards through the blocks around it by their indent.
 * null when something else gives it (a parameter, a loop, a `let`): it can be any folder then.
 */
function saidOf(name, lines, at) {
  const word = `(?<![\\w$.])${name.replace(/\$/g, '\\$&')}(?![\\w$])`
  const constant = new RegExp(`\\bconst\\s+${word}\\s*=\\s*(.+?);?\\s*$`)
  const other = new RegExp(`\\([^()]*${word}[^()]*\\)\\s*(?:=>|\\{)|${word}\\s*=>|\\b(?:const|let|var)\\s+(?:${word}|[{[][^=]*${word})|\\bfunction\\b.*${word}`)
  const indent = (line) => line.search(/\S/)
  let edge = indent(lines[at])
  for (let i = at; i >= 0; i -= 1) {
    const here = indent(lines[i])
    if (here < 0 || here > edge) continue
    edge = here
    if (!lines[i].includes(name) || /^\s*(?:\}\s*(?:else\s+)?)?(?:if|while|switch)\b/.test(lines[i])) continue
    const value = i < at && constant.exec(lines[i])?.[1]
    if (value) return { value, at: i }
    if (other.test(lines[i])) return null
  }
  return null
}

/** What a source lists: null when nothing of the repo's, else whether its own folder is in it. */
function listingIn(text) {
  const lines = text.split('\n')
  const places = lines.flatMap((line, at) => [...line.matchAll(LISTS_FOLDERS)]
    .map((m) => (m[1] ? placeOf(argumentsOf(line.slice(m.index + m[0].length))[0] ?? '', lines, at) : null))).filter((place) => place !== 'elsewhere')
  return places.length ? { own: places.includes('own') } : null
}

/** The folders of the repo a source names in quotes, from the root, from web/app or from its own place; never the whole repo. */
function foldersNamedIn(text, from, root) {
  const out = new Set()
  for (const m of text.matchAll(QUOTED)) {
    for (const one of braces(m[1] ?? m[2] ?? m[3])) {
      const still = /[*?$]/.test(one) ? one.slice(0, one.search(/[*?$]/)).replace(/[^/]*$/, '') : one
      if (!/[a-z]/i.test(still) || !/^[\w@./-]+$/.test(still)) continue
      const plain = still.replace(/^(?:\.{1,2}\/)+/, '')
      for (const path of [plain && join(root, plain), plain && join(root, 'web/app', plain), resolve(dirname(join(root, from)), still)]) {
        const folder = path && posix(relative(root, path)).replace(/\/$/, '')
        if (!folder || folder.startsWith('..') || folder.includes('node_modules') || out.has(folder)) continue
        if (existsSync(path) && statSync(path).isDirectory()) out.add(folder)
      }
    }
  }
  return out
}

/**
 * What a test that lists folders reads: null when it lists none of the repo's, else the folders its text and its helpers' name (an empty
 * set: it lists folders, and which ones cannot be told from the text).
 */
export function foldersRead(file, { root = ROOT, closure = importGraph(root) } = {}) {
  const read = (path) => { try { return readFileSync(join(root, path), 'utf8') } catch { return '' } }
  const beside = file.startsWith('scripts/') ? 'scripts/' : `${file.split('/').slice(0, 2).join('/')}/`
  const listing = [file, ...[...closure(file)].filter((dep) => dep.startsWith('scripts/') || dep.startsWith(beside))]
    .map((path) => ({ path, lists: listingIn(read(path)) })).filter((one) => one.lists)
  if (!listing.length) return null
  // (the test's own words too: it may hand its helper the folder)
  const named = [...new Set([file, ...listing.map((one) => one.path)])].flatMap((path) => [...foldersNamedIn(read(path), path, root)])
  return new Set([...named, ...listing.filter((one) => one.lists.own).map((one) => posix(dirname(one.path)))])
}

/** What a test looks for in every file of the repo, by its own line ("// reads every file with: ..."). */
const scansFor = (text) => [...text.matchAll(/^\/\/ reads every file with: (.+)$/gm)].map((m) => m[1].trim())

/**
 * The suite tests a change reaches.
 * @param {{ root?: string, changed: string[] }} options changed: repo-relative paths (deleted ones too)
 * @returns {{ suite: string, flags: string[], file: string, why: string }[]}
 */
export function selectTests({ root = ROOT, changed }) {
  const all = [...new Set((changed || []).map(posix))]
  if (!all.length) return []
  const wanted = new Set(all.filter((file) => CODE.test(file) || /\.(html|css|json)$/.test(file)))
  const closure = importGraph(root)
  const chosen = new Map()
  const now = (path) => { try { return readFileSync(join(root, path), 'utf8') } catch { return '' } }
  for (const suite of nodeSuites(root)) {
    for (const file of suite.files) {
      if (chosen.has(file)) continue
      let why = null
      if (wanted.has(file)) why = 'changed'
      if (!why) {
        const deps = closure(file)
        const hit = [...wanted].find((path) => deps.has(path))
        if (hit) why = `imports ${hit}`
      }
      if (!why) {
        let text = ''
        try { text = readFileSync(join(root, file), 'utf8') } catch { /* listed, missing: check-suites says so */ }
        const hit = [...wanted].find((path) => namedIn(text, path))
        if (hit) why = `names ${hit}`
        const scan = why ? null : scansFor(text).map((phrase) => [phrase, [...wanted].find((path) => now(path).includes(phrase))]).find(([, path]) => path)
        if (scan) why = `reads every file with ${scan[0]} (${scan[1]})`
      }
      if (!why) {
        const folders = foldersRead(file, { root, closure })
        if (folders && !folders.size) why = 'reads folders its text does not name'
        else if (folders) {
          const folder = [...folders].find((one) => all.some((path) => path.startsWith(`${one}/`)))
          if (folder) why = `reads the folder ${folder}`
        }
      }
      if (why) chosen.set(file, { suite: suite.name, flags: suite.flags, file, why })
    }
  }
  return [...chosen.values()]
}

/** The files a git range changed (base...HEAD, so only this branch's own changes). */
export function changedSince(base, root = ROOT) {
  const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' })
  return out.split('\n').map((line) => line.trim()).filter(Boolean)
}

/** How many suites run at once. */
export const JOBS = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 4)))

/** How long one test file may run before it is ended and counted red. */
export const FILE_LIMIT_MS = 15 * 60 * 1000

const limitText = (ms) => (ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 1000)} s`)

// the process groups of the suites running now, ended with this run if it is stopped
const running = new Set()
const endGroup = (pid, signal = 'SIGKILL') => { try { process.kill(-pid, signal) } catch {} }
export function endRunning() { for (const pid of running) endGroup(pid) }

/** ps's elapsed time ([[dd-]hh:]mm:ss) in seconds. */
const secondsOf = (etime) => {
  const [days, rest] = etime.includes('-') ? etime.split('-') : ['0', etime]
  return rest.split(':').map(Number).reduce((sum, part) => sum * 60 + part, 0) + Number(days) * 86_400
}

/** Every process now: { pid, ppid, seconds, command }. */
function processes() {
  try {
    return execFileSync('ps', ['-axww', '-o', 'pid=,ppid=,etime=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n')
      .map((line) => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line)).filter(Boolean)
      .map(([, pid, ppid, etime, command]) => ({ pid: Number(pid), ppid: Number(ppid), seconds: secondsOf(etime), command }))
  } catch { return [] }
}

/**
 * The files of a suite that have run longer than limitMs, each ended with everything it started. node --test (and the
 * node a build machine puts in front of it) runs each file in a process of its own somewhere below the suite's: the one
 * without --test whose command ends with that file. It and all below it are ended; the suite goes on with its other
 * files and says how it went. → the files ended
 */
function endOverLimit(suitePid, files, root, limitMs) {
  const all = processes()
  const below = (pid) => all.filter((one) => one.ppid === pid).flatMap((one) => [one, ...below(one.pid)])
  const fileOf = (command) => {
    if (/(?:^|\s)--test(?:\s|$)/.test(command)) return null // a runner, not one file's process
    const end = command.trimEnd()
    return files.find((name) => end.endsWith(`/${name}`) || end.endsWith(` ${name}`) || end.endsWith(resolve(root, name))) ?? null
  }
  const ended = []
  for (const one of below(suitePid)) {
    const file = fileOf(one.command)
    if (!file || one.seconds * 1000 < limitMs) continue
    for (const each of [one, ...below(one.pid)]) { try { process.kill(each.pid, 'SIGKILL') } catch {} }
    ended.push(file)
  }
  return ended
}

/**
 * One suite's run, one node --test with its flags in a process group of its own, reported in full (spec), even when
 * this runs inside another node --test. A file of it still running after `limitMs` is ended with everything it started
 * (a database it spawned among them) and named. → { status, stdout, stderr, over: string[] }
 */
export function runSuite({ flags, files }, root, limitMs = FILE_LIMIT_MS) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  return new Promise((done) => {
    const said = { stdout: '', stderr: '' }
    const over = new Set()
    const run = spawn(process.execPath, [...flags, '--test-reporter=spec', '--test', ...files], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    if (run.pid) running.add(run.pid)
    // ps counts whole seconds: a look four times within the limit, at most every 30 s
    const watch = setInterval(() => { for (const file of endOverLimit(run.pid, files, root, limitMs)) over.add(file) }, Math.max(250, Math.min(30_000, limitMs / 4)))
    for (const name of ['stdout', 'stderr']) run[name].setEncoding('utf8').on('data', (text) => { said[name] += text })
    const finish = (result) => {
      clearInterval(watch)
      running.delete(run.pid)
      endGroup(run.pid) // nothing of the suite outlives it
      done({ ...said, ...result, over: [...over].map((file) => `${file} ran over its limit (${limitText(limitMs)}) and was ended`) })
    }
    // a run that could not start, or was stopped by a signal, has no status 0: it is a failed run; a file ended is too
    run.on('error', (error) => finish({ status: null, stderr: `${said.stderr}\nError: ${error.message}` }))
    run.on('close', (status) => finish({ status: over.size ? null : status }))
  })
}

/** How many lines of a red suite are shown under the names of its red tests. */
const SHOWN = 40
const NAME = /^\s*✖ (.+?)(?: \([\d.]+ms\))?$/

/**
 * What a red suite says, the names of its red tests first and every one of them, then what they said, then the rest: a page
 * full of a library's own errors never hides which test it was. → { names, lines }
 */
export function redLines({ stdout = '', stderr = '', over = [] }) {
  const all = `${stdout}\n${stderr}`.split('\n'), from = all.findIndex((line) => line.trim() === '✖ failing tests:')
  const names = [...new Set([...over, ...all.map((line) => NAME.exec(line)?.[1]).filter((name) => name && name !== 'failing tests:')])]
  const telling = (line) => /^not ok|Error|expected|actual/.test(line.trim()) && !NAME.test(line)
  // (node says each red test again at the end, with its reason; before that stands whatever the suite printed)
  const said = [...(from < 0 ? [] : all.slice(from)), ...(from < 0 ? all : all.slice(0, from))].filter(telling)
  return { names, lines: [...names.map((name) => `✖ ${name}`), ...said.slice(0, SHOWN)] }
}

/** Where a run from the command line keeps what a red suite printed, whole: outside any ship's own folder, which goes with it. */
const KEPT = process.env.SLATEBOX_TEST_LOGS || join(homedir(), '.cache/slatebox-changed-tests')
const KEPT_DAYS = 14

/** Keeps a red suite's whole output as a file of its own, and lets those older than two weeks go. → its path, or null */
function keepOutput(folder, name, { stdout, stderr }) {
  try {
    mkdirSync(folder, { recursive: true })
    for (const old of readdirSync(folder)) if (old.endsWith('.log') && Date.now() - statSync(join(folder, old)).mtimeMs > KEPT_DAYS * 86_400_000) rmSync(join(folder, old))
    const path = join(folder, `${new Date().toISOString().replace(/[:.]/g, '-')}-${name.replace(/[^\w-]+/g, '-')}.log`)
    writeFileSync(path, `${stdout}\n${stderr}`)
    return path
  } catch { return null } // (no room or no right to write: the run's answer is the same without it)
}

/**
 * Runs the chosen tests, one node --test per suite (its own flags), `jobs` suites at a time. A suite that is red beside
 * others runs once more with the machine to itself, and that run decides: some tests hold a clock of a few seconds.
 * keep: a folder for the whole output of each red suite. → { failed: string[], red: { [suite]: names } }
 */
export async function runTests(chosen, { root = ROOT, log = console.log, jobs = JOBS, fileLimitMs = FILE_LIMIT_MS, keep = null } = {}) {
  const bySuite = new Map()
  for (const test of chosen) {
    const key = `${test.suite}\u0000${test.flags.join(' ')}`
    if (!bySuite.has(key)) bySuite.set(key, { suite: test.suite, flags: test.flags, files: [] })
    bySuite.get(key).files.push(test.file)
  }
  // the suites with the most files first, so a long one does not start last
  const waiting = [...bySuite.values()].sort((one, two) => two.files.length - one.files.length)
  /** One suite, run and told: null when it is green, else the names of its red tests. */
  const redIn = async (next, how = '') => {
    const { suite, files } = next
    const run = await runSuite(next, root, fileLimitMs)
    const pass = /ℹ pass (\d+)/.exec(run.stdout)?.[1] ?? '?'
    const fail = /ℹ fail (\d+)/.exec(run.stdout)?.[1] ?? '?'
    log(`${run.status === 0 ? 'ok  ' : 'FAIL'} ${suite}${how}: ${files.length} file(s), ${pass} passed, ${fail} failed`)
    if (run.status === 0) return null
    const { names, lines } = redLines(run)
    const kept = keep && keepOutput(keep, `${suite}${how}`, run)
    log([...lines, ...(kept ? [`all it printed: ${kept}`] : [])].map((line) => `    ${line}`).join('\n'))
    return names
  }
  const beside = Math.max(1, Math.min(jobs, waiting.length))
  const red = []
  const work = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const tests = await redIn(next)
      if (tests) red.push({ ...next, tests })
    }
  }
  await Promise.all(Array.from({ length: beside }, work))
  const told = (all) => ({ failed: all.map(({ suite }) => suite).sort(), red: Object.fromEntries(all.map(({ suite, tests }) => [suite, tests])) })
  if (beside === 1) return told(red)
  const failed = []
  for (const next of red) {
    const tests = await redIn(next, ' (again, alone)')
    if (tests) failed.push({ ...next, tests })
    // the ship shows the lines that start with "changed-tests:", so a test that is red now and then keeps its name in the report
    else log(`changed-tests: ${next.suite} was red beside other suites and green alone: ${next.tests.join('; ') || 'the run was stopped'}`)
  }
  return told(failed)
}

async function main(argv) {
  const at = argv.indexOf('--base')
  const filesAt = argv.indexOf('--files')
  let changed
  if (filesAt !== -1) changed = argv.slice(filesAt + 1).filter((arg) => !arg.startsWith('--'))
  else if (at !== -1 && argv[at + 1]) changed = changedSince(argv[at + 1])
  else {
    console.error('usage: node scripts/changed-tests.mjs --base <ref> [--run] | --files <path...> [--run]')
    return 2
  }
  const chosen = selectTests({ changed })
  if (!argv.includes('--run')) {
    console.log(JSON.stringify({ changed: changed.length, tests: chosen }, null, 2))
    return 0
  }
  console.log(`changed-tests: ${changed.length} changed file(s) reach ${chosen.length} test file(s)`)
  if (!chosen.length) return 0
  // stopped from outside: the files running now end with this run, never left behind
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => { endRunning(); process.exit(130) })
  const { failed, red } = await runTests(chosen, { keep: KEPT })
  // (last, and by name: what is cut from the top of a long log is never which test was red)
  for (const suite of failed) console.log(`changed-tests: red in ${suite}: ${red[suite].join('; ') || 'the run was stopped'}`)
  return failed.length ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main(process.argv.slice(2))
