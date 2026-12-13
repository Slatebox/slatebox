// The guided script of "Build a GPT from scratch" (course v2, camera 2; imports/api/common/learn/course-script.mjs has
// the schema): a section per lesson, each with its lecture segment (the official player, from the chapter's start), its
// exhibit (a code card of nanoGPT's own lines, the lines the lesson is about lit: the place the camera pushes into, or
// the papers for the last lesson), the learner's own predictions and estimates, and the lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: estimates on a number line
// for every number the model's shapes produce (a log line for parameter counts), a tree for what the causal mask lets
// a position see, a timeline for the papers, a flow for the road to an assistant, predictions before the code that
// answers them, spectrums for where the learner stands. Every graded truth names its fact (gpt-from-scratch.mjs); every
// fact names its page. Quotes are 15 words or fewer, verbatim, each named. Art is the app's own kit; no logo.
import { estimate, reflect, spectrum, assertSourced } from './interactions.mjs'
import { AUTHOR, EXCERPTS, LECTURES, MIT_LICENSE_URL, MIT_NOTICE, NANOGPT_COPYRIGHT, NANOGPT_MODEL, NANOGPT_PREPARE, NANOGPT_REPO, NANOGPT_TRAIN, NOT_ENDORSED, VERIFIED, segment } from './ai-code.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-next-character', 'c-check-next-character', 'x-baseline', 'c-check-baseline', 'x-weighted-average'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-next-character': ['g-f1', 'g-f2', 'g-f4', 'g-f5', 'g-f37'],
  'x-baseline': ['g-f6', 'g-f7', 'g-f8'],
  'x-weighted-average': ['g-f9', 'g-f10', 'g-f11', 'g-f12'],
  'x-self-attention': ['g-f13', 'g-f14', 'g-f15', 'g-f16', 'g-f38'],
  'x-transformer-block': ['g-f18', 'g-f19', 'g-f20', 'g-f21', 'g-f22', 'g-f39', 'g-f40'],
  'x-scale-up': ['g-f24', 'g-f26', 'g-f27', 'g-f41', 'g-f28'],
  'x-to-chatgpt': ['g-f31', 'g-f32', 'g-f33', 'g-f34', 'g-f35'],
})

/** The papers the course cites (arXiv abstract pages; the attention paper's HTML for the words inside it). */
export const PAPERS = Object.freeze({
  attention: 'https://arxiv.org/abs/1706.03762',
  attentionHtml: 'https://arxiv.org/html/1706.03762v7',
  gpt3: 'https://arxiv.org/abs/2005.14165',
  instruct: 'https://arxiv.org/abs/2203.02155',
})

// A terminal look: near-black grounds, one phosphor color per lesson. Each passes WCAG AA (ink and muted 4.5:1 on bg
// and bg2, accent 3:1 on bg): the palettes of the first catalog courses, checked by the course-page contrast test.
const ERAS = [
  { id: 'opening', title: 'Build a GPT from scratch', span: 'Seven lessons', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'data', title: 'Predict the next character', span: 'Lesson 1', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'baseline', title: 'The bar to beat', span: 'Lesson 2', palette: { bg: '#1d1406', bg2: '#3a2a0e', ink: '#fff6e6', accent: '#ffc94d', accent2: '#7cc7ff', muted: '#dcc9a6' } },
  { id: 'average', title: 'Attention is a weighted average', span: 'Lesson 3', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'self-attention', title: 'Self-attention', span: 'Lesson 4', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'block', title: 'The transformer block', span: 'Lesson 5', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'scale', title: 'Scale it up', span: 'Lesson 6', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
  { id: 'chat', title: 'From GPT to ChatGPT', span: 'Lesson 7', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
]

const code = (id, title, url, check) => ({ id, type: 'code', title, org: AUTHOR, date: '2022', venue: 'GitHub', url, verifiedAt: VERIFIED, check })
// the check phrase of a paper is its title, as the AI 2010-2026 course checks the same abstract pages (one fixture entry each)
const paper = (id, title, authors, date, url, check) => ({ id, type: 'paper', title, authors, date, venue: 'arXiv', url, verifiedAt: VERIFIED, check })
const A = {
  prepare: code('ng-prepare', 'nanoGPT: data/shakespeare_char/prepare.py', NANOGPT_PREPARE, 'vocab size: 65'),
  train: code('ng-train', 'nanoGPT: train.py', NANOGPT_TRAIN, 'def get_batch(split):'),
  model: code('ng-model', 'nanoGPT: model.py', NANOGPT_MODEL, 'class CausalSelfAttention(nn.Module):'),
  repo: { id: 'ng-repo', type: 'page', title: 'nanoGPT on GitHub', org: AUTHOR, date: '2025-11', venue: 'GitHub', url: NANOGPT_REPO, verifiedAt: VERIFIED, check: 'now very old and deprecated' },
  attention: paper('attention', 'Attention Is All You Need', 'Vaswani, Shazeer, Parmar et al.', '2017-06', PAPERS.attention, 'Attention Is All You Need'),
  gpt3: paper('gpt3', 'Language Models are Few-Shot Learners', 'Brown, Mann, Ryder et al.', '2020-05', PAPERS.gpt3, 'Language Models are Few-Shot Learners'),
  instruct: paper('instructgpt', 'Training language models to follow instructions with human feedback', 'Ouyang, Wu, Jiang et al.', '2022-03', PAPERS.instruct, 'Training language models to follow instructions with human feedback'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const L = LECTURES.buildGpt

/** The script, given the course's path steps (lessons with their facts, checks). */
export function gptScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`gpt script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    data: exhibit('next-character', 'data', lesson('next-character').title, '0:07:52', 'learning', 'Books under a lamp: all of Shakespeare, one character at a time.', [A.prepare, A.train], {
      ...notes('next-character'),
      code: { ...EXCERPTS.ngPrepare, caption: 'Every distinct character gets an integer (stoi), encode turns text into those integers, and the text is split 90% for training, 10% for validation.' },
      beforeAfter: { before: 'First Citizen:', after: '[18, 47, 56, 57, 58, 1, 15, 47, 58, 47, 64, 43, 52, 10]' },
    }),
    baseline: exhibit('baseline', 'baseline', lesson('baseline').title, '0:22:11', 'road-ahead', 'A road ahead: from 4.17 down to 1.47.', [A.train, A.repo], {
      ...notes('baseline'),
      code: { ...EXCERPTS.ngBatch, caption: 'Random offsets, a chunk of block_size characters at each, and the targets y: the same chunk one character later. Every position is a guess to grade.' },
      beforeAfter: { before: 'Untrained: loss about 4.17', after: 'Baby GPT: best validation loss 1.4697' },
      buildsOn: [{ id: 'x-next-character', label: 'Text as integers' }],
    }),
    average: exhibit('weighted-average', 'average', lesson('weighted-average').title, '0:42:13', 'data-cloud', 'Linked points: each position draws on the ones before it.', [A.model, A.attention], {
      ...notes('weighted-average'),
      code: { ...EXCERPTS.ngAttend, caption: 'Scores from queries and keys, the mask fills the future with minus infinity, a softmax turns what is left into weights, and the output is those weights times the values.' },
      buildsOn: [{ id: 'x-baseline', label: 'Beyond one step back' }],
      // what the softmax guess after this room asks: the weights add up to 1
      keyFacts: ['A softmax turns scores into weights that add up to 1, so the output is a weighted average of the values.'],
    }),
    selfAttention: exhibit('self-attention', 'self-attention', lesson('self-attention').title, '1:02:00', 'team-meeting', 'A table of people: each asks, each answers, each shares.', [A.model, A.attention], {
      ...notes('self-attention'),
      code: { ...EXCERPTS.ngQkv, caption: 'One layer makes queries, keys and values for every head at once; view and transpose give each head its own slice of the channels.' },
      buildsOn: [{ id: 'x-weighted-average', label: 'Weights from the data' }],
    }),
    block: exhibit('transformer-block', 'block', lesson('transformer-block').title, '1:19:11', 'city-skyline', 'A skyline: the same block, stacked high.', [A.model], {
      ...notes('transformer-block'),
      code: { ...EXCERPTS.ngBlock, caption: 'Normalize, attend, add back; normalize, think, add back. The two lit lines are the whole block.' },
      beforeAfter: { before: 'x', after: 'x + attn(ln_1(x)), then x + mlp(ln_2(x))' },
      buildsOn: [{ id: 'x-self-attention', label: 'Attention inside' }],
    }),
    scale: exhibit('scale-up', 'scale', lesson('scale-up').title, '1:37:49', 'growth-summit', 'A path to a summit: the same code at GPT-2 size.', [A.model, A.repo], {
      ...notes('scale-up'),
      code: { ...EXCERPTS.ngConfig, caption: 'GPT-2 small as a config: 12 layers, 12 heads, 768 channels, 1,024 positions, and a vocabulary padded from 50,257 to 50,304.' },
      buildsOn: [{ id: 'x-transformer-block', label: 'Stack 12 of these' }],
    }),
    chat: exhibit('to-chatgpt', 'chat', lesson('to-chatgpt').title, '1:48:53', 'remote-desk', 'A desk with a laptop: the assistant at work.', [A.attention, A.gpt3, A.instruct], {
      quote: { text: 'dispensing with recurrence and convolutions entirely', by: 'Vaswani et al., Attention Is All You Need', source: PAPERS.attention, check: 'dispensing with recurrence and convolutions entirely', verifiedAt: VERIFIED },
      ...notes('to-chatgpt'),
      beforeAfter: { before: 'A base model continues text', after: 'An assistant answers the question' },
      buildsOn: [{ id: 'x-scale-up', label: 'The pretrained model' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'next-character', 'A Slatebox course', 'Build a GPT from scratch', { scene: 'block-tower', alt: 'A tower of identical blocks, a crane lifting the next one on: the same transformer block, stacked.' },
      'Seven lessons, from Shakespeare as integers to the transformer block to GPT-2\'s full size, on nanoGPT\'s own code. nanoGPT\'s GitHub page now calls it old and deprecated and points to nanochat: we read it because it is small and clear.'),
    spectrum('q-start-confidence', 'next-character', 'opening', 'Before we start: how well could you explain what a transformer block does?', ['Not at all', 'Line by line'], { title: 'How sure are you?' }),
    // ---- lesson 1
    chapter('ch-data', 'data', 'next-character', 'Lesson 1', 'Predict the next character', { scene: 'learning', alt: 'Books under a lamp.' }),
    X.data,
    estimate('q-text-size', 'next-character', 'data', 'How many characters long is the tiny Shakespeare text?', {
      scale: 'log', range: [1e4, 1e8], unit: 'number', format: 'count', answer: 1115394, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      reveal: '1,115,394 characters, about 1 MB: small enough to train on in minutes.', factId: 'g-f2', title: 'Estimate it',
    }),
    segment('next-character', 'data', L(472, 1331), 'Go deeper, watch: the data, tokenization and batches', 'Reading the data, character tokenization, the train and validation split, and batches.'),
    eraCheck('data', 'check-next-character', 'Check: predict the next character'),
    // ---- lesson 2
    chapter('ch-baseline', 'baseline', 'baseline', 'Lesson 2', 'A baseline, and the bar to beat', { scene: 'road-ahead', alt: 'A road ahead.' }),
    spectrum('q-context', 'baseline', 'baseline', 'How much of the text so far does a model need to write a good next character?', ['Just the last character', 'Everything so far']),
    X.baseline,
    segment('baseline', 'baseline', L(1331, 2533), 'Go deeper, watch: the simplest baseline', 'A bigram language model: its loss, generation and training.'),
    eraCheck('baseline', 'check-baseline', 'Check: the bar to beat'),
    // ---- lesson 3
    chapter('ch-average', 'average', 'weighted-average', 'Lesson 3', 'Attention is a weighted average', { scene: 'data-cloud', alt: 'Linked points.' }),
    X.average,
    predict('q-predict-softmax', 'weighted-average', 'average', 'After the mask and the softmax, the weights one position gives to the positions it may see add up to what?',
      ['1', '0', 'The number of positions', 'It depends on the text'],
      '1',
      'A softmax turns scores into weights that add up to 1, so the output is a true weighted average of the values. Masked positions get weight 0.',
      'g-f12', [A.attention.url]),
    segment('weighted-average', 'average', L(2533, 3618), 'Go deeper, watch: three versions of averaging the past', 'Averaging past context with loops, with a matrix multiply, then with a softmax. The author corrects himself at 0:57:00: tokens from the future cannot communicate.'),
    eraCheck('average', 'check-weighted-average', 'Check: attention is a weighted average'),
    // ---- lesson 4
    chapter('ch-self-attention', 'self-attention', 'self-attention', 'Lesson 4', 'Self-attention', { scene: 'team-meeting', alt: 'A table of people.' }),
    X.selfAttention,
    predict('q-predict-scale', 'self-attention', 'self-attention', 'Without the 1 over square root of head size scaling, with a large head size, what happens to the softmax?',
      ['It gets very peaked, with tiny gradients', 'It spreads out evenly', 'Nothing changes', 'It gives negative weights'],
      'It gets very peaked, with tiny gradients',
      'Large dot products push the softmax toward one position, into regions with extremely small gradients. Scaling keeps it soft enough to learn.',
      'g-f15', [A.attention.url]),
    segment('self-attention', 'self-attention', L(3618, 4751), 'Go deeper, watch: positional encoding and self-attention', 'Positional encoding, self-attention itself, and six notes on it, ending with why scores are divided by the square root of the head size.'),
    eraCheck('self-attention', 'check-self-attention', 'Check: self-attention'),
    // ---- lesson 5
    chapter('ch-block', 'block', 'transformer-block', 'Lesson 5', 'The transformer block', { scene: 'city-skyline', alt: 'A skyline.' }),
    X.block,
    estimate('q-layernorm-params', 'transformer-block', 'block', 'One LayerNorm at n_embd = 768 has a weight and a bias per channel. How many parameters?', {
      range: [0, 4000], unit: 'number', format: 'count', answer: 1536, tolerance: { kind: 'abs', full: 50, half: 300 },
      reveal: 'Each LayerNorm has a weight and a bias of size n_embd: 768 weights and 768 biases, 1,536. Now count a whole block.', factId: 'g-f21', title: 'Estimate it', derive: true,
    }),
    segment('transformer-block', 'block', L(4751, 5869), 'Go deeper, watch: multi-head attention, feed-forward, residuals and layernorm', 'Multi-head attention, the feed-forward layer, residual connections and layernorm. A correction at 1:20:05: normalize by the head size.'),
    eraCheck('block', 'check-transformer-block', 'Check: the transformer block'),
    // ---- lesson 6
    chapter('ch-scale', 'scale', 'scale-up', 'Lesson 6', 'Scale it up and read nanoGPT', { scene: 'growth-summit', alt: 'A path to a summit.' }),
    X.scale,
    predict('q-predict-vocab', 'scale-up', 'scale', 'GPT-2\'s vocabulary has 50,257 tokens, but nanoGPT\'s config says 50,304. Why the extra 47?',
      ['Padded to a multiple of 64 for speed', 'Extra special tokens', 'A typo in the config', 'Room for new words later'],
      'Padded to a multiple of 64 for speed',
      'The config\'s own comment: padded up to the nearest multiple of 64 for efficiency.',
      'g-f24', [A.model.url]),
    segment('scale-up', 'scale', L(5869, 6533), 'Go deeper, watch: scaling up, and a walk through nanoGPT', 'Scaling the model up with dropout, encoder and decoder blocks, and a quick walk through nanoGPT at 1:46:22.'),
    eraCheck('scale', 'check-scale-up', 'Check: scale it up'),
    // ---- lesson 7
    chapter('ch-chat', 'chat', 'to-chatgpt', 'Lesson 7', 'From GPT to ChatGPT', { scene: 'remote-desk', alt: 'A desk with a laptop.' }),
    X.chat,
    segment('to-chatgpt', 'chat', L(6533, 6872), 'Go deeper, watch: pretraining, fine-tuning and RLHF', 'Back to ChatGPT and GPT-3: pretraining versus fine-tuning, and RLHF.'),
    eraCheck('chat', 'check-to-chatgpt', 'Check: from GPT to ChatGPT'),
    // ---- closing
    reflect('q-reflect', 'to-chatgpt', 'chat', 'Which line of model.py would you now explain to a teammate first, and how?'),
    spectrum('q-end-confidence', 'to-chatgpt', 'opening', 'Now: how well could you explain what a transformer block does?', ['Not at all', 'Line by line'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'to-chatgpt', 'Where this comes from', 'Built on open code', { scene: 'learning', alt: 'Books under a lamp: open code, read and explained.' },
      `Code adapted from nanoGPT, ${NANOGPT_COPYRIGHT}, MIT License. Lecture by ${AUTHOR}, embedded from YouTube. Papers linked, never copied. ${NOT_ENDORSED} Next: train a chat model end to end with nanochat.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Build a GPT from scratch', body: 'Worked through every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'gpt script')
  return {
    v: 1, courseId: 'gpt-from-scratch', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: `Code adapted from nanoGPT (${NANOGPT_REPO}), ${NANOGPT_COPYRIGHT}. ${MIT_NOTICE} Changes: excerpted and annotated on the slate; no line altered.`, who: AUTHOR, license: 'MIT', url: MIT_LICENSE_URL },
      { what: `Lecture by ${AUTHOR}, embedded with YouTube's own player and never copied. ${NOT_ENDORSED}`, who: AUTHOR, license: 'YouTube Terms of Service (embed only)', url: 'https://www.youtube.com/t/terms' },
      { what: 'Papers cited and linked on arXiv: Attention Is All You Need; Language Models are Few-Shot Learners; Training language models to follow instructions with human feedback. Short quotes only.', who: 'Their authors', license: 'Cited, not copied', url: PAPERS.attention },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
