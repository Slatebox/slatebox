// Eval cases for Slatebox Live (surface call.build): each purpose answers with its own tool, an
// object the enterprise code reads (enterprise/live/requests.mjs).
const checks = ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }]
export default [
  { name: 'Folding a stretch of a call into the ledger', sample: 'build', assert: checks },
  { name: 'The recap when the call ends', sample: 'recap', assert: checks },
  { name: 'Reading a typed instruction', sample: 'steer', assert: checks },
]
