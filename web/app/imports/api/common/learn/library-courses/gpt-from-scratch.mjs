// A library course for developers comfortable with Python: build a GPT, a character at a time, on nanoGPT's own code.
// Seven lessons from the data to the transformer block to GPT-2's full size and on to ChatGPT, each with its lecture
// segment embedded, a code card, a prediction or estimate, and a knowledge check; then a certificate of completion.
// Second of the deep AI track (catalog plan AI-1, 2026-12-05): after "Backprop from scratch", before tokenizers.
//
// Rights (courses-catalog/ai/ai-top10-plan.md, course 1): nanoGPT's model.py, train.py and data/shakespeare_char/
// prepare.py are ADAPTED under the MIT License, "Copyright (c) 2022 Andrej Karpathy" (its LICENSE file, read
// 2026-12-05); every code line is copied from the file as published, and the full notice travels in the credits and the
// rights record (catalog-badges.mjs). The lecture code (ng-video-lecture) has no license file, so it is not used: the
// course reads nanoGPT instead. The lecture is EMBEDDED only (ai-code.mjs). Papers are cited and linked, never copied
// (quotes 15 words or fewer). nanoGPT's README (November 2025) calls it very old and deprecated and points to nanochat:
// the opening says so. Our own title; the author is credited in the attribution line only.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). The parameter counts the checks ask for are worked out from model.py's shapes (with biases, as
// GPTConfig's bias: True), never from memory: one block at n_embd 768 holds 7,087,872; GPT-2 small (vocab 50257, tied
// weights, block_size 1024, 12 layers) holds 124,439,808. Plain words, US spelling.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { gptScript, PAPERS } from './gpt-from-scratch.script.mjs'
import { MIT_LICENSE_URL, NANOGPT_COPYRIGHT, NANOGPT_MODEL, NANOGPT_PREPARE, NANOGPT_REPO, NANOGPT_TRAIN, NOT_ENDORSED } from './ai-code.mjs'
// the loss line is cited from makemore (the same author's code computes it the same way; model.py's line is not in the
// page words the source checker reads)
import { MAKEMORE_PY } from './lm-code.mjs'
import { OTHER_QUESTIONS } from './gpt-from-scratch.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('next-character', 'Predict the next character', [
    'A language model does one thing: given the text so far, it guesses what comes next. Here the text is Shakespeare and the guess is one character.',
    'Turn each character into a number, cut the text into chunks, and every chunk holds a training example at every position.',
  ], [
    { id: 'g-f1', text: 'The tiny Shakespeare text holds 65 different characters, so the vocabulary has 65 entries.', source: NANOGPT_PREPARE, check: 'vocab size: 65' },
    { id: 'g-f2', text: 'The text is 1,115,394 characters long.', source: NANOGPT_PREPARE, check: 'length of dataset in characters: 1115394' },
    { id: 'g-f3', text: 'encode turns a string into a list of integers, one per character, using the stoi mapping.', source: NANOGPT_PREPARE, check: 'encoder: take a string, output a list of integers' },
    { id: 'g-f4', text: 'The first 90% of the text is for training and the last 10% for validation.', source: NANOGPT_PREPARE, check: 'train_data = data[:int(n*0.9)]' },
    { id: 'g-f5', text: 'get_batch takes chunks at random offsets; the targets y are the inputs x shifted one position later.', source: NANOGPT_TRAIN, check: 'data[i+1:i+1+block_size]' },
    { id: 'g-f37', text: 'The loss is the cross entropy: at each position, minus the natural log (ln) of the probability the model gave the right next character. A sure, correct guess scores 0, and lower is better: probability 1/2 gives ln 2, about 0.69.', source: MAKEMORE_PY, check: 'F.cross_entropy(logits.view(-1, logits.size(-1)), targets.view(-1), ignore_index=-1)' },
  ]),
  check('check-next-character', 'Check: predict the next character', [
    { type: 'single', prompt: 'In get_batch, what are the targets y?', choices: ['The inputs shifted one character later', 'The same characters as x', 'Random characters', 'The validation text'], answer: 'The inputs shifted one character later', explain: 'y is taken from data[i+1:i+1+block_size]: at every position, the next character.', factId: 'g-f5' },
    estimateQuestion('Before any training, a model that spreads its guess evenly over the 65 characters: what is its loss, minus the natural log (ln) of the probability it gives the right character?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 10], unit: 'number', format: 'plain', answer: 4.17, tolerance: { kind: 'abs', full: 0.2, half: 0.6 },
      explain: 'Each character gets probability 1/65, and minus the log of 1/65 is ln 65, about 4.17. Training has to beat that.', factId: 'g-f1', factIds: ['g-f37'],
    }),
    estimateQuestion('What share of the text does nanoGPT train on? The rest is held out for validation.', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 90, tolerance: { kind: 'abs', full: 0, half: 5 },
      explain: 'train_data = data[:int(n*0.9)]: the first 90%, and the last 10% for validation.', factId: 'g-f4',
    }),
  ]),
  lesson('baseline', 'A baseline, and the bar to beat', [
    'The simplest model guesses the next character from the current one alone: it learns which letters tend to follow which, and nothing more.',
    'nanoGPT\'s small character model, with up to 256 characters of context, shows how far attention takes the same data.',
  ], [
    { id: 'g-f6', text: 'nanoGPT\'s baby GPT on Shakespeare (6 layers, 6 heads, 384 channels) trains in about 3 minutes on one A100 GPU, with a best validation loss of 1.4697.', source: NANOGPT_REPO, check: 'the best validation loss is 1.4697' },
    { id: 'g-f7', text: 'It sees a context of up to 256 characters.', source: NANOGPT_REPO, check: 'context size of up to 256 characters' },
    { id: 'g-f8', text: 'A much smaller version run on a CPU for about 3 minutes gets a loss of only 1.88.', source: NANOGPT_REPO, check: 'gets us a loss of only 1.88' },
  ]),
  check('check-baseline', 'Check: the bar to beat', [
    { type: 'single', prompt: 'Which run reached the lower validation loss?', choices: ['The 6-layer GPU run, at 1.4697', 'The small CPU run, at 1.88', 'They tied', 'Neither beat 4.17'], answer: 'The 6-layer GPU run, at 1.4697', explain: 'Lower is better: 1.4697 beats 1.88, and both beat the untrained 4.17.', factId: 'g-f8', factIds: ['g-f6'] },
    estimateQuestion('Untrained, the loss is about 4.17. Where does nanoGPT\'s baby GPT on Shakespeare end up (its best validation loss)?', {
      range: [0, 10], unit: 'number', format: 'plain', answer: 1.47, tolerance: { kind: 'abs', full: 0.15, half: 0.5 },
      explain: 'Its best validation loss is 1.4697, after about 3 minutes on one A100 GPU.', factId: 'g-f6',
    }),
    { type: 'truefalse', prompt: 'The baby GPT can look back at up to 256 characters.', answer: true, explain: 'Its context size is up to 256 characters.', factId: 'g-f7' },
  ]),
  lesson('weighted-average', 'Attention is a weighted average', [
    'To use the past, each position mixes in itself and the positions before it: a weighted average. In self-attention the weights are not fixed: they are worked out from the text itself, through projections the model learns.',
    'A mask keeps the future out. A position may look at itself and everything earlier, never at what comes next.',
  ], [
    { id: 'g-f9', text: 'The causal mask makes attention apply only to the left in the sequence: a position sees itself and earlier positions.', source: NANOGPT_MODEL, check: 'causal mask to ensure that attention is only applied to the left in the input sequence' },
    { id: 'g-f10', text: 'The mask is a lower triangle of ones (torch.tril).', source: NANOGPT_MODEL, check: 'torch.tril(torch.ones(config.block_size, config.block_size))' },
    { id: 'g-f11', text: 'In attention, the output is a weighted sum of the values.', source: PAPERS.attentionHtml, check: 'weighted sum of the values' },
    { id: 'g-f12', text: 'A softmax turns the scores into the weights on the values.', source: PAPERS.attentionHtml, check: 'apply a softmax function to obtain the weights on the values' },
  ]),
  check('check-weighted-average', 'Check: attention is a weighted average', [
    { type: 'single', prompt: 'What is an attention output?', choices: ['A weighted sum of the values', 'The largest value', 'The last value', 'The sum of the keys'], answer: 'A weighted sum of the values', explain: 'The output is computed as a weighted sum of the values.', factId: 'g-f11' },
    // the causal mask as a family tree: what position 5 may and may not see
    treeQuestion('A sequence of 8 positions. What does the causal mask let position 5 do with each one?', {
      root: 'Position 5 attends',
      parents: [
        { id: 'sees', label: 'May attend to it' },
        { id: 'masked', label: 'Masked out' },
      ],
      cards: [
        { id: 'p1', label: 'Position 1', under: 'sees', factId: 'g-f9' },
        { id: 'p4', label: 'Position 4', under: 'sees', factId: 'g-f9' },
        { id: 'p5', label: 'Position 5 itself', under: 'sees', factId: 'g-f10' },
        { id: 'p6', label: 'Position 6', under: 'masked', factId: 'g-f9' },
        { id: 'p8', label: 'Position 8', under: 'masked', factId: 'g-f9' },
      ],
      explain: 'The lower-triangle mask keeps position 5 to itself and everything earlier; 6 to 8 are in its future.', factId: 'g-f9',
    }),
    estimateQuestion('Same sequence: counting itself, how many positions can position 5 attend to?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      range: [0, 10], unit: 'number', format: 'plain', answer: 5, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Row 5 of the lower triangle of ones (torch.tril) has 5 ones: positions 1 to 5.', factId: 'g-f10',
    }),
  ]),
  lesson('self-attention', 'Self-attention', [
    'Every position makes a query (what it looks for), a key (what it offers to be matched on) and a value (what it passes on). Query times key gives a score; a softmax turns scores into weights.',
    'Scaling the scores keeps the softmax soft. Several heads, each a slice of the channels, attend in parallel.',
  ], [
    { id: 'g-f13', text: 'One linear layer, c_attn, makes the queries, keys and values for every head at once; its output is split in three.', source: NANOGPT_MODEL, check: 'q, k, v  = self.c_attn(x).split(self.n_embd, dim=2)' },
    { id: 'g-f14', text: 'The scores are scaled by 1 over the square root of the head size before the softmax.', source: NANOGPT_MODEL, check: 'att = (q @ k.transpose(-2, -1)) * (1.0 / math.sqrt(k.size(-1)))' },
    { id: 'g-f15', text: 'Without scaling, large dot products push the softmax into regions where it has extremely small gradients.', source: PAPERS.attentionHtml, check: 'pushing the softmax function into regions where it has extremely small gradients' },
    { id: 'g-f16', text: 'Attention maps a query and a set of key-value pairs to an output.', source: PAPERS.attentionHtml, check: 'mapping a query and a set of key-value pairs to an output' },
    { id: 'g-f17', text: 'Multiple heads let the model jointly attend to information from different representation subspaces at different positions.', source: PAPERS.attentionHtml, check: 'jointly attend to information from different representation subspaces at different positions' },
    { id: 'g-f38', text: 'The heads split the channels evenly: each head gets n_embd / n_head of them (C // n_head in the code).', source: NANOGPT_MODEL, check: 'k = k.view(B, T, self.n_head, C // self.n_head).transpose(1, 2)' },
  ]),
  check('check-self-attention', 'Check: self-attention', [
    { type: 'match', prompt: 'What job does each piece of attention do?', targets: ['Compared to score each position', 'Mixed together using the weights', 'Turns the scores into weights'], pairs: [{ item: 'Query and key', target: 'Compared to score each position', factId: 'g-f16' }, { item: 'Value', target: 'Mixed together using the weights', factId: 'g-f11' }, { item: 'Softmax', target: 'Turns the scores into weights', factId: 'g-f14' }], explain: 'Queries meet keys to score; a softmax makes the weights; the output is the weighted sum of the values.', factId: 'g-f16' },
    estimateQuestion('n_embd = 768, split over n_head = 12 heads. How many channels does each head get?', {
      // worked out from the split taught in the room (g-f38), not a number the course states
      derive: true,
      range: [0, 128], unit: 'number', format: 'plain', answer: 64, tolerance: { kind: 'abs', full: 0, half: 8 },
      explain: 'The heads split the channels: C // n_head = 768 / 12 = 64.', factId: 'g-f13', factIds: ['g-f38'],
    }),
    { type: 'truefalse', prompt: 'One linear layer, c_attn, makes the queries, keys and values for all heads at once.', answer: true, explain: 'q, k, v come from one c_attn output, split in three.', factId: 'g-f13' },
  ]),
  lesson('transformer-block', 'The transformer block', [
    'A block is two moves: attention lets positions talk to each other, then a small MLP lets each position think on its own.',
    'Each move is normalized first and added back to what came in. Those residual paths let deep stacks train.',
  ], [
    { id: 'g-f18', text: 'A block adds attention\'s output back to x, then adds the MLP\'s output back to x, each after a LayerNorm.', source: NANOGPT_MODEL, check: 'x = x + self.attn(self.ln_1(x))' },
    { id: 'g-f19', text: 'The MLP widens each position to 4 times n_embd, applies GELU, and projects back.', source: NANOGPT_MODEL, check: 'self.c_fc    = nn.Linear(config.n_embd, 4 * config.n_embd, bias=config.bias)' },
    { id: 'g-f20', text: 'c_attn maps n_embd channels to 3 times n_embd (queries, keys and values).', source: NANOGPT_MODEL, check: 'self.c_attn = nn.Linear(config.n_embd, 3 * config.n_embd, bias=config.bias)' },
    { id: 'g-f21', text: 'Each LayerNorm has a weight and a bias of size n_embd.', source: NANOGPT_MODEL, check: 'self.weight = nn.Parameter(torch.ones(ndim))' },
    { id: 'g-f22', text: 'By default the Linear layers and LayerNorms have biases, like GPT-2.', source: NANOGPT_MODEL, check: 'bias: bool = True' },
    { id: 'g-f39', text: 'A Linear layer from a channels to b channels holds a x b weights plus b biases. The MLP\'s c_proj, for one, maps 4 x n_embd back to n_embd.', source: NANOGPT_MODEL, check: 'self.c_proj  = nn.Linear(4 * config.n_embd, config.n_embd, bias=config.bias)' },
    { id: 'g-f40', text: 'After the heads, attention\'s own c_proj maps n_embd back to n_embd.', source: NANOGPT_MODEL, check: 'self.c_proj = nn.Linear(config.n_embd, config.n_embd, bias=config.bias)' },
  ]),
  check('check-transformer-block', 'Check: the transformer block', [
    { type: 'order', prompt: 'What happens in one block\'s forward pass, in order?', items: ['ln_1, then attention', 'Add attention\'s output to x', 'ln_2, then the MLP', 'Add the MLP\'s output to x'], explain: 'x = x + attn(ln_1(x)), then x = x + mlp(ln_2(x)).', factId: 'g-f18' },
    estimateQuestion('With biases, how many parameters are in one block at n_embd = 768?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [1e5, 1e8], unit: 'number', format: 'count', answer: 7087872, tolerance: { kind: 'ratio', full: 0.1, half: 0.5 },
      explain: 'Two LayerNorms 2 x 1,536; c_attn 768 x 2,304 + 2,304; attention c_proj 768 x 768 + 768; c_fc 768 x 3,072 + 3,072; MLP c_proj 3,072 x 768 + 768. Total 7,087,872.', factId: 'g-f20', factIds: ['g-f21', 'g-f22', 'g-f39', 'g-f40', 'g-f19'],
    }),
    { type: 'truefalse', prompt: 'The MLP widens each position to 4 times n_embd, then projects back.', answer: true, explain: 'c_fc goes to 4 * n_embd, GELU, then c_proj back to n_embd.', factId: 'g-f19' },
  ]),
  lesson('scale-up', 'Scale it up and read nanoGPT', [
    'The same block, stacked 12 times, 768 channels wide, with a 1,024-token context: that is GPT-2 small, as nanoGPT\'s config writes it.',
    'nanoGPT is now old: its own GitHub page calls it deprecated and points to nanochat. It is still small enough to read in an afternoon, which is why we read it.',
  ], [
    { id: 'g-f23', text: 'GPTConfig\'s defaults: block_size 1024, n_layer 12, n_head 12, n_embd 768.', source: NANOGPT_MODEL, check: 'n_layer: int = 12' },
    { id: 'g-f24', text: 'nanoGPT pads GPT-2\'s vocabulary of 50,257 up to 50,304, the nearest multiple of 64, for efficiency.', source: NANOGPT_MODEL, check: 'padded up to nearest multiple of 64 for efficiency' },
    { id: 'g-f25', text: 'GPT-2\'s vocabulary has 50,257 tokens.', source: NANOGPT_MODEL, check: 'GPT-2 vocab_size of 50257' },
    { id: 'g-f26', text: 'The token embedding and the output layer share one weight matrix (weight tying).', source: NANOGPT_MODEL, check: 'self.transformer.wte.weight = self.lm_head.weight' },
    { id: 'g-f27', text: 'The position embedding has one row per position in the context (block_size by n_embd).', source: NANOGPT_MODEL, check: 'wpe = nn.Embedding(config.block_size, config.n_embd)' },
    { id: 'g-f41', text: 'The token embedding wte has one row per vocabulary entry: vocab_size by n_embd (50,257 x 768 for GPT-2\'s own vocabulary at n_embd = 768).', source: NANOGPT_MODEL, check: 'wte = nn.Embedding(config.vocab_size, config.n_embd)' },
    { id: 'g-f28', text: 'nanoGPT\'s GitHub page (November 2025) calls it very old and deprecated, and points to nanochat.', source: NANOGPT_REPO, check: 'now very old and deprecated' },
    { id: 'g-f29', text: 'nanoGPT\'s train.py reproduces GPT-2 (124M) on OpenWebText on one 8XA100 40GB node in about 4 days.', source: NANOGPT_REPO, check: 'running on a single 8XA100 40GB node in about 4 days of training' },
  ]),
  check('check-scale-up', 'Check: scale it up', [
    { type: 'single', prompt: 'What does weight tying share?', choices: ['Token embedding and output layer weights', 'Every block\'s attention weights', 'The query and key weights', 'Train and validation data'], answer: 'Token embedding and output layer weights', explain: 'wte.weight = lm_head.weight: one matrix both reads tokens in and scores them out.', factId: 'g-f26' },
    estimateQuestion('GPT-2 small with GPT-2\'s own vocabulary of 50,257 (not nanoGPT\'s padded 50,304), tied weights, 1,024 positions, 12 blocks of 7,087,872 each, and a final LayerNorm: how many parameters in all?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [1e6, 1e10], unit: 'number', format: 'count', answer: 124439808, tolerance: { kind: 'ratio', full: 0.1, half: 0.5 },
      explain: 'Token embedding 50,257 x 768 (shared with the output) + positions 1,024 x 768 + 12 x 7,087,872 + 1,536 = 124,439,808: the 124M in its name.', factId: 'g-f26', factIds: ['g-f27', 'g-f41'],
    }),
    { type: 'truefalse', prompt: 'nanoGPT\'s own GitHub page now calls it deprecated and points to nanochat.', answer: true, explain: 'Its November 2025 update says so.', factId: 'g-f28' },
  ]),
  lesson('to-chatgpt', 'From GPT to ChatGPT', [
    'Pretraining makes a document completer: it continues text. An assistant takes more steps on top.',
    'Fine-tune on demonstrations of the behavior you want, then on people\'s rankings of the model\'s answers.',
  ], [
    { id: 'g-f30', text: 'The Transformer is based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.', source: PAPERS.attention, check: 'dispensing with recurrence and convolutions entirely' },
    { id: 'g-f31', text: '"Attention Is All You Need" was submitted to arXiv on 12 June 2017.', source: PAPERS.attention, check: 'Submitted on 12 Jun 2017' },
    { id: 'g-f32', text: 'The GPT-3 paper, "Language Models are Few-Shot Learners", was submitted on 28 May 2020.', source: PAPERS.gpt3, check: 'Submitted on 28 May 2020' },
    { id: 'g-f36', text: 'GPT-3 has 175 billion parameters.', source: PAPERS.gpt3, check: '175 billion parameters' },
    { id: 'g-f33', text: 'InstructGPT fine-tunes GPT-3 on labeler demonstrations with supervised learning.', source: PAPERS.instruct, check: 'which we use to fine-tune GPT-3 using supervised learning' },
    { id: 'g-f34', text: 'It then fine-tunes further on rankings of model outputs, using reinforcement learning from human feedback.', source: PAPERS.instruct, check: 'dataset of rankings of model outputs' },
    { id: 'g-f35', text: 'The InstructGPT paper was submitted on 4 March 2022.', source: PAPERS.instruct, check: 'Submitted on 4 Mar 2022' },
  ]),
  check('check-to-chatgpt', 'Check: from GPT to ChatGPT', [
    { type: 'single', prompt: 'In InstructGPT, what is the supervised fine-tuning trained on?', choices: ['Labelers\' demonstrations', 'Rankings of model outputs', 'More web text', 'The validation set'], answer: 'Labelers\' demonstrations', explain: 'Demonstrations train the supervised step; rankings train the RLHF step.', factId: 'g-f33' },
    placeQuestion('When did each paper come out?', {
      unit: 'year', range: [2014, 2024], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'attention', label: 'Attention Is All You Need', at: 2017, factId: 'g-f31' },
        { id: 'gpt3', label: 'GPT-3', at: 2020, factId: 'g-f32' },
        { id: 'instruct', label: 'InstructGPT', at: 2022, factId: 'g-f35' },
      ],
      explain: 'June 2017, May 2020, March 2022: the Transformer, the scale-up, then the assistant recipe.', factId: 'g-f31',
    }),
    slotQuestion('What is the path from a base model to an assistant, step by step?', {
      slots: [
        { id: 'pretrain', label: 'First', caption: 'Pretrain on a large amount of text: a document completer.' },
        { id: 'sft', label: 'Then', caption: 'Supervised fine-tuning on labelers\' demonstrations.' },
        { id: 'rlhf', label: 'Finally', caption: 'Reinforcement learning from human feedback on ranked outputs.' },
      ],
      pieces: [
        { id: 'p-pretrain', label: 'Pretrain', slot: 'pretrain', factId: 'g-f33' },
        { id: 'p-sft', label: 'Fine-tune on demonstrations', slot: 'sft', factId: 'g-f33' },
        { id: 'p-rlhf', label: 'RLHF on rankings', slot: 'rlhf', factId: 'g-f34' },
      ],
      decoys: ['Delete the training data'],
      explain: 'InstructGPT starts from pretrained GPT-3, fine-tunes on demonstrations, then on rankings with RLHF.', factId: 'g-f34',
    }),
  ]),
]

export const GPT_FROM_SCRATCH = Object.freeze({
  slug: 'gpt-from-scratch',
  title: 'Build a GPT from scratch',
  summary: 'A course: the data, a baseline, attention as a weighted average, self-attention, the transformer block, GPT-2 at full size, and the road to ChatGPT.',
  description: `Seven lessons on a small, readable GPT, each with a code card from the real source, its lecture segment embedded, and a knowledge check. About 90 minutes on the slate, plus about 1 hour 45 minutes of optional lecture segments. Take "Backprop from scratch" first if gradients are new. Pass each check to earn a certificate of completion. Code adapted from nanoGPT (${NANOGPT_REPO}), ${NANOGPT_COPYRIGHT}, MIT License (${MIT_LICENSE_URL}); the full notice is in the course credits. Changes: excerpted and annotated on the slate; no line altered. nanoGPT's GitHub page now calls it deprecated in favor of nanochat; we read it because it is small. Lecture by Andrej Karpathy, embedded from YouTube. ${NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Build a GPT from scratch',
    summary: 'Next-character prediction, attention, self-attention, the transformer block and GPT-2\'s full size, on nanoGPT\'s own code, then the steps from GPT to ChatGPT. Pass each check to earn the badge.',
    level: 'advanced',
    minutes: 90,
    completion: { passMark: 80 },
    badge: { name: 'Build a GPT from scratch', color: '#0e7490', criteria: 'Worked through every lesson and code card and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: gptScript(steps),
})
