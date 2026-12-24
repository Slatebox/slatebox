// Eval cases for custom shapes (spec 6.5): each runs a built-in sample (fixtures/shape.mjs) with the
// candidate prompt on the binding's primary model. Deterministic checks block a publish; latency is
// reported.
const KINDS = ['scene', 'object', 'sticker', 'pattern', 'border', 'icons', 'logo']

export default [
  { name: 'A cloud with a hole', sample: 'cloud', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'An arrow', sample: 'arrow', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  { name: 'A house', sample: 'house', assert: ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 20000 }] },
  // Describe a drawing: one SVG that passes the sanitizer and the quality checks (slateboxjs/draw readDrawing).
  { name: 'A drawing of a mug', sample: 'drawing-object', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A drawing of a rocket over a city', sample: 'drawing-scene', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 60000 }] },
  { name: 'A drawing in two colors', sample: 'drawing-colors', assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 60000 }] },
  // A drawing for a design: the answer can be finished as its kind (slateboxjs/art readArt).
  ...KINDS.map((kind) => ({ name: `A drawing for a design: ${kind}`, sample: `drawing-kind-${kind}`, assert: ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 60000 }] })),
]
