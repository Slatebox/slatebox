// A library course for anyone who builds or runs an app on a language model: how to tell whether it works. Seven
// lessons from vibe checks to fast assertions, reading traces, one expert's pass/fail calls with critiques, an LLM as
// the judge (and its biases), criteria that move as you grade, and the three levels of evaluation and when to run
// each; each with a prediction, estimate, flow or ranking, and a knowledge check; then a certificate of completion.
// The deep AI track's practical course (owner 2026-12-06: double down on AI coursework, latent.space topics in our own
// words).
//
// Rights: nothing is adapted. Every lesson is written in our own words; the practitioners' posts (Hamel Husain's
// "Your AI Product Needs Evals" and his LLM-as-a-judge guide) and Latent Space's coverage of them and of benchmarks are
// CITED for facts, each with a phrase copied from its page as `check`, and linked; quotes are 15 words or fewer and
// named. The two papers (Zheng et al. 2023 on LLM judges, Shankar et al. 2024 on criteria drift) are cited from their
// arXiv abstract pages. No code, no video, no figure is copied. Our own title; "Not affiliated with or endorsed by"
// the authors or Latent Space.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { evalsScript, EVALS_NOT_ENDORSED, EVALS_SOURCES as S } from './evals-for-llm-apps.script.mjs'
import { OTHER_QUESTIONS } from './evals-for-llm-apps.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('beyond-vibes', 'Beyond vibe checks', [
    'Most teams start by trying the app and deciding it feels right. That is a fine first step, and a poor way to ship: the next prompt change can quietly break what felt right yesterday.',
    'An eval is a repeatable way to say whether the app did its job, on your users\' tasks. A public benchmark score says how a model does on someone else\'s tasks; it cannot tell you that.',
  ], [
    { id: 'e-f1', text: 'In one practitioner\'s experience, unsuccessful LLM products almost always share a root cause: a failure to create robust evaluation systems.', source: S.hamelEvals, check: 'a failure to create robust evaluation systems' },
    { id: 'e-f2', text: 'To know whether an AI product works, you need a way to measure success beyond vibe checks.', source: S.hamelEvals, check: 'measure success beyond vibe checks' },
    { id: 'e-f3', text: 'Product evals tailored to your users\' tasks measure something different from general model benchmarks.', source: S.hamelEvals, check: 'which measure something different from general model benchmarks' },
    { id: 'e-f4', text: 'Without evals, fixing one failure mode tends to surface others, like a game of whack-a-mole.', source: S.hamelEvals, check: 'resembling a game of whack-a-mole' },
    { id: 'e-f5', text: 'The loop has three parts: evaluating quality (tests), debugging issues (logging and inspecting data), and changing the system (prompt edits, fine-tuning, code).', source: S.hamelEvals, check: 'Debugging issues (ex: logging & inspecting data)' },
  ]),
  check('check-beyond-vibes', 'Check: beyond vibe checks', [
    { type: 'single', prompt: 'What do failing LLM products most often have in common, in the practitioner\'s experience?', choices: ['No robust evaluation system', 'The wrong model', 'Too short a prompt', 'Too little data'], answer: 'No robust evaluation system', explain: 'Unsuccessful products almost always share a root cause: a failure to create robust evaluation systems.', factId: 'e-f1' },
    { type: 'truefalse', prompt: 'A strong score on a public benchmark shows your app does your users\' tasks well.', answer: false, explain: 'Product evals tailored to your users\' tasks measure something different from general model benchmarks.', factId: 'e-f3' },
    { type: 'match', prompt: 'Which part of the improvement loop is each?', targets: ['Evaluating quality', 'Debugging issues', 'Changing the system'], pairs: [{ item: 'Tests', target: 'Evaluating quality', factId: 'e-f5' }, { item: 'Logging and inspecting data', target: 'Debugging issues', factId: 'e-f5' }, { item: 'Prompt edits, fine-tuning, code', target: 'Changing the system', factId: 'e-f5' }], explain: 'Evaluate (tests), debug (logs and data), change (prompts, fine-tuning, code).', factId: 'e-f5' },
  ]),
  lesson('assertions', 'Level 1: fast assertions on every change', [
    'Start with checks a computer can make without judgment: the reply is valid JSON, a required field is filled, no internal id leaks, the tool call names a real tool.',
    'They are cheap, so run them on every change, like unit tests. They catch the boring breakages early, so people can spend their attention on what needs judgment: whether the tone suits an upset customer, or a summary is faithful, takes a person, or a judge checked against one.',
  ], [
    { id: 'e-f6', text: 'Unit tests for LLMs are assertions, like the ones you would write in pytest.', source: S.hamelEvals, check: 'Unit tests for LLMs are assertions' },
    { id: 'e-f7', text: 'These assertions should run fast and cheaply, so they can run every time the code changes.', source: S.hamelEvals, check: 'these assertions should run fast and cheaply' },
  ]),
  check('check-assertions', 'Check: fast assertions', [
    { type: 'single', prompt: 'When do Level 1 assertions run?', choices: ['On every code change', 'Once a quarter', 'Only after launch', 'Only when users complain'], answer: 'On every code change', explain: 'They are fast and cheap, so they run on every code change.', factId: 'e-f7' },
    treeQuestion('Which checks can a plain assertion make, and which need judgment?', {
      root: 'A check on a reply',
      parents: [
        { id: 'assert', label: 'An assertion can' },
        { id: 'judge', label: 'Needs judgment' },
      ],
      cards: [
        { id: 'json', label: 'The reply parses as JSON', under: 'assert', factId: 'e-f6' },
        { id: 'uuid', label: 'No internal id in the text', under: 'assert', factId: 'e-f6' },
        { id: 'tone', label: 'The tone suits an upset customer', under: 'judge', factId: 'e-f2' },
        { id: 'faithful', label: 'The summary is faithful', under: 'judge', factId: 'e-f2' },
      ],
      explain: 'Anything code can test exactly is an assertion; tone and faithfulness need a person, or a judge checked against one.', factId: 'e-f6',
    }),
    { type: 'truefalse', prompt: 'Because they are cheap, assertions suit every code change.', answer: true, explain: 'They should run fast and cheaply, every time the code changes.', factId: 'e-f7' },
  ]),
  lesson('look-at-data', 'Read the traces', [
    'A trace is the full record of one run: the input, every prompt, tool call and output. Log them all, and make reading them easy.',
    'Most real failures are found by a person reading a sample of traces, naming what went wrong, counting how often each kind happens, then fixing the most common kind first and checking again. Tools help you read; they do not read for you.',
  ], [
    { id: 'e-f9', text: 'Latent Space, quoting the practitioner: you must remove all friction from the process of looking at data.', source: S.latentEvals, check: 'You must remove all friction from the process of looking at data' },
    { id: 'e-f10', text: 'Level 2 begins with logging traces and looking at them.', source: S.hamelEvals, check: 'Logging Traces' },
    { id: 'e-f11', text: 'Latent Space summed up the problem: AI teams have too much data they don\'t trust and don\'t use.', source: S.latentJudge, check: 'AI teams have too much data they don\'t trust and don\'t use' },
    { id: 'e-f12', text: 'In the LLM-as-a-judge guide, error analysis (classifying traces by what went wrong) is its own step.', source: S.hamelJudge, check: 'Perform Error Analysis' },
  ]),
  check('check-look-at-data', 'Check: read the traces', [
    { type: 'single', prompt: 'What does the practitioner say to do about looking at your data?', choices: ['Remove all friction from it', 'Leave it to a vendor\'s tool', 'Do it once before launch', 'Skip it if the metrics look fine'], answer: 'Remove all friction from it', explain: 'You must remove all friction from the process of looking at data.', factId: 'e-f9' },
    { type: 'order', prompt: 'Error analysis, in order:', items: ['Log every trace', 'Read a sample of traces', 'Name and count the failure kinds', 'Fix the most common, then re-check'], explain: 'Log, read, classify and count, then fix what matters most and check again.', factId: 'e-f12' },
    { type: 'match', prompt: 'Which word names each?', targets: ['The full record of one run', 'An exact check in code', 'Naming and counting failure kinds'], pairs: [{ item: 'A trace', target: 'The full record of one run', factId: 'e-f10' }, { item: 'An assertion', target: 'An exact check in code', factId: 'e-f6' }, { item: 'Error analysis', target: 'Naming and counting failure kinds', factId: 'e-f12' }], explain: 'Log traces, check what code can with assertions, and find the rest by error analysis.', factId: 'e-f12' },
  ]),
  lesson('pass-fail', 'One expert, pass or fail, with a critique', [
    'Pick the one person whose judgment defines good for this product, and have them grade real outputs. One clear voice beats a committee that never agrees.',
    'Grade pass or fail, not 1 to 5, and write a short critique saying why. The critiques are the real asset: they become the rules, and the examples a judge learns from.',
  ], [
    { id: 'e-f13', text: 'The first step of building an LLM judge is to find the principal domain expert.', source: S.hamelJudge, check: 'Find The Principal Domain Expert' },
    { id: 'e-f14', text: 'The guide advises not to stray from binary pass/fail judgments when starting out.', source: S.hamelJudge, check: 'Don\'t stray from binary pass/fail judgments when starting out' },
    { id: 'e-f15', text: 'Uncalibrated 1 to 5 scales across many dimensions are a common mistake: nobody can say what makes a 3 versus a 4.', source: S.hamelJudge, check: 'What makes something a 3 versus a 4?' },
    { id: 'e-f16', text: 'The expert makes pass/fail judgments with critiques that explain them.', source: S.hamelJudge, check: 'Make Pass/Fail Judgments with Critiques' },
  ]),
  check('check-pass-fail', 'Check: pass or fail, with a critique', [
    { type: 'single', prompt: 'Who should grade first?', choices: ['The one principal domain expert', 'A crowd of random raters', 'The model itself', 'Whoever has time'], answer: 'The one principal domain expert', explain: 'Step 1 is to find the principal domain expert.', factId: 'e-f13' },
    { type: 'truefalse', prompt: 'Starting out, a 1 to 5 score per dimension gives clearer results than pass or fail.', answer: false, explain: 'Uncalibrated 1 to 5 scales are unclear (what makes a 3 versus a 4?); start with pass or fail.', factId: 'e-f15' },
    { type: 'match', prompt: 'What does each part of a grade give you?', targets: ['A clear yes or no', 'The reason, in words', 'The definition of good'], pairs: [{ item: 'Pass or fail', target: 'A clear yes or no', factId: 'e-f14' }, { item: 'The critique', target: 'The reason, in words', factId: 'e-f16' }, { item: 'The expert', target: 'The definition of good', factId: 'e-f13' }], explain: 'Binary calls are clear, critiques say why, and the principal expert is whose judgment counts.', factId: 'e-f16' },
  ]),
  lesson('llm-judge', 'An LLM as the judge', [
    'Once the expert\'s calls and critiques exist, an LLM can be prompted with them to grade at scale. Then grade the judge: how often does it agree with the expert, on cases it was not shown?',
    'Judges have known biases, such as preferring the first answer shown, the longer one, or their own. Some practitioners distrust them for open-ended work; keep measuring yours against people.',
  ], [
    { id: 'e-f17', text: 'In a 2023 study, strong LLM judges like GPT-4 matched human preferences with over 80% agreement, the same level as between humans.', source: S.mtBench, check: 'achieving over 80% agreement, the same level of agreement between humans' },
    { id: 'e-f18', text: 'The same study names position, verbosity and self-enhancement biases in LLM judges.', source: S.mtBench, check: 'position, verbosity, and self-enhancement biases' },
    { id: 'e-f19', text: 'Track the correlation between model-based and human evaluation to decide how much you can rely on automatic evaluation.', source: S.latentEvals, check: 'track the correlation between model-based and human evaluation' },
    { id: 'e-f20', text: 'The guide tracked agreement rates over time while improving the judge\'s prompt.', source: S.hamelJudge, check: 'I also tracked agreement rates over time' },
    { id: 'e-f21', text: 'Agreement alone was a fair measure there only because the dataset was roughly balanced between passes and fails.', source: S.hamelJudge, check: 'because our dataset was roughly balanced' },
    { id: 'e-f22', text: 'On Latent Space, a benchmarks maintainer argued that LLMs are not good judges.', source: S.latentBenchmarks, check: 'LLMs aren\'t good judges' },
  ]),
  check('check-llm-judge', 'Check: an LLM as the judge', [
    { type: 'single', prompt: 'How do you know whether to trust an LLM judge?', choices: ['Measure how often it agrees with your expert', 'Ask it how confident it is', 'Use the biggest model', 'Trust it once the prompt is long'], answer: 'Measure how often it agrees with your expert', explain: 'Track the correlation between model-based and human evaluation.', factId: 'e-f19' },
    estimateQuestion('In the 2023 study, how often did a strong LLM judge agree with human preferences?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 80, tolerance: { kind: 'abs', full: 5, half: 15 },
      explain: 'Over 80%: about the level at which humans agree with each other.', factId: 'e-f17',
    }),
    treeQuestion('Which bias does each judge habit show?', {
      root: 'A judge\'s habit',
      parents: [
        { id: 'position', label: 'Position bias' },
        { id: 'verbosity', label: 'Verbosity bias' },
        { id: 'self', label: 'Self-enhancement' },
      ],
      cards: [
        { id: 'first', label: 'Prefers the answer shown first', under: 'position', factId: 'e-f18' },
        { id: 'longer', label: 'Prefers the longer answer', under: 'verbosity', factId: 'e-f18' },
        { id: 'own', label: 'Prefers its own answer', under: 'self', factId: 'e-f18' },
      ],
      explain: 'Position, verbosity and self-enhancement: swap the order, control length, and avoid grading a model with itself.', factId: 'e-f18',
    }),
  ]),
  lesson('criteria-drift', 'Your criteria will move', [
    'You cannot write the perfect rubric first. Grading real outputs shows you what you care about, and that changes the rubric. Plan for it.',
    'Researchers call this criteria drift: you need criteria to grade outputs, but grading outputs is how you find your criteria. So build the judge in rounds: grade, write critiques, prompt the judge with them, compare, and update both the rubric and the judge when the expert changes their mind.',
  ], [
    { id: 'e-f23', text: 'A 2024 study names criteria drift: users need criteria to grade outputs, but grading outputs helps users define criteria.', source: S.validators, check: 'users need criteria to grade outputs, but grading outputs helps users define criteria' },
    { id: 'e-f24', text: 'The guide builds the LLM judge iteratively.', source: S.hamelJudge, check: 'Build Your LLM as A Judge, Iteratively' },
    { id: 'e-f25', text: 'Latent Space singled out the guide\'s strong recommendation of critique shadowing: the judge learns from the expert\'s graded examples and critiques.', source: S.latentJudge, check: 'strong recommendation of critique shadowing' },
  ]),
  check('check-criteria-drift', 'Check: criteria move', [
    { type: 'single', prompt: 'What is criteria drift?', choices: ['Grading outputs changes what you think good means', 'A judge slowly getting worse', 'Users leaving the app', 'A model update breaking prompts'], answer: 'Grading outputs changes what you think good means', explain: 'You need criteria to grade, but grading helps you define the criteria.', factId: 'e-f23' },
    slotQuestion('Building a judge by critique shadowing, step by step:', {
      slots: [
        { id: 'expert', label: 'First', caption: 'Find the principal domain expert.' },
        { id: 'grade', label: 'Then', caption: 'The expert grades real outputs pass or fail, with critiques.' },
        { id: 'judge', label: 'Then', caption: 'Prompt an LLM judge with those examples and critiques.' },
        { id: 'compare', label: 'Finally', caption: 'Compare it with the expert; revise and repeat.' },
      ],
      pieces: [
        { id: 'p-expert', label: 'Find the expert', slot: 'expert', factId: 'e-f13' },
        { id: 'p-grade', label: 'Pass/fail with critiques', slot: 'grade', factId: 'e-f16' },
        { id: 'p-judge', label: 'Prompt the judge', slot: 'judge', factId: 'e-f25' },
        { id: 'p-compare', label: 'Measure agreement, iterate', slot: 'compare', factId: 'e-f24' },
      ],
      decoys: ['Pick a 1 to 10 scale'],
      explain: 'Expert, graded critiques, a judge prompted with them, then agreement checks in rounds.', factId: 'e-f25',
    }),
    { type: 'truefalse', prompt: 'A well-written rubric, done before any grading, will not need to change.', answer: false, explain: 'Criteria drift: grading outputs helps you define the criteria, so the rubric moves.', factId: 'e-f23' },
  ]),
  lesson('three-levels', 'Three levels, and when to run each', [
    'Level 1 is the cheap assertions; Level 2 is people and judges grading traces; Level 3 is A/B tests with real users. Each costs more than the one before.',
    'So run them at different speeds: assertions on every change, human and model grading on a schedule, A/B tests when the product changes in a big way.',
  ], [
    { id: 'e-f26', text: 'There are three levels of evaluation to consider: unit tests, human and model eval, and A/B testing.', source: S.hamelEvals, check: 'There are three levels of evaluation to consider' },
    { id: 'e-f27', text: 'Level 3 is A/B testing.', source: S.hamelEvals, check: 'Level 3: A/B Testing' },
    { id: 'e-f28', text: '"Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena" was submitted to arXiv on 9 June 2023.', source: S.mtBench, check: 'Submitted on 9 Jun 2023' },
    { id: 'e-f29', text: '"Your AI Product Needs Evals" was published on 29 March 2024.', source: S.hamelEvals, check: 'Published March 29, 2024' },
    { id: 'e-f30', text: '"Who Validates the Validators?" was submitted to arXiv on 18 April 2024.', source: S.validators, check: 'Submitted on 18 Apr 2024' },
    { id: 'e-f31', text: 'The LLM-as-a-judge guide was published on 29 October 2024.', source: S.hamelJudge, check: 'Published October 29, 2024' },
    { id: 'e-f8', text: 'One cadence: Level 1 evals on every code change, Level 2 on a set cadence, Level 3 only after significant product changes.', source: S.hamelEvals, check: 'I often run Level 1 evals on every code change, Level 2 on a set cadence and Level 3 only after significant product changes' },
  ]),
  check('check-three-levels', 'Check: three levels', [
    { type: 'single', prompt: 'Which level is A/B testing with real users?', choices: ['Level 3', 'Level 1', 'Level 2', 'It is not a level'], answer: 'Level 3', explain: 'Level 1 unit tests, Level 2 human and model eval, Level 3 A/B testing.', factId: 'e-f27' },
    { type: 'order', prompt: 'From cheapest to costliest:', items: ['Level 1: assertions', 'Level 2: human and model grading', 'Level 3: A/B tests'], explain: 'Each level costs more than the one before, so each runs less often.', factId: 'e-f26' },
    // when each level runs, the lesson's point (2026-12-10 replay: a timeline of four publication months was date
    // trivia the lesson never explained, and its two judge labels were easy to swap)
    { type: 'match', prompt: 'When does each level run?', targets: ['On every code change', 'On a set cadence', 'After significant product changes'], pairs: [{ item: 'Level 1: assertions', target: 'On every code change', factId: 'e-f8' }, { item: 'Level 2: human and model grading', target: 'On a set cadence', factId: 'e-f8' }, { item: 'Level 3: A/B tests', target: 'After significant product changes', factId: 'e-f8' }], explain: 'Cheap checks run on every change, grading runs on a schedule, and A/B tests wait for a big product change.', factId: 'e-f8' },
  ]),
]

export const EVALS_FOR_LLM_APPS = Object.freeze({
  slug: 'evals-for-llm-apps',
  title: 'Evals: how to tell if an LLM app works',
  summary: 'A course: beyond vibe checks, fast assertions, reading traces, pass/fail with critiques, LLM judges and their biases, criteria drift, three levels.',
  description: `Seven lessons on evaluating an app built on a language model, written in our own words from practitioners' posts, Latent Space's coverage and two papers, each cited and linked. About 60 minutes on the slate. No code needed. Pass each check to earn a certificate of completion. ${EVALS_NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Evals: how to tell if an LLM app works',
    summary: 'Assertions, traces, one expert\'s pass/fail calls with critiques, LLM judges checked against people, and when to run each level. Pass each check to earn the badge.',
    level: 'core',
    minutes: 60,
    completion: { passMark: 80 },
    badge: { name: 'Evals for LLM apps', color: '#0f766e', criteria: 'Worked through every lesson and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: evalsScript(steps),
})
