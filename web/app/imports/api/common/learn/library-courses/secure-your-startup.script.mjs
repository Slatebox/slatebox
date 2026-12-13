// The guided script of "Secure your startup" (catalog B1; course-script.mjs has the schema; camera: 2, a journey across
// one slate: the course map, a rail per part, a paper specimen per moment).
//
// Art direction: a founder's war room at night. Each part wears the color of its area of the Cybersecurity Framework
// wheel (the same six colors as the library's wheel, brightened for a dark ground): Govern gold, Identify blue,
// Protect violet, Detect and Respond orange, Recover teal, the attack red. Space Grotesk display, Inter text.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for how ready
// the company is (paired at the end), rankings for what worries you and what you fund first (the class view starts the
// argument), predictions before each reveal, a pipeline for how one click becomes a locked network, a reflection that
// keeps the top three gaps, and in the checks matches, trees (the founder's decisions by area; before and during an
// attack; first- and third-party coverage), an estimate and one-answer checks. Every graded truth names its fact
// (secure-your-startup.mjs); every fact names its page. Quotes are 15 words or fewer, verbatim and named. Art is the
// app's own kit: no agency logo, seal or figure.
import { pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-six-areas', 'c-check-six-areas', 'x-govern-identify', 'q-predict-insurance', 'x-protect', 'c-check-govern-protect'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-six-areas': ['csf-f2', 'csf-f6', 'csf-f8', 'csf-f9', 'csf-f10'],
  'x-govern-identify': ['gov-f3', 'gov-f4'],
  'x-protect': ['pr-f1', 'pr-f2', 'pr-f3', 'pr-f9'],
  'x-plans': ['rs-f1', 'rs-f2', 'rs-f3', 'rs-f4', 'rc-f1', 'rc-f2'],
  'x-ransomware': ['rw-f0', 'rw-f1', 'rw-f3', 'rw-f4', 'rw-f5', 'rw-f7', 'rw-f8', 'rw-f11'],
  'x-web-host-email': ['wh-f1', 'wh-f5', 'wh-f6', 'em-f1', 'em-f2', 'em-f3', 'em-f5'],
  'x-insurance': ['ins-f3', 'ins-f4', 'ins-f5', 'ins-f6', 'ins-f7', 'ins-f8', 'ins-f10', 'ins-f11'],
})

const VERIFIED = '2026-12-05'
/** The FTC's "Cybersecurity for Small Business" (September 2025): a work of the US government. */
export const FTC_PAGE = 'https://www.ftc.gov/business-guidance/small-businesses/cybersecurity'
/** NIST CSWP 29, The NIST Cybersecurity Framework (CSF) 2.0 (26 February 2024): not subject to copyright in the US. */
export const CSF_PAPER = 'https://doi.org/10.6028/NIST.CSWP.29'
const FTC_ORG = 'Federal Trade Commission'
const FTC_TITLE = 'Cybersecurity for Small Business'

const ERAS = [
  { id: 'opening', title: 'Secure your startup', span: 'Seven decisions', palette: { bg: '#0d1117', bg2: '#1c2330', ink: '#f3f5f8', accent: '#7aa2ff', accent2: '#ffb454', muted: '#b3bccb' } },
  { id: 'wheel', title: 'One wheel, six areas', span: 'Part 1', palette: { bg: '#0f1420', bg2: '#1d2638', ink: '#eef2fb', accent: '#8fb0ff', accent2: '#5fd3c4', muted: '#adb8cf' } },
  { id: 'govern', title: 'Govern, Identify, Protect', span: 'Parts 2 and 3', palette: { bg: '#150f24', bg2: '#2a2042', ink: '#f4f0ff', accent: '#f2c94c', accent2: '#b79cff', muted: '#c7bde0' } },
  { id: 'plans', title: 'Detect, Respond, Recover', span: 'Part 4', palette: { bg: '#1d0f0c', bg2: '#38201a', ink: '#fff1ec', accent: '#ff9a5a', accent2: '#7fd4ff', muted: '#d9bfb6' } },
  { id: 'ransomware', title: 'Ransomware', span: 'Part 5', palette: { bg: '#1a0a0d', bg2: '#33161b', ink: '#fff0f1', accent: '#ff6b7a', accent2: '#ffd166', muted: '#dbb7bc' } },
  { id: 'hosting', title: 'Web host and email', span: 'Part 6', palette: { bg: '#0a1524', bg2: '#152a45', ink: '#edf5ff', accent: '#5ab0ff', accent2: '#ffc46b', muted: '#a9c0da' } },
  { id: 'insurance', title: 'Cyber insurance', span: 'Part 7', palette: { bg: '#081a18', bg2: '#123430', ink: '#eafaf7', accent: '#4fd8c3', accent2: '#ffb3a1', muted: '#a6cfc8' } },
]

// one artifact per section of the FTC page (its own anchors), and the framework paper itself
const ftc = (id, anchor, section, check) => ({ id, type: 'page', title: `${FTC_TITLE}: ${section}`, org: FTC_ORG, date: '2025-09', venue: 'ftc.gov', url: `${FTC_PAGE}#${anchor}`, verifiedAt: VERIFIED, check })
const A = {
  basics: ftc('ftc-basics', 'cybersecurity_basics', 'Cybersecurity Basics', 'A strong password is at least 12 characters'),
  csf: ftc('ftc-csf', 'NIST_Framework', 'The NIST Cybersecurity Framework', 'Put the NIST CSF 2.0 to work in your business in these six areas'),
  email: ftc('ftc-email', 'email_authentication', 'Email Authentication', 'SPF verifies that a mail server is allowed to send email for a given domain'),
  host: ftc('ftc-host', 'web_host', 'Hiring a Web Host', 'When comparing services, make security a priority'),
  insurance: ftc('ftc-insurance', 'cyber_insurance', 'Cyber Insurance', 'Cyber insurance can help protect your business against losses'),
  attacks: ftc('ftc-attacks', 'common_cyberattacks', 'Common Cyberattacks', 'Most ransomware attacks start with phishing or scam emails'),
  paper: { id: 'nist-cswp-29', type: 'paper', title: 'The NIST Cybersecurity Framework 2.0 (white paper 29)', org: 'NIST', date: '2024-02-26', venue: 'National Institute of Standards and Technology', url: CSF_PAPER, verifiedAt: VERIFIED, check: 'all of the Functions relate to one another' },
}
const quote = (text) => ({ text, by: `${FTC_ORG}, ${FTC_TITLE}`, source: FTC_PAGE, check: text, verifiedAt: VERIFIED })

const exhibit = (stepId, era, title, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when: '2025', hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

export const STARTUP_ATTRIBUTION = 'Source: United States Federal Trade Commission, www.ftc.gov. Portions adapted from U.S. Federal Trade Commission materials, which are not subject to copyright in the United States. Not endorsed by the FTC. NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology. This course: CC BY 4.0.'

// the slate's own sources chapter: the same credit without the typed address (the course page and the credits carry
// the FTC's line word for word, with its address)
export const STARTUP_SOURCES_NOTE = 'Source: United States Federal Trade Commission. Portions adapted from U.S. Federal Trade Commission materials, which are not subject to copyright in the United States. Not endorsed by the FTC. NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology. No agency logo, seal or figure. This course: CC BY 4.0.'

/** The script, given the course's path steps (lessons with their facts, checks, the team vote). */
export function startupScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`startup script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    wheel: exhibit('six-areas', 'wheel', lesson('six-areas').title, 'target', 'A target with six rings: one framework, six areas worked on together.', [A.csf, A.paper], {
      quote: quote('It is not a one-size-fits-all approach'),
      ...notes('six-areas'),
      beforeAfter: { before: 'Security as a pile of tools', after: 'Six areas: Govern, Identify, Protect, Detect, Respond, Recover' },
    }),
    govern: exhibit('govern-identify', 'govern', lesson('govern-identify').title, 'books', 'A ledger: the duties you owe and the things you run, written down.', [A.csf], {
      quote: quote('Understand what assets your business relies on and identify cybersecurity risks.'),
      ...notes('govern-identify'),
      beforeAfter: { before: 'Nobody knows which apps hold customer data', after: 'One inventory, one risk list, one policy' },
      buildsOn: [{ id: 'x-six-areas', label: 'Govern at the hub' }],
    }),
    protect: exhibit('protect', 'govern', lesson('protect').title, 'shield', 'A shield: the short list of basics that stops most trouble.', [A.basics, A.csf], {
      quote: quote('When it comes to passwords, the longer, the stronger.'),
      ...notes('protect'),
      beforeAfter: { before: 'One password, everywhere', after: 'Multi-factor for everyone, backups off the network' },
      buildsOn: [{ id: 'x-govern-identify', label: 'Protect what you listed' }],
    }),
    plans: exhibit('plans', 'plans', lesson('plans').title, 'megaphone', 'A megaphone: who hears what, and when, once something goes wrong.', [A.csf], {
      quote: quote('Have plans in place before an incident happens'),
      ...notes('plans'),
      beforeAfter: { before: 'We will figure it out on the day', after: 'Three plans, written and tested' },
    }),
    ransomware: exhibit('ransomware', 'ransomware', lesson('ransomware').title, 'lock', 'A padlock on the network: one click can lock everyone out.', [A.attacks, A.basics], {
      quote: quote('Remember that paying ransom does not guarantee you get your data back.'),
      ...notes('ransomware'),
      beforeAfter: { before: 'Backups on the same network', after: 'A full backup the attacker cannot reach' },
      buildsOn: [{ id: 'x-plans', label: 'The plan, used' }],
    }),
    hosting: exhibit('web-host-email', 'hosting', lesson('web-host-email').title, 'globe', 'A globe: your website and your domain, seen by everyone.', [A.host, A.email], {
      quote: quote('When comparing services, make security a priority.'),
      ...notes('web-host-email'),
      beforeAfter: { before: 'Anyone can send mail as your domain', after: 'SPF, DKIM and DMARC set up' },
    }),
    insurance: exhibit('insurance', 'insurance', lesson('insurance').title, 'wallet', 'A wallet: what a policy pays for when something goes wrong.', [A.insurance], {
      quote: quote('Recovering from a cyberattack can be costly.'),
      ...notes('insurance'),
      buildsOn: [{ id: 'x-ransomware', label: 'Who pays for recovery' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'six-areas', 'A Slatebox course', 'Secure your startup', { scene: 'growth-summit', alt: 'A path climbing toward a summit: a small company\'s security decisions, one step at a time.' },
      'Seven short parts on the security decisions a small company actually makes, sorted by the six areas of the Cybersecurity Framework.'),
    // where the company stands, on a line; the last step draws how far you moved
    spectrum('q-start-ready', 'six-areas', 'opening', 'Before we start: how ready is your company for a customer\'s security questionnaire today?', ['Not ready at all', 'Ready today'], { title: 'How ready are you?' }),
    // a ranking with the class view: what founders worry about most
    rank('q-worry', 'six-areas', 'opening', 'What worries you most for your company?', ['Ransomware locking our files', 'A phishing email that fools someone', 'A breach at a supplier', 'A lost laptop with customer data'], { title: 'Rank it, then see the class', direction: 'biggest worry first' }),
    // ---- part 1
    chapter('ch-wheel', 'wheel', 'six-areas', 'Part 1', 'One wheel, six areas', { scene: 'growth-summit', alt: 'A path climbing a hill: a framework for any size of company.' }),
    X.wheel,
    eraCheck('wheel', 'check-six-areas', 'Check: one wheel, six areas'),
    // ---- part 2
    chapter('ch-govern', 'govern', 'govern-identify', 'Part 2', 'Govern and Identify', { scene: 'civic-building', alt: 'A building with columns: the duties a company owes.' }),
    X.govern,
    // the call to make once the lesson is on the slate: the reveal is the FTC's Govern list
    predict('q-predict-insurance', 'govern-identify', 'govern', 'Deciding whether to buy cyber insurance: which area of the framework is that?', ['Govern', 'Protect', 'Respond', 'Recover'],
      'Govern',
      'Govern: the FTC lists "determine whether cybersecurity insurance is appropriate for your business" there, beside your legal duties and your suppliers.',
      'gov-f3', [A.csf.url]),
    // ---- part 3
    chapter('ch-protect', 'govern', 'protect', 'Part 3', 'Protect: the basics', { scene: 'data-cloud', alt: 'Servers linked to a cloud, each one locked.' }),
    X.protect,
    // the budget trade-off: everything on the list is real, and you cannot fund it all this quarter
    rank('q-fund', 'protect', 'govern', 'You can fund three of these this quarter. Which come first?', ['Multi-factor for everyone', 'Backups off the network', 'Automatic updates', 'Staff training', 'An inventory of devices and apps'], { title: 'Rank it, then see the class', direction: 'first to fund at the top' }),
    eraCheck('govern', 'check-govern-protect', 'Check: govern, identify, protect'),
    // ---- part 4
    chapter('ch-plans', 'plans', 'plans', 'Part 4', 'Detect, Respond, Recover', { scene: 'road-ahead', alt: 'A road ahead, mapped before the trip.' }),
    spectrum('q-plan-tested', 'plans', 'plans', 'Where is your company\'s incident response plan today?', ['We have none', 'Written and tested'], { title: 'Where are you?' }),
    X.plans,
    eraCheck('plans', 'check-plans', 'Check: plans you test'),
    // ---- part 5
    chapter('ch-ransomware', 'ransomware', 'ransomware', 'Part 5', 'Ransomware: before and during', { scene: 'remote-desk', alt: 'A laptop on a desk at night, its screen gone dark.' }),
    X.ransomware,
    predict('q-predict-first-move', 'ransomware', 'ransomware', 'Files on one laptop are being encrypted right now. What do you do with that laptop?', ['Disconnect it from the network, leave it on', 'Switch it off at once', 'Leave it connected and run a scan', 'Restore it from backup right away'],
      'Disconnect it from the network, leave it on',
      'Disconnect infected devices from the network without powering them down: switching them off can lose information the investigation needs.',
      'rw-f5', [A.attacks.url]),
    // the arrows carry the idea: how one click becomes a locked network and a ransom note. After the room, so it practices
    // what the room taught (2026-12-10 replay: before it, the order was asked blind)
    pipeline('q-attack-path', 'ransomware', 'ransomware', 'How does a ransomware attack usually begin, step by step?', {
      slots: [
        { id: 'email', label: 'First', caption: 'A phishing or scam email arrives that looks legitimate.' },
        { id: 'click', label: 'Then', caption: 'One click on a link or an attachment downloads the software.' },
        { id: 'locked', label: 'Next', caption: 'The software holds the data hostage and everyone is locked out.' },
        { id: 'ransom', label: 'Finally', caption: 'The attackers ask for money or cryptocurrency.' },
      ],
      pieces: [
        { id: 'p-email', label: 'A convincing email', slot: 'email', factId: 'rw-f1' },
        { id: 'p-click', label: 'One click', slot: 'click', factId: 'rw-f0' },
        { id: 'p-locked', label: 'Everyone locked out', slot: 'locked', factId: 'rw-f0' },
        { id: 'p-ransom', label: 'The ransom demand', slot: 'ransom', factId: 'rw-f11' },
      ],
      decoys: ['The backup restores itself'], factId: 'rw-f0', graded: false, title: 'Assemble the attack',
    }),
    eraCheck('ransomware', 'check-ransomware', 'Check: ransomware'),
    // ---- part 6
    chapter('ch-hosting', 'hosting', 'web-host-email', 'Part 6', 'Your web host and your email', { scene: 'science-lab', alt: 'A workbench: checking a service before you trust it.' }),
    X.hosting,
    // a ranking with the class view: the first question you would put to a web host
    rank('q-host-first', 'web-host-email', 'hosting', 'Choosing a web host: which question would you ask first?', ['Is TLS included in the plan?', 'Who can change the site, with multi-factor?', 'Any recent breaches, and how handled?', 'Where is visitor data kept, encrypted?'], { title: 'Rank it, then see the class', direction: 'first question at the top' }),
    eraCheck('hosting', 'check-web-host-email', 'Check: web host and email'),
    // ---- part 7
    chapter('ch-insurance', 'insurance', 'insurance', 'Part 7', 'Cyber insurance', { scene: 'money-growth', alt: 'Coins stacked beside a rising line: what a policy pays back.' }),
    X.insurance,
    predict('q-predict-coverage', 'insurance', 'insurance', 'A breach means you must recover stolen data and run a customer call center. Which coverage typically pays?', ['First-party', 'Third-party', 'Neither', 'Only a separate ransom policy'],
      'First-party',
      'First-party coverage pays your own costs. It typically pays for legal counsel on notification duties, recovering lost or stolen data, customer notification and call centers, lost income from business interruption, crisis management, cyberextortion, forensics, and fees, fines and penalties.',
      'ins-f3', [A.insurance.url]),
    eraCheck('insurance', 'check-insurance', 'Check: cyber insurance'),
    // ---- closing
    reflect('q-reflect-gaps', 'insurance', 'insurance', 'Write your company\'s top three security gaps, most urgent first.', { toRetro: true }),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-ready', 'insurance', 'opening', 'Now: how ready is your company for a customer\'s security questionnaire?', ['Not ready at all', 'Ready today'], { pairsWith: 'q-start-ready', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'insurance', 'Sources and license', 'Where this course comes from', { scene: 'learning', alt: 'Open books: every fact links to its page.' }, STARTUP_SOURCES_NOTE),
    { id: 'e-gap-vote', pathStepId: 'gap-vote', era: 'opening', kind: 'exercise', title: 'Team exercise: the one gap we close first', slateRef: 'gap-vote' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your certificate', headline: 'Startup security decisions', body: 'Finished every part and passed each check. Close your first gap this month, and take it again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'startup script')
  return {
    v: 1, courseId: 'secure-your-startup', readOnly: true,
    // a guided journey across the one slate: seven parts along one line, each part's page pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Source: United States Federal Trade Commission, www.ftc.gov. Portions adapted from U.S. Federal Trade Commission materials ("Cybersecurity for Small Business"), which are not subject to copyright in the United States. Changes: rewritten in our own words with new visuals and checks. Not endorsed by the FTC.', who: 'Federal Trade Commission', license: 'Public domain in the US (a work of the US government)', url: 'https://www.ftc.gov/policy-notices/website-policy' },
      { what: 'NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology. The wheel is described in words, never NIST\'s figure. Not endorsed by NIST.', who: 'National Institute of Standards and Technology', license: 'Not subject to copyright in the US; NIST grants a worldwide right to derivative works', url: 'https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications' },
      { what: 'This course', who: 'Slatebox LLC and contributors', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
