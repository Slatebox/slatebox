// Eval cases for recipes: each purpose answers with the answer tool, an object the recipe reads.
// Build your own recipe adds one case per drafting phrasing (fixtures/recipes-draft/cases.mjs): the
// ten site pages, edits, refusals and loop attempts, each checked for its trigger, reads, what it
// keeps and what it posts.
import { DRAFT_CASES } from '../fixtures/recipes-draft/cases.mjs'

const checks = ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }]
export default [
  { name: 'Reading Slack threads', sample: 'ledger', assert: checks },
  { name: 'A weekly channel summary', sample: 'digest', assert: checks },
  { name: 'Grouping terms', sample: 'clusters', assert: checks },
  { name: 'Describing a system', sample: 'system', assert: checks },
  { name: 'The parts of a container', sample: 'container', assert: checks },
  { name: 'A pull request\'s impact', sample: 'pr', assert: checks },
  { name: 'The roadmap this week', sample: 'roadmap', assert: checks },
  { name: 'Which sheet column is which', sample: 'columns', assert: checks },
  { name: 'A design doc into a diagram', sample: 'draft', assert: checks },
  { name: 'Text into a diagram', sample: 'text', assert: checks },
  { name: 'A recipe\'s agent shaping what it read', sample: 'shape', assert: checks },
  ...DRAFT_CASES.map((kase) => ({ name: `Drafting: ${kase.id}`, sample: `draft-${kase.id}`, assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 30000 }] })),
]
