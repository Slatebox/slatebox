// The guided script of "Evals: how to tell if an LLM app works" (course v2, camera 2; imports/api/common/learn/
// course-script.mjs has the schema): a section per lesson, each with its exhibit (the posts and papers the lesson cites,
// one short named quote where it helps), the learner's own prediction, estimate, flow, ranking or stance, and the
// lesson's knowledge check.
//
// Every interactive step names what it teaches and uses the component that shows it best: a prediction after the
// whack-a-mole story, a spectrum on trusting an agent judge, a flow for critique shadowing, rankings of what to
// build first, spectrums for where the learner's team stands today. Every graded truth names its fact
// (evals-for-llm-apps.mjs); every fact names its page. Quotes are 15 words or fewer, verbatim, each named. Art is the
// app's own kit; no logo.
import { estimate, pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-beyond-vibes', 'c-check-beyond-vibes', 'x-assertions', 'c-check-assertions', 'x-look-at-data'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-beyond-vibes': ['e-f1', 'e-f2', 'e-f3', 'e-f4', 'e-f5'],
  'x-assertions': ['e-f6', 'e-f7'],
  'x-look-at-data': ['e-f9', 'e-f10', 'e-f12'],
  'x-pass-fail': ['e-f13', 'e-f14', 'e-f15', 'e-f16'],
  'x-llm-judge': ['e-f17', 'e-f18', 'e-f19', 'e-f20'],
  'x-criteria-drift': ['e-f23', 'e-f24', 'e-f25'],
  'x-three-levels': ['e-f26', 'e-f27', 'e-f8'],
})

export const EVALS_VERIFIED = '2026-12-06'
export const EVALS_NOT_ENDORSED = 'Not affiliated with or endorsed by Hamel Husain, Latent Space, or the papers\' authors.'
/** The pages the course cites (facts and short quotes only; nothing adapted). */
export const EVALS_SOURCES = Object.freeze({
  hamelEvals: 'https://hamel.dev/blog/posts/evals/',
  hamelJudge: 'https://hamel.dev/blog/posts/llm-judge/',
  latentEvals: 'https://latent.space/p/ainews-legacy-24-03-29-ainews-evals-based-ai-engineering/',
  latentJudge: 'https://latent.space/p/ainews-legacy-24-10-30-ainews-creating-a-llm-as-a-judge/',
  latentBenchmarks: 'https://latent.space/p/benchmarks-201/',
  mtBench: 'https://arxiv.org/abs/2306.05685',
  validators: 'https://arxiv.org/abs/2404.12272',
})
const S = EVALS_SOURCES

// Calm grounds, one accent per lesson: the deep AI track's palettes, each already checked by the course-page contrast
// test (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Evals for LLM apps', span: 'Seven lessons', palette: { bg: '#06201a', bg2: '#0e3b31', ink: '#eafaf3', accent: '#5dfdb0', accent2: '#ffb86b', muted: '#a8d3c4' } },
  { id: 'vibes', title: 'Beyond vibe checks', span: 'Lesson 1', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'assert', title: 'Fast assertions', span: 'Lesson 2', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'traces', title: 'Read the traces', span: 'Lesson 3', palette: { bg: '#1d1406', bg2: '#3a2a0e', ink: '#fff6e6', accent: '#ffc94d', accent2: '#7cc7ff', muted: '#dcc9a6' } },
  { id: 'expert', title: 'Pass or fail', span: 'Lesson 4', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'judge', title: 'An LLM as the judge', span: 'Lesson 5', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'drift', title: 'Criteria move', span: 'Lesson 6', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
  { id: 'levels', title: 'Three levels', span: 'Lesson 7', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
]

const article = (id, title, org, date, url, check) => ({ id, type: 'article', title, org, date, venue: org, url, verifiedAt: EVALS_VERIFIED, check })
const paper = (id, title, authors, date, url, check) => ({ id, type: 'paper', title, authors, date, venue: 'arXiv', url, verifiedAt: EVALS_VERIFIED, check })
const A = {
  needsEvals: article('needs-evals', 'Your AI Product Needs Evals', 'Hamel Husain', '2024-03', S.hamelEvals, 'Your AI Product Needs Evals'),
  judgeGuide: article('judge-guide', 'Using LLM-as-a-Judge For Evaluation: A Complete Guide', 'Hamel Husain', '2024-10', S.hamelJudge, 'Find The Principal Domain Expert'),
  latentEvals: article('latent-evals', 'Evals-based AI Engineering', 'Latent Space', '2024-03', S.latentEvals, 'Evals-based AI Engineering'),
  latentJudge: article('latent-judge', 'Creating a LLM-as-a-Judge', 'Latent Space', '2024-10', S.latentJudge, 'Creating a LLM-as-a-Judge'),
  latentBench: article('latent-benchmarks', 'Benchmarks 201', 'Latent Space', '2024-07', S.latentBenchmarks, 'Benchmarks 201'),
  mtBench: paper('mt-bench', 'Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena', 'Zheng, Chiang, Sheng et al.', '2023-06', S.mtBench, 'Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena'),
  validators: paper('validators', 'Who Validates the Validators?', 'Shankar, Zamfirescu-Pereira, Hartmann et al.', '2024-04', S.validators, 'Who Validates the Validators?'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: EVALS_VERIFIED })

/** The script, given the course's path steps (lessons with their facts, checks). */
export function evalsScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`evals script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    vibes: exhibit('beyond-vibes', 'vibes', lesson('beyond-vibes').title, 'March 2024', 'road-ahead', 'A road ahead: past the demo, toward a product that keeps working.', [A.needsEvals, A.latentEvals], {
      ...notes('beyond-vibes'),
      quote: quote('a failure to create robust evaluation systems', 'Hamel Husain, Your AI Product Needs Evals', S.hamelEvals),
      beforeAfter: { before: 'It feels right', after: 'It passes the evals, on our users\' tasks' },
    }),
    assert: exhibit('assertions', 'assert', lesson('assertions').title, 'Every change', 'science-lab', 'A workbench of quick tests, run on every change.', [A.needsEvals], {
      ...notes('assertions'),
      beforeAfter: { before: 'A broken reply found by a user', after: 'A failed assertion found on commit' },
      buildsOn: [{ id: 'x-beyond-vibes', label: 'Beyond the vibe check' }],
    }),
    traces: exhibit('look-at-data', 'traces', lesson('look-at-data').title, 'Every week', 'data-cloud', 'Linked points: every run logged, every trace readable.', [A.latentEvals, A.latentJudge, A.judgeGuide], {
      ...notes('look-at-data'),
      quote: quote('You must remove all friction from the process of looking at data', 'Latent Space, quoting Your AI Product Needs Evals', S.latentEvals),
      buildsOn: [{ id: 'x-assertions', label: 'What code cannot check' }],
    }),
    expert: exhibit('pass-fail', 'expert', lesson('pass-fail').title, 'Step 1 to 3', 'team-meeting', 'A table of people around one expert, grading together.', [A.judgeGuide, A.latentJudge], {
      ...notes('pass-fail'),
      beforeAfter: { before: 'Tone: 3 of 5', after: 'Fail: it promised a refund we do not offer' },
      buildsOn: [{ id: 'x-look-at-data', label: 'The traces to grade' }],
    }),
    judge: exhibit('llm-judge', 'judge', lesson('llm-judge').title, 'June 2023', 'civic-building', 'A courthouse: the judge is judged too.', [A.mtBench, A.judgeGuide, A.latentBench], {
      ...notes('llm-judge'),
      quote: quote('achieving over 80% agreement, the same level of agreement between humans', 'Zheng et al., Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena', S.mtBench),
      buildsOn: [{ id: 'x-pass-fail', label: 'The expert\'s critiques' }],
    }),
    drift: exhibit('criteria-drift', 'drift', lesson('criteria-drift').title, 'April 2024', 'growth-summit', 'A winding path up: the goal comes into focus as you climb.', [A.validators, A.latentJudge, A.judgeGuide], {
      ...notes('criteria-drift'),
      quote: quote('users need criteria to grade outputs, but grading outputs helps users define criteria', 'Shankar et al., Who Validates the Validators?', S.validators),
      buildsOn: [{ id: 'x-llm-judge', label: 'Keep the judge honest' }],
    }),
    levels: exhibit('three-levels', 'levels', lesson('three-levels').title, 'Every release', 'city-skyline', 'A skyline in three tiers: cheap checks below, real users on top.', [A.needsEvals, A.mtBench, A.validators, A.judgeGuide], {
      ...notes('three-levels'),
      beforeAfter: { before: 'One big test before launch', after: 'Assertions every change, grading every week, A/B tests per big change' },
      buildsOn: [{ id: 'x-criteria-drift', label: 'Judges, in rounds' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'beyond-vibes', 'A Slatebox course', 'Evals: how to tell if an LLM app works', { scene: 'eval-gauge', alt: 'A gauge and a scorecard of passes and fails: proof, not vibes.' },
      'Seven lessons from vibe checks to assertions, traces, one expert\'s pass/fail calls, LLM judges and the three levels of evaluation, in our own words from practitioners\' posts, Latent Space\'s coverage and two papers.'),
    spectrum('q-start-confidence', 'beyond-vibes', 'opening', 'Before we start: how sure are you that your team could prove its LLM app got better after a change?', ['Not at all', 'We have the numbers'], { title: 'How sure are you?' }),
    // ---- lesson 1
    chapter('ch-vibes', 'vibes', 'beyond-vibes', 'Lesson 1', 'Beyond vibe checks', { scene: 'road-ahead', alt: 'A road ahead.' }),
    X.vibes,
    predict('q-predict-whack', 'beyond-vibes', 'vibes', 'A team with no evals patches its prompt to fix one complaint. What most often happens next?',
      ['A different failure shows up', 'The app is fixed for good', 'Nothing changes', 'Users stop complaining'],
      'A different failure shows up',
      'Without evals, fixing one failure mode tends to surface another: a game of whack-a-mole. Evals let you see everything a change moves.',
      'e-f4', [A.needsEvals.url]),
    eraCheck('vibes', 'check-beyond-vibes', 'Check: beyond vibe checks'),
    // ---- lesson 2
    chapter('ch-assert', 'assert', 'assertions', 'Lesson 2', 'Level 1: fast assertions on every change', { scene: 'science-lab', alt: 'A workbench.' }),
    rank('q-rank-assertions', 'assertions', 'assert', 'For your own app, which assertion would you write first?', ['The reply is valid JSON', 'No internal ids in the text', 'Every tool call names a real tool', 'Replies stay under a length limit'], { direction: 'first to write', teaches: 'priority', title: 'Rank it' }),
    X.assert,
    eraCheck('assert', 'check-assertions', 'Check: fast assertions'),
    // ---- lesson 3
    chapter('ch-traces', 'traces', 'look-at-data', 'Lesson 3', 'Read the traces', { scene: 'data-cloud', alt: 'Linked points.' }),
    spectrum('q-traces-today', 'look-at-data', 'traces', 'How often does someone on your team read raw traces today?', ['Never', 'Every day']),
    X.traces,
    eraCheck('traces', 'check-look-at-data', 'Check: read the traces'),
    // ---- lesson 4
    chapter('ch-expert', 'expert', 'pass-fail', 'Lesson 4', 'One expert, pass or fail, with a critique', { scene: 'team-meeting', alt: 'A table of people.' }),
    spectrum('q-who-decides', 'pass-fail', 'expert', 'On your team, how clear is it whose judgment defines a good answer?', ['Nobody knows', 'One clear person']),
    X.expert,
    eraCheck('expert', 'check-pass-fail', 'Check: pass or fail, with a critique'),
    // ---- lesson 5
    chapter('ch-judge', 'judge', 'llm-judge', 'Lesson 5', 'An LLM as the judge', { scene: 'civic-building', alt: 'A courthouse.' }),
    // where you stand before the study's number: an opinion, nothing to get right (the badge check asks the number, after the room)
    spectrum('q-judge-trust', 'llm-judge', 'judge', 'Before this lesson: how far would you trust an agent to judge your app\'s answers instead of a person?', ['Not at all', 'As much as a person'], { title: 'Where do you stand?' }),
    X.judge,
    eraCheck('judge', 'check-llm-judge', 'Check: an LLM as the judge'),
    // ---- lesson 6
    chapter('ch-drift', 'drift', 'criteria-drift', 'Lesson 6', 'Your criteria will move', { scene: 'growth-summit', alt: 'A winding path up.' }),
    X.drift,
    // after the room, so it practices what the room taught (2026-12-10 replay: before it, it hid criteria drift from Key facts)
    pipeline('q-shadowing', 'criteria-drift', 'drift', 'How does a team keep its judge in step as the criteria move?', {
      slots: [
        { id: 'grade', label: 'First', caption: 'The expert grades a fresh batch, pass or fail, with critiques.' },
        { id: 'update', label: 'Then', caption: 'New critiques update the rubric and the judge\'s examples.' },
        { id: 'measure', label: 'Finally', caption: 'Measure the judge against the expert again.' },
      ],
      pieces: [
        { id: 'p-grade', label: 'Grade a fresh batch', slot: 'grade', factId: 'e-f16' },
        { id: 'p-update', label: 'Update rubric and judge', slot: 'update', factId: 'e-f23' },
        { id: 'p-measure', label: 'Re-measure agreement', slot: 'measure', factId: 'e-f20' },
      ],
      decoys: ['Freeze the rubric'],
      factId: 'e-f24',
    }),
    eraCheck('drift', 'check-criteria-drift', 'Check: criteria move'),
    // ---- lesson 7
    chapter('ch-levels', 'levels', 'three-levels', 'Lesson 7', 'Three levels, and when to run each', { scene: 'city-skyline', alt: 'A skyline in three tiers.' }),
    rank('q-rank-levels', 'three-levels', 'levels', 'Which level would your team add first?', ['Level 1: assertions', 'Level 2: human and model grading', 'Level 3: A/B tests'], { direction: 'first to add', teaches: 'priority', title: 'Rank it' }),
    X.levels,
    eraCheck('levels', 'check-three-levels', 'Check: three levels'),
    // ---- closing
    reflect('q-reflect', 'three-levels', 'levels', 'Which failure in your own app would you write the first eval for, and would it be an assertion or a judgment?'),
    spectrum('q-end-confidence', 'three-levels', 'opening', 'Now: how sure are you that your team could prove its LLM app got better after a change?', ['Not at all', 'We have the numbers'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'three-levels', 'Where this comes from', 'Built on what practitioners wrote', { scene: 'learning', alt: 'Books under a lamp: posts and papers, read and retold.' },
      `Written in our own words from Hamel Husain's posts, Latent Space's coverage and two arXiv papers, each cited and linked; quotes are short and named. ${EVALS_NOT_ENDORSED} Next: Build a GPT from scratch, to see what is inside the model you are judging.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Evals for LLM apps', body: 'Worked through every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'evals script')
  return {
    v: 1, courseId: 'evals-for-llm-apps', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Facts and short named quotes from Hamel Husain\'s "Your AI Product Needs Evals" and his LLM-as-a-judge guide, cited and linked, never copied beyond the quotes.', who: 'Hamel Husain', license: 'Cited, not copied', url: S.hamelEvals },
      { what: 'Facts and one short quote from Latent Space (AI News, March and October 2024; Benchmarks 201), cited and linked.', who: 'Latent Space', license: 'Cited, not copied', url: S.latentEvals },
      { what: 'Papers cited and linked on arXiv: Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena; Who Validates the Validators? Short quotes only.', who: 'Their authors', license: 'Cited, not copied', url: S.mtBench },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
