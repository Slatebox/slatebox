// Every browser test in scripts/*.spec.mjs against one finished build, with a database and a relay of its own:
//
//   npm run test:browser:all -- <folder of the built app> [file ...]
//
// The app is started once for nearly all of them; the few that need another kind of server (a self-hosted one, a model,
// a relay a test may stop) get a start of their own (scripts/lib/browser-files.mjs says which, scripts/lib/browser-app.mjs
// how). Every file is its own Playwright run with a time limit, at most three side by side, and the files that measure
// time run by themselves at the end. One line per file, and a summary. A file that skips all its tests is a failure (NOT
// RUN); the files nothing here can start stand in one short list with the reason, printed at the end. A new
// scripts/*.spec.mjs is in by itself.
//
//   file ...                 only these (names without .spec.mjs)
//   --out <folder>           where results.json, logs, pictures and traces go (a new folder in the temp folder)
//   --lanes <n>              files side by side (3)
//   --before <folder>        the build before this one, for the file that walks a release going out
//   --cloud-build <folder>   a build that takes this computer for Slatebox Cloud, with the key it accepts in the file
//                            "license" beside it, for the files about paying
//   --limit-minutes <n>      stop starting files after so many minutes of work (150); what is left is a failure (NOT RUN)
//   --hold-while <command>   while this command answers yes (exit 0) nothing runs: what was running is stopped, and run
//                            again from its start later. Waiting is not counted as work
//   --hold-minutes <n>       give up after so many minutes of waiting in all (360)
//   --list                   what would run and what not, without running it
//
// Needs: Playwright's Chromium (npx playwright install chromium), a mongod (SLATEBOX_TEST_MONGOD, or Meteor's), and the
// relay's checkout (RELAY_REPO, or y-websocket beside this one). On a shared machine run it through scripts/heavy-lock.sh.
// Exit 0: every file that ran is green. 1: a red or NOT RUN file. 2: it could not start.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { APP_IMPORTS, browserFiles, planOf } from './lib/browser-files.mjs'
import { builtApp, headlessChromium, relayDir, startApp } from './lib/browser-app.mjs'
import { findMongod } from './rooms-mongo.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const seconds = (from) => Math.round((Date.now() - from) / 1000)

/** What a Playwright JSON report says: counts, and the tests that did not pass, by name. */
export function readReport(report) {
  const tests = []
  const walk = (suite, above = []) => {
    const names = suite.title && !suite.title.endsWith('.spec.mjs') ? [...above, suite.title] : above
    for (const spec of suite.specs ?? []) for (const test of spec.tests) tests.push({ title: [...names, spec.title].join(' › '), status: test.status, started: test.results.some((one) => one.status !== 'skipped') || test.status !== 'skipped' })
    for (const inner of suite.suites ?? []) walk(inner, names)
  }
  for (const suite of report?.suites ?? []) walk(suite)
  const of = (status) => tests.filter((test) => test.status === status)
  return {
    passed: of('expected').length, failed: of('unexpected').length + of('flaky').length, skipped: of('skipped').length,
    red: [...of('unexpected'), ...of('flaky')].map((test) => test.title), left: of('skipped').map((test) => test.title),
    errors: (report?.errors ?? []).map((error) => String(error.message).replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0].slice(0, 200)), // eslint-disable-line no-control-regex
  }
}
/** passed, FAILED, NOT RUN (every test skipped itself, or there was none) or TOO LONG. */
export function verdictOf({ report, exit, late }) {
  if (late || report?.errors.some((error) => /Timed out waiting/.test(error))) return 'TOO LONG'
  if (!report) return 'FAILED'
  if (report.failed || report.errors.length || (exit !== 0 && report.passed)) return 'FAILED'
  return report.passed ? 'passed' : 'NOT RUN'
}

/** Which of the browsers a file starts by itself are not on this computer (or held back: BROWSERS_HELD="webkit"). */
async function missingBrowsers(playwright) {
  const held = String(process.env.BROWSERS_HELD || '').split(/[ ,]+/)
  return ['firefox', 'webkit'].filter((name) => held.includes(name) || !existsSync(playwright[name].executablePath()))
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    out: { type: 'string' }, lanes: { type: 'string', default: '3' }, before: { type: 'string' }, 'cloud-build': { type: 'string' },
    'limit-minutes': { type: 'string', default: '150' }, 'hold-while': { type: 'string' }, 'hold-minutes': { type: 'string', default: '360' }, list: { type: 'boolean' },
  } })
  const [folder, ...only] = positionals
  if (!folder && !values.list) throw new Error('which build? npm run test:browser:all -- <folder of the built app>')
  const { run: plan, left } = planOf(browserFiles(), { given: values, only: only.map((name) => name.replace(/^scripts\//, '').replace(/\.spec\.mjs$/, '')) })
  const saysLeft = () => { if (left.length) { console.log(`\nLeft out, with the reason (${left.length}):`); for (const { name, why } of left) console.log(`  ${name}: ${why}`) } }
  if (values.list) { for (const job of plan) console.log(`${job.tag} (${job.setup}${job.alone ? ', by itself' : ''}, ${job.minutes} min)`); saysLeft(); return 0 }

  const build = builtApp(folder), before = values.before && builtApp(values.before)
  if (values['cloud-build']) { builtApp(values['cloud-build']); if (!existsSync(join(values['cloud-build'], 'license'))) throw new Error(`no license in ${values['cloud-build']}`) }
  relayDir()
  if (!findMongod()) throw new Error('no MongoDB: SLATEBOX_TEST_MONGOD names a mongod')
  const playwright = await import('@playwright/test')
  const chromium = process.env.SLATEBOX_CHROMIUM || headlessChromium(playwright.chromium.executablePath())
  if (!chromium) throw new Error('no Chromium: npx playwright install chromium')
  const missing = await missingBrowsers(playwright)
  const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), 'browser-all-'))
  mkdirSync(out, { recursive: true })
  const work = mkdtempSync(join(tmpdir(), 'browser-apps-'))
  const cli = join(dirname(fileURLToPath(import.meta.resolve('@playwright/test/package.json'))), 'cli.js')
  const started = Date.now(), results = new Map(), runs = new Set(), apps = new Map()
  let waited = 0, ending = false, holding = false, round = 0
  const browser = (path) => /[^/]*(?:chromium|firefox|webkit)[^/]*-\d+/.exec(path)?.[0] ?? path
  console.log(`${plan.length} files on ${build}\nnode ${process.version}, ${[chromium, ...['firefox', 'webkit'].filter((name) => !missing.includes(name)).map((name) => playwright[name].executablePath())].map(browser).join(', ')}${missing.length ? `; left out: ${missing.join(', ')}` : ''}\n${out}`)

  const endRun = (run) => { try { process.kill(-run.pid, 'SIGKILL') } catch { /* it ended */ } }
  const endApps = async () => {
    const all = [...apps.values()]
    apps.clear()
    for (const { ready } of all) { const app = await ready.catch(() => null); if (app) await stopApp(app) }
  }
  const stopApp = async (app) => {
    await app.stop()
    const kept = join(out, 'apps', `${app.name}-${app.round}`)
    mkdirSync(kept, { recursive: true })
    for (const file of app.logs()) copyFileSync(file, join(kept, file.split('/').pop()))
    rmSync(app.work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
  const leave = async (code) => { if (ending) return; ending = true; for (const run of runs) endRun(run); await endApps().catch(() => {}); rmSync(work, { recursive: true, force: true }); process.exit(code) }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => leave(1))

  // An app is started for the first file that needs it and stopped after its last one.
  const queue = [...plan.filter((job) => !job.alone).sort((a, b) => b.minutes - a.minutes), ...plan.filter((job) => job.alone)]
  const appFor = (setup) => {
    if (!apps.has(setup)) {
      const mine = mkdtempSync(join(work, `${setup}-`)), at = round += 1
      apps.set(setup, { ready: startApp({ build, before, setup, work: mine, given: values, chromium }).then((app) => Object.assign(app, { name: setup, round: at, work: mine })) })
      apps.get(setup).ready.catch((error) => {
        const kept = join(out, 'apps', `${setup}-${at}`)
        mkdirSync(kept, { recursive: true })
        for (const file of error.logs ?? []) copyFileSync(file, join(kept, file.split('/').pop()))
        console.log(`the ${setup} app did not start: ${error.message}\n  its logs: ${kept}`)
      })
    }
    return apps.get(setup).ready
  }

  /** One file: its own Playwright run. → its result, or null when it was stopped to make way. */
  async function runFile(job, app) {
    const dir = join(out, job.tag.replace(/[^\w-]+/g, '-').replace(/-$/, ''))
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(join(dir, 'pictures'), { recursive: true })
    const json = join(dir, 'report.json'), pictures = join(dir, 'pictures')
    const env = {
      ...app.env(job.name), PLAYWRIGHT_JSON_OUTPUT_NAME: json, PLAYWRIGHT_JSON_OUTPUT_FILE: json, SLATEBOX_PW_OUT: join(dir, 'traces'), SLATEBOX_CLEANUP_LOG: join(dir, 'accounts.jsonl'),
      SLATEBOX_FAILURE_PICTURES: 'on', // the app is this run's own, also where its address has another name
      SLATEBOX_SHOTS: pictures, SLATEBOX_CARD_SHOTS: pictures, PROJECT_PAGE_SHOTS: pictures, PROJECT_LINK_SHOTS: pictures, SIGNIN_PLACE_SHOTS: pictures,
      NODE_OPTIONS: APP_IMPORTS.includes(job.name) ? `--import ${here}/one-engine.mjs --import ${here}/enterprise-resolve.mjs` : '',
    }
    const args = [cli, 'test', '-c', 'playwright.config.mjs', `/${job.name}.spec.mjs`, '--browser=chromium', '--reporter=line,json', '--trace=retain-on-failure', `--global-timeout=${job.minutes * 60000}`]
    // the browsers a file starts by itself beside Chromium, named in its tests' titles
    const [, imports = ''] = /^import \{([^}]*)\} from '@playwright\/test'/m.exec(readFileSync(join(here, `${job.name}.spec.mjs`), 'utf8')) ?? []
    const browsers = missing.filter((name) => imports.includes(name))
    if (browsers.length) args.push(`--grep-invert=\\b(${browsers.join('|')})\\b`)
    if (job.name === 'canvas-handoff-cls' && !env.SLATEBOX_HANDOFF_SLATES) env.SLATEBOX_HANDOFF_SLATES = await publicSlate(playwright, chromium, app.origin)
    if (holding || ending) return null
    const from = Date.now()
    let text = '', late = false
    const child = spawn(process.execPath, args, { cwd: here, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    runs.add(child)
    child.stdout.on('data', (chunk) => { text += chunk })
    child.stderr.on('data', (chunk) => { text += chunk })
    const timer = setTimeout(() => { late = true; endRun(child) }, job.minutes * 60000 + 30000)
    const exit = await new Promise((done) => child.once('exit', (code) => done(code ?? 1)))
    clearTimeout(timer)
    await sleep(300)
    endRun(child) // a browser it left behind
    runs.delete(child)
    if (holding || ending) return null
    writeFileSync(join(dir, 'log.txt'), text)
    let report = null
    try { report = readReport(JSON.parse(readFileSync(json, 'utf8'))) } catch { /* it wrote none */ }
    const left = [...(report?.left ?? []), ...browsers.map((name) => `every test in ${name} (it is not here, or held back)`)]
    return { verdict: verdictOf({ report, exit, late }), ...(report ?? { passed: 0, failed: 0, skipped: 0, red: [], errors: [text.trim().split('\n').at(-1) ?? ''] }), left, seconds: seconds(from), load: Math.round(loadavg()[0]) }
  }
  const say = (job, one) => {
    results.set(job.tag, one)
    console.log(`${one.verdict.padEnd(8)} ${job.tag}: passed ${one.passed}, failed ${one.failed}, skipped ${one.skipped}, ${one.seconds} s${one.load ? `, load ${one.load}` : ''}`)
    if (one.verdict !== 'passed') for (const line of [...one.red, ...one.errors]) console.log(`           ${line}`)
    writeFileSync(join(out, 'results.json'), JSON.stringify(summary(), null, 1))
  }
  const NOTHING = { passed: 0, failed: 0, skipped: 0, red: [], left: [], errors: [], seconds: 0 }
  const summary = () => ({ build, minutes: Math.round((Date.now() - started - waited) / 6000) / 10, waitedMinutes: Math.round(waited / 6000) / 10, files: Object.fromEntries(results), left })

  // The hold: asked every five seconds; while it says yes everything of this run is stopped.
  const asksToHold = () => Boolean(values['hold-while']) && spawnSync('bash', ['-c', values['hold-while']], { stdio: 'ignore', timeout: 20000 }).status === 0
  const again = []
  let idle = Promise.resolve()
  async function watch() {
    while (!ending) {
      if (!holding && asksToHold()) {
        holding = true
        const from = Date.now()
        console.log('holding: something else needs this computer')
        for (const run of runs) endRun(run)
        idle = (async () => {
          while (runs.size) await sleep(200)
          await endApps()
          while (!ending && asksToHold() && waited + Date.now() - from < Number(values['hold-minutes']) * 60000) await sleep(5000)
          waited += Date.now() - from
          holding = false
          console.log(`going on after ${seconds(from)} s`)
        })()
        await idle
      }
      await sleep(5000)
    }
  }

  const overTime = () => Date.now() - started - waited > Number(values['limit-minutes']) * 60000
  const overHold = () => waited >= Number(values['hold-minutes']) * 60000
  const usedLater = (setup, jobs) => jobs.some((job) => job.setup === setup)
  const busy = new Map()
  async function lane(jobs) {
    while (!ending) {
      await idle
      const job = again.shift() ?? jobs.shift()
      if (!job) return
      if (overTime() || overHold()) { say(job, { ...NOTHING, verdict: 'NOT RUN', errors: [overHold() ? 'this computer was needed for something else the whole time' : `no time left (--limit-minutes ${values['limit-minutes']})`] }); continue }
      busy.set(job.setup, (busy.get(job.setup) ?? 0) + 1)
      let one
      try { one = await runFile(job, await appFor(job.setup)) } catch (error) { one = holding ? null : { ...NOTHING, verdict: 'FAILED', errors: [String(error.message)] } }
      busy.set(job.setup, busy.get(job.setup) - 1)
      if (one) say(job, one)
      else if (!ending) again.push(job)
      if (!holding && !busy.get(job.setup) && !usedLater(job.setup, [...queue, ...again])) {
        const last = apps.get(job.setup)
        apps.delete(job.setup)
        const app = await last?.ready.catch(() => null)
        if (app) await stopApp(app)
      }
    }
  }
  if (values['hold-while']) watch()
  // Side by side first; then, with nothing else running, the ones that measure.
  const together = queue.filter((job) => !job.alone), single = queue.filter((job) => job.alone)
  const take = (list) => ({ shift: () => { const job = list.shift(); if (job) queue.splice(queue.indexOf(job), 1); return job } })
  const first = take(together), second = take(single)
  do await Promise.all(Array.from({ length: Math.max(1, Number(values.lanes)) }, () => lane(first))); while (again.length && !ending)
  do await lane(second); while (again.length && !ending)
  ending = true
  await endApps()
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })

  const all = [...results], bad = all.filter(([, one]) => one.verdict !== 'passed')
  writeFileSync(join(out, 'results.json'), JSON.stringify(summary(), null, 1))
  const alone = all.flatMap(([name, one]) => (one.verdict === 'passed' ? one.left.map((title) => `${name}: ${title}`) : []))
  if (alone.length) { console.log(`\nSkipped tests in files that ran (${alone.length}):`); for (const line of alone) console.log(`  ${line}`) }
  saysLeft()
  if (bad.length) { console.log(`\nRed (${bad.length}):`); for (const [name, one] of bad) { console.log(`  ${one.verdict} ${name}`); for (const line of [...one.red, ...one.errors]) console.log(`    ${line}`) } }
  const sum = (key) => all.reduce((n, [, one]) => n + one[key], 0)
  const { minutes, waitedMinutes } = summary()
  console.log(`\n${all.length - bad.length} of ${all.length} files green; ${sum('passed')} tests passed, ${sum('failed')} failed, ${sum('skipped')} skipped; ${left.length} files left out; ${minutes} minutes${waitedMinutes ? `, ${waitedMinutes} more waiting` : ''}`)
  return bad.length ? 1 : 0
}

/** A public slate for the file that opens one read-only. */
async function publicSlate(playwright, executablePath, origin) {
  const { makePublicSlate } = await import('./spec-public-slate.mjs')
  const browser = await playwright.chromium.launch({ executablePath })
  try { return (await makePublicSlate(browser, origin, 'handoff')).shareId } finally { await browser.close() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code), (error) => { console.error(`browser-all: ${error.message}`); process.exit(2) })
}
