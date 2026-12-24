// How hard the agent thinks where nothing says so, and an answer that was cut off at its cap (server/methods/ai/effort.mjs,
// req.js). 2026-12-24, TEST: words on an empty slate, Muse Ember asked with no effort spent 14,929 of 16,384 tokens on
// thinking, its drawing was cut off, the repeat was refused by the provider, and the slate stayed empty without a word.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DEFAULT_EFFORTS, answerCut, effortFor, lessEffort, takesEffort, unusableAnswer } from '../web/app/server/methods/ai/effort.mjs'
import { surface } from '../web/app/server/ai-control/catalogue.mjs'
import { REASONING_EFFORTS } from '../web/app/server/ai-control/models.mjs'

const EMBER = 'muse-ember-1.0'
const out = JSON.parse(execFileSync(process.execPath, [new URL('./ai-req-cut.mjs', import.meta.url).pathname], { encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'inherit'] }))
const efforts = (name) => out[name].calls.map((call) => call.effort)

test('a part with no effort of its own takes its default, what AI control says wins, and other models are asked as before', () => {
  for (const [id, effort] of Object.entries(DEFAULT_EFFORTS)) {
    assert.ok(surface(id), `${id} is a part`)
    assert.ok(REASONING_EFFORTS.includes(effort))
  }
  const at = (id, more) => effortFor({ surface: id, model: EMBER, ...more })
  for (const id of ['generation', 'chat', 'chat.route', 'projects.organize', 'presentation', 'infographic', 'shape', 'canvas']) assert.equal(at(id), 'low', id)
  assert.equal(at('recipes.architecture'), 'medium')
  assert.equal(at('learn'), 'medium')
  assert.equal(at('vision'), null, 'reading pictures: the model\'s own default')
  assert.equal(at('generation', { said: 'high' }), 'high')
  assert.equal(effortFor({ feature: 'welcome-route', model: EMBER }), 'low')
  assert.equal(at('generation', { model: 'gpt-4o-mini' }), null)
  assert.equal(takesEffort('meta/muse-ember-1.1'), true)
  assert.equal(takesEffort('amuse-ember'), false)
  assert.deepEqual([efforts('plain'), efforts('otherModel'), efforts('said')], [['low'], [null], ['high']])
})

test('a cut answer is asked for again as it was, with less thinking, and never a second time the same way', () => {
  assert.deepEqual(efforts('cutOnce'), ['low', 'minimal'])
  assert.deepEqual(out.cutOnce.calls[1].texts, out.cutOnce.calls[0].texts, 'the first request again')
  assert.equal(out.cutOnce.result.abort, false)
  assert.match(JSON.stringify(out.cutOnce.result.args), /Book the venue/)
  assert.deepEqual(out.cutOnce.errors[0], 'answerCut')
  assert.deepEqual(efforts('cutAlways'), ['low', 'minimal'], 'nothing less is left: no third call')
  assert.deepEqual(efforts('silentAlways'), ['low', 'minimal'], 'thinking that left no word at all')
  assert.deepEqual(efforts('cutHigh'), ['high', 'medium', 'low'])
  assert.equal(out.cutOther.calls.length, 1, 'a model whose thinking cannot be turned down is not asked for the same again')
  for (const name of ['cutAlways', 'silentAlways', 'cutHigh', 'cutOther']) {
    assert.deepEqual([out[name].result.abort, out[name].result.cut], [true, true], name)
    assert.match(out[name].result.text, /ran out of room/)
  }
  assert.equal(lessEffort('minimal', EMBER), null)
  assert.equal(lessEffort(null, EMBER), 'low')
})

test('a broken answer never goes back as the agent\'s own last message: the provider refuses that', () => {
  assert.equal(out.broken.result.abort, false)
  for (const name of Object.keys(out)) for (const call of out[name].calls) assert.notEqual(call.roles.at(-1), 'assistant', name)
  assert.deepEqual(out.broken.calls[1].texts, out.broken.calls[0].texts)
  assert.equal(out.brokenAlways.calls.length, 3)
  assert.match(out.brokenAlways.result.text, /could not be used/)
})

test('thinking that took the whole cap, then a short broken call below it (TEST, 2026-12-24): the third, clean ask draws', () => {
  const { calls, errors, used, result, log } = out.asOnTest
  assert.deepEqual(errors, ['answerCut', 'invalidJSON', 'success'])
  assert.deepEqual(used.slice(0, 2).map(([output, thinking]) => [output, thinking]), [[16384, 16384], [15022, 14832]])
  assert.equal(used[1][2], 767)
  assert.deepEqual(calls.map((one) => one.texts), [calls[0].texts, calls[0].texts, calls[0].texts], 'the same words each time')
  assert.ok(calls.every((one) => one.roles.at(-1) !== 'assistant'), 'never the agent\'s own broken words, which the provider refuses')
  assert.deepEqual(efforts('asOnTest'), ['low', 'minimal', 'minimal'])
  assert.match(log[1], /"cut":false.*"was":"call","letters":767/)
  assert.equal(result.abort, false)
})

test('an endpoint that does not take the default effort is asked once more without it', () => {
  assert.deepEqual(efforts('noEffort'), ['low', null])
  assert.equal(out.noEffort.result.abort, false)
})

test('the log says what an unusable answer was in figures, never its words', () => {
  const [line] = out.cutOnce.log.filter((text) => text.includes('unusable answer'))
  const { part, model, cut, effort, was, letters } = JSON.parse(line.slice(line.indexOf('{')))
  assert.deepEqual({ part, model, cut, effort, was, letters }, { part: 'generation', model: EMBER, cut: true, effort: 'low', was: 'call', letters: 40 })
  for (const name of Object.keys(out)) assert.doesNotMatch(out[name].log.join(' '), /venue|offsite/, name)
  assert.equal(unusableAnswer({ message: { content: '<atem:invoke name="respond">' } }).was, 'call as text')
  assert.equal(unusableAnswer({ message: { content: 'Here is a plan' } }).was, 'text')
  assert.equal(answerCut({ stop_reason: 'max_tokens' }), true)
  assert.equal(answerCut({ choices: [{ finish_reason: 'stop' }] }), false)
})
