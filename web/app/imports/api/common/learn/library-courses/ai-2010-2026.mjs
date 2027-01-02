// The flagship course Slatebox puts in the library: AI from 2010 to 2026 (server/learn/course-pack.mjs seeds it as
// builtin-course-ai-2010-2026). An overview played as a deck, one drill-in slate per moment (in date order, under the
// overview), a knowledge check after each era, and a retro the group can run at the end.
//
// Every fact names the page it comes from, and `check` is a phrase copied from that page when the fact was written
// (scripts/learn-course-sources.mjs fetches each page again and looks for it). A fact no page confirmed was left out:
// no moment from 2026 is here yet, because none had a source that said it plainly when the course was written.
// AI is the subject of this course, so the copy says AI; plain words and US spelling otherwise.

import { aiScript } from './ai-2010-2026.script.mjs'
import { placeQuestion, ym } from './interactions.mjs'
import { OTHER_QUESTIONS } from './ai-2010-2026.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const WIKI = 'https://en.wikipedia.org/wiki/'
const ARXIV = 'https://arxiv.org/abs/'

/** The eras: each a title and its moments' stepIds, in date order. */
const ERAS = [
  { id: 'era-1', title: 'Deep learning takes off', span: '2010 to 2016' },
  { id: 'era-2', title: 'Transformers and scale', span: '2017 to 2021' },
  { id: 'era-3', title: 'Chatbots, rules and agents', span: '2022 to 2026' },
]

const moment = (stepId, era, when, title, short, facts, why) => ({ stepId, kind: 'read', parentStepId: 'overview', era, when, title, short, facts, after: [why] })

const MOMENTS = [
  moment('deepmind', 'era-1', '2010', 'DeepMind is founded', 'A London lab sets out to build general learning systems.', [
    { id: 'deepmind-f1', text: 'DeepMind was founded in the UK in November 2010. Google bought it in 2014.', source: WIKI + 'Google_DeepMind', check: 'Founded in the UK on 15 November 2010' },
  ], 'Why it matters: DeepMind went on to build AlphaGo and AlphaFold, two of the moments in this course.'),
  moment('watson', 'era-1', '2011', 'Watson wins Jeopardy!', 'A computer beats two quiz show champions on TV.', [
    { id: 'watson-f1', text: 'In 2011 IBM\'s Watson competed on the quiz show Jeopardy! against champions Brad Rutter and Ken Jennings, and won the $1 million first prize.', source: WIKI + 'IBM_Watson', check: 'winning the first-place prize' },
  ], 'Why it matters: it showed millions of people a computer answering questions asked in everyday language.'),
  moment('alexnet', 'era-1', '2012', 'AlexNet wins ImageNet', 'A deep network trained on graphics chips wins an image contest by a wide margin.', [
    { id: 'alexnet-f1', text: 'AlexNet, by Alex Krizhevsky, Ilya Sutskever and Geoffrey Hinton, won the 2012 ImageNet challenge with a top-5 error rate of 15.3%.', source: WIKI + 'AlexNet', check: 'top-5 error rate of 15.3%' },
  ], 'Why it matters: after this result, deep neural networks trained on graphics chips became the main way to build AI.'),
  moment('gans', 'era-1', '2014', 'GANs: two networks compete', 'A new way to make realistic images.', [
    { id: 'gans-f1', text: 'In June 2014 Ian Goodfellow and colleagues posted Generative Adversarial Networks, which trains two models at once: one makes samples and one judges them.', source: ARXIV + '1406.2661', check: 'simultaneously train two models' },
  ], 'Why it matters: the idea of a maker and a judge training each other led to a wave of image generators.'),
  moment('openai', 'era-1', '2015', 'OpenAI is founded', 'A research lab starts as a nonprofit.', [
    { id: 'openai-f1', text: 'OpenAI was founded in December 2015 as a nonprofit.', source: WIKI + 'OpenAI', check: 'founded in 2015 as a nonprofit' },
  ], 'Why it matters: OpenAI later made the GPT models and ChatGPT, which come up again in this course.'),
  moment('alphago', 'era-1', '2016', 'AlphaGo beats Lee Sedol', 'A program beats a top Go player.', [
    { id: 'alphago-f1', text: 'In March 2016 in Seoul, DeepMind\'s AlphaGo beat top Go player Lee Sedol four games to one.', source: WIKI + 'AlphaGo_versus_Lee_Sedol', check: 'a computer Go program developed by DeepMind' },
  ], 'Why it matters: Go was long thought too hard for computers, so the win was seen around the world.'),
  moment('transformer', 'era-2', '2017', 'The transformer', 'A paper proposes the design most language models now use.', [
    { id: 'transformer-f1', text: 'In June 2017 Ashish Vaswani and colleagues posted Attention Is All You Need, which proposed the Transformer, a network built only on attention.', source: ARXIV + '1706.03762', check: 'the Transformer, based solely on attention mechanisms' },
  ], 'Why it matters: GPT, BERT, Claude and Llama are all built on transformers.'),
  moment('gpt1-bert', 'era-2', '2018', 'GPT-1 and BERT', 'Models learn language from lots of text first, then a task.', [
    { id: 'gpt1-f1', text: 'In June 2018 OpenAI published Improving Language Understanding by Generative Pre-Training, which introduced GPT-1.', source: WIKI + 'GPT-1', check: 'Improving Language Understanding by Generative Pre-Training' },
    { id: 'bert-f1', text: 'In October 2018 Jacob Devlin and colleagues posted BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding.', source: ARXIV + '1810.04805', check: 'Pre-training of Deep Bidirectional Transformers' },
  ], 'Why it matters: training on a lot of text first, then on a task, became the standard recipe.'),
  moment('gpt2', 'era-2', '2019', 'GPT-2 is released in stages', 'A model held back at first, then released in full.', [
    { id: 'gpt2-f1', text: 'OpenAI released GPT-2 in part in February 2019, and the full 1.5-billion-parameter model on November 5, 2019.', source: WIKI + 'GPT-2', check: 'partially released in February 2019' },
  ], 'Why it matters: releasing a model in stages started a public debate about when a model is safe to share.'),
  moment('gpt3', 'era-2', '2020', 'GPT-3 and few-shot learning', 'A much larger model learns new tasks from a few examples.', [
    { id: 'gpt3-f1', text: 'In May 2020 the paper Language Models are Few-Shot Learners introduced GPT-3, a language model with 175 billion parameters.', source: ARXIV + '2005.14165', check: 'an autoregressive language model with 175 billion parameters' },
  ], 'Why it matters: it showed that a large enough model can do a new task from a few examples in the prompt.'),
  moment('alphafold', 'era-2', '2020', 'AlphaFold 2 at CASP14', 'A model predicts the shapes of proteins.', [
    { id: 'alphafold-f1', text: 'At the CASP14 contest in November 2020, AlphaFold 2 predicted protein structures far more accurately than any other entry.', source: WIKI + 'AlphaFold', check: 'much higher than any other entry' },
  ], 'Why it matters: knowing a protein\'s shape helps scientists study disease and design medicines.'),
  moment('anthropic', 'era-2', '2021', 'Anthropic is founded', 'A safety-focused lab starts.', [
    { id: 'anthropic-f1', text: 'Anthropic was founded in January 2021 by former members of OpenAI, including Daniela and Dario Amodei.', source: WIKI + 'Anthropic', check: 'Anthropic was founded by former members of OpenAI' },
  ], 'Why it matters: Anthropic makes the Claude models, which come up in the next era.'),
  moment('chatgpt', 'era-3', '2022', 'ChatGPT', 'A chatbot brings language models to everyone.', [
    { id: 'chatgpt-f1', text: 'OpenAI released ChatGPT on November 30, 2022.', source: WIKI + 'ChatGPT', check: 'Release November 30, 2022' },
  ], 'Why it matters: for most people, this is when AI became something they used every day.'),
  moment('gpt4-claude-llama', 'era-3', '2023', 'GPT-4, Claude and Llama', 'Many strong models arrive in one year.', [
    { id: 'llama-f1', text: 'Meta released its first Llama models in February 2023.', source: WIKI + 'Llama_(language_model)', check: 'released by Meta AI from February 2023' },
    { id: 'gpt4-f1', text: 'OpenAI released GPT-4 on March 14, 2023.', source: WIKI + 'GPT-4', check: 'GPT-4 was released on March 14, 2023' },
    { id: 'claude-f1', text: 'Anthropic released Claude as a chatbot in March 2023.', source: WIKI + 'Claude_(language_model)', check: 'chatbot in March 2023' },
  ], 'Why it matters: people and teams could now choose between several capable models, some with open weights.'),
  moment('eu-ai-act', 'era-3', '2024', 'The EU AI Act', 'The first broad AI law in the European Union.', [
    { id: 'euact-f1', text: 'The EU\'s Artificial Intelligence Act entered into force on August 1, 2024, with its rules applying in stages over the following 6 to 36 months.', source: WIKI + 'Artificial_Intelligence_Act', check: 'The regulation entered into force on 1 August 2024' },
  ], 'Why it matters: teams that build or use AI in Europe now have rules sorted by how risky each use is.'),
  moment('nobel', 'era-3', '2024', 'Nobel prizes for AI work', 'Two Nobel prizes recognize AI research.', [
    { id: 'nobel-f1', text: 'The 2024 Nobel Prize in Physics went to John Hopfield and Geoffrey Hinton for discoveries that enable machine learning with artificial neural networks.', source: 'https://www.nobelprize.org/prizes/physics/2024/summary/', check: 'foundational discoveries and inventions that enable machine learning' },
    { id: 'nobel-f2', text: 'Half of the 2024 Nobel Prize in Chemistry went to Demis Hassabis and John Jumper for protein structure prediction. The other half went to David Baker.', source: 'https://www.nobelprize.org/prizes/chemistry/2024/summary/', check: 'jointly to Demis Hassabis and John Jumper' },
  ], 'Why it matters: AI research was recognized as science that changes other sciences.'),
  moment('mcp', 'era-3', '2024', 'The Model Context Protocol', 'An open standard for connecting AI tools to data.', [
    { id: 'mcp-f1', text: 'Anthropic introduced the Model Context Protocol in November 2024 as an open standard for connecting AI assistants to data and tools.', source: WIKI + 'Model_Context_Protocol', check: 'introduced by Anthropic in November 2024' },
  ], 'Why it matters: one protocol lets many tools plug into many AI apps, which helped agents spread.'),
  moment('deepseek-r1', 'era-3', '2025', 'DeepSeek-R1', 'A reasoning model with open weights shakes the market.', [
    { id: 'deepseek-f1', text: 'DeepSeek launched DeepSeek-R1 on January 20, 2025. The launch was followed by an 18% drop in Nvidia\'s share price on January 27.', source: WIKI + 'DeepSeek', check: 'On 20 January 2025, DeepSeek launched DeepSeek-R1' },
    { id: 'deepseek-f2', text: 'The DeepSeek-R1 paper describes training reasoning in a language model with reinforcement learning.', source: ARXIV + '2501.12948', check: 'Incentivizing Reasoning Capability in LLMs via Reinforcement Learning' },
  ], 'Why it matters: strong reasoning no longer looked limited to a few large labs.'),
  moment('agents', 'era-3', '2025', 'Agents go to work', 'AI tools start doing multi-step work on their own.', [
    { id: 'agents-f1', text: 'Anthropic released Claude Code, an agentic command-line tool for coding tasks, in February 2025.', source: WIKI + 'Claude_(language_model)', check: 'Claude Code, released in February 2025' },
    { id: 'agents-f2', text: 'In December 2025 Anthropic gave the Model Context Protocol to the Agentic AI Foundation, a fund under the Linux Foundation co-founded by Anthropic, Block and OpenAI.', source: WIKI + 'Model_Context_Protocol', check: 'Anthropic donated MCP to the Agentic AI Foundation' },
  ], 'Why it matters: agents that read, plan and act across tools change how teams split up work.'),
]

const fact = (id) => MOMENTS.flatMap((m) => m.facts).find((f) => f.id === id)?.id ?? (() => { throw new Error('ai course: no fact ' + id) })()

const CHECKS = [
  {
    stepId: 'check-era-1', kind: 'check', era: 'era-1', title: 'Check: 2010 to 2016', passMark: 75,
    questions: [
      // a graded timeline, not an order: the gaps between the moments count too (exact year full marks, a year off half)
      placeQuestion('When did each of these happen?', {
        range: [2009, 2017], explain: 'DeepMind 2010, AlexNet 2012, GANs 2014, AlphaGo 2016.', factId: fact('alexnet-f1'),
        chips: [
          { id: 'deepmind', label: 'DeepMind is founded', at: 2010, factId: fact('deepmind-f1') },
          { id: 'alexnet', label: 'AlexNet wins ImageNet', at: 2012, factId: fact('alexnet-f1') },
          { id: 'gans', label: 'The GAN paper is posted', at: 2014, factId: fact('gans-f1') },
          { id: 'alphago', label: 'AlphaGo beats Lee Sedol', at: 2016, factId: fact('alphago-f1') },
        ],
      }),
      { type: 'single', prompt: 'Which TV quiz show did IBM\'s Watson win in 2011?', choices: ['Jeopardy!', 'Who Wants to Be a Millionaire?', 'Wheel of Fortune', 'Family Feud'], answer: 'Jeopardy!', explain: 'Watson beat champions Brad Rutter and Ken Jennings on Jeopardy!.', factId: fact('watson-f1') },
      { type: 'match', prompt: 'What did each system do?', targets: ['Played Go', 'Recognized images', 'Made new samples'], pairs: [{ item: 'AlphaGo', target: 'Played Go', factId: 'alphago-f1' }, { item: 'AlexNet', target: 'Recognized images', factId: 'alexnet-f1' }, { item: 'GANs', target: 'Made new samples', factId: 'gans-f1' }], explain: 'AlphaGo played Go, AlexNet sorted images, and a GAN\'s maker model makes samples.', factId: fact('gans-f1') },
      { type: 'truefalse', prompt: 'OpenAI was founded in 2015 as a nonprofit.', answer: true, explain: 'It was founded in December 2015 as a nonprofit.', factId: fact('openai-f1') },
    ],
  },
  {
    stepId: 'check-era-2', kind: 'check', era: 'era-2', title: 'Check: 2017 to 2021', passMark: 75,
    questions: [
      { type: 'single', prompt: 'Which 2017 paper proposed the Transformer?', choices: ['Attention Is All You Need', 'Generative Adversarial Networks', 'Language Models are Few-Shot Learners', 'Deep Residual Learning'], answer: 'Attention Is All You Need', explain: 'Attention Is All You Need proposed a network built only on attention.', factId: fact('transformer-f1') },
      // every choice is a moment taught before this check (ChatGPT, taught only in era 3, was a choice the learner could not rule out: 2026-12-10 replay)
      { type: 'multi', prompt: 'Which of these came out in 2018?', choices: ['GPT-1', 'BERT', 'GPT-3', 'AlphaFold 2 at CASP14'], answer: ['GPT-1', 'BERT'], explain: 'GPT-1 (June) and BERT (October) are from 2018; GPT-3 and AlphaFold 2 are from 2020.', factId: fact('bert-f1'), factIds: [fact('gpt1-f1'), fact('gpt3-f1'), fact('alphafold-f1')] },
      // to the month: GPT-3 and Anthropic are eight months apart, not a year
      placeQuestion('In which month did each of these happen?', {
        unit: 'month', range: [ym(2018, 7), ym(2021, 6)], explain: 'GPT-2 in February 2019, GPT-3 in May 2020, Anthropic in January 2021.', factId: fact('gpt3-f1'),
        chips: [
          { id: 'gpt2', label: 'GPT-2 is partly released', at: ym(2019, 2), factId: fact('gpt2-f1') },
          { id: 'gpt3', label: 'GPT-3 is introduced', at: ym(2020, 5), factId: fact('gpt3-f1') },
          { id: 'anthropic', label: 'Anthropic is founded', at: ym(2021, 1), factId: fact('anthropic-f1') },
        ],
      }),
      { type: 'truefalse', prompt: 'At CASP14 in 2020, AlphaFold 2 was far more accurate than any other entry.', answer: true, explain: 'Its accuracy was much higher than any other entry.', factId: fact('alphafold-f1') },
    ],
  },
  {
    stepId: 'check-era-3', kind: 'check', era: 'era-3', title: 'Check: 2022 to 2026', passMark: 75,
    questions: [
      { type: 'single', prompt: 'When was ChatGPT released?', choices: ['November 2022', 'March 2023', 'June 2018', 'January 2025'], answer: 'November 2022', explain: 'OpenAI released ChatGPT on November 30, 2022.', factId: fact('chatgpt-f1') },
      placeQuestion('When did each of these happen?', {
        range: [2022, 2026], explain: 'GPT-4 in March 2023, the EU AI Act in August 2024, DeepSeek-R1 in January 2025.', factId: fact('euact-f1'),
        chips: [
          { id: 'gpt4', label: 'GPT-4 is released', at: 2023, factId: fact('gpt4-f1') },
          { id: 'euact', label: 'The EU AI Act enters into force', at: 2024, factId: fact('euact-f1') },
          { id: 'deepseek', label: 'DeepSeek-R1 launches', at: 2025, factId: fact('deepseek-f1') },
        ],
      }),
      { type: 'multi', prompt: 'Who shared the 2024 Nobel Prize in Chemistry for protein structure prediction?', choices: ['Demis Hassabis', 'John Jumper', 'Geoffrey Hinton', 'John Hopfield'], answer: ['Demis Hassabis', 'John Jumper'], explain: 'Hassabis and Jumper won for protein structure prediction; Hinton and Hopfield won the physics prize.', factId: fact('nobel-f2'), factIds: [fact('nobel-f1')] },
      { type: 'truefalse', prompt: 'Claude Code was released in 2023.', answer: false, explain: 'Claude Code was released in February 2025.', factId: fact('agents-f1') },
    ],
  },
]

const RETRO = {
  stepId: 'retro', kind: 'exercise', title: 'Retro: what this means for us', required: false,
  exercise: {
    template: 'retro', mode: 'async', minPeople: 2,
    title: 'Retro: AI and our work',
    prompt: 'Which moment changed your work the most, what are you still unsure about, and what will your team try next?',
    roles: [], injects: [],
  },
}

/** The path, in the order a learner walks it: the overview, then each era's moments and its check, then the retro. */
const steps = [
  {
    stepId: 'overview', kind: 'present', title: 'AI from 2010 to 2026',
    intro: 'Sixteen years of AI in nineteen moments. Open a moment to read more and see its sources, then take the check for its era.',
    closing: 'The story is still being written. A new moment joins this course once a source confirms it.',
    eras: ERAS.map((era) => ({ ...era, heading: `${era.span}: ${era.title}` })),
  },
  ...ERAS.flatMap((era) => [...MOMENTS.filter((m) => m.era === era.id), CHECKS.find((c) => c.era === era.id)]),
  RETRO,
]

export const AI_2010_2026 = Object.freeze({
  slug: 'ai-2010-2026',
  title: 'AI from 2010 to 2026',
  summary: 'A course: the moments and players that made modern AI, an overview deck, a slate per moment with sources, a check per era and a badge.',
  description: 'Watch the overview, open each moment to read what happened and where the facts come from, and pass a short knowledge check after each era to earn the badge. Every dated fact links to the page it comes from. Start the course to walk through it step by step, with questions along the way; your progress, answers and badge are kept for you. Run the closing retro with your team.',
  course: {
    title: 'AI from 2010 to 2026',
    summary: 'The moments and players that made modern AI, from DeepMind and AlexNet to ChatGPT, the EU AI Act and agents. Watch the overview, open each moment, and pass the check for each era.',
    level: 'intro',
    minutes: 105,
    completion: { passMark: 75 },
    badge: { name: 'AI history: 2010 to 2026', color: '#5b3fd6', criteria: 'Opened every moment and passed the knowledge check for each era.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2): exhibits, official videos, artifacts and the learner's feedback in between
  script: aiScript(CHECKS, MOMENTS),
})
