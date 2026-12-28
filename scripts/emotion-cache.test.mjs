// The app's copy of @emotion/cache (public pages TBT 5, 2026-12-13): Meteor's live bindings made stylis's tokenizer pay
// setters on every step (about 115 ms of a phone's load of /courses), so the app's styles go through a copy that reads
// stylis's UMD build (scripts/emotion-cache-vendor.mjs). The copy must stay @emotion/cache as installed, draw the same
// CSS for the same styles in the browser and on a server, and be the cache the app renders with.
// Run: node --import ./scripts/one-engine.mjs --test scripts/emotion-cache.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerHooks } from 'node:module'
import { JSDOM } from 'jsdom'
import { SOURCE, TARGET, vendor } from './emotion-cache-vendor.mjs'

// stylis's package exports only its ESM entry to Node; Meteor, which ignores "exports", reads the UMD file by its path
const UMD = new URL('../web/app/node_modules/stylis/dist/umd/stylis.js', import.meta.url).href
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'stylis/dist/umd/stylis.js') return { url: UMD, format: 'commonjs', shortCircuit: true }
    return nextResolve(specifier, context)
  },
})

const STYLES = [
  ['.css-a', 'color:red;label:Box;display:flex;user-select:none;'],
  ['.css-b', 'padding:8px;&:hover,&:focus-visible{color:blue;background:rgba(0,0,0,.04);}&.Mui-selected:hover,&.Mui-focusVisible{opacity:.5;}'],
  ['.css-c', '& .child:not(:last-child), & > span + span{margin-right:4px;}.dark &{color:white;}& + &{border-top:1px solid;}'],
  ['.css-d', '@media (min-width:600px){&:hover{transform:scale(1.02);}& ::placeholder{color:grey;}}@supports (display:grid){display:grid;}'],
  ['.css-e', 'input:read-only, textarea::placeholder{color:#999;}&:is(:hover, :focus) svg path{fill:currentColor;}'],
  ['', '@keyframes pulse-1x{from{opacity:0;transform:scale(.9);}to{opacity:1;}}'],
  ['', 'html{-webkit-font-smoothing:antialiased;box-sizing:border-box;}*,*::before,*::after{box-sizing:inherit;}body{margin:0;}@media print{body{background:#fff;}}'],
  ['.css-f', 'mask-image:linear-gradient(#000, transparent);position:sticky;writing-mode:vertical-rl;&:nth-of-type(2n+1):hover{color:red;}'],
  ['.css-g', 'content:"a, b {c}";background:url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E");grid-template-columns:repeat(auto-fill,minmax(240px,1fr));'],
]
const serialized = (styles, k) => ({ name: `n${k}`, styles, next: undefined })

test('the copy is @emotion/cache as installed, but for stylis from its UMD build and caret()', () => {
  const src = readFileSync(SOURCE, 'utf8')
  const copy = readFileSync(TARGET, 'utf8')
  assert.equal(copy, vendor(src), 'remake it: node scripts/emotion-cache-vendor.mjs --write')
  assert.doesNotMatch(copy, /from 'stylis';/, 'never stylis\'s ESM build')
  assert.match(copy, /from 'stylis\/dist\/umd\/stylis\.js'/)
  // the rest line for line: every line of the original is in the copy, but the import and the two reads of position
  const lines = new Set(copy.split('\n'))
  const missing = src.split('\n').filter((line) => !lines.has(line))
  assert.equal(missing.length, 3, missing.join('\n'))
})

async function both(tag) {
  const ours = (await import(`${TARGET.href}?${tag}`)).default
  const theirs = (await import(`${SOURCE.href}?${tag}`)).default
  return { ours, theirs }
}

test('on a server: the same rules as @emotion/cache for every style', async () => {
  assert.equal(typeof globalThis.document, 'undefined')
  const { ours, theirs } = await both('server')
  const a = ours({ key: 'css' })
  const b = theirs({ key: 'css' })
  STYLES.forEach(([selector, styles], k) => {
    const mine = a.insert(selector, serialized(styles, k), a.sheet, true)
    assert.ok(mine && mine.length > 10, `rules for ${selector || styles.slice(0, 20)}`)
    assert.equal(mine, b.insert(selector, serialized(styles, k), b.sheet, true), selector || styles.slice(0, 30))
  })
  // compat rewrote the nested comma lists against the parent's (the read of stylis's place the copy changed)
  assert.match(a.insert('.p1, .p2', serialized('&:hover, &:focus{color:red;}', 99), a.sheet, false), /\.p1:hover,\.p2:hover,\.p1:focus,\.p2:focus/)
})

test('in a browser: the same CSS in the page as @emotion/cache, under the same class names', async () => {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>')
  globalThis.document = dom.window.document
  try {
    const { ours, theirs } = await both('browser')
    const sheetOf = (create, key) => {
      const cache = create({ key, speedy: false, container: dom.window.document.head })
      STYLES.forEach(([selector, styles], k) => cache.insert(selector, serialized(styles, k), cache.sheet, true))
      return { cache, css: cache.sheet.tags.map((tag) => tag.textContent).join('') }
    }
    const mine = sheetOf(ours, 'mine')
    const theirsSheet = sheetOf(theirs, 'theirs')
    assert.ok(mine.css.length > 400)
    assert.equal(mine.css, theirsSheet.css)
    assert.deepEqual(Object.keys(mine.cache.inserted), STYLES.map((_, k) => `n${k}`))
    assert.match(mine.css, /\.css-b:hover,\.css-b:focus-visible\{color:blue;/)
    assert.match(mine.css, /-webkit-user-select:none/, 'prefixed as before')
    assert.doesNotMatch(mine.css, /label:/, 'labels dropped as before')
  } finally {
    delete globalThis.document
  }
})

test('the app renders through the copy, with Emotion\'s default key', () => {
  const shared = readFileSync(new URL('../web/app/imports/ui/common/appEmotionCache.mjs', import.meta.url), 'utf8')
  assert.match(shared, /import createEmotionCache from '\.\/emotionCache\.mjs'/)
  assert.match(shared, /createEmotionCache\(\{ key: 'css' \}\)/)
  const main = readFileSync(new URL('../web/app/client/main.jsx', import.meta.url), 'utf8')
  assert.match(main, /import appEmotionCache from '\.\.\/imports\/ui\/common\/appEmotionCache\.mjs'/)
  assert.match(main, /const emotionCache = appEmotionCache\(\)/)
  assert.doesNotMatch(main, /createEmotionCache\(/, 'no second cache of its own')
  const render = main.slice(main.indexOf('root.render('))
  assert.ok(render.indexOf('<CacheProvider value={emotionCache}>') >= 0 && render.indexOf('<CacheProvider value={emotionCache}>') < render.indexOf('<ThemeProvider'), 'the cache wraps the theme and the app')
})

// Edges C9 (2026-12-13): the Confirm dialog mounts its own React root (Confirm.create, at import), outside the app's
// CacheProvider, so it made Emotion's default cache: a second <style data-emotion="css"> tag and stylis through Meteor's
// live bindings. Every root takes the one cache now.
test('the app\'s cache is made once, with Emotion\'s default key', async () => {
  const { default: appEmotionCache } = await import('../web/app/imports/ui/common/appEmotionCache.mjs')
  const first = appEmotionCache()
  assert.equal(first.key, 'css')
  assert.equal(appEmotionCache(), first, 'one cache, not one per caller')
})

test('every React root (the app, the Confirm dialog and the video dialog) renders through that same cache', () => {
  const roots = []
  const walk = (dir) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, name.name)
      if (name.isDirectory()) { if (name.name !== 'node_modules') walk(path) } else if (/\.(jsx?|mjs)$/.test(name.name) && /\bcreateRoot\(/.test(readFileSync(path, 'utf8'))) roots.push(path)
    }
  }
  const app = fileURLToPath(new URL('../web/app/', import.meta.url))
  for (const dir of ['client', 'imports']) walk(join(app, dir))
  assert.deepEqual(roots.map((p) => p.slice(app.length)).sort(), ['client/main.jsx', 'imports/ui/common/confirm/Confirm.jsx', 'imports/ui/components/presentations/video/open.jsx'], 'a new React root takes the app cache too')
  const confirm = readFileSync(join(app, 'imports/ui/common/confirm/Confirm.jsx'), 'utf8')
  assert.match(confirm, /import appEmotionCache from '\.\.\/appEmotionCache\.mjs'/)
  const render = confirm.slice(confirm.indexOf('root.render('))
  assert.ok(render.indexOf('<CacheProvider value={appEmotionCache()}>') >= 0 && render.indexOf('<CacheProvider value={appEmotionCache()}>') < render.indexOf('<Confirm'), 'the dialog renders inside the app cache')
  const video = readFileSync(join(app, 'imports/ui/components/presentations/video/open.jsx'), 'utf8'), shown = video.slice(video.indexOf('root.render('))
  assert.match(video, /import appEmotionCache from '\.\.\/\.\.\/\.\.\/common\/appEmotionCache\.mjs'/)
  assert.match(shown, /^root\.render\(\s*<CacheProvider value=\{appEmotionCache\(\)\}>/, 'so does the video dialog')
})
