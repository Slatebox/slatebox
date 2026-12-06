// What the two newer deep AI courses share ("Build a tokenizer from scratch" on minbpe, "Bigrams to an MLP: a name
// generator" on makemore, 2026-12-06): the MIT code they show on code cards, the lectures they embed, and the
// attribution lines. The same rules as ai-code.mjs (the first two deep AI courses), which this file follows:
//
// Rights: code is ADAPTED only from MIT repositories, each card carrying its copyright line exactly as the LICENSE file
// states it (minbpe's reads "Copyright (c) 2024 Andrej", no surname: we copy it as written), and the full MIT notice
// (ai-code.mjs MIT_NOTICE, word for word the same in both files) travels in each course's credits and rights record.
// Every line on a card is copied from the file as published (raw.githubusercontent.com, read 2026-12-06):
// scripts/learn-course-sources.mjs fetches each file again and compares the lines, so no line is ever retyped.
// Changes: excerpted (at most 16 consecutive lines) and annotated on the slate; no line is altered.
// The lectures are EMBEDDED only, through YouTube's own player (playableInEmbed true on each watch page, 2026-12-06),
// starting at the chapter the lesson covers (chapter times copied from each video's official description). Never
// downloaded, clipped, transcribed or screenshotted. minbpe's lecture.md and exercise.md are linked at most.
// Titles are ours: the author is credited in the attribution line only, with "Not affiliated with or endorsed by".
import { AUTHOR } from './ai-code.mjs'

export const LM_VERIFIED = '2026-12-06'
export const MINBPE_COPYRIGHT = 'Copyright (c) 2024 Andrej'
export const MAKEMORE_COPYRIGHT = 'Copyright (c) 2022 Andrej Karpathy'
export const MINBPE_REPO = 'https://github.com/karpathy/minbpe'
export const MAKEMORE_REPO = 'https://github.com/karpathy/makemore'
const RAW = 'https://raw.githubusercontent.com/karpathy/'
export const MINBPE_README = `${RAW}minbpe/master/README.md`
export const MINBPE_LICENSE = `${RAW}minbpe/master/LICENSE`
export const MAKEMORE_LICENSE = `${RAW}makemore/master/LICENSE`
export const MINBPE_BASE = `${RAW}minbpe/master/minbpe/base.py`
export const MINBPE_BASIC = `${RAW}minbpe/master/minbpe/basic.py`
export const MINBPE_REGEX = `${RAW}minbpe/master/minbpe/regex.py`
export const MAKEMORE_README = `${RAW}makemore/master/README.md`
export const MAKEMORE_PY = `${RAW}makemore/master/makemore.py`
export const MAKEMORE_NAMES = `${RAW}makemore/master/names.txt`
/** Other open pages the courses cite for facts (never copied beyond a short quote). */
export const TIKTOKEN_README = 'https://raw.githubusercontent.com/openai/tiktoken/main/README.md'
export const RFC_3629 = 'https://www.rfc-editor.org/rfc/rfc3629.txt'
export const SUBWORD_PAPER = 'https://arxiv.org/abs/1508.07909'
export const ATTENTION_PAPER = 'https://arxiv.org/abs/1706.03762'

/** A code card (course-script.mjs exhibit `code`): the lines exactly as the file has them, from line `from`. */
const code = (file, url, from, lines, highlight, copyright) => Object.freeze({ file, url, from, lines: Object.freeze(lines), highlight: Object.freeze(highlight), copyright, license: 'MIT' })

/** Every code card the two courses draw, by name; a lesson adds its own caption ({ ...LM_EXCERPTS.x, caption }). */
export const LM_EXCERPTS = Object.freeze({
  tkBase: code('minbpe/base.py', MINBPE_BASE, 71, [
    "        self.merges = {} # (int, int) -> int",
    "        self.pattern = \"\" # str",
    "        self.special_tokens = {} # str -> int, e.g. {'<|endoftext|>': 100257}",
    "        self.vocab = self._build_vocab() # int -> bytes",
    "",
    "    def train(self, text, vocab_size, verbose=False):",
    "        # Tokenizer can train a vocabulary of size vocab_size from text",
    "        raise NotImplementedError",
    "",
    "    def encode(self, text):",
    "        # Tokenizer can encode a string into a list of integers",
    "        raise NotImplementedError",
    "",
    "    def decode(self, ids):",
    "        # Tokenizer can decode a list of integers into a string",
    "        raise NotImplementedError",
  ], [76, 80, 84], MINBPE_COPYRIGHT),
  tkVocab: code('minbpe/base.py', MINBPE_BASE, 88, [
    "    def _build_vocab(self):",
    "        # vocab is simply and deterministically derived from merges",
    "        vocab = {idx: bytes([idx]) for idx in range(256)}",
    "        for (p0, p1), idx in self.merges.items():",
    "            vocab[idx] = vocab[p0] + vocab[p1]",
    "        for special, idx in self.special_tokens.items():",
    "            vocab[idx] = special.encode(\"utf-8\")",
    "        return vocab",
  ], [90, 92], MINBPE_COPYRIGHT),
  tkStats: code('minbpe/base.py', MINBPE_BASE, 13, [
    "def get_stats(ids, counts=None):",
    "    \"\"\"",
    "    Given a list of integers, return a dictionary of counts of consecutive pairs",
    "    Example: [1, 2, 3, 1, 2] -> {(1, 2): 2, (2, 3): 1, (3, 1): 1}",
    "    Optionally allows to update an existing dictionary of counts",
    "    \"\"\"",
    "    counts = {} if counts is None else counts",
    "    for pair in zip(ids, ids[1:]): # iterate consecutive elements",
    "        counts[pair] = counts.get(pair, 0) + 1",
    "    return counts",
  ], [20, 21], MINBPE_COPYRIGHT),
  tkTrain: code('minbpe/basic.py', MINBPE_BASIC, 28, [
    "        # iteratively merge the most common pairs to create new tokens",
    "        merges = {} # (int, int) -> int",
    "        vocab = {idx: bytes([idx]) for idx in range(256)} # int -> bytes",
    "        for i in range(num_merges):",
    "            # count up the number of times every consecutive pair appears",
    "            stats = get_stats(ids)",
    "            # find the pair with the highest count",
    "            pair = max(stats, key=stats.get)",
    "            # mint a new token: assign it the next available id",
    "            idx = 256 + i",
    "            # replace all occurrences of pair in ids with idx",
    "            ids = merge(ids, pair, idx)",
    "            # save the merge",
    "            merges[pair] = idx",
    "            vocab[idx] = vocab[pair[0]] + vocab[pair[1]]",
  ], [33, 35, 37, 39, 41], MINBPE_COPYRIGHT),
  tkEncode: code('minbpe/basic.py', MINBPE_BASIC, 57, [
    "    def encode(self, text):",
    "        # given a string text, return the token ids",
    "        text_bytes = text.encode(\"utf-8\") # raw bytes",
    "        ids = list(text_bytes) # list of integers in range 0..255",
    "        while len(ids) >= 2:",
    "            # find the pair with the lowest merge index",
    "            stats = get_stats(ids)",
    "            pair = min(stats, key=lambda p: self.merges.get(p, float(\"inf\")))",
    "            # subtle: if there are no more merges available, the key will",
    "            # result in an inf for every single pair, and the min will be",
    "            # just the first pair in the list, arbitrarily",
    "            # we can detect this terminating case by a membership check",
    "            if pair not in self.merges:",
    "                break # nothing else can be merged anymore",
    "            # otherwise let's merge the best pair (lowest merge index)",
    "            idx = self.merges[pair]",
  ], [64, 69, 70], MINBPE_COPYRIGHT),
  tkSpecial: code('minbpe/regex.py', MINBPE_REGEX, 131, [
    "        # decode the user desire w.r.t. handling of special tokens",
    "        special = None",
    "        if allowed_special == \"all\":",
    "            special = self.special_tokens",
    "        elif allowed_special == \"none\":",
    "            special = {}",
    "        elif allowed_special == \"none_raise\":",
    "            special = {}",
    "            assert all(token not in text for token in self.special_tokens)",
    "        elif isinstance(allowed_special, set):",
    "            special = {k: v for k, v in self.special_tokens.items() if k in allowed_special}",
    "        else:",
    "            raise ValueError(f\"allowed_special={allowed_special} not understood\")",
    "        if not special:",
    "            # shortcut: if no special tokens, just use the ordinary encoding",
    "            return self.encode_ordinary(text)",
  ], [133, 137, 139, 144, 146], MINBPE_COPYRIGHT),
  mmData: code('makemore.py', MAKEMORE_PY, 547, [
    "    # preprocessing of the input text file",
    "    with open(input_file, 'r') as f:",
    "        data = f.read()",
    "    words = data.splitlines()",
    "    words = [w.strip() for w in words] # get rid of any leading or trailing white space",
    "    words = [w for w in words if w] # get rid of any empty strings",
    "    chars = sorted(list(set(''.join(words)))) # all the possible characters",
    "    max_word_length = max(len(w) for w in words)",
    "    print(f\"number of examples in the dataset: {len(words)}\")",
    "    print(f\"max word length: {max_word_length}\")",
    "    print(f\"number of unique characters in the vocabulary: {len(chars)}\")",
    "    print(\"vocabulary:\")",
    "    print(''.join(chars))",
  ], [550, 553, 554], MAKEMORE_COPYRIGHT),
  mmBigram: code('makemore.py', MAKEMORE_PY, 399, [
    "class Bigram(nn.Module):",
    "    \"\"\"",
    "    Bigram Language Model 'neural net', simply a lookup table of logits for the",
    "    next character given a previous character.",
    "    \"\"\"",
    "",
    "    def __init__(self, config):",
    "        super().__init__()",
    "        n = config.vocab_size",
    "        self.logits = nn.Parameter(torch.zeros((n, n)))",
    "",
    "    def get_block_size(self):",
    "        return 1 # this model only needs one previous character to predict the next",
  ], [408, 411], MAKEMORE_COPYRIGHT),
  mmSample: code('makemore.py', MAKEMORE_PY, 440, [
    "        logits, _ = model(idx_cond)",
    "        # pluck the logits at the final step and scale by desired temperature",
    "        logits = logits[:, -1, :] / temperature",
    "        # optionally crop the logits to only the top k options",
    "        if top_k is not None:",
    "            v, _ = torch.topk(logits, top_k)",
    "            logits[logits < v[:, [-1]]] = -float('Inf')",
    "        # apply softmax to convert logits to (normalized) probabilities",
    "        probs = F.softmax(logits, dim=-1)",
    "        # either sample from the distribution or take the most likely element",
    "        if do_sample:",
    "            idx_next = torch.multinomial(probs, num_samples=1)",
    "        else:",
    "            _, idx_next = torch.topk(probs, k=1, dim=-1)",
    "        # append sampled index to the running sequence and continue",
    "        idx = torch.cat((idx, idx_next), dim=1)",
  ], [442, 446, 448, 451], MAKEMORE_COPYRIGHT),
  mmItem: code('makemore.py', MAKEMORE_PY, 535, [
    "    def __getitem__(self, idx):",
    "        word = self.words[idx]",
    "        ix = self.encode(word)",
    "        x = torch.zeros(self.max_word_length + 1, dtype=torch.long)",
    "        y = torch.zeros(self.max_word_length + 1, dtype=torch.long)",
    "        x[1:1+len(ix)] = ix",
    "        y[:len(ix)] = ix",
    "        y[len(ix)+1:] = -1 # index -1 will mask the loss at the inactive locations",
    "        return x, y",
  ], [540, 541, 542], MAKEMORE_COPYRIGHT),
  mmTrain: code('makemore.py', MAKEMORE_PY, 674, [
    "        # get the next batch, ship to device, and unpack it to input and target",
    "        batch = batch_loader.next()",
    "        batch = [t.to(args.device) for t in batch]",
    "        X, Y = batch",
    "",
    "        # feed into the model",
    "        logits, loss = model(X, Y)",
    "",
    "        # calculate the gradient, update the weights",
    "        model.zero_grad(set_to_none=True)",
    "        loss.backward()",
    "        optimizer.step()",
  ], [680, 683, 684, 685], MAKEMORE_COPYRIGHT),
  mmMlp: code('makemore.py', MAKEMORE_PY, 359, [
    "    def __init__(self, config):",
    "        super().__init__()",
    "        self.block_size = config.block_size",
    "        self.vocab_size = config.vocab_size",
    "        self.wte = nn.Embedding(config.vocab_size + 1, config.n_embd) # token embeddings table",
    "        # +1 in the line above for a special <BLANK> token that gets inserted if encoding a token",
    "        # before the beginning of the input sequence",
    "        self.mlp = nn.Sequential(",
    "            nn.Linear(self.block_size * config.n_embd, config.n_embd2),",
    "            nn.Tanh(),",
    "            nn.Linear(config.n_embd2, self.vocab_size)",
    "        )",
  ], [363, 367, 368, 369], MAKEMORE_COPYRIGHT),
  mmSplit: code('makemore.py', MAKEMORE_PY, 561, [
    "    # partition the input data into a training and the test set",
    "    test_set_size = min(1000, int(len(words) * 0.1)) # 10% of the training set, or up to 1000 examples",
    "    rp = torch.randperm(len(words)).tolist()",
    "    train_words = [words[i] for i in rp[:-test_set_size]]",
    "    test_words = [words[i] for i in rp[-test_set_size:]]",
  ], [562, 564, 565], MAKEMORE_COPYRIGHT),

})

/** A lecture as the official channel published it (title and publisher exactly as YouTube's oEmbed answers). */
const lecture = (id, title) => (start, end) => ({ url: `https://www.youtube.com/watch?v=${id}&t=${start}`, title, publisher: AUTHOR, credit: `${AUTHOR}, on YouTube`, start, end })
export const LM_LECTURES = Object.freeze({
  tokenizer: lecture('zduSFxRajkE', 'Let\'s build the GPT Tokenizer'),
  makemore: lecture('PaCmpygFfXo', 'The spelled-out intro to language modeling: building makemore'),
  makemoreMlp: lecture('TCH_1BHY58I', 'Building makemore Part 2: MLP'),
})
