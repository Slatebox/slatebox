// A library course for developers, analysts and curious teams: one token's trip through a GPT-style model, drawn and
// explained one layer at a time. Seven lessons on the real code of LLM Visualization (llm-viz, the 3D walkthrough of a
// tiny GPT that runs in the browser): the embeddings, layer norm, self-attention, softmax, the MLP, the stack of blocks
// and the output. Each lesson has a code card, a prediction or estimate, and a knowledge check; five embed a chapter of
// 3Blue1Brown's visual lessons. Third course of the deep AI track (catalog plan, AI top 10, course 3, 2026-12-05).
//
// Rights (courses-catalog/ai/ai-top10-plan.md, course 3): llm-viz's src/llm/GptModel.ts is ADAPTED under the MIT
// License, "Copyright (c) 2023-2026 Brendan Bycroft" (its LICENSE file, read 2026-12-05); every code line is copied from
// the file as published and the full notice travels in the credits and the rights record (catalog-badges.mjs). The
// walkthrough's facts are cited from its source files with a check phrase each; its prose is not copied. The lectures
// are EMBEDDED only and the 3blue1brown.com lesson pages are cited for facts, never copied (viz-code.mjs). Transformer
// Explainer is linked only. Our own title; the authors are credited in the attribution line only. "AI", "LLM" and
// "neural network" are the subject here, so they are the right words.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). The numbers the checks ask for are worked out from the shapes and formulas on the cards (the test
// recomputes each one), never from memory. Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { transformerScript } from './transformer-visually.script.mjs'
import { LESSONS, LLMVIZ_COPYRIGHT, LLMVIZ_GPTMODEL, LLMVIZ_PROGRAM, LLMVIZ_REPO, VIZ_NOT_ENDORSED, WALKTHROUGH } from './viz-code.mjs'
import { OTHER_QUESTIONS } from './transformer-visually.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })
const W = WALKTHROUGH

const steps = [
  lesson('embedding', 'Tokens become vectors', [
    'A model never sees letters. Each token becomes an index, and the index picks a column of numbers the model learned: its embedding. A second learned column says where in the sequence the token sits.',
    'Add the two and every token is a vector of the same length: each column holds C numbers, its channels (nano-gpt: C = 48). The indices and the input embedding are worked out fresh for every input; only the two embedding matrices are learned. Everything after this point is arithmetic on those vectors.',
  ], [
    { id: 'tv-f1', text: 'The model in the walkthrough, nano-gpt, has about 85,000 parameters, and its job is to sort six letters into alphabetical order.', source: W.intro, check: 'with a mere 85,000 parameters' },
    { id: 'tv-f2', text: 'Each token is mapped to an integer, its token index, with a simple lookup table (in the walkthrough, A is 0, B is 1 and C is 2).', source: W.embedding, check: 'how the tokens are mapped to a sequence of integers using a simple lookup table' },
    { id: 'tv-f3', text: 'The token indices are the first and only integers in the model; from there on it works with decimal numbers (floats).', source: W.embedding, check: 'are the first and only time we see integers in the model' },
    { id: 'tv-f4', text: 'The token embedding column and the position embedding column are added together to make one column of the input embedding.', source: W.embedding, check: 'we simply add them together to produce another column vector of size' },
    { id: 'tv-f5', text: 'Both the token embeddings and the position embeddings are learned during training.', source: W.embedding, check: 'both of these position and token embeddings are learned during training' },
    { id: 'tv-f6', text: 'In the 3D view, what is learned during training is drawn in blue.', source: W.embedding, check: 'learned during training (indicated by their blue color)' },
    { id: 'tv-f7', text: 'nano-gpt has 48 channels split over 3 heads, 3 blocks and a vocabulary of 3 tokens.', source: LLMVIZ_PROGRAM, check: 'C: 48, nHeads: 3, A: 48 / 3, nBlocks: 3, vocabSize: 3,' },
    { id: 'tv-f8', text: 'With GPT-3\'s numbers (a vocabulary of 50,257 and 12,288 channels), the embedding matrix alone holds 617,558,016 weights.', source: LESSONS.gpt, check: 'giving us 617,558,016 weights in total for this first step' },
    { id: 'tv-f9', text: 'Words with similar meanings tend to land on vectors close to each other.', source: LESSONS.gpt, check: 'words with similar meanings tend to land on vectors close to each other' },
  ]),
  check('check-embedding', 'Check: tokens become vectors', [
    { type: 'single', prompt: 'One column of the input embedding is made by adding which two columns?', choices: ['The token\'s embedding and its position\'s embedding', 'The token\'s index and its position', 'Two copies of the token\'s embedding', 'The query and the key'], answer: 'The token\'s embedding and its position\'s embedding', explain: 'The token index picks a column of the token embedding matrix, the position picks one of the position embedding matrix, and the two are added.', factId: 'tv-f4' },
    treeQuestion('Is each part learned in training, or worked out for each input?', {
      root: 'The parts of the model',
      parents: [
        { id: 'weights', label: 'Learned in training (drawn blue)' },
        { id: 'numbers', label: 'Worked out for each input' },
      ],
      cards: [
        { id: 'tok-matrix', label: 'Token embedding matrix', under: 'weights', factId: 'tv-f5' },
        { id: 'pos-matrix', label: 'Position embedding matrix', under: 'weights', factId: 'tv-f6' },
        { id: 'input-embed', label: 'Input embedding', under: 'numbers', factId: 'tv-f4' },
        { id: 'tok-index', label: 'Token indices', under: 'numbers', factId: 'tv-f3' },
      ],
      explain: 'Both embedding matrices are learned in training (drawn blue). The token indices and the input embedding built from them are worked out for each input.', factId: 'tv-f5',
    }),
    estimateQuestion('GPT-3: a vocabulary of 50,257 tokens and 12,288 numbers per embedding. How many weights in its token embedding matrix?', {
      scale: 'log', range: [1e4, 1e11], unit: 'number', format: 'count', answer: 617558016, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      explain: 'One column per token: 50,257 x 12,288 = 617,558,016 weights, before the model has done anything.', factId: 'tv-f8',
    }),
    { type: 'truefalse', prompt: 'In a trained model, words with similar meanings tend to get embedding vectors close to each other.', answer: true, explain: 'Words with similar meanings tend to land on vectors close to each other in that space.', factId: 'tv-f9' },
  ]),
  lesson('layer-norm', 'Layer norm: same scale, every column', [
    'Before each big step, every column is rescaled on its own: subtract its mean, divide by its spread. Then a learned weight and bias set the scale the next layer wants.',
    'It keeps the numbers in a steady range from layer to layer, which helps a deep network train.',
  ], [
    { id: 'tv-f10', text: 'Layer normalization normalizes the values in each column of the matrix separately.', source: W.layerNorm, check: 'normalizes the values in each column of the matrix separately' },
    { id: 'tv-f11', text: 'The goal is a column whose average is 0 and whose standard deviation is 1: subtract the mean, divide by the standard deviation.', source: W.layerNorm, check: 'The goal is to make the average value in the column equal to 0 and the standard deviation equal to 1' },
    { id: 'tv-f12', text: 'A small epsilon (1 x 10 to the minus 5) is added to prevent division by zero.', source: W.layerNorm, check: 'is there to prevent division by zero' },
    { id: 'tv-f13', text: 'Each normalized value is then multiplied by a learned weight (gamma) and a learned bias (beta) is added.', source: W.layerNorm, check: 'we multiply each element in the column by a learned' },
    { id: 'tv-f14', text: 'Normalization helps improve the stability of the model during training.', source: W.layerNorm, check: 'it helps improve the stability of the model during training' },
    { id: 'tv-f15', text: 'Layer norm first finds the column\'s mean and standard deviation, then subtracts the mean and divides by the standard deviation.', source: W.layerNorm, check: 'for the column and then subtract the average and divide by the standard deviation' },
  ]),
  check('check-layer-norm', 'Check: layer norm', [
    { type: 'truefalse', prompt: 'Layer norm rescales each column (each token\'s vector) on its own, not the whole matrix at once.', answer: true, explain: 'It normalizes the values in each column of the matrix separately.', factId: 'tv-f10' },
    slotQuestion('What does layer norm do for one column, step by step?', {
      slots: [
        { id: 'stats', label: 'First', caption: 'Find the column\'s mean and standard deviation (the card: Welford\'s algorithm, one pass).' },
        { id: 'scale', label: 'Then', caption: 'Subtract the mean and divide by the standard deviation (epsilon keeps it from dividing by zero).' },
        { id: 'gamma', label: 'Next', caption: 'Multiply each value by its learned weight, gamma.' },
        { id: 'beta', label: 'Finally', caption: 'Add the learned bias, beta.' },
      ],
      pieces: [
        { id: 'p-stats', label: 'Mean and spread', slot: 'stats', factId: 'tv-f15' },
        { id: 'p-scale', label: 'Subtract, then divide', slot: 'scale', factId: 'tv-f11' },
        { id: 'p-gamma', label: 'Times gamma', slot: 'gamma', factId: 'tv-f13' },
        { id: 'p-beta', label: 'Plus beta', slot: 'beta', factId: 'tv-f13' },
      ],
      decoys: ['Sort the values'],
      explain: 'Statistics first, then center and scale, then the learned weight and bias.', factId: 'tv-f11',
    }),
    estimateQuestion('nano-gpt has 48 channels. One layer norm holds a gamma and a beta for each channel. How many learned numbers is that?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 300], unit: 'number', format: 'plain', answer: 96, tolerance: { kind: 'abs', full: 0, half: 12 },
      explain: '48 weights (gamma) and 48 biases (beta): 96.', factId: 'tv-f13',
    }),
  ]),
  lesson('attend', 'Self-attention: columns talk', [
    'Until now every column was worked on alone. In self-attention each column asks a question (its query), it and every earlier column offer a label (a key), and the best matches pass along what they hold (their values). Attention runs in several heads side by side: each head has its own query, key and value maps and works on an equal share of the channels, so its vectors are A = C / heads long.',
    'Scores are dot products, scaled down by the square root of the head size, and a column may only look back, never ahead. Positions count from t = 0, as in llm-viz.',
  ], [
    { id: 'tv-f16', text: 'Self-attention is where the columns exchange information; in every other phase each column is processed on its own.', source: W.selfAttention, check: 'Up until now, and in all other phases, the columns can be regarded independently.' },
    { id: 'tv-f17', text: 'Each query, key and value vector comes from a matrix-vector multiplication with a bias added.', source: W.selfAttention, check: 'To produce one of these vectors, we perform a matrix-vector multiplication with a bias added.' },
    { id: 'tv-f18', text: 'A dot product pairs up the elements of two vectors, multiplies each pair and adds the results.', source: W.selfAttention, check: 'multiply the pairs together and then add the results up' },
    { id: 'tv-f19', text: 'A column\'s query is compared only with the keys of past columns (and its own): causal self-attention.', source: W.selfAttention, check: 'The idea of only using the query against past keys makes this _causal_ self-attention.' },
    { id: 'tv-f20', text: 'The scores are divided by the square root of A, the length of the query and key vectors, so large values do not dominate the softmax.', source: W.selfAttention, check: 'This scaling is done to prevent large values from dominating the normalization (softmax) in the next step.' },
    { id: 'tv-f21', text: 'A column\'s output adds up the value vectors weighted by its scores, so it is dominated by the values of the columns that scored high.', source: W.selfAttention, check: 'the output vector will be dominated by V vectors from columns that have high scores' },
    { id: 'tv-f22', text: 'In masking, the scores a column may not see are set to negative infinity, which the softmax turns into zero.', source: LESSONS.attention, check: 'after applying softmax, all of those spots get turned into zero' },
    { id: 'tv-f23', text: 'GPT-3 runs 96 attention heads inside each block.', source: LESSONS.attention, check: 'GPT-3, for example, uses 96 attention heads inside each block' },
  ]),
  check('check-attend', 'Check: self-attention', [
    { type: 'match', prompt: 'What job does each vector do in one attention head?', targets: ['What this column is looking for', 'What it is matched on', 'What it passes along'], pairs: [{ item: 'Query', target: 'What this column is looking for', factId: 'tv-f19' }, { item: 'Key', target: 'What it is matched on', factId: 'tv-f19' }, { item: 'Value', target: 'What it passes along', factId: 'tv-f21' }], explain: 'A column compares its query with the keys of the columns before it; the output is their values, weighted by those scores.', factId: 'tv-f21' },
    // llm-viz counts positions from t = 0, as the walkthrough does
    treeQuestion('Six tokens, t = 0 to t = 5. What does the causal mask let the token at t = 3 do with each position?', {
      root: 'The token at t = 3',
      parents: [
        { id: 'sees', label: 'Its query meets this key' },
        { id: 'masked', label: 'Masked: set to minus infinity' },
      ],
      cards: [
        { id: 't0', label: 't = 0', under: 'sees', factId: 'tv-f19' },
        { id: 't2', label: 't = 2', under: 'sees', factId: 'tv-f19' },
        { id: 't3', label: 't = 3, itself', under: 'sees', factId: 'tv-f19' },
        { id: 't4', label: 't = 4', under: 'masked', factId: 'tv-f22' },
        { id: 't5', label: 't = 5', under: 'masked', factId: 'tv-f22' },
      ],
      explain: 'The query meets only past keys and its own: t = 0 to 3. Keys from t = 4 and 5 are in its future; the card\'s shader discards them.', factId: 'tv-f19',
    }),
    estimateQuestion('nano-gpt splits its 48 channels over 3 heads. How long is each head\'s query vector (A)?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 64], unit: 'number', format: 'plain', answer: 16, tolerance: { kind: 'abs', full: 0, half: 4 },
      explain: 'A = C / number of heads = 48 / 3 = 16, the length the scores are scaled by: divide by the square root of 16, which is 4.', factId: 'tv-f7',
    }),
    { type: 'truefalse', prompt: 'GPT-3 runs a single attention head in each block.', answer: false, explain: 'GPT-3 runs 96 attention heads inside each block, each with its own query, key and value maps.', factId: 'tv-f23' },
  ]),
  lesson('softmax', 'Softmax: scores into shares', [
    'Attention scores and the model\'s final scores are any size, positive or negative. Softmax makes them shares: raise e to each, then divide by the total, so every share is between 0 and 1 and they add up to 1.',
    'Subtracting the largest score first changes nothing in the answer and keeps the arithmetic from overflowing: the card\'s first pass finds that max (it starts from 0, so a row of all-negative scores is shifted by 0, which changes nothing either).',
  ], [
    { id: 'tv-f24', text: 'Softmax exponentiates each value and divides by the sum, so the results are between 0 and 1 and add up to 1.', source: W.softmax, check: 'simply exponentiate the values and then divide by the sum' },
    { id: 'tv-f25', text: 'Adding the same constant to every input leaves the softmax unchanged, so the largest value is subtracted first to keep it numerically stable.', source: W.softmax, check: 'if we add a constant to all the input values, the result will be the same' },
    { id: 'tv-f26', text: 'The "hard" version, argmax, sets the largest value to 1.0 and every other value to 0.0; softmax is the softer version.', source: W.softmax, check: 'simply finds the maximum value, sets it to 1.0, and assigns 0.0 to all other values' },
    { id: 'tv-f27', text: 'In attention, softmax runs over each row of the attention matrix, only up to the diagonal.', source: W.softmax, check: 'a row of the self-attention matrix (but only up to the diagonal)' },
    { id: 'tv-f28', text: 'For each row llm-viz stores the row\'s max and the sum of the shifted, exponentiated values, then applies them.', source: W.softmax, check: 'For each row, we store the max value in the row and the sum of the shifted' },
  ]),
  check('check-softmax', 'Check: softmax', [
    { type: 'single', prompt: 'Add 100 to every score in a row, then apply softmax. What happens to the shares?', choices: ['Nothing: they come out the same', 'They all get larger', 'The largest becomes 1, the rest 0', 'They no longer add up to 1'], answer: 'Nothing: they come out the same', explain: 'Adding a constant to every input leaves the softmax unchanged: that is why subtracting the max is safe.', factId: 'tv-f25' },
    { type: 'order', prompt: 'What does the card\'s softmax do, in order?', items: ['Find the row\'s largest score', 'Add up e to the power of each score minus that max', 'Each share: e to its score minus the max, over that sum'], explain: 'Pass 1 finds the max, pass 2 the shifted sum; the apply step divides each shifted exponential by it.', factId: 'tv-f28' },
    estimateQuestion('Positions count from t = 0. The token at t = 3 attends over its row of the attention matrix, up to the diagonal. How many scores does that row\'s softmax share out?', {
      range: [0, 11], unit: 'number', format: 'plain', answer: 4, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Up to the diagonal: t = 0, 1, 2 and 3, so 4 scores share the 1.', factId: 'tv-f27',
    }),
  ]),
  lesson('mlp', 'Projection, residual and the MLP', [
    'The heads\' outputs are stacked back into one column and projected, then added to the column that came in: the residual path. The MLP then works on each column alone: widen to four times the size, a GELU, and back down.',
    'Adding back what came in keeps a path straight through the block. Like layer norm, that residual path is important for learning in deep networks.',
  ], [
    { id: 'tv-f29', text: 'The output vectors of the heads are stacked on top of each other to make one column again.', source: W.projection, check: 'we simply stack them on top of each other' },
    { id: 'tv-f30', text: 'The layer\'s output is added element-wise to its input: the residual connection, or residual pathway.', source: W.projection, check: 'This process, denoted by the green vertical arrow, is called the _residual connection_ or _residual pathway_.' },
    { id: 'tv-f31', text: 'In the MLP each column goes through on its own: a linear layer with bias to 4 times C, a GELU, and a linear layer with bias back to C.', source: W.mlp, check: 'length column vectors (independently) through:' },
    { id: 'tv-f32', text: 'GELU looks like ReLU, but with a smooth curve rather than a sharp corner.', source: W.mlp, check: 'but it has a smooth curve rather than a sharp corner' },
    { id: 'tv-f33', text: 'In GPT-3 the MLP\'s two matrices together hold about 1.2 billion parameters, in each block.', source: LESSONS.mlp, check: 'Together, these two matrices contain about 1.2 billion parameters.' },
    { id: 'tv-f34', text: 'Research suggests facts seem to be stored in the multi-layer perceptrons, though a full understanding is unsolved.', source: LESSONS.mlp, check: 'a full mechanistic understanding of how facts are stored remained unsolved' },
  ]),
  check('check-mlp', 'Check: projection, residual and the MLP', [
    { type: 'single', prompt: 'After attention and its projection, what is the output added to?', choices: ['The column that came into the layer', 'The next token\'s column', 'The token embedding matrix', 'Nothing: it replaces the column'], answer: 'The column that came into the layer', explain: 'It is added element-wise to the layer\'s input: the residual connection. The MLP\'s output is added back the same way.', factId: 'tv-f30' },
    slotQuestion('What does the MLP do for one column, step by step?', {
      slots: [
        { id: 'widen', label: 'First', caption: 'A linear layer with bias, from C to 4 x C (c_fc).' },
        { id: 'gelu', label: 'Then', caption: 'GELU on every element: a smooth ReLU.' },
        { id: 'narrow', label: 'Next', caption: 'A linear layer with bias, from 4 x C back to C (c_proj).' },
        { id: 'add', label: 'Finally', caption: 'Add the result to the column that came in.' },
      ],
      pieces: [
        { id: 'p-widen', label: 'Widen to 4 x C', slot: 'widen', factId: 'tv-f31' },
        { id: 'p-gelu', label: 'GELU', slot: 'gelu', factId: 'tv-f32' },
        { id: 'p-narrow', label: 'Back to C', slot: 'narrow', factId: 'tv-f31' },
        { id: 'p-add', label: 'Residual add', slot: 'add', factId: 'tv-f30' },
      ],
      decoys: ['Softmax over the vocabulary'],
      explain: 'c_fc to 4 x C, GELU, c_proj back to C, then the residual add: the four lit lines on the card.', factId: 'tv-f31',
    }),
    // recall: the room states about 1.2 billion (tv-f33), so it is not a derivation (2026-12-10 replay)
    estimateQuestion('GPT-3: 12,288 channels, an MLP four times as wide. Its two MLP matrices in one block hold about how many parameters?', {
      scale: 'log', range: [1e6, 1e12], unit: 'number', format: 'count', answer: 1207959552, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      explain: '12,288 x 49,152 for the way up and the same for the way down: about 1.2 billion, in every block.', factId: 'tv-f33',
    }),
  ]),
  lesson('stacking', 'Stack the blocks', [
    'A transformer block hands its columns to the next block, and the residual path runs through all of them. Small models stack a few; large ones stack dozens.',
    'What each layer does is hard to pin down. The general idea is that early layers pick up low-level patterns and later ones more abstract meaning, but that is a tendency, not a map.',
  ], [
    { id: 'tv-f35', text: 'Transformer blocks are repeated, the output of one block feeding into the next, continuing the residual pathway.', source: W.transformer, check: 'with the output of one block feeding into the next, continuing the residual pathway' },
    { id: 'tv-f36', text: 'It is hard to say exactly what each layer does; in general earlier layers tend to learn lower-level features and patterns, later layers higher-level abstractions.', source: W.transformer, check: 'the earlier layers tend to focus on learning lower-level features and patterns' },
    { id: 'tv-f37', text: 'In language, the lower layers might learn grammar, syntax and simple word associations; higher layers might capture semantic relationships, discourse structure and context-dependent meaning.', source: W.transformer, check: 'the lower layers might learn grammar, syntax, and simple word associations' },
    { id: 'tv-f38', text: 'llm-viz\'s model shapes: nano-gpt has 3 blocks, GPT-2 small 12, GPT-2 XL 48 and GPT-3 96 (its GPT-3 shape is defined but switched off).', source: LLMVIZ_PROGRAM, check: 'C: 1600, nHeads: 25, A: 1600 / 25, nBlocks: 48,' },
    { id: 'tv-f39', text: 'GPT-3 had 175 billion parameters.', source: LESSONS.gpt, check: 'GPT-3, for example, had an astounding 175 billion parameters' },
  ]),
  check('check-stacking', 'Check: stack the blocks', [
    { type: 'order', prompt: 'llm-viz defines these four model shapes. From fewest blocks to most, how do they stack up?', items: ['nano-gpt', 'GPT-2 (small)', 'GPT-2 (XL)', 'GPT-3'], explain: '3, 12, 48 and 96 blocks.', factId: 'tv-f38' },
    estimateQuestion('GPT-3 stacks 96 blocks. How many parameters does the whole model have?', {
      scale: 'log', range: [1e6, 1e13], unit: 'number', format: 'count', answer: 175e9, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      explain: 'About 175 billion. The MLPs alone, at about 1.2 billion a block, are about two thirds of it.', factId: 'tv-f39',
    }),
    treeQuestion('Which layers might learn each skill? (A tendency, not a rule.)', {
      root: 'A deep stack of blocks',
      parents: [
        { id: 'early', label: 'Earlier layers might learn' },
        { id: 'late', label: 'Later layers might capture' },
      ],
      cards: [
        { id: 'grammar', label: 'Grammar and syntax', under: 'early', factId: 'tv-f37' },
        { id: 'assoc', label: 'Simple word associations', under: 'early', factId: 'tv-f37' },
        { id: 'discourse', label: 'Discourse structure', under: 'late', factId: 'tv-f37' },
        { id: 'context', label: 'Context-dependent meaning', under: 'late', factId: 'tv-f37' },
      ],
      explain: 'Lower-level features and patterns early, higher-level abstractions later: a general idea about these layers, not a rule.', factId: 'tv-f36',
    }),
    { type: 'truefalse', prompt: 'It is easy to say exactly what each layer of a deep model is doing.', answer: false, explain: 'As is common in deep learning, it is hard to say exactly; there are only general ideas.', factId: 'tv-f36' },
  ]),
  lesson('output', 'The output: scores, shares, one token', [
    'After the last block: one more layer norm, then a linear layer with no bias turns each column into one score per vocabulary token, the logits. Softmax makes them probabilities.',
    'Only the last column\'s probabilities choose the next token: sample by probability, or take the most likely one. Divide the logits by a temperature first and the choice gets bolder or safer.',
  ], [
    { id: 'tv-f40', text: 'The last block\'s output goes through a layer norm and a linear transformation without a bias, from length C to the vocabulary size: a score for each token.', source: W.output, check: 'this time without a bias' },
    { id: 'tv-f41', text: 'Those scores, the logits, go through a softmax to become probabilities.', source: W.output, check: 'To convert these scores into nice probabilities, we pass them through a softmax operation.' },
    { id: 'tv-f42', text: 'To step the model through time, the last column\'s probabilities choose the next token.', source: W.output, check: 'we use the last column\'s probabilities to determine the next token' },
    { id: 'tv-f43', text: 'Sampling picks a token at random, weighted by its probability: one at 0.9 is chosen 90% of the time. Always taking the most likely token is another option.', source: W.output, check: 'a token with a probability of 0.9 will be chosen 90% of the time' },
    { id: 'tv-f44', text: 'Temperature: the logits are divided by it before the softmax. Higher makes the distribution more uniform, lower concentrates it on the likeliest tokens.', source: W.output, check: 'We do this by dividing the logits (the output of the linear transformation) by the temperature before applying the softmax.' },
    { id: 'tv-f45', text: 'The chosen token is fed back into the top of the model and the whole process repeats.', source: W.intro, check: 'we can feed this prediction back into the top of the model' },
    { id: 'tv-f46', text: 'When the temperature is larger, more weight goes to lower values; at 0, all the weight goes to the maximum.', source: LESSONS.gpt, check: 'when T is larger, more weight is given to lower values, making the distribution more uniform' },
    { id: 'tv-f47', text: 'The visualization\'s own model does not sample: it keeps the token with the highest probability and copies it back to the input.', source: LLMVIZ_GPTMODEL, check: 'maxVocabP = p; maxVocabI = i;' },
  ]),
  check('check-output', 'Check: the output', [
    { type: 'single', prompt: 'Six tokens went in. Which column\'s probabilities choose the next token?', choices: ['The last column\'s', 'The first column\'s', 'The average of all six', 'The column with the highest score'], answer: 'The last column\'s', explain: 'Stepping through time, the model uses the last column\'s probabilities to choose the next token.', factId: 'tv-f42' },
    slotQuestion('What is one token\'s trip through the model, step by step?', {
      slots: [
        { id: 'embed', label: 'First', caption: 'Token embedding plus position embedding.' },
        { id: 'blocks', label: 'Then', caption: 'Every transformer block, one after another.' },
        { id: 'logits', label: 'Next', caption: 'A final layer norm, then a linear layer with no bias: a score for every token.' },
        { id: 'softmax', label: 'Finally', caption: 'Softmax: the scores become probabilities.' },
      ],
      pieces: [
        { id: 'p-embed', label: 'Embeddings, added', slot: 'embed', factId: 'tv-f4' },
        { id: 'p-blocks', label: 'Transformer blocks', slot: 'blocks', factId: 'tv-f35' },
        { id: 'p-logits', label: 'Logits', slot: 'logits', factId: 'tv-f40' },
        { id: 'p-softmax', label: 'Probabilities', slot: 'softmax', factId: 'tv-f41' },
      ],
      decoys: ['Back to letters first'],
      explain: 'Embed (lesson 1\'s card), then the blocks, a final layer norm and the logits, then softmax: the lines lit on the stacking card.', factId: 'tv-f40',
    }),
    estimateQuestion('Logits 2, 1 and 0. At temperature 1 the first token\'s share is about 67%. Divide by temperature 2 first: what is its share now?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 100], unit: 'percent', format: 'percent', answer: 51, tolerance: { kind: 'abs', full: 3, half: 10 },
      explain: 'The logits become 1, 0.5 and 0. e to the 1 over (e to the 1 + e to the 0.5 + 1) is about 51%: a higher temperature spreads the shares out.', factId: 'tv-f44',
    }),
    { type: 'truefalse', prompt: 'The visualization\'s own model picks its next token by sampling at random.', answer: false, explain: 'Its code walks the vocabulary and keeps the most probable token: always the likeliest, never a random draw.', factId: 'tv-f47' },
  ]),
]

export const TRANSFORMER_VISUALLY = Object.freeze({
  slug: 'transformer-visually',
  title: 'Inside a transformer, visually: one token\'s trip through an LLM',
  summary: 'A course: embeddings, layer norm, self-attention, softmax, the MLP, the stack of blocks and the output, on the real code of a GPT you can watch run.',
  description: `Seven lessons that follow one token through a GPT-style model, each with a code card from the real source of a 3D LLM visualization, a prediction or an estimate, and a knowledge check; five embed a chapter of 3Blue1Brown's visual lessons. About 90 minutes on the slate, plus about 35 minutes of optional video. Pass each check to earn a certificate of completion. Code adapted from LLM Visualization (${LLMVIZ_REPO}), ${LLMVIZ_COPYRIGHT}, MIT License; the full notice is in the course credits. Changes: excerpted and annotated on the slate; no line altered. Videos by 3Blue1Brown, embedded from YouTube. ${VIZ_NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Inside a transformer, visually: one token\'s trip through an LLM',
    summary: 'Embeddings, layer norm, self-attention, softmax, the MLP, stacked blocks and the output, one layer at a time, on the real code of a GPT you can watch run. Pass each check to earn the badge.',
    level: 'core',
    minutes: 90,
    completion: { passMark: 80 },
    badge: { name: 'Inside a transformer', color: '#ea580c', criteria: 'Worked through every lesson and code card and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: transformerScript(steps),
})
