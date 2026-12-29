// The agent gave no answer and the cause is ours: one sentence, wherever a person asked. "Say it another way" is for words
// that were themselves the trouble. Here the rule and the places that are plain functions; the canvas, boards, start talk, About you,
// infographics and first drawings are asked through their own methods in their own files.
// Run with: node --test scripts/agent-out-words.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agentOut, outWords } from '../web/app/server/methods/ai/abort-words.mjs'
import { connectionLabel } from '../web/app/server/methods/ai/connections.mjs'
import { agentOutWords } from '../web/app/imports/api/common/agent-out-words.mjs'
import { chatUnavailableWords, designEndWords } from '../web/app/imports/api/common/chat-words.mjs'
import { planWithAI } from '../web/app/server/methods/presentationRequest.mjs'

const SAID = "Slatebox couldn't answer just now. Your words are still here, so you can send them again in a moment."
const AGAIN = "Slatebox couldn't answer just now. Try again in a moment."
const OURS = {
  'the service failed': { abort: true, failure: 'infra', abortMessage: 'Sorry, I ran into a problem. x returned an error (HTTP 503).' },
  'the service turned us down': { abort: true, failure: 'other', abortMessage: 'x returned an error (HTTP 401)' },
  'its time was up': { abort: true, failure: 'infra', deadline: true, abortMessage: 'Sorry, the agent took too long to answer (over 30 seconds).' },
  'the time was up before it was asked': { abort: true, deadline: true, abortMessage: 'The request ran out of time.' },
  'nothing came back': { abort: true },
  'nothing at all': null,
}
const THEIRS = {
  'turned off': { abort: true, disabled: true, failure: 'stop', abortMessage: 'Off.' },
  'a limit': { abort: true, abortMessage: 'You have used it up.', refusal: { code: 'agent-allowance' } },
  'a limit met on the way': { abort: true, abortMessage: 'This request reached its limit.' },
  'a model that cannot': { abort: true, capability: 'tools', abortMessage: 'It cannot call tools.' },
  'no model': { abort: true, unusable: true, failure: 'config', abortMessage: 'No model.' },
  'stopped by the person': { abort: true, cancelled: true, failure: 'infra' },
  'an answer nobody could use': { abort: true, shape: true, abortMessage: 'The answer could not be used.' },
  'an answer cut off': { abort: true, cut: true, failure: 'other' },
  'more than is set aside': { abort: true, overBudget: true, failure: 'stop' },
  'an answer': { json: {} },
}

test('no answer through a fault of ours is told apart from a decision and from an answer', () => {
  for (const [how, answer] of Object.entries(OURS)) assert.deepEqual([agentOut(answer), outWords(answer), outWords(answer, { words: false })], [true, SAID, AGAIN], how)
  for (const [how, answer] of Object.entries(THEIRS)) assert.deepEqual([agentOut(answer), outWords(answer)], [false, ''], how)
})

test('a model they or their team chose is named, for they can change it; this server\'s is not', () => {
  for (const chosen of ['me:1', 'team:1']) assert.equal(outWords({ ...OURS['the service failed'], chosen, chosenLabel: 'Our model' }), `${SAID.replace('Slatebox', 'Our model')} If it keeps happening, check that model in your AI settings.`)
  assert.equal(outWords({ ...OURS['the service failed'], chosen: 'server:1', chosenLabel: 'Muse' }), SAID)
})

test('a model they chose keeps its name in the chat, whatever dots stand in it', () => {
  for (const [model, baseUrl] of [['gpt-4.1', 'https://api.openai.com/v1'], ['llama3.2:3b', 'http://192.168.1.20:11434/v1'], ['claude-opus-5-6', 'https://api.anthropic.com'], [null, 'https://my.proxy.example.org/v1']]) {
    const answer = { ...OURS['the service failed'], chosen: 'me:1', chosenLabel: connectionLabel({ model, baseUrl, type: 'openai-compatible', name: 'Ours' }) }
    for (const reason of ['out', 'failed']) assert.equal(chatUnavailableWords({ reason, message: outWords(answer) }), outWords(answer), `${model} ${reason}`)
    assert.ok(outWords(answer).startsWith(answer.chosenLabel))
  }
})

test('a request the model would not take is not called an outage: the same words again never help', () => {
  const said = (more) => outWords({ abort: true, failure: 'other', abortMessage: 'x returned an error (HTTP 400).', ...more })
  for (const turnedDown of [400, 413, 415, 422]) {
    assert.equal(agentOut({ abort: true, failure: 'other', turnedDown }), false)
    assert.equal(said({ turnedDown }), "Slatebox couldn't take this request as it is. Say it another way, or send less at once.")
  }
  assert.equal(said({ turnedDown: 422, chosen: 'me:1', chosenLabel: 'gpt-4.1 at api.openai.com' }), "gpt-4.1 at api.openai.com couldn't take this request as it is. Say it another way, or send less at once. If it keeps happening, check that model in your AI settings.")
  // its key, its address, a model it doesn't have: nothing about the words
  for (const turnedDown of [401, 403, 404]) assert.equal(said({ turnedDown }), SAID)
  // the status reaches it from the one place that talks to a provider
  const req = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')
  assert.match(req, /failure: providerFailureKind\(responseStatus\),\s+\/\/[^\n]+\s+\.\.\.\(providerFailureKind\(responseStatus\) === 'other' && \{ turnedDown: responseStatus \}\)/)
})

test('a design that was never answered says so; one whose words were the trouble still asks for them', () => {
  for (const reason of ['out', 'time', 'failed']) assert.equal(designEndWords({ state: 'none', reason, label: 'flyer' }), SAID, reason)
  for (const reason of ['words', 'fit', undefined]) assert.match(designEndWords({ state: 'none', reason, label: 'flyer' }), /couldn't finish the flyer.*tell me in one line what it must say/, String(reason))
  assert.equal(chatUnavailableWords({ reason: 'out', message: SAID, nothingCharged: 'Nothing was charged.' }, { design: 'flyer' }), `${SAID} Nothing was charged.`)
  // a program that asked another part of Slatebox: that sentence alone, no second next step
  assert.equal(chatUnavailableWords({ reason: 'failed', message: AGAIN }), AGAIN)
})

test('a save whose answer was lost is never called free, beside a design either', () => {
  const lost = { reason: 'failed', message: 'It is on your slate, though the answer to saving it was lost.', nothingCharged: 'Nothing was charged.' }
  for (const design of [null, 'flyer']) assert.doesNotMatch(chatUnavailableWords(lost, { design }), /Nothing was charged/)
})

test('a presentation that was not planned says so, with no provider and no status; asked to change one, their words are still there', async () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id, i) => ({ nodeId: id, description: id, metrics: { rotation: 0, bbox: { x: i * 1000, y: 0, width: 100, height: 50 } }, childrenNodes: [] }))
  const plan = (answer, more) => planWithAI({ run: (fn) => fn(), layout: { nodes }, request: async () => answer, ...more })
  for (const [how, answer] of Object.entries(OURS)) {
    assert.equal((await plan(answer)).reason, AGAIN, how)
    await assert.rejects(plan(answer, { refining: true }), { message: SAID }, how)
    // More steps, Fewer steps: nothing was typed
    await assert.rejects(plan(answer, { refining: true, typed: false }), { message: AGAIN }, how)
  }
  assert.equal((await plan(THEIRS['turned off'])).reason, 'Off.')
  assert.equal(agentOutWords({ words: false }), AGAIN)
})
