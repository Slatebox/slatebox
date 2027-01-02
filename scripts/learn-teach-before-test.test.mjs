// Teach before you test (owner 2026-12-08, standing rule): every scored question comes after the stops that teach what
// it asks. The owner hit "In which month does each date of the Act fall?" at stop 13 of 48 of AI literacy at work, when
// only one of its four dates had been shown: the lesson held every date in its facts, but the slate never drew them.
// The gate (course-teach.mjs teachBeforeTest) reads a compiled course stop by stop; the compiler draws each lesson's
// tested facts in its room under "Key facts" (keyFactsByExhibit); the public builder mends a course that asks first
// (teachFirst) and says what it changed; the quality checklist carries it as a catalog listing item.
import test from 'node:test'
import assert from 'node:assert/strict'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import {
  answerTokens, factIdsOf, keyFactsByExhibit, lessonFacts, monthLabel, numberVariants, numberWords, revealedFactIds, teachBeforeTest, teachProblemLine, teachStem, tokenTaught, visibleByStop,
} from '../web/app/imports/api/common/learn/course-teach.mjs'
import { courseQuality, isListingItem, qualityBar, teachItem } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { ym } from '../web/app/imports/api/common/learn/library-courses/interactions.mjs'
import { createSourceVerifier } from '../web/app/server/learn/source-verify.mjs'
import { BUILDER_KINDS, compileDraft, confirmedSources, partsFromDraft, scriptFrom, taughtFirstNote, teachFirst, teachingSentence } from '../web/app/server/learn/public-builder.mjs'
import { CANDIDATES, DRAFT, webFetch } from './public-builder-fixture.mjs'
import { fixtureEntry } from './public-course-fixture.mjs'

const entryOf = (slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug)
const compiled = (entry, script = entry.script) => compileCourse(script, { path: entry.steps })
const gate = (entry, out = compiled(entry), script = entry.script) => teachBeforeTest(out, { script, path: entry.steps })
const stopOf = (out, id) => out.tour.steps.findIndex((t) => t.id === id)

test('the owner\'s stop: AI literacy at work teaches the four dates of the Act before it asks them (stop 13 of 48)', () => {
  const e = entryOf('ai-literacy-at-work')
  const out = compiled(e)
  const at = stopOf(out, 'c-check-article-4~q2')
  assert.equal(at + 1, 13, 'the timeline question the owner saw')
  const seen = visibleByStop(out, { script: e.script }).slice(0, at).join(' ')
  for (const date of ['12 july 2024', '2 february 2025', '2 august 2026', '2 december 2027']) assert.ok(seen.includes(date), `${date} is shown before the question`)
  // the lesson's room draws them, under Key facts, as notes of the room itself (no callout, no pill)
  const room = out.slates[0].nodes.filter((n) => /^x-when-it-applies__fact\d+$/.test(n.id))
  assert.equal(room.length, 4)
  assert.equal(out.slates[0].nodes.find((n) => n.id === 'x-when-it-applies__facts-k').text, 'Key facts')
  assert.deepEqual(gate(e, out).problems, [])
  // without those notes the course is what the owner played: the timeline asks four dates the slate never showed
  const bare = { ...out, slates: out.slates.map((s) => ({ ...s, nodes: s.nodes.filter((n) => !n.id.startsWith('x-when-it-applies__fact')) })) }
  const problems = gate(e, bare).problems.filter((p) => p.stopId === 'c-check-article-4~q2')
  assert.equal(problems.length, 3, 'the question the owner saw, and the two that later attempts ask in its place')
  assert.equal(problems[0].stop, 13)
  // all four of its facts untaught (a source card's "Jul 2024" date is the only month shown), two months never shown
  assert.deepEqual(problems[0].missing.filter((m) => m.kind === 'fact').map((m) => m.id).sort(), ['lit-f5', 'lit-f6', 'lit-f7', 'lit-f8'])
  assert.deepEqual(problems[0].missing.filter((m) => m.kind === 'token').map((m) => m.text), ['Most of the Act applies: August 2026', 'High-risk rules for Annex III uses apply: December 2027'])
  assert.match(teachProblemLine(problems[0]), /^stop 13 \(c-check-article-4 question 2\), "In which month does each date of the Act fall\?"/)
})

test('a check asked before the lesson that teaches it fails the gate; the same check after it passes', () => {
  const e = entryOf('ai-literacy-at-work')
  // the Article 4 check moved before the lesson on dates (its second question asks those dates)
  const steps = [...e.script.steps]
  const check = steps.findIndex((s) => s.id === 'c-check-article-4')
  const [moved] = steps.splice(check, 1)
  steps.splice(steps.findIndex((s) => s.id === 'x-when-it-applies'), 0, moved)
  const early = { ...e.script, steps }
  const { problems } = gate(e, compiled(e, early), early)
  assert.ok(problems.some((p) => p.stopId === 'c-check-article-4~q2' && p.missing.some((m) => m.kind === 'fact' && m.id === 'lit-f6')), JSON.stringify(problems.map(teachProblemLine)))
  assert.deepEqual(gate(e).problems, [])
})

test('never ask what was not covered (owner 2026-12-13): a guess before its room fails the gate; after it, it passes and the room draws its answer', () => {
  const e = entryOf('ai-2010-2026')
  const out = compiled(e)
  // "Estimate, then see" asks AlexNet's error rate after its room now: the room draws the fact, so the guess asks only
  // what the slate has shown (it came before the room until 2026-12-13, its reveal counted as the teaching)
  const keyFacts = [...keyFactsByExhibit(e.script, e.steps).values()].flat().join(' ')
  assert.ok(keyFacts.includes('15.3'))
  const guess = stopOf(out, 'q-estimate-alexnet')
  assert.ok(guess > stopOf(out, 'x-alexnet'), 'the guess comes after the room that answers it')
  assert.equal(out.tour.steps[guess].kind, 'estimate', 'ungraded: a guess, never a scored question')
  assert.deepEqual(gate(e, out).problems, [])
  // the same guess moved back before its room: the gate fails it, though it is never scored (its reveal does not count)
  const steps = [...e.script.steps]
  const [moved] = steps.splice(steps.findIndex((s) => s.id === 'q-estimate-alexnet'), 1)
  steps.splice(steps.findIndex((s) => s.id === 'x-alexnet'), 0, moved)
  const early = { ...e.script, steps }
  const problems = gate(e, compiled(e, early), early).problems
  const asked = problems.find((p) => p.stepId === 'q-estimate-alexnet')
  assert.ok(asked && asked.guess === 'estimate' && asked.missing.some((m) => m.kind === 'fact' && m.id === 'alexnet-f1'), JSON.stringify(problems.map(teachProblemLine)))
  assert.match(teachProblemLine(asked), /\(q-estimate-alexnet, an estimate\)/)
  // a prediction is titled as a guess by the public builder, and its reveal is required (partSteps)
  const made = partsFromDraft({ title: 'T', overview: { steps: [] }, sections: [{ title: 'S', steps: [
    { kind: 'predict', prompt: 'Who launched it?', choices: ['The Soviet Union', 'The United States'], answer: 'The Soviet Union', reveal: 'The Soviet Union, in 1957.', citeIds: ['a1'] },
    { kind: 'predict', prompt: 'Who landed?', choices: ['A', 'B'], answer: 'A' },
  ], check: { questions: [] } }], finale: { headline: 'Done' } }, { sources: { artifacts: [{ id: 'a1', url: 'https://example.org/a', title: 'A', type: 'page', date: '1957' }], quotes: [], videos: [] } })
  const predicts = made.parts.flatMap((p) => p.steps).filter((s) => s.kind === 'predict')
  assert.deepEqual(predicts.map((s) => s.title), ['Your guess'], 'a prediction with no reveal is dropped')
})

test('what a question needs: every fact it names, every date and number its answer is; a worked-out answer needs its facts', () => {
  assert.equal(monthLabel(ym(2024, 7)), 'July 2024')
  const place = answerTokens({ type: 'place', unit: 'month', prompt: 'A customer asks in March 2026. When is each deadline?', chips: [{ label: 'Arrives', at: ym(2026, 3) }, { label: 'Due', at: ym(2026, 4) }] })
  assert.deepEqual(place.map((t) => t.label), ['Due: April 2026'], 'a date the prompt gives is not asked')
  assert.ok(place[0].any.includes('Apr 2026') && place[0].any.includes('2026-04'))
  assert.ok(numberVariants(175e9).includes('175 billion'))
  assert.ok(numberVariants(1207959552).includes('1.2 billion'))
  assert.ok(numberVariants(7).includes('seven'))
  assert.deepEqual(answerTokens({ type: 'estimate', answer: 729, derive: true }), [], 'derive: worked out (27 x 27), only its facts are needed')
  assert.deepEqual(answerTokens({ type: 'single', prompt: 'Which year?', answer: 'In 2005' }).map((t) => t.label), ['the answer: 2005'])
  // the bigram table's size is 27 x 27: marked derive, it passes; the same question asking for the number written out fails
  const e = entryOf('bigrams-to-mlp')
  const path = structuredClone(e.steps)
  const q = path.find((s) => s.stepId === 'check-bigrams').questions.find((x) => x.type === 'estimate')
  assert.equal(q.derive, true)
  delete q.derive
  const out = compileCourse(e.script, { path })
  const problems = teachBeforeTest(out, { script: e.script, path }).problems
  assert.ok(problems.some((p) => p.stepId === 'c-check-bigrams' && p.missing.some((m) => m.text === 'the answer 729')))
})

// ---- the 2026-12-10 learner replays: what the token gate missed, and the rules that catch it now ---------------------

/** The compiled course with every drawn note that says `words` taken off its slate (as if the room never drew it). */
const without = (out, words) => ({ ...out, slates: out.slates.map((s) => ({ ...s, nodes: s.nodes.filter((n) => !String(n.text || '').toLowerCase().includes(words.toLowerCase())) })) })

test('a match names each pair\'s fact: the room draws it and the gate checks it (git status, SPF vs DKIM, 2026-12-10)', () => {
  assert.deepEqual(factIdsOf({ factId: 'a', factIds: ['b'], pairs: [{ item: 'x', target: 'y', factId: 'c' }, { item: 'z', target: 'w' }] }), ['a', 'b', 'c'])
  // Git for teams: "git status" was scored at stop 17 but never taught; its pair now names track-f5, so the room draws it
  const git = entryOf('git-for-teams')
  const room = keyFactsByExhibit(git.script, git.steps).get('x-tracking-changes')
  assert.ok(room.includes('git status shows the status of a repository.'), 'the lesson room draws the pair\'s fact')
  const bare = gate(git, without(compiled(git), 'git status shows the status')).problems.filter((p) => p.stopId === 'c-check-tracking-changes')
  assert.equal(bare.length, 3, 'without it on the slate, the match fails the gate, and so do the two that later attempts ask')
  assert.deepEqual(bare[0].missing.filter((m) => m.kind === 'fact').map((m) => m.id), ['track-f5'])
  // Secure your startup: SPF and DKIM were a coin flip (only DMARC drawn); each pair names its own fact now
  const startup = entryOf('secure-your-startup')
  const hosting = keyFactsByExhibit(startup.script, startup.steps).get('x-web-host-email').join(' ')
  for (const words of ['SPF verifies', 'DKIM puts a digital signature', 'DMARC verifies']) assert.ok(hosting.includes(words), words)
  const noSpf = gate(startup, without(compiled(startup), 'SPF verifies that a mail server')).problems
  assert.ok(noSpf.some((p) => p.stopId.startsWith('c-check-web-host-email') && p.missing.some((m) => m.id === 'em-f1')), JSON.stringify(noSpf.map(teachProblemLine)))
})

test('a guess teaches only what its reveal says: a reveal naming one example of a fact does not teach the whole fact (2026-12-10)', () => {
  // incident response: the reveal named only the sign-in, yet the check scored "a software update is installed" as an event
  const e = entryOf('incident-response')
  const facts = lessonFacts(e.steps)
  const guess = e.script.steps.find((s) => s.id === 'q-predict-login')
  assert.deepEqual(revealedFactIds(guess, facts), ['inc-f1'], 'the reveal states the whole fact now')
  const old = { ...guess, reveal: 'A sign-in attempt is NIST\'s own example of an event. It becomes part of an incident only when analysis shows it put information or systems at risk without authority.' }
  assert.deepEqual(revealedFactIds(old, facts), [], 'the old reveal said one example, not the fact')
  // the guess comes after its room now (owner 2026-12-13), so the room draws the whole fact whatever the reveal says;
  // put back before the room with the old reveal, the guess itself fails, and so does the check that rests on it
  const steps = e.script.steps.filter((s) => s.id !== 'q-predict-login')
  steps.splice(steps.findIndex((s) => s.id === 'x-incidents'), 0, old)
  const script = { ...e.script, steps }
  const problems = gate(e, compiled(e, script), script).problems
  assert.ok(problems.some((p) => p.stepId === 'q-predict-login' && p.guess === 'predict'), 'the guess before its room fails')
  assert.ok(problems.filter((p) => p.stopId === 'c-check-incidents').some((p) => p.missing.some((m) => m.kind === 'fact' && m.id === 'inc-f1')), 'the old course fails the gate at its check')
  // a course with no fact list (a public course) still trusts its guesses' ids
  assert.deepEqual(revealedFactIds({ kind: 'predict', reveal: 'Yes.', factId: 'p-1' }), ['p-1'])
  // a pipeline before its room counted as teaching the facts its pieces named (rw-f1, "phishing or scam emails")
  const startup = entryOf('secure-your-startup')
  const path = startup.script.steps.find((s) => s.id === 'q-attack-path')
  assert.ok(startup.script.steps.indexOf(path) > startup.script.steps.findIndex((s) => s.id === 'x-ransomware'), 'the practice comes after its room now')
})

test('a practice station\'s facts are drawn in their room: no practice timeline asks a year no room showed (2026-12-10)', () => {
  // incident response: the guide's history timeline asked 2012 and 2014, never drawn (they were no scored question's)
  const e = entryOf('incident-response')
  const room = keyFactsByExhibit(e.script, e.steps).get('x-life-cycle').join(' ')
  assert.ok(room.includes('August 2012') && room.includes('Act of 2014'), room)
  // and a guess after its room has its answer drawn there first (owner 2026-12-13: never ask what was not covered)
  const ai = entryOf('ai-2010-2026')
  assert.ok(keyFactsByExhibit(ai.script, ai.steps).get('x-alexnet').join(' ').includes('15.3'))
})

test('every match pair in a built-in course names the fact it rests on, so the room draws it and the gate checks it', () => {
  const bare = []
  for (const e of LIBRARY_COURSES) for (const step of e.steps.filter((s) => s.kind === 'check')) for (const q of step.questions) {
    if (q.type === 'match') for (const p of q.pairs) if (!p.factId) bare.push(`${e.slug} ${step.stepId}: "${p.item}"`)
  }
  assert.deepEqual(bare, [])
})

test('every built-in course passes teach before you test (the 16 public courses on PROD and the 3 corpus additions of 2026-12-08)', () => {
  assert.equal(LIBRARY_COURSES.length, 19)
  for (const e of LIBRARY_COURSES) {
    const { checked, problems } = gate(e)
    assert.ok(checked >= 9, `${e.slug}: its graded questions are read (${checked})`)
    assert.deepEqual(problems.map(teachProblemLine), [], e.slug)
  }
})

test('a scrap of taught words proves nothing: a public question naming "the race" still needs its answer shown first', () => {
  const script = { steps: [
    { id: 'x-sputnik', kind: 'exhibit', title: 'Sputnik 1', whatChanged: 'The race began.' },
    { id: 'c-1', kind: 'check', interactionId: 'c-1', question: { type: 'single', prompt: 'Who landed first on the Moon?', choices: ['Apollo 11 astronauts', 'Luna crew'], answer: 'Apollo 11 astronauts', taughtAs: 'The race' } },
  ] }
  const compiledStub = { tour: { steps: [{ id: 'x-sputnik', kind: 'exhibit' }, { id: 'c-1', kind: 'check' }] }, slates: [{ nodes: [{ id: 'x-sputnik__story', text: 'The race began.' }] }] }
  const { problems } = teachBeforeTest(compiledStub, { script })
  assert.deepEqual(problems.map((p) => p.missing.map((m) => m.kind)), [['unnamed', 'token']], 'its words and its number (11) were never shown')
  // the same question naming the sentence that says its answer passes once that sentence is on the slate
  const taught = { steps: [{ ...script.steps[0], whatChanged: 'Apollo 11 astronauts landed first on the Moon.' }, { ...script.steps[1], question: { ...script.steps[1].question, taughtAs: 'Apollo 11 astronauts landed first on the Moon.' } }] }
  const shown = { ...compiledStub, slates: [{ nodes: [{ id: 'x-sputnik__story', text: 'Apollo 11 astronauts landed first on the Moon.' }] }] }
  assert.deepEqual(teachBeforeTest(shown, { script: taught }).problems, [])
})

test('the quality checklist: teach-before-test on the compiled tour, a refusing item outside the catalog bar (owner 2026-12-13)', () => {
  const e = entryOf('ai-literacy-at-work')
  const out = compiled(e)
  const pass = courseQuality({ script: e.script, minutes: 30, compiled: out, path: e.steps, library: true }).items.find((i) => i.id === 'teach-before-test')
  assert.equal(pass.pass, true)
  const bare = { ...out, slates: out.slates.map((s) => ({ ...s, nodes: s.nodes.filter((n) => !n.id.startsWith('x-when-it-applies__fact')) })) }
  const item = teachItem(bare, { script: e.script, path: e.steps })
  assert.equal(item.pass, false)
  assert.match(item.detail, /stop 13 \(c-check-article-4 question 2\)/)
  assert.match(item.fixHint, /A guess counts too/)
  // a course never asks what that run has not taught: not published at all, link only or public, until it is fixed
  assert.equal(isListingItem('teach-before-test'), false)
  const bar = qualityBar({ items: [item] })
  assert.deepEqual([bar.usable, bar.meetsBar, bar.blocking.map((i) => i.id)], [false, false, ['teach-before-test']], 'it is refused, not published link only')
})

test('the public builder teaches first and says so: a timeline asking a date no room showed gets it as a key fact', async () => {
  const verified = await createSourceVerifier({ fetchUrl: async (url) => webFetch(url), sleep: async () => {} }).verifySources(CANDIDATES)
  const sources = confirmedSources(verified)
  const d = structuredClone(DRAFT)
  // the first section's check asks when Apollo 11 landed, a section before the Apollo room
  d.sections[0].check.questions.push({ type: 'place', prompt: 'When did these happen?', chips: [{ label: 'Sputnik 1', at: 1957 }, { label: 'Apollo 11', at: 1969 }], citeIds: ['a4', 'a1'] })
  const parts = partsFromDraft(d, { sources }).parts
  const untaught = (ps) => {
    const made = scriptFrom(ps, { sources })
    return teachBeforeTest(compileDraft(made.script, made.path).compiled, { script: made.script, path: made.path }).problems
  }
  assert.ok(untaught(parts).some((p) => p.missing.some((m) => m.text === 'Apollo 11: 1969')))
  const out = teachFirst(parts, { sources, minutes: 10 })
  assert.ok(!untaught(out.parts).some((p) => p.missing.some((m) => m.text === 'Apollo 11: 1969')))
  const sputnik = out.parts.flatMap((p) => p.steps).find((s) => s.kind === 'exhibit' && s.title === 'Sputnik 1')
  assert.ok(sputnik.keyFacts.includes('Apollo 11: 1969.'))
  const change = out.taught.find((t) => t.line === 'Apollo 11: 1969.')
  assert.deepEqual([change.sectionId, change.exhibit], ['s1', 'Sputnik 1'])
  // the explanation, released only once a learner answers, is never copied onto the slate
  assert.ok(!JSON.stringify(out.parts).includes('"October 1957."') || JSON.stringify(parts).includes('"October 1957."'))
  for (const p of out.parts) for (const s of p.steps) for (const fact of s.keyFacts || []) assert.ok(!['October 1957.', 'The landing was in 1969.'].includes(fact))
  const said = taughtFirstNote(out.taught, out.parts.map((p) => ({ sectionId: p.sectionId, title: p.title })))
  assert.match(said, /^So no question asks about something before the course teaches it, I made /)
  assert.match(said, /in "The start of the race", "Sputnik 1" now says "Apollo 11: 1969\."/)
  // a course with nothing to mend comes back as it was
  assert.deepEqual(teachFirst(out.parts, { sources, minutes: 10 }).taught, [])
  // a question that names nothing taught finds the earlier sentence that says its answer
  const found = teachingSentence({ type: 'single', prompt: 'What did it start?', answer: 'The space race' }, [{ title: 'Sputnik 1', whatChanged: 'A satellite circled the Earth.', whyItMattered: 'It started the space race.' }])
  assert.deepEqual(found && [found.exhibit.title, found.sentence], ['Sputnik 1', 'It started the space race.'])
  assert.equal(teachingSentence({ type: 'truefalse', prompt: 'Sputnik carried people.', answer: false }, [{ whatChanged: 'Sputnik carried people.' }]), null, 'a false statement is never "taught" by a sentence')
  assert.ok(BUILDER_KINDS.length > 0)
})

// TEST walk C (2026-12-13, v2.35.0): the agent's own default draft failed its teach-before-test item through the
// matcher: "Pad 39A" was read as not teaching the 39 its answer holds, and "two and a half hours" as not teaching 2.5.
test('the matcher reads numbers as people write them: inside a name, in words, as fractions and with units; never looser than the fact', () => {
  const single = (answer, prompt = 'Which one?') => answerTokens({ type: 'single', prompt, answer })
  const taught = (seen, tokens) => tokens.every((token) => tokenTaught(seen, token))
  // a number glued to letters is a name: the name is what must be taught
  const pad = single('Pad 39A at Kennedy Space Center in Florida', 'Where did Apollo 11 launch from?')
  assert.deepEqual(pad.map((t) => t.label), ['the answer: 39A'])
  assert.ok(taught('apollo 11 lifted off from pad 39a at kennedy space center', pad))
  assert.ok(taught('it left from pad 39-a', pad))
  assert.ok(!taught('it left from pad 39b at kennedy', pad), 'another pad does not teach 39A')
  assert.ok(!taught('launch complex 39 at kennedy', pad), '39 alone does not teach the name 39A')
  assert.ok(!taught('it took 39 hours', pad))
  // spelled-out numbers and fractions
  const hours = single('2.5', 'For how many hours did they walk on the Moon?')
  assert.ok(taught('armstrong and aldrin walked outside for about two and a half hours', hours))
  assert.ok(taught('they walked for 2 1/2 hours', hours))
  assert.ok(taught('they walked for 2½ hours', hours))
  assert.ok(taught('a two-and-a-half-hour walk', hours))
  assert.ok(!taught('they walked for two hours', hours), 'two hours does not teach 2.5')
  assert.ok(!taught('they walked for 25 hours', hours))
  assert.ok(!taught('they walked for three and a half hours', hours))
  assert.ok(!taught('in the second half of the walk they rested', single('0.5')), 'the bare word half teaches no number')
  assert.ok(taught('one half of the crew stayed in orbit', single('0.5')))
  assert.deepEqual(numberWords(363), ['three hundred sixty-three', 'three hundred and sixty-three', 'three hundred sixty three', 'three hundred and sixty three'])
  assert.ok(numberVariants(21).includes('twenty-one'))
  assert.ok(numberVariants(1969).includes('one thousand nine hundred sixty-nine'))
  assert.ok(taught('the saturn v stood three hundred sixty-three feet tall', single('363 feet')))
  assert.ok(!taught('the saturn v stood three hundred sixty feet tall', single('363 feet')))
  // a unit written right after the number, as a page abbreviates it
  assert.ok(taught('the saturn v stood 363ft tall', single('363 feet')))
  assert.ok(taught('the walk lasted 2.5h', hours))
  assert.ok(taught('it launched on july 16th', single('July 16')))
  assert.ok(taught('a 40min bake', answerTokens({ type: 'estimate', answer: 40 })))
  assert.ok(!taught('the 1960s were busy', single('1960')), 'a decade does not teach its first year')
  assert.ok(!taught('a 5g network', single('5')), 'a name like 5G is not a unit')
  // an answer written with a unit glued to it is the number
  assert.deepEqual(single('363ft').map((t) => t.label), ['the answer: 363'])
  // part of a longer number never teaches the shorter one (review 2026-12-13: the spelled-out hundreds and the
  // fractions taught 300 wherever a page said 363, and 2 wherever it said 2 1/2)
  assert.ok(!taught('the saturn v stood three hundred sixty-three feet tall', single('300')), '363 does not teach 300')
  assert.ok(!taught('three hundred and sixty-three feet', single('300')))
  assert.ok(!taught('about two thousand five hundred people came', single('2000')))
  assert.ok(!taught('they walked for two and a half hours', single('2')), 'two and a half does not teach 2')
  assert.ok(!taught('they walked for 2 1/2 hours', single('2')))
  assert.ok(!taught('they walked for 2½ hours', single('2')))
  assert.ok(!taught('twenty-one people came', single('20')))
  assert.ok(taught('three hundred and sixty-three feet', single('363')))
  assert.ok(taught('three hundred feet', single('300')))
  // one capital letter glued to a number is a name even when its small letter is a unit ("39B" is a pad, "2.5h" hours)
  const padB = single('Pad 39B', 'Where did Apollo 10 launch from?')
  assert.deepEqual(padB.map((t) => t.label), ['the answer: 39B'])
  assert.ok(!taught('launch complex 39 at kennedy', padB), '39 alone does not teach the name 39B')
  assert.ok(taught('apollo 10 left from pad 39b', padB))
  assert.ok(taught('it cost 2 billion dollars', single('$2B', 'What did it cost?')), 'a capital B may still mean billion')
  // light stemming, for a question that names nothing taught: its answer's words in another form still count
  assert.equal(teachStem('launched'), 'launch')
  assert.equal(teachStem('launching'), 'launch')
  assert.equal(teachStem('rockets'), 'rocket')
  assert.equal(teachStem('stories'), 'story')
  assert.equal(teachStem('glass'), 'glass')
  assert.equal(teachStem('moon'), 'moon')
})

test('stems count for an unnamed answer; a screen that does not teach the fact still fails', () => {
  const problems = (keyFacts) => {
    const entry = fixtureEntry()
    const script = entry.script
    script.steps.find((x) => x.id === 'e3').keyFacts = keyFacts
    script.steps.find((x) => x.id === 'c2').question = { type: 'single', prompt: 'What did the engines do?', choices: ['Launched rockets', 'Nothing at all'], answer: 'Launched rockets' }
    return teachBeforeTest(compileCourse(script, { path: entry.steps }), { script, path: entry.steps }).problems.filter((p) => p.stepId === 'c2')
  }
  assert.deepEqual(problems(['The engines launch a rocket.']), [], '"launch a rocket" teaches "launched rockets"')
  assert.equal(problems(['The crew ate breakfast and waved.']).length, 1, 'a screen that does not say it still fails')
})
