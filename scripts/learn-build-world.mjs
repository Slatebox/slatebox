// A world for the course builder and group exercises (Slatebox Learn U5): the real registry, projects core, learn
// stores, course builder, sessions, private rounds, dot votes, slate save core and engine, over in-memory stores. The
// agent is a stand-in that answers each request from a queue and keeps every request it was sent.
import { createRequire } from 'node:module'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { projectWorld, fakeCollection } from './project-test-stores.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createCourses } from '../web/app/server/learn/courses.mjs'
import { createCourseBuilder } from '../web/app/server/learn/builder.mjs'
import { createLearnSessions } from '../web/app/server/learn/sessions.mjs'
import { createSlateIO } from '../web/app/server/learn/slate-io.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { moveCountsSince } from '../web/app/server/workshop-move-log.mjs'
import { createIdeas } from '../web/app/server/ideas/core.mjs'
import { createVoting } from '../web/app/server/voting/core.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = appRequire('slateboxjs/operations')
const { validateWorkshop } = appRequire('slateboxjs/workshops/model')
appRequire('slateboxjs/workshops/behaviour')
const { catalogSamples } = appRequire('slateboxjs/workshops/samples')

export const ORIGIN = 'https://app.example'

/** A model answer: a forced tool call's input. */
export const toolAnswer = (input) => ({ json: { content: [{ type: 'tool_use', name: 'tool', input }] } })

export async function learnWorld(given = {}) {
  const w = projectWorld({ users: [{ _id: 'gina', isAnonymous: true }] })
  let t = Date.parse('2026-12-03T10:00:00Z')
  const clock = { now: () => t, add: (ms) => { t += ms } }
  const events = fakeCollection()
  const saveCore = createSlateSaveCore({ slates: w.slates, events, now: clock.now })
  const keys = createLearnKeys({ collection: fakeCollection(), now: clock.now })
  const attempts = createLearnAttempts({ collection: fakeCollection(), now: clock.now })
  const progressStore = fakeCollection()
  const progress = createLearnProgress({ collection: progressStore, now: clock.now })
  const courses = createCourses({ projects: w.projects, slates: w.slates, access: w.access, keys, attempts, progress, now: clock.now, appOrigin: () => ORIGIN })
  const parents = new Map()
  const trashed = []
  const presented = []
  const slateIO = createSlateIO({
    saveCore,
    applyPlan: applyPlanToJSON,
    validate: validateWorkshop,
    samples: catalogSamples,
    removeSlate: async (_principal, slate) => { trashed.push(slate.shareId); await w.slates.deleteOne({ _id: slate._id }) },
    setParent: async (shareId, parent) => (parent ? parents.set(shareId, parent) : parents.delete(shareId)),
    present: async (_principal, slate) => { presented.push(slate.shareId); return { presentationId: 'deck-' + slate.shareId } },
  })
  const requests = []
  const answers = []
  const usage = []
  const suggestions = fakeCollection()
  const buildStore = fakeCollection()
  let n = 0
  const builder = createCourseBuilder({
    suggestions, buildStore, projects: w.projects, slates: w.slates, projectsCore: w.core, courses, keys, slateIO,
    readSource: async (url) => (url.includes('unreadable') ? { ok: false, text: '' } : { ok: true, text: 'The site says ImageNet was released in 2009.', address: url }),
    request: async (options, principal) => {
      requests.push({ options: structuredClone(options), userId: principal?.userId })
      const next = answers.shift()
      if (!next) throw new Error('the stand-in agent has no answer queued')
      return typeof next === 'function' ? next(options) : next
    },
    run: async (fn, principal) => { usage.push(principal.userId); return fn({ route: 'allowance', spentMicros: 4000 }) },
    newId: () => `sg${(n += 1)}`,
    now: () => new Date(clock.now()),
    appOrigin: () => ORIGIN,
    ...given,
  })
  const sessions = createLearnSessions({ collection: fakeCollection(), now: clock.now, newId: () => `run${(n += 1)}` })
  const learn = { keys, attempts, progress, courses, builder, sessions, moveCounts: (slateId, since) => moveCountsSince(events, slateId, since) }
  const runs = []
  const deps = {
    projects: w.core,
    learn,
    appOrigin: () => ORIGIN,
    loadUser: (userId) => w.users.findOne({ _id: userId }),
    saveCore,
    applySlateOperationPlanToJSON: applyPlanToJSON,
    operationRuns: { findOneAsync: async () => null, insertAsync: async (row) => { runs.push(row) } },
    ideas: createIdeas({ collection: fakeCollection(), now: clock.now, rate: { count: 1000, windowMs: 60_000 } }),
    voting: createVoting({ collection: fakeCollection(), now: clock.now }),
    userName: async (id) => ({ ana: 'Ana', ben: 'Ben', cy: 'Cy', dee: 'Dee' })[id] || '',
  }
  const built = createAppRegistry({ deps, now: clock.now })
  const run = async (principal, id, input) => (await built.run(principal, id, input)).body
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const guest = (userId) => ({ kind: 'guest', userId, tokenId: null, scopes: [...API_TOKEN_SCOPES] })
  const token = (userId, scopes = ['projects:read', 'projects:write', 'slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 't', scopes })
  return { w, clock, events, saveCore, slateIO, learn, deps, run, person, guest, token, requests, answers, usage, suggestions, buildStore, parents, trashed, presented, progressStore, runs }
}

/** An outline the stand-in agent proposes: an overview with two dated moments, a lesson, a check and an exercise. */
export const OUTLINE = {
  title: 'AI 2010-2026',
  summary: 'The moments that made modern AI.',
  level: 'intro',
  minutes: 30,
  badge: { name: 'AI history', criteria: 'Finish every step.' },
  modules: [
    {
      title: 'The timeline',
      steps: [
        { ref: 'overview', kind: 'present', title: 'The timeline', goal: 'See the whole arc.', facts: [{ text: 'Deep learning took off after 2012.', source: 'https://en.wikipedia.org/wiki/Deep_learning' }] },
        { ref: 'imagenet', kind: 'read', title: 'ImageNet and AlexNet', parentRef: 'overview', when: '2012', goal: 'Why 2012 mattered.', facts: [
          { text: 'AlexNet won the 2012 ImageNet challenge.', source: 'https://en.wikipedia.org/wiki/AlexNet' },
          { text: 'It was trained on two GPUs.' },
        ] },
        { ref: 'transformer', kind: 'read', title: 'Attention Is All You Need', parentRef: 'overview', when: '2017', goal: 'The transformer.', facts: [{ text: 'The transformer paper was published in 2017.', source: 'https://arxiv.org/abs/1706.03762' }] },
        { ref: 'check-1', kind: 'check', title: 'Check: the timeline' },
        { ref: 'tabletop', kind: 'exercise', title: 'A deepfake incident', format: 'incident-tabletop' },
      ],
    },
  ],
}
