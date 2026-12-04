// FROZEN TEST FIXTURE: the classic AI course script (app 12f1e481f), see ./ai-2010-2026.mjs. Never edit.
//
// The guided script of "AI from 2010 to 2026" (course v2; imports/api/common/learn/course-script.mjs has the schema):
// three art-directed eras, an exhibit per moment with its primary artifacts (the paper, the announcement, the code, the
// dataset, the match record), the official video where the publisher posted one, a short quote the source page holds,
// and the learner's feedback in between: polls, confidence, predict-then-reveal, one-question checks and reflections.
//
// Every artifact and video was fetched on its verifiedAt day: an artifact's `check` and a quote's `check` are words its
// page holds (scripts/learn-course-sources.mjs fetches each again), and each video's title and publisher came from the
// publisher's own oEmbed answer. Videos are embedded with the publisher's official player, never copied. Pictures are
// the app's own kit art and Noun Project icons (public domain); fonts are the app's self-hosted OFL faces.
// AI is the subject of this course, so the copy says AI; plain words and US spelling otherwise.

const VERIFIED = '2026-12-03'
const ARXIV = 'https://arxiv.org/abs/'

// The eras' palettes: navy and amber for deep learning, aubergine and coral for transformers, deep green and mint for
// chatbots, rules and agents, and a warm museum black for the opening, the closing and the retro (each passes WCAG AA).
const ERAS = [
  {
    id: 'era-1', title: 'Deep learning takes off', span: '2010 to 2016',
    palette: { bg: '#0b1626', bg2: '#16294a', ink: '#f6eedf', accent: '#f4a940', accent2: '#62c7be', muted: '#b3bed0' },
  },
  {
    id: 'era-2', title: 'Transformers and scale', span: '2017 to 2021',
    palette: { bg: '#1b0c2b', bg2: '#35184c', ink: '#fbf1fa', accent: '#ff7f91', accent2: '#bca6ff', muted: '#cdbbd8' },
  },
  {
    id: 'era-3', title: 'Chatbots, rules and agents', span: '2022 to 2026',
    palette: { bg: '#05211d', bg2: '#0d3a33', ink: '#ecf8f2', accent: '#7fe3a4', accent2: '#ffd36e', muted: '#aacdc1' },
  },
  {
    id: 'opening', title: 'AI from 2010 to 2026', span: '2010 to 2026',
    palette: { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', accent2: '#f08a5d', muted: '#cbbca5' },
  },
]

const paper = (id, title, authors, date, venue, url, check = title) => ({ id, type: 'paper', title, authors, date, venue, url, verifiedAt: VERIFIED, check })
const page = (type, id, title, org, date, venue, url, check = title) => ({ id, type, title, org, date, venue, url, verifiedAt: VERIFIED, check })
const quote = (text, by, source, check = text) => ({ text, by, source, check })
const youtube = (id, title, publisher) => ({
  provider: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, title, publisher, verifiedAt: VERIFIED,
  credit: `${publisher}, in YouTube's official player`,
})
const videoCredit = (media) => ({ what: `Video: ${media.title}`, who: media.publisher, license: 'Official YouTube embed (YouTube Terms of Service); not copied or rehosted', url: media.url })

// ---- the artifacts, by moment ------------------------------------------------------------------------------------

const A = {
  dqnAtari: paper('dqn-atari', 'Playing Atari with Deep Reinforcement Learning', 'Mnih, Kavukcuoglu, Silver et al. (DeepMind)', '2013-12', 'arXiv', ARXIV + '1312.5602'),
  dqnNature: paper('dqn-nature', 'Human-level control through deep reinforcement learning', 'Mnih, Kavukcuoglu, Silver et al. (DeepMind)', '2015-02', 'Nature 518', 'https://www.nature.com/articles/nature14236'),
  watsonRecord: page('record', 'watson-ibm', 'Watson, Jeopardy! champion', 'IBM', '2011-02', 'IBM Heritage', 'https://www.ibm.com/history/watson-jeopardy'),
  deepqa: paper('deepqa', 'Building Watson: An Overview of the DeepQA Project', 'Ferrucci, Brown, Chu-Carroll et al. (IBM Research)', '2010', 'AI Magazine', 'https://research.ibm.com/publications/building-watson-an-overview-of-the-deepqa-project', 'Building watson: An overview of the deepQA project'),
  alexnet: paper('alexnet-paper', 'ImageNet Classification with Deep Convolutional Neural Networks', 'Krizhevsky, Sutskever and Hinton', '2012-12', 'Advances in Neural Information Processing Systems 25', 'https://papers.nips.cc/paper_files/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html'),
  ilsvrc: { ...paper('ilsvrc', 'ImageNet Large Scale Visual Recognition Challenge', 'Russakovsky, Deng, Su et al.', '2014-09', 'International Journal of Computer Vision', ARXIV + '1409.0575'), type: 'dataset' },
  alexnetCode: page('code', 'alexnet-code', 'The original AlexNet source code', 'Computer History Museum, with Google', '2025-03', 'GitHub', 'https://github.com/computerhistory/AlexNet-Source-Code', 'This package contains the original 2012 AlexNet code'),
  chm: page('announcement', 'chm-alexnet', 'CHM Releases AlexNet Source Code', 'Computer History Museum', '2025-03-20', 'CHM blog', 'https://computerhistory.org/blog/chm-releases-alexnet-source-code/'),
  gan: paper('gan-paper', 'Generative Adversarial Networks', 'Goodfellow, Pouget-Abadie, Mirza et al.', '2014-06', 'arXiv', ARXIV + '1406.2661'),
  openai: page('announcement', 'openai-intro', 'Introducing OpenAI', 'OpenAI', '2015-12-11', 'OpenAI blog', 'https://openai.com/index/introducing-openai/'),
  alphagoNature: paper('alphago-nature', 'Mastering the game of Go with deep neural networks and tree search', 'Silver, Huang, Maddison et al. (DeepMind)', '2016-01', 'Nature 529', 'https://www.nature.com/articles/nature16961'),
  alphagoRecord: page('record', 'alphago-record', 'AlphaGo: the match against Lee Sedol', 'Google DeepMind', '2016-03', 'Google DeepMind research', 'https://deepmind.google/research/alphago/', 'it played Move 37'),
  transformer: paper('transformer-paper', 'Attention Is All You Need', 'Vaswani, Shazeer, Parmar et al. (Google)', '2017-06', 'arXiv; Advances in Neural Information Processing Systems 30', ARXIV + '1706.03762'),
  transformerBlog: page('announcement', 'transformer-blog', 'Transformer: A Novel Neural Network Architecture for Language Understanding', 'Google Research', '2017-08-31', 'Google Research blog', 'https://research.google/blog/transformer-a-novel-neural-network-architecture-for-language-understanding/'),
  t2t: page('code', 'tensor2tensor', 'Tensor2Tensor, the first open Transformer code', 'Google Brain', '2017-06', 'GitHub', 'https://github.com/tensorflow/tensor2tensor', 'Library of deep learning models and datasets'),
  gpt1: page('announcement', 'gpt1-blog', 'Improving language understanding with unsupervised learning', 'OpenAI', '2018-06-11', 'OpenAI blog', 'https://openai.com/index/language-unsupervised/'),
  bert: paper('bert-paper', 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding', 'Devlin, Chang, Lee and Toutanova (Google)', '2018-10', 'arXiv', ARXIV + '1810.04805'),
  bertBlog: page('code', 'bert-code', 'Open Sourcing BERT: State-of-the-Art Pre-training for Natural Language Processing', 'Google Research', '2018-11-02', 'Google Research blog', 'https://research.google/blog/open-sourcing-bert-state-of-the-art-pre-training-for-natural-language-processing/', 'Open Sourcing BERT'),
  gpt2: page('announcement', 'gpt2-blog', 'Better language models and their implications', 'OpenAI', '2019-02-14', 'OpenAI blog', 'https://openai.com/index/better-language-models/'),
  gpt2Code: page('code', 'gpt2-code', 'gpt-2: code for Language Models are Unsupervised Multitask Learners', 'OpenAI', '2019-02', 'GitHub', 'https://github.com/openai/gpt-2', 'Language Models are Unsupervised Multitask Learners'),
  gpt2Full: page('model', 'gpt2-full', 'GPT-2: 1.5B release', 'OpenAI', '2019-11-05', 'OpenAI blog', 'https://openai.com/index/gpt-2-1-5b-release/'),
  gpt3: paper('gpt3-paper', 'Language Models are Few-Shot Learners', 'Brown, Mann, Ryder et al. (OpenAI)', '2020-05', 'arXiv; Advances in Neural Information Processing Systems 33', ARXIV + '2005.14165'),
  alphafoldBlog: page('announcement', 'alphafold-blog', 'AlphaFold: a solution to a 50-year-old grand challenge in biology', 'Google DeepMind', '2020-11-30', 'Google DeepMind blog', 'https://deepmind.google/blog/alphafold-a-solution-to-a-50-year-old-grand-challenge-in-biology/'),
  alphafoldNature: paper('alphafold-nature', 'Highly accurate protein structure prediction with AlphaFold', 'Jumper, Evans, Pritzel et al. (DeepMind)', '2021-07', 'Nature 596', 'https://www.nature.com/articles/s41586-021-03819-2'),
  alphafoldCode: page('code', 'alphafold-code', 'AlphaFold 2 open source code', 'Google DeepMind', '2021-07', 'GitHub', 'https://github.com/google-deepmind/alphafold', 'Open source code for AlphaFold'),
  alphafoldDb: page('dataset', 'alphafold-db', 'AlphaFold Protein Structure Database', 'EMBL-EBI and Google DeepMind', '2021-07', 'EMBL-EBI', 'https://alphafold.ebi.ac.uk/'),
  hhh: paper('anthropic-hhh', 'A General Language Assistant as a Laboratory for Alignment', 'Askell, Bai, Chen et al. (Anthropic)', '2021-12', 'arXiv', ARXIV + '2112.00861'),
  cai: paper('constitutional-ai', 'Constitutional AI: Harmlessness from AI Feedback', 'Bai, Kadavath, Kundu et al. (Anthropic)', '2022-12', 'arXiv', ARXIV + '2212.08073'),
  chatgpt: page('announcement', 'chatgpt-blog', 'Introducing ChatGPT', 'OpenAI', '2022-11-30', 'OpenAI blog', 'https://openai.com/index/chatgpt/'),
  instructgpt: paper('instructgpt', 'Training language models to follow instructions with human feedback', 'Ouyang, Wu, Jiang et al. (OpenAI)', '2022-03', 'arXiv', ARXIV + '2203.02155'),
  llama: paper('llama-paper', 'LLaMA: Open and Efficient Foundation Language Models', 'Touvron, Lavril, Izacard et al. (Meta)', '2023-02', 'arXiv', ARXIV + '2302.13971'),
  gpt4: paper('gpt4-report', 'GPT-4 Technical Report', 'OpenAI', '2023-03', 'arXiv', ARXIV + '2303.08774'),
  claude: page('announcement', 'claude-intro', 'Introducing Claude', 'Anthropic', '2023-03-14', 'Anthropic news', 'https://www.anthropic.com/news/introducing-claude'),
  aiActEp: page('record', 'ai-act-vote', 'Artificial Intelligence Act: MEPs adopt landmark law', 'European Parliament', '2024-03-13', 'European Parliament press room', 'https://www.europarl.europa.eu/news/en/press-room/20240308IPR19015/artificial-intelligence-act-meps-adopt-landmark-law'),
  aiActEc: page('law', 'ai-act-law', 'AI Act: Regulation (EU) 2024/1689', 'European Commission', '2024-06-13', 'Shaping Europe’s digital future', 'https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai', 'Regulation (EU) 2024/1689'),
  nobelPhysics: page('record', 'nobel-physics', 'Press release: The Nobel Prize in Physics 2024', 'The Royal Swedish Academy of Sciences', '2024-10-08', 'NobelPrize.org', 'https://www.nobelprize.org/prizes/physics/2024/press-release/', 'The Nobel Prize in Physics 2024'),
  nobelChemistry: page('record', 'nobel-chemistry', 'Press release: The Nobel Prize in Chemistry 2024', 'The Royal Swedish Academy of Sciences', '2024-10-09', 'NobelPrize.org', 'https://www.nobelprize.org/prizes/chemistry/2024/press-release/', 'The Nobel Prize in Chemistry 2024'),
  mcp: page('announcement', 'mcp-announce', 'Introducing the Model Context Protocol', 'Anthropic', '2024-11-25', 'Anthropic news', 'https://www.anthropic.com/news/model-context-protocol'),
  mcpDocs: page('code', 'mcp-docs', 'The Model Context Protocol: specification and docs', 'Model Context Protocol project', '2024-11', 'modelcontextprotocol.io', 'https://modelcontextprotocol.io/', 'What is the Model Context Protocol'),
  mcpCode: page('code', 'mcp-code', 'Model Context Protocol on GitHub', 'Model Context Protocol project', '2024-11', 'GitHub', 'https://github.com/modelcontextprotocol', 'Model Context Protocol'),
  r1: paper('r1-paper', 'DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning', 'DeepSeek-AI', '2025-01', 'arXiv', ARXIV + '2501.12948'),
  r1Model: page('model', 'r1-weights', 'DeepSeek-R1 open weights', 'DeepSeek', '2025-01', 'Hugging Face', 'https://huggingface.co/deepseek-ai/DeepSeek-R1', 'deepseek-ai/DeepSeek-R1'),
  r1Nature: paper('r1-nature', 'DeepSeek-R1 incentivizes reasoning in LLMs through reinforcement learning', 'Guo, Yang, Zhang et al. (DeepSeek-AI)', '2025-09', 'Nature 645', 'https://www.nature.com/articles/s41586-025-09422-z'),
  react: paper('react-paper', 'ReAct: Synergizing Reasoning and Acting in Language Models', 'Yao, Zhao, Yu et al.', '2022-10', 'arXiv', ARXIV + '2210.03629'),
  agentsGuide: page('announcement', 'effective-agents', 'Building effective agents', 'Anthropic', '2024-12-19', 'Anthropic engineering', 'https://www.anthropic.com/research/building-effective-agents', 'Building effective AI agents'),
  claudeCode: page('announcement', 'claude-code', 'Claude 3.7 Sonnet and Claude Code', 'Anthropic', '2025-02-24', 'Anthropic news', 'https://www.anthropic.com/news/claude-3-7-sonnet'),
  aaif: page('announcement', 'aaif', 'Donating MCP to the Agentic AI Foundation', 'Anthropic', '2025-12-09', 'Anthropic news', 'https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation', 'Agentic AI Foundation'),
  aaifLf: page('announcement', 'aaif-lf', 'Linux Foundation Announces the Formation of the Agentic AI Foundation', 'The Linux Foundation', '2025-12-09', 'Linux Foundation press', 'https://www.linuxfoundation.org/press/linux-foundation-announces-the-formation-of-the-agentic-ai-foundation'),
}

// ---- the official videos -----------------------------------------------------------------------------------------

const V = {
  thinkingGame: youtube('d95J8yzvjbQ', 'The Thinking Game | Full documentary | Tribeca Film Festival official selection', 'Google DeepMind'),
  watson: youtube('P18EdAKuC1U', 'Watson and the Jeopardy! Challenge', 'IBM Research'),
  feifei: youtube('40riCqvRoMs', 'How we teach computers to understand pictures | Fei Fei Li', 'TED'),
  alphago: youtube('WXuK6gekU1Y', 'AlphaGo - The Movie | Full award-winning documentary', 'Google DeepMind'),
  alphafold: youtube('gg7WjuFs8F4', 'AlphaFold: The making of a scientific breakthrough', 'Google DeepMind'),
  gpt4: youtube('outcGtbnMuQ', 'GPT-4 Developer Livestream', 'OpenAI'),
  aiAct: youtube('WMtZ7GXaiC0', 'World\'s first rules for artificial intelligence', 'European Parliament'),
  nobelPhysics: youtube('SBGG4WNweEc', 'Announcement of the 2024 Nobel Prize in Physics', 'Nobel Prize'),
  nobelChemistry: youtube('bPjB9NRu8Jc', 'Announcement of the 2024 Nobel Prize in Chemistry', 'Nobel Prize'),
  mcp: youtube('CQywdSdi5iA', 'The Model Context Protocol (MCP)', 'Anthropic'),
  claudeCode: youtube('AJpK3YTTKZ4', 'Introducing Claude Code', 'Anthropic'),
  donated: youtube('PLyCki2K0Lg', 'Why we built—and donated—the Model Context Protocol (MCP)', 'Anthropic'),
}

// ---- the exhibits: one per moment, in path order -----------------------------------------------------------------

const exhibit = (stepId, era, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', slateRef: stepId, hero: { scene: hero, alt }, artifacts, ...fields,
})

const EXHIBITS = {
  deepmind: exhibit('deepmind', 'era-1', 'lightbulb', 'A glowing lightbulb: a lab founded on one big idea.', [A.dqnAtari, A.dqnNature], {
    quote: quote('We present the first deep learning model to successfully learn control policies directly from high-dimensional sensory input using reinforcement learning.', 'Mnih et al., DeepMind', A.dqnAtari.url),
    whatChanged: 'A small lab bet that one learning system could master many tasks, starting with video games played from the pixels alone.',
    whyItMattered: 'DeepMind went on to build AlphaGo and AlphaFold, two of the moments in this course.',
    beforeAfter: { before: 'A program written for one game', after: 'One learner that plays many games from the screen' },
  }),
  watson: exhibit('watson', 'era-1', 'megaphone', 'A megaphone: a quiz show broadcast to millions.', [A.watsonRecord, A.deepqa], {
    quote: quote('made history by defeating the TV quiz show\'s two foremost all-time champions', 'IBM Heritage', A.watsonRecord.url),
    whatChanged: 'A question-answering system took on everyday language, puns and all, live on national TV.',
    whyItMattered: 'It showed millions of people a computer answering questions asked in everyday language.',
  }),
  alexnet: exhibit('alexnet', 'era-1', 'magnifier', 'A magnifying glass over a picture: computers learning to see.', [A.alexnet, A.ilsvrc, A.alexnetCode, A.chm], {
    quote: quote('We trained a large, deep convolutional neural network to classify the 1.3 million high-resolution images', 'Krizhevsky, Sutskever and Hinton', A.alexnet.url),
    whatChanged: 'A deep network trained on two graphics cards beat every hand-tuned method in the image contest by a wide margin.',
    whyItMattered: 'After this result, deep neural networks trained on graphics chips became the main way to build AI.',
    beforeAfter: { before: 'Image features designed by hand', after: 'Features learned from data on graphics chips' },
  }),
  gans: exhibit('gans', 'era-1', 'target', 'A target: a judge model aiming to catch fakes.', [A.gan], {
    quote: quote('a generative model G that captures the data distribution, and a discriminative model D', 'Goodfellow et al.', A.gan.url),
    whatChanged: 'Two networks were trained against each other: a maker that invents samples and a judge that tries to spot them.',
    whyItMattered: 'The idea of a maker and a judge training each other led to a wave of image generators.',
    beforeAfter: { before: 'Models that only sort what they see', after: 'Models that make new pictures' },
  }),
  openai: exhibit('openai', 'era-1', 'rocket', 'A rocket lifting off: a new lab launches.', [A.openai], {
    quote: quote('Our goal is to advance digital intelligence in the way that is most likely to benefit humanity as a whole', 'OpenAI', A.openai.url),
    whatChanged: 'A research lab started as a nonprofit with the stated aim of sharing the benefits of advanced AI widely.',
    whyItMattered: 'OpenAI later made the GPT models and ChatGPT, which come up again in this course.',
  }),
  alphago: exhibit('alphago', 'era-1', 'flag', 'A flag planted on a summit: a milestone long thought out of reach.', [A.alphagoNature, A.alphagoRecord], {
    quote: quote('a move that had a 1 in 10,000 chance of being used', 'Google DeepMind, on Move 37', A.alphagoRecord.url),
    whatChanged: 'A program that learned from human games and from playing itself beat one of the strongest Go players in the world.',
    whyItMattered: 'Go was long thought too hard for computers, so the win was seen around the world.',
    beforeAfter: { before: 'Go: a game computers could not master', after: 'A machine plays a move experts called creative' },
  }),
  transformer: exhibit('transformer', 'era-2', 'books', 'A stack of books: the paper that rewrote the field.', [A.transformer, A.transformerBlog, A.t2t], {
    quote: quote('We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.', 'Vaswani et al., Google', A.transformer.url),
    whatChanged: 'Instead of reading a sentence word by word, a network could look at every word at once and weigh which ones matter.',
    whyItMattered: 'GPT, BERT, Claude and Llama are all built on transformers.',
    beforeAfter: { before: 'Networks read one word at a time', after: 'Attention reads the whole passage at once' },
  }),
  'gpt1-bert': exhibit('gpt1-bert', 'era-2', 'graduation-cap', 'A graduation cap: models go to school on lots of text first.', [A.gpt1, A.bert, A.bertBlog], {
    quote: quote('BERT is designed to pre-train deep bidirectional representations from unlabeled text', 'Devlin et al., Google', A.bert.url),
    whatChanged: 'Models learned general language skills from huge piles of text, then needed only a little training for each new task.',
    whyItMattered: 'Training on a lot of text first, then on a task, became the standard recipe.',
    beforeAfter: { before: 'A new model trained for every task', after: 'One pre-trained model, tuned for each task' },
  }),
  gpt2: exhibit('gpt2', 'era-2', 'lock', 'A padlock: a model held back at first.', [A.gpt2, A.gpt2Code, A.gpt2Full], {
    quote: quote('Due to our concerns about malicious applications of the technology, we are not releasing the trained model.', 'OpenAI', A.gpt2.url),
    whatChanged: 'A lab released a model in stages, starting small, to watch how it would be used before sharing it in full.',
    whyItMattered: 'Releasing a model in stages started a public debate about when a model is safe to share.',
  }),
  gpt3: exhibit('gpt3', 'era-2', 'bar-chart', 'Bars climbing: models grow by orders of magnitude.', [A.gpt3], {
    quote: quote('an autoregressive language model with 175 billion parameters', 'Brown et al., OpenAI', A.gpt3.url),
    whatChanged: 'A far larger model could pick up a new task from a few examples written into the prompt, with no retraining.',
    whyItMattered: 'It showed that a large enough model can do a new task from a few examples in the prompt.',
    beforeAfter: { before: 'Retrain the model for each task', after: 'Show it a few examples in the prompt' },
  }),
  alphafold: exhibit('alphafold', 'era-2', 'flask', 'A lab flask: AI as a tool for science.', [A.alphafoldBlog, A.alphafoldNature, A.alphafoldCode, A.alphafoldDb], {
    quote: quote('Proteins are essential to life, and understanding their structure can facilitate a mechanistic understanding of their function.', 'Jumper et al., DeepMind', A.alphafoldNature.url),
    whatChanged: 'A model predicted the folded shape of proteins from their sequence, close to what lab experiments measure.',
    whyItMattered: 'Knowing a protein\'s shape helps scientists study disease and design medicines.',
    beforeAfter: { before: 'Protein shapes found mainly by slow lab work', after: 'Accurate shapes predicted from sequence alone' },
  }),
  anthropic: exhibit('anthropic', 'era-2', 'shield', 'A shield: a lab built around safety research.', [A.hhh, A.cai], {
    quote: quote('As AI systems become more capable, we would like to enlist their help to supervise other AIs.', 'Bai et al., Anthropic', A.cai.url),
    whatChanged: 'A new lab put safety research, such as training models to be helpful, honest and harmless, at the center of its work.',
    whyItMattered: 'Anthropic makes the Claude models, which come up in the next era.',
  }),
  chatgpt: exhibit('chatgpt', 'era-3', 'phone', 'A phone with a chat bubble: AI in everyone\'s pocket.', [A.chatgpt, A.instructgpt], {
    quote: quote('We\'ve trained a model called ChatGPT which interacts in a conversational way.', 'OpenAI', A.chatgpt.url),
    whatChanged: 'A language model tuned with human feedback was put behind a simple chat window that anyone could try for free.',
    whyItMattered: 'For most people, this is when AI became something they used every day.',
    beforeAfter: { before: 'Language models used by researchers', after: 'A chat window anyone can open' },
  }),
  'gpt4-claude-llama': exhibit('gpt4-claude-llama', 'era-3', 'sprout', 'Sprouts coming up: many strong models arrive at once.', [A.llama, A.gpt4, A.claude], {
    quote: quote('GPT-4 is a Transformer-based model pre-trained to predict the next token in a document.', 'OpenAI, GPT-4 Technical Report', A.gpt4.url),
    whatChanged: 'Several labs shipped capable models within weeks of each other, and some shared the weights openly.',
    whyItMattered: 'People and teams could now choose between several capable models, some with open weights.',
  }),
  'eu-ai-act': exhibit('eu-ai-act', 'era-3', 'calendar', 'A calendar: rules that apply in stages.', [A.aiActEp, A.aiActEc], {
    quote: quote('ensures safety and compliance with fundamental rights, while boosting innovation', 'European Parliament', A.aiActEp.url),
    whatChanged: 'The European Union passed a broad law that sorts AI uses by risk, with the strictest rules for the riskiest uses.',
    whyItMattered: 'Teams that build or use AI in Europe now have rules sorted by how risky each use is.',
    beforeAfter: { before: 'No broad AI law in the EU', after: 'Rules sorted by how risky each use is' },
  }),
  nobel: exhibit('nobel', 'era-3', 'trophy', 'A trophy: science\'s highest honor for AI research.', [A.nobelPhysics, A.nobelChemistry], {
    quote: quote('used tools from physics to develop methods that are the foundation of today\'s powerful machine learning', 'The Royal Swedish Academy of Sciences', A.nobelPhysics.url),
    whatChanged: 'Two Nobel committees honored work on neural networks and on predicting protein structures.',
    whyItMattered: 'AI research was recognized as science that changes other sciences.',
  }),
  mcp: exhibit('mcp', 'era-3', 'gear', 'Interlocking gears: many tools plugged into one standard.', [A.mcp, A.mcpDocs, A.mcpCode], {
    quote: quote('a universal, open standard for connecting AI systems with data sources, replacing fragmented integrations with a single protocol', 'Anthropic', A.mcp.url),
    whatChanged: 'An open protocol gave AI apps one way to reach files, databases and tools, instead of a custom link for each.',
    whyItMattered: 'One protocol lets many tools plug into many AI apps, which helped agents spread.',
    beforeAfter: { before: 'A custom link for every tool and app', after: 'One protocol that many tools plug into' },
  }),
  'deepseek-r1': exhibit('deepseek-r1', 'era-3', 'globe', 'A globe: strong reasoning shared with the whole world.', [A.r1, A.r1Model, A.r1Nature], {
    quote: quote('General reasoning represents a long-standing and formidable challenge in artificial intelligence.', 'DeepSeek-AI', A.r1.url),
    whatChanged: 'A lab shared the weights of a strong reasoning model and described training its reasoning with reinforcement learning.',
    whyItMattered: 'Strong reasoning no longer looked limited to a few large labs.',
  }),
  agents: exhibit('agents', 'era-3', 'laptop', 'A laptop at work on its own: agents doing multi-step tasks.', [A.react, A.agentsGuide, A.claudeCode, A.aaif, A.aaifLf], {
    quote: quote('the most successful implementations weren\'t using complex frameworks or specialized libraries', 'Anthropic, Building effective agents', A.agentsGuide.url),
    whatChanged: 'AI tools began to read, plan and act across many steps and tools, from writing code to running whole workflows.',
    whyItMattered: 'Agents that read, plan and act across tools change how teams split up work.',
    beforeAfter: { before: 'A chatbot that answers one message', after: 'An agent that plans and finishes the job' },
  }),
}

// ---- the script --------------------------------------------------------------------------------------------------

// a video step's own heading and caption; the player's poster and the credit keep the publisher's exact title
const video = (stepId, era, media, title, caption) => ({ id: `v-${stepId}-${media.url.slice(-11)}`, pathStepId: stepId, era, kind: 'video', title, caption, media, slateRef: stepId, credits: [videoCredit(media)] })
const reader = (stepId, era, artifact, title) => ({ id: `r-${artifact.id}`, pathStepId: stepId, era, kind: 'artifact', title, artifact, reader: 'side' })
// a chapter of the overview: its slate and the deck viewpoint that plays it (filled in when the deck is made)
const chapter = (id, era, kicker, headline, deckChapter, hero, body) => ({ id, pathStepId: 'overview', era, kind: 'chapter', title: headline, kicker, headline, ...(body && { body }), hero, slateRef: 'overview', deck: { chapter: deckChapter, viewpoints: [] } })
const poll = (id, stepId, era, prompt, options) => ({ id, pathStepId: stepId, era, kind: 'poll', title: 'Quick poll', interactionId: id, prompt, options })
const confidence = (id, stepId, era, prompt, labels = ['Not at all', 'Very well']) => ({ id, pathStepId: stepId, era, kind: 'confidence', title: 'How sure are you?', interactionId: id, prompt, scale: 5, labels })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, prompt, choices, answer, reveal, factId, revealStepId: `x-${stepId}` })
const reflect = (id, stepId, era, prompt) => ({ id, pathStepId: stepId, era, kind: 'reflect', title: 'Reflect', interactionId: id, prompt, maxChars: 600, private: true })

/** A one-question check: an era check's own question (single choice or true or false), its answer kept apart. */
function checkFrom(checks, id, checkStepId, index, era, pathStepId) {
  const q = checks.find((c) => c.stepId === checkStepId).questions[index]
  if (!['single', 'truefalse'].includes(q.type)) throw new Error(`ai script: ${checkStepId} question ${index} is not single or true or false`)
  const question = { type: q.type, prompt: q.prompt, ...(q.type === 'single' && { choices: [...q.choices] }), answer: q.answer, explain: q.explain }
  return { id, pathStepId, era, kind: 'check', title: 'One-question check', interactionId: id, questionRef: { stepId: checkStepId, index }, question, factId: q.factId }
}

const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })

/** The script, given the course's knowledge checks (the one-question checks are drawn from them) and its moments. */
export function aiScript(checks, moments) {
  const X = Object.fromEntries(Object.entries(EXHIBITS).map(([stepId, x]) => {
    const m = moments.find((item) => item.stepId === stepId)
    if (!m) throw new Error(`ai script: no moment ${stepId}`)
    return [stepId, { ...x, title: m.title, short: m.short, when: m.when }]
  }))
  const steps = [
    chapter('ch-open', 'opening', 'A course in nineteen moments', 'AI from 2010 to 2026', 'open', { scene: 'road-ahead', alt: 'A road running toward a bright horizon.' }, 'Sixteen years of AI in nineteen moments: the papers, the matches, the launches and the laws, each from its source.'),
    confidence('q-start-confidence', 'overview', 'opening', 'Before we start: how well do you know the story of modern AI?'),
    poll('q-start-poll', 'overview', 'opening', 'Which do you think changed the most since 2010?', ['How computers see', 'How computers use language', 'How science is done', 'How work gets done']),
    // ---- era 1
    chapter('ch-era-1', 'era-1', '2010 to 2016', 'Deep learning takes off', 'era-1', { scene: 'science-lab', alt: 'A lab bench under a night sky: the research years.' }),
    X.deepmind, video('deepmind', 'era-1', V.thinkingGame, 'Inside DeepMind', 'Google DeepMind\'s feature documentary follows Demis Hassabis and the lab\'s long bet on systems that learn.'),
    X.watson, video('watson', 'era-1', V.watson, 'Watson on Jeopardy!', 'IBM Research on how its team built a system to answer Jeopardy! clues, puns and all.'),
    predict('q-predict-alexnet', 'alexnet', 'era-1', 'In the 2012 ImageNet contest, about how often was AlexNet\'s top-5 guess wrong?', ['About 5%', 'About 15%', 'About 35%', 'About 60%'], 'About 15%', 'Its top-5 error rate was 15.3%, far ahead of the next entry.', 'alexnet-f1'),
    X.alexnet, reader('alexnet', 'era-1', A.alexnet, 'Read the AlexNet paper'), video('alexnet', 'era-1', V.feifei, 'Teaching computers to see', 'Fei-Fei Li, who led ImageNet, on why computers needed millions of labeled pictures before they could see.'),
    X.gans,
    poll('q-poll-gans', 'gans', 'era-1', 'A maker and a judge training each other: where would you use that idea?', ['Making images', 'Spotting fakes', 'Testing a design', 'Not sure yet']),
    X.openai,
    predict('q-predict-alphago', 'alphago', 'era-1', 'AlphaGo played Lee Sedol five games in Seoul. How did the match end?', ['5 to 0 for AlphaGo', '4 to 1 for AlphaGo', '3 to 2 for Lee Sedol', '4 to 1 for Lee Sedol'], '4 to 1 for AlphaGo', 'AlphaGo won four games to one; Lee Sedol won game four.', 'alphago-f1'),
    X.alphago, video('alphago', 'era-1', V.alphago, 'The match in Seoul', 'Google DeepMind\'s documentary on AlphaGo\'s five-game match against Lee Sedol, from inside the team.'),
    checkFrom(checks, 'q-check-watson', 'check-era-1', 1, 'era-1', 'alphago'),
    reflect('q-reflect-era-1', 'alphago', 'era-1', 'Which moment from this era surprised you most, and why?'),
    eraCheck('era-1', 'check-era-1', 'Era check: 2010 to 2016'),
    // ---- era 2
    chapter('ch-era-2', 'era-2', '2017 to 2021', 'Transformers and scale', 'era-2', { scene: 'learning', alt: 'Books stacked under a lamp: models that read.' }),
    confidence('q-confidence-transformer', 'transformer', 'era-2', 'How well could you explain what a transformer does to a teammate?'),
    X.transformer, reader('transformer', 'era-2', A.transformer, 'Read Attention Is All You Need'),
    checkFrom(checks, 'q-check-transformer', 'check-era-2', 0, 'era-2', 'transformer'),
    X['gpt1-bert'],
    X.gpt2,
    poll('q-poll-gpt2', 'gpt2', 'era-2', 'Should a lab hold back a model until it understands the risks?', ['Yes, always', 'Sometimes', 'Rarely', 'No, share it']),
    predict('q-predict-gpt3', 'gpt3', 'era-2', 'GPT-3 was much larger than GPT-2. How many parameters did it have?', ['1.5 billion', '17 billion', '175 billion', '1.7 trillion'], '175 billion', 'GPT-3 had 175 billion parameters; the full GPT-2 had 1.5 billion.', 'gpt3-f1'),
    X.gpt3, reader('gpt3', 'era-2', A.gpt3, 'Read Language Models are Few-Shot Learners'),
    X.alphafold, video('alphafold', 'era-2', V.alphafold, 'Solving protein folding', 'Google DeepMind\'s short film on the AlphaFold team and its result at the CASP14 contest.'),
    checkFrom(checks, 'q-check-alphafold', 'check-era-2', 3, 'era-2', 'alphafold'),
    X.anthropic,
    poll('q-poll-era-2', 'anthropic', 'era-2', 'Which do you think mattered more in this era?', ['The transformer', 'Pre-training on lots of text', 'Making models bigger', 'AI for science']),
    reflect('q-reflect-era-2', 'anthropic', 'era-2', 'Where have you already met a transformer at work, maybe without knowing it?'),
    eraCheck('era-2', 'check-era-2', 'Era check: 2017 to 2021'),
    // ---- era 3
    chapter('ch-era-3', 'era-3', '2022 to 2026', 'Chatbots, rules and agents', 'era-3', { scene: 'data-cloud', alt: 'Servers linked to a cloud: AI at work everywhere.' }),
    X.chatgpt,
    checkFrom(checks, 'q-check-chatgpt', 'check-era-3', 0, 'era-3', 'chatgpt'),
    X['gpt4-claude-llama'], video('gpt4-claude-llama', 'era-3', V.gpt4, 'GPT-4, live', 'OpenAI\'s developer livestream for GPT-4: the model at work on the day it was released.'),
    X['eu-ai-act'], video('eu-ai-act', 'era-3', V.aiAct, 'Rules sorted by risk', 'The European Parliament explains the AI Act, which sorts uses of AI by how much risk they carry.'),
    poll('q-poll-ai-act', 'eu-ai-act', 'era-3', 'Do rules sorted by risk help or slow down teams like yours?', ['Mostly help', 'A bit of both', 'Mostly slow us down', 'Too early to tell']),
    X.nobel, video('nobel', 'era-3', V.nobelPhysics, 'The physics prize', 'The Royal Swedish Academy of Sciences names John Hopfield and Geoffrey Hinton, for work that lets neural networks learn.'), video('nobel', 'era-3', V.nobelChemistry, 'The chemistry prize', 'The academy names David Baker for protein design, and Demis Hassabis and John Jumper for predicting protein structures.'),
    X.mcp, video('mcp', 'era-3', V.mcp, 'One plug for every tool', 'Anthropic explains the Model Context Protocol, an open standard that connects agents to data and tools.'),
    predict('q-predict-deepseek', 'deepseek-r1', 'era-3', 'A week after DeepSeek-R1 launched, what happened to Nvidia\'s share price in one day?', ['It rose about 18%', 'It barely moved', 'It fell about 18%', 'Trading was halted'], 'It fell about 18%', 'Nvidia\'s share price dropped 18% on January 27, 2025.', 'deepseek-f1'),
    X['deepseek-r1'], reader('deepseek-r1', 'era-3', A.r1, 'Read the DeepSeek-R1 paper'),
    X.agents, video('agents', 'era-3', V.claudeCode, 'An agent that writes code', 'Anthropic introduces Claude Code, an agent that reads a codebase and makes changes from the terminal.'), video('agents', 'era-3', V.donated, 'Why MCP was given away', 'Anthropic on why it built the Model Context Protocol and handed it to an open foundation.'),
    checkFrom(checks, 'q-check-claude-code', 'check-era-3', 3, 'era-3', 'agents'),
    confidence('q-end-confidence', 'agents', 'era-3', 'Now: how well do you know the story of modern AI?'),
    reflect('q-reflect-era-3', 'agents', 'era-3', 'What is one task your team could hand to an agent next month?'),
    eraCheck('era-3', 'check-era-3', 'Era check: 2022 to 2026'),
    chapter('ch-close', 'opening', 'The story continues', 'Still being written', 'close', { scene: 'growth-summit', alt: 'A path climbing toward a summit.' }, 'A new moment joins this course once a source confirms it.'),
    { id: 'e-retro', pathStepId: 'retro', era: 'opening', kind: 'exercise', title: 'Retro: what this means for us', slateRef: 'retro' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'AI history: 2010 to 2026', body: 'Opened every moment and passed the knowledge check for each era.' },
  ]
  return {
    v: 1, courseId: 'ai-2010-2026', readOnly: true,
    eras: ERAS,
    type: { display: 'Fraunces', text: 'Lora', mono: 'IBM Plex Mono' },
    steps,
    credits: [
      { what: 'Typefaces: Fraunces, Lora, IBM Plex Mono and Anton', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
