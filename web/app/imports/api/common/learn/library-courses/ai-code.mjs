// What the deep AI courses (catalog plan AI-1, 2026-12-05: "Backprop from scratch" and "Build a GPT from scratch") share:
// the MIT-licensed code they show on code cards, the lectures they embed, and the attribution lines.
//
// Rights (courses-catalog/ai/ai-top10-plan.md, section 0): code is ADAPTED only from MIT repositories, each card carrying
// its copyright line as the LICENSE file states it, and the full MIT notice travels in the course's credits and rights
// record. Every line on a card is copied from the file as published (raw.githubusercontent.com, read 2026-12-05):
// scripts/learn-course-sources.mjs fetches each file again and compares the lines, so no line is ever retyped.
// Changes: excerpted (a card shows at most 16 consecutive lines) and annotated on the slate; no line is altered.
// The lectures are EMBEDDED only, through YouTube's own player (embedding checked: playableInEmbed true on each watch
// page, 2026-12-05), starting at the chapter the lesson covers (chapter times copied from each video's official
// description). Never downloaded, clipped, transcribed or screenshotted. The lecture code (ng-video-lecture, no license
// file) and the microgpt post and gist (no license) are linked at most, never copied.
// Titles are ours: the author is credited in the attribution line only, with "Not affiliated with or endorsed by".

export const VERIFIED = '2026-12-05'
export const AUTHOR = 'Andrej Karpathy'
export const NOT_ENDORSED = 'Not affiliated with or endorsed by Andrej Karpathy.'
export const MIT_LICENSE_URL = 'https://opensource.org/license/mit'
export const MICROGRAD_COPYRIGHT = 'Copyright (c) 2020 Andrej Karpathy'
export const NANOGPT_COPYRIGHT = 'Copyright (c) 2022 Andrej Karpathy'

/** The MIT notice, word for word as both LICENSE files state it after their copyright line. */
export const MIT_NOTICE = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.'

export const MICROGRAD_REPO = 'https://github.com/karpathy/micrograd'
export const NANOGPT_REPO = 'https://github.com/karpathy/nanoGPT'
export const ZERO_TO_HERO_REPO = 'https://github.com/karpathy/nn-zero-to-hero'
const RAW = 'https://raw.githubusercontent.com/karpathy/'
export const MICROGRAD_ENGINE = RAW + 'micrograd/master/micrograd/engine.py'
export const MICROGRAD_NN = RAW + 'micrograd/master/micrograd/nn.py'
export const MICROGRAD_DEMO = RAW + 'micrograd/master/demo.ipynb'
export const NANOGPT_MODEL = RAW + 'nanoGPT/master/model.py'
export const NANOGPT_TRAIN = RAW + 'nanoGPT/master/train.py'
export const NANOGPT_PREPARE = RAW + 'nanoGPT/master/data/shakespeare_char/prepare.py'

/** A code card (course-script.mjs exhibit `code`): the lines exactly as the file has them, from line `from`. */
const code = (file, url, from, lines, highlight, copyright) => Object.freeze({ file, url, from, lines: Object.freeze(lines), highlight: Object.freeze(highlight), copyright, license: 'MIT' })

/** Every code card the two courses draw, by name; a lesson adds its own caption ({ ...EXCERPTS.x, caption }). */
export const EXCERPTS = Object.freeze({
  mgPow: code('micrograd/engine.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/engine.py', 35, [
    '    def __pow__(self, other):',
    "        assert isinstance(other, (int, float)), \"only supporting int/float powers for now\"",
    '        out = Value(self.data**other, (self,), f\'**{other}\')',
    '',
    '        def _backward():',
    '            self.grad += (other * self.data**(other-1)) * out.grad',
    '        out._backward = _backward',
    '',
    '        return out',
  ], [40], 'Copyright (c) 2020 Andrej Karpathy'),
  mgValue: code('micrograd/engine.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/engine.py', 5, [
    '    def __init__(self, data, _children=(), _op=\'\'):',
    '        self.data = data',
    '        self.grad = 0',
    '        # internal variables used for autograd graph construction',
    '        self._backward = lambda: None',
    '        self._prev = set(_children)',
    '        self._op = _op # the op that produced this node, for graphviz / debugging / etc',
    '',
    '    def __add__(self, other):',
    '        other = other if isinstance(other, Value) else Value(other)',
    '        out = Value(self.data + other.data, (self, other), \'+\')',
    '',
    '        def _backward():',
    '            self.grad += out.grad',
    '            other.grad += out.grad',
    '        out._backward = _backward',
  ], [6, 7, 10, 11], 'Copyright (c) 2020 Andrej Karpathy'),
  mgMul: code('micrograd/engine.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/engine.py', 24, [
    '    def __mul__(self, other):',
    '        other = other if isinstance(other, Value) else Value(other)',
    '        out = Value(self.data * other.data, (self, other), \'*\')',
    '',
    '        def _backward():',
    '            self.grad += other.data * out.grad',
    '            other.grad += self.data * out.grad',
    '        out._backward = _backward',
  ], [29, 30], 'Copyright (c) 2020 Andrej Karpathy'),
  mgBackward: code('micrograd/engine.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/engine.py', 56, [
    '        # topological order all of the children in the graph',
    '        topo = []',
    '        visited = set()',
    '        def build_topo(v):',
    '            if v not in visited:',
    '                visited.add(v)',
    '                for child in v._prev:',
    '                    build_topo(child)',
    '                topo.append(v)',
    '        build_topo(self)',
    '',
    '        # go one variable at a time and apply the chain rule to get its gradient',
    '        self.grad = 1',
    '        for v in reversed(topo):',
    '            v._backward()',
  ], [57, 65, 68, 69, 70], 'Copyright (c) 2020 Andrej Karpathy'),
  mgNeuron: code('micrograd/nn.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/nn.py', 13, [
    'class Neuron(Module):',
    '',
    '    def __init__(self, nin, nonlin=True):',
    '        self.w = [Value(random.uniform(-1,1)) for _ in range(nin)]',
    '        self.b = Value(0)',
    '        self.nonlin = nonlin',
    '',
    '    def __call__(self, x):',
    '        act = sum((wi*xi for wi,xi in zip(self.w, x)), self.b)',
    '        return act.relu() if self.nonlin else act',
    '',
    '    def parameters(self):',
    '        return self.w + [self.b]',
  ], [16, 17, 21, 22], 'Copyright (c) 2020 Andrej Karpathy'),
  mgZeroGrad: code('micrograd/nn.py', 'https://raw.githubusercontent.com/karpathy/micrograd/master/micrograd/nn.py', 4, [
    'class Module:',
    '',
    '    def zero_grad(self):',
    '        for p in self.parameters():',
    '            p.grad = 0',
    '',
    '    def parameters(self):',
    '        return []',
  ], [6, 7, 8], 'Copyright (c) 2020 Andrej Karpathy'),
  ngPrepare: code('nanoGPT data/shakespeare_char/prepare.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/data/shakespeare_char/prepare.py', 25, [
    'vocab_size = len(chars)',
    "print(\"all the unique characters:\", ''.join(chars))",
    "print(f\"vocab size: {vocab_size:,}\")",
    '',
    '# create a mapping from characters to integers',
    'stoi = { ch:i for i,ch in enumerate(chars) }',
    'itos = { i:ch for i,ch in enumerate(chars) }',
    'def encode(s):',
    '    return [stoi[c] for c in s] # encoder: take a string, output a list of integers',
    'def decode(l):',
    '    return \'\'.join([itos[i] for i in l]) # decoder: take a list of integers, output a string',
    '',
    '# create the train and test splits',
    'n = len(data)',
    'train_data = data[:int(n*0.9)]',
    'val_data = data[int(n*0.9):]',
  ], [25, 30, 33, 39, 40], 'Copyright (c) 2022 Andrej Karpathy'),
  ngBatch: code('nanoGPT train.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/train.py', 119, [
    '    if split == \'train\':',
    '        data = np.memmap(os.path.join(data_dir, \'train.bin\'), dtype=np.uint16, mode=\'r\')',
    '    else:',
    '        data = np.memmap(os.path.join(data_dir, \'val.bin\'), dtype=np.uint16, mode=\'r\')',
    '    ix = torch.randint(len(data) - block_size, (batch_size,))',
    '    x = torch.stack([torch.from_numpy((data[i:i+block_size]).astype(np.int64)) for i in ix])',
    '    y = torch.stack([torch.from_numpy((data[i+1:i+1+block_size]).astype(np.int64)) for i in ix])',
  ], [123, 124, 125], 'Copyright (c) 2022 Andrej Karpathy'),
  ngAttend: code('nanoGPT model.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/model.py', 65, [
    '        else:',
    '            # manual implementation of attention',
    '            att = (q @ k.transpose(-2, -1)) * (1.0 / math.sqrt(k.size(-1)))',
    '            att = att.masked_fill(self.bias[:,:,:T,:T] == 0, float(\'-inf\'))',
    '            att = F.softmax(att, dim=-1)',
    '            att = self.attn_dropout(att)',
    '            y = att @ v # (B, nh, T, T) x (B, nh, T, hs) -> (B, nh, T, hs)',
    '        y = y.transpose(1, 2).contiguous().view(B, T, C) # re-assemble all head outputs side by side',
  ], [67, 68, 69, 71], 'Copyright (c) 2022 Andrej Karpathy'),
  ngQkv: code('nanoGPT model.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/model.py', 52, [
    '    def forward(self, x):',
    '        B, T, C = x.size() # batch size, sequence length, embedding dimensionality (n_embd)',
    '',
    '        # calculate query, key, values for all heads in batch and move head forward to be the batch dim',
    '        q, k, v  = self.c_attn(x).split(self.n_embd, dim=2)',
    '        k = k.view(B, T, self.n_head, C // self.n_head).transpose(1, 2) # (B, nh, T, hs)',
    '        q = q.view(B, T, self.n_head, C // self.n_head).transpose(1, 2) # (B, nh, T, hs)',
    '        v = v.view(B, T, self.n_head, C // self.n_head).transpose(1, 2) # (B, nh, T, hs)',
  ], [56], 'Copyright (c) 2022 Andrej Karpathy'),
  ngBlock: code('nanoGPT model.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/model.py', 94, [
    'class Block(nn.Module):',
    '',
    '    def __init__(self, config):',
    '        super().__init__()',
    '        self.ln_1 = LayerNorm(config.n_embd, bias=config.bias)',
    '        self.attn = CausalSelfAttention(config)',
    '        self.ln_2 = LayerNorm(config.n_embd, bias=config.bias)',
    '        self.mlp = MLP(config)',
    '',
    '    def forward(self, x):',
    '        x = x + self.attn(self.ln_1(x))',
    '        x = x + self.mlp(self.ln_2(x))',
    '        return x',
  ], [104, 105], 'Copyright (c) 2022 Andrej Karpathy'),
  ngConfig: code('nanoGPT model.py', 'https://raw.githubusercontent.com/karpathy/nanoGPT/master/model.py', 108, [
    '@dataclass',
    'class GPTConfig:',
    '    block_size: int = 1024',
    '    vocab_size: int = 50304 # GPT-2 vocab_size of 50257, padded up to nearest multiple of 64 for efficiency',
    '    n_layer: int = 12',
    '    n_head: int = 12',
    '    n_embd: int = 768',
    '    dropout: float = 0.0',
    '    bias: bool = True # True: bias in Linears and LayerNorms, like GPT-2. False: a bit better and faster',
  ], [111, 112, 113, 114], 'Copyright (c) 2022 Andrej Karpathy'),
})

/**
 * A lecture, as the official channel published it (title and publisher exactly as YouTube's oEmbed answers; the
 * player starts at the lesson's chapter). → a video step's media
 */
const lecture = (id, title) => (start, end) => ({ url: `https://www.youtube.com/watch?v=${id}&t=${start}`, title, publisher: AUTHOR, credit: `${AUTHOR}, on YouTube`, start, end })
export const LECTURES = Object.freeze({
  micrograd: lecture('VMj-3S1tku0', 'The spelled-out intro to neural networks and backpropagation: building micrograd'),
  backpropNinja: lecture('q8SA3rM6ckI', 'Building makemore Part 4: Becoming a Backprop Ninja'),
  buildGpt: lecture('kCc8FmEb1nY', 'Let\'s build GPT: from scratch, in code, spelled out.'),
})

/** h:mm:ss from seconds, as the chapter list writes it. */
export const clock = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

/**
 * A lecture segment as a video step (course-script.mjs video): the official player from the chapter's start; the
 * caption says where the segment ends (the player has no end time: the learner stops there, or watches on).
 */
export const segment = (stepId, era, media, title, what, tag = '') => ({
  // the heading under the player carries the range, so the learner knows where to stop
  id: `v-${stepId}${tag}`, pathStepId: stepId, era, kind: 'video', title: `${title} · ${clock(media.start)} to ${clock(media.end)}`, slateRef: stepId,
  caption: `${what} Watch ${clock(media.start)} to ${clock(media.end)}.`,
  // start and end: the clip, so the video note names its times and YouTube's player stops at the end
  media: { url: media.url, title: media.title, publisher: media.publisher, credit: media.credit, verifiedAt: VERIFIED, start: media.start, end: media.end },
  credits: [{ what: `Lecture: ${media.title}`, who: media.publisher, license: 'Embedded with YouTube\'s own player (YouTube Terms of Service); not copied or rehosted', url: media.url }],
})
