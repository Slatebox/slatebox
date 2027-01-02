// The second and third questions of AI from 2010 to 2026's badge checks (other-questions.mjs has the rules).
import { match, pick, picks, place, says } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-era-1': [
    [
      place('In which year did each of these happen?', [
        ['DeepMind starts in the UK', 2010, 'deepmind-f1'], ['A network with a 15.3% error rate wins ImageNet', 2012, 'alexnet-f1'],
        ['Google buys DeepMind', 2014, 'deepmind-f1'], ['Lee Sedol loses four games to one', 2016, 'alphago-f1'],
      ], 'DeepMind started in 2010 and Google bought it in 2014. AlexNet won in 2012, and Lee Sedol lost to AlphaGo in 2016.'),
      place('Put each moment on its year.', [
        ['The lab behind AlphaGo is founded', 2010, 'deepmind-f1'], ['Krizhevsky, Sutskever and Hinton win ImageNet', 2012, 'alexnet-f1'],
        ['Goodfellow posts the maker and judge idea', 2014, 'gans-f1'], ['AlphaGo plays its match in Seoul', 2016, 'alphago-f1'],
      ], 'DeepMind, the lab behind AlphaGo, dates from 2010, AlexNet\'s win from 2012, the GAN paper from 2014 and the Seoul match from 2016.'),
    ],
    [
      pick('Whom did IBM\'s Watson beat on Jeopardy! in 2011?', ['Garry Kasparov and Lee Sedol', '*Brad Rutter and Ken Jennings', 'Ilya Sutskever and Geoffrey Hinton', 'Alex Krizhevsky and Ian Goodfellow'], 'Watson beat the show\'s champions Brad Rutter and Ken Jennings.'),
      pick('What did IBM\'s Watson win in 2011?', ['The ImageNet challenge', 'A match of Go in Seoul', '*The first prize on a quiz show', 'A contest in protein folding'], 'Watson won the $1 million first prize on Jeopardy!.'),
    ],
    [
      match('Who made each one?', ['DeepMind', 'Ian Goodfellow and colleagues', 'Krizhevsky, Sutskever and Hinton'], [
        ['AlexNet', 'Krizhevsky, Sutskever and Hinton', 'alexnet-f1'], ['AlphaGo', 'DeepMind', 'alphago-f1'], ['GANs', 'Ian Goodfellow and colleagues', 'gans-f1'],
      ], 'AlexNet is by Krizhevsky, Sutskever and Hinton, AlphaGo by DeepMind, and GANs by Goodfellow and colleagues.'),
      match('Which description fits each one?', ['Trains two models at once', 'Won four games to one', 'Had a top-5 error rate of 15.3%'], [
        ['AlphaGo', 'Won four games to one', 'alphago-f1'], ['GANs', 'Trains two models at once', 'gans-f1'], ['AlexNet', 'Had a top-5 error rate of 15.3%', 'alexnet-f1'],
      ], 'AlphaGo beat Lee Sedol four to one, a GAN trains a maker and a judge at once, and AlexNet\'s error rate was 15.3%.'),
    ],
    [
      says(false, 'OpenAI began as a company that sold its shares to the public.', 'It was founded in December 2015 as a nonprofit.'),
      says(true, 'OpenAI already existed when 2016 began.', 'It was founded in December 2015.'),
    ],
  ],
  'check-era-2': [
    [
      pick('What is the Transformer of 2017 built on?', ['Two networks that compete', 'Games it plays against itself', '*Attention alone', 'Rules written by hand'], 'The paper proposed a network built only on attention.'),
      pick('Who posted the paper that proposed the Transformer?', ['Ian Goodfellow and colleagues', 'Jacob Devlin and colleagues', 'Alex Krizhevsky and colleagues', '*Ashish Vaswani and colleagues'], 'Ashish Vaswani and colleagues posted Attention Is All You Need in June 2017.'),
    ],
    [
      picks('Which of these came out in 2020?', ['*GPT-3', 'BERT', '*AlphaFold 2 at CASP14', 'GPT-1'], 'GPT-3 came in May 2020 and AlphaFold 2 in November 2020. GPT-1 and BERT are from 2018.'),
      picks('Which of these came out in October or November of their year?', ['GPT-1', '*AlphaFold 2 at CASP14', 'GPT-3', '*BERT'], 'BERT came in October 2018 and AlphaFold 2 in November 2020. GPT-1 came in June 2018 and GPT-3 in May 2020.'),
    ],
    [
      place('Which month does each of these belong to?', [
        ['The full GPT-2 model is released', '2019-11', 'gpt2-f1'], ['GPT-3, with 175 billion parameters, appears', '2020-05', 'gpt3-f1'], ['Former OpenAI members found Anthropic', '2021-01', 'anthropic-f1'],
      ], 'All of GPT-2 came in November 2019, GPT-3 with its 175 billion parameters in May 2020, and Anthropic in January 2021.'),
      place('Put each release on its month.', [
        ['OpenAI releases only part of GPT-2', '2019-02', 'gpt2-f1'], ['OpenAI releases all of GPT-2', '2019-11', 'gpt2-f1'], ['The paper on few-shot learners introduces GPT-3', '2020-05', 'gpt3-f1'],
      ], 'GPT-2 came in part in February 2019 and in full in November 2019. The GPT-3 paper came in May 2020.'),
    ],
    [
      says(false, 'At CASP14, several entries were about as accurate as AlphaFold 2.', 'AlphaFold 2 was far more accurate than any other entry.'),
      says(true, 'What AlphaFold 2 predicted at CASP14 was the structure of proteins.', 'CASP14, in November 2020, was a contest in predicting protein structures.'),
    ],
  ],
  'check-era-3': [
    [
      pick('Which lab released ChatGPT?', ['DeepMind', 'Anthropic', '*OpenAI', 'DeepSeek'], 'OpenAI released ChatGPT on November 30, 2022.'),
      pick('What came out on November 30, 2022?', ['GPT-4', 'Claude Code', 'DeepSeek-R1', '*ChatGPT'], 'OpenAI released ChatGPT that day. GPT-4 followed in March 2023.'),
    ],
    [
      place('In which month did each of these happen?', [
        ['GPT-4 is released', '2023-03', 'gpt4-f1'], ['The EU AI Act enters into force', '2024-08', 'euact-f1'], ['DeepSeek-R1 launches', '2025-01', 'deepseek-f1'],
      ], 'GPT-4 in March 2023, the EU AI Act in August 2024, DeepSeek-R1 in January 2025.', { unit: 'month', range: ['2022-10', '2025-09'] }),
      place('Put each headline on its year.', [
        ['OpenAI ships GPT-4', 2023, 'gpt4-f1'], ['Europe\'s AI law takes effect, in stages', 2024, 'euact-f1'], ['Nvidia drops 18% after a new model\'s launch', 2025, 'deepseek-f1'],
      ], 'GPT-4 came in 2023 and the EU AI Act entered into force in 2024. Nvidia\'s 18% drop followed DeepSeek-R1 in January 2025.'),
    ],
    [
      picks('Who shared the 2024 Nobel Prize in Physics?', ['David Baker', '*Geoffrey Hinton', 'Demis Hassabis', '*John Hopfield'], 'Hopfield and Hinton won it for work that enables machine learning with artificial neural networks.'),
      picks('Which of these people shared the 2024 Nobel Prize in Chemistry?', ['Geoffrey Hinton', 'John Hopfield', '*David Baker', '*John Jumper'], 'Half went to Demis Hassabis and John Jumper, the other half to David Baker. Hinton and Hopfield won the physics prize.'),
    ],
    [
      says(true, 'Claude Code is a command-line tool for coding tasks.', 'Anthropic released it in February 2025 as an agentic command-line tool for coding.'),
      says(false, 'Claude Code was released by OpenAI.', 'Anthropic released Claude Code, in February 2025.'),
    ],
  ],
})
