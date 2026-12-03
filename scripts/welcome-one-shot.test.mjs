// The slate's first words ask the agent once, and it must answer with setIntention (welcome-response.mjs). Meta Muse
// takes only tool_choice "auto", so the call cannot be forced: on test, 32 of 61 first tries answered in plain text and
// were rejected (welcomeIntentionRequired) until the retry said what to do. The request now says it up front.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { WELCOME_ONE_SHOT, validateWelcomeResponse, welcomeSystemPrompt } from '../web/app/server/methods/ai/welcome-response.mjs'

test('a one-shot welcome request carries the setIntention rule in its system prompt; others are unchanged', () => {
  assert.equal(welcomeSystemPrompt('BASE', { requireSetIntention: true }), `BASE\n\n${WELCOME_ONE_SHOT}`)
  assert.equal(welcomeSystemPrompt('BASE', { requireSetIntention: false }), 'BASE')
  assert.equal(welcomeSystemPrompt('BASE'), 'BASE')
  assert.match(WELCOME_ONE_SHOT, /Call setIntention now/)
  assert.match(WELCOME_ONE_SHOT, /Do not reply in plain text/)
})

test('a plain-text answer to a one-shot request is still refused, and the retry repeats the same rule', () => {
  const refused = validateWelcomeResponse({ toolCall: null }, { requireSetIntention: true })
  assert.equal(refused.code, 'welcomeIntentionRequired')
  assert.equal(refused.retryPrompt, WELCOME_ONE_SHOT)
})

test('the welcome request applies the rule when the slate starts from its first words, before its messages are made', () => {
  const src = readFileSync(new URL('../web/app/server/methods/openai.js', import.meta.url), 'utf8')
  const at = src.indexOf("prompt = welcomeSystemPrompt(prompt, { requireSetIntention: Boolean(initialPrompt) })")
  assert.ok(at > 0, 'openai.js applies welcomeSystemPrompt')
  const messages = src.indexOf('systemMessage = prompt', at)
  assert.ok(messages > at, 'before the system message is set')
  // and the same request still requires setIntention (validator) and asks for it by name where the provider can take that
  assert.match(src, /requireSetIntention: Boolean\(initialPrompt\)/)
})
