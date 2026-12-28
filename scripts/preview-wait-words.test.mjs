// While Ask Slatebox drafts a preview, the words above the box move on (launch walk 2026-12-07 on PROD: the welcome
// slate's URL shortener chip took 28 s, then 65 s, and the reader saw only "Preparing the preview… / Cancel" the whole
// time, which reads as stuck to someone arriving from Show HN).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { PREVIEW_WAIT_STEPS, previewWaitWords } from '../web/app/imports/api/common/chat-words.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('the words say what is happening, then that a big drawing takes longer, then how to stop', () => {
  assert.equal(previewWaitWords(0), 'Working on it…') // Restated (a human back and forth, 2026-12-27): no words of the machine room
  assert.equal(previewWaitWords(7999), 'Working on it…')
  assert.match(previewWaitWords(8000), /You can write the next thing meanwhile/)
  assert.match(previewWaitWords(30000), /up to a minute/)
  assert.match(previewWaitWords(65000), /Press Stop/) // Restated (chat that flows, 2026-12-26): the button in the box is called Stop
  assert.equal(previewWaitWords(undefined), 'Working on it…')
  const said = [0, ...PREVIEW_WAIT_STEPS].map(previewWaitWords)
  assert.equal(new Set(said).size, said.length, 'each step says something new')
  for (const words of said) assert.doesNotMatch(words, /\bAI\b/, 'agent, not AI')
})

test('Ask Slatebox says the words for how long it has waited, not one fixed line', () => {
  const chat = read('imports/ui/components/NativeCanvasConversation.jsx')
  // Restated (chat that flows, 2026-12-26): nothing holds the box any more; the words stand in the talk, as the turn being answered.
  assert.match(chat, /const doing = [\s\S]{0,400}: previewWaitWords\)\(waited\)\)/)
  assert.match(chat, /<ChatWait words=\{doing \|\| previewWaitWords\(waited\)\}/)
  assert.doesNotMatch(chat, />Working on it…|reason:'Working on it…'/)
  assert.match(chat, /PREVIEW_WAIT_STEPS\.map\(ms=>setTimeout\(/)
})
