// The guided script of "Bigrams to an MLP: build a name generator" (course v2, camera 2; imports/api/common/learn/
// course-script.mjs has the schema): a section per lesson, each with its lecture segment (the official player, from the
// chapter's start), its exhibit (a code card of makemore.py's own lines, the lines the lesson is about lit: the place
// the camera pushes into), the learner's own predictions and estimates, and the lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: estimates on a number line
// for the counts the code produces (a log line for sizes), predictions before the code that answers them, a ranking of
// what to try next, spectrums for where the learner stands. Every graded truth names its fact (bigrams-to-mlp.mjs);
// every fact names its page. Quotes are 15 words or fewer, verbatim, each named. Art is the app's own kit; no logo.
import { estimate, pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { AUTHOR, MIT_LICENSE_URL, MIT_NOTICE, NOT_ENDORSED, segment } from './ai-code.mjs'
import { ATTENTION_PAPER, LM_EXCERPTS, LM_LECTURES, LM_VERIFIED, MAKEMORE_COPYRIGHT, MAKEMORE_PY, MAKEMORE_README, MAKEMORE_REPO } from './lm-code.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-one-name-per-line', 'c-check-one-name-per-line', 'x-bigrams', 'q-predict-zeros', 'c-check-bigrams', 'x-sampling'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-one-name-per-line': ['m-f1', 'm-f2', 'm-f3', 'm-f5'],
  'x-bigrams': ['m-f8', 'm-f9', 'm-f10'],
  'x-sampling': ['m-f11', 'm-f13', 'm-f15'],
  'x-loss': ['m-f16', 'm-f17', 'm-f19'],
  'x-neural-bigram': ['m-f20', 'm-f21', 'm-f22', 'm-f23'],
  'x-embeddings-mlp': ['m-f24', 'm-f25', 'm-f26', 'm-f27', 'm-f28'],
  'x-train-and-split': ['m-f29', 'm-f31', 'm-f33'],
})

// Warm grounds, one accent per lesson: the deep AI track's palettes, each already checked by the course-page contrast
// test (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Bigrams to an MLP', span: 'Seven lessons', palette: { bg: '#1e1a0b', bg2: '#3a3216', ink: '#fffbe9', accent: '#facc15', accent2: '#a5b4fc', muted: '#d6cda6' } },
  { id: 'data', title: 'One name per line', span: 'Lesson 1', palette: { bg: '#101820', bg2: '#1d2d3b', ink: '#f2f6fa', accent: '#ffb547', accent2: '#8bd3ff', muted: '#b4c3d1' } },
  { id: 'bigrams', title: 'Count the bigrams', span: 'Lesson 2', palette: { bg: '#06201a', bg2: '#0e3b31', ink: '#eafaf3', accent: '#5dfdb0', accent2: '#ffb86b', muted: '#a8d3c4' } },
  { id: 'sampling', title: 'Sample a new name', span: 'Lesson 3', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'loss', title: 'Score it', span: 'Lesson 4', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
  { id: 'descent', title: 'Learned, not counted', span: 'Lesson 5', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'mlp', title: 'Embeddings and an MLP', span: 'Lesson 6', palette: { bg: '#0d1117', bg2: '#1b2330', ink: '#eef3fb', accent: '#5ce1e6', accent2: '#f7b2ff', muted: '#b6c2d4' } },
  { id: 'split', title: 'Train, split, what next', span: 'Lesson 7', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
]

const A = {
  code: { id: 'mm-py', type: 'code', title: 'makemore: makemore.py', org: AUTHOR, date: '2022', venue: 'GitHub', url: MAKEMORE_PY, verifiedAt: LM_VERIFIED, check: 'class Bigram(nn.Module):' },
  readme: { id: 'mm-readme', type: 'page', title: 'makemore README', org: AUTHOR, date: '2022', venue: 'GitHub', url: MAKEMORE_README, verifiedAt: LM_VERIFIED, check: 'generates more things like it' },
  attention: { id: 'attention', type: 'paper', title: 'Attention Is All You Need', authors: 'Vaswani, Shazeer, Parmar et al.', date: '2017-06', venue: 'arXiv', url: ATTENTION_PAPER, verifiedAt: LM_VERIFIED, check: 'Attention Is All You Need' },
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const P1 = LM_LECTURES.makemore
const P2 = LM_LECTURES.makemoreMlp
// a lecture segment, verified the day this course read it
const watch = (...args) => { const v = segment(...args); return { ...v, media: { ...v.media, verifiedAt: LM_VERIFIED } } }

/** The script, given the course's path steps (lessons with their facts, checks). */
export function bigramsScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`bigrams script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    data: exhibit('one-name-per-line', 'data', lesson('one-name-per-line').title, '0:03:03', 'learning', 'Books under a lamp: a long list of names, one a line.', [A.code, A.readme], {
      ...notes('one-name-per-line'),
      code: { ...LM_EXCERPTS.mmData, caption: 'Read the file, one word a line, strip the blanks, and collect every character that appears: that sorted set is the vocabulary.' },
      quote: { text: 'generates more things like it', by: 'makemore README', source: MAKEMORE_README, check: 'generates more things like it', verifiedAt: LM_VERIFIED },
    }),
    bigrams: exhibit('bigrams', 'bigrams', lesson('bigrams').title, '0:09:24', 'data-cloud', 'Linked points: every letter tied to the letters that follow it.', [A.code, A.readme], {
      ...notes('bigrams'),
      code: { ...LM_EXCERPTS.mmBigram, caption: 'The whole bigram model: one n by n table, starting at zeros, and a context of one character.' },
      beforeAfter: { before: 'emma', after: '.e  em  mm  ma  a.' },
      // what the dot is, and what a logit is, before the checks lean on both (2026-12-10 replay)
      keyFacts: [
        'The dot is the special 0 token: it stands in as the previous character at the start of a name, and as the stop at the end. So the first letter is predicted from it: the model knows a name just started.',
        'Logits are raw scores, one for each possible next character; a softmax turns a row of them into probabilities that sum to 1.',
      ],
      buildsOn: [{ id: 'x-one-name-per-line', label: 'The vocabulary' }],
    }),
    sampling: exhibit('sampling', 'sampling', lesson('sampling').title, '0:24:02', 'road-ahead', 'A road ahead: one character at a time until the stop sign.', [A.code], {
      ...notes('sampling'),
      code: { ...LM_EXCERPTS.mmSample, caption: 'One step of generation: the last position\'s logits, scaled by temperature, optionally cut to the top k, softmaxed, then sampled or taken greedily.' },
      keyFacts: ['A higher temperature flattens the probabilities, so the draws are more surprising; a lower one makes the likeliest characters likelier still.'],
      buildsOn: [{ id: 'x-bigrams', label: 'One row of counts' }],
    }),
    loss: exhibit('loss', 'loss', lesson('loss').title, '0:50:14', 'growth-summit', 'A path down a slope: from 3.30 toward 1.92.', [A.code, A.readme], {
      ...notes('loss'),
      code: { ...LM_EXCERPTS.mmItem, caption: 'One training example: x is the start token then the name; y is the name then the stop token, one place ahead; past the end, -1 masks the loss.' },
      beforeAfter: { before: 'Even guess: loss about 3.30', after: 'Default model (a tiny Transformer): about 1.92' },
      buildsOn: [{ id: 'x-sampling', label: 'Probabilities to score' }],
    }),
    descent: exhibit('neural-bigram', 'descent', lesson('neural-bigram').title, '1:02:57', 'science-lab', 'A workbench: the same table, tuned by gradient descent.', [A.code], {
      ...notes('neural-bigram'),
      code: { ...LM_EXCERPTS.mmTrain, caption: 'The training loop: a batch in, logits and loss out, gradients cleared, loss.backward(), and one optimizer step. Any model fits in this loop.' },
      buildsOn: [{ id: 'x-loss', label: 'The loss to lower' }],
    }),
    mlp: exhibit('embeddings-mlp', 'mlp', lesson('embeddings-mlp').title, '0:01:48', 'city-skyline', 'A skyline: layers stacked on learned character vectors.', [A.code, A.readme], {
      ...notes('embeddings-mlp'),
      code: { ...LM_EXCERPTS.mmMlp, caption: 'An embedding table with one extra row for the blank token, then the MLP: a Linear layer over the joined embeddings, a tanh, and a Linear layer to the vocabulary.' },
      // how a shape becomes a count, before the check asks for one (2026-12-10 replay)
      keyFacts: [
        'Counting parameters: an embedding table holds rows x width numbers; a Linear layer from a inputs to b outputs holds a x b weights plus b biases; tanh holds none. Here the embedding table is (27 + 1) x 64 = 1,792.',
        // what the table-size estimate after this room rests on (2026-12-13: it was asked before anything said it)
        'A counting table needs one row for every possible context, so each extra character it looks back multiplies its rows by the vocabulary size.',
      ],
      buildsOn: [{ id: 'x-neural-bigram', label: 'The same training loop' }],
    }),
    split: exhibit('train-and-split', 'split', lesson('train-and-split').title, '0:53:20', 'team-meeting', 'A table of people: some names held back to test the model fairly.', [A.code, A.readme, A.attention], {
      ...notes('train-and-split'),
      code: { ...LM_EXCERPTS.mmSplit, caption: 'Hold back 10% of the names, at most 1,000, chosen at random. The model never trains on them, so its score there is honest.' },
      beforeAfter: { before: '32,033 names', after: '31,033 to train, 1,000 to test' },
      buildsOn: [{ id: 'x-embeddings-mlp', label: 'A model worth testing' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'one-name-per-line', 'A Slatebox course', 'Bigrams to an MLP: build a name generator', { scene: 'bigram-grid', alt: 'A grid of counts, bright where one letter often follows another, and a die that picks the next letter.' },
      'Seven lessons, from a list of names to a table of letter pairs to a small neural net with learned character vectors, on makemore\'s own code, one file you can read in an evening.'),
    spectrum('q-start-confidence', 'one-name-per-line', 'opening', 'Before we start: how well could you explain how a language model picks its next character?', ['Not at all', 'Line by line'], { title: 'How sure are you?' }),
    // ---- lesson 1
    chapter('ch-data', 'data', 'one-name-per-line', 'Lesson 1', 'One name per line', { scene: 'learning', alt: 'Books under a lamp.' }),
    X.data,
    estimate('q-names-count', 'one-name-per-line', 'data', 'How many names are in the training file?', {
      scale: 'log', range: [1e2, 1e7], unit: 'number', format: 'count', answer: 32000, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      reveal: 'About 32K (32,033 lines): the most common names from a public US list. Small enough to train on a laptop.', factId: 'm-f3', title: 'Estimate it',
    }),
    watch('one-name-per-line', 'data', P1(183, 564), 'Go deeper, watch: reading and exploring the dataset', 'Reading the names file, and a first look at the pairs of letters inside each name.'),
    eraCheck('data', 'check-one-name-per-line', 'Check: one name per line'),
    // ---- lesson 2
    chapter('ch-bigrams', 'bigrams', 'bigrams', 'Lesson 2', 'Count the bigrams', { scene: 'data-cloud', alt: 'Linked points.' }),
    X.bigrams,
    predict('q-predict-zeros', 'bigrams', 'bigrams', 'The bigram table starts as all zeros. Before any training, what does it predict after any letter?',
      ['Every character equally likely', 'Always the letter a', 'Always the stop token', 'Nothing: it errors'],
      'Every character equally likely',
      'Its table is n by n, where n is the vocabulary size, and starts at all zeros. A row of equal logits softmaxes to equal probabilities: 1/27 each. Training is what makes some letters likelier.',
      'm-f9', [A.code.url]),
    watch('bigrams', 'bigrams', P1(564, 1442), 'Go deeper, watch: counting bigrams into a table', 'Counting letter pairs in a dictionary, then in a 2D tensor, drawing the table, and one token for start and end.'),
    eraCheck('bigrams', 'check-bigrams', 'Check: count the bigrams'),
    // ---- lesson 3
    chapter('ch-sampling', 'sampling', 'sampling', 'Lesson 3', 'Sample a new name', { scene: 'road-ahead', alt: 'A road ahead.' }),
    spectrum('q-temperature', 'sampling', 'sampling', 'Temperature trades safe names for surprising ones. Where would you set it for a list of new product names?', ['Safe and typical', 'Wild and new']),
    X.sampling,
    watch('sampling', 'sampling', P1(1442, 2177), 'Go deeper, watch: sampling from the model', 'Drawing names one character at a time from the table\'s probabilities.'),
    eraCheck('sampling', 'check-sampling', 'Check: sample a new name'),
    // ---- lesson 4
    chapter('ch-loss', 'loss', 'loss', 'Lesson 4', 'Score it: the loss', { scene: 'growth-summit', alt: 'A path down a slope.' }),
    X.loss,
    estimate('q-default-loss', 'loss', 'loss', 'An even guess scores about 3.30. Where does makemore\'s default model (a tiny Transformer, not this bigram) end up on held-out names?', {
      range: [0, 10], unit: 'number', format: 'plain', answer: 1.9, tolerance: { kind: 'abs', full: 0.2, half: 0.6 },
      reveal: 'makemore\'s default model, a tiny Transformer you meet in lesson 7, reaches a test loss (negative log probability) of about 1.92 on names, from its README: far below the even guess.', factId: 'm-f19', title: 'Estimate it',
    }),
    watch('loss', 'loss', P1(3014, 3650), 'Go deeper, watch: the loss, the negative log likelihood', 'Scoring the model by the probability it gives the real data, then smoothing it with fake counts.'),
    eraCheck('loss', 'check-loss', 'Check: score it'),
    // ---- lesson 5
    chapter('ch-descent', 'descent', 'neural-bigram', 'Lesson 5', 'The same table, learned by gradient descent', { scene: 'science-lab', alt: 'A workbench.' }),
    X.descent,
    // after the room, so it practices the loop the room taught (2026-12-10 replay: before it, zero_grad and AdamW were asked blind)
    pipeline('q-train-step', 'neural-bigram', 'descent', 'What happens in one training step, in order?', {
      slots: [
        { id: 'forward', label: 'First', caption: 'A batch goes in; logits and the loss come out.' },
        { id: 'clear', label: 'Then', caption: 'Old gradients are cleared.' },
        { id: 'backward', label: 'Then', caption: 'loss.backward() works out every gradient.' },
        { id: 'step', label: 'Finally', caption: 'AdamW nudges every weight downhill.' },
      ],
      pieces: [
        { id: 'p-forward', label: 'Forward pass and loss', slot: 'forward', factId: 'm-f21' },
        { id: 'p-clear', label: 'zero_grad', slot: 'clear', factId: 'm-f21' },
        { id: 'p-backward', label: 'Backward pass', slot: 'backward', factId: 'm-f21' },
        { id: 'p-step', label: 'Optimizer step', slot: 'step', factId: 'm-f22' },
      ],
      decoys: ['Recount the bigrams'],
      factId: 'm-f21',
    }),
    watch('neural-bigram', 'descent', P1(3777, 5177), 'Go deeper, watch: the bigram as a neural net', 'The bigram dataset for a neural net, one-hot inputs, one linear layer, and the softmax.'),
    eraCheck('descent', 'check-neural-bigram', 'Check: learned by gradient descent'),
    // ---- lesson 6
    chapter('ch-mlp', 'mlp', 'embeddings-mlp', 'Lesson 6', 'Embeddings and an MLP', { scene: 'city-skyline', alt: 'A skyline.' }),
    X.mlp,
    estimate('q-table-explodes', 'embeddings-mlp', 'mlp', 'With 27 characters, how many numbers would a counting table need to look back 3 characters?', {
      scale: 'log', range: [1e2, 1e8], unit: 'number', format: 'count', answer: 531441, tolerance: { kind: 'ratio', full: 0.1, half: 0.5 },
      reveal: '27 x 27 x 27 contexts times 27 next characters: 531,441, most never seen in 32K names. Embeddings and an MLP share what they learn instead.', factId: 'm-f9', title: 'Estimate it', derive: true,
    }),
    // one layer counted before the check counts a whole model
    estimate('q-count-layer', 'embeddings-mlp', 'mlp', 'Warm up: the output layer goes from 64 numbers to 27 characters, with biases. How many parameters does it hold?', {
      range: [0, 5000], unit: 'number', format: 'plain', answer: 1755, tolerance: { kind: 'abs', full: 10, half: 100 },
      reveal: '64 x 27 weights plus 27 biases: 1,755. Now count the whole model.', factId: 'm-f27', title: 'Estimate it', derive: true,
    }),
    watch('embeddings-mlp', 'mlp', P2(108, 1937), 'Go deeper, watch: the MLP paper, embeddings and the hidden layer', 'A walk through Bengio et al. 2003, then the embedding table, the hidden layer and the output layer.'),
    eraCheck('mlp', 'check-embeddings-mlp', 'Check: embeddings and an MLP'),
    // ---- lesson 7
    chapter('ch-split', 'split', 'train-and-split', 'Lesson 7', 'Train, split, and what comes next', { scene: 'team-meeting', alt: 'A table of people.' }),
    rank('q-rank-next', 'train-and-split', 'split', 'Which would you try next on your own list of names?', ['A bigger MLP', 'An RNN', 'An LSTM', 'A Transformer'], { direction: 'first to try', teaches: 'priority', title: 'Rank it' }),
    X.split,
    watch('train-and-split', 'split', P2(2276, 3649), 'Go deeper, watch: training, minibatches, the learning rate and splits', 'The training loop, minibatches, finding a learning rate, and train, validation and test splits.'),
    eraCheck('split', 'check-train-and-split', 'Check: train, split, what next'),
    // ---- closing
    reflect('q-reflect', 'train-and-split', 'split', 'What list of your own would you feed this model, and what would you hope it makes?'),
    spectrum('q-end-confidence', 'train-and-split', 'opening', 'Now: how well could you explain how a language model picks its next character?', ['Not at all', 'Line by line'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'train-and-split', 'Where this comes from', 'Built on open code', { scene: 'learning', alt: 'Books under a lamp: open code, read and explained.' },
      `Code adapted from makemore, ${MAKEMORE_COPYRIGHT}, MIT License. Lectures by ${AUTHOR}, embedded from YouTube. Papers named and linked, never copied. ${NOT_ENDORSED} Next: Build a GPT from scratch, the Transformer at the end of this road.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Bigrams to an MLP', body: 'Worked through every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'bigrams script')
  return {
    v: 1, courseId: 'bigrams-to-mlp', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: `Code adapted from makemore (${MAKEMORE_REPO}), ${MAKEMORE_COPYRIGHT}. ${MIT_NOTICE} Changes: excerpted and annotated on the slate; no line altered.`, who: AUTHOR, license: 'MIT', url: MIT_LICENSE_URL },
      { what: `Lectures by ${AUTHOR}, embedded with YouTube's own player and never copied. ${NOT_ENDORSED}`, who: AUTHOR, license: 'YouTube Terms of Service (embed only)', url: 'https://www.youtube.com/t/terms' },
      { what: 'Papers named as makemore\'s README names them (Bengio et al. 2003, Mikolov et al. 2010, Graves et al. 2014, Vaswani et al. 2017) and linked, never copied.', who: 'Their authors', license: 'Cited, not copied', url: ATTENTION_PAPER },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
