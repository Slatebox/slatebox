// Test-run samples for custom shapes (surface shape). request() builds what shape-core.mjs sends;
// parses() is its own check (readCandidates, acceptCandidates): at least one usable outline.
import { SHAPE_TOOL, acceptCandidates, readCandidates } from '../../shapes/shape-core.mjs'
import { drawRequestText, readDrawing } from 'slateboxjs/draw'
import { ART_KINDS, artPrompt, readArt } from 'slateboxjs/art'
import { DRAWING_MAX_TOKENS, answerText } from '../../shapes/drawing-core.mjs'
import { swapHow } from '../../../imports/api/common/design/swap.mjs'
import { verdict } from './answer.mjs'

const sample = (id, title, describe) => ({
  id, title,
  values: {
    'shape.system': { count: 3 },
    'shape.user': { describe },
    'shape.retry': { problems: 'open_path', missing: 1 },
    'drawing.user': { request: drawRequestText({ describe }) },
  },
})
// Describe a drawing: the same surface, answered with one SVG instead of a tool call.
const drawing = (id, title, request) => ({
  id, title, drawing: true,
  values: { ...sample(id, title, request.describe).values, 'drawing.user': { request: drawRequestText(request) } },
})
// A drawing for a design, one of each kind: the drawing's prompt with the kind's own after it, in the design's colors.
const DESIGN_COLORS = [['accent', '#ffc229'], ['ink', '#1c2458'], ['accent2', '#cf2a1b'], ['soft', '#2f9a57'], ['paper', '#fff4da']].map(([name, hex]) => ({ name, hex }))
const ART_ASKS = {
  scene: 'a street market at dusk', object: 'a stack of pancakes', sticker: 'a smiling avocado', pattern: 'lemons and leaves',
  border: 'a vine with berries', icons: 'a neighborhood bakery', logo: 'a fox curled into a circle',
}
const artSlot = (kind) => `drawing.kind.${kind}`
const art = (kind) => {
  const request = { describe: ART_ASKS[kind], kind, colors: DESIGN_COLORS }
  return { id: `drawing-kind-${kind}`, title: `Drawing for a design, ${kind}: ${request.describe}`, drawing: true, art: request, values: { ...sample(kind, '', request.describe).values, 'drawing.user': { request: artPrompt(request).user } } }
}

// One of the three the Swap panel asks for (server/methods/design-swap.js): drawn as any description is.
const swap = { ...drawing('drawing-swap', 'Swap a drawing: a double scoop cone', { describe: 'a double scoop cone' }), swap: true }
swap.values['drawing.swap'] = { what: 'a double scoop cone.', how: swapHow(1, { said: true }), old: 'A pistachio ice cream bar, one bite gone' }

function drawingProblem(response, request) {
  const read = request ? readArt(answerText(response), request) : readDrawing(answerText(response))
  return read.ok ? null : read.problems.map((p) => p.message).join(' ')
}

export default {
  surface: 'shape',
  tool: SHAPE_TOOL.name,
  samples: [
    sample('cloud', 'A cloud with a hole in the middle', 'a cloud with a hole in the middle'),
    sample('arrow', 'An arrow pointing right', 'an arrow pointing right'),
    sample('house', 'A small house with a door', 'a small house with a door'),
    drawing('drawing-object', 'Drawing: a mug', { describe: 'a steaming coffee mug on a saucer' }),
    drawing('drawing-scene', 'Drawing: a rocket over a city', { describe: 'a rocket over a city at night' }),
    drawing('drawing-colors', 'Drawing: a fox in two colors', { describe: 'a sleeping fox', palette: ['#1f7a8c', '#f2a65a'] }),
    swap,
    ...ART_KINDS.map(art),
  ],
  toolFor: (chosen) => (chosen?.drawing ? null : SHAPE_TOOL.name),
  request: async (chosen, render) => (chosen?.drawing ? {
    system: chosen.art ? `${await render('drawing.system')}\n\n${await render(artSlot(chosen.art.kind))}` : await render('drawing.system'),
    prompts: [{ role: 'user', content: [{ type: 'text', text: chosen.swap ? drawRequestText({ describe: await render('drawing.swap') }) : await render('drawing.user') }] }],
    allowPlainText: true,
    maxTokens: DRAWING_MAX_TOKENS,
  } : {
    system: await render('shape.system'),
    prompts: [{ role: 'user', content: [{ type: 'text', text: await render('shape.user') }] }],
    functions: [{ ...SHAPE_TOOL, description: await render('tool.propose_shapes') }],
    function_call: { name: SHAPE_TOOL.name },
    allowPlainText: true,
    maxTokens: 6000,
  }),
  parses: (response, chosen) => verdict(() => (chosen?.drawing ? drawingProblem(response, chosen.art) : acceptCandidates(readCandidates(response)).shapes.length ? null : 'No usable outline came back.')),
}
