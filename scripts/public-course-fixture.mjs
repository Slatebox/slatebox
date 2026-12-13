// A small public course that passes the quality gate and packs as a library course: the builder's draft
// (courseDrafts) as server/learn/course-publish.mjs reads it. Shared by the public course tests.
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { ERA_PALETTES } from '../web/app/imports/api/common/learn/course-script.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'

export const FIXTURE_NOW = Date.parse('2026-12-03T12:00:00Z')
export const FRESH = '2026-12-03T09:00:00Z'
export const STALE = '2026-11-20T09:00:00Z'

const art = (url, title, extra = {}) => ({ type: 'article', title, org: 'Example', date: '2020', url, check: `${title} check phrase`, verifiedAt: FRESH, status: 'verified', ...extra })
export const ARTIFACTS = Object.freeze({
  arxiv: 'https://arxiv.org/abs/1706.03762',
  nature: 'https://www.nature.com/articles/nature14539',
  nasa: 'https://www.nasa.gov/history/apollo',
  wiki: 'https://en.wikipedia.org/wiki/Bread',
  bbc: 'https://www.bbc.co.uk/news/science',
})
const exhibit = (id, era, artifacts, keyFacts = null) => ({ id, kind: 'exhibit', era, title: `Moment ${id}`, pathStepId: `read-${id}`, when: '1900', hero: { scene: 'timeline', alt: 'A timeline' }, artifacts, whatChanged: `Something changed at ${id} that mattered to how people baked.`, whyItMattered: `It opened the way for what came after ${id}.`, ...(keyFacts && { keyFacts }) })
// teach before you test (course-teach.mjs): what the checks after a moment ask, its room says first
const TAUGHT = Object.freeze({
  // the guess after this room (what came next) is covered here first: owner 2026-12-13, never ask what was not covered
  e2: ['Yeast makes dough rise.', 'The bread slicer came in 1928.', 'Roller mills came next.'],
  e3: ['Toasters came before sliced bread.', 'A loaf bakes for about 40 minutes.'],
})

export function fixtureScript({ verifiedAt = FRESH } = {}) {
  const a = (key, title, extra) => art(ARTIFACTS[key], title, { verifiedAt, ...extra })
  return {
    v: 1,
    courseId: 'bread-basics',
    eras: [
      { id: 'early', title: 'Early bread', span: 'before 1900', palette: { ...ERA_PALETTES.opening } },
      { id: 'modern', title: 'Modern bread', span: 'after 1900', palette: { ...ERA_PALETTES.deep } },
    ],
    steps: [
      { id: 'intro', kind: 'chapter', era: 'early', title: 'Welcome', pathStepId: 'overview', kicker: 'Start', headline: 'Bread in ten minutes', body: 'How flour, water and time became the loaf.' },
      exhibit('e1', 'early', [a('arxiv', 'Attention is all you need', { type: 'paper' })]),
      // every interaction names what it teaches and is picked for it (the gate's interaction items: the builder makes
      // round 2's kinds, so its courses are held to them): a spectrum for where you stand, checks for one fact
      { id: 'p1', kind: 'spectrum', era: 'early', title: 'Your bread', interactionId: 'p1', teaches: 'stance', prompt: 'How often do you bake?', labels: ['Never', 'Every week'] },
      exhibit('e2', 'early', [a('nature', 'Deep learning'), a('wiki', 'Bread')], [...TAUGHT.e2]),
      { id: 'c1', kind: 'check', era: 'early', title: 'Quick check', interactionId: 'c1', teaches: 'recall', cites: [ARTIFACTS.nature], question: { type: 'truefalse', prompt: 'Yeast makes dough rise.', answer: true } },
      { id: 'pr1', kind: 'predict', era: 'early', title: 'Predict', interactionId: 'pr1', teaches: 'decide', cites: [ARTIFACTS.arxiv], prompt: 'What came next?', choices: ['Mills', 'Ovens'], answer: 'Mills', reveal: 'Mills came next.' },
      { id: 'k1', kind: 'eraCheck', era: 'early', title: 'Early check', pathStepId: 'check-early' },
      exhibit('e3', 'modern', [a('nasa', 'Apollo program')], [...TAUGHT.e3]),
      { id: 'cf1', kind: 'spectrum', era: 'modern', title: 'Where you stand', interactionId: 'cf1', teaches: 'stance', prompt: 'Sliced bread or a whole loaf?', labels: ['Sliced', 'Whole loaf'] },
      { id: 'a1', kind: 'artifact', era: 'modern', title: 'Read this', artifact: a('bbc', 'Science news'), reader: 'side' },
      { id: 'c2', kind: 'check', era: 'modern', title: 'Check two', interactionId: 'c2', teaches: 'recall', cites: [ARTIFACTS.nasa], question: { type: 'single', prompt: 'Which came first?', choices: ['Sliced bread', 'Toasters'], answer: 'Toasters' } },
      { id: 'k2', kind: 'eraCheck', era: 'modern', title: 'Modern check', pathStepId: 'check-modern' },
      { id: 'end', kind: 'finale', era: 'modern', title: 'Done', headline: 'You know your bread' },
    ],
  }
}

const fact = (id, url) => ({ id: `${id}-f1`, text: `A dated fact about ${id}, from its page.`, source: url, check: `${id} check` })
const read = (id, era, url) => ({ stepId: `read-${id}`, kind: 'read', parentStepId: 'overview', era, when: '1900', title: `Moment ${id}`, short: `What happened at ${id}.`, facts: [fact(id, url)], after: [`Why ${id} matters.`] })
const question = (n, factId) => ({ type: 'truefalse', prompt: `Statement ${n} about bread is true.`, answer: true, explain: `It is true (${n}).`, factId })
// each section check mixes a one-answer question with round 2's graded ones (a check group)
const place = (factId) => ({ type: 'place', teaches: 'when', prompt: 'Put the two moments on their years.', unit: 'year', range: [1890, 1960], chips: [{ id: 'mills', label: 'Roller mills', at: 1900, factId }, { id: 'slicer', label: 'The bread slicer', at: 1928, factId }], tolerance: { full: 0, half: 1 }, explain: 'Mills came first, the slicer later.', factId })
const slot = (factId) => ({ type: 'slot', teaches: 'flow', prompt: 'Put the loaf\'s steps in order.', slots: [{ id: 's1', label: 'Step 1' }, { id: 's2', label: 'Step 2' }, { id: 's3', label: 'Step 3' }], pieces: [{ id: 'mix', label: 'Mix', slot: 's1' }, { id: 'rise', label: 'Let it rise', slot: 's2' }, { id: 'bake', label: 'Bake', slot: 's3' }, { id: 'fry', label: 'Fry it', slot: null }], explain: 'Mix, rise, bake.', factId })
const estimateQ = (factId) => ({ type: 'estimate', teaches: 'how-much', prompt: 'How many minutes does a loaf bake?', scale: 'linear', range: [0, 120], unit: 'number', mode: 'point', answer: 40, tolerance: { kind: 'abs', full: 5, half: 15 }, explain: 'About forty minutes.', factId })
const tree = (factId) => ({ type: 'tree', teaches: 'is-a', prompt: 'Sort the breads under their kinds.', root: 'Bread', parents: [{ id: 'yeast', label: 'Yeast breads' }, { id: 'flat', label: 'Flatbreads' }], cards: [{ id: 'baguette', label: 'Baguette', under: 'yeast' }, { id: 'tortilla', label: 'Tortilla', under: 'flat' }, { id: 'brioche', label: 'Brioche', under: 'yeast' }], explain: 'Yeast makes a loaf rise.', factId })
const rankQ = (factId) => ({ type: 'rank', prompt: 'Order the steps from first to last.', items: ['Grind the grain', 'Mix the dough', 'Bake the loaf'], answer: ['Grind the grain', 'Mix the dough', 'Bake the loaf'], explain: 'Grain, dough, loaf.', factId })
const QUESTIONS = { early: (factId) => [question(1, factId), place(factId), slot(factId)], modern: (factId) => [estimateQ(factId), rankQ(factId), tree(factId)] }
const check = (stepId, era, factId) => ({ stepId, kind: 'check', era, title: `Check: ${era}`, passMark: 75, questions: QUESTIONS[era](factId) })

export function fixtureEntry(opts = {}) {
  return {
    title: 'Bread basics',
    summary: 'How flour, water and time became the loaf, in ten minutes.',
    description: 'Three moments in the story of bread, a short check after each part, and a badge at the end.',
    course: {
      title: 'Bread basics', summary: 'How flour, water and time became the loaf.', level: 'intro', minutes: 10,
      completion: { passMark: 75 }, badge: { name: 'Bread basics', color: '#5b3fd6', criteria: 'Opened every moment and passed each check.' }, recertMonths: 0,
    },
    steps: [
      { stepId: 'overview', kind: 'present', title: 'Bread basics', intro: 'Three moments in the story of bread.', closing: 'Bake something.', eras: [{ id: 'early', heading: 'Before 1900: early bread' }, { id: 'modern', heading: 'After 1900: modern bread' }] },
      read('e1', 'early', ARTIFACTS.arxiv), read('e2', 'early', ARTIFACTS.nature), check('check-early', 'early', 'e1-f1'),
      read('e3', 'modern', ARTIFACTS.nasa), check('check-modern', 'modern', 'e3-f1'),
    ],
    script: fixtureScript(opts),
  }
}

export const RUBRIC = Object.freeze({ scores: { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 4 } })

/** A courseDrafts row of userId's, ready to publish. */
export function fixtureDraft(userId, over = {}) {
  return { _id: over._id || `draft-${userId}`, userId, entry: fixtureEntry(over), minutes: 10, policy: { sensitive: [] }, rubric: RUBRIC, suggested: { topic: 'history', tags: ['bread', 'baking'] }, createdAt: new Date(FIXTURE_NOW), ...over.fields }
}

/**
 * The real slate publisher (server/learn/course-publish.mjs) over in-memory stores: a public course is published as
 * compileCourse() slates, so the public course tests make real slate documents, keys and tours.
 */
export function courseSlateWorld({ now = () => FIXTURE_NOW } = {}) {
  const slates = libraryCollection(); const events = libraryCollection(); const access = libraryCollection(); const presentations = libraryCollection()
  const keysCol = libraryCollection()
  const keys = createLearnKeys({ collection: keysCol, now })
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore: createSlateSaveCore({ slates, events, now }), slates, access, presentations, keys,
    generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `https://app.example/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  return { publisher, slates, access, presentations, keys, keysCol }
}
