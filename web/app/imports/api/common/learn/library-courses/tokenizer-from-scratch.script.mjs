// The guided script of "Build a tokenizer from scratch" (course v2, camera 2; imports/api/common/learn/course-script.mjs
// has the schema): a section per lesson, each with its lecture segment (the official player, from the chapter's start),
// its exhibit (a code card of minbpe's own lines, the lines the lesson is about lit: the place the camera pushes into,
// or the papers for the last lesson), the learner's own predictions and estimates, and the lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: estimates on a number line
// for the byte and token counts (a log line for vocabulary sizes), predictions before the code that answers them, a
// ranking of where tokens trip a model up, spectrums for where the learner stands. Every graded truth names its fact
// (tokenizer-from-scratch.mjs); every fact names its page. Quotes are 15 words or fewer, verbatim, each named. Art is
// the app's own kit; no logo.
import { estimate, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { AUTHOR, MIT_LICENSE_URL, MIT_NOTICE, NOT_ENDORSED, segment } from './ai-code.mjs'
import { ATTENTION_PAPER, LM_EXCERPTS, LM_LECTURES, LM_VERIFIED, MINBPE_BASE, MINBPE_BASIC, MINBPE_COPYRIGHT, MINBPE_README, MINBPE_REGEX, MINBPE_REPO, SUBWORD_PAPER, TIKTOKEN_README } from './lm-code.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-text-to-tokens', 'q-predict-roundtrip', 'c-check-text-to-tokens', 'x-bytes', 'q-hangul-bytes', 'c-check-bytes', 'x-pair-counts'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-text-to-tokens': ['t-f1', 't-f2', 't-f3'],
  'x-bytes': ['t-f5', 't-f7', 't-f8'],
  'x-pair-counts': ['t-f10', 't-f11', 't-f12'],
  'x-training': ['t-f15', 't-f16', 't-f17', 't-f18', 't-f36'],
  'x-encode-decode': ['t-f20', 't-f21', 't-f22', 't-f23'],
  'x-split-and-special': ['t-f24', 't-f27', 't-f28', 't-f29'],
  'x-why-tokens-matter': ['t-f30', 't-f31', 't-f33', 't-f34', 't-f35'],
})

// One phosphor color per lesson on near-black grounds: the deep AI track's palettes, each already checked by the
// course-page contrast test (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Build a tokenizer from scratch', span: 'Seven lessons', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
  { id: 'tokens', title: 'Text in, integers out', span: 'Lesson 1', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'bytes', title: 'Bytes first', span: 'Lesson 2', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'merge', title: 'Count and merge', span: 'Lesson 3', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'train', title: 'Merge, mint, repeat', span: 'Lesson 4', palette: { bg: '#1d1406', bg2: '#3a2a0e', ink: '#fff6e6', accent: '#ffc94d', accent2: '#7cc7ff', muted: '#dcc9a6' } },
  { id: 'codec', title: 'Encode and decode', span: 'Lesson 5', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'split', title: 'Split first, and special tokens', span: 'Lesson 6', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'quirks', title: 'Why tokens matter', span: 'Lesson 7', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
]

const code = (id, title, url, check) => ({ id, type: 'code', title, org: AUTHOR, date: '2024', venue: 'GitHub', url, verifiedAt: LM_VERIFIED, check })
// the check phrase of a paper is its title, as the other courses check the same abstract pages
const paper = (id, title, authors, date, url, check) => ({ id, type: 'paper', title, authors, date, venue: 'arXiv', url, verifiedAt: LM_VERIFIED, check })
const A = {
  base: code('mb-base', 'minbpe: minbpe/base.py', MINBPE_BASE, 'def get_stats(ids, counts=None):'),
  basic: code('mb-basic', 'minbpe: minbpe/basic.py', MINBPE_BASIC, 'class BasicTokenizer(Tokenizer):'),
  regex: code('mb-regex', 'minbpe: minbpe/regex.py', MINBPE_REGEX, 'class RegexTokenizer(Tokenizer):'),
  readme: { id: 'mb-readme', type: 'page', title: 'minbpe README', org: AUTHOR, date: '2024', venue: 'GitHub', url: MINBPE_README, verifiedAt: LM_VERIFIED, check: 'Minimal, clean code for the (byte-level) Byte Pair Encoding (BPE) algorithm' },
  tiktoken: { id: 'tiktoken-readme', type: 'page', title: 'tiktoken README: What is BPE anyway?', org: 'OpenAI', date: '2025', venue: 'GitHub', url: TIKTOKEN_README, verifiedAt: LM_VERIFIED, check: 'What is BPE anyway?' },
  subword: paper('subword', 'Neural Machine Translation of Rare Words with Subword Units', 'Sennrich, Haddow and Birch', '2015-08', SUBWORD_PAPER, 'Neural Machine Translation of Rare Words with Subword Units'),
  attention: paper('attention', 'Attention Is All You Need', 'Vaswani, Shazeer, Parmar et al.', '2017-06', ATTENTION_PAPER, 'Attention Is All You Need'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const L = LM_LECTURES.tokenizer
// a lecture segment, verified the day this course read it
const watch = (...args) => { const v = segment(...args); return { ...v, media: { ...v.media, verifiedAt: LM_VERIFIED } } }

/** The script, given the course's path steps (lessons with their facts, checks). */
export function tokenizerScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`tokenizer script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    tokens: exhibit('text-to-tokens', 'tokens', lesson('text-to-tokens').title, '0:05:50', 'learning', 'Books under a lamp: text, about to become numbers.', [A.base, A.readme], {
      ...notes('text-to-tokens'),
      code: { ...LM_EXCERPTS.tkBase, caption: 'The base class: merges, a split pattern, special tokens and a vocabulary, and the three jobs every tokenizer does: train, encode, decode.' },
      beforeAfter: { before: 'hello world', after: 'a short list of integers' },
    }),
    bytes: exhibit('bytes', 'bytes', lesson('bytes').title, '0:14:56', 'data-cloud', 'Linked points: every character, a few bytes.', [A.base, A.readme], {
      ...notes('bytes'),
      code: { ...LM_EXCERPTS.tkVocab, caption: 'The vocabulary starts as the 256 single bytes. Each merge adds one token whose bytes are its two parts joined; special tokens come last.' },
      beforeAfter: { before: 'é', after: '[195, 169]: two bytes' },
      // the four-byte case, shown before the check asks it (2026-12-10 replay: 😉 first appeared in the question)
      keyFacts: ['😉 is [240, 159, 152, 137] in UTF-8: four bytes.'],
      buildsOn: [{ id: 'x-text-to-tokens', label: 'Text to integers' }],
    }),
    pairs: exhibit('pair-counts', 'merge', lesson('pair-counts').title, '0:23:50', 'team-meeting', 'A table of people, paired off: the pair seen most gets a name.', [A.base, A.subword], {
      ...notes('pair-counts'),
      code: { ...LM_EXCERPTS.tkStats, caption: 'get_stats walks the list once, counting each pair of neighbors. The pair with the highest count is the next merge.' },
      beforeAfter: { before: '[1, 2, 3, 1, 2]', after: '[4, 3, 4] after merging (1, 2) as 4' },
      buildsOn: [{ id: 'x-bytes', label: 'Bytes come first' }],
    }),
    train: exhibit('training', 'train', lesson('training').title, '0:34:58', 'city-skyline', 'A skyline: each merge builds on the ones below it.', [A.basic, A.readme], {
      ...notes('training'),
      code: { ...LM_EXCERPTS.tkTrain, caption: 'The training loop: count the pairs, take the most common, mint id 256 + i, replace it everywhere, and record the merge and the new token\'s bytes.' },
      beforeAfter: { before: 'aaabdaaabac', after: '[258, 100, 258, 97, 99]' },
      buildsOn: [{ id: 'x-pair-counts', label: 'One merge step' }],
    }),
    codec: exhibit('encode-decode', 'codec', lesson('encode-decode').title, '0:42:47', 'road-ahead', 'A road both ways: text to tokens and back.', [A.basic, A.tiktoken], {
      ...notes('encode-decode'),
      code: { ...LM_EXCERPTS.tkEncode, caption: 'Encode replays the learned merges on new text: always the pair learned first, until no pair left has a merge.' },
      quote: { text: 'each token corresponds to about 4 bytes', by: 'tiktoken README (OpenAI)', source: TIKTOKEN_README, check: 'each token corresponds to about 4 bytes', verifiedAt: LM_VERIFIED },
      buildsOn: [{ id: 'x-training', label: 'The merges, in order' }],
      // why decode replaces bad bytes, which the guess after this room asks
      keyFacts: ['Merges work on bytes, not characters, so a token can end halfway through a multi-byte character.'],
    }),
    split: exhibit('split-and-special', 'split', lesson('split-and-special').title, '0:57:36', 'civic-building', 'A building with marked doors: each chunk keeps to its own room.', [A.regex, A.readme], {
      ...notes('split-and-special'),
      code: { ...LM_EXCERPTS.tkSpecial, caption: 'Special tokens only when allowed: "all", "none", a chosen set, or the default, which refuses text that holds one. Anything else is the footgun.' },
      beforeAfter: { before: 'hello123!!!?', after: 'hello | 123 | !!!? before any merge' },
      buildsOn: [{ id: 'x-encode-decode', label: 'Encode, now per chunk' }],
    }),
    quirks: exhibit('why-tokens-matter', 'quirks', lesson('why-tokens-matter').title, '1:51:41', 'growth-summit', 'A path to a summit: from bytes to the quirks of a real model.', [A.subword, A.attention, A.tiktoken], {
      quote: { text: 'open-vocabulary translation by encoding rare and unknown words as sequences of subword units', by: 'Sennrich, Haddow and Birch, Neural Machine Translation of Rare Words with Subword Units', source: SUBWORD_PAPER, check: 'open-vocabulary translation by encoding rare and unknown words as sequences of subword units', verifiedAt: LM_VERIFIED },
      ...notes('why-tokens-matter'),
      beforeAfter: { before: 'encoding', after: 'encod + ing' },
      buildsOn: [{ id: 'x-split-and-special', label: 'The GPT-4 split' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'text-to-tokens', 'A Slatebox course', 'Build a tokenizer from scratch', { scene: 'token-tiles', alt: 'A line of text cut into colored chips, each one a token with its number.' },
      'Seven lessons, from text to bytes to merges to the GPT-4 tokenizer, on minbpe\'s own code: a few short files, read line by line.'),
    spectrum('q-start-confidence', 'text-to-tokens', 'opening', 'Before we start: how well could you explain what a token is, and where it comes from?', ['Not at all', 'Line by line'], { title: 'How sure are you?' }),
    // ---- lesson 1
    chapter('ch-tokens', 'tokens', 'text-to-tokens', 'Lesson 1', 'Text in, integers out', { scene: 'learning', alt: 'Books under a lamp.' }),
    X.tokens,
    predict('q-predict-roundtrip', 'text-to-tokens', 'tokens', 'You encode a paragraph into tokens, then decode the tokens. What comes back?',
      ['Exactly the same text', 'The text, minus punctuation', 'A summary of the text', 'Lowercase text'],
      'Exactly the same text',
      'Byte pair encoding is reversible and lossless: decode gives back the very text you encoded.',
      't-f3', [A.tiktoken.url]),
    watch('text-to-tokens', 'tokens', L(350, 896), 'Go deeper, watch: tokenization by example', 'Tokenization in a web page that colors each token, and the odd places it splits.'),
    eraCheck('tokens', 'check-text-to-tokens', 'Check: text in, integers out'),
    // ---- lesson 2
    chapter('ch-bytes', 'bytes', 'bytes', 'Lesson 2', 'Bytes first: UTF-8', { scene: 'data-cloud', alt: 'Linked points.' }),
    X.bytes,
    estimate('q-hangul-bytes', 'bytes', 'bytes', 'The Korean greeting 안녕하세요 is 5 characters. How many bytes is it in UTF-8?', {
      range: [0, 30], unit: 'number', format: 'plain', answer: 15, tolerance: { kind: 'abs', full: 0, half: 5 },
      reveal: '15 bytes. In UTF-8, each character is encoded as a sequence of 1 to 4 bytes, and each of these characters takes 3. A byte-level tokenizer starts from all 15.', factId: 't-f5', title: 'Estimate it', derive: true,
    }),
    watch('bytes', 'bytes', L(896, 1367), 'Go deeper, watch: Unicode and its byte encodings', 'Strings in Python, Unicode code points, and the byte encodings: ASCII, UTF-8, UTF-16, UTF-32.'),
    eraCheck('bytes', 'check-bytes', 'Check: bytes first'),
    // ---- lesson 3
    chapter('ch-pairs', 'merge', 'pair-counts', 'Lesson 3', 'Count the pairs, merge the most common', { scene: 'team-meeting', alt: 'A table of people.' }),
    X.pairs,
    predict('q-predict-first-merge', 'pair-counts', 'merge', 'In "aaabdaaabac", which pair of neighbors appears most often, so becomes the first merge?',
      ['a then a', 'a then b', 'b then a', 'a then c'],
      'a then a',
      'a, a appears 4 times (aaa twice gives two pairs each), a, b twice, the rest once: training takes the highest count.',
      't-f12', [A.base.url]),
    watch('pair-counts', 'merge', L(1430, 2098), 'Go deeper, watch: the BPE algorithm, counting and merging', 'A walk through byte pair encoding, then counting consecutive pairs and merging the most common one.'),
    eraCheck('merge', 'check-pairs', 'Check: count and merge'),
    // ---- lesson 4
    chapter('ch-train', 'train', 'training', 'Lesson 4', 'Train: merge, mint, repeat', { scene: 'city-skyline', alt: 'A skyline.' }),
    X.train,
    estimate('q-gpt4-merges', 'training', 'train', 'A vocabulary of about 100K reproduces GPT-4\'s tokenizer. About how many of those tokens are merges?', {
      scale: 'log', range: [1e2, 1e6], unit: 'number', format: 'count', answer: 99744, tolerance: { kind: 'ratio', full: 0.1, half: 0.5 },
      reveal: 'All but the first 256: 100,000 - 256 = 99,744 merges, each found by one pass of the loop.', factId: 't-f36', title: 'Estimate it', needs: ['t-f15'], derive: true,
    }),
    watch('training', 'train', L(2098, 2360), 'Go deeper, watch: the training loop and the compression ratio', 'Adding the loop that keeps merging, and how much shorter the token list gets.'),
    eraCheck('train', 'check-training', 'Check: train'),
    // ---- lesson 5
    chapter('ch-codec', 'codec', 'encode-decode', 'Lesson 5', 'Encode and decode', { scene: 'road-ahead', alt: 'A road ahead.' }),
    X.codec,
    predict('q-predict-replace', 'encode-decode', 'codec', 'Decode reads the joined bytes with errors="replace". Why might a list of tokens not be valid UTF-8?',
      ['A token can hold part of a character', 'Tokens are always valid UTF-8', 'Merges remove bytes', 'Special tokens are not bytes'],
      'A token can hold part of a character',
      'Merges work on bytes, not characters, so a token can end halfway through a multi-byte character. Replacing bad bytes keeps decode from failing.',
      't-f20', [A.basic.url]),
    watch('encode-decode', 'codec', L(2567, 3456), 'Go deeper, watch: decoding tokens, then encoding strings', 'Decoding tokens back to a string, then encoding a string into tokens with the learned merges.'),
    eraCheck('codec', 'check-encode-decode', 'Check: encode and decode'),
    // ---- lesson 6
    chapter('ch-split', 'split', 'split-and-special', 'Lesson 6', 'Split first, and special tokens', { scene: 'civic-building', alt: 'A building with marked doors.' }),
    X.split,
    estimate('q-gpt4-count', 'split-and-special', 'split', 'GPT-4\'s tokenizer reads "hello123!!!? (안녕하세요!) 😉": 23 characters. How many tokens does it make?', {
      range: [0, 40], unit: 'number', format: 'plain', answer: 12, tolerance: { kind: 'abs', full: 0, half: 4 },
      reveal: '12 tokens, minbpe\'s and tiktoken\'s alike: whole words and digit runs merge well; the Korean and the emoji take several tokens each.', factId: 't-f27', title: 'Estimate it',
    }),
    watch('split-and-special', 'split', L(3456, 4298), 'Go deeper, watch: regex patterns that force splits', 'The GPT-2 regex that splits text by category before any merge, tried on examples.'),
    eraCheck('split', 'check-split-and-special', 'Check: split first, and special tokens'),
    // ---- lesson 7
    chapter('ch-quirks', 'quirks', 'why-tokens-matter', 'Lesson 7', 'Why tokens explain odd behavior', { scene: 'growth-summit', alt: 'A path to a summit.' }),
    rank('q-rank-trips', 'why-tokens-matter', 'quirks', 'In your own work, where would tokenization most likely trip a model up?', ['Counting the letters in a word', 'Arithmetic on long numbers', 'Text in a less common language', 'Plain English prose'], { direction: 'most likely to trip it up first', teaches: 'priority', title: 'Rank it' }),
    X.quirks,
    watch('why-tokens-matter', 'quirks', L(6701, 7820), 'Go deeper, watch: the quirks of LLM tokenization, explained', 'Spelling, arithmetic, other languages and more odd behavior, each traced back to the tokenizer.'),
    eraCheck('quirks', 'check-why-tokens-matter', 'Check: why tokens matter'),
    // ---- closing
    reflect('q-reflect', 'why-tokens-matter', 'quirks', 'Which odd thing you have seen a model do would you now explain with tokens, and how?'),
    spectrum('q-end-confidence', 'why-tokens-matter', 'opening', 'Now: how well could you explain what a token is, and where it comes from?', ['Not at all', 'Line by line'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'why-tokens-matter', 'Where this comes from', 'Built on open code', { scene: 'learning', alt: 'Books under a lamp: open code, read and explained.' },
      `Code adapted from minbpe, ${MINBPE_COPYRIGHT}, MIT License. Lecture by ${AUTHOR}, embedded from YouTube. tiktoken's README and the papers linked, never copied. ${NOT_ENDORSED} Next: Build a GPT from scratch, which reads these tokens.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Build a tokenizer from scratch', body: 'Worked through every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'tokenizer script')
  return {
    v: 1, courseId: 'tokenizer-from-scratch', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: `Code adapted from minbpe (${MINBPE_REPO}), ${MINBPE_COPYRIGHT}. ${MIT_NOTICE} Changes: excerpted and annotated on the slate; no line altered.`, who: AUTHOR, license: 'MIT', url: MIT_LICENSE_URL },
      { what: `Lecture by ${AUTHOR}, embedded with YouTube's own player and never copied. ${NOT_ENDORSED}`, who: AUTHOR, license: 'YouTube Terms of Service (embed only)', url: 'https://www.youtube.com/t/terms' },
      { what: 'Facts and one short quote from the tiktoken README (OpenAI, MIT), linked, never copied beyond the quote.', who: 'OpenAI', license: 'Cited, not copied', url: TIKTOKEN_README },
      { what: 'Papers cited and linked on arXiv: Neural Machine Translation of Rare Words with Subword Units; Attention Is All You Need. Short quotes only.', who: 'Their authors', license: 'Cited, not copied', url: SUBWORD_PAPER },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
