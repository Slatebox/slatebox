// The guided script of "Incident response for teams" (catalog C1; course-script.mjs has the schema): a section per
// lesson, each with its exhibit (the lesson's NIST pages as artifacts), the learner's own answers in between, and the
// lesson's knowledge check. camera: 2, so the course is a journey across one slate (the course map, a rail per lesson,
// a paper specimen per moment), never a deck of single-station cuts.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for where you
// stand, a prediction after the room that answers it, a timeline for when the guidance changed, an estimate for a number to commit
// to, a ranking for who you call first, trees for "is a kind of" and "sits where", pipelines for steps that feed each
// other. The ungraded ones double as a team's readiness check: only class totals are ever shown, never a person.
//
// Every graded truth names its fact (incident-response.mjs); every fact names its page with a check phrase. Kit art
// only: no agency logo, no real company. Plain words, US spelling, "agent" not "AI".
import { estimate, rank, reflect, spectrum, timeline, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-incidents', 'q-predict-login', 'c-check-incidents', 'x-life-cycle', 'c-check-life-cycle', 'x-roles'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-incidents': ['inc-f1', 'inc-f2', 'inc-f3', 'inc-f4', 'inc-f5'],
  'x-life-cycle': ['life-f2', 'life-f4', 'life-f6', 'life-f7', 'life-f8', 'life-f10', 'life-f9'],
  'x-roles': ['roles-f1', 'roles-f2', 'roles-f3', 'roles-f5', 'roles-f7'],
  'x-respond': ['resp-f1', 'resp-f2', 'resp-f3', 'resp-f4', 'resp-f5', 'resp-f7', 'resp-f9'],
  'x-recover': ['rec-f2', 'rec-f3', 'rec-f4', 'rec-f5', 'rec-f6'],
})

const VERIFIED = '2026-12-05'
const PAGE = 'https://csrc.nist.gov/pubs/sp/800/61/r3/final'
const PROJECT = 'https://csrc.nist.gov/projects/incident-response'

// Ember for the opening and the close, a palette per lesson (ink and muted 4.5:1 on bg and bg2, accents 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Incident response for teams', span: 'Five lessons', palette: { bg: '#14100d', bg2: '#2a1d15', ink: '#f7efe4', accent: '#f59e42', accent2: '#5fc4d9', muted: '#cbbba7' } },
  { id: 'incidents', title: 'Event, adverse event, incident', span: 'Lesson 1', palette: { bg: '#0f1420', bg2: '#1c2740', ink: '#f2f0ea', accent: '#ffb347', accent2: '#7cc6fe', muted: '#b8c0d0' } },
  { id: 'lifecycle', title: 'Six functions, one life cycle', span: 'Lesson 2', palette: { bg: '#0d1b1e', bg2: '#163338', ink: '#eef7f5', accent: '#5fe0c8', accent2: '#ffcf6e', muted: '#a9c9c4' } },
  { id: 'roles', title: 'Who does what', span: 'Lesson 3', palette: { bg: '#1a1026', bg2: '#2e1d45', ink: '#f8f1fb', accent: '#ff8fa3', accent2: '#b9a6ff', muted: '#cdbfd9' } },
  { id: 'respond', title: 'Respond: triage, contain, tell', span: 'Lesson 4', palette: { bg: '#1d0d0d', bg2: '#3a1717', ink: '#fbefe9', accent: '#ff6b57', accent2: '#ffd166', muted: '#d6b9b0' } },
  { id: 'recover', title: 'Recover, then improve', span: 'Lesson 5', palette: { bg: '#081c12', bg2: '#123323', ink: '#eef8f0', accent: '#7ee0a0', accent2: '#9ad7ff', muted: '#a8cbb6' } },
]

/** The pages as the learner sees them on an artifact card (each read on VERIFIED; the check phrase is on that page). */
const ARTIFACTS = {
  [PAGE]: { type: 'paper', title: 'Incident Response Recommendations and Considerations for Cybersecurity Risk Management (SP 800-61 Rev. 3)', org: 'NIST', date: '2025-04', check: '04/03/25: SP 800-61 Rev. 3 (Final)' },
  [PROJECT]: { type: 'page', title: 'Incident Response project: the CSF 2.0 life cycle model', org: 'NIST', date: '2025', check: 'Lessons learned from performing all activities in all Functions are fed into Improvement' },
}
const artifact = (url, summary) => ({ ...ARTIFACTS[url], url, verifiedAt: VERIFIED, summary })

/** A lesson's exhibit: the publication and, where it helps, the project page; the lesson's notes as what and why. */
function lessonExhibit(lesson, era, hero, alt, urls, extra = {}) {
  return {
    id: `x-${lesson.stepId}`, pathStepId: lesson.stepId, era, kind: 'exhibit', title: lesson.title, slateRef: lesson.stepId, when: '2025',
    hero: { scene: hero, alt },
    artifacts: urls.map(([url, summary]) => artifact(url, summary)),
    whatChanged: lesson.notes[0],
    whyItMattered: lesson.notes[1],
    ...extra,
  }
}

const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })

// NIST's attribution, word for word: the citation the plan copied from the publication's "How to Cite", followed by
// the line NIST's licensing statement asks for (nist.gov/open/license, Technical Series Publications, read 2026-12-05).
export const NIST_IR_CITATION = 'Nelson A, Rekhi S, Souppaya M, Scarfone K (2025) Incident Response Recommendations and Considerations for Cybersecurity Risk Management: A CSF 2.0 Community Profile. (National Institute of Standards and Technology, Gaithersburg, MD), NIST SP 800-61r3. https://doi.org/10.6028/NIST.SP.800-61r3. Republished courtesy of the National Institute of Standards and Technology.'
export const IR_ATTRIBUTION_SHORT = `Adapted from ${NIST_IR_CITATION} Not subject to copyright in the United States. Changes: rewritten in our own words, with our own art and checks; no NIST figure or logo. Not affiliated with or endorsed by NIST. This course: CC BY 4.0.`

/** The script, given the course's path steps (lessons with their facts, and checks). */
export function incidentResponseScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`incident response script: no lesson ${stepId}`) })()
  const steps = [
    chapter('ch-open', 'opening', 'incidents', 'A Slatebox course', 'Incident response for teams', { scene: 'team-meeting', alt: 'A team around a table, working a problem together.' },
      'Five short lessons from NIST\'s incident response guide: what counts as an incident, the six-function life cycle, who does what, how to respond, and how to recover and improve.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-ready', 'incidents', 'opening', 'Before we start: if ransomware hit your team tonight, how ready would you be?', ['Not ready at all', 'We have a tested plan'], { title: 'How ready are you?' }),
    // ---- lesson 1: event, adverse event, incident
    chapter('ch-incidents', 'incidents', 'incidents', 'Lesson 1', 'Event, adverse event, incident', { scene: 'remote-desk', alt: 'A desk with a laptop: most of what happens there is ordinary.' }),
    lessonExhibit(lesson('incidents'), 'incidents', 'magnifier', 'A magnifying glass over a log: look before you call it.', [[PAGE, 'NIST\'s guide defines events, adverse events and incidents, with examples.']],
      // the line between the two bins the check sorts into (2026-12-10 replay: a power failure looked like an incident)
      { keyFacts: ['Every incident is an adverse event, but not every adverse event is an incident: a power failure is adverse, yet nothing acts without lawful authority, so on its own it is not an incident.'] }),
    // a call to make once the definitions are on the slate: the reveal is NIST's own line between events and incidents
    {
      id: 'q-predict-login', pathStepId: 'incidents', era: 'incidents', kind: 'predict', title: 'Your call', interactionId: 'q-predict-login', teaches: 'decide',
      prompt: 'Someone signs in to the team\'s app at 2 a.m. Is that an incident?',
      choices: ['Yes, always', 'Not by itself: it is an event', 'Only if it is a manager'],
      answer: 'Not by itself: it is an event',
      reveal: 'An event is anything observable that involves your computing assets: a sign-in attempt, a software update being installed or an app answering a request are NIST\'s own examples of events. A sign-in becomes part of an incident only when analysis shows it put information or systems at risk without authority.',
      factId: 'inc-f1', cites: [PAGE],
    },
    eraCheck('incidents', 'check-incidents', 'Check: event or incident'),
    // ---- lesson 2: the life cycle
    chapter('ch-life-cycle', 'lifecycle', 'life-cycle', 'Lesson 2', 'Six functions, one life cycle', { scene: 'road-ahead', alt: 'A road that loops back on itself: lessons feed the next turn.' }),
    lessonExhibit(lesson('life-cycle'), 'lifecycle', 'gear', 'Six gears turning together.', [
      [PROJECT, 'The new life cycle: preparation below, response above, improvement in between.'],
      [PAGE, 'The publication and its history: draft April 2024, final April 2025.'],
    ], { quote: { text: 'Lessons learned from performing all activities in all Functions are fed into Improvement', by: 'NIST Incident Response project', source: PROJECT, check: 'Lessons learned from performing all activities in all Functions are fed into Improvement', verifiedAt: VERIFIED } }),
    // after the lesson: commit to the number it gave, then the reveal shows how much has changed
    estimate('q-then-days', 'life-cycle', 'lifecycle', 'When NIST\'s previous guide came out, how many days did response and recovery usually take?', {
      range: [0, 30], unit: 'number', format: 'plain', answer: 2, tolerance: { kind: 'abs', full: 1, half: 3 },
      reveal: 'A day or two. Today recovery often takes weeks or months.', factId: 'life-f4', title: 'Then: how long?',
    }),
    // practice: distance in time, not just order (the guide's own dates); nothing counts
    timeline('q-guide-history', 'life-cycle', 'lifecycle', 'When did each moment in the guide\'s history happen?', {
      unit: 'year', range: [2010, 2026], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'r2', label: 'Revision 2 is published', at: 2012, factId: 'life-f7' },
        { id: 'fisma', label: 'The law behind its incident definition', at: 2014, factId: 'life-f8' },
        { id: 'draft', label: 'Revision 3 draft', at: 2024, factId: 'life-f9' },
        { id: 'final', label: 'Revision 3 final, on CSF 2.0', at: 2025, factId: 'life-f9' },
      ],
    }),
    eraCheck('lifecycle', 'check-life-cycle', 'Check: the life cycle'),
    // ---- lesson 3: roles
    chapter('ch-roles', 'roles', 'roles', 'Lesson 3', 'Who does what', { scene: 'civic-building', alt: 'A building with many lit windows: many people, one response.' }),
    lessonExhibit(lesson('roles'), 'roles', 'megaphone', 'A megaphone: one lead, many voices kept in step.', [[PAGE, 'Roles inside and outside the organization, from leadership to asset owners.']]),
    // the class order is the start of a real call list
    rank('q-call-first', 'roles', 'roles', 'A ransomware alert at 2 a.m. Who would you call first?', ['The incident lead', 'Leadership', 'Legal', 'Communications', 'Engineering'], { title: 'Rank it, then see the class', direction: 'first call at the top' }),
    eraCheck('roles', 'check-roles', 'Check: who does what'),
    // ---- lesson 4: respond
    chapter('ch-respond', 'respond', 'respond', 'Lesson 4', 'Respond: triage, contain, tell', { scene: 'city-skyline', alt: 'A skyline at night with one floor lit: the response is under way.' }),
    lessonExhibit(lesson('respond'), 'respond', 'shield', 'A shield: stop it spreading first.', [[PAGE, 'Respond: incident management, analysis, communication and mitigation.']]),
    // honest answers stay private: the trade-off NIST names, with the class spread
    spectrum('q-watch-or-stop', 'respond', 'respond', 'An attacker is still inside. Would your team rather watch to learn more, or shut it down now?', ['Watch and learn', 'Shut it down now'], { title: 'Where does your team lean?' }),
    eraCheck('respond', 'check-respond', 'Check: respond'),
    // ---- lesson 5: recover and improve
    chapter('ch-recover', 'recover', 'recover', 'Lesson 5', 'Recover, then improve', { scene: 'clean-energy', alt: 'Wind turbines at dawn: systems coming back up.' }),
    lessonExhibit(lesson('recover'), 'recover', 'sprout', 'A sprout: rebuild, then grow stronger.', [[PAGE, 'Recover: restore in order, verify, then write the after-action report.']]),
    rank('q-restore-first', 'recover', 'recover', 'Your systems are down. What would your team restore first?', ['What customers use', 'Email and chat', 'Payroll and finance', 'Internal docs'], { title: 'What comes back first?', direction: 'restore first at the top' }),
    eraCheck('recover', 'check-recover', 'Check: recover and improve'),
    reflect('q-reflect', 'recover', 'recover', 'What is one thing your team should write down or practice before the next incident?', { toRetro: true }),
    spectrum('q-end-ready', 'recover', 'opening', 'Now: if ransomware hit your team tonight, how ready would you be?', ['Not ready at all', 'We have a tested plan'], { pairsWith: 'q-start-ready', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'recover', 'Sources and license', 'Where this course comes from', { scene: 'learning', alt: 'Open books: every fact links to its page.' }, IR_ATTRIBUTION_SHORT),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your certificate', headline: 'Incident response for teams', body: 'Finished every lesson and passed each knowledge check. Next: run the Ransomware tabletop with your team. Take this course again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'incident response script')
  return {
    v: 1, courseId: 'incident-response', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Course content adapted from NIST SP 800-61 Rev. 3', who: 'Nelson, Rekhi, Souppaya and Scarfone, National Institute of Standards and Technology', license: 'Public domain in the US (a work of the US government); NIST grants a worldwide right to derivative works', url: 'https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications' },
      { what: 'This course', who: 'Slatebox LLC and contributors', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
