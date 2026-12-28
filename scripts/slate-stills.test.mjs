// Every ready-made board has its small drawing (web/app/public/library/<slug>-still.svg), so "What should we make?" shows it
// at once: the smart boards' come from catalog-loops.mjs (catalog-loops.test.mjs), the slates' from slate-stills.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/slate-stills.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { boardSlates, slateStill, stillFile } from './slate-stills.mjs'

test('every ready-made slate that is a board has its drawing, made from the slate as it is now, small and without script', () => {
  const all = boardSlates()
  assert.ok(all.length >= 23)
  for (const [slug, slate] of all) {
    const text = readFileSync(stillFile(slug), 'utf8')
    assert.equal(text, slateStill(slate()), `${slug} is out of date: node --import ./scripts/one-engine.mjs scripts/slate-stills.mjs`)
    assert.doesNotMatch(text, /<script|\son[a-z]+=|href=|NaN|undefined/i, slug)
    assert.ok(gzipSync(text).length <= 2560, slug)
  }
})
