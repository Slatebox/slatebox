// The guided script of "Your first week here: an onboarding course you copy and make yours" (course v2, camera 2;
// imports/api/common/learn/course-script.mjs has the schema): a section per lesson, each teaching first (its exhibit:
// the pages it cites, one short named quote where it helps), then practice with a hint, then the badge check. A guess
// (a prediction or an estimate, never scored) comes after the teaching it asks about (owner 2026-12-13).
//
// Interactions, each picked for its concept: an estimate for Gallup's onboarding figure, a tree for which sign a moment
// builds, a ranking of what helps most in week one, a prediction of where sign-in gaps hide, spectrums for where the
// team stands, and a reflection that names one thing the next new teammate should have on day one. Every graded truth
// names its fact (your-first-week-here.mjs); every fact names its page. Art is the app's own kit; no logo.
import { estimate, pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-first-weeks', 'c-check-first-weeks', 'x-four-signs', 'c-check-four-signs', 'x-buddy-and-mentor'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-first-weeks': ['ob-f1', 'ob-f2', 'ob-f3', 'ob-f4', 'ob-f5', 'ob-f6'],
  'x-four-signs': ['ob-f7', 'ob-f8', 'ob-f9', 'ob-f10', 'ob-f11', 'ob-f12'],
  'x-buddy-and-mentor': ['ob-f13', 'ob-f14', 'ob-f15', 'ob-f16', 'ob-f17'],
  'x-secure-day-one': ['ob-f18', 'ob-f20', 'ob-f21', 'ob-f22', 'ob-f23'],
  'x-make-it-yours': ['ob-f26', 'ob-f27', 'ob-f28', 'ob-f29', 'ob-f30', 'ob-f31', 'ob-f32', 'ob-f33'],
})

export const FIRST_WEEK_VERIFIED = '2026-12-08'
export const FIRST_WEEK_NOT_ENDORSED = 'Not affiliated with or endorsed by Gallup, SHRM, CISA or NIST.'
/** The pages the course cites (facts and short quotes only; nothing adapted). */
export const FIRST_WEEK_SOURCES = Object.freeze({
  gallup: 'https://www.gallup.com/workplace/235121/why-onboarding-experience-key-retention.aspx',
  wiki: 'https://en.wikipedia.org/wiki/Onboarding',
  cisaSmb: 'https://www.cisa.gov/cyber-guidance-small-businesses',
  cisaWorld: 'https://www.cisa.gov/secure-our-world',
  nist: 'https://csrc.nist.gov/pubs/sp/800/50/r1/final',
})
const S = FIRST_WEEK_SOURCES

// One palette per lesson, each from a course already passing the contrast test (ink and muted 4.5:1 on bg and bg2,
// accent 3:1 on bg): a warm welcome, then teal, coral, green, blue and violet.
const ERAS = [
  { id: 'opening', title: 'Your first week here', span: 'Five lessons', palette: { bg: '#1a1410', bg2: '#33281f', ink: '#fff6ec', accent: '#ffb86b', accent2: '#8ee6c9', muted: '#d6c4b1' } },
  { id: 'weeks', title: 'Why the first weeks matter', span: 'Lesson 1', palette: { bg: '#081a18', bg2: '#123430', ink: '#eafaf7', accent: '#4fd8c3', accent2: '#ffb3a1', muted: '#a6cfc8' } },
  { id: 'signs', title: 'Four signs', span: 'Lesson 2', palette: { bg: '#1a1026', bg2: '#2e1d45', ink: '#f8f1fb', accent: '#ff8fa3', accent2: '#b9a6ff', muted: '#cdbfd9' } },
  { id: 'people', title: 'A buddy and a mentor', span: 'Lesson 3', palette: { bg: '#081c12', bg2: '#123323', ink: '#eef8f0', accent: '#7ee0a0', accent2: '#9ad7ff', muted: '#a8cbb6' } },
  { id: 'secure', title: 'Secure from day one', span: 'Lesson 4', palette: { bg: '#0a1524', bg2: '#152a45', ink: '#edf5ff', accent: '#5ab0ff', accent2: '#ffc46b', muted: '#a9c0da' } },
  { id: 'yours', title: 'Make it yours', span: 'Lesson 5', palette: { bg: '#150f24', bg2: '#2a2042', ink: '#f4f0ff', accent: '#f2c94c', accent2: '#b79cff', muted: '#c7bde0' } },
]

const article = (id, title, org, date, url, check) => ({ id, type: 'article', title, org, date, venue: org, url, verifiedAt: FIRST_WEEK_VERIFIED, check })
const pageOf = (id, title, org, date, url, check) => ({ id, type: 'page', title, org, date, venue: org, url, verifiedAt: FIRST_WEEK_VERIFIED, check })
const record = (id, title, org, date, url, check) => ({ id, type: 'record', title, org, date, venue: org, url, verifiedAt: FIRST_WEEK_VERIFIED, check })
const A = {
  gallup: article('gallup-onboarding', 'Why the Onboarding Experience Is Key for Retention', 'Gallup', '2018-02', S.gallup, 'Why the Onboarding Experience Is Key for Retention'),
  wiki: pageOf('wikipedia-onboarding', 'Onboarding', 'Wikipedia', '2026-11', S.wiki, 'organizational socialization'),
  cisaSmb: pageOf('cisa-small-business', 'Cyber Guidance for Small Businesses', 'CISA', '2026-11', S.cisaSmb, 'Cyber Guidance for Small Businesses'),
  cisaWorld: pageOf('cisa-secure-our-world', 'Cybersecurity Awareness Month: the 4 core steps', 'CISA', '2026-10', S.cisaWorld, 'Everyone should take these 4 core steps'),
  nist: record('nist-sp-800-50r1', 'NIST SP 800-50 Rev. 1, Building a Cybersecurity and Privacy Learning Program', 'NIST', '2024-09', S.nist, 'Building a Cybersecurity and Privacy Learning Program'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Your guess, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: FIRST_WEEK_VERIFIED })

/** The script, given the course's path steps (lessons with their facts, checks). */
export function firstWeekScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`first week script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    weeks: exhibit('first-weeks', 'weeks', lesson('first-weeks').title, 'The first 18 months', 'road-ahead', 'A road ahead from the first day.', [A.gallup, A.wiki], {
      ...notes('first-weeks'),
      quote: quote('onboarding involves a series of firsts', 'Gallup, Why the Onboarding Experience Is Key for Retention', S.gallup),
      beforeAfter: { before: 'Here is your laptop, good luck', after: 'A planned first week that keeps the promise' },
    }),
    signs: exhibit('four-signs', 'signs', lesson('four-signs').title, 'Weeks one to twelve', 'growth-summit', 'A path up a hill: clarity, confidence, belonging, culture.', [A.wiki], {
      ...notes('four-signs'),
      beforeAfter: { before: '"How is it going?" "Fine."', after: 'Clear on the work, able, accepted, in the know' },
      buildsOn: [{ id: 'x-first-weeks', label: 'Why weeks matter' }],
    }),
    people: exhibit('buddy-and-mentor', 'people', lesson('buddy-and-mentor').title, 'Before day one', 'team-meeting', 'A team around a table, one seat saved.', [A.wiki], {
      ...notes('buddy-and-mentor'),
      beforeAfter: { before: 'Ask the manager everything', after: 'A buddy for daily questions, a mentor for the long view' },
      buildsOn: [{ id: 'x-four-signs', label: 'Belonging takes people' }],
    }),
    secure: exhibit('secure-day-one', 'secure', lesson('secure-day-one').title, 'Day one', 'civic-building', 'A civic building: a front door that checks who comes in.', [A.cisaSmb, A.cisaWorld], {
      ...notes('secure-day-one'),
      quote: quote('Culture cannot be delegated.', 'CISA, Cyber Guidance for Small Businesses', S.cisaSmb),
      beforeAfter: { before: 'Accounts set up "later"', after: 'MFA on before the first email' },
      buildsOn: [{ id: 'x-buddy-and-mentor', label: 'People first, then accounts' }],
    }),
    dated: {
      ...exhibit('secure-day-one', 'secure', 'Advice that changed', 'Then and now', 'city-skyline', 'A skyline at night: the threats moved, so the advice did too.', [A.cisaSmb], {
        whatChanged: 'Much of the security advice new hires hear is out of date. Cafe wi-fi was a fear a decade ago; today most compromises start with a phishing message and a stolen sign-in.',
        whyItMattered: 'So teach the habits that stop today\'s attacks: MFA everywhere (any kind beats none, phishing-resistant FIDO is best), a password manager, updates, and a fast report when something looks wrong.',
        beforeAfter: { before: 'Never use public wi-fi', after: 'Turn on MFA, report phishing, update' },
        buildsOn: [{ id: 'x-secure-day-one', label: 'The core steps' }],
      }),
      id: 'x-secure-day-one-dated',
    },
    yours: exhibit('make-it-yours', 'yours', lesson('make-it-yours').title, 'After week one', 'welcome-desk', 'The welcome desk again, ready for the next person.', [A.nist, A.cisaSmb], {
      ...notes('make-it-yours'),
      beforeAfter: { before: 'A checklist from three years ago', after: 'A course your team updates when anything changes' },
      buildsOn: [{ id: 'x-secure-day-one-dated', label: 'Advice changes' }],
    }),
    current: {
      ...exhibit('make-it-yours', 'yours', 'Keep it current', 'Every quarter', 'learning', 'Books under a lamp: the course, revised.', [A.nist, A.gallup], {
        whatChanged: 'After each new hire, ask them what was missing and add it. Review the course every quarter, the way CISA asks small teams to review their incident plan, and after any change of tools.',
        whyItMattered: 'Measure what matters: did the newcomer turn on MFA in week one, finish a first project, and know who to ask? Those answers, not slide counts, say whether onboarding worked.',
        beforeAfter: { before: 'Written once, never opened', after: 'Asked, measured, revised every quarter' },
        buildsOn: [{ id: 'x-make-it-yours', label: 'Copy it, change it' }],
      }),
      id: 'x-make-it-yours-current',
    },
  }
  const steps = [
    chapter('ch-open', 'opening', 'first-weeks', 'A Slatebox course', 'Your first week here', { scene: 'welcome-desk', alt: 'A welcome desk with a laptop, a badge, a key and a teammate waving hello.' },
      'Five lessons for a first week that works: why it matters, four signs of settling in, a buddy and a mentor, secure accounts from day one, and a course you keep current. Take it as a new hire, or as the manager planning the week.'),
    spectrum('q-start-confidence', 'first-weeks', 'opening', 'Before we start: how sure are you that your team\'s next new hire will have a great first week?', ['Not at all', 'Completely sure'], { title: 'How sure are you?' }),
    // ---- lesson 1: the figures, then recall one
    chapter('ch-weeks', 'weeks', 'first-weeks', 'Lesson 1', 'Why the first weeks decide so much', { scene: 'road-ahead', alt: 'A road ahead.' }),
    X.weeks,
    { ...estimate('q-guess-onboarding', 'first-weeks', 'weeks', 'What share of employees strongly agree their organization does a great job onboarding new people?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 12, tolerance: { kind: 'abs', full: 5, half: 15 },
      reveal: 'Only 12 percent, in Gallup\'s finding. Most people remember a first week that did not keep the promise.', factId: 'ob-f1', title: 'Your guess',
    }), hint: 'Think of the first weeks you and your friends have had. Would most call them great?' },
    eraCheck('weeks', 'check-first-weeks', 'Badge check: why the first weeks matter'),
    // ---- lesson 2: teach, practice the tree
    chapter('ch-signs', 'signs', 'four-signs', 'Lesson 2', 'Four signs a new hire is settling in', { scene: 'growth-summit', alt: 'A path up a hill.' }),
    X.signs,
    {
      id: 'q-which-sign', pathStepId: 'four-signs', era: 'signs', kind: 'tree', title: 'Practice: which sign?', interactionId: 'q-which-sign', teaches: 'is-a',
      prompt: 'Which sign does each first-week moment build?',
      root: 'A moment in week one',
      parents: [
        { id: 'clarity', label: 'Role clarity' },
        { id: 'efficacy', label: 'Self-efficacy' },
        { id: 'acceptance', label: 'Social acceptance' },
        { id: 'culture', label: 'Knowing the culture' },
      ],
      cards: [
        { id: 'done', label: 'A written note of what done looks like', under: 'clarity', factId: 'ob-f7' },
        { id: 'small-win', label: 'A small first task they finish on day two', under: 'efficacy', factId: 'ob-f9' },
        { id: 'lunch', label: 'Lunch with the team in week one', under: 'acceptance', factId: 'ob-f10' },
        { id: 'why', label: 'The story behind how the team decides', under: 'culture', factId: 'ob-f11' },
      ],
      hint: 'Role clarity is knowing the work, self-efficacy is confidence they can do it, social acceptance is belonging, and the culture is how things are done here.',
      factId: 'ob-f12',
    },
    eraCheck('signs', 'check-four-signs', 'Badge check: four signs'),
    // ---- lesson 3: rank, then teach
    chapter('ch-people', 'people', 'buddy-and-mentor', 'Lesson 3', 'A buddy and a mentor', { scene: 'team-meeting', alt: 'A team around a table.' }),
    rank('q-rank-week-one', 'buddy-and-mentor', 'people', 'Thinking of your own first weeks, what would have helped most?', ['A buddy to ask anything', 'A clear first project', 'Accounts that work on day one', 'Lunch with the team'], { direction: 'helps most', teaches: 'priority', title: 'Rank it' }),
    X.people,
    spectrum('q-buddy-before', 'buddy-and-mentor', 'people', 'In your own last first week, did you have someone you could ask anything?', ['No one to ask', 'A great buddy']),
    eraCheck('people', 'check-buddy-and-mentor', 'Badge check: a buddy and a mentor'),
    // ---- lesson 4: teach, then where the gaps are, then what changed
    chapter('ch-secure', 'secure', 'secure-day-one', 'Lesson 4', 'Secure from day one', { scene: 'civic-building', alt: 'A front door.' }),
    X.secure,
    predict('q-predict-gaps', 'secure-day-one', 'secure', 'Where does CISA say multifactor sign-in most often has gaps?',
      ['Recently onboarded staff', 'The CEO\'s account', 'Accounts of people who left', 'Shared printers'],
      'Recently onboarded staff',
      'Recently onboarded staff, and people who just moved to a new phone. That is why MFA belongs on the day-one list, checked by a control, not a promise.',
      'ob-f18', [A.cisaSmb.url]),
    X.dated,
    eraCheck('secure', 'check-secure-day-one', 'Badge check: secure from day one'),
    // ---- lesson 5: stance, teach, keep it current
    chapter('ch-yours', 'yours', 'make-it-yours', 'Lesson 5', 'Make it yours, and keep it current', { scene: 'learning', alt: 'Books under a lamp.' }),
    spectrum('q-checklist-age', 'make-it-yours', 'yours', 'How up to date is your team\'s onboarding plan right now?', ['Years old, or none', 'Updated this month']),
    X.yours,
    X.current,
    { ...pipeline('q-keep-current', 'make-it-yours', 'yours', 'How does a team keep its onboarding course current, one round at a time?', {
      slots: [
        { id: 'ask', label: 'First', caption: 'Ask your newest hire what was missing in their first week.' },
        { id: 'change', label: 'Then', caption: 'Add it to your copy of the course: people, tools, the first project.' },
        { id: 'measure', label: 'Then', caption: 'Check what changed: MFA on in week one, a first project done, a buddy named.' },
        { id: 'review', label: 'Finally', caption: 'Review it again next quarter, or sooner when a tool changes.' },
      ],
      pieces: [
        { id: 'p-ask', label: 'Ask the newest hire', slot: 'ask', factId: 'ob-f28' },
        { id: 'p-change', label: 'Change your copy', slot: 'change', factId: 'ob-f26' },
        { id: 'p-measure', label: 'Measure the behavior', slot: 'measure', factId: 'ob-f29' },
        { id: 'p-review', label: 'Review every quarter', slot: 'review', factId: 'ob-f32' },
      ],
      decoys: ['Print it and file it'],
      factId: 'ob-f26', title: 'Practice: assemble the loop',
    }), hint: 'A life cycle: learn what is missing, change the course, see whether behavior changed, and come back to it.' },
    eraCheck('yours', 'check-make-it-yours', 'Badge check: make it yours'),
    // ---- closing
    reflect('q-reflect', 'make-it-yours', 'yours', 'What is one thing your next new teammate should have on day one that nobody gave you?', { toRetro: true }),
    spectrum('q-end-confidence', 'make-it-yours', 'opening', 'Now: how sure are you that your team\'s next new hire will have a great first week?', ['Not at all', 'Completely sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'make-it-yours', 'Where this comes from', 'Built on the research, in our own words', { scene: 'remote-desk', alt: 'A desk and a screen: research, read and retold.' },
      `Written in our own words from Gallup, Wikipedia's summary of onboarding research, CISA's guidance for small businesses and NIST SP 800-50 Rev. 1, each cited and linked; quotes are short and named. ${FIRST_WEEK_NOT_ENDORSED} Next: make a version for your own team with the agent, with your people, tools and first project.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'First week, done well', body: 'Worked through every lesson and passed each badge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'first week script')
  return {
    v: 1, courseId: 'your-first-week-here', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Fraunces', text: 'Lora', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Facts and one short named quote from Gallup\'s "Why the Onboarding Experience Is Key for Retention" (2018-02-27), including the SHRM figures it reports, cited and linked.', who: 'Gallup', license: 'Cited, not copied', url: S.gallup },
      { what: 'Facts from Wikipedia\'s "Onboarding" article (its summaries of Bauer and Erdogan\'s adjustment research and Ostroff and Kozlowski\'s mentoring study), cited and linked; nothing copied (the article is CC BY-SA 4.0).', who: 'Wikipedia contributors', license: 'Cited, not copied', url: S.wiki },
      { what: 'Facts and one short named quote from CISA\'s Cyber Guidance for Small Businesses and its Cybersecurity Awareness Month page, cited and linked.', who: 'CISA', license: 'Cited, not copied (a US government work)', url: S.cisaSmb },
      { what: 'Facts from the NIST SP 800-50 Rev. 1 publication record, cited and linked.', who: 'NIST', license: 'Cited, not copied (a US government work)', url: S.nist },
      { what: 'Typefaces: Fraunces, Lora and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
