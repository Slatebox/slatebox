// The second and third questions of The transformer, visually's badge checks (other-questions.mjs has the rules).
import { flow, match, number, order, pick, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-embedding': [
    [
      pick('The same token stands at two places in a text. What makes its two input embedding columns differ?', ['A different token embedding', '*A different position embedding', 'A different number of channels', 'Nothing: they are the same'], 'Each column is the token\'s embedding plus its position\'s embedding, and only the position differs.'),
      pick('What is added to a token\'s embedding to make a column of the input embedding?', ['Its token index', 'The next token\'s embedding', 'Its attention score', '*Its position\'s embedding'], 'The token embedding column and the position embedding column are added together.'),
    ],
    [
      tree('A trained model reads a new sentence. Which parts stay as they are, and which are worked out for it?', 'The model reads a new sentence', [
        ['Learned in training: they stay', ['The column of numbers for each token', 'tv-f5'], ['The column of numbers for each position', 'tv-f5']],
        ['Worked out for this sentence', ['The index of each of its tokens', 'tv-f3'], ['Token plus position, added up', 'tv-f4']],
      ], 'Both embedding matrices were learned in training. The indices and the sums are worked out fresh for every input.'),
      tree('In the 3D view, what is learned in training is drawn in blue. Which parts are blue?', 'The 3D view', [
        ['Blue: learned in training', ['Weights for every token in the vocabulary', 'tv-f6'], ['Weights for every position', 'tv-f6']],
        ['Not blue: worked out per input', ['The integers your text was turned into', 'tv-f3'], ['The input embedding of your text', 'tv-f4']],
      ], 'The two embedding matrices are learned, so they are blue. The token indices and the input embedding depend on the text.'),
    ],
    [
      number('nano-gpt: a vocabulary of 3 tokens and 48 numbers per embedding. How many weights are in its token embedding matrix?', 144, 'One column per token: 3 x 48 = 144 weights.', { derive: true, range: [10, 1000000] }),
      number('A model has a vocabulary of 1,000 tokens and 200 numbers per embedding. How many weights are in its token embedding matrix?', 200000, 'One column per token: 1,000 x 200 = 200,000 weights.', { derive: true, range: [100, 100000000] }),
    ],
    [
      says(false, 'Training pushes words with similar meanings far apart, so that the model can tell them from each other.', 'Words with similar meanings tend to land on vectors close to each other.'),
      says(true, 'In a trained model, the vectors for "happy" and "glad" tend to lie close together.', 'Words with similar meanings tend to land on vectors close to each other.'),
    ],
  ],
  'check-layer-norm': [
    [
      says(false, 'Layer norm works out one average for the whole matrix and uses it for every column.', 'It normalizes the values in each column separately.'),
      says(true, 'If the numbers in one column change, layer norm still gives the same result for the other columns.', 'Each column is normalized on its own.'),
    ],
    [
      flow('A column holds just 1 and 3. What does layer norm do with it, step by step?', [
        ['First', 'Two numbers about the column.', 'Mean 2, standard deviation 1', 'tv-f15'],
        ['Then', 'Subtract the mean, divide by the standard deviation.', '1 and 3 become -1 and 1', 'tv-f11'],
        ['Next', 'A learned weight for each value.', 'Each is multiplied by its gamma', 'tv-f13'],
        ['Finally', 'A learned bias for each value.', 'Each gets its beta added', 'tv-f13'],
      ], ['1 and 3 trade places'], 'The mean is 2 and the standard deviation 1, so the values become -1 and 1. Then the learned gamma and beta are applied.'),
      flow('What is each step of layer norm good for? Put the steps in order.', [
        ['First', 'Mean and standard deviation.', 'Measure the column', 'tv-f15'],
        ['Then', 'Subtract, then divide.', 'Bring it to average 0 and spread 1', 'tv-f11'],
        ['Next', 'Times gamma.', 'Stretch it by a learned weight', 'tv-f13'],
        ['Finally', 'Plus beta.', 'Shift it by a learned bias', 'tv-f13'],
      ], ['Compare it with the next column'], 'Measure, bring to average 0 and spread 1, then let the learned weight and bias set the scale.'),
    ],
    [
      number('A model\'s columns have 10 channels. One layer norm holds a gamma and a beta for each channel. How many learned numbers is that?', 20, '10 weights (gamma) and 10 biases (beta): 20.', { derive: true, range: [0, 100], tolerance: { kind: 'abs', full: 0, half: 3 } }),
      number('A block has two layer norms, each with a gamma and a beta for each of 100 channels. How many learned numbers is that?', 400, 'Each layer norm holds 100 weights and 100 biases, and two of them hold 400 numbers.', { derive: true, range: [0, 1000], tolerance: { kind: 'abs', full: 0, half: 50 } }),
    ],
  ],
  'check-attend': [
    [
      match('Which vector is each of these?', ['Value', 'Query', 'Key'], [
        ['The question that a column asks', 'Query', 'tv-f19'], ['The label that a column offers', 'Key', 'tv-f19'], ['The content that a column hands over', 'Value', 'tv-f21'],
      ], 'A column asks with its query, is matched on its key, and passes along its value.'),
      match('Which vector does the work in each step of attention?', ['Key', 'Value', 'Query'], [
        ['Comes from the column that is looking', 'Query', 'tv-f19'], ['Belongs to an earlier column, meets that query', 'Key', 'tv-f19'], ['Is added up, weighted by the scores', 'Value', 'tv-f21'],
      ], 'The query is compared with the keys. The scores then weigh the values that are added up.'),
    ],
    [
      tree('Five tokens, t = 0 to t = 4. What does the causal mask let the token at t = 2 do with each position?', 'The token at t = 2', [
        ['Its query meets this key', ['t = 0', 'tv-f19'], ['t = 1', 'tv-f19'], ['t = 2, itself', 'tv-f19']],
        ['Masked: set to minus infinity', ['t = 3', 'tv-f22'], ['t = 4', 'tv-f22']],
      ], 'The query meets the past keys and its own: t = 0 to 2. The keys at t = 3 and 4 are in its future.'),
      tree('Seven tokens, t = 0 to t = 6. What does the causal mask let the token at t = 4 do with each position?', 'The token at t = 4', [
        ['Its query meets this key', ['t = 1', 'tv-f19'], ['t = 3', 'tv-f19'], ['t = 4, itself', 'tv-f19']],
        ['Masked: set to minus infinity', ['t = 5', 'tv-f22'], ['t = 6', 'tv-f22']],
      ], 'The query meets the past keys and its own: t = 0 to 4. The keys at t = 5 and 6 are in its future.'),
    ],
    [
      number('A model splits 64 channels over 8 heads. How long is each head\'s query vector?', 8, 'Each head works on an equal share of the channels: 64 / 8 = 8.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 2 } }),
      number('A model splits 90 channels over 3 heads. How long is each head\'s key vector?', 30, 'Each head works on an equal share of the channels: 90 / 3 = 30.', { derive: true, range: [0, 100], tolerance: { kind: 'abs', full: 0, half: 5 } }),
    ],
    [
      says(true, 'In GPT-3, dozens of attention heads work side by side in every block.', 'GPT-3 runs 96 attention heads inside each block.'),
      says(false, 'GPT-3 has 96 attention heads in all, one for each block.', 'It runs 96 attention heads inside each block.'),
    ],
  ],
  'check-softmax': [
    [
      pick('Subtract 5 from every score in a row, then apply softmax. What happens to the shares?', ['They all get smaller', 'The smallest one becomes 0', '*They stay the same', 'They add up to less than 1'], 'Adding the same constant to every input, here -5, leaves the softmax unchanged.'),
      pick('Why does the code subtract the largest score before it raises e to the scores?', ['*To keep the numbers stable', 'To give the largest score more weight', 'To hide the tokens still to come', 'To put the scores in order'], 'It changes nothing in the shares and keeps the arithmetic from overflowing.'),
    ],
    [
      order('A row holds the scores 2, 1 and 0. What does the card\'s softmax do, in order?', ['Find the largest score: 2', 'Add up e to the 0, e to the -1 and e to the -2', 'Divide each of those three by the sum'], 'It finds the max, sums e to the power of each score minus the max, then divides each one by the sum.'),
      order('What does the card\'s softmax know first, second and last?', ['The row\'s maximum', 'The sum of the shifted exponentials', 'Every score\'s share'], 'The maximum is needed to shift the scores, and the sum is needed to turn each one into a share.'),
    ],
    [
      number('Positions count from t = 0. The token at t = 5 attends over its row of the attention matrix, up to the diagonal. How many scores does that row\'s softmax share out?', 6, 'Up to the diagonal: t = 0, 1, 2, 3, 4 and 5, so 6 scores.', { derive: true }),
      number('Positions count from t = 0. One row\'s softmax, up to the diagonal, shares out 3 scores. At which t does the row\'s token stand?', 2, 'Three scores are t = 0, 1 and 2, and the diagonal is the token itself: t = 2.', { derive: true }),
    ],
  ],
  'check-mlp': [
    [
      pick('What is a residual connection?', ['A link to the next token\'s column', 'A second copy of the weights', 'A shortcut to the last block', '*A layer\'s output added to its input'], 'The layer\'s output is added element-wise to its input.'),
      pick('What does the residual connection do for a deep stack of blocks?', ['It halves the number of weights', '*It keeps a straight path through them', 'It hides the later tokens', 'It turns the scores into shares'], 'Adding back what came in keeps a path straight through each block, which helps deep networks learn.'),
    ],
    [
      flow('nano-gpt\'s columns hold 48 numbers. What does the MLP do with one column, step by step?', [
        ['First', 'A linear layer with bias, from C to 4 x C.', '48 numbers become 192', 'tv-f31'],
        ['Then', 'GELU, a smooth ReLU.', 'A smooth curve bends each number', 'tv-f32'],
        ['Next', 'A linear layer with bias, back to C.', '192 numbers become 48', 'tv-f31'],
        ['Finally', 'The residual connection.', 'The column that came in is added', 'tv-f30'],
      ], ['The next token is chosen'], 'Widen to 4 x 48 = 192, apply GELU, come back to 48, then add the column that came in.'),
      flow('Which part of the MLP does each job? Put them in order.', [
        ['First', 'Make the column 4 times as long.', 'The first linear layer', 'tv-f31'],
        ['Then', 'Bend every value with a smooth curve.', 'The GELU', 'tv-f32'],
        ['Next', 'Bring the column back to its old length.', 'The second linear layer', 'tv-f31'],
        ['Finally', 'Keep what came in.', 'The residual connection', 'tv-f30'],
      ], ['The causal mask'], 'Linear, GELU, linear, then the residual connection.'),
    ],
    [
      number('nano-gpt: 48 channels, an MLP four times as wide. How many weights do its two MLP matrices in one block hold, without the biases?', 18432, '48 x 192 for the way up and the same for the way down: 2 x 9,216 = 18,432.', { derive: true, range: [100, 10000000] }),
      number('A model has 100 channels and an MLP four times as wide. How many weights do its two MLP matrices in one block hold, without the biases?', 80000, '100 x 400 for the way up and the same for the way down: 2 x 40,000 = 80,000.', { derive: true, range: [100, 10000000] }),
    ],
  ],
  'check-stacking': [
    [
      order('Start with the deepest model this time. How do llm-viz\'s four shapes stack up, from most blocks to fewest?', ['GPT-3', 'GPT-2 (XL)', 'GPT-2 (small)', 'nano-gpt'], '96, 48, 12 and 3 blocks.'),
      order('Imagine these stacks of llm-viz\'s model shapes. Put them in order, from fewest blocks to most.', ['Three nano-gpts on top of each other', 'One GPT-2 (small)', 'One GPT-2 (XL)', 'One GPT-3'], 'Three nano-gpts have 9 blocks, GPT-2 (small) has 12, GPT-2 (XL) 48 and GPT-3 96.'),
    ],
    [
      number('GPT-3\'s MLPs hold about 1.2 billion parameters in each of its 96 blocks. About how many of the model\'s parameters are that?', 115200000000, '96 x 1.2 billion is about 115 billion, about two thirds of GPT-3\'s 175 billion.', { derive: true }),
      number('Spread all of GPT-3\'s parameters evenly over its 96 blocks. About how many would each block get?', 1822916667, '175 billion divided by 96 is about 1.8 billion.', { derive: true }),
    ],
    [
      tree('Which layers might learn each of these? (A tendency, not a rule.)', 'A deep stack of blocks', [
        ['Earlier layers might learn', ['"She runs" is right, "she run" is not', 'tv-f37'], ['"Salt" often comes with "pepper"', 'tv-f37']],
        ['Later layers might capture', ['How the parts of a long argument connect', 'tv-f37'], ['Which meaning of "bank" this text needs', 'tv-f37']],
      ], 'Grammar and simple word associations tend to come early, discourse structure and context-dependent meaning later.'),
      tree('Four things a model picks up. Where in the stack might each one be found? (A tendency, not a rule.)', 'A deep stack of blocks', [
        ['Earlier layers might learn', ['In English, "the" comes before its noun', 'tv-f37'], ['"Bread" often goes with "butter"', 'tv-f37']],
        ['Later layers might capture', ['A story has moved on to its ending', 'tv-f37'], ['Here, "light" means "not heavy"', 'tv-f37']],
      ], 'Syntax and simple word associations tend to come early, discourse structure and context-dependent meaning later.'),
    ],
    [
      says(true, 'That later layers learn higher-level abstractions is a general idea, not an exact map.', 'It is hard to say exactly what each layer does. Only tendencies are known.'),
      says(false, 'Each layer of a deep model has one job, and people can read off exactly which.', 'It is hard to say exactly what each layer does.'),
    ],
  ],
  'check-output': [
    [
      pick('You want the token that follows "the cat sat". Which token\'s column gives the probabilities?', ['The column of "the"', 'The column of "cat"', '*The column of "sat"', 'All three columns together'], 'The last column\'s probabilities choose the next token, and "sat" is last.'),
      pick('Ten tokens go in, and each column gets its own probabilities. How many columns choose the next token?', ['*Only one, the last', 'All ten', 'Two, the first and the last', 'None of them'], 'To step through time, the model uses the last column\'s probabilities.'),
    ],
    [
      flow('How does the shape of the data change on a token\'s trip through the model?', [
        ['First', 'Token embedding plus position embedding.', 'An index becomes C numbers', 'tv-f4'],
        ['Then', 'One block after another.', 'C numbers stay C numbers', 'tv-f35'],
        ['Next', 'Layer norm, then a linear layer without a bias.', 'C numbers become a score per token', 'tv-f40'],
        ['Finally', 'Softmax.', 'The scores become shares of 1', 'tv-f41'],
      ], ['The vocabulary gets a new word'], 'Embedding gives C numbers, the blocks keep that length, the linear layer gives one score per vocabulary token, and softmax makes probabilities.'),
      flow('What does the model do at each station of a token\'s trip?', [
        ['First', 'The input embedding.', 'Add two learned columns', 'tv-f4'],
        ['Then', 'The transformer blocks.', 'Attention and MLP, again and again', 'tv-f35'],
        ['Next', 'The logits.', 'Normalize, then score every token', 'tv-f40'],
        ['Finally', 'The probabilities.', 'Softmax over the scores', 'tv-f41'],
      ], ['Learn new weights'], 'Embeddings first, then all the blocks, then a layer norm and the scores, then softmax.'),
    ],
    [
      number('Logits 1 and 0. At temperature 1 the first token\'s share is about 73%. Divide by temperature 2 first: what is its share now?', 62, 'The logits become 0.5 and 0. e to the 0.5 is about 1.65, and 1.65 over (1.65 + 1) is about 62%.', { derive: true }),
      number('Logits 1 and 0. At temperature 1 the first token\'s share is about 73%. Divide by temperature 0.5 first: what is its share now?', 88, 'The logits become 2 and 0. e to the 2 is about 7.39, and 7.39 over (7.39 + 1) is about 88%: a lower temperature concentrates the shares.', { derive: true }),
    ],
    [
      says(true, 'The visualization\'s own model always keeps the token with the highest probability.', 'It does not sample. It keeps the likeliest token and copies it back to the input.'),
      says(false, 'Give the visualization\'s own model the same input twice, and it may well pick another token by chance.', 'It does not sample: it always keeps the token with the highest probability.'),
    ],
  ],
})
