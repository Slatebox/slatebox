// A round 2 course script for the tests (course-interactions-r2, units A2 and A3): the AI 2010 to 2026 script with one
// step of every round 2 kind added and era 1's check made a check group (a timeline, a classic question from the path,
// a tree and a pipeline). Every date, number and order is one the course already teaches (MOMENTS), as a real rework
// must be; this is a test fixture, not the A6 rework.
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'

// The classic AI course (frozen before its round 2 rework), so these fixtures add each round 2 kind to a course of
// column kinds only and the "steps round 2 does not touch compile as before" checks keep their meaning.
export const AI = AI_2010_2026_CLASSIC

/** One valid step of each round 2 kind, keyed by kind (ids and interactionIds unique across them). */
export const R2_STEPS = Object.freeze({
  timeline: {
    id: 'q-r2-timeline', kind: 'timeline', era: 'era-1', pathStepId: 'alphago', title: 'Era 1 on a timeline', interactionId: 'q-r2-timeline', teaches: 'when',
    prompt: 'Drop era 1\'s moments on the years they happened.', unit: 'year', range: [2009, 2017],
    chips: [
      { id: 'watson', label: 'Watson wins Jeopardy!', at: 2011, factId: 'watson-f1' },
      { id: 'alexnet', label: 'AlexNet wins ImageNet', at: 2012, factId: 'alexnet-f1' },
      { id: 'gans', label: 'The GAN paper is posted', at: 2014, factId: 'gans-f1' },
      { id: 'alphago', label: 'AlphaGo beats Lee Sedol', at: 2016, factId: 'alphago-f1' },
    ],
    anchors: [{ label: 'DeepMind is founded', at: 2010 }],
  },
  estimate: {
    id: 'q-r2-estimate', kind: 'estimate', era: 'era-2', pathStepId: 'gpt3', title: 'How big was GPT-3?', interactionId: 'q-r2-estimate', teaches: 'how-much', factId: 'gpt3-f1',
    prompt: 'GPT-3 was much larger than GPT-2. How many parameters did it have?', scale: 'log', range: [1e8, 1e13], unit: 'number', format: 'count',
    answer: 1.75e11, anchors: [{ label: 'GPT-2: 1.5 billion', at: 1.5e9 }], reveal: 'GPT-3 had 175 billion parameters; the full GPT-2 had 1.5 billion.',
  },
  spectrum: {
    id: 'q-r2-spectrum', kind: 'spectrum', era: 'era-2', pathStepId: 'gpt2', title: 'Hold back or share?', interactionId: 'q-r2-spectrum', teaches: 'stance',
    prompt: 'Should a lab hold back a model until it understands the risks?', labels: ['Always hold back', 'Always share'],
  },
  rank: {
    id: 'q-r2-rank', kind: 'rank', era: 'era-2', pathStepId: 'anthropic', title: 'What mattered most?', interactionId: 'q-r2-rank', teaches: 'priority',
    prompt: 'Rank what mattered most in this era.', items: ['The transformer', 'Pre-training on lots of text', 'Making models bigger', 'AI for science'],
  },
  tree: {
    id: 'q-r2-tree', kind: 'tree', era: 'era-2', pathStepId: 'gpt1-bert', title: 'Models by family', interactionId: 'q-r2-tree', teaches: 'is-a',
    prompt: 'Sort each model under the kind of model it is.', root: 'Models of this era',
    parents: [{ id: 'language', label: 'Language models' }, { id: 'science', label: 'Science models' }],
    cards: [
      { id: 'gpt2', label: 'GPT-2', under: 'language' }, { id: 'bert', label: 'BERT', under: 'language' },
      { id: 'gpt3', label: 'GPT-3', under: 'language' }, { id: 'alphafold', label: 'AlphaFold 2', under: 'science' },
    ],
  },
  pipeline: {
    id: 'q-r2-pipeline', kind: 'pipeline', era: 'era-2', pathStepId: 'gpt1-bert', title: 'The recipe', interactionId: 'q-r2-pipeline', teaches: 'flow',
    prompt: 'Assemble the recipe GPT-1 and BERT made standard.',
    slots: [{ id: 'data', caption: 'Lots of text to learn from' }, { id: 'pre', caption: 'Pre-train: learn from that text' }, { id: 'tune', caption: 'Then train on one task' }, { id: 'use', label: 'Use it' }],
    pieces: [
      { id: 'text', label: 'Lots of text', slot: 'data' }, { id: 'pretrain', label: 'Pre-train', slot: 'pre' },
      { id: 'task', label: 'Train on a task', slot: 'tune' }, { id: 'ship', label: 'Put it to work', slot: 'use' }, { id: 'rules', label: 'Write rules by hand', slot: null },
    ],
  },
})

/** The era 1 check as a group: a timeline, a classic question (the path's own), a tree and a pipeline. */
export const ERA1_GROUP = Object.freeze([
  {
    type: 'place', prompt: 'Place each moment on its year.', unit: 'year', range: [2009, 2017], tolerance: { full: 0, half: 1 },
    chips: [{ id: 'deepmind', label: 'DeepMind is founded', at: 2010 }, { id: 'alexnet', label: 'AlexNet wins ImageNet', at: 2012 }, { id: 'gans', label: 'The GAN paper is posted', at: 2014 }, { id: 'alphago', label: 'AlphaGo beats Lee Sedol', at: 2016 }],
    explain: 'DeepMind 2010, AlexNet 2012, GANs 2014, AlphaGo 2016.',
  },
  { type: 'single', prompt: 'Which TV quiz show did IBM\'s Watson win in 2011?', choices: ['Jeopardy!', 'Who Wants to Be a Millionaire?', 'Wheel of Fortune', 'Family Feud'], answer: 'Jeopardy!', explain: 'Watson beat champions Brad Rutter and Ken Jennings on Jeopardy!.' },
  {
    type: 'tree', prompt: 'Sort each system under what it did.', root: 'Era 1 systems',
    parents: [{ id: 'games', label: 'Played games' }, { id: 'images', label: 'Worked with images' }],
    cards: [{ id: 'alphago', label: 'AlphaGo', under: 'games' }, { id: 'watson', label: 'Watson', under: 'games' }, { id: 'alexnet', label: 'AlexNet', under: 'images' }, { id: 'gans', label: 'GANs', under: 'images' }],
  },
  {
    type: 'slot', prompt: 'How does a GAN learn? Put the steps in the loop.',
    slots: [{ id: 'make', caption: 'The maker makes a sample' }, { id: 'judge', caption: 'The judge says real or fake' }, { id: 'learn', caption: 'Both learn from the verdict' }], loop: true,
    pieces: [{ id: 'maker', label: 'Maker makes a sample', slot: 'make' }, { id: 'judge', label: 'Judge calls it', slot: 'judge' }, { id: 'learn', label: 'Both improve', slot: 'learn' }],
  },
])

/** The AI script with every round 2 kind and the era 1 check group (a deep copy: the library's own is untouched). */
export function r2Script() {
  const script = structuredClone(AI.script)
  const at = (id) => script.steps.findIndex((s) => s.id === id)
  script.steps.splice(at('q-check-watson') + 1, 0, structuredClone(R2_STEPS.timeline))
  script.steps.find((s) => s.id === 'c-check-era-1').questions = structuredClone(ERA1_GROUP)
  script.steps.splice(at('q-predict-gpt3') + 1, 0, structuredClone(R2_STEPS.estimate))
  script.steps.splice(at('q-poll-gpt2') + 1, 0, structuredClone(R2_STEPS.spectrum))
  script.steps.splice(at('q-poll-era-2') + 1, 0, structuredClone(R2_STEPS.rank))
  script.steps.splice(at('q-check-transformer') + 1, 0, structuredClone(R2_STEPS.pipeline))
  script.steps.splice(at('q-check-transformer') + 1, 0, structuredClone(R2_STEPS.tree))
  script.steps.splice(at('q-end-confidence') + 1, 0, {
    id: 'q-r2-spectrum-end', kind: 'spectrum', era: 'era-3', pathStepId: 'agents', title: 'Now?', interactionId: 'q-r2-spectrum-end', teaches: 'stance',
    prompt: 'Now: should a lab hold back a model until it understands the risks?', labels: ['Always hold back', 'Always share'], pairsWith: 'q-r2-spectrum',
  })
  return script
}
