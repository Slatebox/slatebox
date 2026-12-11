// The library courses' interactions (course interactions round 2, A6 and A7): every interactive step names what it
// teaches, every graded truth rests on a sourced fact the course already holds (and says the same date or number),
// the kinds are varied (no run of three, columns at most 40%), and production keeps the walked Security course until
// the rework walks on TEST. node --test scripts/learn-course-interactions.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { AI_2010_2026 } from '../web/app/imports/api/common/learn/library-courses/ai-2010-2026.mjs'
import { SECURITY_AWARENESS } from '../web/app/imports/api/common/learn/library-courses/security-awareness.mjs'
import { SECURITY_AWARENESS_WALKED } from '../web/app/imports/api/common/learn/library-courses/security-awareness.walked.mjs'
import { AI_2010_2026_WALKED } from '../web/app/imports/api/common/learn/library-courses/ai-2010-2026.walked.mjs'
import { HELD_LIBRARY_COURSES, LIBRARY_COURSES, ROUND2_PLAYER_READY, WALKED_LIBRARY_VERSIONS, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { factIdsOf, ym } from '../web/app/imports/api/common/learn/library-courses/interactions.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { gradeResponse } from 'slateboxjs/workshops/model'
import { axisSnap } from 'slateboxjs/workshops/rules'

const COURSES = [AI_2010_2026, SECURITY_AWARENESS]
const facts = (course) => new Map(course.steps.flatMap((step) => step.facts || []).map((fact) => [fact.id, fact]))
const checks = (course) => new Map(course.steps.filter((step) => step.kind === 'check').map((step) => [step.stepId, step]))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** A check question's interaction kind, as the variety rule counts it. */
const QUESTION_KIND = { single: 'check', multi: 'check', truefalse: 'check', order: 'sort', match: 'sort', sort: 'sort', place: 'timeline', estimate: 'estimate', slot: 'pipeline', tree: 'tree', rank: 'rank' }
/** The kinds that are a column sort underneath (design section 4: poll, confidence, predict, check, sort). */
const COLUMN = new Set(['poll', 'confidence', 'predict', 'check', 'sort'])

/** Every interaction in the order a learner meets it: script steps, and an era check's questions in its place. */
function interactions(course) {
  const byStep = checks(course)
  return course.script.steps.flatMap((step) => {
    if (step.kind === 'eraCheck') return byStep.get(step.pathStepId).questions.map((q, i) => ({ id: `${step.pathStepId}#${i + 1}`, kind: QUESTION_KIND[q.type], item: q }))
    if (!step.interactionId) return []
    return [{ id: step.id, kind: step.kind === 'check' ? 'check' : step.kind, item: step }]
  })
}

test('every interactive step and every new-kind check question names what it teaches', () => {
  const TEACHES = new Set(['when', 'how-much', 'stance', 'priority', 'is-a', 'flow', 'leads-to', 'two-factors', 'spot', 'depends', 'decide', 'recall', 'reflect'])
  for (const course of COURSES) {
    for (const { id, kind, item } of interactions(course)) {
      if (kind === 'check' || kind === 'sort') continue // classic questions: recall, by their type
      assert.ok(TEACHES.has(item.teaches), `${course.slug} ${id} (${kind}) teaches ${item.teaches}`)
    }
  }
})

test('varied by machine: at least 6 kinds, never 3 of a kind in a row, column sorts at most 40%', () => {
  for (const course of COURSES) {
    const list = interactions(course)
    const kinds = new Set(list.map((x) => x.kind))
    assert.ok(kinds.size >= 6, `${course.slug}: ${kinds.size} kinds (${[...kinds].join(', ')})`)
    for (let i = 2; i < list.length; i += 1) {
      assert.ok(!(list[i].kind === list[i - 1].kind && list[i].kind === list[i - 2].kind), `${course.slug}: three ${list[i].kind} in a row ending at ${list[i].id}`)
    }
    const share = list.filter((x) => COLUMN.has(x.kind)).length / list.length
    assert.ok(share <= 0.4, `${course.slug}: column share ${(share * 100).toFixed(1)}%`)
  }
  // the AI course lands near the design's 38% in wave A; Security near it too
  const share = (course) => interactions(course).filter((x) => COLUMN.has(x.kind)).length / interactions(course).length
  assert.ok(share(AI_2010_2026) > 0.3 && share(AI_2010_2026) <= 0.4)
  assert.ok(share(SECURITY_AWARENESS) > 0.3 && share(SECURITY_AWARENESS) <= 0.4)
})

test('the wave A choices from the design: each reworked step plays its new kind', () => {
  const kindOf = (course, id) => interactions(course).find((x) => x.id === id)?.kind
  const AI = {
    'q-start-spectrum': 'spectrum', 'q-start-rank': 'rank', 'q-estimate-alexnet': 'estimate', 'q-spectrum-gans': 'spectrum', 'q-predict-alphago': 'predict',
    'q-timeline-era-1': 'timeline', 'q-reflect-era-1': 'reflect', 'check-era-1#1': 'timeline', 'check-era-1#2': 'check', 'check-era-1#3': 'sort', 'check-era-1#4': 'check',
    'q-pipeline-transformer': 'pipeline', 'q-check-transformer': 'check', 'q-spectrum-gpt2': 'spectrum', 'q-estimate-gpt3': 'estimate', 'q-timeline-era-2': 'timeline',
    'q-rank-era-2': 'rank', 'check-era-2#3': 'timeline', 'q-timeline-chatgpt': 'timeline', 'q-rank-ai-act': 'rank', 'q-estimate-deepseek': 'estimate',
    'q-pipeline-agents': 'pipeline', 'q-end-spectrum': 'spectrum', 'check-era-3#2': 'timeline', 'check-era-3#3': 'check',
  }
  for (const [id, kind] of Object.entries(AI)) assert.equal(kindOf(AI_2010_2026, id), kind, `ai ${id}`)
  const SEC = {
    'q-start-confidence': 'spectrum', 'check-passwords-mfa#1': 'estimate', 'check-passwords-mfa#3': 'pipeline', 'check-social-engineering#2': 'tree',
    'check-social-engineering#3': 'check', 'q-leak-rank': 'rank', 'check-incident-reporting#1': 'pipeline', 'q-first-move': 'rank', 'q-end-confidence': 'spectrum', 'check-phishing#1': 'check',
  }
  for (const [id, kind] of Object.entries(SEC)) assert.equal(kindOf(SECURITY_AWARENESS, id), kind, `security ${id}`)
  // spectra pair start and end; reflections the learner may carry into the retro say so
  const end = AI_2010_2026.script.steps.find((s) => s.id === 'q-end-spectrum')
  assert.equal(end.pairsWith, 'q-start-spectrum')
  assert.deepEqual(AI_2010_2026.script.steps.filter((s) => s.toRetro).map((s) => s.id), ['q-reflect-era-1', 'q-reflect-era-3'])
  assert.equal(SECURITY_AWARENESS.script.steps.find((s) => s.id === 'q-end-confidence').pairsWith, 'q-start-confidence')
})

test('source discipline: every graded truth rests on a fact the course holds, and the fact says the same date or number', () => {
  for (const course of COURSES) {
    const known = facts(course)
    for (const { id, item } of interactions(course)) for (const factId of factIdsOf(item)) assert.ok(known.has(factId), `${course.slug} ${id} rests on ${factId}`)
  }
  const ai = facts(AI_2010_2026)
  // a chip's year (a month chip: its month and year) is written in its fact
  for (const { id, item } of interactions(AI_2010_2026)) {
    for (const chip of item.chips || []) {
      const says = ai.get(chip.factId).text
      if ((item.unit || 'year') === 'month') {
        const year = Math.floor(chip.at / 12), month = MONTHS[chip.at % 12]
        assert.ok(says.includes(String(year)) && says.includes(month), `${id} ${chip.id}: ${month} ${year} in "${says}"`)
      } else assert.ok(says.includes(String(chip.at)), `${id} ${chip.id}: ${chip.at} in "${says}"`)
      assert.ok(chip.at > item.range[0] && chip.at < item.range[1], `${id} ${chip.id} sits inside its line, not at an end (that would give it away)`)
    }
  }
  // an estimate's answer, and each anchor, is the number its fact gives
  const NUMBERS = { 'q-estimate-alexnet': ['alexnet-f1', '15.3%'], 'q-estimate-gpt3': ['gpt3-f1', '175 billion'], 'q-estimate-deepseek': ['deepseek-f1', '18% drop'] }
  for (const [id, [factId, phrase]] of Object.entries(NUMBERS)) {
    const step = AI_2010_2026.script.steps.find((s) => s.id === id)
    assert.equal(step.factId, factId)
    assert.ok(ai.get(factId).text.includes(phrase), `${id}: "${phrase}" in its fact`)
    assert.ok(step.answer > step.range[0] && step.answer < step.range[1], `${id}: the answer is not at an end of the line`)
  }
  assert.ok(ai.get('gpt2-f1').text.includes('1.5-billion'))
  assert.deepEqual(AI_2010_2026.script.steps.find((s) => s.id === 'q-estimate-gpt3').anchors.map((a) => [a.at, a.factId]), [[1.5e9, 'gpt2-f1']])
  const sec = facts(SECURITY_AWARENESS)
  const password = checks(SECURITY_AWARENESS).get('check-passwords-mfa').questions[0]
  assert.equal(password.answer, 16)
  assert.ok(sec.get(password.factId).text.includes('at least 16 characters'))
  assert.deepEqual(password.tolerance, { kind: 'abs', full: 0, half: 1 })
})

test('the timelines teach spacing: era 2 puts GPT-3 and AlphaFold 2 in one year, the month check is to the month', () => {
  const tl = AI_2010_2026.script.steps.find((s) => s.id === 'q-timeline-era-2')
  const at = Object.fromEntries(tl.chips.map((c) => [c.id, c.at]))
  assert.equal(at.gpt3, at.alphafold)
  const monthly = checks(AI_2010_2026).get('check-era-2').questions[2]
  assert.equal(monthly.unit, 'month')
  assert.deepEqual(monthly.chips.map((c) => c.at), [ym(2019, 2), ym(2020, 5), ym(2021, 1)])
  assert.deepEqual(monthly.tolerance, { full: 0, half: 1 })
  // a timeline whose chips all share one year would teach nothing
  for (const { item } of interactions(AI_2010_2026)) if (item.chips?.length > 1) assert.ok(new Set(item.chips.map((c) => c.at)).size > 1)
})

test('pipelines and the tree: one piece per slot, decoys fit nowhere, captions say what each step does, the tree has more than one branch', () => {
  for (const course of COURSES) {
    for (const { id, kind, item } of interactions(course)) {
      if (kind === 'pipeline') {
        assert.ok(item.slots.length >= 3 && item.slots.length <= 6, `${id}: 3 to 6 slots`)
        assert.deepEqual(item.pieces.filter((p) => p.slot !== null).map((p) => p.slot).sort(), item.slots.map((s) => s.id).sort(), `${id}: one piece per slot`)
        for (const slot of item.slots) assert.ok(slot.label && slot.caption, `${id} ${slot.id}: a label and a caption`)
        assert.equal(new Set(item.pieces.map((p) => p.label.toLowerCase())).size, item.pieces.length, `${id}: each piece named once`)
        assert.equal(new Set(item.pieces.map((p) => p.id)).size, item.pieces.length, `${id}: each piece its own id`)
        assert.ok(item.pieces.length <= 10)
      }
      if (kind === 'tree') {
        const parents = new Set(item.parents.map((p) => p.id))
        for (const card of item.cards) assert.ok(parents.has(card.under), `${id}: ${card.label} sits under a parent`)
        assert.ok(new Set(item.cards.map((c) => c.under)).size >= 2, `${id}: more than one branch`)
      }
    }
  }
  const tree = checks(SECURITY_AWARENESS).get('check-social-engineering').questions[1]
  assert.equal(tree.root, 'Social engineering')
  assert.deepEqual(tree.cards.filter((c) => c.under === 'phishing').length, 3)
  // the tray never lists the cards grouped by their parent (a hint): no two neighbors share one
  for (let i = 1; i < tree.cards.length; i++) assert.notEqual(tree.cards[i].under, tree.cards[i - 1].under, tree.cards[i].id)
})

test('copy: plain words, no all-caps placeholder, agent not AI in Security, nothing that names a real bank or brand', () => {
  const said = (course) => JSON.stringify(interactions(course).map((x) => x.item))
  for (const course of COURSES) assert.ok(!/\b[A-Z]{4,}(?:\s+[A-Z]{3,})+\b/.test(said(course)), `${course.slug}: an all-caps phrase`)
  assert.ok(!/\bAI\b/.test(said(SECURITY_AWARENESS)))
  assert.ok(!/(Chase|Wells Fargo|Barclays|HSBC|PayPal|Citibank|Bank of America)/i.test(said(SECURITY_AWARENESS)))
  for (const course of COURSES) assert.ok(!/(colour|organis|favour|behaviour|centre)/.test(said(course)), `${course.slug}: US spelling`)
})

test('production seeds the reworks TEST serves (owner flip 2026-12-06); previews seed them now the player answers them', () => {
  assert.deepEqual(Object.keys(WALKED_LIBRARY_VERSIONS), ['ai-2010-2026', 'security-awareness'])
  // owner-authorized PROD course flip (2026-12-06): production seeds the reworks TEST serves (before: the walked versions)
  const prod = seededLibraryCourses('prod')
  // and since the owner's publish-everything call (2026-12-06) the catalog courses too, then catalog wave 2 and the deep AI track: nothing held
  assert.deepEqual(prod.map((e) => e.slug), ['ai-2010-2026', 'security-awareness', 'incident-response', 'ransomware-tabletop', 'ai-literacy-at-work', 'git-for-teams', 'secure-your-startup', 'threat-modeling-as-a-team', 'personal-data-at-work', 'accessibility-for-product-teams', 'backprop-from-scratch', 'gpt-from-scratch', 'transformer-visually', 'tokenizer-from-scratch', 'bigrams-to-mlp', 'evals-for-llm-apps', 'check-before-you-share', 'agents-on-your-canvas', 'your-first-week-here'])
  assert.equal(prod[1], SECURITY_AWARENESS)
  assert.equal(prod[0], AI_2010_2026)
  // the walked versions stay frozen beside them (learners on them move on their next open): the walked AI course is the
  // classic one, no round 2 step anywhere; the walked Security course has no guided script
  assert.equal(SECURITY_AWARENESS_WALKED.script, undefined)
  assert.ok(AI_2010_2026_WALKED.script.steps.every((s) => !['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'].includes(s.kind)))
  assert.deepEqual([...new Set(AI_2010_2026_WALKED.steps.filter((s) => s.kind === 'check').flatMap((s) => s.questions.map((q) => q.type)))].sort(), ['match', 'multi', 'order', 'single', 'truefalse'])
  // previews seed the reworks now the course player answers their boards (ROUND2_PLAYER_READY, flipped by the player
  // unit); with the switch off they would seed the walked versions, so a TEST walk never stops at a board it can't answer
  assert.equal(ROUND2_PLAYER_READY, true, 'the player answers round 2 boards: previews seed the reworks')
  for (const env of ['dev', 'test', 'stage']) assert.deepEqual(seededLibraryCourses(env), [...LIBRARY_COURSES], env)
  assert.equal(seededLibraryCourses('test')[1], SECURITY_AWARENESS)
  assert.equal(seededLibraryCourses('test')[0], AI_2010_2026)
  // the catalog courses (2026-12-05) have no older version and are built on round 2 boards from the start: with the
  // switch off a preview seeds only the walked versions, and they wait for the switch (catalog/ai-git's seed rule)
  for (const env of ['dev', 'test', 'stage']) assert.deepEqual(seededLibraryCourses(env, { round2Player: false }), [AI_2010_2026_WALKED, SECURITY_AWARENESS_WALKED], env)
  // production and a self-hosted server seed the newest unheld courses whatever the switch says (the owner's flip,
  // 2026-12-06; nothing is held since the publish-everything call the same day, so the catalog courses come too)
  for (const env of ['prod', 'selfhost', undefined]) {
    assert.deepEqual(seededLibraryCourses(env), LIBRARY_COURSES.filter((e) => !HELD_LIBRARY_COURSES.has(e.slug)), String(env))
    assert.deepEqual(seededLibraryCourses(env, { round2Player: false }), LIBRARY_COURSES.filter((e) => !HELD_LIBRARY_COURSES.has(e.slug)), String(env))
    assert.deepEqual(seededLibraryCourses(env).slice(0, 2), [AI_2010_2026, SECURITY_AWARENESS], String(env))
  }
  // the walked copy is the course as it walked: the same slug and badge, its classic checks
  assert.equal(SECURITY_AWARENESS_WALKED.slug, SECURITY_AWARENESS.slug)
  assert.deepEqual(SECURITY_AWARENESS_WALKED.course.badge, SECURITY_AWARENESS.course.badge)
  const types = SECURITY_AWARENESS_WALKED.steps.filter((s) => s.kind === 'check').flatMap((s) => s.questions.map((q) => q.type))
  assert.ok(types.every((t) => ['single', 'multi', 'truefalse', 'match', 'order'].includes(t)))
})

test('the social engineering tree is a real tree: vishing is placed under phishing, and the right family earns half', () => {
  // a tree teaches better than columns only when its depth means something: vishing is phishing by voice, so the
  // learner hangs it under phishing, and a phone call left directly under phishing is the right family, not the kind
  const tree = checks(SECURITY_AWARENESS).get('check-social-engineering').questions.find((q) => q.type === 'tree')
  assert.deepEqual(tree.parents.find((p) => p.id === 'vishing'), { id: 'vishing', label: 'Vishing (by voice)', under: 'phishing', place: true })
  assert.equal(tree.cards.find((c) => c.id === 'call').under, 'vishing')
  const out = compileCourse(SECURITY_AWARENESS.script, { path: SECURITY_AWARENESS.steps })
  // the social engineering check's tree (lesson 1's practice tree, spot the tells, is a nest board too)
  const ofCheck = (b) => b.model.kind === 'nest' && String(b.stepId || '').includes('social-engineering')
  const slate = out.slates.find((sl) => sl.boards.some(ofCheck))
  const board = slate.boards.find(ofCheck)
  const keys = out.keys[slate.key][board.id]
  const right = keys.tree.parent
  assert.ok(board.model.cards.some((c) => c.label === 'Vishing (by voice)' && c.laneId === 'tray'), 'vishing waits in the tray to be placed')
  const full = gradeResponse(board.model, { t: 'parents', parent: { ...right } }, keys)
  assert.equal(full.score, full.max)
  const callId = board.model.cards.find((c) => c.label === 'A phone call asking for your password').id
  const phishingId = board.model.cards.find((c) => c.label === 'Phishing').id
  const near = gradeResponse(board.model, { t: 'parents', parent: { ...right, [callId]: phishingId } }, keys)
  assert.ok(near.score > 0 && near.score < full.score, `the right family, not the kind: ${near.score} of ${full.max}`)
})

test('a reworked step that changed its kind has a new id: a learner\'s answer to the old kind never stands for the new one', () => {
  // answers are kept per enrollment and component id across versions (an enrollment moves to the newest version, its
  // place comes along), and a class tally counts every row under that id: a poll answer read as a ranking, or a
  // confidence scale read as an answered pipeline, would skip the learner past a board and skew the class view
  for (const course of COURSES) {
    const walked = WALKED_LIBRARY_VERSIONS[course.slug]
    const before = new Map((walked.script || scriptFromCourse(walked)).steps.filter((step) => step.interactionId).map((step) => [step.id, step.kind]))
    for (const step of course.script.steps.filter((x) => x.interactionId)) {
      if (before.has(step.id)) assert.equal(step.kind, before.get(step.id), `${course.slug} ${step.id} was a ${before.get(step.id)}: a new kind takes a new id`)
    }
  }
})

test('every estimate can be answered exactly: dropping the marker on the answer snaps onto it and earns full marks', () => {
  // Security's password length (4 to 32, exactly 16) used to step by 0.28 from 4: the closest a learner could get was
  // 16.04, which an exact key grades as half, on an era check that counts toward the badge.
  let seen = 0
  for (const course of COURSES) {
    const compiled = compileCourse(course.script, { path: course.steps })
    const keys = compiled.keys[course.slug] ?? Object.values(compiled.keys)[0]
    for (const board of compiled.slates.flatMap((slate) => slate.boards)) {
      if (board.model?.kind !== 'axis' || board.model.axis?.mode !== 'estimate') continue
      const key = keys[board.id]
      const [ref] = Object.keys(key)
      const value = key[ref].value
      const tol = key[ref].tolerance
      const placed = axisSnap(board.model, value)
      // a range: a narrow band around the answer, each end where the marker snaps
      const third = tol?.kind === 'ratio' ? (1 + tol.full) ** (1 / 3) : null
      const band = board.model.axis.range ? [axisSnap(board.model, third ? value / third : value - (tol?.full ?? 0) / 3), axisSnap(board.model, third ? value * third : value + (tol?.full ?? 0) / 3)] : null
      const response = band ? { t: 'ranges', at: { guess: band } } : { t: 'values', at: { guess: placed } }
      const graded = gradeResponse(board.model, response, key)
      assert.equal(graded.perQuestion[0].points, graded.perQuestion[0].max, `${course.slug} ${board.id}: the answer ${value} snaps to ${band ? band.join('-') : placed}, ${graded.perQuestion[0].note}`)
      seen += 1
    }
  }
  assert.ok(seen >= 4, 'the AI course has three estimates and Security has one')
})
