// A library course for developers comfortable with Python: build a byte-level BPE tokenizer, the stage that turns text
// into the integers a language model reads, on minbpe's own code. Seven lessons from text to bytes to pair counts to
// the training loop, encode and decode, the GPT-4 split pattern and special tokens, and why tokens explain some odd
// model behavior; each with its lecture segment embedded, a code card (most lessons), a prediction or estimate, and a
// knowledge check; then a certificate of completion. Third of the deep AI track's code courses (catalog plan AI-1,
// owner 2026-12-06: double down on AI coursework): after "Build a GPT from scratch", which feeds on these tokens.
//
// Rights: minbpe's minbpe/base.py, basic.py and regex.py are ADAPTED under the MIT License, "Copyright (c) 2024 Andrej"
// (its LICENSE file, read 2026-12-06, copied as written); every code line is copied from the file as published, and the
// full notice travels in the credits and the rights record (catalog-badges.mjs). The lecture is EMBEDDED only
// (lm-code.mjs). tiktoken's README (MIT, OpenAI), RFC 3629 and the arXiv abstract pages are cited for facts, never
// copied beyond quotes of 15 words or fewer. Our own title; the author is credited in the attribution line only.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). The numbers the checks ask for are worked out from the code and the README (and again in
// scripts/learn-catalog-ai-lm.test.mjs): 3 merges on "aaabdaaabac" give [258, 100, 258, 97, 99]; a vocabulary of 32,768
// takes 32,512 merges; 5 Hangul syllables are 15 bytes of UTF-8. Plain words, US spelling.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { tokenizerScript } from './tokenizer-from-scratch.script.mjs'
import { MIT_LICENSE_URL, NOT_ENDORSED } from './ai-code.mjs'
import { ATTENTION_PAPER, MINBPE_BASE, MINBPE_LICENSE, MINBPE_BASIC, MINBPE_COPYRIGHT, MINBPE_README, MINBPE_REGEX, MINBPE_REPO, RFC_3629, SUBWORD_PAPER, TIKTOKEN_README } from './lm-code.mjs'
import { OTHER_QUESTIONS } from './tokenizer-from-scratch.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('text-to-tokens', 'Text in, integers out', [
    'A language model never sees letters. It sees a list of integers, and a tokenizer is the separate program that turns text into that list and back.',
    'A tokenizer does three jobs: learn its vocabulary from some text, encode text into tokens, and decode tokens back into text. Nothing may be lost on the way.',
  ], [
    { id: 't-f1', text: 'Language models see a sequence of numbers, known as tokens, rather than text.', source: TIKTOKEN_README, check: 'instead they see a sequence of numbers (known as tokens)' },
    { id: 't-f2', text: 'A tokenizer has three primary functions: train its vocabulary and merges on some text, encode text to tokens, and decode tokens to text.', source: MINBPE_README, check: 'perform the 3 primary functions of a Tokenizer' },
    { id: 't-f3', text: 'Byte pair encoding is reversible and lossless: the tokens convert back to the original text.', source: TIKTOKEN_README, check: 'reversible and lossless' },
    { id: 't-f4', text: 'minbpe\'s README says all modern LLMs (GPT, Llama and Mistral among them) use this algorithm to train their tokenizers.', source: MINBPE_README, check: 'use this algorithm to train their tokenizers' },
  ]),
  check('check-text-to-tokens', 'Check: text in, integers out', [
    { type: 'single', prompt: 'What does a language model actually read?', choices: ['A sequence of integers (tokens)', 'Letters, one at a time', 'Whole sentences', 'Pixels of the text'], answer: 'A sequence of integers (tokens)', explain: 'Models see a sequence of numbers, known as tokens; the tokenizer makes them.', factId: 't-f1' },
    { type: 'match', prompt: 'Which job of a tokenizer does each describe?', targets: ['Learn the vocabulary and merges', 'Text to tokens', 'Tokens to text'], pairs: [{ item: 'train', target: 'Learn the vocabulary and merges', factId: 't-f2' }, { item: 'encode', target: 'Text to tokens', factId: 't-f2' }, { item: 'decode', target: 'Tokens to text', factId: 't-f2' }], explain: 'The three primary functions: train, encode, decode.', factId: 't-f2' },
    { type: 'truefalse', prompt: 'Decoding a list of tokens gives back exactly the text that was encoded.', answer: true, explain: 'Byte pair encoding is reversible and lossless.', factId: 't-f3' },
  ]),
  lesson('bytes', 'Bytes first: UTF-8', [
    'Text is Unicode, and Unicode has far too many characters for a small table. So the tokenizer starts one level lower: the UTF-8 bytes, each an integer from 0 to 255.',
    'An English letter is one byte, é two, a Korean syllable three, an emoji like 😉 four. Starting from bytes means any text at all can be encoded, even text the tokenizer never trained on.',
  ], [
    { id: 't-f5', text: 'In UTF-8, each character is encoded as a sequence of 1 to 4 bytes (octets).', source: RFC_3629, check: 'encoded using sequences of 1 to 4 octets' },
    { id: 't-f6', text: 'minbpe\'s BPE is "byte-level" because it runs on UTF-8 encoded strings.', source: MINBPE_README, check: 'because it runs on UTF-8 encoded strings' },
    { id: 't-f7', text: 'Training starts from the raw bytes: a list of integers in the range 0 to 255.', source: MINBPE_BASIC, check: 'list of integers in range 0..255' },
    { id: 't-f8', text: 'A fresh tokenizer has a vocabulary of 256 (all bytes), no merges and no split pattern.', source: MINBPE_BASE, check: 'default: vocab size of 256 (all bytes), no merges, no patterns' },
    { id: 't-f9', text: 'The vocabulary is derived from the merges: each merged token\'s bytes are its two parts\' bytes joined.', source: MINBPE_BASE, check: 'vocab is simply and deterministically derived from merges' },
  ]),
  check('check-bytes', 'Check: bytes first', [
    { type: 'single', prompt: 'How many tokens does a fresh minbpe tokenizer know before any training?', choices: ['256, one per byte', '26, one per letter', '0', 'About 100,000'], answer: '256, one per byte', explain: 'The default vocabulary is 256: all bytes, no merges.', factId: 't-f8' },
    estimateQuestion('At most, how many bytes can UTF-8 use for one character?', {
      range: [0, 8], unit: 'number', format: 'plain', answer: 4, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'UTF-8 encodes every character in 1 to 4 bytes.', factId: 't-f5',
    }),
    { type: 'match', prompt: 'How many UTF-8 bytes does each character take?', targets: ['1 byte', '2 bytes', '3 bytes', '4 bytes'], pairs: [{ item: 'a', target: '1 byte', factId: 't-f5' }, { item: 'é', target: '2 bytes', factId: 't-f5' }, { item: '안', target: '3 bytes', factId: 't-f5' }, { item: '😉', target: '4 bytes', factId: 't-f5' }], explain: 'UTF-8 uses 1 to 4 bytes: ASCII letters 1, accented Latin letters 2, Hangul 3, emoji 4.', factId: 't-f5' },
  ]),
  lesson('pair-counts', 'Count the pairs, merge the most common', [
    'Byte pair encoding has one idea. Count every pair of neighboring tokens, take the pair that appears most often, and give it a new token of its own.',
    'Replace every place that pair appears with the new token, and the list gets shorter. Repeat, and common pieces of words become single tokens.',
  ], [
    { id: 't-f10', text: 'get_stats counts consecutive pairs: [1, 2, 3, 1, 2] gives (1, 2) twice, (2, 3) once and (3, 1) once.', source: MINBPE_BASE, check: 'Example: [1, 2, 3, 1, 2] -> {(1, 2): 2, (2, 3): 1, (3, 1): 1}' },
    { id: 't-f11', text: 'merge replaces every occurrence of a pair with the new token: merging (1, 2) as 4 in [1, 2, 3, 1, 2] gives [4, 3, 4].', source: MINBPE_BASE, check: 'Example: ids=[1, 2, 3, 1, 2], pair=(1, 2), idx=4 -> [4, 3, 4]' },
    { id: 't-f12', text: 'Training picks the pair with the highest count.', source: MINBPE_BASIC, check: 'pair = max(stats, key=stats.get)' },
    { id: 't-f13', text: 'Sennrich et al. (2015) is cited as the original reference for using BPE in language processing.', source: MINBPE_README, check: 'is cited as the original reference for the use of BPE in NLP applications' },
    { id: 't-f14', text: 'That paper encodes rare and unknown words as sequences of subword units, for open-vocabulary translation.', source: SUBWORD_PAPER, check: 'open-vocabulary translation by encoding rare and unknown words as sequences of subword units' },
  ]),
  check('check-pairs', 'Check: count and merge', [
    { type: 'single', prompt: 'In [1, 2, 3, 1, 2], which pair does training merge first?', choices: ['(1, 2), seen twice', '(2, 3), seen once', '(3, 1), seen once', 'None: every pair ties'], answer: '(1, 2), seen twice', explain: 'get_stats finds (1, 2) twice; training takes the pair with the highest count.', factId: 't-f10' },
    estimateQuestion('Merge (1, 2) as token 4 in [1, 2, 3, 1, 2]. How long is the list now?', {
      range: [0, 6], unit: 'number', format: 'plain', answer: 3, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Both (1, 2) pairs become 4: [4, 3, 4], three tokens instead of five.', factId: 't-f11',
    }),
    { type: 'order', prompt: 'One merge step, in order:', items: ['Count every pair of neighbors', 'Take the most common pair', 'Mint a new token id for it', 'Replace the pair everywhere with the new id'], explain: 'get_stats counts the pairs, the highest count wins, it gets a new id, then merge replaces it everywhere.', factId: 't-f12' },
  ]),
  lesson('training', 'Train: merge, mint, repeat', [
    'Training is the merge step in a loop. You choose the vocabulary size; everything above the 256 bytes is a merge the loop has to find.',
    'Each merge mints the next id and records two things: the merge itself (for encoding) and the new token\'s bytes (for decoding).',
  ], [
    { id: 't-f15', text: 'The number of merges is the vocabulary size minus 256.', source: MINBPE_BASIC, check: 'num_merges = vocab_size - 256' },
    { id: 't-f16', text: 'Merge number i gets the next free id, 256 + i.', source: MINBPE_BASIC, check: 'idx = 256 + i' },
    { id: 't-f17', text: 'Trained with 3 merges on "aaabdaaabac", minbpe encodes it as [258, 100, 258, 97, 99].', source: MINBPE_README, check: '# [258, 100, 258, 97, 99]' },
    { id: 't-f18', text: 'In bytes, a is 97, b is 98, c is 99 and d is 100.', source: MINBPE_README, check: 'So for us a=97, b=98, c=99, d=100' },
    { id: 't-f36', text: 'Trained on a large dataset to a vocabulary of 100K, the regex tokenizer would, to the author\'s knowledge, reproduce the GPT-4 tokenizer.', source: MINBPE_README, check: 'with a vocabulary size of 100K' },
    { id: 't-f19', text: 'minbpe\'s train.py trains both of its main tokenizers on a Wikipedia article in about 25 seconds on an M1 MacBook.', source: MINBPE_README, check: 'This script runs in about 25 seconds' },
  ]),
  check('check-training', 'Check: train', [
    { type: 'single', prompt: 'In "aaabdaaabac" encoded as [258, 100, 258, 97, 99], what is token 100?', choices: ['The letter d', 'The third merge', 'A space', 'The letter a'], answer: 'The letter d', explain: 'Ids under 256 are single bytes, and d is byte 100.', factId: 't-f18' },
    estimateQuestion('You train with vocab_size = 32,768. How many merges does the loop run?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [1e2, 1e6], unit: 'number', format: 'count', answer: 32512, tolerance: { kind: 'ratio', full: 0.05, half: 0.5 },
      explain: 'num_merges = vocab_size - 256 = 32,768 - 256 = 32,512.', factId: 't-f15',
    }),
    treeQuestion('In [258, 100, 258, 97, 99], which ids are bytes and which are merges?', {
      root: 'An id',
      parents: [
        { id: 'byte', label: 'A byte (under 256)' },
        { id: 'merged', label: 'A merge (256 up)' },
      ],
      cards: [
        { id: 'id-97', label: '97', under: 'byte', factId: 't-f18' },
        { id: 'id-99', label: '99', under: 'byte', factId: 't-f18' },
        { id: 'id-100', label: '100', under: 'byte', factId: 't-f18' },
        { id: 'id-258', label: '258', under: 'merged', factId: 't-f16' },
      ],
      explain: 'Bytes keep their own values (a is 97, c 99, d 100); merges start at 256, so 258 is the third merge.', factId: 't-f17',
    }),
  ]),
  lesson('encode-decode', 'Encode and decode', [
    'Decoding is easy: look up each token\'s bytes, join them, and read the bytes as UTF-8.',
    'Encoding replays the merges on new text in the order they were learned: always the earliest learned merge first, until no pair left has a merge.',
  ], [
    { id: 't-f20', text: 'Decode joins every token\'s bytes and reads them as UTF-8, replacing any invalid bytes.', source: MINBPE_BASIC, check: 'text = text_bytes.decode("utf-8", errors="replace")' },
    { id: 't-f21', text: 'Encode looks for the pair with the lowest merge index: the merge learned first.', source: MINBPE_BASIC, check: 'find the pair with the lowest merge index' },
    { id: 't-f22', text: 'Encoding stops when nothing else can be merged.', source: MINBPE_BASIC, check: 'nothing else can be merged anymore' },
    { id: 't-f23', text: 'In practice, a token corresponds to about 4 bytes of text on average (tiktoken\'s README).', source: TIKTOKEN_README, check: 'each token corresponds to about 4 bytes' },
  ]),
  check('check-encode-decode', 'Check: encode and decode', [
    { type: 'single', prompt: 'When two learned merges could both apply, which does encode do first?', choices: ['The one learned first (lowest index)', 'The most common pair in this text', 'The one on the left', 'The one learned last'], answer: 'The one learned first (lowest index)', explain: 'Encode replays merges in training order: the pair with the lowest merge index.', factId: 't-f21' },
    estimateQuestion('A 4,000-byte English file: about how many tokens, at the typical rate?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      scale: 'log', range: [10, 1e5], unit: 'number', format: 'count', answer: 1000, tolerance: { kind: 'ratio', full: 0.25, half: 1 },
      explain: 'About 4 bytes a token on average: 4,000 / 4 = 1,000 tokens.', factId: 't-f23',
    }),
    slotQuestion('Encoding new text with a trained tokenizer, step by step:', {
      slots: [
        { id: 'bytes', label: 'First', caption: 'Turn the text into its UTF-8 bytes.' },
        { id: 'pick', label: 'Then', caption: 'Find the pair whose merge was learned first.' },
        { id: 'apply', label: 'Then', caption: 'Merge it everywhere; repeat until no pair has a merge.' },
      ],
      pieces: [
        { id: 'p-bytes', label: 'Text to UTF-8 bytes', slot: 'bytes', factId: 't-f7' },
        { id: 'p-pick', label: 'Lowest-index merge', slot: 'pick', factId: 't-f21' },
        { id: 'p-apply', label: 'Merge, repeat', slot: 'apply', factId: 't-f22' },
      ],
      // the decoy is what encode never does (the card shows get_stats listing the new text's pairs, to look up each
      // one's merge index: 2026-12-10 replay)
      decoys: ['Take the most common pair in the new text'],
      explain: 'Encode lists the pairs in the new text only to look up each one\'s merge index; it never picks by count. It replays the learned merges, earliest first, until none applies.', factId: 't-f21',
    }),
  ]),
  lesson('split-and-special', 'Split first, and special tokens', [
    'Left alone, BPE will happily merge a word with the punctuation after it. GPT-2 and GPT-4 first split text into chunks (letters, numbers, punctuation, spaces) and merge only inside a chunk.',
    'Special tokens like <|endoftext|> mark structure, not text. They are added after training, and encode must be told to allow them, or a user\'s text could smuggle one in.',
  ], [
    { id: 't-f24', text: 'Splitting the text by a regex pattern first ensures that no merges will happen across category boundaries.', source: MINBPE_README, check: 'This ensures that no merges will happen across category boundaries' },
    { id: 't-f25', text: 'minbpe\'s RegexTokenizer uses the GPT-4 split pattern unless given another.', source: MINBPE_REGEX, check: 'self.pattern = GPT4_SPLIT_PATTERN if pattern is None else pattern' },
    { id: 't-f26', text: 'GPT4Tokenizer exactly reproduces the tokenization of GPT-4 in the tiktoken library.', source: MINBPE_README, check: 'exactly reproduces the tokenization of GPT-4' },
    { id: 't-f27', text: 'GPT-4\'s tokenizer turns "hello123!!!? (안녕하세요!) 😉" into 12 tokens.', source: MINBPE_README, check: '# [15339, 4513, 12340, 30, 320, 31495, 230, 75265, 243, 92245, 16715, 57037]' },
    { id: 't-f28', text: 'Parsing special tokens without asking is a footgun: it could tokenize attacker-controlled data, such as user prompts, as special tokens.', source: MINBPE_README, check: 'unintentionally tokenizing attacker-controlled data' },
    { id: 't-f29', text: 'Trained to a vocabulary of 32,768, the first special token gets id exactly 32,768, right after the last merge.', source: MINBPE_README, check: 'with an id of exactly 32768' },
  ]),
  check('check-split-and-special', 'Check: split first, and special tokens', [
    { type: 'single', prompt: 'Why split the text with a regex before training?', choices: ['So no merge crosses a category boundary', 'To make training use less memory', 'To remove punctuation', 'To find the special tokens'], answer: 'So no merge crosses a category boundary', explain: 'Splitting by category (letters, numbers, punctuation) ensures no merges happen across those boundaries.', factId: 't-f24' },
    estimateQuestion('Trained to vocab_size = 32,768 (ids 0 to 32,767), what id should the first special token get?', {
      // as tight as a log line allows a keyboard learner (2026-12-10 replay: the band was 10%). Its arrow steps land on
      // 31,000 or 35,000 near the answer, so full marks need about 6%
      scale: 'log', range: [1e3, 1e6], unit: 'number', format: 'count', answer: 32768, tolerance: { kind: 'ratio', full: 0.06, half: 0.3 },
      explain: 'The last merge is 32,767, so the first special token comes right after: exactly 32,768.', factId: 't-f29',
    }),
    { type: 'truefalse', prompt: 'By default, encode should turn any "<|endoftext|>" it finds in a user\'s text into the special token.', answer: false, explain: 'That is the footgun: special tokens must be allowed on purpose, or user text could inject them.', factId: 't-f28' },
  ]),
  lesson('why-tokens-matter', 'Why tokens explain odd behavior', [
    'Much that looks strange in a language model is tokenization: it cannot easily spell or count letters in a word it sees as one token, and long numbers arrive in pieces of up to three digits.',
    'Text the tokenizer saw little of, often other languages, costs more tokens for the same meaning, so it fills the context faster. The vocabulary size you choose trades longer token lists against a bigger model. The 2017 paper Attention Is All You Need introduced the Transformer, the kind of model that reads these tokens.',
  ], [
    { id: 't-f30', text: 'BPE lets a model see common subwords: "encoding" is often split into "encod" and "ing".', source: TIKTOKEN_README, check: 'split "encoding" into tokens like "encod" and "ing"' },
    { id: 't-f31', text: 'The GPT-4 split pattern takes numbers in runs of 1 to 3 digits.', source: MINBPE_REGEX, check: '\\p{L}+|\\p{N}{1,3}|' },
    { id: 't-f32', text: 'minbpe advises choosing the vocabulary size by the size of your dataset.', source: MINBPE_README, check: 'change around the vocabulary size depending on the size of your dataset' },
    { id: 't-f33', text: 'The subword paper ("Neural Machine Translation of Rare Words with Subword Units") was submitted to arXiv on 31 August 2015.', source: SUBWORD_PAPER, check: 'Submitted on 31 Aug 2015' },
    { id: 't-f34', text: '"Attention Is All You Need" was submitted to arXiv on 12 June 2017.', source: ATTENTION_PAPER, check: 'Submitted on 12 Jun 2017' },
    { id: 't-f35', text: 'minbpe\'s MIT license is dated 2024.', source: MINBPE_LICENSE, check: 'Copyright (c) 2024 Andrej' },
  ]),
  check('check-why-tokens-matter', 'Check: why tokens matter', [
    { type: 'single', prompt: 'A model miscounts the letters in a long word. What is the likeliest reason?', choices: ['It sees the word as a few tokens, not letters', 'It cannot count at all', 'The word was never in its training data', 'Its context is too short'], answer: 'It sees the word as a few tokens, not letters', explain: 'Common subwords become single tokens ("encod" + "ing"): the letters inside a token are not separate inputs.', factId: 't-f30' },
    placeQuestion('When did each come out?', {
      unit: 'year', range: [2012, 2026], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'subword', label: 'Subword units (BPE for translation)', at: 2015, factId: 't-f33' },
        { id: 'attention', label: 'Attention Is All You Need', at: 2017, factId: 't-f34' },
        { id: 'minbpe', label: 'minbpe (its license year)', at: 2024, factId: 't-f35' },
      ],
      explain: 'August 2015, June 2017, and minbpe in 2024 (its license year).', factId: 't-f33',
    }),
    treeQuestion('GPT-4 splits "hello123!!!?" into chunks first. Which neighbors could a merge join?', {
      root: 'Two neighbors',
      parents: [
        { id: 'same', label: 'Same chunk: may merge' },
        { id: 'apart', label: 'Split apart: never' },
      ],
      cards: [
        { id: 'he', label: 'h, e in hello', under: 'same', factId: 't-f24' },
        { id: 'o1', label: 'o, 1 in hello1', under: 'apart', factId: 't-f24' },
        { id: 'twelve', label: '1, 2 in 123', under: 'same', factId: 't-f31' },
        { id: 'three-bang', label: '3, ! in 123!', under: 'apart', factId: 't-f24' },
      ],
      explain: 'Letters, digit runs of up to 3 and punctuation are separate chunks: merges happen only inside a chunk.', factId: 't-f24',
    }),
  ]),
]

export const TOKENIZER_FROM_SCRATCH = Object.freeze({
  slug: 'tokenizer-from-scratch',
  title: 'Build a tokenizer from scratch',
  summary: 'A course: text to bytes, counting and merging pairs, the training loop, encode and decode, split patterns and special tokens, and why tokens matter.',
  description: `Seven lessons on byte pair encoding, the tokenizer GPT-style models use, each with a code card from a small real tokenizer (most lessons), its lecture segment embedded, and a knowledge check. About 80 minutes on the slate, plus about 1 hour 20 minutes of optional lecture segments. Pairs well with "Build a GPT from scratch", which reads the tokens this makes. Pass each check to earn a certificate of completion. Code adapted from minbpe (${MINBPE_REPO}), ${MINBPE_COPYRIGHT}, MIT License (${MIT_LICENSE_URL}); the full notice is in the course credits. Changes: excerpted and annotated on the slate; no line altered. Lecture by Andrej Karpathy, embedded from YouTube. ${NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Build a tokenizer from scratch',
    summary: 'Bytes, pair counts, merges, the training loop, encode and decode, the GPT-4 split pattern and special tokens, on minbpe\'s own code. Pass each check to earn the badge.',
    level: 'core',
    minutes: 80,
    completion: { passMark: 80 },
    badge: { name: 'Build a tokenizer from scratch', color: '#7c3aed', criteria: 'Worked through every lesson and code card and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: tokenizerScript(steps),
})
