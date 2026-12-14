// Loads the monorepo's one-engine hook (../../scripts/one-engine.mjs) for `npm test` run from this
// directory, so tests that load the app server resolve one slateboxjs, as the root suites do. Only in
// a Slatebox checkout: elsewhere the file is absent and this does nothing. Not published (files lists
// src and generated only).
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const hook = new URL('../../../scripts/one-engine.mjs', import.meta.url)
if (existsSync(fileURLToPath(hook))) await import(hook.href)
