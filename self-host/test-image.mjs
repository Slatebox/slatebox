#!/usr/bin/env node
// Runs every self-host image test (npm run test:self-host-image) against one finished image, a published one included,
// and keeps the result as one line of JSON.
//
//   node self-host/test-image.mjs ghcr.io/slatebox/slatebox:X.Y.Z [--log <file>]
//
// It pulls nothing: the image is on this machine already. It needs Docker, a Chromium or Chrome for Playwright, and about
// half an hour. Run it from the checkout of the release the image was built from, so the tests are that release's own.
//
// Two things about the machine are settled first, because both once looked like dozens of faults in a good image:
// Docker must see this checkout and the folder for temporary files (Docker in a virtual machine sees only some folders),
// and a comparison that needs the hosted service's private settings files is not made where there are none. That one is
// listed as notMade, never as passed: set SLATEBOX_SETTINGS_DIRS on the build machine to make it.
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'
import { fileURLToPath } from 'node:url'

const NEEDS_SETTINGS = "no value from the app tree's settings files appears anywhere in the image"

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const stop = (message) => { console.error(message); process.exit(2) }
const args = process.argv.slice(2)
const logAt = args.indexOf('--log')
const log = logAt < 0 ? null : resolve(args.splice(logAt, 2)[1] || stop('--log needs a file'))
const [image] = args
if (!image || args.length > 1) stop('node self-host/test-image.mjs <image> [--log <file>]')

const docker = (...list) => spawnSync('docker', list, { encoding: 'utf8' })
const inspected = docker('image', 'inspect', image)
if (inspected.status !== 0) stop(`${image} is not on this machine (or Docker is not running). Pull it first.`)
const [{ Config: { Labels: labels = {} }, RepoDigests: digests = [], Architecture: arch }] = JSON.parse(inspected.stdout)

const cache = join(homedir(), '.cache/slatebox-image-tests')
mkdirSync(cache, { recursive: true })
const temporary = mkdtempSync(join(cache, 'run-'))
process.on('exit', () => rmSync(temporary, { recursive: true, force: true }))
writeFileSync(join(temporary, 'seen'), 'seen')
const sees = (file) => docker('run', '--rm', '--network', 'none', '-v', `${file}:/look:ro`, '--entrypoint', 'test', image, '-s', '/look', '-a', '-f', '/look').status === 0
for (const file of [join(root, 'package.json'), join(temporary, 'seen')]) {
  if (!sees(file)) stop(`Docker does not see ${file}: it would mount an empty folder in its place. Use a checkout under your home folder.`)
}

// The same files as npm run test:self-host-image, from there.
const files = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['test:self-host-image'].split(/\s+/).filter((word) => word.endsWith('.test.mjs'))
Object.assign(process.env, { SLATEBOX_IMAGE: image, TMPDIR: temporary, DO_NOT_TRACK: '1', PLAYWRIGHT_FROM: process.env.PLAYWRIGHT_FROM || join(root, 'package.json') })
process.chdir(root)
const notMade = process.env.SLATEBOX_SETTINGS_DIRS ? [] : [NEEDS_SETTINGS]

const began = Date.now()
const failing = []
let passed = 0
let skipped = 0
const results = run({
  files: files.map((file) => join(root, file)),
  concurrency: 1,
  execArgv: ['--import', './scripts/one-engine.mjs'],
  ...(notMade.length ? { testSkipPatterns: notMade } : {}),
})
results.on('test:fail', (event) => { failing.push(event.name) })
results.on('test:pass', (event) => { if (event.skip !== undefined || event.todo !== undefined) skipped += 1; else passed += 1 })
results.compose(new spec()).pipe(process.stdout)
await new Promise((done, failed) => { results.on('end', done); results.on('error', failed) })

const line = {
  at: new Date().toISOString(), image, digest: digests[0]?.split('@')[1] ?? null, arch,
  version: labels['org.opencontainers.image.version'] ?? null, sha: labels['org.opencontainers.image.revision'] ?? null,
  passed, failed: failing.length, skipped, failing, notMade, minutes: Math.round((Date.now() - began) / 6000) / 10,
}
if (log) { mkdirSync(dirname(log), { recursive: true }); appendFileSync(log, `${JSON.stringify(line)}\n`) }
console.log(JSON.stringify(line, null, 2))
// No test at all is no good result either.
process.exitCode = failing.length || !passed ? 1 : 0
