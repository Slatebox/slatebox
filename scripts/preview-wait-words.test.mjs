// While Ask Slatebox drafts a preview, the words above the box move on (launch walk 2026-12-07 on PROD: the welcome
// slate's URL shortener chip took 28 s, then 65 s, and the reader saw only "Preparing the preview… / Cancel" the whole
// time, which reads as stuck to someone arriving from Show HN).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { PREVIEW_WAIT_STEPS, previewWaitWords } from '../web/app/imports/api/common/chat-words.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('the words say what is happening, then that a big drawing takes longer, then how to stop', () => {
  assert.equal(previewWaitWords(0), 'Preparing the preview…')
  assert.equal(previewWaitWords(7999), 'Preparing the preview…')
  assert.match(previewWaitWords(8000), /agent is drafting the notes and lines/)
  assert.match(previewWaitWords(30000), /up to a minute/)
  assert.match(previewWaitWords(65000), /Cancel to stop/)
  assert.equal(previewWaitWords(undefined), 'Preparing the preview…')
  const said = [0, ...PREVIEW_WAIT_STEPS].map(previewWaitWords)
  assert.equal(new Set(said).size, said.length, 'each step says something new')
  for (const words of said) assert.doesNotMatch(words, /\bAI\b/, 'agent, not AI')
})

test('Ask Slatebox holds the box with the words for how long it has waited, not one fixed line', () => {
  const chat = read('imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(chat, /busy==='asking' \? \{reason:previewWaitWords\(waited\)/)
  assert.doesNotMatch(chat, /busy==='asking' \? \{reason:'Preparing the preview…'/)
  assert.match(chat, /PREVIEW_WAIT_STEPS\.map\(ms=>setTimeout\(/)
})
