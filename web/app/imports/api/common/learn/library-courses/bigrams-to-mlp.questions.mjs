// The second and third questions of Bigrams to MLP's badge checks (other-questions.mjs has the rules).
import { flow, match, number, order, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-one-name-per-line': [
    [
      pick('A file for makemore has 100 lines. How many training examples is that?', ['One, the whole file', '26, one for each letter', '*100, one for each line', 'One for each character'], 'makemore takes one text file where each line is one training example.'),
      pick('You want makemore to invent street names. What do you give it?', ['*A file with one street name on each line', 'One long line with all the names', 'A map of the city', 'Rules for what makes a good name'], 'Each line is one example, and the model learns to make more things like them.'),
    ],
    [
      number('A file of words uses 30 different characters. With the special 0 token, how big is the vocabulary?', 31, 'The vocabulary is the number of characters plus 1: 30 + 1 = 31.', { derive: true }),
      number('A makemore model has a vocabulary of 11. How many different characters does its file use?', 10, 'The vocabulary counts the special 0 token as well, so 11 less 1 is 10.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 1 } }),
    ],
    [
      says(false, 'The model chooses one whole name at a time from a list it has stored.', 'It works one character at a time: given the characters so far, it guesses the next one.'),
      says(true, 'To guess the fourth character of a name, the model may use the first three, but not the fifth.', 'It is autoregressive: each character is guessed from the ones before it.'),
    ],
  ],
  'check-bigrams': [
    [
      pick('The name so far is "emm". What does the bigram model use for its next guess?', ['All three letters', 'Only the e', 'How long the name is', '*Only the last m'], 'It only needs one previous character to predict the next.'),
      pick('One name so far is "anna" and another is "mia". How do the bigram model\'s next guesses compare?', ['They differ, since the names differ', '*They are the same: both end in a', 'Only the longer name gets one', 'Only the shorter name gets one'], 'The bigram model only looks at the previous character, and that is an a both times.'),
    ],
    [
      number('With a vocabulary of 10, how many numbers are in the bigram table?', 100, 'n by n: 10 x 10 = 100, one for every pair of previous and next character.', { derive: true, range: [1, 100000] }),
      number('With a vocabulary of 50, how many numbers are in the bigram table?', 2500, 'n by n: 50 x 50 = 2,500, one for every pair of previous and next character.', { derive: true }),
    ],
    [
      tree('A name is being made. Which of these can the bigram model use for its next guess?', 'The bigram model', [
        ['Sees it', ['The letter just before', 'm-f10'], ['The special token at the start', 'm-f5']], ['Cannot see it', ['The first letter of a long name', 'm-f10'], ['How many letters there are already', 'm-f10']],
      ], 'It sees one previous character, and the special 0 token counts as one. All the rest is out of its sight.'),
      tree('Which of these questions can the bigram model answer from what it sees?', 'The bigram model', [
        ['Sees it', ['Was the last character an e?', 'm-f10'], ['Does the name start here (token 0)?', 'm-f5']], ['Cannot see it', ['Was there an x three letters ago?', 'm-f10'], ['Is this name already long?', 'm-f10']],
      ], 'It knows the previous character, which may be the special 0 token, and nothing further back.'),
    ],
  ],
  'check-sampling': [
    [
      pick('The model draws m, i, a and then token 0. What is the new name?', ['mi', '*mia', 'mia0', 'There is none yet'], 'Token 0 is the stop token, and the name is cut where it appears.'),
      pick('Every name would run on and on if the model never drew one certain token. Which one?', ['The letter a', 'The highest number', '*Token 0', 'The first one it drew'], 'Token 0 is the stop token: a sampled name is cut where it appears.'),
    ],
    [
      order('Two logits are 2 and 4, and the temperature is 2. What happens, in order?', ['Read the logits 2 and 4', 'Divide them, which gives 1 and 2', 'Turn those into probabilities', 'Draw a character'], 'Logits at the final step, divided by the temperature, made into probabilities, then one draw.'),
      order('What does the model have in hand at each point of a draw? Put them in order.', ['Raw scores for every character', 'The scores, scaled by the temperature', 'Shares that add up to 1', 'One new character'], 'The raw scores are divided by the temperature, softmax makes them probabilities, and then one character is drawn.'),
    ],
    [
      says(false, 'generate works out all the characters of a name at the same moment.', 'It completes the sequence one step at a time.'),
      says(true, 'The character drawn now is part of the input for the next draw.', 'generate feeds each prediction back into the model.'),
    ],
  ],
  'check-loss': [
    [
      pick('A short name leaves empty places at the end of its row. How do they count in the loss?', ['As wrong guesses', '*Not at all', 'Twice as much', 'As a perfect score'], 'Positions after the end of a name get the target -1, which masks the loss there.'),
      pick('What does a target of -1 tell the loss?', ['The guess was wrong', 'A new name starts here', 'This letter is rare', '*Skip this position'], 'The loss skips the targets marked -1.'),
    ],
    [
      number('A model gives each of 10 characters the same probability. What is its loss (minus the natural log, ln, of 1/10)?', 2.3, 'Minus ln(1/10) is ln 10, about 2.30.', { derive: true }),
      number('A model gives every true next character a probability of 1/2. What is its loss (minus the natural log, ln, of 1/2)?', 0.7, 'Minus ln(1/2) is ln 2, about 0.69.', { derive: true }),
    ],
    [
      says(false, 'Of two models, the one with the higher loss on names is the better one.', 'Lower is better: a good model gives the true next characters high probability.'),
      says(true, 'A model with a loss of 1.92 on names guesses better than one with a loss of 2.5.', 'Lower is better.'),
    ],
  ],
  'check-neural-bigram': [
    [
      pick('The neural bigram model gets the character "a". How does it find its scores for the next one?', ['It averages all the rows', 'It asks for one more character', '*It reads the table\'s row for "a"', 'It counts the names with an a'], 'The whole forward pass is a lookup of the previous character\'s row.'),
      pick('What does gradient descent change in the neural bigram model?', ['*The numbers in its table', 'The names in the file', 'The letters of the alphabet', 'The order of the names'], 'The table is the parameter, and the forward pass only looks up one of its rows.'),
    ],
    [
      match('Which piece of a training step does each line describe?', ['The AdamW step', 'The forward pass', 'The loss'], [
        ['Gives a score for each possible next character', 'The forward pass', 'm-f8'], ['Says in one number how far off that was', 'The loss', 'm-f16'], ['Changes the weights a little', 'The AdamW step', 'm-f22'],
      ], 'The forward pass gives the scores, the loss sums up how wrong they are, and AdamW updates the weights.'),
      match('If a training step could talk: which piece asks each question?', ['The loss', 'The AdamW step', 'The forward pass'], [
        ['"What do I think comes next?"', 'The forward pass', 'm-f8'], ['"How wrong was that?"', 'The loss', 'm-f16'], ['"Which weights do I change, and how?"', 'The AdamW step', 'm-f22'],
      ], 'Guess, measure, change: the forward pass, the loss, and the optimizer\'s step.'),
    ],
    [
      says(false, 'By default, makemore feeds one name into the model in each training step.', 'The default batch size is 32.'),
      says(true, 'By default, makemore trains on batches of 32.', 'The default batch size is 32, with a learning rate of 5e-4.'),
    ],
  ],
  'check-embeddings-mlp': [
    [
      pick('The MLP looks at the last few characters, but the name has only just begun. What stands in the empty places?', ['The letter a', 'The end of the name before', 'Nothing: they are skipped', '*A special blank token'], 'The embedding table has one extra row for a blank token, inserted before the start of the input.'),
      pick('An MLP has a vocabulary of 50 characters. How many rows does its embedding table have?', ['50, one for each character', '*51, with one for the blank token', '64, one for each channel', '2,500, one for each pair'], 'There is one row for each entry of the vocabulary, and one extra for the blank token.', { derive: true }),
    ],
    [
      number('An MLP has a vocabulary of 10, block_size = 3, n_embd = 4 and n_embd2 = 5. How many parameters does it hold?', 169, 'Embeddings 11 x 4 = 44; hidden layer 3 x 4 x 5 + 5 = 65; output 5 x 10 + 10 = 60. Total 169.', { derive: true, range: [10, 100000] }),
      number('An MLP has a vocabulary of 20, block_size = 2, n_embd = 10 and n_embd2 = 10. How many parameters does it hold?', 640, 'Embeddings 21 x 10 = 210; hidden layer 2 x 10 x 10 + 10 = 210; output 10 x 20 + 20 = 220. Total 640.', { derive: true, range: [10, 100000] }),
    ],
    [
      flow('The MLP looks at 3 characters, and each vector holds 4 numbers. What does one prediction look like, step by step?', [
        ['First', 'Look up an embedding for each character.', 'Three vectors of 4 numbers', 'm-f25'],
        ['Then', 'Join the vectors end to end.', 'One row of 12 numbers', 'm-f26'],
        ['Next', 'A Linear layer and a tanh.', 'The hidden layer\'s numbers', 'm-f27'],
        ['Finally', 'A Linear layer out to the vocabulary.', 'A score for every character', 'm-f27'],
      ], ['A list of all the names'], 'Three vectors of 4 make one row of 12. The hidden layer works on that row, and the output layer gives the scores.'),
      flow('What does each part of the MLP do for one prediction? Put the parts in order.', [
        ['First', 'The embedding table.', 'Fetch a vector for each character', 'm-f25'],
        ['Then', 'Concatenation.', 'Lay the vectors end to end', 'm-f26'],
        ['Next', 'The hidden layer.', 'A Linear layer, then tanh', 'm-f27'],
        ['Finally', 'The output layer.', 'A Linear layer to the vocabulary', 'm-f27'],
      ], ['Forget all but the last character'], 'Vectors first, joined into one input, then the hidden layer with tanh, then a score for each character.'),
    ],
  ],
  'check-train-and-split': [
    [
      pick('A model does very well on its training names and badly on held-out names. What has happened?', ['The held-out names were too easy', 'It trained on too many names', '*It learned the names by heart', 'It found new letters'], 'A model can memorize its training names. Held-out names show whether it generalizes.'),
      pick('What must you never do with the test names?', ['*Train on them', 'Score the model on them', 'Count them', 'Keep them apart from the rest'], 'The model is scored on names it has never trained on. Otherwise the score only shows what it remembers.'),
    ],
    [
      number('A file has 6,000 names. How many go to makemore\'s test set?', 600, '10% of 6,000 is 600, which is under the limit of 1,000.', { derive: true, tolerance: { kind: 'abs', full: 0, half: 100 } }),
      number('A file has 50,000 names. How many are left for training, once makemore\'s test set is taken out?', 49000, '10% would be 5,000, but the test set takes at most 1,000. So 49,000 are left.', { derive: true, range: [0, 100000], tolerance: { kind: 'abs', full: 0, half: 3000 } }),
    ],
    [
      place('makemore follows three papers. In which year did each one come out?', [
        ['The paper behind its MLP', 2003, 'm-f24'], ['The paper behind its RNN', 2010, 'm-f31'], ['The paper behind its Transformer', 2017, 'm-f33'],
      ], 'Bengio et al. in 2003, Mikolov et al. in 2010, and Vaswani et al. in 2017.'),
      place('Whose paper came when?', [
        ['Bengio and colleagues', 2003, 'm-f24'], ['Mikolov and colleagues', 2010, 'm-f31'], ['Vaswani and colleagues', 2017, 'm-f33'],
      ], 'The MLP in 2003, the RNN in 2010 and the Transformer in 2017.'),
    ],
  ],
})
