// The second and third questions of Tokenizer from scratch's badge checks (other-questions.mjs has the rules).
import { flow, match, number, order, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-text-to-tokens': [
    [
      pick('To a language model, what is a token?', ['A letter', '*A number', 'A whole sentence', 'A picture of a word'], 'Models see a sequence of numbers, known as tokens, rather than text.'),
      pick('A person types "good morning". What reaches the language model?', ['The two words as they are', 'Its letters, one by one', 'The sound of the words', '*A list of integers'], 'A tokenizer turns the text into a list of integers, and that list is what the model sees.'),
    ],
    [
      match('Which job of the tokenizer is needed in each case?', ['Encode', 'Train', 'Decode'], [
        ['Your question has to become tokens', 'Encode', 't-f2'], ['The model\'s tokens have to become words', 'Decode', 't-f2'], ['A new tokenizer has no merges yet', 'Train', 't-f2'],
      ], 'Encode goes from text to tokens, decode goes back to text, and training finds the vocabulary and the merges.'),
      match('What goes in, and what comes out? Match each job to its name.', ['Decode', 'Encode', 'Train'], [
        ['Sample text in, a vocabulary out', 'Train', 't-f2'], ['"hi" in, a list of integers out', 'Encode', 't-f2'], ['A list of integers in, "hi" out', 'Decode', 't-f2'],
      ], 'Training builds the vocabulary from text, encode makes tokens from text, and decode makes text from tokens.'),
    ],
    [
      says(false, 'Byte pair encoding drops rare characters, so a little of the text can get lost.', 'Byte pair encoding is lossless: the tokens convert back to the original text.'),
      says(true, 'If you encode a page and decode the tokens again, you get the same page back.', 'Byte pair encoding is reversible and lossless.'),
    ],
  ],
  'check-bytes': [
    [
      pick('What is in the vocabulary of a fresh minbpe tokenizer?', ['The most common words', 'The letters from a to z', '*All the single bytes', 'Nothing at all'], 'The default vocabulary is 256: every byte, with no merges yet.'),
      pick('How many merges does a fresh minbpe tokenizer know, before any training?', ['*None', 'One for each byte', 'One for each letter', 'A few very common ones'], 'A fresh tokenizer has the 256 bytes, no merges and no split pattern.'),
    ],
    [
      number('What is the smallest number of bytes that UTF-8 uses for one character?', 1, 'UTF-8 uses 1 to 4 bytes. An English letter takes 1.'),
      number('A message is just three emoji: 😉😉😉. How many UTF-8 bytes is that?', 12, 'An emoji like 😉 takes 4 bytes, so three take 12.', { derive: true, range: [0, 20], tolerance: { kind: 'abs', full: 0, half: 2 } }),
    ],
    [
      match('How many UTF-8 bytes does each of these take?', ['1 byte', '2 bytes', '3 bytes', '4 bytes'], [
        ['z', '1 byte', 't-f5'], ['ñ', '2 bytes', 't-f5'], ['한', '3 bytes', 't-f5'], ['🙂', '4 bytes', 't-f5'],
      ], 'An English letter takes 1 byte, an accented Latin letter 2, a Korean syllable 3 and an emoji 4.'),
      match('Sort these characters by the number of UTF-8 bytes each one takes.', ['1 byte', '2 bytes', '3 bytes', '4 bytes'], [
        ['ü', '2 bytes', 't-f5'], ['k', '1 byte', 't-f5'], ['🚀', '4 bytes', 't-f5'], ['글', '3 bytes', 't-f5'],
      ], 'An English letter takes 1 byte, an accented Latin letter 2, a Korean syllable 3 and an emoji 4.'),
    ],
  ],
  'check-pairs': [
    [
      pick('In [5, 6, 5, 6, 7], which pair does training merge first?', ['(6, 5), seen once', '*(5, 6), seen twice', '(6, 7), seen once', 'None: every pair ties'], 'Training takes the pair with the highest count, and (5, 6) appears twice.', { derive: true }),
      pick('In [7, 8, 9, 8, 9], which pair does training merge first?', ['(7, 8), seen once', '(9, 8), seen once', '*(8, 9), seen twice', 'None: every pair ties'], 'Training takes the pair with the highest count, and (8, 9) appears twice.', { derive: true }),
    ],
    [
      number('Merge (4, 5) as token 9 in [4, 5, 4, 5, 4, 5, 6]. How long is the list now?', 4, 'All three (4, 5) pairs become 9: [9, 9, 9, 6], four tokens instead of seven.', { derive: true, range: [0, 10] }),
      number('Merge (1, 2) as token 9 in [1, 2, 3, 4, 1, 2, 3]. How long is the list now?', 5, 'Both (1, 2) pairs become 9: [9, 3, 4, 9, 3], five tokens instead of seven.', { derive: true, range: [0, 10] }),
    ],
    [
      order('Training is at [1, 2, 3, 1, 2]. What happens in the next merge step, in order?', ['Count: (1, 2) twice, the other pairs once', 'Choose (1, 2)', 'Make token 4 for it', 'The list becomes [4, 3, 4]'], 'Count the pairs, take the most common one, give it a new token, and replace it everywhere.'),
      order('Which question does each part of a merge step answer? Put them in order.', ['How often does each pair of neighbors appear?', 'Which pair has the highest count?', 'Which new token stands for that pair?', 'Where in the list does the new token go?'], 'Counting comes first, then the choice, then the new token, and last the replacement in the list.'),
    ],
  ],
  'check-training': [
    [
      pick('In "aaabdaaabac" encoded as [258, 100, 258, 97, 99], what is token 97?', ['The letter d', 'The first merge', '*The letter a', 'A space'], 'Ids under 256 are single bytes, and a is byte 97.'),
      pick('Which id does the letter b have, when no merge has swallowed it?', ['2', '*98', '256', '258'], 'A single byte keeps its own value, and b is byte 98.'),
    ],
    [
      number('You train with vocab_size = 512. How many merges does the loop run?', 256, 'num_merges = vocab_size - 256 = 512 - 256 = 256.', { derive: true }),
      number('You want the loop to run 1,000 merges. Which vocab_size do you train with?', 1256, 'The number of merges is the vocabulary size minus 256, so the size is 1,000 + 256 = 1,256.', { derive: true, range: [100, 1000000] }),
    ],
    [
      tree('In [257, 98, 99, 100], which ids are bytes and which are merges?', 'An id', [
        ['A byte (under 256)', ['98', 't-f18'], ['99', 't-f18'], ['100', 't-f18']], ['A merge (256 up)', ['257', 't-f16']],
      ], 'b, c and d are the bytes 98, 99 and 100. Merges start at 256, so 257 is the second one.'),
      tree('In [97, 256, 98, 99], which ids are bytes and which are merges?', 'An id', [
        ['A byte (under 256)', ['97', 't-f18'], ['98', 't-f18'], ['99', 't-f18']], ['A merge (256 up)', ['256', 't-f16']],
      ], 'a, b and c are the bytes 97, 98 and 99. The first merge gets the id 256.'),
    ],
  ],
  'check-encode-decode': [
    [
      pick('Merge 256 and merge 260 both fit somewhere in a new text. Which one does encode apply first?', ['260, the newer one', 'The one that appears more often', '*256, the one learned earlier', 'Both at the same moment'], 'Encode looks for the pair with the lowest merge index: the merge learned first.'),
      pick('In which order does encode replay the learned merges?', ['The longest first', '*The earliest learned first', 'The most common in this text first', 'In a random order'], 'Encode looks for the lowest merge index each time, so it follows the order of training.'),
    ],
    [
      number('An 800-byte English email: about how many tokens is it, at the typical rate?', 200, 'About 4 bytes a token on average: 800 / 4 = 200 tokens.', { derive: true }),
      number('A text comes to 500 tokens. About how many bytes long is it, at the typical rate?', 2000, 'About 4 bytes a token on average: 500 x 4 = 2,000 bytes.', { derive: true }),
    ],
    [
      flow('Someone types a new sentence into a trained tokenizer. What does encode do with it?', [
        ['First', 'Everything starts from the bytes.', 'Write the sentence as bytes', 't-f7'],
        ['Then', 'The lowest merge index wins.', 'Find the earliest learned merge', 't-f21'],
        ['Finally', 'Stop when nothing else can be merged.', 'Apply it, then look again', 't-f22'],
      ], ['Learn a new merge from the sentence'], 'Encode starts from bytes and replays the learned merges, earliest first, until none applies. It learns nothing new.'),
      flow('Which question does encode ask at each point?', [
        ['First', 'Text becomes integers from 0 to 255.', '"Which bytes is this text?"', 't-f7'],
        ['Then', 'It looks for the lowest index.', '"Which merge was learned first?"', 't-f21'],
        ['Finally', 'With no pair left to merge, it is done.', '"Can anything else be merged?"', 't-f22'],
      ], ['"Which word is the most important?"'], 'Bytes first, then the earliest learned merge, again and again, until nothing else can be merged.'),
    ],
  ],
  'check-split-and-special': [
    [
      pick('GPT-4\'s tokenizer first splits "cat," into chunks. Which merge does that prevent?', ['*The t with the comma', 'The c with the a', 'The a with the t', 'None of them'], 'Letters and punctuation are separate chunks, and merges happen only inside a chunk.'),
      pick('What do GPT-2 and GPT-4 do with a text before any merge?', ['Translate it', 'Delete its punctuation', 'Sort its words by length', '*Split it into chunks'], 'They split the text into chunks first, so that no merge crosses from one category into another.'),
    ],
    [
      number('A tokenizer is trained to vocab_size = 1,000, so its ids go from 0 to 999. Which id should the first special token get?', 1000, 'It comes right after the last merge, so it gets exactly the vocabulary size: 1,000.', { derive: true, range: [100, 100000] }),
      number('The last merge of a trained tokenizer has the id 511. Which id should the first special token get?', 512, 'The first special token comes right after the last merge: 512.', { derive: true, range: [100, 100000] }),
    ],
    [
      says(true, 'Text that a stranger typed should not become a special token unless the program allows it on purpose.', 'Parsing special tokens without asking could let someone else\'s text act as one.'),
      says(false, 'It is safe to parse special tokens in every text, because only the program itself can write them.', 'Anyone can type "<|endoftext|>", so text from users could smuggle one in.'),
    ],
  ],
  'check-why-tokens-matter': [
    [
      pick('How does a model often see the word "encoding"?', ['As eight separate letters', '*As the pieces "encod" and "ing"', 'As one picture', 'As its vowels only'], 'Byte pair encoding lets a model see common subwords, and "encoding" is often split this way.'),
      pick('You ask a model to spell a word backwards, and it slips. What hides the letters from it?', ['They were deleted in training', 'They are sorted by the alphabet', '*They are inside larger tokens', 'They are all the same number'], 'Common subwords become single tokens, and the letters inside a token are not separate inputs.'),
    ],
    [
      place('In which year does each of these fall?', [
        ['The paper on subword units for rare words', 2015, 't-f33'], ['The paper that introduced the Transformer', 2017, 't-f34'], ['The date on minbpe\'s MIT license', 2024, 't-f35'],
      ], 'August 2015 for subword units, June 2017 for Attention Is All You Need, and 2024 for minbpe\'s license.'),
      place('From the idea to this course\'s code: when was each one dated?', [
        ['Translating rare words with subwords', 2015, 't-f33'], ['The Transformer paper', 2017, 't-f34'], ['minbpe, the code you read here', 2024, 't-f35'],
      ], 'Subword units in 2015, the Transformer in 2017, and minbpe\'s license in 2024.'),
    ],
    [
      tree('GPT-4 splits "cost42?" into chunks first. Which neighbors could a merge join?', 'Two neighbors', [
        ['Same chunk: may merge', ['c, o in cost', 't-f24'], ['4, 2 in 42', 't-f31']], ['Split apart: never', ['t, 4 in cost42', 't-f24'], ['2, ? in 42?', 't-f24']],
      ], 'Letters, a run of up to 3 digits, and punctuation are three separate chunks. Merges stay inside one.'),
      tree('GPT-4 splits "wow7890" into chunks first: "wow", "789" and "0". Which neighbors could a merge join?', 'Two neighbors', [
        ['Same chunk: may merge', ['w, o in wow', 't-f24'], ['7, 8 in 7890', 't-f31']], ['Split apart: never', ['w, 7 in wow7', 't-f24'], ['9, 0 in 7890', 't-f31']],
      ], 'Numbers are taken in runs of up to 3 digits, so 9 and 0 are in different chunks. Letters and digits never share one.'),
    ],
  ],
})
