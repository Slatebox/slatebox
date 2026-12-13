// The guided script of "Threat modeling as a team" (catalog G1; course-script.mjs has the schema; camera: 2, a journey
// across one slate: the course map, a rail per briefing, a paper specimen per moment).
//
// Art direction: a whiteboard wall after hours. Dark boards, sticky-note yellow as the thread through every part, one
// second color per briefing; Fraunces for the Manifesto's own voice, Inter for the rest.
//
// What each person does alone, in the player: a spectrum for how often the team asks what could go wrong (paired at
// the end), a prediction of who should threat model, a ranking of the values (the class order starts the team's
// conversation), a prediction about the best time to do it, a ranking of the anti-patterns the team falls into, a
// reflection that names the feature for the live session, and the checks (one-answer checks, the four questions as a
// pipeline, a match, a tree of values, patterns and anti-patterns, and an estimate). What the team does together: the
// live session (group exercise, credit per participant) and its retro. Every graded truth names its fact; every fact
// names its page. Quotes are 15 words or fewer, verbatim and named. Art is the app's own kit: no logo or poster.
import { rank, reflect, spectrum, timeline, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-what-it-is', 'c-check-what-it-is', 'x-values', 'x-principles', 'c-check-values-principles'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-what-it-is': ['tm-f1', 'tm-f2', 'tm-f4', 'tm-f5', 'tm-f6', 'tm-f7'],
  'x-values': ['val-f1', 'val-f2', 'val-f3', 'val-f4', 'val-f5', 'val-f6'],
  'x-principles': ['pri-f1', 'pri-f4'],
  'x-patterns': ['pat-f3', 'anti-f1', 'anti-f2', 'anti-f4'],
  'x-team-habit': ['cap-f3', 'cap-f6', 'cap-f9', 'cap-f10', 'cap-f8'],
})

const VERIFIED = '2026-12-05'
/** The Threat Modeling Manifesto (CC BY 4.0, the Threat Modeling Manifesto working group). */
export const MANIFESTO = 'https://www.threatmodelingmanifesto.org/'
/** Threat Modeling Capabilities (CC BY 4.0, the Threat Modeling Capabilities working group: the Manifesto team, reconvened in 2023). */
export const CAPABILITIES = 'https://www.threatmodelingmanifesto.org/capabilities/'
const GROUP = 'Threat Modeling Manifesto working group'
const CAP_GROUP = 'Threat Modeling Capabilities working group'

export const MANIFESTO_AUTHORS = Object.freeze(['Zoe Braiterman', 'Adam Shostack', 'Jonathan Marcil', 'Stephen de Vries', 'Irene Michlin', 'Kim Wuyts', 'Robert Hurlbut', 'Brook S.E. Schoenfield', 'Fraser Scott', 'Matthew Coles', 'Chris Romeo', 'Alyssa Miller', 'Izar Tarandach', 'Avi Douglen', 'Marc French'])
export const CAPABILITIES_AUTHORS = Object.freeze(['Kim Wuyts', 'Matthew Coles', 'Sarah-Jane Madden', 'Avi Douglen', 'Zoe Braiterman', 'Izar Tarandach', 'Adam Shostack', 'Robert Hurlbut', 'Irene Michlin', 'Stephen de Vries', 'Fraser Scott', 'Sebastien Deleersnyder', 'Jonathan Marcil', 'Brook S.E. Schoenfield', 'Chris Romeo'])

export const MANIFESTO_ATTRIBUTION = `Adapted from the Threat Modeling Manifesto by the Threat Modeling Manifesto Working Group (${MANIFESTO_AUTHORS.join(', ')}), ${MANIFESTO}, CC BY 4.0. Changes: summarized and restructured as an interactive Slatebox course with new visuals, checks and a live team session. Not endorsed by the working group.`
export const CAPABILITIES_ATTRIBUTION = `Adapted from Threat Modeling Capabilities by the Threat Modeling Capabilities working group (${CAPABILITIES_AUTHORS.join(', ')}), ${CAPABILITIES}, CC BY 4.0. Changes: a few capabilities summarized as a lesson with a check. Not endorsed by the working group.`

const ERAS = [
  { id: 'opening', title: 'Threat modeling as a team', span: 'A team exercise', palette: { bg: '#10151b', bg2: '#1f2833', ink: '#f6f3ea', accent: '#ffd84d', accent2: '#7fdbff', muted: '#bcc3cc' } },
  { id: 'questions', title: 'Four questions', span: 'Briefing 1', palette: { bg: '#0e1a1f', bg2: '#1b3039', ink: '#eef8fb', accent: '#ffd84d', accent2: '#ff9eb5', muted: '#a9c6cf' } },
  { id: 'values', title: 'Values and principles', span: 'Briefings 2 and 3', palette: { bg: '#1a1410', bg2: '#33281f', ink: '#fff6ec', accent: '#ffb86b', accent2: '#8ee6c9', muted: '#d6c4b1' } },
  { id: 'patterns', title: 'Patterns and anti-patterns', span: 'Briefing 4', palette: { bg: '#16121f', bg2: '#2b2340', ink: '#f5f1ff', accent: '#c9a8ff', accent2: '#ffd84d', muted: '#c4bbd9' } },
  { id: 'habit', title: 'A team habit', span: 'Briefing 5', palette: { bg: '#1c1013', bg2: '#381f25', ink: '#fff0f2', accent: '#ff8fa3', accent2: '#9fd8ff', muted: '#d9b8be' } },
  { id: 'session', title: 'The live session', span: 'Together', palette: { bg: '#0f1418', bg2: '#1e2a31', ink: '#f3f7f9', accent: '#ffd84d', accent2: '#ff8fa3', muted: '#b4c2c9' } },
]

const page = (id, url, title, date, check, org = GROUP) => ({ id, type: 'page', title, org, date, venue: 'threatmodelingmanifesto.org', url, verifiedAt: VERIFIED, check })
const A = {
  manifesto: page('tmm', MANIFESTO, 'Threat Modeling Manifesto', '2020', 'Threat modeling is analyzing representations of a system'),
  values: page('tmm-values', `${MANIFESTO}#values`, 'Threat Modeling Manifesto: Values', '2020', 'Continuous refinement over a single delivery'),
  principles: page('tmm-principles', `${MANIFESTO}#principles`, 'Threat Modeling Manifesto: Principles and patterns', '2020', 'These anti-patterns inhibit threat modeling'),
  capabilities: page('tmm-capabilities', CAPABILITIES, 'Threat Modeling Capabilities', '2023', 'Threat models are versioned to maintain a historical record', CAP_GROUP),
}
const quote = (text, source = MANIFESTO, by = 'Threat Modeling Manifesto') => ({ text, by, source, check: text, verifiedAt: VERIFIED })

const exhibit = (stepId, era, title, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when: '2020', hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

export const THREAT_ATTRIBUTION_SHORT = 'Adapted from the Threat Modeling Manifesto and Threat Modeling Capabilities by their working groups (full author lists in the credits), CC BY 4.0. Changes: summarized and restructured with new visuals, checks and a live session. Not affiliated with or endorsed by either working group. This course: CC BY 4.0.'

/** The script, given the course's path steps (briefings with their facts, checks, the live session and its retro). */
export function threatScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`threat script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    questions: exhibit('what-it-is', 'questions', lesson('what-it-is').title, 'magnifier', 'A magnifying glass over a sketch of a system: what can go wrong here?', [A.manifesto], {
      quote: quote('You. Everyone.'),
      ...notes('what-it-is'),
      beforeAfter: { before: 'Security reviews the finished feature', after: 'The team asks four questions while it builds' },
    }),
    values: exhibit('values', 'values', lesson('values').title, 'heart', 'A heart: what a team cares about when the two sides pull apart.', [A.values], {
      quote: quote('People and collaboration over processes, methodologies, and tools.'),
      ...notes('values'),
      beforeAfter: { before: 'A checkbox for the audit', after: 'A culture of finding and fixing design issues' },
    }),
    principles: exhibit('principles', 'values', lesson('principles').title, 'lightbulb', 'A lightbulb: understanding reached together, then written down.', [A.principles], {
      quote: quote('Dialog is key to establishing the common understandings that lead to value'),
      ...notes('principles'),
      buildsOn: [{ id: 'x-values', label: 'Values, put to work' }],
    }),
    patterns: exhibit('patterns', 'patterns', lesson('patterns').title, 'gear', 'Gears meshing: a structured approach, varied people, useful tools.', [A.principles], {
      quote: quote('everyone can and should do it'),
      ...notes('patterns'),
      beforeAfter: { before: 'One hero threat modeler', after: 'A varied team with a structured approach' },
    }),
    habit: exhibit('team-habit', 'habit', lesson('team-habit').title, 'calendar', 'A calendar: the threat model comes back every time the design changes.', [A.capabilities], {
      quote: quote('Threat models are versioned to maintain a historical record.', CAPABILITIES, 'Threat Modeling Capabilities'),
      // the Capabilities were written over most of 2023 (the Manifesto in 2020)
      when: '2023',
      ...notes('team-habit'),
      buildsOn: [{ id: 'x-patterns', label: 'Patterns, kept up' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'what-it-is', 'A team exercise', 'Threat modeling as a team', { scene: 'data-cloud', alt: 'A system as servers and the data moving between them: what could go wrong at each hop?' },
      'Five short briefings, each with a check, then your team runs a live session together on one real feature: what can go wrong, and what you will do about it.'),
    // where the team starts, on a line; the last step draws how far it moved
    spectrum('q-start-habit', 'what-it-is', 'opening', 'Before we start: how often does your team talk through what could go wrong before it builds?', ['Never', 'For every feature'], { title: 'Where does your team start?' }),
    // ---- briefing 1
    chapter('ch-questions', 'questions', 'what-it-is', 'Briefing 1', 'Four questions', { scene: 'learning', alt: 'Books under a lamp: four questions anyone can ask.' }),
    X.questions,
    predict('q-predict-who', 'what-it-is', 'questions', 'Who should threat model?', ['Everyone on the team', 'Only the security team', 'Only senior engineers', 'An outside auditor'],
      'Everyone on the team',
      'You. Everyone. Anyone who is concerned about the privacy, safety and security of their system.',
      'tm-f5', [MANIFESTO]),
    eraCheck('questions', 'check-what-it-is', 'Check: four questions'),
    // ---- briefings 2 and 3
    chapter('ch-values', 'values', 'values', 'Briefings 2 and 3', 'Values and principles', { scene: 'growth-summit', alt: 'Paths climbing a hill together.' }),
    X.values,
    // a ranking with the class view: which trade would change this team most
    rank('q-rank-values', 'values', 'values', 'Which value would change your team the most?', ['Fixing design issues over checkboxes', 'People over tools', 'Understanding over a snapshot', 'Doing over talking', 'Refining over one delivery'], { title: 'Rank it, then see the class', direction: 'biggest change first' }),
    X.principles,
    predict('q-predict-when', 'principles', 'values', 'When does threat modeling do the most for a system\'s security and privacy?', ['Early, and often as the design changes', 'Once, just before launch', 'After the first incident', 'Whenever an auditor asks'],
      'Early, and often as the design changes',
      'The best use of threat modeling is early and frequent analysis, following design changes one manageable piece at a time.',
      'pri-f1', [MANIFESTO]),
    eraCheck('values', 'check-values-principles', 'Check: values and principles'),
    // ---- briefing 4
    chapter('ch-patterns', 'patterns', 'patterns', 'Briefing 4', 'Patterns and anti-patterns', { scene: 'science-lab', alt: 'A workbench: craft and science together.' }),
    X.patterns,
    // honest answers: the class order shows which trap the team falls into most
    rank('q-rank-traps', 'patterns', 'patterns', 'Which anti-pattern is most like your team today?', ['One hero does it all', 'Admiring the problem', 'Staring at one part', 'Waiting for the perfect diagram'], { title: 'Rank it, then see the class', direction: 'most like us first' }),
    eraCheck('patterns', 'check-patterns', 'Check: patterns and anti-patterns'),
    // ---- briefing 5
    chapter('ch-habit', 'habit', 'team-habit', 'Briefing 5', 'Make it a team habit', { scene: 'road-ahead', alt: 'A road that keeps going: the model follows the system.' }),
    X.habit,
    // practice, not graded: the group wrote its values first and the team practice three years later. After the room that
    // introduces the Capabilities (2026-12-10 replay: before it, the learner was asked to date a document not yet named)
    timeline('q-when-written', 'team-habit', 'habit', 'When did the authors write each one?', {
      range: [2016, 2026],
      chips: [
        { id: 'manifesto', label: 'The Manifesto', at: 2020, factId: 'cap-f9' },
        { id: 'capabilities', label: 'The Capabilities', at: 2023, factId: 'cap-f10' },
      ],
      title: 'Place it on the timeline',
    }),
    eraCheck('habit', 'check-team-habit', 'Check: a team habit'),
    // the first question, answered before the session: what are we working on?
    reflect('q-reflect-feature', 'team-habit', 'habit', 'What are we working on? Name one real feature your team will model in the live session, and what data it touches.', { toRetro: true }),
    // ---- together
    chapter('ch-together', 'session', 'team-habit', 'With your team', 'Now model it together', { scene: 'remote-desk', alt: 'Laptops open on one shared board.' },
      'To run it, one of you copies this course into a project (Copy this course, on the course page) and shares the project with the team. Open the live session step there: the facilitator presses Start, everyone else presses Join, from a laptop or a phone. Sketch the feature, write threats privately, reveal and group them, then turn up to three into actions with owners.'),
    { id: 'e-threat-round', pathStepId: 'threat-round', era: 'session', kind: 'exercise', title: 'Live session: what can go wrong?', slateRef: 'threat-round' },
    { id: 'e-good-enough', pathStepId: 'good-enough', era: 'session', kind: 'exercise', title: 'Retro: did we do a good enough job?', slateRef: 'good-enough' },
    spectrum('q-end-habit', 'team-habit', 'opening', 'Now: how often will your team talk through what could go wrong before it builds?', ['Never', 'For every feature'], { pairsWith: 'q-start-habit', title: 'How far did the team move?' }),
    chapter('ch-sources', 'opening', 'team-habit', 'Sources and license', 'Where this course comes from', { scene: 'learning', alt: 'Open books: every fact links to its page.' }, THREAT_ATTRIBUTION_SHORT),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your certificate', headline: 'Threat modeling as a team', body: 'Passed the briefing checks and took part in the team session. Model the next feature the same way, and take it again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'threat script')
  return {
    v: 1, courseId: 'threat-modeling-as-a-team', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Fraunces', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: MANIFESTO_ATTRIBUTION, who: GROUP, license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: CAPABILITIES_ATTRIBUTION, who: CAP_GROUP, license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'This course and its live session', who: 'Slatebox LLC and contributors', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'Typefaces: Fraunces, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
