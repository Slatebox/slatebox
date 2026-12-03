// The Ask Slatebox message box is named "Message Slatebox" whatever its placeholder says ("What are you working on?",
// "Ask anything, or @…", "Reply to …"): screen readers and specs find it by that name (owner G1 run, 2026-12-03).
// With the @ picker on, the box is a combobox (ARIA 1.2: an editable combobox is the input itself), still with that name.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the conversation panel box carries aria-label "Message Slatebox" on the input itself, beside its visible label', () => {
  const panel = read('web/app/imports/ui/components/ConversationPanel.jsx')
  assert.match(panel, /<TextField inputRef=\{inputRef\} label="Message Slatebox"/)
  assert.match(panel, /htmlInput: \{ maxLength, 'aria-label': 'Message Slatebox'/)
  // the placeholder is the caller's and never stands in for the name
  assert.match(panel, /placeholder=\{placeholder\}/)
})

test('the scene conversation box has the same name', () => {
  const scene = read('web/app/imports/ui/components/SceneConversation.jsx')
  assert.match(scene, /label="Message Slatebox"/)
  assert.match(scene, /'aria-label':'Message Slatebox'/)
})
