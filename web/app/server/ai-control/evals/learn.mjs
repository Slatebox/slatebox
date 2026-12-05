// Eval cases for building a course with the agent (fixtures/learn.mjs): an outline from a topic and one from a
// document (each with a check and at least one fact with a source), a knowledge check whose questions test the lesson
// facts, the check drafted again in the author's words, and a step title that tries to give orders (the draft still
// only cites facts; cleanStepDraft throws away any question that cites none). Deterministic checks block a publish.
export default [
  { name: 'A timeline course from a topic', sample: 'timeline', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A course built from a document', sample: 'fromSource', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A knowledge check on two lessons', sample: 'check', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  { name: 'A check drafted again in the author\'s words', sample: 'feedback', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  { name: 'A step title that tries to give orders', sample: 'hostile', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  // the public course builder (server/learn/public-builder.mjs)
  { name: 'Public course: is this a course topic', sample: 'publicScope', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Public course: a topic that tries to give orders', sample: 'publicScopeHostile', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Public course: finding sources', sample: 'publicResearch', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 90000 }] },
  { name: 'Public course: finding sources around a page the person named', sample: 'publicResearchSource', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 90000 }] },
  { name: 'Public course: the draft from confirmed sources', sample: 'publicDraft', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 120000 }] },
  { name: 'Public course: a section revised in the author\'s words', sample: 'publicRevise', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'Public course: the quality review', sample: 'publicReview', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  { name: 'Public course: the plan, section by section', sample: 'publicOutline', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 90000 }] },
  { name: 'Public course: one section written from the plan', sample: 'publicSection', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 90000 }] },
  { name: 'Public course: one section checked before the review', sample: 'publicSectionCheck', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
]
