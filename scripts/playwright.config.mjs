// The browser specs in scripts/ (*.spec.mjs: one-renderer, library-*, huddle-editors), run against an app
// that is already running (SLATEBOX_ORIGIN). Found by `npx playwright test` run from scripts/, or named:
//   npx playwright test -c scripts/playwright.config.mjs one-renderer.spec.mjs
//
// Only *.spec.mjs: the *.test.mjs files beside them are node:test files, which run when they are imported,
// so without this Playwright loads all of them and never gets to the specs.
//
// All of them at once, against a built app that is started for them: npm run test:browser:all (scripts/browser-all.mjs).
//
// Pinned: @playwright/test (root package.json, exact). Its Chromium is installed once with `npx playwright install
// chromium` (browser-nits, huddle-editors, present-words and stylebar-map-line-frame also need firefox, browser-nits
// webkit too). SLATEBOX_CHROMIUM still names another Chromium executable where a spec reads it.
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { failurePictures } from './lib/failure-pictures.mjs'

const major = Number(process.versions.node.split('.')[0])
if (major < 20) throw new Error(`The browser specs need Node 20 or later (this is ${process.version}).`)

const here = dirname(fileURLToPath(import.meta.url))

// Decided once, by the command; the processes that run the tests load this file again without the command's words and read it here.
process.env.SLATEBOX_FAILURE_PICTURES ??= failurePictures({ origin: process.env.SLATEBOX_ORIGIN, args: process.argv.slice(process.argv.indexOf('test') + 1) })
const pictures = process.env.SLATEBOX_FAILURE_PICTURES === 'on'

export default {
  testDir: here,
  testMatch: '*.spec.mjs',
  // Each spec makes its own guests and slates on one app: one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // Results beside the root's (ignored by git), not in scripts/.
  outputDir: process.env.SLATEBOX_PW_OUT || `${here}/../test-results/specs`,
  // A picture of every open page when a test fails, beside the results. No traces: they hold sign-ins and what was typed.
  use: { screenshot: pictures ? 'only-on-failure' : 'off' },
  // Where no picture may be, a test's folder goes when it ends: Playwright writes the text of the page into it.
  preserveOutput: pictures ? 'always' : 'never',
  reporter: process.env.CI ? 'line' : [['list']],
}
