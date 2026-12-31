// Eval cases for the canvas conversation: an exec call with code, or a short reply.
export default [
  { name: 'Add ideas', sample: 'add-ideas', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Connect notes', sample: 'connect', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Their own items nobody read are not made up', sample: 'their-items', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Items the person wrote out are drawn', sample: 'given-items', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'A plan with owners nobody named is drawn', sample: 'about-tool', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'An ask that goes on with one for their tickets makes none up', sample: 'goes-on', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Made-up examples asked for are drawn', sample: 'example-items', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'A bare board is drawn with examples', sample: 'bare-board', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Public names are drawn', sample: 'public-names', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'Their own team, asked for in German, is not made up', sample: 'other-language', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 20000 }] },
]
