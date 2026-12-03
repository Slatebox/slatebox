// Our own deadline on a model call says the call took too long; only a real network failure says the model "could not be
// reached" (2026-12-03: presentation plans stopped by our 17 s limit were logged as Muse Ember being unreachable).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { aiDeadlineMessage } from '../web/app/server/methods/ai/ai-deadline.mjs'

const req = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')

test('a call our deadline stopped took too long, with the deadline in ms', () => {
  assert.equal(aiDeadlineMessage('Muse Ember (this server\'s model)', 30000), 'Muse Ember (this server\'s model) took too long (deadline 30000 ms)')
  assert.equal(aiDeadlineMessage('', 1234.6), 'The model took too long (deadline 1235 ms)')
  assert.doesNotMatch(aiDeadlineMessage('X', 5), /could not be reached/)
})

test('req.js: only its own timer marks a deadline; that path logs "[ai] … took too long", the network path keeps "could not be reached"', () => {
  // the deadline flag is set by our own timer and nowhere else
  assert.match(req, /const timeout = setTimeout\(\(\) => \{ deadlineHit = true; abortController\.abort\(\) \}, deadlineMs\)/)
  assert.equal(req.match(/deadlineHit = true/g).length, 1)
  // a deadline: the message is the deadline's, logged as a warning line of its own
  assert.match(req, /const message = deadlineHit\s*\? aiDeadlineMessage\(label, deadlineMs\)\s*: chosenLabel \? `\$\{chosenLabel\} could not be reached`/)
  assert.match(req, /if \(deadlineHit\) console\.warn\(`\[ai\] \$\{message\}`\)\s*\/\/[^\n]*\n\s*else console\.error\('unable to invoke', message/)
  // what the person reads after a timeout: plain words, the agent, never "AI"
  assert.match(req, /Sorry, the agent took too long to answer \(over \$\{Math\.round\(deadlineMs \/ 1000\)\} seconds\)\./)
  assert.doesNotMatch(req, /the AI request timed out/)
})
