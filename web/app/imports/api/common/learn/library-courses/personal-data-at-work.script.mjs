// The guided script of "Handling personal data at work" (course v2, camera 2; imports/api/common/learn/course-script.mjs
// has the schema): a section per lesson, each with its exhibit (the pages and articles it rests on, a short quote from
// one of them), the learner's own answers in between, and the lesson's knowledge check, then the team's data map.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for where you
// stand, a prediction for a call people often get wrong, a ranking for what to cut first, a pipeline for a request that
// moves through steps, a ranking of real incidents by risk, a poll of where the team keeps data, and in the checks a
// tree (special category data is a kind of personal data), matches, estimates, a timeline of deadlines and an order.
// Each check opens on a one-tap question, so the camera's wide frame of the check never holds a detailed board. Only class
// totals are ever shown.
//
// Every graded truth names its fact (personal-data-at-work.mjs); every fact names its ICO page or GDPR article. Quotes
// are 15 words or fewer, verbatim from where they are named. Art is the app's own kit: no ICO image or logo, no EU emblem.
import { pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-what-is-personal-data', 'x-special-category', 'c-check-what-is-personal-data', 'x-collect-less', 'x-lawful-basis', 'c-check-collect-and-basis'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-what-is-personal-data': ['pd-f2', 'pd-f3', 'pd-f4', 'pd-f5'],
  'x-special-category': ['pd-f6', 'pd-f7', 'pd-f8', 'pd-f9'],
  'x-collect-less': ['min-f2'],
  'x-lawful-basis': ['lb-f2', 'lb-f3', 'lb-f4', 'lb-f5', 'lb-f6', 'lb-f7', 'lb-f8'],
  'x-subject-access': ['sar-f2', 'sar-f3', 'sar-f4', 'sar-f6', 'sar-f7', 'sar-f8'],
  'x-breaches': ['br-f3', 'br-f4', 'br-f5'],
  'x-who-to-tell': ['br-f6', 'br-f7'],
})

const VERIFIED = '2026-12-05'
/** Regulation (EU) 2016/679 on EUR-Lex: the Official Journal text in English (each article has its own anchor). */
export const GDPR = 'https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng'
const LEGAL_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const OGL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
const ICO_GUIDE = 'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/'
/** The ICO pages the course adapts (text only, OGL v3.0). */
export const ICO = Object.freeze({
  personal: ICO_GUIDE + 'personal-information-what-is-it/what-is-personal-data/what-is-personal-data/',
  special: ICO_GUIDE + 'lawful-basis/special-category-data/what-is-special-category-data/',
  minimisation: ICO_GUIDE + 'data-protection-principles/a-guide-to-the-data-protection-principles/data-minimisation/',
  lawful: ICO_GUIDE + 'lawful-basis/a-guide-to-lawful-basis/',
  sar: ICO_GUIDE + 'subject-access-requests/a-guide-to-subject-access/',
  breach: 'https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/personal-data-breaches-a-guide/',
})
const GDPR_BY = 'Regulation (EU) 2016/679 (GDPR)'

// A records-office look (catalog plan F1: one customer record's journey): deep ink grounds like a filing room at night,
// a teal "personal" accent and a warm amber for the record itself. Each passes WCAG AA (ink and muted 4.5:1 on bg and
// bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Handling personal data at work', span: 'Seven lessons', palette: { bg: '#10151a', bg2: '#1f2933', ink: '#f3f6f8', accent: '#2dd4bf', accent2: '#fbbf24', muted: '#b8c4ce' } },
  { id: 'what', title: 'What counts as personal data', span: 'Lessons 1 and 2', palette: { bg: '#0b1d24', bg2: '#123340', ink: '#ecf8fb', accent: '#5eead4', accent2: '#fcd34d', muted: '#a9cbd5' } },
  { id: 'collect', title: 'Collect less, with a reason', span: 'Lessons 3 and 4', palette: { bg: '#18140b', bg2: '#332a14', ink: '#fdf8ec', accent: '#fbbf24', accent2: '#67e8f9', muted: '#d8cba8' } },
  { id: 'access', title: 'When someone asks for their data', span: 'Lesson 5', palette: { bg: '#121426', bg2: '#22264a', ink: '#f1f2ff', accent: '#a5b4fc', accent2: '#fda4af', muted: '#c3c6e6' } },
  { id: 'breach', title: 'The first 72 hours', span: 'Lessons 6 and 7', palette: { bg: '#220f10', bg2: '#421b1d', ink: '#fff0f0', accent: '#fb7185', accent2: '#fde68a', muted: '#dfb9ba' } },
]

/** An ICO guidance page as an artifact card: its own date as the page showed it, or the year it was read. */
const icoPage = (id, title, url, date, check) => ({ id, type: 'page', title: `ICO: ${title}`, org: 'Information Commission\u2019s Office', date, venue: 'ico.org.uk, UK GDPR guidance', url, verifiedAt: VERIFIED, check })
/** An article of the GDPR as an artifact card: its anchor on EUR-Lex, a phrase the page holds. */
const law = (id, title, anchor, check) => ({ id, type: 'law', title, org: 'European Union', date: '2016-04-27', venue: 'EUR-Lex, Official Journal L 119', url: `${GDPR}#${anchor}`, verifiedAt: VERIFIED, check })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: VERIFIED })
/** A quick poll of the class: no right answer, only totals shown (stance). */
const poll = (id, pathStepId, era, prompt, options, { title = 'Quick poll' } = {}) => ({ id, pathStepId, era, kind: 'poll', title, interactionId: id, teaches: 'stance', prompt, options: [...options] })
const reader = (stepId, era, artifact, title) => ({ id: `r-${artifact.id}`, pathStepId: stepId, era, kind: 'artifact', title, artifact, reader: 'side' })

const A = {
  personal: icoPage('ico-personal', 'What is personal data?', ICO.personal, '2026', 'A name and a corporate email address clearly relates to a particular individual'),
  special: icoPage('ico-special', 'What is special category data?', ICO.special, '2026', 'However, both are data concerning health'),
  minimisation: icoPage('ico-minimisation', 'Principle (c): Data minimisation', ICO.minimisation, '2026', 'You must not collect personal data on the off-chance that it might be useful in the future'),
  lawful: icoPage('ico-lawful', 'A guide to lawful basis', ICO.lawful, '2026-04-02', 'There are seven lawful bases available for you to use'),
  sar: icoPage('ico-sar', 'A guide to subject access', ICO.sar, '2026-07-16', 'People can make SARs verbally or in writing, including via social media'),
  breach: icoPage('ico-breach', 'Personal data breaches: a guide', ICO.breach, '2025-08-20', 'Human error is the leading cause of reported data breaches'),
  art4: law('gdpr-4', 'GDPR Article 4: definitions', 'art_4', 'any information relating to an identified or identifiable natural person'),
  art5: law('gdpr-5', 'GDPR Article 5: principles relating to processing', 'art_5', 'adequate, relevant and limited to what is necessary in relation to the purposes'),
  art6: law('gdpr-6', 'GDPR Article 6: lawfulness of processing', 'art_6', 'Processing shall be lawful only if and to the extent that at least one of the following applies'),
  art12: law('gdpr-12', 'GDPR Article 12: how to answer a request', 'art_12', 'That period may be extended by two further months where necessary'),
  art9: law('gdpr-9', 'GDPR Article 9: special categories of personal data', 'art_9', 'religious or philosophical beliefs, or trade union membership'),
  art34: law('gdpr-34', 'GDPR Article 34: telling the people affected', 'art_34', 'the controller shall communicate the personal data breach to the data subject without undue delay'),
  art33: law('gdpr-33', 'GDPR Article 33: notifying a breach to the regulator', 'art_33', 'not later than 72 hours after having become aware of it'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

/** The script, given the course's path steps (lessons with their facts, checks, the team exercise). */
export function personalDataScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`personal data script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    'what-is-personal-data': exhibit('what-is-personal-data', 'what', lesson('what-is-personal-data').title, '2016', 'magnifier', 'A magnifying glass over a record: who can be identified from it?', [A.art4, A.personal], {
      quote: quote('any information relating to an identified or identifiable natural person', `${GDPR_BY}, Article 4(1)`, A.art4.url),
      ...notes('what-is-personal-data'),
      beforeAfter: { before: 'Only names and ID numbers count', after: 'Anything that identifies a living person counts' },
    }),
    'special-category': exhibit('special-category', 'what', lesson('special-category').title, '2016', 'heart', 'A heart: health and other data that can do people real harm if misused.', [A.art9, A.special], {
      quote: quote('However, both are data concerning health.', 'Information Commission\u2019s Office, What is special category data? (undated; read 5 December 2026)', A.special.url),
      ...notes('special-category'),
      beforeAfter: { before: 'Only medical records are sensitive', after: 'A broken leg, a union card or a fingerprint needs extra care' },
      buildsOn: [{ id: 'x-what-is-personal-data', label: 'Still personal data' }],
    }),
    'collect-less': exhibit('collect-less', 'collect', lesson('collect-less').title, '2016', 'envelope', 'An envelope with only what it needs inside.', [A.art5, A.minimisation], {
      quote: quote('adequate, relevant and limited to what is necessary in relation to the purposes', `${GDPR_BY}, Article 5(1)(c)`, A.art5.url),
      ...notes('collect-less'),
      beforeAfter: { before: 'Ask for everything, it might be useful', after: 'Ask only for what the purpose needs' },
    }),
    'lawful-basis': exhibit('lawful-basis', 'collect', lesson('lawful-basis').title, '2026', 'books', 'A shelf of books: the bases to choose from.', [A.art6, A.lawful], {
      quote: quote('There is no hierarchy in the order of the list in the UK GDPR.', 'Information Commission’s Office, A guide to lawful basis (2 April 2026)', A.lawful.url),
      ...notes('lawful-basis'),
      buildsOn: [{ id: 'x-collect-less', label: 'Why you hold it' }],
    }),
    'subject-access': exhibit('subject-access', 'access', lesson('subject-access').title, '2026', 'calendar', 'A calendar with one month circled.', [A.sar, A.art12], {
      quote: quote('People can make SARs verbally or in writing, including via social media.', 'Information Commission’s Office, A guide to subject access (16 July 2026)', A.sar.url),
      ...notes('subject-access'),
      beforeAfter: { before: 'Only formal letters to the right address count', after: 'Any message asking for my data is a request' },
    }),
    breaches: exhibit('breaches', 'breach', lesson('breaches').title, '2016', 'clock', 'A clock: 72 hours from the moment you know.', [A.art33, A.breach], {
      quote: quote('not later than 72 hours after having become aware of it', `${GDPR_BY}, Article 33(1)`, A.art33.url),
      ...notes('breaches'),
      beforeAfter: { before: 'Report it on Monday', after: 'Tell the right person now: the 72 hours run all weekend' },
      buildsOn: [{ id: 'x-what-is-personal-data', label: 'Whose data it is' }],
    }),
    'who-to-tell': exhibit('who-to-tell', 'breach', lesson('who-to-tell').title, '2016', 'megaphone', 'A megaphone: tell the people at risk, quickly.', [A.art34, A.breach], {
      quote: quote('communicate the personal data breach to the data subject without undue delay', `${GDPR_BY}, Article 34(1)`, A.art34.url),
      ...notes('who-to-tell'),
      beforeAfter: { before: 'Keep quiet unless the regulator asks', after: 'Tell the people at high risk, and record every breach' },
      buildsOn: [{ id: 'x-breaches', label: 'After the report' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'what-is-personal-data', 'A Slatebox course', 'Handling personal data at work', { scene: 'shield-records', alt: 'Customer records kept behind a locked shield, and a person who asked to see theirs.' },
      'Follow one customer record from the moment you collect it to the day you delete it: what counts, why you hold it, who can ask for it, and what to do when it leaks. This course is general information, not legal advice.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'what-is-personal-data', 'opening', 'Before we start: how sure are you about what the GDPR asks of you when you handle customer data?', ['Not at all', 'Very sure'], { title: 'How sure are you?' }),
    // ---- lesson 1: what counts
    chapter('ch-what', 'what', 'what-is-personal-data', 'Lessons 1 and 2', 'What counts as personal data', { scene: 'remote-desk', alt: 'A desk with a laptop: personal data is in everyday work.' }),
    X['what-is-personal-data'],
    // a call people often get wrong: a work address feels like company data, but it names a person
    predict('q-predict-work-email', 'what-is-personal-data', 'what', 'A customer\'s work email, like jo.smith@acme.example, sits in your sales tool. Is it personal data?',
      ['Yes, it identifies a person', 'No, it belongs to the company', 'Only with a home address', 'Only if they are in the EU'],
      'Yes, it identifies a person',
      'A name and a corporate email address relate to a particular person, so they are personal data. Information about the company itself, like its registration number, is not.',
      'pd-f2', [A.personal.url]),
    X['special-category'], reader('special-category', 'what', A.special, 'Read: what is special category data?'),
    eraCheck('what', 'check-what-is-personal-data', 'Check: what counts as personal data'),
    // ---- lessons 2 and 3: collect less, with a reason
    chapter('ch-collect', 'collect', 'collect-less', 'Lessons 3 and 4', 'Collect less, with a reason', { scene: 'team-meeting', alt: 'People around a table deciding what a form really needs.' }),
    // the learner's own order before the principle: what they would cut from an over-eager form (kept, the class sees totals)
    rank('q-cut-first', 'collect-less', 'collect', 'Your signup form for a free trial asks for all of these. What would you cut first?', ['Date of birth', 'Home address', 'Job title', 'Phone number', 'Company size'], { title: 'Cut it, then see the class', direction: 'cut first at the top' }),
    X['collect-less'],
    X['lawful-basis'],
    eraCheck('collect', 'check-collect-and-basis', 'Check: collect less, with a reason'),
    // ---- lesson 4: subject access
    chapter('ch-access', 'access', 'subject-access', 'Lesson 5', 'When someone asks for their data', { scene: 'learning', alt: 'Books under a lamp: finding everything you hold about one person.' }),
    X['subject-access'],
    // the request's flow, with the tempting shortcut as the decoy (practice: the true slots show once it is checked).
    // After the room, so it practices what the room taught (2026-12-10 replay: before it, the order was asked blind)
    pipeline('q-sar-flow', 'subject-access', 'access', 'A customer writes "send me everything you have on me" in a support chat. What does your team do, step by step?', {
      slots: [
        { id: 'recognize', label: 'First', caption: 'Treat it as a subject access request: no form or special words needed.' },
        { id: 'identity', label: 'Then', caption: 'If you are unsure who they are, ask for proof of identity at once: the clock starts when it arrives.' },
        { id: 'search', label: 'Next', caption: 'Make a reasonable and proportionate search for their data.' },
        { id: 'reply', label: 'Finally', caption: 'Send it securely, clearly, within one month.' },
      ],
      pieces: [
        { id: 'p-recognize', label: 'Log it as an access request', slot: 'recognize', factId: 'sar-f4' },
        { id: 'p-identity', label: 'Confirm who is asking', slot: 'identity', factId: 'sar-f6' },
        { id: 'p-search', label: 'Search where their data lives', slot: 'search', factId: 'sar-f7' },
        { id: 'p-reply', label: 'Reply securely within a month', slot: 'reply', factId: 'sar-f8' },
      ],
      decoys: ['Ask for our request form first'],
      factId: 'sar-f3', graded: false, title: 'Assemble the flow',
    }),
    eraCheck('access', 'check-subject-access', 'Check: when someone asks for their data'),
    // ---- lesson 5: breaches
    chapter('ch-breach', 'breach', 'breaches', 'Lessons 6 and 7', 'A breach at 4pm on a Friday', { scene: 'city-skyline', alt: 'A skyline at dusk: the weekend is starting, the clock is not stopping.' }),
    X.breaches,
    predict('q-predict-friday', 'breaches', 'breach', 'Friday, 4pm: a colleague emails a spreadsheet of 300 customers\' names and card-payment history to the wrong client. What happens next?',
      ['Report it to the regulator within 72 hours if a risk is likely', 'Wait until Monday to decide', 'Nothing: it was an accident', 'Report it only if the client complains'],
      'Report it to the regulator within 72 hours if a risk is likely',
      'Sending personal data to the wrong recipient is a breach, accident or not. If a risk to people is likely, you must notify the ICO, the regulator, within 72 hours of becoming aware, weekends included; if it is unlikely, you do not have to report it, but you should document why.',
      'br-f4', [A.breach.url, A.art33.url]),
    // the class's own order of real incidents by risk to people, before the graded check (kept: a team's shared view)
    rank('q-rank-risk', 'breaches', 'breach', 'Which of these incidents puts the people in the data most at risk?', ['A stolen laptop with an unencrypted customer database', 'A staff phone list left on a train', 'An invoice emailed to the wrong customer', 'A deleted file restored from backup within the hour'], { title: 'Rank it, then see the class', direction: 'highest risk first' }),
    X['who-to-tell'], reader('who-to-tell', 'breach', A.breach, 'Read the ICO guide to personal data breaches'),
    eraCheck('breach', 'check-breaches', 'Check: the first 72 hours'),
    // ---- closing
    poll('q-where-data', 'breaches', 'opening', 'Where does most of your team\'s customer data live today?', ['One main system', 'A few tools we know', 'Many tools and exports', 'We are not sure'], { title: 'Where is it?' }),
    reflect('q-reflect-change', 'breaches', 'opening', 'Write one change your team could make this month: a field to stop collecting, a basis to write down, or a place to clean up.', { toRetro: true }),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-confidence', 'breaches', 'opening', 'Now: how sure are you about what the GDPR asks of you when you handle customer data?', ['Not at all', 'Very sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'breaches', 'Where this comes from', 'The regulator\'s guidance and the law itself', { scene: 'civic-building', alt: 'A public building: guidance and law, read closely.' },
      'Adapted from Information Commission’s Office guidance pages (each named and dated in the course), licensed under the Open Government Licence. Articles quoted from Regulation (EU) 2016/679, © European Union, on EUR-Lex; only the Official Journal text is authentic. Not endorsed by the ICO or the European Union. General information, not legal advice.'),
    { id: 'e-data-map', pathStepId: 'data-map', era: 'opening', kind: 'exercise', title: 'Team exercise: where our customer data lives', slateRef: 'data-map' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Handling personal data at work', body: 'Finished every lesson and passed each knowledge check. Take it again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'personal data script')
  return {
    v: 1, courseId: 'personal-data-at-work', readOnly: true,
    // a guided journey across the one slate: the record's journey of five lessons, each lesson's pages pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Fraunces', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Text adapted from What is personal data? (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, What is personal data?, undated; read 5 December 2026, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.personal },
      { what: 'Text adapted from What is special category data? (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, What is special category data?, undated; read 5 December 2026, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.special },
      { what: 'Text adapted from Principle (c): Data minimisation (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, Principle (c): Data minimisation, undated; read 5 December 2026, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.minimisation },
      { what: 'Text adapted from A guide to lawful basis (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, A guide to lawful basis, 2 April 2026, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.lawful },
      { what: 'Text adapted from A guide to subject access (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, A guide to subject access, 16 July 2026, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.sar },
      { what: 'Text adapted from Personal data breaches: a guide (ICO guidance), restructured and explained in plain words with new questions and visuals', who: 'Information Commission\u2019s Office, Personal data breaches: a guide, 20 August 2025, licensed under the Open Government Licence', license: 'Open Government Licence v3.0', url: ICO.breach },
      { what: 'Text: Regulation (EU) 2016/679 (GDPR), Articles 4, 5, 6, 9, 12, 15, 33, 34 and 83, quoted and explained in plain words', who: '© European Union, https://eur-lex.europa.eu (only the Official Journal text is authentic)', license: 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)', url: LEGAL_NOTICE },
      { what: 'The Open Government Licence v3.0 the ICO text is used under', who: 'The National Archives', license: 'Open Government Licence v3.0', url: OGL },
      { what: 'Typefaces: Fraunces, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
