// Eval cases for picture or document to diagram (fixtures/vision.mjs): a screenshot of a flow, a process
// written out, a plan changed in the person's words, and a document whose words try to give orders (the draft still draws the process).
// Deterministic checks block a publish. The recall set of 20 pictures (vision-set.mjs) runs live
// against an app (scripts/evals/picture-to-diagram/live.mjs).
export default [
  { name: 'A screenshot of a sign-up flow', sample: 'picture', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A process written out', sample: 'document', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A plan changed in the person\'s words', sample: 'revise', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'Words that try to give orders', sample: 'hostile', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
]
