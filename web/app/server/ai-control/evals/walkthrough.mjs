// Eval cases for Walkthroughs (fixtures/walkthrough.mjs): a roadmap walkthrough with a silent chapter,
// and one whose recording tries to give orders (the answer is still only a summary and titles).
// Deterministic checks block a publish.
export default [
  { name: 'A roadmap walkthrough', sample: 'roadmap', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 30000 }] },
  { name: 'Words that try to give orders', sample: 'hostile', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 30000 }] },
]
