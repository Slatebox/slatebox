// The guided script of "Backprop from scratch" (course v2, camera 2; imports/api/common/learn/course-script.mjs has the
// schema): a section per lesson, each with its lecture segment (the official player, from the chapter's start), its
// exhibit (a code card of micrograd's own lines, the lines the lesson is about lit: the place the camera pushes into),
// the learner's own predictions and estimates, and the lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: a prediction after the code
// that answers it, an estimate on a number line for every number the chain rule produces, a tree to build the
// expression graph, a flow for the training loop, a ranking and spectrums for where the learner stands. Every graded
// truth names its fact (backprop-from-scratch.mjs); every fact names its page. Quotes are 15 words or fewer, verbatim,
// each named. Art is the app's own kit; no logo. Plain words and US spelling.
import { estimate, pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { AUTHOR, EXCERPTS, LECTURES, MICROGRAD_COPYRIGHT, MICROGRAD_DEMO, MICROGRAD_ENGINE, MICROGRAD_NN, MICROGRAD_REPO, MIT_LICENSE_URL, MIT_NOTICE, NOT_ENDORSED, VERIFIED, ZERO_TO_HERO_REPO, segment } from './ai-code.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-derivatives', 'q-predict-sign', 'c-check-derivatives', 'x-value-graph', 'c-check-value-graph', 'x-backprop-by-hand'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-derivatives': ['bp-f3', 'bp-f4'],
  'x-value-graph': ['bp-f5', 'bp-f6', 'bp-f8'],
  'x-backprop-by-hand': ['bp-f9', 'bp-f10'],
  'x-backward-automatic': ['bp-f11', 'bp-f12', 'bp-f13'],
  'x-pytorch': ['bp-f14', 'bp-f15'],
  'x-neural-net': ['bp-f17', 'bp-f20', 'bp-f21', 'bp-f27'],
  'x-train-it': ['bp-f22', 'bp-f23', 'bp-f24', 'bp-f25', 'bp-f26'],
})

// A blueprint look: a near-black ground per lesson with one signal color. Each passes WCAG AA (ink and muted 4.5:1 on
// bg and bg2, accent 3:1 on bg): the palettes of the first catalog courses, checked by the course-page contrast test.
const ERAS = [
  { id: 'opening', title: 'Backprop from scratch', span: 'Seven lessons', palette: { bg: '#0d1117', bg2: '#1b2330', ink: '#eef3fb', accent: '#5ce1e6', accent2: '#f7b2ff', muted: '#b6c2d4' } },
  { id: 'derivatives', title: 'What a derivative tells you', span: 'Lesson 1', palette: { bg: '#101820', bg2: '#1d2d3b', ink: '#f2f6fa', accent: '#ffb547', accent2: '#8bd3ff', muted: '#b4c3d1' } },
  { id: 'graph', title: 'A value that remembers', span: 'Lesson 2', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'by-hand', title: 'Backprop by hand', span: 'Lesson 3', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
  { id: 'automatic', title: 'Make it automatic', span: 'Lesson 4', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'pytorch', title: 'The same thing in PyTorch', span: 'Lesson 5', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
  { id: 'network', title: 'A neural network from neurons', span: 'Lesson 6', palette: { bg: '#1e1a0b', bg2: '#3a3216', ink: '#fffbe9', accent: '#facc15', accent2: '#a5b4fc', muted: '#d6cda6' } },
  { id: 'training', title: 'Train it', span: 'Lesson 7', palette: { bg: '#06201a', bg2: '#0e3b31', ink: '#eafaf3', accent: '#5dfdb0', accent2: '#ffb86b', muted: '#a8d3c4' } },
]

const art = (id, type, title, url, date, check) => ({ id, type, title, org: AUTHOR, date, venue: 'GitHub', url, verifiedAt: VERIFIED, check })
const A = {
  engine: art('mg-engine', 'code', 'micrograd: engine.py', MICROGRAD_ENGINE, '2020', 'stores a single scalar value and its gradient'),
  nn: art('mg-nn', 'code', 'micrograd: nn.py', MICROGRAD_NN, '2020', 'class MLP(Module):'),
  demo: art('mg-demo', 'code', 'micrograd: demo.ipynb', MICROGRAD_DEMO, '2020', 'model.zero_grad()'),
  repo: art('mg-repo', 'page', 'micrograd on GitHub', MICROGRAD_REPO, '2020', 'A tiny Autograd engine'),
  syllabus: art('zth-syllabus', 'page', 'Neural Networks: Zero to Hero, lecture list', ZERO_TO_HERO_REPO, '2022', 'Becoming a Backprop Ninja'),
}
const quote = (text, source) => ({ text, by: `${AUTHOR}, micrograd on GitHub`, source, check: text, verifiedAt: VERIFIED })

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit (its code card) that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const L = LECTURES.micrograd

/** The script, given the course's path steps (lessons with their facts, checks). */
export function backpropScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`backprop script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    derivatives: exhibit('derivatives', 'derivatives', lesson('derivatives').title, '0:08:08', 'learning', 'Books under a lamp: one number, and how it moves.', [A.engine, A.repo], {
      ...notes('derivatives'),
      code: { ...EXCERPTS.mgPow, caption: 'The power rule as micrograd writes it: the incoming gradient times n times x to the power n minus 1. For a**2 at a = 3 that is 2 x 3 = 6.' },
      beforeAfter: { before: 'Nudge an input, guess the output', after: 'grad says how far and which way' },
    }),
    graph: exhibit('value-graph', 'graph', lesson('value-graph').title, '0:19:09', 'data-cloud', 'A cloud of linked points: every result remembers its inputs.', [A.engine, A.repo], {
      quote: quote('A tiny Autograd engine', MICROGRAD_REPO),
      ...notes('value-graph'),
      code: { ...EXCERPTS.mgValue, caption: 'data and grad, then the two links back: _prev (the Values this one came from) and _op (the operation). The sum\'s _backward passes its gradient straight to both inputs.' },
      buildsOn: [{ id: 'x-derivatives', label: 'grad on every value' }],
    }),
    byHand: exhibit('backprop-by-hand', 'by-hand', lesson('backprop-by-hand').title, '0:32:10', 'science-lab', 'A workbench: the chain rule, one operation at a time.', [A.engine], {
      ...notes('backprop-by-hand'),
      code: { ...EXCERPTS.mgMul, caption: 'A product\'s backward step: each input\'s gradient gets the other input\'s value times the output\'s gradient. Trace it on L = (a * b + c) * f.' },
      beforeAfter: { before: 'L.grad = 1 at the output', after: 'Every input knows how it moves L' },
      buildsOn: [{ id: 'x-value-graph', label: 'Walk the graph back' }],
    }),
    automatic: exhibit('backward-automatic', 'automatic', lesson('backward-automatic').title, '1:09:02', 'road-ahead', 'A road back to the start: every node visited once, in order.', [A.engine], {
      ...notes('backward-automatic'),
      code: { ...EXCERPTS.mgBackward, caption: 'Order the graph so each node comes after its inputs, set the output\'s grad to 1, then walk it in reverse calling each _backward.' },
      buildsOn: [{ id: 'x-backprop-by-hand', label: 'Your work by hand' }],
    }),
    pytorch: exhibit('pytorch', 'pytorch', lesson('pytorch').title, '1:39:31', 'city-skyline', 'A skyline: the same rule, at the scale of whole tensors.', [A.repo], {
      quote: quote('Potentially useful for educational purposes.', MICROGRAD_REPO),
      ...notes('pytorch'),
      beforeAfter: { before: 'micrograd: one scalar at a time', after: 'PyTorch: whole tensors at once' },
    }),
    network: exhibit('neural-net', 'network', lesson('neural-net').title, '1:43:55', 'team-meeting', 'Many hands at one table: neurons in a layer.', [A.nn], {
      ...notes('neural-net'),
      code: { ...EXCERPTS.mgNeuron, caption: 'One weight per input and one bias; the weighted sum goes through ReLU unless the neuron stays linear. parameters() is the list training will tune.' },
      buildsOn: [{ id: 'x-backward-automatic', label: 'Gradients for free' }],
    }),
    training: exhibit('train-it', 'training', lesson('train-it').title, '2:01:12', 'growth-summit', 'A path climbing to a summit: the loss going down, step by step.', [A.nn, A.demo, A.syllabus], {
      ...notes('train-it'),
      code: { ...EXCERPTS.mgZeroGrad, caption: 'zero_grad sets every gradient back to 0. Every _backward adds with +=, so without this each step\'s gradients pile on the last.' },
      beforeAfter: { before: 'Random weights, high loss', after: 'Trained weights, low loss' },
      buildsOn: [{ id: 'x-neural-net', label: 'The parameters to tune' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'derivatives', 'A Slatebox course', 'Backprop from scratch', { scene: 'neural-net', alt: 'Three layers of linked nodes, the gradient flowing back from the output to the input.' },
      'Seven lessons on a tiny engine you can read in one sitting: derivatives, the expression graph, the chain rule by hand and in code, a neural network, and the loop that trains it. Each lesson has its lecture segment, the real code and a check.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'derivatives', 'opening', 'Before we start: how well could you explain backpropagation to a teammate?', ['Not at all', 'Line by line'], { title: 'How sure are you?' }),
    rank('q-want', 'derivatives', 'opening', 'What do you most want from this course?', ['Read training code with confidence', 'Debug a model that will not learn', 'Explain backprop to my team', 'Build a small network myself'], { title: 'Rank it, then see the class', direction: 'most wanted first' }),
    // ---- lesson 1
    chapter('ch-derivatives', 'derivatives', 'derivatives', 'Lesson 1', 'What a derivative tells you', { scene: 'learning', alt: 'Books under a lamp: one number, and how it moves.' }),
    X.derivatives,
    predict('q-predict-sign', 'derivatives', 'derivatives', 'y = a * b, with a = 2 and b = -3. You nudge a up by a tiny amount. What does y do?',
      ['Goes down, about 3 times the nudge', 'Goes up, about 3 times the nudge', 'Goes down, about 2 times the nudge', 'Stays the same'],
      'Goes down, about 3 times the nudge',
      'y.backward() starts y\'s own gradient at 1 and sends it back. For a product, each input\'s gradient gets the other input\'s value times the output\'s gradient: a.grad = b x y.grad and b.grad = a x y.grad. So a.grad is b, which is -3: y moves 3 times as far as the nudge, the other way. The card shows the same idea for a power.',
      'bp-f4', [A.engine.url]),
    segment('derivatives', 'derivatives', L(488, 1149), 'Go deeper, watch: derivatives, one input then several', 'Derivatives of a simple function, then of several inputs.'),
    eraCheck('derivatives', 'check-derivatives', 'Check: what a derivative tells you'),
    // ---- lesson 2
    chapter('ch-graph', 'graph', 'value-graph', 'Lesson 2', 'A value that remembers where it came from', { scene: 'data-cloud', alt: 'Linked points: every result keeps its inputs.' }),
    X.graph,
    segment('value-graph', 'graph', L(1149, 1930), 'Go deeper, watch: the Value object and its graph', 'The core Value object of micrograd, and drawing its graph.'),
    eraCheck('graph', 'check-value-graph', 'Check: a value that remembers'),
    // ---- lesson 3
    chapter('ch-by-hand', 'by-hand', 'backprop-by-hand', 'Lesson 3', 'Backprop by hand', { scene: 'science-lab', alt: 'A workbench: one operation at a time.' }),
    // the forward pass first, on a number line: the backward pass starts from this graph's values
    estimate('q-forward-L', 'backprop-by-hand', 'by-hand', 'First the forward pass. a = 2, b = -3, c = 10, f = -2. What is L = (a * b + c) * f?', {
      range: [-20, 20], unit: 'number', format: 'plain', answer: -8, tolerance: { kind: 'abs', full: 0, half: 2 },
      reveal: 'a * b = -6, plus 10 is 4, times -2 is -8. Now walk the gradients back from L.', factId: 'bp-f6', title: 'Estimate it', derive: true,
    }),
    X.byHand,
    // one link of the chain before the check walks two (2026-12-10 replay: the card said "trace it" but showed no trace)
    {
      id: 'q-chain-step', pathStepId: 'backprop-by-hand', era: 'by-hand', kind: 'predict', title: 'Try one link', interactionId: 'q-chain-step', teaches: 'decide',
      prompt: 'Warm up: L = d * f with f = -2, and L.grad = 1. What is d.grad?',
      choices: ['-2', '2', '1', '-8'],
      answer: '-2',
      reveal: '-2: the product passes d the other input\'s value, f = -2, times L.grad = 1. A sum then passes d.grad to both of its inputs unchanged, and a product below it scales it again by its other input.',
      factId: 'bp-f10', cites: [A.engine.url],
    },
    segment('backprop-by-hand', 'by-hand', L(1930, 4142), 'Go deeper, watch: backpropagation by hand', 'Two manual examples: a small expression, then a neuron.'),
    eraCheck('by-hand', 'check-backprop-by-hand', 'Check: backprop by hand'),
    // ---- lesson 4
    chapter('ch-automatic', 'automatic', 'backward-automatic', 'Lesson 4', 'Make it automatic', { scene: 'road-ahead', alt: 'A road back to the start.' }),
    X.automatic,
    predict('q-predict-plus-equals', 'backward-automatic', 'automatic', 'b = a + a, then b.backward(). If each _backward set grad with = instead of +=, what would a.grad be?',
      ['1', '2', '0', '4'],
      '1',
      'With =, the second input\'s update overwrites the first, so a.grad = 1. In micrograd each _backward adds to grad (+=) rather than setting it, so a Value used twice gets the sum of both contributions: a.grad = 2, which is right, since b = 2a.',
      'bp-f13', [A.engine.url]),
    segment('backward-automatic', 'automatic', L(4142, 5225), 'Go deeper, watch: backward for each operation, then for the graph', 'Backward per operation, topological sort, and a bug when a node is used twice.'),
    eraCheck('automatic', 'check-backward-automatic', 'Check: make it automatic'),
    // ---- lesson 5
    chapter('ch-pytorch', 'pytorch', 'pytorch', 'Lesson 5', 'The same thing in PyTorch', { scene: 'city-skyline', alt: 'A skyline: the same rule, at scale.' }),
    spectrum('q-scalars', 'pytorch', 'pytorch', 'Where would you rather track down a wrong gradient first?', ['In scalars, like micrograd', 'In tensors, like PyTorch']),
    X.pytorch,
    segment('pytorch', 'pytorch', L(5971, 6235), 'Go deeper, watch: the same thing in PyTorch', 'Doing the same computation in PyTorch, for comparison.'),
    eraCheck('pytorch', 'check-pytorch', 'Check: the same thing in PyTorch'),
    // ---- lesson 6
    chapter('ch-network', 'network', 'neural-net', 'Lesson 6', 'A neural network from neurons', { scene: 'team-meeting', alt: 'Many hands at one table.' }),
    X.network,
    estimate('q-neuron-params', 'neural-net', 'network', 'Neuron(3) takes 3 inputs. How many parameters does it hold?', {
      range: [0, 10], unit: 'number', format: 'plain', answer: 4, tolerance: { kind: 'abs', full: 0, half: 1 },
      reveal: 'A Neuron holds one weight per input and one bias: three weights and one bias, 4. Now count a whole network, where each layer\'s inputs are the last layer\'s outputs.', factId: 'bp-f17', title: 'Estimate it',
    }),
    segment('neural-net', 'network', L(6235, 7272), 'Go deeper, watch: a neural network library in micrograd', 'Building a multi-layer perceptron, a tiny dataset and its loss, and gathering the parameters.'),
    eraCheck('network', 'check-neural-net', 'Check: a neural network from neurons'),
    // ---- lesson 7
    chapter('ch-training', 'training', 'train-it', 'Lesson 7', 'Train it', { scene: 'growth-summit', alt: 'A path climbing to a summit.' }),
    X.training,
    predict('q-predict-zero-grad', 'train-it', 'training', 'You leave model.zero_grad() out of the training loop. What happens to the gradients from step to step?',
      ['They pile up, step after step', 'They reset on their own', 'They all become 0', 'Nothing changes'],
      'They pile up, step after step',
      'Every _backward adds with +=, so without zero_grad each step\'s gradients land on top of the last step\'s, and the updates go wrong.',
      'bp-f22', [A.nn.url]),
    segment('train-it', 'training', L(7272, 8206), 'Go deeper, watch: training the network', 'Gradient descent by hand, training the network, and a summary.'),
    segment('train-it', 'training', { ...LECTURES.backpropNinja(781, 6924) }, 'Stretch: backprop through tensors', 'Stretch: the same chain rule by hand through a real network\'s tensors, exercises 1 to 4.', '-ninja'),
    // practice beside the stretch video, never scored: its layers are not taught in this course
    pipeline('q-ninja-order', 'train-it', 'training', 'Stretch: in the Backprop Ninja lecture, which way does the hand-made backward pass go?', {
      slots: [
        { id: 'loss', label: 'First', caption: 'Where the backward pass starts.' },
        { id: 'tanh', label: 'Then', caption: 'After the 2nd linear layer.' },
        { id: 'batchnorm', label: 'Next', caption: 'Just below the nonlinearity.' },
        { id: 'embedding', label: 'Finally', caption: 'After the 1st linear layer: the last stop.' },
      ],
      pieces: [
        { id: 'p-loss', label: 'Cross entropy loss', slot: 'loss', factId: 'bp-f26' },
        { id: 'p-tanh', label: 'tanh', slot: 'tanh', factId: 'bp-f26' },
        { id: 'p-batchnorm', label: 'batchnorm', slot: 'batchnorm', factId: 'bp-f26' },
        { id: 'p-embedding', label: 'Embedding table', slot: 'embedding', factId: 'bp-f26' },
      ],
      factId: 'bp-f26', graded: false, title: 'Stretch: put it in order',
    }),
    eraCheck('training', 'check-train-it', 'Check: train it'),
    // ---- closing
    reflect('q-reflect', 'train-it', 'training', 'Where in your own work would reading the backward pass have saved you time?', { toRetro: false }),
    spectrum('q-end-confidence', 'train-it', 'opening', 'Now: how well could you explain backpropagation to a teammate?', ['Not at all', 'Line by line'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'train-it', 'Where this comes from', 'Built on open code', { scene: 'learning', alt: 'Books under a lamp: open code, read and explained.' },
      `Code adapted from micrograd, ${MICROGRAD_COPYRIGHT}, MIT License. Lectures by ${AUTHOR}, embedded from YouTube. ${NOT_ENDORSED} Next: build a GPT from scratch.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Backprop from scratch', body: 'Worked through every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'backprop script')
  return {
    v: 1, courseId: 'backprop-from-scratch', readOnly: true,
    // a guided journey across the one slate: seven lessons along one line, each lesson's code card pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: `Code adapted from micrograd (${MICROGRAD_REPO}), ${MICROGRAD_COPYRIGHT}. ${MIT_NOTICE} Changes: excerpted and annotated on the slate; no line altered.`, who: AUTHOR, license: 'MIT', url: MIT_LICENSE_URL },
      { what: `Lectures by ${AUTHOR}, embedded with YouTube's own player and never copied. ${NOT_ENDORSED}`, who: AUTHOR, license: 'YouTube Terms of Service (embed only)', url: 'https://www.youtube.com/t/terms' },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
