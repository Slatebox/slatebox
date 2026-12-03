// Eval cases for a picture of a class roster (fixtures/roster.mjs): a printed list, and a gradebook page
// whose teacher, heading, ids and grades must be left out. Deterministic checks block a publish.
export default [
  { name: 'A printed class list', sample: 'list', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A gradebook page with a teacher, ids and grades', sample: 'gradebook', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }] },
]
