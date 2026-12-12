// The app's copy of @emotion/cache (MIT, Emotion team and other contributors), made from the installed one
// (public pages TBT 5, 2026-12-13).
//
// Why: Meteor bundles stylis's ESM build (dist/stylis.mjs), whose tokenizer keeps its place in exported `let`s
// (position, character, line, column). Meteor's module runtime (reify) keeps every import of a module's exports live,
// so each step of the tokenizer (next(), many per style rule) ran the module's setters: on a phone (4x CPU) about
// 115 ms of a /courses load went to that bookkeeping, 62 ms of it inside the page's longest task (React's first
// commit). The copy reads stylis's UMD build (dist/umd/stylis.js: plain CommonJS, its place kept in its own closure, no
// live bindings) and asks for the place with caret() instead of importing `position`. Everything else is @emotion/cache as installed, line for line.
//
//   node scripts/emotion-cache-vendor.mjs          checks web/app/imports/ui/common/emotionCache.mjs is up to date
//   node scripts/emotion-cache-vendor.mjs --write  remakes it (after an @emotion/cache upgrade)
//
// scripts/emotion-cache.test.mjs checks the copy is up to date and draws the same CSS as @emotion/cache.
import { readFileSync, writeFileSync } from 'node:fs'

const app = (path) => new URL(`../web/app/${path}`, import.meta.url)
export const SOURCE = app('node_modules/@emotion/cache/dist/emotion-cache.esm.js')
export const TARGET = app('imports/ui/common/emotionCache.mjs')

const STYLIS_IMPORT = /^import \{ ([^}]*) \} from 'stylis';$/m

/** The copy of @emotion/cache's ESM source `src`: stylis from its UMD build, the tokenizer's place by caret(). */
export function vendor(src) {
  const found = src.match(STYLIS_IMPORT)
  if (!found) throw new Error('@emotion/cache no longer imports stylis as expected: look at its source again')
  const names = found[1].split(',').map((name) => name.trim()).filter(Boolean)
  if (!names.includes('position')) throw new Error('@emotion/cache no longer reads stylis\'s position: look again')
  const used = [...names.filter((name) => name !== 'position'), 'caret']
  const body = src.replace(STYLIS_IMPORT, [
    "import * as stylisUmd from 'stylis/dist/umd/stylis.js';",
    // Meteor hands the UMD's exports object over as the namespace; Node, importing CommonJS, as its default
    'var stylisExports = stylisUmd.compile ? stylisUmd : stylisUmd.default;',
    `var ${used.map((name) => `${name} = stylisExports.${name}`).join(',\n    ')};`,
  ].join('\n'))
  // stylis's place read as a name in code (not in a comment, not in a CSS word such as mask-position)
  const reads = (text) => text.split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n').match(/(?<![-\w])position(?![-\w:])/g) || []
  const places = reads(body)
  const out = body.replace(/slice\(begin, position\)/g, 'slice(begin, caret())').replace(/\(position - 1,/g, '(caret() - 1,')
  const left = reads(out).length
  if (!places.length || left) throw new Error(`@emotion/cache reads stylis's position in a new way (${left} left): look again`)
  const version = JSON.parse(readFileSync(app('node_modules/@emotion/cache/package.json'), 'utf8')).version
  return [
    `// @emotion/cache ${version} (MIT, Copyright (c) Emotion team and other contributors), made by`,
    '// scripts/emotion-cache-vendor.mjs: stylis from its UMD build so the tokenizer pays no live-binding setters',
    '// (that script says why). Do not edit by hand: remake it with node scripts/emotion-cache-vendor.mjs --write.',
    '/* eslint-disable */',
    out,
  ].join('\n')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = vendor(readFileSync(SOURCE, 'utf8'))
  if (process.argv.includes('--write')) {
    writeFileSync(TARGET, want)
    console.log('wrote web/app/imports/ui/common/emotionCache.mjs')
  } else if (readFileSync(TARGET, 'utf8') !== want) {
    console.error('web/app/imports/ui/common/emotionCache.mjs is behind @emotion/cache: node scripts/emotion-cache-vendor.mjs --write')
    process.exitCode = 1
  } else console.log('emotionCache.mjs is up to date')
}
