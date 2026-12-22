import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groundDrawn } from '../web/app/server/common/svg-ground.mjs'
import { longTexts } from './generated-texts.mjs'

test('a drawing with a background keeps everything else and gets a rect first', () => {
  const out = groundDrawn('<svg viewBox="0 0 9 9" style="background: red"><path style="fill:red" d="M0 0"/></svg>')
  assert.match(out, /^<svg viewBox="0 0 9 9" >\s*<rect [^>]*\/><path style="fill:red" d="M0 0"\/><\/svg>$/)
  const none = '<svg><path d="M0 0"/></svg>'
  assert.equal(groundDrawn(none), none)
})

test('a long drawing is read in the time its length says', () => {
  const pieces = ['<svg ', 'style="', 'background:', 'red;', '"', '>', '<path d="M0 0"/>', ' ', 'a']
  const started = process.cpuUsage()
  for (const text of longTexts(2_000_000, { pieces, count: 6 })) groundDrawn(text)
  const { user, system } = process.cpuUsage(started)
  assert.ok((user + system) / 1000 < 2000)
})
