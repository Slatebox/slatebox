// Eval cases for Auto-organize with the agent (fixtures/projects.mjs): a messy project, one organized
// in the person's words, and one whose words try to give orders (the plan still only makes folders and
// moves slates; validatePlan never reads a delete). Deterministic checks block a publish.
export default [
  { name: 'A messy project', sample: 'messy', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  { name: 'By team, in the person\'s words', sample: 'byTeam', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
  { name: 'Words that try to give orders', sample: 'hostile', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 45000 }] },
]
