// The guided script of "Ransomware tabletop" (catalog C2; course-script.mjs has the schema). Noir: near-black, signal
// red for the attacker's path, cold cyan for the defenders (the plan's shared attack-thread look with the Lapsus$ deck).
// camera: 2, a journey across one slate: the course map, a rail per briefing, a paper specimen per moment.
//
// What each person does alone, in the player: a spectrum for how ready the team feels, a prediction of the first move,
// a ranking after the ransom note (the class order starts the team's argument), a pipeline for who hears what and when,
// and the briefing check. What the team does together: the tabletop (group exercise, live, credit per participant) and
// its retro. The injects stay on the server until the facilitator reveals each one; nothing here gives them away.
import { pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { NIST_IR_CITATION } from './incident-response.script.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-prepare', 'c-check-prepare', 'x-during', 'q-first-move', 'c-check-during', 'x-after'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-prepare': ['rw-f2', 'rw-f4', 'rw-f19', 'rw-f20'],
  'x-during': ['rw-f8', 'rw-f9', 'rw-f10', 'rw-f11', 'rw-f12', 'rw-f13', 'rw-f23'],
  'x-after': ['rw-f14', 'rw-f15', 'rw-f16', 'rw-f21', 'rw-f22', 'rw-f18', 'rw-f24'],
})

const VERIFIED = '2026-12-05'
const PAGE = 'https://csrc.nist.gov/pubs/sp/800/61/r3/final'
const PROJECT = 'https://csrc.nist.gov/projects/incident-response'

// Noir: ink and muted 4.5:1 on bg and bg2, accents 3:1 on bg.
const ERAS = [
  { id: 'opening', title: 'Ransomware tabletop', span: 'A team exercise', palette: { bg: '#0b0b0f', bg2: '#1a1a22', ink: '#f4f1ec', accent: '#e5383b', accent2: '#4cc9f0', muted: '#b9b6c2' } },
  { id: 'prepare', title: 'Before: a plan you have practiced', span: 'Briefing 1', palette: { bg: '#0a0f14', bg2: '#16212b', ink: '#eef3f7', accent: '#4cc9f0', accent2: '#ff6b6e', muted: '#aab8c4' } },
  { id: 'during', title: 'During: contain, clean out, tell', span: 'Briefing 2', palette: { bg: '#120808', bg2: '#2a1112', ink: '#fbefee', accent: '#ff4d4f', accent2: '#5fd4f4', muted: '#d0b3b2' } },
  { id: 'after', title: 'After: restore, verify, learn', span: 'Briefing 3', palette: { bg: '#081214', bg2: '#11272b', ink: '#ecf7f8', accent: '#56e0c5', accent2: '#ff7a7c', muted: '#a9c6c9' } },
  { id: 'exercise', title: 'The tabletop', span: 'Together', palette: { bg: '#100a12', bg2: '#251a2a', ink: '#f7f0f9', accent: '#ff5c7a', accent2: '#6fd3ff', muted: '#c5b6cb' } },
]

const ARTIFACTS = {
  [PAGE]: { type: 'paper', title: 'Incident Response Recommendations and Considerations for Cybersecurity Risk Management (SP 800-61 Rev. 3)', org: 'NIST', date: '2025-04', check: '04/03/25: SP 800-61 Rev. 3 (Final)' },
  [PROJECT]: { type: 'page', title: 'Incident Response project: the CSF 2.0 life cycle model', org: 'NIST', date: '2025', check: 'Lessons learned from performing all activities in all Functions are fed into Improvement' },
}
const artifact = (url, summary) => ({ ...ARTIFACTS[url], url, verifiedAt: VERIFIED, summary })

function briefing(lesson, era, hero, alt, urls) {
  return {
    id: `x-${lesson.stepId}`, pathStepId: lesson.stepId, era, kind: 'exhibit', title: lesson.title, slateRef: lesson.stepId, when: '2025',
    hero: { scene: hero, alt },
    artifacts: urls.map(([url, summary]) => artifact(url, summary)),
    whatChanged: lesson.notes[0],
    whyItMattered: lesson.notes[1],
  }
}

const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })

export const RW_ATTRIBUTION_SHORT = `Briefings adapted from ${NIST_IR_CITATION} Not subject to copyright in the United States. Changes: rewritten in our own words and art; no NIST figure or logo. The injects are an invented scenario about a fictional team. Not affiliated with or endorsed by NIST. This course: CC BY 4.0.`

/** The script, given the course's path steps and the decks to watch first. */
export function ransomwareScript(path, preReads = []) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`ransomware script: no lesson ${stepId}`) })()
  const before = preReads.map((item) => item.said || item.title).join('; ')
  const steps = [
    chapter('ch-open', 'opening', 'prepare', 'A team exercise', 'Ransomware on a Monday morning', { scene: 'city-skyline', alt: 'Office towers before dawn, one floor still lit.' },
      'Three short briefings, each with a check, then your team runs a live tabletop together: roles, four updates revealed one at a time, private ideas and votes.'),
    spectrum('q-start-team', 'prepare', 'opening', 'Before we start: how well would your team work together in a ransomware incident tonight?', ['We would scramble', 'We know our roles'], { title: 'How ready is the team?' }),
    // ---- briefing 1: before
    chapter('ch-prepare', 'prepare', 'prepare', 'Briefing 1', 'Before: a plan you have practiced', { scene: 'road-ahead', alt: 'A road ahead, mapped before the trip.' },
      before ? `Watch first, in the Slatebox library: ${before}.` : undefined),
    briefing(lesson('prepare'), 'prepare', 'calendar', 'A calendar with the exercise circled: practice before it is real.', [[PAGE, 'Exercises, tested procedures and playbooks prepare staff and partners.'], [PROJECT, 'Preparation supports the response; lessons feed back into every function.']]),
    { id: 'c-check-prepare', pathStepId: 'check-prepare', era: 'prepare', kind: 'eraCheck', title: 'Check: before', slateRef: 'check-prepare' },
    // ---- briefing 2: during
    chapter('ch-during', 'during', 'during', 'Briefing 2', 'During: contain, clean out, tell', { scene: 'data-cloud', alt: 'Servers linked to a cloud, one of them cut off.' }),
    briefing(lesson('during'), 'during', 'lock', 'A padlock on a cut cable: contain, then clean out.', [[PAGE, 'Respond: categorize by type, contain, eradicate, coordinate and notify.']]),
    // the first move, once the briefing has shown it: the reveal repeats NIST's containment example
    {
      id: 'q-first-move', pathStepId: 'during', era: 'during', kind: 'predict', title: 'Your first move', interactionId: 'q-first-move', teaches: 'decide',
      prompt: 'Files on one laptop are being encrypted right now. What is the first move?',
      choices: ['Cut the laptop off onto an isolated network', 'Pay the ransom', 'Wait to see if it spreads', 'Restore everything from backup now'],
      answer: 'Cut the laptop off onto an isolated network',
      reveal: 'Contain first: NIST\'s example is moving a compromised computer onto an isolated network, so the incident stops spreading.',
      factId: 'rw-f8', cites: [PAGE],
    },
    // the class order starts the team's argument at inject 2
    rank('q-after-note', 'during', 'during', 'A ransom note threatens to publish copied files. What should your team do first?', ['Contain the infected systems', 'Brief leadership', 'Ask legal about notification duties', 'Check the backups', 'Draft a customer message'], { title: 'Rank it, then see the class', direction: 'first move at the top' }),
    // who hears what: NIST orders the first two (coordinate once the incident is analyzed and prioritized); notifying
    // and updating leadership go on as required and all along, and the labels say so rather than inventing an order
    pipeline('q-who-hears', 'during', 'during', 'Who hears what, in what order, and what runs alongside?', {
      slots: [
        // the captions say when, never the move itself (2026-12-10 replay: captions that echoed each piece made it word matching)
        { id: 'analyze', label: 'First', caption: 'Before anyone else is brought in.' },
        { id: 'coordinate', label: 'Then', caption: 'Once you know what it is and how urgent it is.' },
        { id: 'notify', label: 'As required', caption: 'When the law and contracts say so.' },
        { id: 'update', label: 'All along', caption: 'Throughout a major incident.' },
      ],
      pieces: [
        { id: 'p-analyze', label: 'Analyze and prioritize', slot: 'analyze', factId: 'rw-f10' },
        { id: 'p-coordinate', label: 'Coordinate the responders', slot: 'coordinate', factId: 'rw-f10' },
        { id: 'p-notify', label: 'Notify affected parties', slot: 'notify', factId: 'rw-f11' },
        { id: 'p-update', label: 'Update leadership regularly', slot: 'update', factId: 'rw-f12' },
      ],
      decoys: ['Post about it before anyone is told'],
      factId: 'rw-f10', graded: false, title: 'Who hears what',
    }),
    { id: 'c-check-during', pathStepId: 'check-during', era: 'during', kind: 'eraCheck', title: 'Check: during', slateRef: 'check-during' },
    // ---- briefing 3: after
    chapter('ch-after', 'after', 'after', 'Briefing 3', 'After: restore, verify, learn', { scene: 'clean-energy', alt: 'Wind turbines at dawn: systems coming back.' }),
    briefing(lesson('after'), 'after', 'magnifier', 'A magnifying glass over a backup: check it before you trust it.', [[PAGE, 'Recover: clean backups, checked first; public updates on recovery; lessons learned.']]),
    { id: 'c-check-after', pathStepId: 'check-after', era: 'after', kind: 'eraCheck', title: 'Check: after', slateRef: 'check-after' },
    reflect('q-reflect', 'after', 'after', 'What is the one gap in your plan you would most like the tabletop to test?', { toRetro: true }),
    // ---- together
    chapter('ch-together', 'exercise', 'after', 'With your team', 'Now run it together', { scene: 'team-meeting', alt: 'A team around one slate.' },
      'To run it, one of you copies this course into a project (Copy this course, on the course page) and shares the project with the team. Open the tabletop step there: the facilitator presses Start, everyone else presses Join, from a laptop or a phone. Take a role card and work each update as it arrives.'),
    { id: 'e-tabletop', pathStepId: 'tabletop', era: 'exercise', kind: 'exercise', title: 'Tabletop: ransomware on a Monday morning', slateRef: 'tabletop' },
    { id: 'e-retro', pathStepId: 'retro', era: 'exercise', kind: 'exercise', title: 'Retro: what we keep, change and fix', slateRef: 'retro' },
    spectrum('q-end-team', 'after', 'opening', 'Now: how well would your team work together in a ransomware incident tonight?', ['We would scramble', 'We know our roles'], { pairsWith: 'q-start-team', title: 'How far did the team move?' }),
    // the course map once more before the sources: the whole course in one view, briefings to tabletop (also keeps the
    // camera from cutting stop to stop at the end: a check group's first question frames only its own column now)
    { ...chapter('ch-sources', 'opening', 'after', 'Sources and license', 'Where this course comes from', { scene: 'learning', alt: 'Open books: every fact links to its page.' }, RW_ATTRIBUTION_SHORT), journey: { before: ['overview'] } },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your certificate', headline: 'Ransomware tabletop', body: 'Passed the briefing checks and took part in the team tabletop. Run it again in 12 months, with what you fixed.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'ransomware script')
  return {
    v: 1, courseId: 'ransomware-tabletop', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Anton', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Briefings adapted from NIST SP 800-61 Rev. 3', who: 'Nelson, Rekhi, Souppaya and Scarfone, National Institute of Standards and Technology', license: 'Public domain in the US (a work of the US government); NIST grants a worldwide right to derivative works', url: 'https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications' },
      { what: 'This course and its invented scenario', who: 'Slatebox LLC and contributors', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'Typefaces: Anton, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
