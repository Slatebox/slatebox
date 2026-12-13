// The guided script of "Inside a transformer, visually" (course v2, camera 2; imports/api/common/learn/course-script.mjs
// has the schema): a section per lesson, following one token down the model: its lecture chapter where 3Blue1Brown has
// one (the official player, from the chapter's start), its exhibit (a code card of llm-viz's own GPU code, the lines the
// lesson is about lit: the place the camera pushes into), the learner's own prediction or estimate first, and the
// lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: estimates on a number line for
// every number the shapes and formulas produce (log lines for parameter counts), trees for what is learned versus worked
// out and for what the causal mask lets a token see, flows for layer norm, the MLP and the whole trip, an order for the
// block and the softmax passes, predictions before the code that answers them, a ranking and spectrums for where the
// learner stands. Every graded truth names its fact (transformer-visually.mjs); every fact names its page. One quote,
// 13 words, verbatim and named. Art is the app's own kit; no logo. Plain words and US spelling.
import { estimate, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { segment } from './ai-code.mjs'
import { LESSONS, LLMVIZ_AUTHOR, LLMVIZ_COPYRIGHT, LLMVIZ_GPTMODEL, LLMVIZ_PROGRAM, LLMVIZ_REPO, MIT_NOTICE, TRANSFORMER_EXPLAINER, VERIFIED, VIZ_EXCERPTS, VIZ_LECTURES, VIZ_NOT_ENDORSED, WALKTHROUGH } from './viz-code.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-embedding', 'c-check-embedding', 'x-layer-norm', 'q-norm-value', 'c-check-layer-norm', 'x-attend'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-embedding': ['tv-f3', 'tv-f4', 'tv-f5', 'tv-f6', 'tv-f7', 'tv-f8', 'tv-f9'],
  'x-layer-norm': ['tv-f10', 'tv-f11', 'tv-f13', 'tv-f15'],
  'x-attend': ['tv-f19', 'tv-f20', 'tv-f21', 'tv-f22', 'tv-f23'],
  'x-softmax': ['tv-f24', 'tv-f25', 'tv-f27', 'tv-f28'],
  'x-mlp': ['tv-f30', 'tv-f31', 'tv-f32', 'tv-f33'],
  'x-stacking': ['tv-f35', 'tv-f36', 'tv-f37', 'tv-f38', 'tv-f39'],
  'x-output': ['tv-f40', 'tv-f41', 'tv-f42', 'tv-f44', 'tv-f47'],
})

// One token's descent: each lesson a layer deeper, its own signal color on a near-black ground. Each palette passes WCAG
// AA (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg): palettes of the earlier catalog courses, checked by the
// course-page contrast test.
const ERAS = [
  { id: 'opening', title: 'Inside a transformer', span: 'Seven layers down', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'embedding', title: 'Tokens become vectors', span: 'Lesson 1', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'norm', title: 'Layer norm', span: 'Lesson 2', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'attention', title: 'Self-attention', span: 'Lesson 3', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'softmax', title: 'Softmax', span: 'Lesson 4', palette: { bg: '#1d1406', bg2: '#3a2a0e', ink: '#fff6e6', accent: '#ffc94d', accent2: '#7cc7ff', muted: '#dcc9a6' } },
  { id: 'mlp', title: 'The MLP', span: 'Lesson 5', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'stack', title: 'Stack the blocks', span: 'Lesson 6', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
  { id: 'output', title: 'The output', span: 'Lesson 7', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
]

const viz = (id, type, title, url, check) => ({ id, type, title, org: LLMVIZ_AUTHOR, date: '2026', venue: 'GitHub', url, verifiedAt: VERIFIED, check })
const lessonPage = (id, title, date, url, check) => ({ id, type: 'article', title, org: '3Blue1Brown', date, venue: '3blue1brown.com', url, verifiedAt: VERIFIED, check })
const A = {
  model: viz('lv-model', 'code', 'llm-viz: src/llm/GptModel.ts', LLMVIZ_GPTMODEL, 'forward attention only'),
  shapes: viz('lv-program', 'code', 'llm-viz: src/llm/Program.ts', LLMVIZ_PROGRAM, 'C: 48, nHeads: 3, A: 48 / 3, nBlocks: 3, vocabSize: 3,'),
  walkEmbed: viz('lv-walk-embedding', 'code', 'llm-viz walkthrough: Embedding', WALKTHROUGH.embedding, 'are the first and only time we see integers in the model'),
  walkNorm: viz('lv-walk-layernorm', 'code', 'llm-viz walkthrough: Layer Norm', WALKTHROUGH.layerNorm, 'normalizes the values in each column of the matrix separately'),
  walkAttention: viz('lv-walk-attention', 'code', 'llm-viz walkthrough: Self Attention', WALKTHROUGH.selfAttention, 'The self-attention layer is perhaps the heart of the Transformer and of GPT.'),
  walkSoftmax: viz('lv-walk-softmax', 'code', 'llm-viz walkthrough: Softmax', WALKTHROUGH.softmax, 'simply exponentiate the values and then divide by the sum'),
  walkMlp: viz('lv-walk-mlp', 'code', 'llm-viz walkthrough: MLP', WALKTHROUGH.mlp, 'but it has a smooth curve rather than a sharp corner'),
  walkStack: viz('lv-walk-transformer', 'code', 'llm-viz walkthrough: Transformer', WALKTHROUGH.transformer, 'continuing the residual pathway'),
  walkOutput: viz('lv-walk-output', 'code', 'llm-viz walkthrough: Output', WALKTHROUGH.output, 'this time without a bias'),
  gpt: lessonPage('3b1b-gpt', 'Transformers, the tech behind LLMs', '2024-04', LESSONS.gpt, 'A visual introduction to transformers.'),
  attention: lessonPage('3b1b-attention', 'Attention in transformers, step-by-step', '2024-04', LESSONS.attention, 'Demystifying attention, the key mechanism inside transformers and LLMs.'),
  mlp: lessonPage('3b1b-mlp', 'How might LLMs store facts', '2024-08', LESSONS.mlp, 'Unpacking the multilayer perceptrons in a transformer'),
  explainer: { id: 'transformer-explainer', type: 'page', title: 'Transformer Explainer (try a live GPT-2 in the browser)', org: 'Polo Club of Data Science', date: '2024', venue: 'GitHub Pages', url: TRANSFORMER_EXPLAINER, verifiedAt: VERIFIED, check: 'Transformer Explainer' },
}
const quote = (text, source) => ({ text, by: `${LLMVIZ_AUTHOR}, LLM Visualization walkthrough`, source, check: text, verifiedAt: VERIFIED })

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit (its code card) that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const T5 = VIZ_LECTURES.transformers
const T6 = VIZ_LECTURES.attention
const T7 = VIZ_LECTURES.facts

/** The script, given the course's path steps (lessons with their facts, checks). */
export function transformerScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`transformer script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    embedding: exhibit('embedding', 'embedding', lesson('embedding').title, 'Embedding', 'data-cloud', 'A cloud of linked points: every token a point in a space of meaning.', [A.model, A.walkEmbed, A.shapes, A.gpt], {
      ...notes('embedding'),
      code: { ...VIZ_EXCERPTS.vzEmbed, caption: 'Each position gets its index (posArr), the token embedding (wte) and position embedding (wpe) each look up a column, and the two are added: the input embedding, C numbers per token.' },
      beforeAfter: { before: 'C B A B B C', after: 'Six columns of 48 numbers' },
    }),
    norm: exhibit('layer-norm', 'norm', lesson('layer-norm').title, 'Layer Norm', 'science-lab', 'A workbench: every column measured and set to the same scale.', [A.model, A.walkNorm], {
      ...notes('layer-norm'),
      code: { ...VIZ_EXCERPTS.vzNorm, caption: 'One pass over the column\'s C values keeps a running mean and M2; the result stores the mean and 1 over the standard deviation, with epsilon (normEps, 1e-5) inside the square root.' },
      beforeAfter: { before: 'Column 3, 3, 5, 5', after: '-1, -1, 1, 1' },
      buildsOn: [{ id: 'x-embedding', label: 'The input embedding' }],
    }),
    attention: exhibit('attend', 'attention', lesson('attend').title, 'Self Attention', 'team-meeting', 'A table of people: each asks, the ones before answer.', [A.model, A.walkAttention, A.attention, A.explainer], {
      quote: quote('The self-attention layer is perhaps the heart of the Transformer and of GPT.', WALKTHROUGH.selfAttention),
      ...notes('attend'),
      code: { ...VIZ_EXCERPTS.vzAttend, caption: 'tIdxQ is the query\'s position, tIdxK the key\'s. A later key is discarded (the causal mask); the score is the dot product of query and key over A values, divided by the square root of A.' },
      buildsOn: [{ id: 'x-layer-norm', label: 'Normalized columns' }],
    }),
    softmax: exhibit('softmax', 'softmax', lesson('softmax').title, 'Softmax', 'growth-summit', 'A path to a summit: the highest score gets the biggest share.', [A.model, A.walkSoftmax], {
      ...notes('softmax'),
      code: { ...VIZ_EXCERPTS.vzSoftmax, caption: 'Pass 1 finds the largest score in the row up to the diagonal (i <= tIdxY), starting from 0. Pass 2 adds up e to each score minus that max. The two are stored; each share is then exp(p - max) divided by the sum.' },
      beforeAfter: { before: 'Scores 2, 1, 0', after: 'Shares 67%, 24%, 9%' },
      buildsOn: [{ id: 'x-attend', label: 'Attention scores' }],
      // the values the softmax sums rest on (2026-12-13 review): the lesson 7 badge check works out a share at
      // temperature 2 (e to the 1 and e to the 0.5), and no screen gave e before
      keyFacts: ['e is about 2.72: e to the 0.5 is about 1.65, e to the 1 about 2.72 and e to the 2 about 7.39.'],
    }),
    mlp: exhibit('mlp', 'mlp', lesson('mlp').title, 'MLP', 'learning', 'Books under a lamp: where a model may keep what it learned.', [A.model, A.walkMlp, A.mlp], {
      ...notes('mlp'),
      code: { ...VIZ_EXCERPTS.vzMlp, caption: 'GELU, element by element (the tanh form), then the MLP itself: c_fc widens C to C * 4, GELU, c_proj narrows back to C, and the result is added to the residual.' },
      beforeAfter: { before: '48 numbers', after: '192, then 48 again' },
      buildsOn: [{ id: 'x-softmax', label: 'Mixed by attention' }],
    }),
    stack: exhibit('stacking', 'stack', lesson('stacking').title, 'Transformer', 'city-skyline', 'A skyline: the same block, stacked high.', [A.model, A.walkStack, A.shapes, A.gpt], {
      ...notes('stacking'),
      code: { ...VIZ_EXCERPTS.vzStack, caption: 'The rest of the model in fourteen lines: nBlocks blocks, each fed the last one\'s output; a final layer norm (ln_f); lm_head with no bias (false); a softmax; and the step that copies the choice back to the input.' },
      beforeAfter: { before: 'nano-gpt: 3 blocks', after: 'GPT-3: 96 blocks' },
      buildsOn: [{ id: 'x-mlp', label: 'One full block' }],
    }),
    output: exhibit('output', 'output', lesson('output').title, 'Output', 'road-ahead', 'A road ahead: one token chosen, and the trip starts again.', [A.model, A.walkOutput, A.gpt], {
      ...notes('output'),
      code: { ...VIZ_EXCERPTS.vzPick, caption: 'How the visualization picks: only the target position runs; it walks the vocabulary and keeps the token with the highest probability. No sampling here: always the most likely token.' },
      beforeAfter: { before: 'Logits for A, B, C', after: 'The most likely token, fed back in' },
      buildsOn: [{ id: 'x-stacking', label: 'The last column' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'embedding', 'A Slatebox course', 'Inside a transformer, visually', { scene: 'attention-arcs', alt: 'A row of tokens, one lit, with arcs to the others: thick where it attends most.' },
      'Seven lessons that follow one token through a GPT-style model, on the real code of a GPT you can watch run in the browser: tokens to vectors, layer norm, self-attention, softmax, the MLP, the stack of blocks and the output.'),
    spectrum('q-start-confidence', 'embedding', 'opening', 'Before we start: how well could you sketch what happens to a token inside an LLM?', ['Not at all', 'Layer by layer'], { title: 'How sure are you?' }),
    // a second opening question, framed in the opening's context rather than cut to on its own (the canvas.cuts gate)
    { ...rank('q-want', 'embedding', 'opening', 'What do you most want to see inside the model?', ['How attention picks what matters', 'Where the parameters are', 'How the next token is chosen', 'How words become numbers'], { title: 'Rank it, then see the class', direction: 'most wanted first' }), journey: { before: ['question-in-context'] } },
    // ---- lesson 1
    chapter('ch-embedding', 'embedding', 'embedding', 'Lesson 1', 'Tokens become vectors', { scene: 'data-cloud', alt: 'A cloud of points in a space of meaning.' }),
    X.embedding,
    predict('q-predict-integers', 'embedding', 'embedding', 'The token indices are whole numbers (A is 0, B is 1, C is 2). Where else inside the model do whole numbers show up?',
      ['Nowhere: from here on it is all decimals', 'In every layer\'s output', 'Only in the attention scores', 'In the final probabilities'],
      'Nowhere: from here on it is all decimals',
      'The token indices are the first and only integers in the model. Each picks a column of learned decimals, and the rest is arithmetic on them.',
      'tv-f3', [A.walkEmbed.url]),
    segment('embedding', 'embedding', T5(747, 1105), 'Go deeper, watch: word embeddings', 'Word embeddings: directions in a high-dimensional space that carry meaning.'),
    eraCheck('embedding', 'check-embedding', 'Check: tokens become vectors'),
    // ---- lesson 2
    chapter('ch-norm', 'norm', 'layer-norm', 'Lesson 2', 'Layer norm: same scale, every column', { scene: 'science-lab', alt: 'A workbench: every column on the same scale.' }),
    X.norm,
    // worked out with the card's own formula: mean 4, M2 / C = 4 / 4 = 1, (3 - 4) / sqrt(1 + 1e-5) = -1.0000
    estimate('q-norm-value', 'layer-norm', 'norm', 'Layer norm on the column 3, 3, 5, 5: subtract the mean, divide by the standard deviation (here 1). Each 3 becomes?', {
      range: [-3, 3], unit: 'number', format: 'plain', answer: -1, tolerance: { kind: 'abs', full: 0, half: 1 },
      reveal: 'The goal is a column whose average is 0 and whose standard deviation is 1: subtract the mean, divide by the standard deviation. The mean is 4. Each value is 1 away from it, so the variance (M2 / C, as the card computes it) is 1 and so is the standard deviation: (3 - 4) / 1 = -1, and each 5 becomes 1.', factId: 'tv-f11', title: 'Estimate it',
    }),
    eraCheck('norm', 'check-layer-norm', 'Check: layer norm'),
    // ---- lesson 3
    chapter('ch-attention', 'attention', 'attend', 'Lesson 3', 'Self-attention: columns talk', { scene: 'team-meeting', alt: 'A table of people.' }),
    X.attention,
    predict('q-predict-scale', 'attend', 'attention', 'Each score is divided by the square root of A, the length of the query and key vectors. Why?',
      ['So large scores do not swamp the softmax', 'To make every score positive', 'To hide the future tokens', 'To save memory'],
      'So large scores do not swamp the softmax',
      'The scaling keeps large values from dominating the softmax that comes next. The mask, not the scaling, is what hides the future.',
      'tv-f20', [A.walkAttention.url]),
    segment('attend', 'attention', T6(269, 762), 'Go deeper, watch: the attention pattern, and masking', 'The attention pattern from queries and keys, then masking so no token sees the ones after it.'),
    eraCheck('attention', 'check-attend', 'Check: self-attention'),
    // ---- lesson 4
    chapter('ch-softmax', 'softmax', 'softmax', 'Lesson 4', 'Softmax: scores into shares', { scene: 'growth-summit', alt: 'A path to a summit.' }),
    X.softmax,
    // worked out: e^2 / (e^2 + e^1 + e^0) = 0.6652
    estimate('q-softmax-share', 'softmax', 'softmax', 'Softmax raises e to each score and divides by the total. Three scores: 2, 1 and 0. What share does the first one get?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 67, tolerance: { kind: 'abs', full: 3, half: 10 },
      reveal: 'e to the 2 is about 7.39, e to the 1 about 2.72, e to the 0 is 1; 7.39 / 11.11 is about 67%. The others get about 24% and 9%.', factId: 'tv-f24', title: 'Estimate it',
    }),
    eraCheck('softmax', 'check-softmax', 'Check: softmax'),
    // ---- lesson 5
    chapter('ch-mlp', 'mlp', 'mlp', 'Lesson 5', 'Projection, residual and the MLP', { scene: 'learning', alt: 'Books under a lamp.' }),
    X.mlp,
    estimate('q-mlp-width', 'mlp', 'mlp', 'The MLP widens each column to four times its size, then narrows it back. nano-gpt\'s columns hold 48 numbers: how wide is that?', {
      range: [0, 400], unit: 'number', format: 'plain', answer: 192, tolerance: { kind: 'abs', full: 0, half: 24 },
      reveal: 'In the MLP each column goes through on its own: a linear layer with bias to 4 times C, a GELU, and a linear layer with bias back to C. 4 x 48 = 192 (c_fc: C to C * 4), then c_proj brings it back to 48.', factId: 'tv-f31', title: 'Estimate it',
    }),
    segment('mlp', 'mlp', T7(367, 938), 'Go deeper, watch: inside a multilayer perceptron', 'Inside the multilayer perceptron: up, a nonlinearity, and back down, and how it might store a fact.'),
    eraCheck('mlp', 'check-mlp', 'Check: projection, residual and the MLP'),
    // ---- lesson 6
    chapter('ch-stack', 'stack', 'stacking', 'Lesson 6', 'Stack the blocks', { scene: 'city-skyline', alt: 'A skyline.' }),
    spectrum('q-layers-known', 'stacking', 'stack', 'How well do we understand what each layer of a large model does?', ['We can only guess', 'We know exactly']),
    X.stack,
    segment('stacking', 'stack', T5(183, 396), 'Go deeper, watch: inside a transformer', 'The whole trip at a glance: tokens, embeddings, attention and MLP blocks, repeated, then a prediction.'),
    eraCheck('stack', 'check-stacking', 'Check: stack the blocks'),
    // ---- lesson 7
    chapter('ch-output', 'output', 'output', 'Lesson 7', 'The output: scores, shares, one token', { scene: 'road-ahead', alt: 'A road ahead.' }),
    X.output,
    predict('q-predict-temperature', 'output', 'output', 'Divide the logits by a higher temperature before the softmax. What happens to the probabilities?',
      ['They spread out, closer to even', 'They pile onto the top token', 'Nothing changes', 'They stop adding up to 1'],
      'They spread out, closer to even',
      'Temperature: the logits are divided by it before the softmax. A higher temperature brings the logits closer together, so the exponentials differ less and the distribution is more uniform; lower concentrates it on the likeliest tokens.',
      'tv-f44', [A.walkOutput.url]),
    segment('output', 'output', T5(1222, 1563), 'Go deeper, watch: unembedding, and softmax with temperature', 'The unembedding matrix turns the last vector into scores; softmax with a temperature turns them into a choice.'),
    rank('q-temperature-uses', 'output', 'output', 'Where would you want the lowest temperature, the most predictable choice?', ['Pulling numbers out of an invoice', 'Writing a unit test', 'Drafting a product name', 'Brainstorming workshop ideas'], { title: 'Rank it, then see the class', direction: 'lowest temperature first' }),
    eraCheck('output', 'check-output', 'Check: the output'),
    // ---- closing
    reflect('q-reflect', 'output', 'output', 'Which layer would you now explain to a teammate first, and how would you draw it?'),
    spectrum('q-end-confidence', 'output', 'opening', 'Now: how well could you sketch what happens to a token inside an LLM?', ['Not at all', 'Layer by layer'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'output', 'Where this comes from', 'Built on open code', { scene: 'learning', alt: 'Books under a lamp: open code, read and explained.' },
      `Code adapted from LLM Visualization, ${LLMVIZ_COPYRIGHT}, MIT License. Videos by 3Blue1Brown, embedded from YouTube; lesson pages cited and linked. ${VIZ_NOT_ENDORSED} To write these layers in code, take Build a GPT from scratch.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Inside a transformer', body: 'Followed one token through every layer and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'transformer script')
  return {
    v: 1, courseId: 'transformer-visually', readOnly: true,
    // a guided journey across the one slate: seven layers along one line, each lesson's code card pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: `Code adapted from LLM Visualization (${LLMVIZ_REPO}), ${LLMVIZ_COPYRIGHT}. ${MIT_NOTICE} Changes: excerpted and annotated on the slate; no line altered.`, who: LLMVIZ_AUTHOR, license: 'MIT', url: 'https://opensource.org/license/mit' },
      { what: `Videos: 3Blue1Brown, Deep Learning chapters 5 to 7, embedded with YouTube's own player and never copied. Lesson pages on 3blue1brown.com cited and linked. ${VIZ_NOT_ENDORSED}`, who: '3Blue1Brown', license: 'YouTube Terms of Service (embed only)', url: 'https://www.youtube.com/t/terms' },
      { what: 'Transformer Explainer, linked only', who: 'Polo Club of Data Science', license: 'MIT (linked, not adapted)', url: TRANSFORMER_EXPLAINER },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
