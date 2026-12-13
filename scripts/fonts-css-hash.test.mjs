// The page's fonts stylesheet is named by its content and kept a year (speed P2-5): scripts/fonts-css-hash.mjs.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { FONTS_DIR, HASHED_FONTS_CSS, MAIN_HTML, hashedFontsCssName, linkedFontsCss } from './fonts-css-hash.mjs'
import { blockingCacheProblems } from './public-paint-budget.mjs'
import { ASSET_CACHE, FONT_CACHE, HASHED_CACHE, publicFileCacheControl, staticCacheHandler } from '../web/app/server/launch/static-cache.mjs'

const source = readFileSync(`${FONTS_DIR}fonts.css`)

test('the page links the fonts stylesheet by the hash of fonts.css, and the hashed copy is fonts.css byte for byte', () => {
  const name = hashedFontsCssName(source)
  const href = linkedFontsCss(readFileSync(MAIN_HTML, 'utf8'))
  assert.equal(href, `/fonts/${name}`, 'fonts.css changed: run node scripts/fonts-css-hash.mjs')
  assert.ok(readFileSync(`${FONTS_DIR}${name}`).equals(source), `${name} is not fonts.css: run node scripts/fonts-css-hash.mjs`)
  // one hashed copy: an old one left behind would be served for a year to nobody
  assert.deepEqual(readdirSync(FONTS_DIR).filter((file) => HASHED_FONTS_CSS.test(file)), [name])
})

test('the name follows the content', () => {
  assert.match(hashedFontsCssName('a'), HASHED_FONTS_CSS)
  assert.equal(hashedFontsCssName('a'), hashedFontsCssName(Buffer.from('a')))
  assert.notEqual(hashedFontsCssName('a'), hashedFontsCssName('a '))
  assert.equal(linkedFontsCss('<link rel="stylesheet" href="/fonts/fonts.css" />'), '/fonts/fonts.css')
  assert.equal(linkedFontsCss('<link rel="stylesheet" href="/fonts/fonts.0123456789.css" />'), '/fonts/fonts.0123456789.css')
  assert.equal(linkedFontsCss('<link rel="stylesheet" href="/app.css" />'), null)
})

test('the hashed stylesheet is kept a year, immutable; the plain one and the font files keep their hour and week', () => {
  const href = linkedFontsCss(readFileSync(MAIN_HTML, 'utf8'))
  assert.equal(publicFileCacheControl(href), HASHED_CACHE)
  assert.match(HASHED_CACHE, /max-age=31536000/)
  assert.match(HASHED_CACHE, /immutable/)
  assert.equal(publicFileCacheControl('/fonts/fonts.css'), ASSET_CACHE)
  assert.equal(publicFileCacheControl('/fonts/fonts.0123456789.css?x=1'.split('?')[0]), HASHED_CACHE)
  for (const near of ['/fonts/fonts.012345678.css', '/fonts/fonts.0123456789a.css', '/fonts/fonts.ABCDEF0123.css', '/fonts/other.0123456789.css', '/x/fonts/fonts.0123456789.css']) {
    assert.notEqual(publicFileCacheControl(near), HASHED_CACHE, near)
  }
  assert.equal(publicFileCacheControl('/fonts/manrope/manrope-latin-wght-normal.woff2'), FONT_CACHE)
  // only the file itself: a missing hashed name falls through to the page, which stays uncached
  const run = (status, type) => {
    const headers = new Map([['cache-control', 'public, max-age=0']])
    const res = { getHeader: (n) => (n === 'content-type' ? type : headers.get(n)), setHeader: (n, v) => headers.set(n.toLowerCase(), v), writeHead() {} }
    staticCacheHandler({ method: 'GET', url: `${href}?v=1`, headers: {} }, res, () => {})
    res.writeHead(status)
    return headers.get('cache-control')
  }
  assert.equal(run(200, 'text/css; charset=UTF-8'), HASHED_CACHE)
  assert.equal(run(200, 'text/html; charset=utf-8'), 'public, max-age=0')
  assert.equal(run(404, 'text/plain'), 'public, max-age=0')
})

test('the live paint check fails a blocking request that is not kept a year or immutable', () => {
  const href = linkedFontsCss(readFileSync(MAIN_HTML, 'utf8'))
  assert.deepEqual(blockingCacheProblems({ [href]: HASHED_CACHE, '/a1b2.css?meteor_css_resource=true': 'public, max-age=31536000' }), [])
  const problems = blockingCacheProblems({ '/fonts/fonts.css': ASSET_CACHE, '/b.css': null, '/c.css': 'public, max-age=3153600' })
  assert.equal(problems.length, 3, problems.join('; '))
  assert.match(problems[0], /\/fonts\/fonts\.css blocks the first paint/)
  assert.deepEqual(blockingCacheProblems({ '/d.css': 'no-store, immutable-ish' }).length, 1)
})
