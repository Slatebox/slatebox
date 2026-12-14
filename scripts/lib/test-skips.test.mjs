// browserSkip (scripts/lib/test-skips.mjs): a browser proof that cannot run is a skip on a laptop and a
// failure under SUITE_REQUIRE_BROWSER=1; the Playwright-in-node layout proofs all use it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserSkip } from './test-skips.mjs'

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..')

test('browserSkip passes the reason through, and throws under SUITE_REQUIRE_BROWSER=1', () => {
  assert.equal(browserSkip('playwright is not installed', {}), 'playwright is not installed')
  assert.equal(browserSkip('playwright is not installed', { SUITE_REQUIRE_BROWSER: '0' }), 'playwright is not installed')
  assert.equal(browserSkip(false, { SUITE_REQUIRE_BROWSER: '1' }), false)
  assert.throws(() => browserSkip('playwright is not installed', { SUITE_REQUIRE_BROWSER: '1' }), /SUITE_REQUIRE_BROWSER=1, but playwright is not installed/)
})

test('no Playwright-in-node test skips a missing browser without browserSkip', () => {
  const files = ['phone-present', 'phone-header-strip', 'present-feel', 'present-polish', 'recipe-card-overflow', 'recipe-repo-sync-ui']
  for (const name of files) {
    const text = readFileSync(join(scripts, `${name}.test.mjs`), 'utf8')
    assert.doesNotMatch(text, /skip:\s*!chromium &&/, `${name}.test.mjs: wrap the skip in browserSkip()`)
    assert.match(text, /browserSkip\(!chromium && 'playwright is not installed'\)/, `${name}.test.mjs uses browserSkip`)
  }
})
