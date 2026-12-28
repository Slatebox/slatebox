// The public course builder's stand-ins (public courses u05, shared by the builder test and the agent end-to-end test,
// u11): a stand-in web with confirmable pages, the research's candidate sources, a stand-in model that drafts, revises,
// classifies and reviews by forced tool call, the build ledger over in-memory counters (public-caps.mjs, real), and a
// builder over an in-memory courseDrafts. The policy, the source checker and the course compiler are the real ones.
// The public course builder's test world (public courses u05; shared by learn-public-builder.test.mjs and the
// builder page's tests, u07): a stand-in web, a stand-in model, the real build ledger in memory, and the real builder.
import { memoryMongo } from './memory-mongo.mjs'
import { guardsPass } from '../web/app/server/metering/holds.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { createPublicCourseLedger } from '../web/app/server/learn/public-caps.mjs'
import { resolvePublicCourseCaps } from '../web/app/imports/api/common/learn/public-course-caps.mjs'
import { createSourceVerifier } from '../web/app/server/learn/source-verify.mjs'
import { createPublicCourseBuilder } from '../web/app/server/learn/public-builder.mjs'

export const NOW = new Date('2026-12-03T12:00:00Z')

// ---- a stand-in web ------------------------------------------------------------------------------------------------
export const filler = 'This page is long enough to read as a real page with plenty of words about the subject at hand. '.repeat(12)
export const PAGES = {
  'https://www.nasa.gov/apollo-11': `Apollo 11 landed on the Moon on July 20, 1969. The Eagle has landed said the crew. ${filler}`,
  'https://en.wikipedia.org/wiki/Apollo_program': `The Apollo program ran from 1961 to 1972 and carried twelve astronauts to the Moon. ${filler}`,
  'https://airandspace.si.edu/saturn-v': `The Saturn V rocket was the most powerful rocket ever flown at the time. ${filler}`,
  'https://history.nasa.gov/sputnik': `Sputnik 1 was launched by the Soviet Union in October 1957 and started the space race. ${filler}`,
  // answers, but without the phrase the research claimed
  'https://example.org/space-blog': `A blog about rockets and nothing in particular. ${filler}`,
}
export const VIDEO = 'https://www.youtube.com/watch?v=abc123DEF45'
export function webFetch(url) {
  if (url.includes('/oembed')) return { status: 200, text: JSON.stringify({ title: 'Apollo 11 in 4 minutes', author_name: 'NASA' }), url }
  if (url === VIDEO) return { status: 200, text: 'watch page', url }
  if (PAGES[url]) return { status: 200, text: `<html><body><p>${PAGES[url]}</p></body></html>`, url }
  return { status: 404, text: '', url }
}

export const CANDIDATES = [
  { kind: 'artifact', artifact: { type: 'page', title: 'Apollo 11 mission', org: 'NASA', date: '1969-07-20', url: 'https://www.nasa.gov/apollo-11', check: 'landed on the Moon on July 20, 1969' }, quote: { text: 'The Eagle has landed', by: 'Neil Armstrong' } },
  { kind: 'artifact', artifact: { type: 'article', title: 'Apollo program', org: 'Wikipedia', date: '1961', url: 'https://en.wikipedia.org/wiki/Apollo_program', check: 'carried twelve astronauts to the Moon' } },
  { kind: 'artifact', artifact: { type: 'page', title: 'Saturn V', org: 'Smithsonian', date: '1967', url: 'https://airandspace.si.edu/saturn-v', check: 'the most powerful rocket ever flown' } },
  { kind: 'artifact', artifact: { type: 'record', title: 'Sputnik 1', org: 'NASA History', date: '1957-10', url: 'https://history.nasa.gov/sputnik', check: 'launched by the Soviet Union in October 1957' } },
  // made up by the model: the page does not exist
  { kind: 'artifact', artifact: { type: 'paper', title: 'A paper that never was', authors: 'Nobody', date: '1970', url: 'https://made-up.example.com/moon-paper', check: 'this sentence was invented by a model' } },
  // the page exists, but does not say what the research claims
  { kind: 'artifact', artifact: { type: 'page', title: 'Space blog', org: 'A blog', date: '2020', url: 'https://example.org/space-blog', check: 'the moon landing was staged in a studio' } },
  { kind: 'video', media: { url: VIDEO, title: 'Apollo 11 in 4 minutes', publisher: 'NASA' } },
]

// ---- the stand-in model --------------------------------------------------------------------------------------------
export const q = (prompt, citeIds = ['a1'], extra = {}) => ({ type: 'single', prompt, choices: ['1957', '1961', '1969'], answer: '1969', explain: 'The landing was in 1969.', citeIds, ...extra })
export const DRAFT = {
  title: 'The race to the Moon',
  summary: 'How people got to the Moon, from Sputnik to Apollo 11.',
  badgeName: 'Race to the Moon',
  overview: { steps: [
    { kind: 'chapter', headline: 'Why the Moon?', body: 'Two countries raced to reach it. Read more at https://evil.example/tracker?utm_source=x', scene: 'road-ahead', alt: 'A road toward the horizon' },
    { kind: 'poll', prompt: 'What do you know already?', options: ['Not much', 'A little', 'A lot'] },
    { kind: 'confidence', prompt: 'How sure are you about the dates?', labels: ['Not sure', 'Very sure'] },
  ] },
  sections: [
    { title: 'The start of the race', span: '1957 to 1961', palette: 'deep', steps: [
      { kind: 'chapter', headline: 'A beeping ball', body: 'Sputnik started it all.', scene: 'science-lab' },
      // never ask what was not covered (owner 2026-12-13): the guess after this room asks who launched it, so the room says it
      { kind: 'exhibit', title: 'Sputnik 1', when: '1957-10', artifactIds: ['a4'], whatChanged: 'A satellite circled the Earth.', whyItMattered: 'It started the space race.', keyFacts: ['The Soviet Union launched Sputnik 1.'], scene: 'data-cloud', alt: 'Servers and a cloud' },
      { kind: 'exhibit', title: 'A made-up moment', artifactIds: ['a99'], whatChanged: 'x', whyItMattered: 'y' },
      { kind: 'predict', prompt: 'Who launched the first satellite?', choices: ['The Soviet Union', 'The United States'], answer: 'The Soviet Union', reveal: 'The Soviet Union, in 1957.', citeIds: ['a4'] },
      { kind: 'reflect', prompt: 'What would you have bet on in 1957?' },
      { kind: 'artifact', artifactId: 'a2', summary: 'The whole program in one page.' },
    ], check: { questions: [q('When did Sputnik launch?', ['a4'], { choices: ['1957', '1961', '1969'], answer: '1957', explain: 'October 1957.' }), q('Who launched it?', ['a4'], { choices: ['The Soviet Union', 'NASA'], answer: 'The Soviet Union' }), { type: 'truefalse', prompt: 'Sputnik carried people.', answer: false, citeIds: ['a4'] }] } },
    { title: 'Apollo', span: '1961 to 1972', palette: 'transformer', colors: { bg: '#ffffff', bg2: '#ffffff', ink: '#eeeeee', accent: '#eeeeee', accent2: '#eeeeee', muted: '#eeeeee' }, steps: [
      { kind: 'chapter', headline: 'One giant leap', scene: 'growth-summit' },
      // teach before you test: the check asks how many walked on the Moon, so the room says it first (keyFacts)
      { kind: 'exhibit', title: 'Apollo 11', when: '1969-07-20', artifactIds: ['a1', 'a3'], quoteId: 'q1', whatChanged: 'People walked on the Moon.', whyItMattered: 'It ended the race.', keyFacts: ['The Apollo program carried twelve astronauts to the Moon.'], scene: 'road-ahead' },
      { kind: 'video', videoId: 'v1', caption: 'The landing in four minutes.' },
      { kind: 'check', question: q('When did Apollo 11 land?', ['a1']) },
    ], check: { questions: [q('Year of the landing?'), q('Which rocket?', ['a3'], { choices: ['Saturn V', 'Sputnik'], answer: 'Saturn V' }), q('How many walked on the Moon?', ['a2'], { choices: ['Six', 'Twelve'], answer: 'Twelve' })] } },
  ],
  finale: { headline: 'You now know the race', body: 'From a beeping ball to footprints on the Moon.' },
}

// review and revise may be answers or functions of the request (a stand-in that reads the course it is shown)
export const TALK = { topic: 'LLM evals in practice', audience: 'some', minutes: 10, reply: 'I read "LLM evals in practice" by Jane Doe. I would make a 10-minute course for people who ship models. Who is it for? Or say go now.', questions: ['Who is it for?', 'How long?', 'What should it stress?'], go: false }
export function model({ scope = { verdict: 'ok', sensitive: [] }, material = { verdict: 'ok', sensitive: [] }, draft = DRAFT, revise = null, review = null, cost = 50_000, talk = TALK, searchText = null } = {}) {
  const calls = []
  const state = { action: null }
  const answerFor = (options) => {
    const name = options.function_call?.name
    if (name === 'classify_course_topic') return typeof scope === 'function' ? scope(options) : scope
    // a course from the person's own material: the material judge (can it teach something?)
    if (name === 'judge_course_material') return typeof material === 'function' ? material(options) : material
    if (name === 'plan_resource_course') return typeof talk === 'function' ? talk(options) : talk
    // a function reads the request (the self-review's rewrite carries the first draft and its review)
    if (name === 'draft_course_script') return typeof draft === 'function' ? draft(options) : draft
    if (name === 'review_course' && review) return typeof review === 'function' ? review(options) : review
    if (name === 'review_course') return { scores: { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 4 }, findings: [{ sectionId: 's1', text: 'Add a date to the chapter.' }, { sectionId: 'nope', text: 'General note.' }] }
    if (name === 'revise_course_section' && typeof revise === 'function') return revise(options)
    if (name === 'revise_course_section') return revise || { title: 'The start of the race, retold', steps: [{ kind: 'chapter', headline: 'A beeping ball, retold', scene: 'science-lab' }, { kind: 'exhibit', title: 'Sputnik 1', when: '1957-10', artifactIds: ['a4'], whatChanged: 'A satellite.', whyItMattered: 'The race began.' }] }
    throw new Error('unexpected call ' + name)
  }
  return {
    calls, state,
    async request(options) {
      calls.push(options)
      if (state.action) state.action.spentMicros += cost
      const answer = answerFor(options)
      // a stand-in may give a whole response (a call whose text did not read: { response: { rawArguments, ... } })
      if (answer && answer.asResponse) return answer.asResponse
      return { json: { content: [{ type: 'tool_use', name: options.function_call?.name, input: structuredClone(answer) }] } }
    },
    async search(options) {
      calls.push({ search: options })
      if (state.action) state.action.spentMicros += cost
      if (typeof searchText === 'function') return { text: await searchText(options) }
      return { text: 'Here is what I found:\n' + JSON.stringify({ candidates: CANDIDATES }) }
    },
  }
}

// ---- the build ledger, as public-caps-meteor.js serves it ----------------------------------------------------------
export function memoryCounters() {
  const rows = new Map()
  return {
    rows,
    async get(_store, key) { return rows.has(key) ? { ...rows.get(key) } : null },
    async incIf(_store, key, inc, guards = []) {
      const doc = rows.get(key) || {}
      if (!guardsPass(doc, guards)) return false
      const next = { ...doc }
      for (const [f, v] of Object.entries(inc)) next[f] = (next[f] || 0) + v
      rows.set(key, next)
      return true
    },
    async add(_store, key, fields) {
      const next = { ...(rows.get(key) || {}) }
      for (const [f, v] of Object.entries(fields)) next[f] = (next[f] || 0) + v
      rows.set(key, next)
    },
  }
}
export function memoryWindows() {
  const docs = new Map()
  return {
    async findOneAndUpdate({ _id }, update) {
      const doc = docs.get(_id) || { _id, ...(update.$setOnInsert || {}) }
      for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v
      docs.set(_id, doc)
      return { ...doc }
    },
    async updateOne(filter, update) {
      const doc = docs.get(filter._id)
      if (!doc) return { modifiedCount: 0 }
      for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v
      return { modifiedCount: 1 }
    },
    async findOne({ _id }) { return docs.has(_id) ? { ...docs.get(_id) } : null },
  }
}
export const resourceRefusal = (out) => problem(402, 'course_resource_upgrade', out.words, { details: { upgrade: out.upgrade !== false, tier: out.tier || null } })
export const refusal = (out) => problem(out.code === 'busy' ? 503 : 429, `course_${out.code.replace(/-/g, '_')}`, out.words)
export function capsService({ caps, tierOf, state, now }) {
  const counters = memoryCounters()
  const ledger = createPublicCourseLedger({ counters, quota: createWindowQuota({ collection: memoryWindows(), now: () => now().getTime() }), now: () => now().getTime() })
  const service = {
    counters,
    builds: 0,
    async startBuild({ userId, buildId, address, resources = false }) {
      const out = await ledger.startBuild({ caps, tier: tierOf(userId), userId, addressBucket: address ?? 'bucket-1', buildId, resources })
      if (!out.ok) throw out.code === 'resource-pro' ? resourceRefusal(out) : refusal(out)
      service.builds += 1
      return out.build
    },
    async giveBackBuild({ userId, address, build, failed = false }) {
      const given = await ledger.giveBackBuild({ caps, build, userId, addressBucket: address ?? 'bucket-1', failed })
      if (given) service.givenBack = (service.givenBack || 0) + 1
      return given
    },
    giveBackRevision: ({ build }) => ledger.giveBackRevision({ build }),
    today: ({ userId }) => ledger.today({ caps, tier: tierOf(userId), userId }),
    // courses from the person's own resources (owner 2026-12-05), as public-caps-meteor.js serves them
    resourceAccess: ({ userId }) => ledger.resourceAccess({ caps, tier: tierOf(userId), userId }),
    async takeResourceRead({ userId, address }) {
      const out = await ledger.takeResourceRead({ caps, userId, addressBucket: address ?? 'bucket-1' })
      if (!out.ok) throw refusal(out)
      return true
    },
    giveBackResourceTry: ({ userId }) => ledger.giveBackResourceTry({ userId }),
    async takeResourceTry({ userId }) {
      const out = await ledger.takeResourceTry({ caps, tier: tierOf(userId), userId })
      if (!out.ok) throw resourceRefusal(out)
      return true
    },
    async runCall({ build }, _opts, fn) {
      const held = await ledger.holdCall({ caps, build, estimateMicros: 20_000, ceilingMicros: 120_000 })
      if (!held.ok) throw refusal(held)
      const action = { spentMicros: 0 }
      state.action = action
      try { return await fn(action) } finally {
        state.action = null
        await ledger.settleCall(held.hold, action.spentMicros)
      }
    },
    async takeRevision({ build }) {
      const out = await ledger.takeRevision({ build })
      if (!out.ok) throw refusal(out)
      return { left: out.left }
    },
    buildStatus: ({ build }) => ledger.buildStatus({ caps, build }),
  }
  return service
}

export function world({ caps = resolvePublicCourseCaps(), scope, material, draft, revise, review, cost, talk, searchText, tiers = {}, drafts: draftStore = null, builderDeps = {} } = {}) {
  const clock = { at: NOW }
  const now = () => clock.at
  const ai = model({ scope, material, draft, revise, review, cost, talk, searchText })
  const drafts = draftStore || memoryMongo()
  const service = capsService({ caps, tierOf: (userId) => tiers[userId] || 'guest', state: ai.state, now })
  let n = 0
  const verifier = createSourceVerifier({ fetchUrl: async (url) => webFetch(url), sleep: async () => {}, now })
  const builder = createPublicCourseBuilder({
    drafts,
    caller: async (principal) => (principal?.userId ? { userId: principal.userId, guest: principal.kind === 'guest' } : null),
    caps: service,
    request: (o, p) => ai.request(o, p),
    search: (o, p) => ai.search(o, p),
    verifier,
    newId: () => `build${++n}`,
    now,
    ...builderDeps,
  })
  return { builder, ai, drafts, service, clock }
}
export const guest = { kind: 'guest', userId: 'guest1' }
export const promptTextOf = (options) => JSON.stringify(options.prompts || options.user || '')

export async function ready(w, principal = guest) {
  const started = await w.builder.start(principal, { topic: 'The race to the Moon' })
  return w.builder.answer(principal, { draftId: started.draftId, skip: true })
}

/**
 * A draft whose interactions are picked for what they teach, the way the draft tool writes them now that it makes
 * round 2's kinds (and the gate holds its courses to the interaction items): each classic step names its concept, the
 * overview's confidence check becomes a spectrum, a later poll a spectrum too, each section gains a timeline of its
 * dated moments, and each section check mixes one classic question with a timeline (place) and an estimate question.
 */
const TEACH_OF = { poll: 'stance', confidence: 'stance', predict: 'decide', check: 'recall', reflect: 'reflect' }
export function varied(draft) {
  const out = structuredClone(draft)
  const named = (step) => (TEACH_OF[step.kind] ? { ...step, teaches: TEACH_OF[step.kind] } : step)
  out.overview.steps = out.overview.steps.map((step) => (step.kind === 'confidence' ? { kind: 'spectrum', prompt: 'Where do you stand on going to the Moon?', labels: ['Not worth it', 'Worth it'], teaches: 'stance' } : named(step)))
  out.sections = out.sections.map((section, i) => {
    const steps = section.steps.map((step, j) => (i > 0 && step.kind === 'poll' ? { kind: 'spectrum', prompt: step.prompt, labels: ['No', 'Yes'], teaches: 'stance' } : named(step)))
    const at = steps.findIndex((step) => step.kind === 'exhibit')
    // teach before you test: the section check's estimate (how many walked on the Moon) is said in its first room, and
    // the practice timeline right after it asks only years that room gives (owner 2026-12-13: a practice board is a test too)
    const facts = new Set([...(steps[at].keyFacts || []), 'The Apollo program carried twelve astronauts to the Moon.', 'Sputnik 1 flew in 1957, Apollo 11 landed in 1969 and Apollo 17 flew in 1972.'])
    steps[at] = { ...steps[at], keyFacts: [...facts] }
    steps.splice(at + 1, 0, { kind: 'timeline', prompt: 'Put the moments on their years.', chips: [{ label: 'Sputnik 1', at: 1957 }, { label: 'Apollo 11', at: 1969 }, { label: 'Apollo 17', at: 1972 }], citeIds: ['a4', 'a1', 'a2'], teaches: 'when' })
    const classic = section.check.questions[0]
    return {
      ...section, steps,
      // after the first section, the classic question gives way to a graded ranking (columns stay under 40%)
      check: { questions: [i > 0 ? { type: 'rank', prompt: 'Order the missions, first to last.', items: ['Sputnik 1', 'Apollo 11', 'Apollo 17'], answer: ['Sputnik 1', 'Apollo 11', 'Apollo 17'], citeIds: ['a4', 'a1', 'a2'] } : classic, { type: 'place', prompt: 'When did these happen?', chips: [{ label: 'Sputnik 1', at: 1957 }, { label: 'Apollo 11', at: 1969 }], citeIds: ['a4', 'a1'] }, { type: 'estimate', prompt: 'How many people walked on the Moon?', range: [0, 30], answer: 12, unit: 'number', citeIds: ['a2'], taughtBy: steps[at].title, taughtAs: 'The Apollo program carried twelve astronauts to the Moon.' }] },
    }
  })
  return out
}

// A drafted course big enough to pass the quality gate as a 15-minute course (three sections, four exhibits, two of
// them in one section): what the builder page's tests publish end to end.
const bigExhibit = (title, ids, when) => ({ kind: 'exhibit', title, when, artifactIds: ids, whatChanged: `${title} changed what people thought was possible in space.`, whyItMattered: `${title} pushed the next step of the race.`, scene: 'data-cloud', alt: 'A picture of the moment' })
export const BIG_DRAFT = (() => {
  const big = structuredClone(DRAFT)
  // no reflection or extra paper here: a 15-minute course has room for the four exhibits
  big.sections[0].steps = big.sections[0].steps.filter((step) => step.kind !== "reflect" && step.kind !== "artifact")
  big.sections[0].steps.splice(3, 0, bigExhibit('Vostok 1', ['a4'], '1961'))
  big.sections.push({
    title: 'After the landing', span: '1969 to 1972', palette: 'agents',
    steps: [
      { kind: 'chapter', headline: 'Coming home', body: 'The race ended, the program went on.', scene: 'road-ahead' },
      bigExhibit('Apollo 17', ['a2'], '1972'),
      { kind: 'poll', prompt: 'Should people go back?', options: ['Yes', 'No', 'Not sure'] },
      { kind: 'predict', prompt: 'How many people walked on the Moon in all?', choices: ['Six', 'Twelve'], answer: 'Twelve', reveal: 'Twelve people, from 1969 to 1972.', citeIds: ['a2'] },
    ],
    check: { questions: [q('Last landing year?', ['a2'], { choices: ['1969', '1972'], answer: '1972' }), q('How many walked?', ['a2'], { choices: ['Six', 'Twelve'], answer: 'Twelve' }), { type: 'truefalse', prompt: 'Apollo 17 was the last landing.', answer: true, citeIds: ['a2'] }] },
  })
  return varied(big)
})()
