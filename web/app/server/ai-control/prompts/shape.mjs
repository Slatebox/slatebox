// Custom shapes (surface shape): the text server/shapes/shape-core.mjs sends, version 0.
// Moved verbatim from shapeSystemPrompt, shapeUserPrompt, the retry in generateShapes and
// SHAPE_TOOL's description. Lowercase prose only (no placeholder tokens): the description is a
// variable, never spliced into the instructions.
import { DRAW_GUIDE } from 'slateboxjs/draw'
import { ART_GUIDES, ART_KINDS, ART_KIND_NAMES } from 'slateboxjs/art'
import { definePrompts } from './registry.mjs'

const server = (type) => ({ type, required: true, source: 'server' })

export default definePrompts([
  {
    id: 'shape.system',
    surface: 'shape',
    kind: 'system',
    slot: 'system',
    title: 'Custom shapes: instructions',
    body: 'You draw outlines for notes on a whiteboard canvas. Answer with the propose_shapes tool and exactly {{count}} clearly different takes on the shape the person describes. Each shape is one flat silhouette, drawn as a single svg path in a 0 0 100 100 box. Use absolute commands only (M, L, H, V, C, Q, A, Z) and plain decimal numbers. Close every part with Z. Separate parts must not overlap. Draw a hole as a part inside another part and set fillRule to evenodd; otherwise use nonzero. Use at most 200 commands and at most 12 parts. No text, letters or outlines of letters. Keep a calm, roughly rectangular area in the middle of the shape where a short label can sit. Give each shape a short name of two or three words. If you cannot call the tool, answer with only the json object it takes: {"shapes": [{"name": "...", "d": "...", "fillRule": "nonzero"}]}.',
    variables: { count: server('integer') },
  },
  {
    id: 'shape.user',
    surface: 'shape',
    kind: 'user',
    slot: 'user',
    title: 'Custom shapes: the request',
    body: 'The shape to draw: {{describe}}',
    variables: { describe: { type: 'string', required: true, source: 'user', untrusted: true } },
  },
  {
    id: 'shape.retry',
    surface: 'shape',
    kind: 'retry',
    slot: 'retry',
    title: 'Custom shapes: asking again for the missing ones',
    body: 'Some shapes could not be used ({{problems}}). Send {{missing}} more, following every rule.',
    variables: { problems: server('string'), missing: server('integer') },
  },
  {
    id: 'tool.propose_shapes',
    surface: 'shape',
    kind: 'tool-description',
    slot: 'tool',
    title: 'Custom shapes: the propose_shapes tool',
    body: 'Propose outlines for a note on a canvas, each one SVG path.',
  },
  // Describe a drawing (server/shapes/drawing-core.mjs): the style guide is slateboxjs/draw's own, and the request is what
  // its drawRequestText writes (the person's words quoted as data, the colors, the drawing to change, the reasons of a
  // second try). The checks on what comes back are code, whatever this text says.
  {
    id: 'drawing.system',
    surface: 'shape',
    kind: 'system',
    slot: 'drawingSystem',
    title: 'Describe a drawing: instructions',
    body: DRAW_GUIDE,
    variables: {},
  },
  {
    id: 'drawing.user',
    surface: 'shape',
    kind: 'user',
    slot: 'drawingUser',
    title: 'Describe a drawing: the request',
    body: '{{request}}',
    variables: { request: { type: 'string', required: true, source: 'user', untrusted: true } },
  },
  // One of the three drawings the Swap panel asks for (server/design/swap-runs.mjs), as the description drawing.user carries.
  // how: what sets this one apart from the other two (imports/api/common/design/swap.mjs). A check in code, whatever this
  // says, leaves out one that still looks like the drawing it is for.
  {
    id: 'drawing.swap',
    surface: 'shape',
    kind: 'user',
    slot: 'drawingSwap',
    title: 'Swap a drawing: what each of the three is told',
    body: '{{what}} {{how}} It takes the place of another drawing and must not look like it, neither in pose nor in outline. That one shows: {{old}}.',
    variables: {
      what: { type: 'string', required: true, source: 'user', untrusted: true },
      how: server('string'),
      old: { type: 'string', required: true, source: 'user', untrusted: true },
    },
  },
  // A drawing made for a design (settings.design.on): what each kind is told after drawing.system. The words are
  // slateboxjs/art's own; what a kind must be (a tile that repeats, six icons, a cut edge) is made sure of by its code.
  ...ART_KINDS.map((kind) => ({
    id: `drawing.kind.${kind}`,
    surface: 'shape',
    kind: 'system',
    slot: `drawingKind${kind[0].toUpperCase()}${kind.slice(1)}`,
    title: `Describe a drawing: ${ART_KIND_NAMES[kind].title.toLowerCase()}, for a design`,
    body: ART_GUIDES[kind],
    variables: {},
  })),
])
