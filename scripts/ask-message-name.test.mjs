// The Ask Slatebox message box is named "Message Slatebox" whatever its placeholder says ("What are you working on?",
// "Ask anything, or @…", "Reply to …"): screen readers and specs find it by that name (owner G1 run, 2026-12-03).
// With the @ picker on, the box is a combobox (ARIA 1.2: an editable combobox is the input itself), still with that name.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the conversation panel box carries aria-label "Message Slatebox" on the input itself', () => {
  const panel = read('web/app/imports/ui/components/ConversationPanel.jsx')
  // Restated (chat that flows, 2026-12-26): the box is one card with its placeholder in it and no label over it; its name is on the input.
  assert.match(panel, /<InputBase inputRef=\{inputRef\}/)
  assert.match(panel, /inputProps=\{\{ 'aria-label': 'Message Slatebox'/) // (no maxLength since the box takes long words whole and says when they are too long)
  // the placeholder is the caller's and never stands in for the name
  assert.match(panel, /placeholder=\{placeholder\}/)
})

test('the scene conversation box has the same name', () => {
  const scene = read('web/app/imports/ui/components/SceneConversation.jsx')
  // Restated (chat that flows, 2026-12-26): it is the same box.
  assert.match(scene, /<ConversationComposer /)
})
