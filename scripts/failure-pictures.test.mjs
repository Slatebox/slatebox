// A browser test that fails leaves a picture of its page, but never of a page that shows other people's things
// (scripts/lib/failure-pictures.mjs, scripts/playwright.config.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserSkip } from './lib/test-skips.mjs'
import { failurePictures, namedFiles, OWN_PAGES } from './lib/failure-pictures.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)), TEST = 'https://test.slatebox.com'
const spec = (name) => readFileSync(join(root, `scripts/${name}.spec.mjs`), 'utf8')

test('on this computer always; elsewhere only for files that open their own pages', () => {
  const as = (origin, ...args) => failurePictures({ origin, args })
  for (const origin of ['http://127.0.0.1:3911', 'http://localhost:3911', 'http://team.localhost:80', 'http://[::1]:3911']) assert.equal(as(origin), 'on', origin)
  assert.equal(as(TEST, '-c', 'scripts/playwright.config.mjs', 'save-after-keep.spec.mjs', '--reporter=json'), 'on')
  assert.equal(as(TEST, '-c', 'scripts/playwright.config.mjs', 'library-journey.spec.mjs', '--reporter=json'), 'off')
  for (const origin of [TEST, 'https://slatebox.com', 'http://192.168.1.20:3000', 'https://localhost.example.com', 'https://127.0.0.1.example.com', '', undefined, 'no address']) {
    assert.equal(as(origin), 'off', `${origin}: every file`)
    assert.equal(as(origin, 'save-after-keep.spec.mjs', 'library-journey.spec.mjs'), 'off', `${origin}: one of the two is not its own`)
    assert.equal(as(origin, 'save-after-keep.spec.mjs', 'library'), 'off', `${origin}: a word that finds other files`)
  }
  assert.deepEqual(namedFiles(['/join-race.spec.mjs:12', '--workers=1', '-g', 'library']), ['join-race'])
  assert.equal(namedFiles(['--workers', '1']), null)
})

test('the files on the list open nothing but Slatebox\'s own pages and what they made', () => {
  // what may follow the address in a page's goto. (An address in a variable is a link the test was just given.)
  const OWN = /^\/(?:$|new(?:$|[/?#])|canvas\/|login(?:$|\?)|signup(?:$|\?)|profile(?:$|\?)|j$|library\/security-awareness(?:$|\/play\?))/
  for (const name of OWN_PAGES) {
    assert.ok(existsSync(join(root, `scripts/${name}.spec.mjs`)), name)
    const opened = [...spec(name).matchAll(/ORIGIN(?:\s*\+\s*'([^']*)'|\}([^`]*)`)/g)].map(([, a, b]) => a ?? b).filter((path) => path.startsWith('/') || path === '')
    assert.ok(opened.length, `${name}: its addresses were not found`)
    const goes = [...spec(name).matchAll(/\.goto\((.*)/g)].flatMap(([, rest]) => [...rest.matchAll(/ORIGIN(?:\s*\+\s*'([^']*)'|\}([^`]*)`)/g)].map(([, a, b]) => a ?? b))
    assert.deepEqual(goes.filter((path) => !OWN.test(path)), [], `${name} opens a page that can show other people's things: take it off OWN_PAGES`)
  }
})

test('the results are in no commit and in no image', () => {
  assert.match(readFileSync(join(root, '.gitignore'), 'utf8'), /^\/test-results\/$/m)
  // the image is built from web/, the results stand beside it
  assert.deepEqual(globSync('**/test-results', { cwd: join(root, 'web'), exclude: (path) => /node_modules|\.meteor/.test(path) }), [])
  assert.match(readFileSync(join(root, 'scripts/playwright.config.mjs'), 'utf8'), /outputDir: process\.env\.SLATEBOX_PW_OUT \|\| `\$\{here\}\/\.\.\/test-results\/specs`/)
})

test('Playwright: a picture when it fails, none when it passes, and neither picture nor text where others\' things may be', { skip: browserSkip(chromiumMissing()), timeout: 120_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'failure-pictures-')), cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  try {
    mkdirSync(join(dir, 'scripts/lib'), { recursive: true })
    for (const file of ['scripts/playwright.config.mjs', 'scripts/lib/failure-pictures.mjs']) copyFileSync(join(root, file), join(dir, file))
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'))
    const page = (wanted) => `import { test, expect } from '@playwright/test'
test('a page', async ({ browser }) => { const context = await browser.newContext(); const page = await context.newPage(); await page.setContent('<h1>Somebody</h1>')
  try { await expect(page.locator('h1')).toHaveText('${wanted}', { timeout: 300 }) } finally { await context.close() } })\n`
    writeFileSync(join(dir, 'scripts/save-after-keep.spec.mjs'), page('Nobody'))
    writeFileSync(join(dir, 'scripts/library-journey.spec.mjs'), page('Nobody'))
    writeFileSync(join(dir, 'scripts/join-race.spec.mjs'), page('Somebody'))
    const run = (name, origin) => {
      const out = join(dir, `out-${name}-${new URL(origin).hostname}`), { SLATEBOX_FAILURE_PICTURES: _a, NODE_OPTIONS: _b, NODE_TEST_CONTEXT: _c, ...env } = process.env
      const { status, stdout, stderr } = spawnSync(process.execPath, [cli, 'test', '-c', 'scripts/playwright.config.mjs', `${name}.spec.mjs`, '--reporter=line'], { cwd: dir, env: { ...env, SLATEBOX_ORIGIN: origin, SLATEBOX_PW_OUT: out }, encoding: 'utf8' })
      const files = existsSync(out) ? globSync('**/*.*', { cwd: out }).filter((file) => !file.endsWith('.last-run.json')) : []
      return { status, kinds: [...new Set(files.map((file) => file.split('.').at(-1)))].sort(), said: stdout + stderr }
    }
    const { said, ...red } = run('save-after-keep', TEST)
    assert.deepEqual(red, { status: 1, kinds: ['md', 'png'] }, said)
    const other = run('library-journey', TEST)
    assert.deepEqual([other.status, other.kinds], [1, []], other.said)
    const here = run('library-journey', 'http://127.0.0.1:3911')
    assert.deepEqual([here.status, here.kinds], [1, ['md', 'png']], here.said)
    const green = run('join-race', TEST)
    assert.deepEqual([green.status, green.kinds], [0, []], green.said)
  } finally { rmSync(dir, { recursive: true }) }
})

function chromiumMissing() {
  try {
    const { chromium } = createRequire(import.meta.url)('@playwright/test')
    return existsSync(chromium.executablePath()) ? false : 'Chromium for Playwright is not installed'
  } catch { return '@playwright/test is not installed' }
}
