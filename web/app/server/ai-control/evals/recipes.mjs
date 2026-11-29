// Eval cases for recipes: each purpose answers with the answer tool, an object the recipe reads.
const checks = ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }]
export default [
  { name: 'Reading Slack threads', sample: 'ledger', assert: checks },
  { name: 'A weekly channel summary', sample: 'digest', assert: checks },
  { name: 'Grouping terms', sample: 'clusters', assert: checks },
  { name: 'Naming a code module', sample: 'module', assert: checks },
  { name: 'A pull request\'s impact', sample: 'pr', assert: checks },
  { name: 'The roadmap this week', sample: 'roadmap', assert: checks },
  { name: 'Which sheet column is which', sample: 'columns', assert: checks },
  { name: 'A design doc into a diagram', sample: 'draft', assert: checks },
  { name: 'Text into a diagram', sample: 'text', assert: checks },
]
