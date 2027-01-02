// The second and third questions of GPT from scratch's badge checks (other-questions.mjs has the rules).
import { flow, match, number, order, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-next-character': [
    [
      pick('The text is "hello" and the input x is "hell". What are the targets y?', ['"hell"', '*"ello"', '"olle"', '"o"'], 'The targets are the inputs shifted one position later: at every position, the next character.'),
      pick('Where in the text does get_batch take its chunks from?', ['Always from the beginning', 'Only from the end', 'From the start of each line', '*From random places'], 'get_batch takes chunks at random offsets.'),
    ],
    [
      number('A model gives the right next character a probability of 1/4 at every position. What is its loss, minus the natural log (ln) of that probability?', 1.39, 'Minus the log of 1/4 is ln 4, about 1.39. That is twice ln 2, or 2 times 0.69.', { factId: 'g-f37', derive: true, tolerance: { kind: 'abs', full: 0.1, half: 0.4 } }),
      number('An untrained model spreads its guess evenly over 10 characters. What is its loss, minus the natural log (ln) of the probability it gives the right one?', 2.3, 'Each character gets probability 1/10, and minus the log of 1/10 is ln 10, about 2.30.', { factId: 'g-f37', derive: true, tolerance: { kind: 'abs', full: 0.1, half: 0.4 } }),
    ],
    [
      number('What share of the text does nanoGPT hold out for validation?', 10, 'The first 90% is for training, and the last 10% for validation.'),
      number('A text has 1,000 characters. How many of them does nanoGPT train on?', 900, 'It trains on the first 90%: 900 of 1,000 characters.', { derive: true, range: [0, 1000], unit: 'number', format: 'count', tolerance: { kind: 'abs', full: 0, half: 50 } }),
    ],
  ],
  'check-baseline': [
    [
      pick('The CPU version\'s loss of 1.88 is higher than the GPU version\'s. What does that tell you?', ['It read more of Shakespeare', 'Its guesses are better', '*Its guesses are worse', 'It has more layers'], 'Lower is better: a higher loss means the right next character got less probability.'),
      pick('You know only the validation loss of three models. Which one guesses the next character best?', ['The one at 1.88', 'The one at 4.17', 'The loss does not tell', '*The one at 1.4697'], 'Lower is better, and 1.4697 is the lowest.'),
    ],
    [
      number('About how many minutes does nanoGPT\'s baby GPT on Shakespeare train on one A100 GPU?', 3, 'It trains in about 3 minutes and reaches a best validation loss of 1.4697.', { tolerance: { kind: 'abs', full: 0, half: 1 } }),
      number('How many layers does nanoGPT\'s baby GPT on Shakespeare have?', 6, 'It has 6 layers, 6 heads and 384 channels.', { tolerance: { kind: 'abs', full: 0, half: 1 } }),
    ],
    [
      says(false, 'The baby GPT reads the whole play again before each character it guesses.', 'It sees a context of up to 256 characters.'),
      says(true, 'A character 300 places back is out of the baby GPT\'s reach.', 'Its context is up to 256 characters, and 300 is further back than that.'),
    ],
  ],
  'check-weighted-average': [
    [
      pick('Two values get the attention weights 0.7 and 0.3. What is the output?', ['The first value alone', 'The larger of the two values', 'The two weights added up', '*0.7 of the first plus 0.3 of the second'], 'The output is the sum of the values, each multiplied by its weight.'),
      pick('What does attention mix together, using its weights?', ['The keys', '*The values', 'The queries', 'The positions still to come'], 'The output is a weighted sum of the values.'),
    ],
    [
      tree('A sequence of 7 positions. What does the causal mask let position 3 do with each one?', 'Position 3 attends', [
        ['May attend to it', ['Position 1', 'g-f9'], ['Position 2', 'g-f9'], ['Position 3 itself', 'g-f10']],
        ['Masked out', ['Position 4', 'g-f9'], ['Position 7', 'g-f9']],
      ], 'Position 3 sees itself and what came earlier. Everything from position 4 on is in its future.'),
      tree('A sequence of 6 positions. What does the causal mask let position 4 do with each one?', 'Position 4 attends', [
        ['May attend to it', ['Position 1', 'g-f9'], ['Position 3', 'g-f9'], ['Position 4 itself', 'g-f10']],
        ['Masked out', ['Position 5', 'g-f9'], ['Position 6', 'g-f9']],
      ], 'Position 4 sees itself and what came earlier. Positions 5 and 6 are in its future.'),
    ],
    [
      number('Same sequence of 7: counting itself, how many positions can position 3 attend to?', 3, 'Row 3 of the lower triangle of ones has 3 ones: positions 1 to 3.', { derive: true }),
      number('Same sequence of 6: how many positions are masked out for position 4?', 2, 'Position 4 may attend to positions 1 to 4, so 5 and 6 are masked: 2 positions.', { derive: true }),
    ],
  ],
  'check-self-attention': [
    [
      match('Which piece of attention does each line describe?', ['Softmax', 'Query and key', 'Value'], [
        ['Multiplied with each other to give a score', 'Query and key', 'g-f16'], ['What a position passes on', 'Value', 'g-f11'], ['Makes weights that add up to 1', 'Softmax', 'g-f14'],
      ], 'Query times key gives a score, a softmax makes the scores into weights, and the values are mixed by those weights.'),
      match('Attention works a little like a library. What is each thing like?', ['A key', 'A value', 'A query'], [
        ['The topic you came to look for', 'A query', 'g-f16'], ['The label on the back of a book', 'A key', 'g-f16'], ['The text inside the book', 'A value', 'g-f11'],
      ], 'A query is what a position looks for, a key is what it is matched on, and a value is what it passes on.'),
    ],
    [
      number('n_embd = 96, split over n_head = 3 heads. How many channels does each head get?', 32, 'The heads split the channels evenly: 96 / 3 = 32.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 4 } }),
      number('A model has 4 heads, and each head gets 25 channels. What is its n_embd?', 100, 'Each head gets n_embd / n_head channels, so n_embd is 4 x 25 = 100.', { derive: true, range: [0, 200], tolerance: { kind: 'abs', full: 0, half: 10 } }),
    ],
    [
      says(false, 'In nanoGPT, every head has a linear layer of its own that makes its queries.', 'One linear layer, c_attn, makes the queries, keys and values for all heads at once.'),
      says(true, 'In nanoGPT, the output of c_attn is split in three: queries, keys and values.', 'One linear layer makes all three, and its output is split.'),
    ],
  ],
  'check-transformer-block': [
    [
      order('What is each part of a block good for? Put the parts in order.', ['Normalize, then let positions talk to each other', 'Add what they found to x', 'Normalize, then work on each position alone', 'Add that result to x as well'], 'Attention comes first and the MLP second. Each one is normalized before and added back after.'),
      order('What does x go through inside one block, in order?', ['x arrives, not changed yet', 'x now holds attention\'s output too', 'The MLP reads a normalized x', 'x now holds the MLP\'s output too'], 'x = x + attn(ln_1(x)), then x = x + mlp(ln_2(x)).'),
    ],
    [
      number('With biases, how many parameters are in one block at n_embd = 100?', 121300, 'Two LayerNorms 2 x 200; c_attn 100 x 300 + 300; attention c_proj 100 x 100 + 100; c_fc 100 x 400 + 400; MLP c_proj 400 x 100 + 100. Total 121,300.', { derive: true, range: [10000, 10000000] }),
      number('With biases, how many parameters are in one block at n_embd = 200?', 482600, 'Two LayerNorms 2 x 400; c_attn 200 x 600 + 600; attention c_proj 200 x 200 + 200; c_fc 200 x 800 + 800; MLP c_proj 800 x 200 + 200. Total 482,600.', { derive: true, range: [10000, 10000000] }),
    ],
    [
      says(false, 'Inside the MLP, each position keeps the width n_embd all the way through.', 'The MLP widens each position to 4 times n_embd, applies GELU, and projects back.'),
      says(true, 'In the MLP, GELU comes after the widening and before the projection back.', 'The MLP widens to 4 times n_embd, applies GELU, then projects back to n_embd.'),
    ],
  ],
  'check-scale-up': [
    [
      pick('Which part of nanoGPT uses the same weight matrix as the token embedding?', ['The position embedding', 'The first block', '*The output layer', 'The final LayerNorm'], 'The token embedding and the output layer share one weight matrix. That is weight tying.'),
      pick('Training changes the output layer\'s weights in a model with weight tying. What changes with them?', ['*The token embedding', 'The position embedding', 'Every block\'s MLP', 'Nothing else'], 'With weight tying, the token embedding and the output layer are one matrix.'),
    ],
    [
      number('A small GPT with tied weights: vocabulary 1,000, n_embd = 100, 500 positions, 2 blocks of 121,300 each and a final LayerNorm. How many parameters in all?', 392800, 'Token embedding 1,000 x 100 (shared with the output) + positions 500 x 100 + 2 x 121,300 + 200 = 392,800.', { derive: true, range: [10000, 100000000] }),
      number('A small GPT with tied weights: vocabulary 2,000, n_embd = 200, 1,000 positions, 3 blocks of 482,600 each and a final LayerNorm. How many parameters in all?', 2048200, 'Token embedding 2,000 x 200 (shared with the output) + positions 1,000 x 200 + 3 x 482,600 + 400 = 2,048,200.', { derive: true, range: [10000, 100000000] }),
    ],
    [
      says(false, 'nanoGPT\'s own GitHub page tells newcomers to choose nanoGPT over nanochat.', 'It calls nanoGPT very old and deprecated, and points to nanochat.'),
      says(true, 'Someone who opens nanoGPT\'s GitHub page today is sent on to nanochat.', 'Since November 2025 the page calls nanoGPT deprecated and points to nanochat.'),
    ],
  ],
  'check-to-chatgpt': [
    [
      pick('Who made the examples that InstructGPT\'s supervised step learns from?', ['The model itself', '*Labelers', 'The people who use the finished model', 'Nobody: they come from Shakespeare'], 'InstructGPT fine-tunes GPT-3 on labelers\' demonstrations.'),
      pick('Which model does InstructGPT start from, before any fine-tuning?', ['nanoGPT', 'A model with random weights', '*GPT-3', 'The first Transformer'], 'InstructGPT fine-tunes GPT-3, which was already pretrained.'),
    ],
    [
      place('In which year did each of these come out?', [
        ['The first paper on the Transformer', 2017, 'g-f31'], ['"Language Models are Few-Shot Learners"', 2020, 'g-f32'], ['The paper on InstructGPT', 2022, 'g-f35'],
      ], 'June 2017, May 2020 and March 2022.'),
      place('Three steps toward today\'s assistants. When was the paper on each one submitted?', [
        ['Attention without recurrence', 2017, 'g-f31'], ['GPT-3, a few-shot learner', 2020, 'g-f32'], ['GPT-3, fine-tuned with people\'s help', 2022, 'g-f35'],
      ], 'Attention Is All You Need in 2017, GPT-3 in 2020, InstructGPT in 2022.'),
    ],
    [
      flow('How did GPT-3 become InstructGPT? Put what it learned from in order.', [
        ['First', 'The model learns to continue text.', 'A large amount of text', 'g-f33'],
        ['Then', 'Supervised fine-tuning.', 'Answers written by labelers', 'g-f33'],
        ['Finally', 'Reinforcement learning from human feedback.', 'People\'s rankings of its answers', 'g-f34'],
      ], ['Pictures of its own weights'], 'Pretraining on text, then demonstrations, then rankings.'),
      flow('What can the model do after each step on the way to an assistant?', [
        ['First', 'After pretraining.', 'It continues any text', 'g-f33'],
        ['Then', 'After supervised fine-tuning.', 'It follows the answers it was shown', 'g-f33'],
        ['Finally', 'After learning from human feedback.', 'It gives answers people rank higher', 'g-f34'],
      ], ['It has forgotten all its training'], 'A pretrained model completes documents. Demonstrations show it the behavior you want, and rankings teach it which answers people prefer.'),
    ],
  ],
})
