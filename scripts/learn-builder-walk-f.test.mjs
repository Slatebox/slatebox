// Course builder bugs from the r9 TEST walk F (2026-12-14):
//   - a guess added to the Overview (change_course_component numbers its steps overviewc1-1) failed teach-before-test,
//     and the item's fix pointed at the first section ("Finding nectar"), whose revision could never fix it;
//   - a model provider's raw answer ("HTTP 402: Billing verification failed... go here: https://...") was shown to the
//     author as the build's failure: it reads as plain words, and the provider's text stays in the log;
//   - a review finding's section ids ("the s2 exhibit", "until s3") reached the suggestions: they name the sections
//     by their titles.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BUILD_WORDS, coachingOf, failureMessage, providerFailureWords, sectionNamed, withSectionTitles,
} from '../web/app/server/learn/public-builder.mjs'
import { plainChat } from '../web/app/server/agent-reach/plain-chat.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { guest, world } from './public-builder-fixture.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const SECTIONS = [
  { sectionId: 'overview', kind: 'overview', status: 'kept', title: 'Overview', steps: [{ id: 'overview-1', kind: 'chapter' }, { id: 'overviewc1-1', kind: 'predict', title: 'Your guess' }] },
  { sectionId: 's1', kind: 'section', status: 'kept', title: 'Finding nectar', steps: [{ id: 's1-1', kind: 'exhibit' }] },
  { sectionId: 's2', kind: 'section', status: 'kept', title: 'How bees dance', steps: [{ id: 's2-1', kind: 'exhibit' }] },
  { sectionId: 's3', kind: 'section', status: 'kept', title: 'Inside the hive', steps: [{ id: 's3-1', kind: 'exhibit' }] },
  { sectionId: 'finale', kind: 'finale', status: 'kept', title: 'Finale', steps: [] },
]
const UNTAUGHT = 'Every question and guess comes after the stops that teach what it asks'
const overviewGuess = {
  id: 'teach-before-test', label: UNTAUGHT, pass: false, severity: 'error',
  fixHint: 'Teach what each question asks before it asks it.',
  detail: '1 of 14 questions and guesses ask what was not taught before them: stop 6 (overviewc1-1, a guess), "How fast can a worker honeybee fly, would you guess?": its answer ("15 mph") not taught before it.',
}

test('a guess changed into the Overview is fixed on the Overview, never on the first section', () => {
  assert.equal(sectionNamed(overviewGuess.detail, SECTIONS), 'overview')
  // every step id form still names its section: a change (c), a revision (r), plain steps
  assert.equal(sectionNamed('stop 2 (s2c3-1, a question)', SECTIONS), 's2')
  assert.equal(sectionNamed('stop 2 (s2r1-4, a question)', SECTIONS), 's2')
  assert.equal(sectionNamed('stop 2 (overviewr2-1, a guess)', SECTIONS), 'overview')
  assert.equal(sectionNamed('stop 3 (s3-check)', SECTIONS), 's3')
  // what the author is offered: a change to the Overview, and no "leave Finding nectar out" (that would not fix it)
  const coached = coachingOf({ quality: { items: [overviewGuess] }, sections: SECTIONS, agent: false })
  const blocking = coached.suggestions.find((s) => s.blocking)
  assert.equal(blocking.sectionId, 'overview')
  assert.match(blocking.text, /^In "Overview": /)
  assert.equal(blocking.manual, undefined, 'the Overview is never left out')
  assert.doesNotMatch(coached.say, /Finding nectar/)
  // readinessOf's fix uses the same reading (named(item) before the first section)
  assert.match(read('web/app/server/learn/public-builder.mjs'), /case 'teach-before-test': return revise\(named\(item\) \|\| bodies\[0\]\?\.sectionId/)
})

test('a review finding names sections by their titles in what the person reads and in what the agent revises', () => {
  const rubric = {
    scores: { accuracy: 4, clarity: 3, depth: 3, engagement: 4, sources: 4 },
    findings: [
      { sectionId: 's1', text: 'Hold the speed guess until s3, where the hive exhibit teaches it, or teach it in the s2 exhibit first.' },
      { sectionId: 's2', text: 'The dance exhibit in section s2 repeats what s1 already showed: add the waggle angle and what it tells foragers.' },
    ],
  }
  const coached = coachingOf({ rubric, quality: { items: [] }, sections: SECTIONS })
  assert.ok(coached.suggestions.length >= 2)
  for (const sug of coached.suggestions) {
    assert.doesNotMatch(sug.text, /(?<![\w-])s[1-4](?![\w-])/, sug.text)
    assert.doesNotMatch(sug.message, /(?<![\w-])s[1-4](?![\w-])/, sug.message)
  }
  const first = coached.suggestions.find((s) => s.sectionId === 's1')
  assert.match(first.text, /until "Inside the hive", where the hive exhibit teaches it, or teach it in the "How bees dance" exhibit first\./)
  assert.match(first.message, /until "Inside the hive"/)
  const second = coached.suggestions.find((s) => s.sectionId === 's2')
  assert.match(second.text, /The dance exhibit in "How bees dance" repeats what "Finding nectar" already showed/)
  // step ids and a section the course no longer keeps are left to forPerson (taken out), never a wrong title
  assert.equal(withSectionTitles('Split s2-1 and s2r1-3 in s2; s4 is gone.', SECTIONS), 'Split s2-1 and s2r1-3 in "How bees dance"; s4 is gone.')
  assert.equal(withSectionTitles('Move it to s2.', SECTIONS.map((s) => (s.sectionId === 's2' ? { ...s, status: 'discarded' } : s))), 'Move it to s2.')
})

test('a provider\'s raw answer is never the author\'s failure: it reads as plain words', () => {
  const billing = 'HTTP 402: Billing verification failed. Your team needs to resolve a billing issue before continuing, go here: https://billing.example.com/settings'
  assert.equal(providerFailureWords(Object.assign(new Error(billing), { status: 402 })), BUILD_WORDS.providerBusy)
  assert.equal(providerFailureWords({ message: 'HTTP 429: Rate limit reached' }), BUILD_WORDS.providerBusy)
  assert.equal(providerFailureWords({ message: 'HTTP 401: Invalid API key' }), BUILD_WORDS.providerRefused)
  assert.equal(providerFailureWords({ message: 'HTTP 503: <html>Facebook</html>' }), BUILD_WORDS.providerDown)
  assert.equal(providerFailureWords({ message: 'This operation was aborted' }), BUILD_WORDS.providerDown)
  // the builder's own words (a 4xx it chose) pass as they are; a provider's text inside a problem does not
  assert.equal(failureMessage(problem(422, 'few_sources', BUILD_WORDS.fewSources)), BUILD_WORDS.fewSources)
  assert.equal(failureMessage(problem(502, 'agent_unavailable', `The research did not finish: ${billing}`)), BUILD_WORDS.providerBusy)
  assert.equal(failureMessage(new Error('boom')), BUILD_WORDS.noDraft)
  for (const words of [BUILD_WORDS.providerBusy, BUILD_WORDS.providerRefused, BUILD_WORDS.providerDown]) {
    assert.doesNotMatch(words, /HTTP|\d{3}|https?:|billing/i)
  }
})

test('plainChat\'s own error for a 402 maps to the busy words (the research glue words it so, and logs the raw text)', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ error: { message: 'Billing verification failed, go here: https://billing.example.com' } }), { status: 402, headers: { 'content-type': 'application/json' } })
  const error = await plainChat({ connection: { type: 'openai', baseUrl: 'https://api.example.com/v1', apiKey: 'k-test', model: 'm' }, system: 's', user: 'u', fetchImpl, retries: 0 }).catch((e) => e)
  assert.match(error.message, /^HTTP 402/)
  assert.equal(providerFailureWords(error), BUILD_WORDS.providerBusy)
  const glue = read('web/app/server/learn/public-builder-meteor.js')
  assert.match(glue, /throw problem\(502, 'agent_unavailable', providerFailureWords\(error\)\)/)
  assert.doesNotMatch(glue, /The research did not finish: \$\{/)
})

test('a build whose research hit a provider billing error keeps plain words on the draft and in the answer', async () => {
  const w = world()
  const raw = 'HTTP 402: Billing verification failed. Your team needs to resolve a billing issue, go here: https://billing.example.com/x'
  // the shape the research glue threw before this fix (a problem carrying the provider's text)
  w.ai.search = async () => { throw problem(502, 'agent_unavailable', `The research did not finish: ${raw}`) }
  const started = await w.builder.start(guest, { topic: 'Tenant rights when a landlord keeps a deposit' })
  const error = await w.builder.answer(guest, { draftId: started.draftId, skip: true }).catch((e) => e)
  assert.equal(error.status, 502)
  assert.equal(error.message, `${BUILD_WORDS.providerBusy} ${BUILD_WORDS.givenBack}`)
  const [row] = (await w.builder.status(guest, { draftId: started.draftId })).drafts
  assert.equal(row.stage, 'failed')
  assert.equal(row.failure.message, `${BUILD_WORDS.providerBusy} ${BUILD_WORDS.givenBack}`)
  assert.doesNotMatch(JSON.stringify(row), /HTTP 402|Billing verification|billing\.example/)
})
