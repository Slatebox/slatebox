// The guided script of "Accessibility for product teams" (course v2, camera 2; imports/api/common/learn/course-script.mjs
// has the schema): a section per lesson, each with its exhibit (the module pages and criteria it rests on, a short quote),
// the learner's own answers in between, and the lesson's knowledge check, then the team's sprint fixes.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for where you
// stand, a ranking of who a barrier blocks, a prediction for a principle people misplace, an estimate for the contrast
// number to commit to, a private reflection to write real alt text, a ranking of the team's own worst barriers, and in
// the checks trees (guidelines under principles; kinds of images), a timeline, pipelines (the tab order; one field's
// life) and matches. Each check opens on a one-tap question, so the camera's wide frame of the check never holds a
// detailed board. Only class totals are ever shown.
//
// Rights: the WAI Curricula (CC BY 4.0) are adapted in our own words; WCAG 2.2 is never modified, only quoted word for
// word (15 words or fewer) with its address, copyright notice and status; the EAA is quoted from EUR-Lex. Art is the
// app's own kit: no W3C, WAI or EU mark.
import { estimate, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-four-principles', 'q-predict-principle', 'x-accessibility-act', 'c-check-four-principles', 'x-images', 'x-contrast', 'c-check-perceivable'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-four-principles': ['pour-f1', 'pour-f2', 'pour-f3', 'pour-f4', 'pour-f5', 'pour-f7'],
  'x-accessibility-act': ['pour-f8', 'pour-f10', 'pour-f11'],
  'x-images': ['img-f1', 'img-f2', 'img-f3', 'img-f4', 'img-f5', 'img-f6'],
  'x-contrast': ['ct-f1', 'ct-f2'],
  'x-keyboard': ['kb-f1', 'kb-f2', 'kb-f3', 'kb-f4', 'kb-f6'],
  'x-forms': ['fm-f1', 'fm-f3', 'fm-f4', 'fm-f5'],
  'x-errors': ['fm-f2', 'fm-f8'],
})

const VERIFIED = '2026-12-05'
/** WCAG 2.2, the latest published version (W3C Recommendation, 12 December 2024): quoted only, never modified. */
export const WCAG = 'https://www.w3.org/TR/WCAG22/'
const WCAG_STATUS = 'WCAG 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/, Copyright © 2020-2024 World Wide Web Consortium'
/** The WAI Curricula on Web Accessibility (CC BY 4.0). */
export const WAI_CURRICULA = 'https://www.w3.org/WAI/curricula/'
/** The European Accessibility Act on EUR-Lex (each article has its own anchor). */
export const EAA = 'https://eur-lex.europa.eu/eli/dir/2019/882/oj/eng'
const LEGAL_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const W3C_DOC_LICENSE = 'https://www.w3.org/copyright/document-license/'
const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/'

// A wayfinding-sign look (catalog plan G2: the product as a building people must find their way through): near-black
// grounds with one signal color per lesson, the colors road signs use because everyone reads them. Each passes WCAG AA
// (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg); the course practices what it teaches.
const ERAS = [
  { id: 'opening', title: 'Accessibility for product teams', span: 'Seven lessons', palette: { bg: '#111111', bg2: '#242424', ink: '#ffffff', accent: '#ffd400', accent2: '#5ec8ff', muted: '#c8c8c8' } },
  { id: 'principles', title: 'Four principles', span: 'Lessons 1 and 2', palette: { bg: '#0a1630', bg2: '#15295a', ink: '#f2f6ff', accent: '#ffd400', accent2: '#7dd3fc', muted: '#b9c6e4' } },
  { id: 'perceive', title: 'Images and contrast', span: 'Lessons 3 and 4', palette: { bg: '#0b1f14', bg2: '#163a26', ink: '#effcf4', accent: '#4ade80', accent2: '#fde047', muted: '#acd4bc' } },
  { id: 'operate', title: 'Keyboard and focus', span: 'Lesson 5', palette: { bg: '#241005', bg2: '#45200d', ink: '#fff4ec', accent: '#fb923c', accent2: '#93c5fd', muted: '#e2c1ad' } },
  { id: 'forms', title: 'Forms', span: 'Lessons 6 and 7', palette: { bg: '#1c0b26', bg2: '#371649', ink: '#fbf0ff', accent: '#e879f9', accent2: '#86efac', muted: '#d7bde2' } },
]

/** A WAI Curricula module page as an artifact card (CC BY 4.0), dated as its footer shows. */
const module = (id, title, path, date, check) => ({ id, type: 'page', title: `WAI Curricula: ${title}`, org: 'W3C Web Accessibility Initiative', date, venue: 'Curricula on Web Accessibility (CC BY 4.0)', url: WAI_CURRICULA + path, verifiedAt: VERIFIED, check })
/** A WCAG 2.2 success criterion as an artifact card: its anchor, a phrase the page holds (quoted, never modified). */
const criterion = (id, title, anchor, check) => ({ id, type: 'page', title: `WCAG 2.2 ${title}`, org: 'World Wide Web Consortium', date: '2024-12-12', venue: 'W3C Recommendation', url: `${WCAG}#${anchor}`, verifiedAt: VERIFIED, check })
const law = (id, title, anchor, check) => ({ id, type: 'law', title, org: 'European Union', date: '2019-04-17', venue: 'EUR-Lex, Official Journal L 151', url: `${EAA}#${anchor}`, verifiedAt: VERIFIED, check })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: VERIFIED })
const reader = (stepId, era, artifact, title) => ({ id: `r-${artifact.id}`, pathStepId: stepId, era, kind: 'artifact', title, artifact, reader: 'side' })

const A = {
  what: module('wai-what', 'What is Web Accessibility', 'foundation-modules/what-is-web-accessibility/', '2021-03-04', 'accessibility features benefit all users as well as those with disabilities'),
  designForms: module('wai-design-forms', 'Forms Design', 'designer-modules/forms-design/', '2022-02-09', 'provide suggestions for correction when possible'),
  principles: module('wai-principles', 'Principles, Standards, and Checks', 'foundation-modules/principles-standards-and-checks/', '2021-03-04', 'Introduce the accessibility principles: Perceivable, Operable, Understandable, and Robust'),
  authorImages: module('wai-author-images', 'Images (content authors)', 'content-author-modules/images/', '2022-09-29', 'require descriptions that convey their information'),
  devImages: module('wai-dev-images', 'Images (developers)', 'developer-modules/images/', '2021-03-04', 'require text alternatives that describe the purpose of the function rather than to describe the image itself'),
  visual: module('wai-visual', 'Visual Design', 'designer-modules/visual-design/', '2022-02-09', 'design text and images of text that have a contrast ratio of at least 4.5:1'),
  interaction: module('wai-interaction', 'Interaction Design', 'designer-modules/interaction-design/', '2022-02-09', 'keyboard support benefits other ways of interacting, including speech interaction'),
  devForms: module('wai-dev-forms', 'Forms (developers)', 'developer-modules/forms/', '2021-03-04', 'write code that supports clear association between controls and labels in form controls'),
  operable: criterion('wcag-operable', 'Principle 2: Operable', 'operable', 'User interface components and navigation must be operable'),
  nonText: criterion('wcag-1-1-1', 'Success Criterion 1.1.1 Non-text Content', 'non-text-content', 'has a text alternative that serves the equivalent purpose'),
  contrast: criterion('wcag-1-4-3', 'Success Criterion 1.4.3 Contrast (Minimum)', 'contrast-minimum', 'of at least 4.5:1, except for the following'),
  focusOrder: criterion('wcag-2-4-3', 'Success Criterion 2.4.3 Focus Order', 'focus-order', 'focus in an order that preserves meaning and operability'),
  labels: criterion('wcag-3-3-2', 'Success Criterion 3.3.2 Labels or Instructions', 'labels-or-instructions', 'Labels or instructions are provided when content requires user input'),
  errors: criterion('wcag-3-3-1', 'Success Criterion 3.3.1 Error Identification', 'error-identification', 'the item that is in error is identified and the error is described to the user in text'),
  eaaScope: law('eaa-2', 'European Accessibility Act, Article 2: scope', 'art_2', 'this Directive applies to the following services provided to consumers after 28 June 2025'),
  eaaMicro: law('eaa-4', 'European Accessibility Act, Article 4: accessibility requirements', 'art_4', 'Microenterprises providing services shall be exempt from complying with the accessibility requirements'),
  eaaApply: law('eaa-31', 'European Accessibility Act, Article 31: transposition', 'art_31', 'They shall apply those measures from 28 June 2025'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

/** The script, given the course's path steps (lessons with their facts, checks, the team exercise). */
export function accessibilityScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`accessibility script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    'four-principles': exhibit('four-principles', 'principles', lesson('four-principles').title, '2024', 'map-pin', 'A map pin: can everyone find their way through your product?', [A.principles, A.operable, A.what], {
      quote: quote('User interface components and navigation must be operable.', `${WCAG_STATUS} (Principle 2, quoted unmodified)`, A.operable.url),
      ...notes('four-principles'),
      beforeAfter: { before: 'Accessibility is a checklist at the end', after: 'Four principles every role designs for' },
      // how WCAG is built, said before the checks that lean on it (2026-12-10 replay: the forms tree asked for guidelines
      // and a principle the course never named)
      keyFacts: [
        'WCAG groups its success criteria into guidelines under each principle, and numbers each by its principle: 1 perceivable, 2 operable, 3 understandable, 4 robust. Guideline 1.1 Text alternatives sits under perceivable; guideline 2.1 Keyboard accessible sits under operable.',
        'Each success criterion has a level: A is the minimum, and AA is what laws and buyers usually ask for.',
      ],
    }),
    'accessibility-act': exhibit('accessibility-act', 'principles', lesson('accessibility-act').title, '2019', 'globe', 'A globe: one set of rules for selling across the EU.', [A.eaaApply, A.eaaScope, A.eaaMicro], {
      quote: quote('They shall apply those measures from 28 June 2025.', 'Directive (EU) 2019/882 (European Accessibility Act), Article 31(2)', A.eaaApply.url),
      ...notes('accessibility-act'),
      beforeAfter: { before: 'Accessibility is a nice to have', after: 'Selling to EU consumers online means building it in' },
      buildsOn: [{ id: 'x-four-principles', label: 'Why buyers ask' }],
    }),
    images: exhibit('images', 'perceive', lesson('images').title, '2022', 'magnifier', 'A magnifying glass: what is this picture for?', [A.authorImages, A.devImages, A.nonText], {
      quote: quote('has a text alternative that serves the equivalent purpose', `${WCAG_STATUS} (Success Criterion 1.1.1, quoted unmodified)`, A.nonText.url),
      ...notes('images'),
      beforeAfter: { before: 'alt="image123.png"', after: 'Words that do the picture\'s job, or none if it is decoration' },
    }),
    contrast: exhibit('contrast', 'perceive', lesson('contrast').title, '2024', 'lightbulb', 'A lightbulb: enough light between text and its background.', [A.contrast, A.visual], {
      quote: quote('has a contrast ratio of at least 4.5:1', `${WCAG_STATUS} (Success Criterion 1.4.3, quoted unmodified)`, A.contrast.url),
      ...notes('contrast'),
      beforeAfter: { before: 'Light gray on white because it looks clean', after: 'At least 4.5:1 for body text, 3:1 for large text and controls' },
      buildsOn: [{ id: 'x-images', label: 'Both are perceivable' }],
    }),
    keyboard: exhibit('keyboard', 'operate', lesson('keyboard').title, '2024', 'target', 'A target: always show where focus is.', [A.focusOrder, A.interaction], {
      quote: quote('focus in an order that preserves meaning and operability', `${WCAG_STATUS} (Success Criterion 2.4.3, quoted unmodified)`, A.focusOrder.url),
      ...notes('keyboard'),
      beforeAfter: { before: 'Works if you have a mouse', after: 'Every action by keyboard, in order, with focus you can see' },
      buildsOn: [{ id: 'x-four-principles', label: 'Operable' }],
    }),
    forms: exhibit('forms', 'forms', lesson('forms').title, '2024', 'envelope', 'An envelope: a form people can fill in and send.', [A.labels, A.devForms], {
      quote: quote('Labels or instructions are provided when content requires user input.', `${WCAG_STATUS} (Success Criterion 3.3.2, quoted unmodified)`, A.labels.url),
      ...notes('forms'),
      beforeAfter: { before: 'Placeholder text and a red border', after: 'A real label, and errors that say which field and how to fix it' },
      buildsOn: [{ id: 'x-keyboard', label: 'Reached by keyboard' }],
    }),
    errors: exhibit('errors', 'forms', lesson('errors').title, '2024', 'flag', 'A flag: mark the field that needs fixing, and say how.', [A.errors, A.designForms], {
      quote: quote('the error is described to the user in text', `${WCAG_STATUS} (Success Criterion 3.3.1, quoted unmodified)`, A.errors.url),
      ...notes('errors'),
      beforeAfter: { before: 'A red border, nothing else', after: 'Which field, what went wrong, and how to fix it, in text' },
      buildsOn: [{ id: 'x-forms', label: 'Tied to its field' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'four-principles', 'A Slatebox course', 'Accessibility for product teams', { scene: 'focus-screen', alt: 'A screen of large, clear controls with a focus ring, and a keyboard with Tab lit.' },
      'Seven short lessons for the people who decide what gets built: the four principles and the law that makes buyers ask, images, contrast, the keyboard, and forms and their errors. Each one ends with something your team can fix this sprint. This course is general information, not legal advice.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'four-principles', 'opening', 'Before we start: how sure are you that someone using only a keyboard or a screen reader could finish your product\'s main task?', ['Not at all', 'Very sure'], { title: 'How sure are you?' }),
    // ---- lesson 1: principles
    chapter('ch-principles', 'principles', 'four-principles', 'Lessons 1 and 2', 'Four principles, and why buyers ask', { scene: 'civic-building', alt: 'A public building with a ramp and steps: more than one way in.' }),
    X['four-principles'], reader('four-principles', 'principles', A.principles, 'Read the WAI module on principles'),
    // a principle people often misplace: keyboard support feels like a technical detail, but it is about operating
    predict('q-predict-principle', 'four-principles', 'principles', 'Your custom dropdown works with a mouse, but the Tab key skips it. Which principle does it fail?',
      ['Operable', 'Perceivable', 'Understandable', 'Robust'],
      'Operable',
      'Functionality available from the keyboard belongs under operable, and it helps keyboard users and people using speech recognition. A component that hides its name and role from assistive technology would fail robust.',
      'pour-f5', [A.principles.url]),
    X['accessibility-act'], reader('accessibility-act', 'principles', A.eaaScope, 'Read Article 2: what the Act covers'),
    eraCheck('principles', 'check-four-principles', 'Check: principles and the Act'),
    // ---- lessons 2 and 3: images and contrast
    chapter('ch-perceive', 'perceive', 'images', 'Lessons 3 and 4', 'Images and contrast', { scene: 'science-lab', alt: 'A bright lab: what people can and cannot see.' }),
    X.images,
    // the learner writes real alt text (private; their own words, carried into the retro if they like)
    reflect('q-write-alt', 'images', 'perceive', 'A bar chart on your pricing page shows sign-ups doubling from March to June. Write the alt text you would give it.', { toRetro: true }),
    X.contrast, reader('contrast', 'perceive', A.contrast, 'Read Success Criterion 1.4.3 in WCAG 2.2'),
    // the number the criterion gives, committed to once it is shown
    estimate('q-estimate-contrast', 'contrast', 'perceive', 'Body text on its background: what contrast ratio must it reach at level AA (1 is no contrast, 21 is black on white)?', {
      range: [1, 21], unit: 'number', format: 'plain', answer: 4.5, tolerance: { kind: 'abs', full: 0.5, half: 1.5 },
      reveal: 'WCAG 1.4.3 Contrast (minimum), level AA: body text, including text shown as a picture, needs a contrast of 4.5:1 or more with what is behind it. Large text and controls need 3:1.', factId: 'ct-f1', title: 'Estimate, then see',
    }),
    eraCheck('perceive', 'check-perceivable', 'Check: images and contrast'),
    // ---- lesson 4: keyboard
    chapter('ch-operate', 'operate', 'keyboard', 'Lesson 5', 'Keyboard and focus', { scene: 'remote-desk', alt: 'A desk with a keyboard: every action within reach of the keys.' }),
    // who a barrier blocks first, in the learner's own view before the criteria (kept: the class sees totals)
    rank('q-rank-blocked', 'keyboard', 'operate', 'A checkout button works only with a mouse click. Who does it block most?', ['People who use only a keyboard', 'People using voice control', 'Screen reader users', 'People using a mouse'], { title: 'Rank it, then see the class', direction: 'most blocked first', teaches: 'stance' }),
    X.keyboard,
    eraCheck('operate', 'check-operable', 'Check: keyboard and focus'),
    // ---- lesson 5: forms
    chapter('ch-forms', 'forms', 'forms', 'Lessons 6 and 7', 'Forms that say what they need', { scene: 'team-meeting', alt: 'A team at a table, reviewing a form together.' }),
    X.forms,
    X.errors, reader('errors', 'forms', A.designForms, 'Read the WAI module on forms design'),
    eraCheck('forms', 'check-forms', 'Check: forms'),
    // ---- closing
    rank('q-rank-barriers', 'forms', 'opening', 'Which of your own product\'s barriers block the most people?', ['Images without useful alt text', 'Low-contrast text', 'Things only a mouse can do', 'Fields without labels', 'Focus you cannot see'], { title: 'Our worst barriers', direction: 'blocks the most people first' }),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-confidence', 'forms', 'opening', 'Now: how sure are you that someone using only a keyboard or a screen reader could finish your product\'s main task?', ['Not at all', 'Very sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'forms', 'Where this comes from', 'Built on the WAI Curricula', { scene: 'learning', alt: 'Books under a lamp: the curricula and the standard, read closely.' },
      'Based on the W3C WAI Curricula on Web Accessibility (CC BY 4.0), rewritten in our own words. WCAG 2.2 (W3C Recommendation, 12 December 2024) is only quoted, never changed. Further reading: the WAI Tutorials and Understanding WCAG 2.2 on w3.org. Not endorsed by W3C or WAI.'),
    { id: 'e-sprint-fixes', pathStepId: 'sprint-fixes', era: 'opening', kind: 'exercise', title: 'Team exercise: this sprint\'s accessibility fixes', slateRef: 'sprint-fixes' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Accessibility for product teams', body: 'Finished every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'accessibility script')
  return {
    v: 1, courseId: 'accessibility-for-product-teams', readOnly: true,
    // a guided journey across the one slate: the course map of five lessons, each lesson's pages pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Anton', text: 'Manrope', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Based on the W3C Web Accessibility Initiative (WAI) Curricula on Web Accessibility: foundation modules (What is Web Accessibility; Principles, Standards, and Checks), developer modules (Images; Forms), designer modules (Visual Design; Interaction Design; Forms Design) and the content author module Images. Changes: restructured as an interactive Slatebox course, rewritten in our own words, with new questions and visuals', who: 'Daniel Montalvo and Shadi Abou-Zahra, eds. Copyright © 2026 World Wide Web Consortium (W3C®). Date: Updated 31 August 2022. https://www.w3.org/WAI/curricula/. Not endorsed by W3C or WAI', license: 'CC BY 4.0', url: CC_BY_4 },
      { what: 'Short quotations, unmodified, from Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/', who: 'Copyright © 2020-2024 World Wide Web Consortium', license: 'W3C Document License (quoted, not modified)', url: W3C_DOC_LICENSE },
      { what: 'Text: Directive (EU) 2019/882 (European Accessibility Act), Articles 2, 4 and 31, quoted and explained in plain words', who: '© European Union, https://eur-lex.europa.eu (only the Official Journal text is authentic)', license: 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)', url: LEGAL_NOTICE },
      { what: 'Typefaces: Anton, Manrope and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
