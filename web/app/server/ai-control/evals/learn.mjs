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
]
