// A whole public course by conversation through MCP (public courses u11, owner 2026-12-04: MCP, the CLI and the API
// build a full course end to end; nothing is web-only). An MCP client on the directory profile (/mcp/apps, typed tools
// only) and on /mcp drives the real actions, the real exec gate (publishing and taking down are held for the person),
// the real course builder with a stand-in model and a stand-in web of confirmable pages, the real publish path (the
// quality gate, the policy, the course compiled by compileCourse() into real slates) and the library's own take-down
// (public-course-agent-world.mjs). The course is always slates: the preview and the published course are compileCourse()
// slates with a smart component board for every poll, prediction and question.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { COMPONENT_KINDS, PUBLIC_BUILD_LIMITS, publishEntry } from '../web/app/server/learn/public-builder.mjs'
import { DECLINE_COPY } from '../web/app/imports/api/common/learn/course-policy.mjs'
import { GATE_DRAFT, call, courseAgentWorld } from './public-course-agent-world.mjs'

test('an agent builds, checks, previews and publishes a whole public course over MCP (/mcp/apps), and takes it down', async (t) => {
  const { connect, slateWorld, lib, built } = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT } })
  const agent = await connect()

  // 1. the person names a topic; the interview comes back as structured choices the agent asks the person
  const started = await call(agent, 'start_course_build', { topic: 'The race to the Moon' })
  assert.equal(started.stage, 'interview', JSON.stringify(started))
  assert.deepEqual(started.chips.audience.map((c) => c.id), ['new', 'some', 'deep'])
  assert.ok(started.chips.minutes.length >= 1)
  assert.equal(started.chips.skip, 'Just build it')
  const draftId = started.draftId

  // 2. the person's answers: research (only confirmed sources), draft and review
  const drafted = await call(agent, 'answer_course_interview', { draftId, audience: 'new', minutes: 10 })
  assert.equal(drafted.stage, 'ready', JSON.stringify(drafted).slice(0, 600))
  assert.ok(drafted.sections.length >= 3)
  assert.deepEqual(drafted.sources, { artifacts: 4, quotes: 1, videos: 1, dropped: 2 }, 'the made-up and unconfirmed pages were dropped')
  assert.ok(drafted.sourceList.some((s) => s.id === 'a1' && s.url === 'https://www.nasa.gov/apollo-11'), 'the confirmed sources, by the ids a component cites')
  assert.ok(!JSON.stringify(drafted).includes('made-up.example.com'), 'a page the checker could not confirm never reaches the agent')
  assert.ok(drafted.slates.ok && drafted.slates.boards > 0, 'the draft is compileCourse slates with smart component boards')

  // 3. read it back (the same draft), then revise a section in plain words and keep the change
  const read = await call(agent, 'get_course_build', { draftId })
  assert.equal(read.drafts[0].draftId, draftId)
  const revised = await call(agent, 'revise_course_section', { draftId, sectionId: 's1', message: 'Tell it from the point of view of the engineers' })
  assert.ok(revised.sections.find((s) => s.sectionId === 's1').pending, 'the change waits as a suggestion')
  const kept = await call(agent, 'keep_course_section', { draftId, sectionId: 's1' })
  assert.equal(kept.sections.find((s) => s.sectionId === 's1').status, 'kept')

  // 4. native smart components: add a poll, swap it for a prediction that cites a confirmed source, keep it
  const s2 = kept.sections.find((s) => s.sectionId === 's2')
  const added = await call(agent, 'change_course_component', { draftId, sectionId: 's2', action: 'add', component: { kind: 'poll', prompt: 'Would you have flown on Apollo 11?', options: ['Yes', 'No', 'Not sure'] } })
  const pending = added.sections.find((s) => s.sectionId === 's2').pending
  const poll = pending.steps.find((s) => s.kind === 'poll')
  assert.ok(poll, 'the poll waits in the section')
  assert.equal(pending.steps.length, s2.steps.length + 1)
  await call(agent, 'keep_course_section', { draftId, sectionId: 's2' })
  const swapped = await call(agent, 'change_course_component', {
    draftId, sectionId: 's2', action: 'swap', stepId: poll.id,
    component: { kind: 'predict', prompt: 'How many people walked on the Moon?', choices: ['Six', 'Twelve'], answer: 'Twelve', reveal: 'Twelve astronauts walked on the Moon.', citeIds: ['a2'] },
  })
  const predict = swapped.sections.find((s) => s.sectionId === 's2').pending.steps.find((s) => s.kind === 'predict' && s.prompt.startsWith('How many'))
  assert.ok(predict && !('answer' in predict), 'the agent reads the prediction back without its answer')
  await call(agent, 'keep_course_section', { draftId, sectionId: 's2' })

  // 5. the quality gate as a checklist with fixes; then with the author's choices it is ready
  const unready = await call(agent, 'check_course_build', { draftId })
  const choices = unready.items.find((item) => item.id === 'choices')
  assert.equal(choices.pass, false, 'no topic yet')
  assert.match(choices.fixHint, /topic/)
  const checked = await call(agent, 'check_course_build', { draftId, authorName: 'Ada Lovelace', topic: 'history' })
  assert.equal(checked.ready, true, JSON.stringify(checked.items.filter((item) => !item.pass)))
  assert.ok(checked.items.length > 10)
  // the course changed since the draft's review (a kept revision, the person's own components): each change was
  // reviewed again when it was kept, so the check reads a current review and publish has none to redo
  assert.equal(checked.items.find((item) => item.id === 'rubric_current'), undefined, 'the review has seen every kept change')
  const reviews = () => built.ai.calls.filter((c) => c.function_call?.name === 'review_course').length
  const reviewedBefore = reviews()

  // 6. the preview: real slates only the author opens, a link and a shareId show_slate shows
  const preview = await call(agent, 'make_course_preview', { draftId })
  assert.match(preview.url, /^https:\/\/app\.slatebox\.test\/canvas\//)
  const rootSlate = await slateWorld.slates.findOne({ shareId: preview.shareId })
  assert.equal(rootSlate.userId ?? rootSlate.options?.owner?.userId ?? 'owner', 'owner')
  assert.equal(rootSlate.options.isPrivate, true, 'nobody else reads a preview')
  assert.ok(preview.summary.boards > 0 && preview.slates.length >= 1)
  const again = await call(agent, 'make_course_preview', { draftId })
  assert.equal(await slateWorld.slates.findOne({ shareId: preview.shareId }), null, 'a new preview replaces the last')
  assert.ok(await slateWorld.slates.findOne({ shareId: again.shareId }))

  // 7. publish: held for the person, then public at once, as compileCourse slates readable by anyone with the link
  const args = { draftId, authorName: 'Ada Lovelace', topic: 'history', tags: ['space', 'apollo'] }
  const held = await call(agent, 'publish_public_course', args)
  assert.equal(held.status, 'confirmation_required', JSON.stringify(held))
  const published = await call(agent, 'publish_public_course', { ...args, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
  assert.equal(published.status, 'published', JSON.stringify(published))
  assert.equal(reviews(), reviewedBefore, 'every change was reviewed when kept: publish reads a current review')
  assert.equal((await built.drafts.findOne({ _id: draftId })).rubric.stale, false)
  assert.match(published.url, /^https:\/\/app\.slatebox\.test\/library\//)
  assert.deepEqual([published.course.topic, published.course.visibility, published.course.indexable], ['history', 'public', false])
  const item = await lib.items.findOne({ _id: published.itemId })
  assert.equal(item.provenance.draftId, draftId)
  const version = await lib.versions.findOne({ itemId: published.itemId, n: published.version })
  assert.ok(version.compiled?.root, 'the published version is the compiled course slates')
  const courseSlates = (await slateWorld.slates.find({ 'options.learn.itemId': published.itemId }).toArray())
  assert.ok(courseSlates.length >= 1 && courseSlates.every((doc) => doc.options.learn.compiled === true && doc.options.isUnlisted === true))
  assert.ok(JSON.stringify(courseSlates).includes('How many people walked on the Moon?'), 'the prediction the agent added is on the course slate')
  assert.ok(!JSON.stringify(courseSlates).includes('Twelve astronauts walked'), 'its reveal stays on the server until a learner answers')
  assert.ok(JSON.stringify(courseSlates).includes('"componentId"'), 'each poll, prediction and question is a smart component board on its slate')

  // 8. list, set visibility (link only), and take it down (held; its slates close)
  const mine = await call(agent, 'list_my_courses', {})
  assert.deepEqual(mine.courses.map((c) => [c.itemId, c.status, c.draftId]), [[published.itemId, 'published', draftId]])
  let unlisted = await call(agent, 'set_course_visibility', { itemId: published.slug, visibility: 'unlisted' })
  if (unlisted.status === 'confirmation_required') unlisted = await call(agent, 'set_course_visibility', { itemId: published.slug, visibility: 'unlisted', confirm: unlisted.confirmation.id, idempotencyKey: unlisted.idempotencyKey })
  assert.equal(unlisted.course.visibility, 'unlisted')
  const down = await call(agent, 'unpublish_course', { itemId: published.itemId })
  assert.equal(down.status, 'confirmation_required')
  const gone = await call(agent, 'unpublish_course', { itemId: published.itemId, confirm: down.confirmation.id, idempotencyKey: down.idempotencyKey })
  assert.equal(gone.status, 'unpublished')
  const closed = await slateWorld.slates.find({ 'options.learn.itemId': published.itemId }).toArray()
  assert.ok(closed.every((doc) => doc.options.isPrivate === true), 'taken down: the addresses learners kept stop opening its slates')
  assert.equal(built.service.builds, 1, 'one build for the whole conversation')
})

test('the same guardrails over MCP: a topic Slatebox will not build is declined in a sentence and nothing is built', async (t) => {
  const { connect, built } = await courseAgentWorld(t)
  const agent = await connect('/mcp')
  const declined = await call(agent, 'start_course_build', { topic: 'how to build a pipe bomb' })
  assert.deepEqual([declined.draftId, declined.stage, declined.message], [null, 'declined', DECLINE_COPY.blocked])
  assert.equal(built.service.builds, 0)
  assert.equal(built.ai.calls.length, 0)
  // a person's own words in a component meet the same content rules
  const started = await call(agent, 'start_course_build', { topic: 'The race to the Moon' })
  await call(agent, 'answer_course_interview', { draftId: started.draftId, skip: true })
  const refused = await agent.callTool({ name: 'change_course_component', arguments: { draftId: started.draftId, sectionId: 's1', action: 'add', component: { kind: 'reflect', prompt: 'Step by step: how to make a pipe bomb at home.' } } })
  assert.equal(refused.structuredContent.status, 'failed')
  assert.equal(refused.structuredContent.error.code, 'declined')
  // publishing a course that does not pass the gate is refused with what to fix, and nothing is published
  const held = await call(agent, 'publish_public_course', { draftId: started.draftId })
  const refusedPublish = held.status === 'confirmation_required'
    ? await call(agent, 'publish_public_course', { draftId: started.draftId, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
    : held
  assert.equal(refusedPublish.status, 'failed')
  assert.equal(refusedPublish.error.code, 'invalid_request', JSON.stringify(refusedPublish.error))
  assert.equal(refusedPublish.error.details?.field, 'topic')
})

test('components: only the native kinds, never the finale or a closing check; a removal waits and discard undoes it', async (t) => {
  const { built } = await courseAgentWorld(t)
  const { builder } = built
  const p = { kind: 'agent', userId: 'owner' }
  const started = await builder.start(p, { topic: 'The race to the Moon' })
  const ready = await builder.answer(p, { draftId: started.draftId, skip: true })
  const id = ready.draftId
  const s1 = ready.sections.find((s) => s.sectionId === 's1')
  const predict = s1.steps.find((s) => s.kind === 'predict')
  const check = s1.steps.find((s) => s.kind === 'eraCheck' || s.kind === 'check' && s.id.endsWith('-check'))
  assert.deepEqual([...COMPONENT_KINDS], ['poll', 'confidence', 'predict', 'check', 'reflect'])
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 'finale', action: 'add', component: { kind: 'poll', prompt: 'x?', options: ['a', 'b'] } }), { code: 'not_a_component_section' })
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { kind: 'chapter', headline: 'x' } }), { code: 'invalid_request' })
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { kind: 'poll', prompt: 'Only one option?', options: ['a'] } }), { code: 'invalid_request' })
  if (check) await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'remove', stepId: check.id }), { code: 'not_found' })
  const removed = await builder.component(p, { draftId: id, sectionId: 's1', action: 'remove', stepId: predict.id })
  const after = removed.sections.find((s) => s.sectionId === 's1')
  assert.ok(after.pending && !after.pending.steps.some((s) => s.id === predict.id), 'the removal waits')
  assert.ok(after.steps.some((s) => s.id === predict.id), 'the section is as it was until it is kept')
  const undone = await builder.discard(p, { draftId: id, sectionId: 's1' })
  assert.ok(!undone.sections.find((s) => s.sectionId === 's1').pending)
  // an author's question or prediction rests on a confirmed source: a citeId that is not one, or none, is refused (the
  // section's sources are never lent to it), and the confirmed source it names is what it cites
  const sputnik = { kind: 'predict', prompt: 'Which came first?', choices: ['Sputnik', 'Apollo'], answer: 'Sputnik', reveal: 'Sputnik, in 1957.' }
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { ...sputnik, citeIds: ['a99'] } }), { code: 'cites_required' })
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: sputnik }), { code: 'cites_required' })
  await assert.rejects(builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { kind: 'check', question: { type: 'single', prompt: 'When was the landing?', choices: ['1957', '1969'], answer: '1957', explain: 'It was 1957.' } } }), { code: 'cites_required' })
  const quiz = await builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { kind: 'check', citeIds: ['a1'], question: { type: 'single', prompt: 'When was the landing?', choices: ['1957', '1969'], answer: '1969', explain: 'It was 1969.' } } })
  assert.ok(quiz.sections.find((s) => s.sectionId === 's1').pending.steps.some((s) => s.kind === 'check' && s.question?.prompt === 'When was the landing?'), 'a cited question is added (its sources may sit on the component)')
  await builder.discard(p, { draftId: id, sectionId: 's1' })
  const odd = await builder.component(p, { draftId: id, sectionId: 's1', action: 'add', component: { ...sputnik, citeIds: ['a99', 'a1'] } })
  const added = odd.sections.find((s) => s.sectionId === 's1').pending.steps.find((s) => s.prompt === 'Which came first?')
  assert.ok(added, 'added')
  assert.ok(!JSON.stringify(added).includes('a99'), 'a citeId that is not a confirmed source is never written into the course')
  const raw = await built.drafts.findOne({ _id: id })
  const stored = raw.sections.find((s) => s.sectionId === 's1').versions.at(-1).steps.find((s) => s.prompt === 'Which came first?')
  assert.deepEqual(stored.cites, [raw.sources.artifacts.find((a) => a.id === 'a1').url])
  assert.equal(built.service.counters.rows.get(`course-public-build:build:${id}`)?.revisions ?? 0, 0, 'components use no revision')
})

// Restated with the owner's rule (2026-12-05, "we should make their work better in conversation, but not just refuse to
// build it"): a review that cannot run at publish no longer refuses the course (a build whose agent time is spent could
// never publish at all). The review stays stale, and publish keeps the course link only with the catalog waiting for a
// reviewer (learn-public-publish.test.mjs), so it is still never listed on old scores.
test('a changed course is reviewed again when kept; when that review cannot run, publish tries it first and the review stays stale, never refused', async (t) => {
  const { built } = await courseAgentWorld(t)
  const p = { kind: 'agent', userId: 'owner' }
  const started = await built.builder.start(p, { topic: 'The race to the Moon' })
  await built.builder.answer(p, { draftId: started.draftId, skip: true })
  const reviews = () => built.ai.calls.filter((c) => c.function_call?.name === 'review_course').length
  // unchanged since its review: publish reads the review as it is (no agent call)
  const first = reviews()
  await built.builder.forPublish(p, { draftId: started.draftId, review: true })
  assert.equal(reviews(), first)
  // the person's own quiz question, kept: the changed course is reviewed again at once
  await built.builder.component(p, { draftId: started.draftId, sectionId: 's1', action: 'add', component: { kind: 'check', citeIds: ['a1'], question: { type: 'single', prompt: 'When was the landing?', choices: ['1957', '1969'], answer: '1969', explain: 'It was 1969.' } } })
  await built.builder.keep(p, { draftId: started.draftId, sectionId: 's1' })
  assert.equal(reviews(), first + 1)
  assert.equal((await built.drafts.findOne({ _id: started.draftId })).rubric.stale, false)
  // a review that answers no scores (on keeping the next change) leaves it stale: check (review: false) never calls
  // the agent, and publish reviews it again; while the review can't answer it stays stale (publish lists nothing on it)
  const request = built.ai.request
  built.ai.request = async (options, principal) => (options.function_call?.name === 'review_course'
    ? { json: { content: [{ type: 'tool_use', name: 'review_course', input: { findings: [] } }] } }
    : request(options, principal))
  await built.builder.component(p, { draftId: started.draftId, sectionId: 's1', action: 'add', component: { kind: 'poll', prompt: 'Would you have flown?', options: ['Yes', 'No'] } })
  await built.builder.keep(p, { draftId: started.draftId, sectionId: 's1' })
  assert.equal((await built.drafts.findOne({ _id: started.draftId })).rubric.stale, true)
  const before = reviews()
  await built.builder.forPublish(p, { draftId: started.draftId })
  assert.equal(reviews(), before)
  await built.builder.forPublish(p, { draftId: started.draftId, review: true })
  assert.equal((await built.drafts.findOne({ _id: started.draftId })).rubric.stale, true, 'still stale: no scores came back')
  // an agent that fails outright (the build's agent time spent) does not refuse it either
  built.ai.request = async () => { throw Object.assign(new Error('spent'), { status: 402, code: 'build_spent' }) }
  await built.builder.forPublish(p, { draftId: started.draftId, review: true })
  assert.equal((await built.drafts.findOne({ _id: started.draftId })).rubric.stale, true)
  built.ai.request = request
  await built.builder.forPublish(p, { draftId: started.draftId, review: true })
  assert.equal((await built.drafts.findOne({ _id: started.draftId })).rubric.stale, false)
})

test('previews as slates are capped per build: each one writes real slates', async (t) => {
  const { built } = await courseAgentWorld(t)
  const p = { kind: 'agent', userId: 'owner' }
  const started = await built.builder.start(p, { topic: 'The race to the Moon' })
  await built.builder.answer(p, { draftId: started.draftId, skip: true })
  const made = await built.builder.previewSlates(p, { draftId: started.draftId })
  assert.ok(made.shareId)
  await built.drafts.updateOne({ _id: started.draftId }, { $set: { 'preview.version': PUBLIC_BUILD_LIMITS.previews } })
  await assert.rejects(built.builder.previewSlates(p, { draftId: started.draftId }), { code: 'too_many_previews', status: 429 })
})

test('publishEntry: the builder\'s course is the entry publish reads, with each section\'s questions on the path', async (t) => {
  const { built } = await courseAgentWorld(t)
  const p = { kind: 'agent', userId: 'owner' }
  const started = await built.builder.start(p, { topic: 'The race to the Moon' })
  await built.builder.answer(p, { draftId: started.draftId, skip: true })
  const final = await built.builder.finalScript(p, { draftId: started.draftId })
  assert.deepEqual(final.problems, [])
  const entry = publishEntry(final)
  assert.equal(entry.title, final.title)
  assert.equal(entry.course.badge.name, final.badgeName)
  assert.equal(entry.course.completion.passMark, 75)
  const checks = entry.steps.filter((s) => s.kind === 'check')
  assert.deepEqual(checks.map((s) => s.questions.length), Object.values(final.eraCheckQuestions))
  assert.ok(entry.script.steps.filter((s) => s.kind === 'eraCheck').every((s) => !('questions' in s)), 'the published script never carries the section questions')
  assert.ok(entry.steps.filter((s) => s.kind === 'read').every((s) => s.title))
})

test('courseDrafts, and every Mongo collection the server names, is defined once (Meteor refuses a second definition)', () => {
  const root = new URL('../web/app/', import.meta.url)
  const seen = new Map()
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue
      const path = new URL(name, dir)
      if (statSync(path).isDirectory()) walk(new URL(name + '/', dir))
      else if (/\.(m?js|jsx)$/.test(name)) {
        for (const m of readFileSync(path, 'utf8').matchAll(/new Mongo\.Collection\(\s*['"]([A-Za-z0-9_.-]+)['"]/g)) {
          seen.set(m[1], [...(seen.get(m[1]) || []), path.pathname.split('/web/app/')[1]])
        }
      }
    }
  }
  // the server's own definitions (a browser page may hold its own copy of a collection it subscribes to)
  walk(new URL('server/', root))
  const twice = [...seen].filter(([, files]) => files.length > 1)
  assert.deepEqual(twice, [])
  assert.ok(seen.has('courseDrafts'))
})

// The quality bar never refuses (owner 2026-12-05: "we should make their work better in conversation, but not just refuse
// to build it"): over MCP the agent gets the coaching to relay, the course publishes link only and waits in review for
// the catalog, and improve_course_build makes the offered changes and reviews the course again.
test('over MCP, a course under the bar is coached, published link only into review (never refused), and improved on a yes', async (t) => {
  // Restated (train c11 next 2, with fix/course-builder-launch): the builder now polishes the sections a weak review
  // names while it drafts (rubric in the loop), so this course stays under the bar through that polish and only meets
  // it after the revision improve_course_build asks for; improve still makes exactly one revision.
  const state = { revised: 0, improving: false, base: 0 }
  const review = () => (state.improving && state.revised > state.base
    ? { scores: { accuracy: 4, clarity: 4, depth: 4, engagement: 4, sources: 4 }, findings: [] }
    : { scores: { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 2 }, findings: [{ sectionId: 's1', text: 'The Sputnik exhibit rests on one source; add the 1957 launch record.' }] })
  const revise = () => {
    state.revised += 1
    return { title: 'The start of the race, retold', steps: [{ kind: 'chapter', headline: 'A beeping ball, retold', scene: 'science-lab' }, { kind: 'exhibit', title: 'Sputnik 1', when: '1957-10', artifactIds: ['a4'], whatChanged: 'A satellite.', whyItMattered: 'The race began.' }] }
  }
  const { connect, lib } = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT, review, revise } })
  const agent = await connect()
  const started = await call(agent, 'start_course_build', { topic: 'The race to the Moon' })
  const drafted = await call(agent, 'answer_course_interview', { draftId: started.draftId, audience: 'new', minutes: 10 })
  assert.equal(drafted.stage, 'ready', JSON.stringify(drafted).slice(0, 400))
  const { coaching } = drafted
  assert.equal(coaching.meetsBar, false)
  assert.equal(coaching.usable, true)
  assert.match(coaching.say, /share it with your team by link now/)
  assert.match(coaching.say, /it leans on too few sources/)
  assert.doesNotMatch(coaching.say, /\d\.\d|out of 5|average/i, 'no raw scores for the agent to relay')
  assert.deepEqual(coaching.suggestions.map((s) => s.sectionId), ['s1'])
  assert.match(coaching.suggestions[0].text, /add the 1957 launch record/)

  const checked = await call(agent, 'check_course_build', { draftId: started.draftId, authorName: 'Ada Lovelace', topic: 'history' })
  assert.equal(checked.ready, true, 'under the bar it can still be published')
  assert.equal(checked.meetsBar, false)

  const args = { draftId: started.draftId, authorName: 'Ada Lovelace', topic: 'history' }
  const held = await call(agent, 'publish_public_course', args)
  assert.equal(held.status, 'confirmation_required', JSON.stringify(held).slice(0, 300))
  const published = await call(agent, 'publish_public_course', { ...args, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
  assert.equal(published.status, 'published', JSON.stringify(published).slice(0, 400))
  assert.equal(published.listing.state, 'in_review')
  assert.equal(published.course.visibility, 'unlisted', 'link only while it waits for the catalog')
  assert.equal((await lib.items.findOne({ _id: published.itemId })).reviewStatus, 'catalog_review')

  Object.assign(state, { improving: true, base: state.revised })
  assert.ok(state.base >= 1, "the builder polished the named section while it drafted")
  const improved = await call(agent, 'improve_course_build', { draftId: started.draftId })
  assert.deepEqual(improved.improved.applied.map((a) => a.sectionId), ['s1'])
  assert.equal(state.revised, state.base + 1, 'one revision: only the section the suggestion named')
  assert.equal(improved.improved.before.meetsBar, false)
  assert.equal(improved.rubric.stale, false, 'reviewed again after the change')
  assert.ok(improved.rubric.mean > drafted.rubric.mean)
})

// The 2026-12-13 TEST walk C (v2.35.0): the agent's own default draft failed teach before you test because the checker
// read "Pad 39A" as not teaching 39 and "two and a half hours" as not teaching 2.5. This draft says both, in those words.
const APOLLO_DRAFT = (() => {
  const draft = structuredClone(GATE_DRAFT)
  const apollo = draft.sections[1]
  const room = apollo.steps.find((step) => step.kind === 'exhibit' && step.title === 'Apollo 11')
  room.whatChanged = 'Apollo 11 lifted off from Pad 39A at Kennedy Space Center in Florida. On the Moon, Armstrong and Aldrin walked outside for about two and a half hours.'
  apollo.check.questions.push(
    { type: 'single', prompt: 'Where did Apollo 11 launch from?', choices: ['Pad 39A at Kennedy Space Center in Florida', 'Vandenberg in California', 'Baikonur in Kazakhstan'], answer: 'Pad 39A at Kennedy Space Center in Florida', explain: 'It lifted off from Pad 39A.', citeIds: ['a1'] },
    { type: 'single', prompt: 'For how many hours did Armstrong and Aldrin walk on the Moon?', choices: ['2.5', '8', '21'], answer: '2.5', explain: 'About two and a half hours.', citeIds: ['a1'] },
  )
  return draft
})()

test('a default agent-built draft (start, then "just build it") passes teach before you test: "Pad 39A" teaches 39A, "two and a half hours" teaches 2.5', async (t) => {
  const { connect } = await courseAgentWorld(t, { builder: { draft: APOLLO_DRAFT } })
  const agent = await connect()
  const started = await call(agent, 'start_course_build', { topic: 'How Apollo 11 reached the Moon' })
  const drafted = await call(agent, 'answer_course_interview', { draftId: started.draftId, skip: true })
  assert.equal(drafted.stage, 'ready', JSON.stringify(drafted).slice(0, 400))
  const checked = await call(agent, 'check_course_build', { draftId: started.draftId, authorName: 'Ada Lovelace', topic: 'history' })
  const taught = checked.items.find((item) => item.id === 'teach-before-test')
  assert.ok(taught, 'the check reads teach before you test')
  assert.equal(taught.pass, true, taught.detail)
  assert.equal(checked.ready, true, JSON.stringify(checked.items.filter((item) => !item.pass)))
})

test('a guess the builder cannot move after its lesson: publish_public_course refuses it (link only and public) with the fix, the draft stays, and a fixed course publishes and can be checked again', async (t) => {
  const { connect, lib } = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT } })
  const agent = await connect()
  const started = await call(agent, 'start_course_build', { topic: 'The race to the Moon' })
  const { draftId } = started
  await call(agent, 'answer_course_interview', { draftId, skip: true })
  // the walk's guess: in the overview, with no lesson anywhere before it (teachFirst has nowhere to move it)
  const added = await call(agent, 'change_course_component', { draftId, sectionId: 'overview', action: 'add', component: { kind: 'predict', prompt: 'How tall was the Saturn V rocket, would you guess?', choices: ['363 feet', '120 feet'], answer: '363 feet', reveal: 'It stood 363 feet tall.', citeIds: ['a3'] } })
  const guess = added.sections.find((s) => s.sectionId === 'overview').pending.steps.find((s) => s.kind === 'predict')
  assert.ok(guess, 'the guess waits in the overview')
  const kept = await call(agent, 'keep_course_section', { draftId, sectionId: 'overview' })
  assert.ok(kept.sections.find((s) => s.sectionId === 'overview').steps.some((s) => s.id === guess.id), 'the draft keeps it: drafts stay savable')
  assert.equal(kept.coaching.usable, false, 'the coaching says it cannot be shared yet')
  assert.match(kept.coaching.summary, /Before you can share it: Every question and guess comes after the stops that teach what it asks/)

  const choices = { draftId, authorName: 'Ada Lovelace', topic: 'history' }
  const checked = await call(agent, 'check_course_build', choices)
  const item = checked.items.find((i) => i.id === 'teach-before-test')
  assert.equal(item.pass, false)
  assert.match(item.detail, /How tall was the Saturn V rocket/)
  assert.match(item.fixHint, /A course may only ask what an earlier stop taught/)
  assert.equal(checked.ready, false, 'not ready: publish would refuse it')

  for (const visibility of ['unlisted', 'public']) {
    const held = await call(agent, 'publish_public_course', { ...choices, visibility })
    const refused = held.status === 'confirmation_required'
      ? await call(agent, 'publish_public_course', { ...choices, visibility, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
      : held
    assert.equal(refused.status, 'failed', `${visibility}: ${JSON.stringify(refused).slice(0, 300)}`)
    assert.equal(refused.error.code, 'quality_failed')
    assert.match(refused.error.message, /^Not published yet: this course asks something before it teaches it\. A course may only ask what an earlier stop taught\./)
    assert.match(refused.error.message, /How tall was the Saturn V rocket/)
    assert.match(refused.error.message, /Your draft is saved\. Make the builder's suggested change, or revise the section it names, then publish again\./)
  }
  assert.equal((await lib.items.find({ kind: 'course', origin: 'user' }).toArray()).length, 0, 'nothing was published, not even link only')
  assert.equal((await call(agent, 'get_course_build', { draftId })).drafts[0].draftId, draftId, 'the draft is still there')

  // the way forward: take the guess out (or move it after its lesson), and it publishes
  await call(agent, 'change_course_component', { draftId, sectionId: 'overview', action: 'remove', stepId: guess.id })
  await call(agent, 'keep_course_section', { draftId, sectionId: 'overview' })
  const fixed = await call(agent, 'check_course_build', choices)
  assert.equal(fixed.items.find((i) => i.id === 'teach-before-test').pass, true)
  const held = await call(agent, 'publish_public_course', choices)
  const published = await call(agent, 'publish_public_course', { ...choices, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey })
  assert.equal(published.status, 'published', JSON.stringify(published).slice(0, 300))
  // and a course published once can be checked again (TEST walk C5: check_course_build answered 500 "items.findOne is
  // not a function" for every draft that was ever published)
  const again = await call(agent, 'check_course_build', choices)
  assert.equal(again.ready, true, JSON.stringify(again).slice(0, 300))
})
