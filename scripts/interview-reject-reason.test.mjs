// An interview answer the check refused (invalid-start-turn) keeps why on its own aiAudit row (launch day 2026-12-09:
// 2 of 11 setup interview turns were refused and retried, and nothing said why): which check failed, in Slatebox's
// words, and the first 200 characters of the model's answer with email and web addresses and long numbers masked.
// Never the person's message or the history.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { REJECT_LIMITS, WITHHELD, answerText, auditRejection, maskSample, rejectionOf } from '../web/app/server/methods/ai/rejection.mjs'
import { startRequest, talkRequest } from '../web/app/server/start/interview-core.mjs'
import { PLAN_TOOL_NAME } from '../web/app/imports/api/common/start-interview.mjs'

const text = (id) => `<${id}>`
const call = (name, args) => ({ name, arguments: JSON.stringify(args) })

test('masking: email addresses, web addresses, bare hosts and long numbers', () => {
  const masked = maskSample('Mail ana.b+x@acme-co.com or see https://acme.com/pricing?q=1, www.k12.io and k12.io/start; call +1 612-555-0199. 15 rounds.')
  assert.equal(masked, 'Mail [email] or see [url], [url] and [url]; call [number]. 15 rounds.')
  assert.equal(maskSample(null), '')
})

test('a rejection: the check (bounded) and the answer masked before it is cut to 200 characters', () => {
  const long = 'x'.repeat(180) + ' mail someone.with.a.long.address@example.com and more words here'
  const out = rejectionOf({ check: 'Ask one question at a time,\n not two.', message: { content: long } })
  assert.equal(out.check, 'Ask one question at a time, not two.')
  assert.equal(out.sample.length, REJECT_LIMITS.sample)
  assert.equal(out.sample, 'x'.repeat(180) + ' mail [email] and mo')
  // a tool call: its name and arguments, then any words beside it
  assert.equal(answerText({ toolCall: { name: 'ask', arguments: { question: 'Who?' } }, message: { content: [{ type: 'text', text: ' and\nthen ' }] } }), 'ask({"question":"Who?"}) and then')
  assert.equal(rejectionOf({ check: 'c'.repeat(500) }).check.length, REJECT_LIMITS.check)
  assert.deepEqual(rejectionOf({}), { sample: '' })
})

test('the audit row keeps only check and sample, bounded and masked again; nothing when the check gave none', () => {
  assert.equal(auditRejection(null), null)
  assert.equal(auditRejection({ code: 'invalid-exec-call' }), null)
  assert.equal(auditRejection({ rejected: { check: '', sample: '' } }), null)
  const kept = auditRejection({ rejected: { check: 'k'.repeat(300), sample: 'mail a@b.co ' + 'y'.repeat(400), history: 'never', message: 'never' } })
  assert.deepEqual(Object.keys(kept), ['check', 'sample'])
  assert.equal(kept.check.length, REJECT_LIMITS.check)
  assert.equal(kept.sample.length, REJECT_LIMITS.sample)
  assert.match(kept.sample, /^mail \[email\] y+$/)
})

test('the setup interview and the slate talk return the rejection beside the code; a usable turn returns none', () => {
  const start = startRequest({ history: [], message: 'My league, mail me at ana@club.org', text })
  const two = start.validateResponse({ toolCall: call('ask', { question: 'How many teams? And who runs it at https://club.org?' }) })
  assert.equal(two.code, 'invalid-start-turn')
  assert.equal(two.rejected.check, 'Ask one question at a time, not two.')
  assert.equal(two.rejected.sample, 'ask({"question":"How many teams? And who runs it at [url]?"})')
  // the person's own message is not in it
  assert.ok(!JSON.stringify(two.rejected).includes('My league'))
  assert.equal(start.validateResponse({ toolCall: call('ask', { question: 'How many teams?' }) }), null)

  const due = startRequest({ history: [{ role: 'user', content: 'My league' }, { role: 'assistant', content: 'How many?' }], message: 'Ten', planNow: true, text })
  const asked = due.validateResponse({ toolCall: call('ask', { question: 'More?' }) })
  assert.equal(asked.rejected.check, `Call ${PLAN_TOOL_NAME} now.`)

  const talk = talkRequest({ history: [], message: 'A mind map of our offsite', text })
  const plain = talk.validateResponse({ message: { content: '' } })
  assert.equal(plain.code, 'invalid-start-turn')
  assert.match(plain.rejected.check, /^Ask one short question/)
  assert.equal(plain.rejected.sample, '')
})

test('an answer holding something sensitive is withheld, not kept (the plan check refuses exactly those)', () => {
  const start = startRequest({ history: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'y?' }], message: 'z', planNow: true, text })
  const plan = { title: 'Managing my diagnosis', blurb: 'b', summary: 'I was diagnosed with diabetes', icon: 'nope', boards: [] }
  const out = start.validateResponse({ toolCall: call(PLAN_TOOL_NAME, plan) })
  assert.equal(out.code, 'invalid-start-turn')
  assert.equal(out.rejected.sample, WITHHELD)
  assert.ok(!JSON.stringify(out.rejected).includes('diabetes'))
  // a pasted key echoed back by the model is not kept either, nor anything the row is handed directly
  assert.equal(rejectionOf({ check: 'c', message: { content: 'Is sk-ant-abcdefghijklmnopqrstuv your key?' } }).sample, WITHHELD)
  assert.equal(auditRejection({ rejected: { check: 'c', sample: 'my card 4111 1111 1111 1111' } }).sample, WITHHELD)
  // the check's words are masked too (a refused tool name is the model's)
  assert.equal(rejectionOf({ check: 'Call a or b, not https://evil.example.com' }).check, 'Call a or b, not [url]')
})

test('req.js keeps the rejection on the invalid_response row', () => {
  const req = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')
  assert.match(req, /status: 'invalid_response',[\s\S]{0,300}rejected: auditRejection\(validationError\)/)
  assert.match(req, /\.\.\.\(rejected && \{ rejected \}\)/)
})
