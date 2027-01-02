// A library course for developers comfortable with Python: build a character-level language model that makes up new
// names, first as a table of bigram counts, then as a small neural net, then as an MLP over learned character
// embeddings, on makemore's own code. Seven lessons from the data to the bigram table, sampling, the loss, training by
// gradient descent, embeddings and an MLP, and train/test splits; each with its lecture segment embedded, a code card,
// a prediction or estimate, and a knowledge check; then a certificate of completion. The deep AI track's step between
// "Backprop from scratch" and "Build a GPT from scratch" (catalog plan AI-1, owner 2026-12-06: double down on AI).
//
// Rights: makemore's makemore.py is ADAPTED under the MIT License, "Copyright (c) 2022 Andrej Karpathy" (its LICENSE
// file, read 2026-12-06); every code line is copied from the file as published, and the full notice travels in the
// credits and the rights record (catalog-badges.mjs). The lectures are EMBEDDED only (lm-code.mjs). Papers are named
// as makemore's README names them and linked, never copied. names.txt is cited for its first lines only (its names come
// from the US Social Security Administration's public list, per the README); no name list is copied onto a slate.
// Our own title; the author is credited in the attribution line only.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). The numbers the checks ask for are worked out from makemore.py's shapes (and again in
// scripts/learn-catalog-ai-lm.test.mjs): 26 letters + the special 0 token = 27; a bigram table of 27 x 27 = 729; an
// untrained loss of ln 27, about 3.30; the MLP at the defaults on names.txt (block_size 16) holds 69,147 parameters; the
// test split is min(1000, 10% of 32,033) = 1,000. Plain words, US spelling.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { bigramsScript } from './bigrams-to-mlp.script.mjs'
import { MIT_LICENSE_URL, NANOGPT_MODEL, NOT_ENDORSED } from './ai-code.mjs'
import { MAKEMORE_COPYRIGHT, MAKEMORE_NAMES, MAKEMORE_PY, MAKEMORE_README, MAKEMORE_REPO } from './lm-code.mjs'
import { OTHER_QUESTIONS } from './bigrams-to-mlp.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('one-name-per-line', 'One name per line', [
    'Give the model a file where each line is one example, here a name, and ask it to make more like them. Names that sound like names, but are new.',
    'It works one character at a time: given the characters so far, guess the next one. A special token marks where a name starts and ends.',
  ], [
    { id: 'm-f1', text: 'makemore takes one text file where each line is one training example, and generates more things like it.', source: MAKEMORE_README, check: 'each line is assumed to be one training thing' },
    { id: 'm-f2', text: 'Under the hood it is an autoregressive character-level language model.', source: MAKEMORE_README, check: 'it is an autoregressive character-level language model' },
    { id: 'm-f3', text: 'Its names.txt holds the most common 32K names from the US Social Security Administration\'s list for 2018.', source: MAKEMORE_README, check: 'the most common 32K names takes from' },
    { id: 'm-f4', text: 'The vocabulary is every character that appears in the words, sorted.', source: MAKEMORE_PY, check: 'chars = sorted(list(set(\'\'.join(words)))) # all the possible characters' },
    { id: 'm-f5', text: 'The vocabulary size is the number of characters plus 1, for the special 0 token.', source: MAKEMORE_PY, check: 'return len(self.chars) + 1 # all the possible characters and special 0 token' },
    { id: 'm-f6', text: 'names.txt begins emma, olivia, ava, isabella.', source: MAKEMORE_NAMES, check: 'emma olivia ava isabella' },
  ]),
  check('check-one-name-per-line', 'Check: one name per line', [
    { type: 'single', prompt: 'What is one training example in makemore\'s names.txt?', choices: ['One line: a single name', 'One character', 'The whole file', 'A pair of names'], answer: 'One line: a single name', explain: 'Each line is one training thing; the model learns to make more like them.', factId: 'm-f1' },
    estimateQuestion('names.txt uses the 26 lowercase letters. With the special 0 token, how big is the vocabulary?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 50], unit: 'number', format: 'plain', answer: 27, tolerance: { kind: 'abs', full: 0, half: 2 },
      explain: 'len(chars) + 1: 26 letters and the special 0 token, 27 in all.', factId: 'm-f5',
    }),
    { type: 'truefalse', prompt: 'The model predicts one character at a time, each from the characters before it.', answer: true, explain: 'It is an autoregressive character-level language model.', factId: 'm-f2' },
  ]),
  lesson('bigrams', 'Count the bigrams', [
    'The simplest model looks at one character and guesses the next. Count, over every name, how often each character follows each other one: a table of counts.',
    'Turn each row of counts into probabilities and you have a model. It knows nothing but the previous character, and it is already a baseline to beat.',
  ], [
    { id: 'm-f7', text: 'makemore\'s first model is a bigram: one character predicts the next one with a lookup table of counts.', source: MAKEMORE_README, check: 'one character predicts the next one with a lookup table of counts' },
    { id: 'm-f8', text: 'In makemore.py the Bigram model is simply a lookup table of logits for the next character, given the previous one.', source: MAKEMORE_PY, check: 'simply a lookup table of logits for the' },
    { id: 'm-f9', text: 'Its table is n by n, where n is the vocabulary size, and starts at all zeros.', source: MAKEMORE_PY, check: 'self.logits = nn.Parameter(torch.zeros((n, n)))' },
    { id: 'm-f10', text: 'The bigram model only needs one previous character to predict the next.', source: MAKEMORE_PY, check: 'this model only needs one previous character to predict the next' },
  ]),
  check('check-bigrams', 'Check: count the bigrams', [
    { type: 'single', prompt: 'How many previous characters does the bigram model use?', choices: ['One', 'Two', 'The whole name so far', 'None'], answer: 'One', explain: 'It only needs one previous character to predict the next.', factId: 'm-f10' },
    estimateQuestion('With a vocabulary of 27, how many numbers are in the bigram table?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [10, 1e5], unit: 'number', format: 'count', answer: 729, tolerance: { kind: 'ratio', full: 0.05, half: 0.5 },
      explain: 'n by n: 27 x 27 = 729, one for every (previous, next) pair.', factId: 'm-f9',
    }),
    treeQuestion('Predicting the next character of a name, what can the bigram model take into account?', {
      root: 'The bigram model',
      parents: [
        { id: 'sees', label: 'Sees it' },
        { id: 'blind', label: 'Cannot see it' },
      ],
      cards: [
        { id: 'prev', label: 'The previous character', under: 'sees', factId: 'm-f10' },
        { id: 'start', label: 'Name just started (token 0)', under: 'sees', factId: 'm-f5' },
        { id: 'two-back', label: 'Two characters back', under: 'blind', factId: 'm-f10' },
        { id: 'length', label: 'Length so far', under: 'blind', factId: 'm-f10' },
      ],
      explain: 'One previous character, and the special 0 token is a character too; anything further back is invisible to a bigram.', factId: 'm-f10',
    }),
  ]),
  lesson('sampling', 'Sample a new name', [
    'To make a name, start from the special token, look up the row for the last character, turn it into probabilities, and draw the next character at random by those probabilities.',
    'Repeat until the model draws the special token again: that is the end of the name. Temperature and top-k shape how adventurous the draw is.',
  ], [
    { id: 'm-f11', text: 'Generation takes the logits at the final step and divides them by the temperature (the same step, comment and all, as in nanoGPT\'s generate).', source: NANOGPT_MODEL, check: 'pluck the logits at the final step and scale by desired temperature' },
    { id: 'm-f12', text: 'A softmax converts the logits to normalized probabilities.', source: NANOGPT_MODEL, check: 'apply softmax to convert logits to (normalized) probabilities' },
    { id: 'm-f13', text: 'generate completes the sequence one step at a time, feeding each prediction back into the model.', source: MAKEMORE_PY, check: 'feeding the predictions back into the model each time' },
    { id: 'm-f14', text: 'Optionally, only the top k options are kept before the softmax.', source: NANOGPT_MODEL, check: 'optionally crop the logits to only the top k options' },
    { id: 'm-f15', text: 'Token 0 is the stop token: a sampled name is cut where it appears.', source: MAKEMORE_PY, check: 'so we crop the output sequence at that point' },
  ]),
  check('check-sampling', 'Check: sample a new name', [
    { type: 'single', prompt: 'How does a sampled name end?', choices: ['The model draws token 0, the stop token', 'After 5 characters', 'When it draws a vowel', 'It never ends'], answer: 'The model draws token 0, the stop token', explain: 'Token 0 is the stop token; the sample is cut there.', factId: 'm-f15' },
    { type: 'order', prompt: 'Drawing one character, in order:', items: ['Take the logits at the last position', 'Divide by the temperature', 'Softmax into probabilities', 'Sample the next character'], explain: 'Logits at the final step, scaled by temperature, softmaxed, then sampled (a top-k crop, if any, comes before the softmax).', factId: 'm-f11' },
    { type: 'truefalse', prompt: 'Each character generate draws is fed back in to predict the one after it.', answer: true, explain: 'generate completes the sequence one step at a time, feeding the predictions back into the model each time.', factId: 'm-f13' },
  ]),
  lesson('loss', 'Score it: the loss', [
    'How good is a model? Give it every real name and look at the probability it gave each true next character. Good models give the truth high probability.',
    'Take minus the natural log (ln) of each of those probabilities and average them: the negative log likelihood, the loss. Lower is better, and a model that guesses evenly sets the bar.',
  ], [
    { id: 'm-f16', text: 'The loss is the cross-entropy between the logits and the targets, skipping targets marked -1.', source: MAKEMORE_PY, check: 'F.cross_entropy(logits.view(-1, logits.size(-1)), targets.view(-1), ignore_index=-1)' },
    { id: 'm-f17', text: 'Positions after the end of a name get target -1, which masks the loss there.', source: MAKEMORE_PY, check: 'index -1 will mask the loss at the inactive locations' },
    { id: 'm-f18', text: 'The input starts with the 0 token and then the name; the target is the name, then the 0 token: one place ahead.', source: MAKEMORE_PY, check: 'x[1:1+len(ix)] = ix' },
    { id: 'm-f19', text: 'makemore\'s default model, a tiny Transformer you meet in lesson 7, reaches a test loss (negative log probability) of about 1.92 on names.', source: MAKEMORE_README, check: 'test logprob of ~1.92' },
  ]),
  check('check-loss', 'Check: score it', [
    { type: 'single', prompt: 'Why are some targets set to -1?', choices: ['To mask the loss after the name ends', 'To mark the start of a name', 'To punish wrong guesses', 'To mark capital letters'], answer: 'To mask the loss after the name ends', explain: 'Index -1 masks the loss at the inactive positions past the end of the name.', factId: 'm-f17' },
    estimateQuestion('Before training, a model gives all 27 characters equal probability. What is its loss (minus the natural log, ln, of 1/27)?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 10], unit: 'number', format: 'plain', answer: 3.3, tolerance: { kind: 'abs', full: 0.1, half: 0.5 },
      explain: 'Each true character gets 1/27; minus ln(1/27) = ln 27, about 3.30. Every trained model has to beat that.', factId: 'm-f16',
    }),
    { type: 'truefalse', prompt: 'A loss of 1.92 means the model does better than one that guesses evenly over 27 characters.', answer: true, explain: 'Lower is better: about 1.92, the default model\'s, beats the even guess, about 3.30.', factId: 'm-f19' },
  ]),
  lesson('neural-bigram', 'The same table, learned by gradient descent', [
    'Now forget counting. Make the table a parameter, start it at zeros, and let gradient descent adjust it to lower the loss.',
    'The forward pass is just a row lookup. Gradient descent, run long enough, lands close to what counting gave, and the same loop can now train any model, not just a table.',
  ], [
    { id: 'm-f20', text: 'makemore.py calls the bigram a \'neural net\': its whole forward pass is a lookup of the previous character\'s row.', source: MAKEMORE_PY, check: 'logits = self.logits[idx]' },
    { id: 'm-f21', text: 'Each training step feeds a batch into the model, gets the loss, and calculates the gradient to update the weights.', source: MAKEMORE_PY, check: 'calculate the gradient, update the weights' },
    { id: 'm-f22', text: 'The optimizer is AdamW.', source: MAKEMORE_PY, check: 'optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate' },
    { id: 'm-f23', text: 'The default learning rate is 5e-4 and the default batch size is 32.', source: MAKEMORE_PY, check: 'default=5e-4, help="learning rate"' },
  ]),
  check('check-neural-bigram', 'Check: learned by gradient descent', [
    { type: 'single', prompt: 'What is the bigram model\'s forward pass?', choices: ['Look up the row for the previous character', 'Multiply many layers', 'Count the training names', 'Sample a name'], answer: 'Look up the row for the previous character', explain: 'logits = self.logits[idx]: one row lookup.', factId: 'm-f20' },
    { type: 'match', prompt: 'What does each piece of a training step do?', targets: ['Scores for the next character', 'One number: how wrong', 'Nudges the weights'], pairs: [{ item: 'Forward pass (logits)', target: 'Scores for the next character', factId: 'm-f8' }, { item: 'Cross-entropy loss', target: 'One number: how wrong', factId: 'm-f16' }, { item: 'backward, then AdamW step', target: 'Nudges the weights', factId: 'm-f22' }], explain: 'The model gives logits, cross-entropy turns them into the loss, and the gradient and AdamW update the weights.', factId: 'm-f21' },
    { type: 'truefalse', prompt: 'makemore\'s default learning rate is 5e-4.', answer: true, explain: 'The argument parser\'s default: 5e-4.', factId: 'm-f23' },
  ]),
  lesson('embeddings-mlp', 'Embeddings and an MLP', [
    'A bigram cannot look further back without its table exploding. Instead, give each character a short learned vector, an embedding, and feed the vectors of the last few characters to a small neural net.',
    'Characters that behave alike tend to end up with similar vectors, so what the model learns about one helps with the others. This is the language model of Bengio and colleagues, scaled down.',
  ], [
    { id: 'm-f24', text: 'makemore\'s MLP follows Bengio et al. 2003.', source: MAKEMORE_README, check: 'MLP, following [Bengio et al. 2003]' },
    { id: 'm-f25', text: 'The token embedding table has one extra row, for a special blank token inserted before the start of the input.', source: MAKEMORE_PY, check: 'token that gets inserted if encoding a token' },
    { id: 'm-f26', text: 'The embeddings of the previous characters are concatenated and passed through an MLP.', source: MAKEMORE_PY, check: 'concat all of the embeddings together and pass through an MLP' },
    { id: 'm-f27', text: 'The MLP is a Linear layer from block_size times n_embd inputs to n_embd2, a tanh, and a Linear layer out to the vocabulary.', source: MAKEMORE_PY, check: 'nn.Linear(self.block_size * config.n_embd, config.n_embd2),' },
    { id: 'm-f28', text: 'By default n_embd and n_embd2 are both 64.', source: MAKEMORE_PY, check: 'n_embd2: int = 64' },
  ]),
  check('check-embeddings-mlp', 'Check: embeddings and an MLP', [
    { type: 'single', prompt: 'Why does the embedding table have vocab_size + 1 rows?', choices: ['A blank token for positions before the start', 'A row for capital letters', 'Room for new characters later', 'To pad to a power of two'], answer: 'A blank token for positions before the start', explain: 'The +1 is a special blank token inserted before the beginning of the input.', factId: 'm-f25' },
    estimateQuestion('On names.txt, block_size is 16 (the longest name, 15, plus the start). With 27 characters and the defaults (n_embd = n_embd2 = 64), how many parameters does the MLP model hold?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [1e3, 1e7], unit: 'number', format: 'count', answer: 69147, tolerance: { kind: 'ratio', full: 0.1, half: 0.5 },
      explain: 'Embeddings 28 x 64 = 1,792; hidden layer 16 x 64 x 64 + 64 = 65,600; output 64 x 27 + 27 = 1,755. Total 69,147.', factId: 'm-f27', factIds: ['m-f28'],
    }),
    slotQuestion('One prediction through the MLP, step by step:', {
      slots: [
        { id: 'embed', label: 'First', caption: 'Look up an embedding for each of the previous characters.' },
        { id: 'concat', label: 'Then', caption: 'Join the vectors end to end into one long input.' },
        { id: 'hidden', label: 'Then', caption: 'A Linear layer and a tanh: the hidden layer.' },
        { id: 'out', label: 'Finally', caption: 'A Linear layer out to one score per character.' },
      ],
      pieces: [
        { id: 'p-embed', label: 'Embedding lookup', slot: 'embed', factId: 'm-f25' },
        { id: 'p-concat', label: 'Concatenate', slot: 'concat', factId: 'm-f26' },
        { id: 'p-hidden', label: 'Linear + tanh', slot: 'hidden', factId: 'm-f27' },
        { id: 'p-out', label: 'Linear to logits', slot: 'out', factId: 'm-f27' },
      ],
      decoys: ['Count the bigrams'],
      explain: 'Embed, concatenate, a tanh hidden layer, then the output layer: Bengio et al. 2003, small.', factId: 'm-f26',
    }),
  ]),
  lesson('train-and-split', 'Train, split, and what comes next', [
    'A model can learn its training names by heart. To know whether it really generalizes, hold some names back and score it on those, never training on them.',
    'From here the same file grows: RNNs, LSTMs and finally a Transformer, the model in GPT, each a better way to use the characters that came before.',
  ], [
    { id: 'm-f29', text: 'The test set is 10% of the names, or at most 1,000.', source: MAKEMORE_PY, check: 'test_set_size = min(1000, int(len(words) * 0.1))' },
    { id: 'm-f30', text: 'makemore\'s default model is a super tiny transformer of about 200K parameters.', source: MAKEMORE_README, check: 'The default model is a super tiny 200K param transformer' },
    { id: 'm-f31', text: 'Its RNN follows Mikolov et al. 2010.', source: MAKEMORE_README, check: 'RNN, following [Mikolov et al. 2010]' },
    { id: 'm-f32', text: 'Its LSTM follows Graves et al. 2014.', source: MAKEMORE_README, check: 'LSTM, following [Graves et al. 2014]' },
    { id: 'm-f33', text: 'Its Transformer follows Vaswani et al. 2017.', source: MAKEMORE_README, check: 'Transformer, following [Vaswani et al. 2017]' },
  ]),
  check('check-train-and-split', 'Check: train, split, what next', [
    { type: 'single', prompt: 'Why score the model on names it never trained on?', choices: ['To see if it generalizes, not just memorizes', 'Because training names are too short', 'To make training faster', 'To find new letters'], answer: 'To see if it generalizes, not just memorizes', explain: 'The held-out test set shows how the model does on names it has not seen.', factId: 'm-f29' },
    estimateQuestion('names.txt has 32,033 names. How many go to the test set?', {
      range: [0, 5000], unit: 'number', format: 'count', answer: 1000, tolerance: { kind: 'abs', full: 0, half: 500 },
      explain: 'min(1000, 10% of 32,033 = 3,203): the cap wins, 1,000 test names.', factId: 'm-f29',
    }),
    placeQuestion('When was each model makemore builds on published?', {
      unit: 'year', range: [2000, 2020], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'mlp', label: 'MLP language model (Bengio et al.)', at: 2003, factId: 'm-f24' },
        { id: 'rnn', label: 'RNN language model (Mikolov et al.)', at: 2010, factId: 'm-f31' },
        { id: 'transformer', label: 'Transformer (Vaswani et al.)', at: 2017, factId: 'm-f33' },
      ],
      explain: '2003, 2010, 2017: each a better way to use the characters that came before.', factId: 'm-f24',
    }),
  ]),
]

export const BIGRAMS_TO_MLP = Object.freeze({
  slug: 'bigrams-to-mlp',
  title: 'Bigrams to an MLP: build a name generator',
  summary: 'A course: a character-level model that makes up names, from a bigram table to sampling, the loss, gradient descent, embeddings and an MLP.',
  description: `Seven lessons on a small language model that writes new names, each with a code card from the real source, its lecture segment embedded, and a knowledge check. About 80 minutes on the slate, plus about 2 hours of optional lecture segments. Take "Backprop from scratch" first if gradients are new; "Build a GPT from scratch" comes next. Pass each check to earn a certificate of completion. Code adapted from makemore (${MAKEMORE_REPO}), ${MAKEMORE_COPYRIGHT}, MIT License (${MIT_LICENSE_URL}); the full notice is in the course credits. Changes: excerpted and annotated on the slate; no line altered. Lectures by Andrej Karpathy, embedded from YouTube. ${NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Bigrams to an MLP: build a name generator',
    summary: 'A bigram table, sampling, the loss, gradient descent, embeddings and an MLP, on makemore\'s own code. Pass each check to earn the badge.',
    level: 'core',
    minutes: 80,
    completion: { passMark: 80 },
    badge: { name: 'Bigrams to an MLP', color: '#b45309', criteria: 'Worked through every lesson and code card and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: bigramsScript(steps),
})
