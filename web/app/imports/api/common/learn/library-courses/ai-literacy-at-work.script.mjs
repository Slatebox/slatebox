// The guided script of "AI literacy at work" (course v2, camera 2; imports/api/common/learn/course-script.mjs has the
// schema): a section per lesson, each with its exhibit (the articles it rests on, a short quote from one of them), the
// learner's own answers in between, and the lesson's knowledge check, then the team's own rules.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for where you
// stand, a ranking for what comes first, a timeline for when each part of the Act applies, a tree for "is a kind of"
// (the Act's risk groups, and who owes which duty), an estimate for a number to commit to, a pipeline for duties that
// follow one another, a prediction for a confident claim that turns out wrong. Only class totals are ever shown.
//
// Every graded truth names its fact (ai-literacy-at-work.mjs); every fact names its article on EUR-Lex. Quotes are 15
// words or fewer, verbatim from the article they name. Art is the app's own kit (no logo, emblem or flag of any
// institution). AI is the subject, so the copy says AI; plain words and US spelling.
import { estimate, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-article-4', 'x-when-it-applies', 'c-check-article-4', 'x-banned-uses', 'x-risk-tiers', 'c-check-risk-tiers'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-article-4': ['lit-f1', 'lit-f4', 'lit-f12'],
  'x-when-it-applies': ['lit-f8', 'lit-f5', 'lit-f6', 'lit-f7'],
  'x-banned-uses': ['risk-f1', 'risk-f2', 'risk-f9'],
  'x-risk-tiers': ['risk-f4', 'risk-f5', 'risk-f6', 'risk-f7', 'risk-f8', 'risk-f10'],
  'x-human-oversight': ['over-f1', 'over-f2', 'over-f4', 'over-f5'],
  'x-deployer-duties': ['over-f6', 'dep-f1', 'dep-f2', 'dep-f3'],
  'x-people-and-data': ['ppl-f2', 'ppl-f5', 'ppl-f6', 'ppl-f7'],
})

const VERIFIED = '2026-12-05'
/** Regulation (EU) 2024/1689 on EUR-Lex, as amended by Regulation (EU) 2026/1744: the English consolidated text of 27 July
 * 2026 (each article and annex has its own anchor). The 2024 Official Journal text is out of date: the amendment replaced
 * Article 4 and moved the high-risk dates in Article 113. */
export const ACT = 'https://eur-lex.europa.eu/eli/reg/2024/1689/2026-07-27/eng'
const LEGAL_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const ACT_BY = 'Regulation (EU) 2024/1689'

// The circuit-neon look (catalog plan: shared with the builder follow-ons): a deep ink ground per lesson with a neon
// accent, and a graphite opening. Each passes WCAG AA (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'AI literacy at work', span: 'Four lessons', palette: { bg: '#0d1117', bg2: '#1b2330', ink: '#eef3fb', accent: '#5ce1e6', accent2: '#f7b2ff', muted: '#b6c2d4' } },
  { id: 'article-4', title: 'What Article 4 asks', span: 'Lesson 1', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'risk', title: 'Sorted by risk', span: 'Lesson 2', palette: { bg: '#1a0b24', bg2: '#33164a', ink: '#fbefff', accent: '#ff6ad5', accent2: '#8ef6e4', muted: '#d2b9e0' } },
  { id: 'oversight', title: 'Keep a person in charge', span: 'Lesson 3', palette: { bg: '#06201a', bg2: '#0e3b31', ink: '#eafaf3', accent: '#5dfdb0', accent2: '#ffb86b', muted: '#a8d3c4' } },
  { id: 'people', title: 'Tell people, keep records', span: 'Lesson 4', palette: { bg: '#1d1406', bg2: '#3a2a0e', ink: '#fff6e6', accent: '#ffc94d', accent2: '#7cc7ff', muted: '#dcc9a6' } },
]

/** An article (or annex) of the Act as an artifact card: its anchor on EUR-Lex, a phrase the page holds. */
const law = (id, title, anchor, check) => ({ id, type: 'law', title, org: 'European Union', date: '2024-07-12', venue: 'EUR-Lex, consolidated text of 27 July 2026', url: `${ACT}#${anchor}`, verifiedAt: VERIFIED, check })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: VERIFIED })
const reader = (stepId, era, artifact, title) => ({ id: `r-${artifact.id}`, pathStepId: stepId, era, kind: 'artifact', title, artifact, reader: 'side' })

const A = {
  art4: law('art-4', 'Article 4: AI literacy', 'art_4', 'take measures to support the development of AI literacy of their staff'),
  art3: law('art-3', 'Article 3: definitions', 'art_3', 'except where the AI system is used in the course of a personal non-professional activity'),
  art113: law('art-113', 'Article 113: entry into force and application', 'art_113', 'Chapters I and II shall apply from 2 February 2025'),
  art5: law('art-5', 'Article 5: prohibited AI practices', 'art_5', 'untargeted scraping of facial images from the internet'),
  annex3: law('annex-3', 'Annex III: high-risk AI systems', 'anx_III', 'to analyse and filter job applications, and to evaluate candidates'),
  art50: law('art-50', 'Article 50: transparency obligations', 'art_50', 'informed that they are interacting with an AI system'),
  art99: law('art-99', 'Article 99: penalties', 'art_99', 'total worldwide annual turnover for the preceding financial year, whichever is higher'),
  art14: law('art-14', 'Article 14: human oversight', 'art_14', 'disregard, override or reverse the output of the high-risk AI system'),
  art26: law('art-26', 'Article 26: obligations of deployers', 'art_26', 'assign human oversight to natural persons who have the necessary competence, training and authority'),
}

const exhibit = (stepId, era, title, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when: '2024', hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

/** The script, given the course's path steps (lessons with their facts, checks, the team exercise). */
export function aiLiteracyScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`ai literacy script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    'article-4': exhibit('article-4', 'article-4', lesson('article-4').title, 'books', 'A stack of books: the know-how a team builds up.', [A.art4, A.art3], {
      quote: quote('take measures to support the development of AI literacy of their staff', `${ACT_BY}, Article 4, as amended in 2026`, A.art4.url),
      ...notes('article-4'),
      beforeAfter: { before: 'Everyone works out AI tools alone', after: 'Each person knows enough for how they use them' },
    }),
    'when-it-applies': exhibit('when-it-applies', 'article-4', lesson('when-it-applies').title, 'calendar', 'A calendar: rules that apply in stages.', [A.art113], {
      quote: quote('Chapters I and II shall apply from 2 February 2025', `${ACT_BY}, Article 113`, A.art113.url),
      ...notes('when-it-applies'),
      buildsOn: [{ id: 'x-article-4', label: 'When it applies' }],
    }),
    'banned-uses': exhibit('banned-uses', 'risk', lesson('banned-uses').title, 'lock', 'A padlock: some uses are shut off entirely.', [A.art5, A.art99], {
      quote: quote('untargeted scraping of facial images from the internet', `${ACT_BY}, Article 5`, A.art5.url),
      ...notes('banned-uses'),
    }),
    'risk-tiers': exhibit('risk-tiers', 'risk', lesson('risk-tiers').title, 'target', 'A target: the strictest rules aimed at the riskiest uses.', [A.annex3, A.art50], {
      quote: quote('AI systems intended to be used for the recruitment or selection of natural persons', `${ACT_BY}, Annex III`, A.annex3.url),
      ...notes('risk-tiers'),
      beforeAfter: { before: 'Every AI tool treated the same', after: 'Banned, high-risk, a duty to tell, or none of these' },
      buildsOn: [{ id: 'x-banned-uses', label: 'Beyond the bans' }],
    }),
    'human-oversight': exhibit('human-oversight', 'oversight', lesson('human-oversight').title, 'magnifier', 'A magnifying glass: read what the tool gives you before you use it.', [A.art14], {
      quote: quote('the possible tendency of automatically relying or over-relying on the output', `${ACT_BY}, Article 14`, A.art14.url),
      ...notes('human-oversight'),
      beforeAfter: { before: 'Take the tool\'s answer as given', after: 'Understand it, check it, overrule it or stop it' },
      buildsOn: [{ id: 'x-risk-tiers', label: 'High-risk uses' }],
    }),
    'deployer-duties': exhibit('deployer-duties', 'oversight', lesson('deployer-duties').title, 'calendar', 'A calendar: duties before, during and after use.', [A.art26], {
      quote: quote('assign human oversight to natural persons who have the necessary competence, training and authority', `${ACT_BY}, Article 26`, A.art26.url),
      ...notes('deployer-duties'),
      buildsOn: [{ id: 'x-human-oversight', label: 'Who oversees it' }],
    }),
    'people-and-data': exhibit('people-and-data', 'people', lesson('people-and-data').title, 'megaphone', 'A megaphone: let people know when AI is used.', [A.art50, A.art26, A.art14], {
      quote: quote('informed that they are interacting with an AI system', `${ACT_BY}, Article 50`, A.art50.url),
      ...notes('people-and-data'),
      buildsOn: [{ id: 'x-deployer-duties', label: 'Deployer duties' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'article-4', 'A Slatebox course', 'AI literacy at work', { scene: 'civic-building', alt: 'A civic building: the EU AI Act asks every team that uses AI tools for a basic grounding.' },
      'Four short lessons on what the EU AI Act asks of a team that uses AI: literacy, risk, oversight and telling people, each from the text of the Act.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'article-4', 'opening', 'Before we start: how sure are you about what the EU AI Act asks of your team?', ['Not at all', 'Very sure'], { title: 'How sure are you?' }),
    // a ranking with the class view: where AI already shows up in the team's week (the start of a real inventory)
    rank('q-where-ai', 'article-4', 'opening', 'Where does AI show up most often in your week?', ['Writing and editing', 'Meeting notes', 'Search and research', 'Code or data'], { title: 'Rank it, then see the class', direction: 'most often first' }),
    // ---- lesson 1: Article 4
    chapter('ch-article-4', 'article-4', 'article-4', 'Lesson 1', 'What Article 4 asks of your team', { scene: 'civic-building', alt: 'A public building: a law that applies to every team.' }),
    X['article-4'], reader('article-4', 'article-4', A.art4, 'Read Article 4'),
    // a confident claim that is wrong, as an AI tool might put it, once the article is on the slate: check it against the source
    predict('q-predict-article-4', 'article-4', 'article-4', 'A chatbot tells you, sounding sure, that Article 4 makes every employee pass a certified AI exam. What does Article 4 actually ask?',
      ['Measures that support AI literacy', 'A certified exam for every employee', 'A license to use AI tools', 'Nothing until 2030'],
      'Measures that support AI literacy',
      'Article 4: providers and deployers of AI systems shall take measures to support the development of AI literacy of their staff and of others who operate or use AI systems on their behalf, suited to the people and the context. It names no exam, and since its 2026 rewrite it says no set level has to be guaranteed. Check a confident answer against its source.',
      'lit-f1', [A.art4.url]),
    X['when-it-applies'],
    eraCheck('article-4', 'check-article-4', 'Check: what Article 4 asks'),
    // ---- lesson 2: risk
    chapter('ch-risk', 'risk', 'banned-uses', 'Lesson 2', 'Banned, high-risk, or a duty to tell', { scene: 'city-skyline', alt: 'A skyline at dusk: some uses stand far taller than others.' }),
    X['banned-uses'],
    X['risk-tiers'],
    // the team's own order before the graded tree: which tool would you look at hardest
    rank('q-look-closest', 'risk-tiers', 'risk', 'Your team wants to try these tools. Which would you look at most closely?', ['A tool that screens job applicants', 'A customer chatbot', 'A meeting summarizer', 'An image generator for ads'], { title: 'Rank it, then see the class', direction: 'closest look first' }),
    eraCheck('risk', 'check-risk-tiers', 'Check: sorted by risk'),
    // ---- lesson 3: oversight
    chapter('ch-oversight', 'oversight', 'human-oversight', 'Lesson 3', 'Keep a person in charge', { scene: 'team-meeting', alt: 'People around a table: people decide, tools assist.' }),
    // honest answers stay private: the class sees only the spread
    spectrum('q-check-habit', 'human-oversight', 'oversight', 'Be honest, only the class spread is shown: when an AI tool answers you at work, how often do you check it before you use it?', ['Rarely', 'Every time']),
    X['human-oversight'], reader('human-oversight', 'oversight', A.art14, 'Read Article 14'),
    rank('q-rank-oversight', 'human-oversight', 'oversight', 'For a tool that screens job applicants, rank what its overseer most needs to be able to do, most important first.', ['Understand its limits', 'Notice over-reliance on it', 'Read its output correctly', 'Override or reverse it', 'Stop it safely'], { title: 'What matters most here?', direction: 'most important first' }),
    // in our own words, not the Act's: limits, wrong answers and what leaks (the lesson's notes); ungraded, so no fact
    chapter('ch-everyday', 'oversight', 'everyday-use', 'In plain words', lesson('everyday-use').title, { scene: 'remote-desk', alt: 'A laptop on a desk: where AI tools meet everyday work.' },
      `${lesson('everyday-use').notes[0]} ${lesson('everyday-use').notes[1]}`),
    rank('q-keep-out', 'everyday-use', 'oversight', 'You want an AI tool your company has not approved to tidy up a document. Which of these would you take out first?', ['Customer names and emails', 'Passwords or keys', 'Figures not yet public', 'A teammate\'s draft'], { title: 'Rank it, then see the class', direction: 'take out first' }),
    X['deployer-duties'],
    eraCheck('oversight', 'check-human-oversight', 'Check: keep a person in charge'),
    // ---- lesson 4: people and records
    chapter('ch-people', 'people', 'people-and-data', 'Lesson 4', 'Tell people, keep records', { scene: 'data-cloud', alt: 'Servers linked to a cloud: records kept, people told.' }),
    // a number to commit to: the floor for keeping a high-risk system's logs
    estimate('q-estimate-logs', 'people-and-data', 'people', 'For at least how many months must a deployer keep a high-risk system\'s logs?', {
      range: [0, 24], unit: 'number', format: 'plain', answer: 6, tolerance: { kind: 'abs', full: 0, half: 2 },
      // the room before this taught six months (deployer duties): recall, not a guess
      reveal: 'At least six months, unless other law says otherwise.', factId: 'dep-f3', title: 'Recall, then check',
    }),
    X['people-and-data'],
    eraCheck('people', 'check-people-and-data', 'Check: tell people, keep records'),
    // ---- closing
    reflect('q-reflect-rules', 'people-and-data', 'people', 'Write the three rules you would want your team to follow when using AI at work.', { toRetro: true }),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-confidence', 'people-and-data', 'opening', 'Now: how sure are you about what the EU AI Act asks of your team?', ['Not at all', 'Very sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'people-and-data', 'Where this comes from', 'The text of the Act', { scene: 'learning', alt: 'Books under a lamp: the law itself, read closely.' },
      'Every fact in this course links to its article of Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744 (EUR-Lex consolidated text of 27 July 2026), © European Union. Only the Official Journal text is authentic. Not affiliated with or endorsed by the European Union.'),
    { id: 'e-team-rules', pathStepId: 'team-rules', era: 'opening', kind: 'exercise', title: 'Team exercise: our three AI rules', slateRef: 'team-rules' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'AI literacy at work', body: 'Finished every lesson and passed each knowledge check. Take it again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'ai literacy script')
  return {
    v: 1, courseId: 'ai-literacy-at-work', readOnly: true,
    // a guided journey across the one slate: the course map of four lessons, each lesson's articles pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Text: Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744 (consolidated text of 27 July 2026; Articles 3, 4, 5, 14, 26, 50, 99 and 113, and Annex III), explained in plain words with new questions and visuals', who: '© European Union, https://eur-lex.europa.eu (only the Official Journal text is authentic)', license: 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)', url: LEGAL_NOTICE },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
