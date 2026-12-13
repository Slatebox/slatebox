// The guided script of "Check before you share: lateral reading for students" (course v2, camera 2;
// imports/api/common/learn/course-script.mjs has the schema): a section per lesson, each teaching first (its exhibit:
// the studies and posts it cites, one short named quote where it helps), then practice with a hint, then the badge
// check. A guess (a prediction or an estimate, never scored) comes after the teaching it asks about (owner 2026-12-13:
// never ask what was not covered).
//
// Interactions, each picked for its concept: an estimate for the sponsored-ad figure, a prediction for which experts
// won, a flow for the moves of lateral reading, a tree for which SIFT move fits a moment, spectrums for where the
// learner stands, a reflection for their own class. Every graded truth names its fact (check-before-you-share.mjs);
// every fact names its page. Videos are the Digital Inquiry Group's own, in YouTube's official player, after the
// teaching ("go deeper"). Art is the app's own kit; no logo.
import { estimate, pipeline, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-easily-duped', 'c-check-easily-duped', 'x-fact-checkers', 'x-fact-checkers-restraint', 'q-predict-experts', 'c-check-fact-checkers'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-easily-duped': ['lr-f3', 'lr-f4', 'lr-f5', 'lr-f6'],
  'x-fact-checkers': ['lr-f8', 'lr-f9', 'lr-f10', 'lr-f11', 'lr-f12'],
  'x-read-laterally': ['lr-f14', 'lr-f15', 'lr-f16', 'lr-f17', 'lr-f18', 'lr-f19', 'lr-f20'],
  'x-sift': ['lr-f21', 'lr-f22', 'lr-f23', 'lr-f24', 'lr-f25', 'lr-f26', 'lr-f27'],
  'x-teach-it': ['lr-f28', 'lr-f29', 'lr-f30', 'lr-f38', 'lr-f39', 'lr-f33', 'lr-f34', 'lr-f35', 'lr-f36'],
})

export const LATERAL_VERIFIED = '2026-12-08'
export const LATERAL_NOT_ENDORSED = 'Not affiliated with or endorsed by the Digital Inquiry Group, Stanford University or Mike Caulfield.'
/** The pages the course cites (facts and short quotes only; nothing adapted). */
export const LATERAL_SOURCES = Object.freeze({
  ed2016: 'https://ed.stanford.edu/news/stanford-researchers-find-students-have-trouble-judging-credibility-information-online',
  ed2017: 'https://ed.stanford.edu/news/stanford-scholars-observe-experts-see-how-they-evaluate-credibility-information-online',
  expertise: 'https://purl.stanford.edu/yk133ht8603',
  stake: 'https://cor.inquirygroup.org/whats-at-stake/',
  corHome: 'https://cor.inquirygroup.org/',
  corLateral: 'https://cor.inquirygroup.org/curriculum/collections/teaching-lateral-reading/',
  uwGuide: 'https://guides.lib.uw.edu/research/evaluate/lateral',
  sift: 'https://hapgood.us/2019/06/19/sift-the-four-moves/',
  fieldStudy: 'https://cor.inquirygroup.org/research/lateral-reading-on-the-open-internet/',
  ignoring: 'https://cor.inquirygroup.org/research/critical-ignoring-psychological-science/',
  acrossCurriculum: 'https://cor.inquirygroup.org/research/aera-open-2023/',
  dig: 'https://inquirygroup.org/',
})
const S = LATERAL_SOURCES

// One palette per lesson, each from a course already passing the contrast test (ink and muted 4.5:1 on bg and bg2,
// accent 3:1 on bg): a newsroom night blue, then the colors of a front page, a map and a classroom.
const ERAS = [
  { id: 'opening', title: 'Check before you share', span: 'Five lessons', palette: { bg: '#0a1630', bg2: '#15295a', ink: '#f2f6ff', accent: '#ffd400', accent2: '#7dd3fc', muted: '#b9c6e4' } },
  { id: 'duped', title: 'Fluent is not savvy', span: 'Lesson 1', palette: { bg: '#1a0a0d', bg2: '#33161b', ink: '#fff0f1', accent: '#ff6b7a', accent2: '#ffd166', muted: '#dbb7bc' } },
  { id: 'checkers', title: 'What fact checkers do', span: 'Lesson 2', palette: { bg: '#0f1420', bg2: '#1c2740', ink: '#f2f0ea', accent: '#ffb347', accent2: '#7cc6fe', muted: '#b8c0d0' } },
  { id: 'lateral', title: 'Read laterally', span: 'Lesson 3', palette: { bg: '#0b1d24', bg2: '#123340', ink: '#ecf8fb', accent: '#5eead4', accent2: '#fcd34d', muted: '#a9cbd5' } },
  { id: 'sift', title: 'SIFT', span: 'Lesson 4', palette: { bg: '#16121f', bg2: '#2b2340', ink: '#f5f1ff', accent: '#c9a8ff', accent2: '#ffd84d', muted: '#c4bbd9' } },
  { id: 'classroom', title: 'Teach it', span: 'Lesson 5', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
]

const article = (id, title, org, date, url, check) => ({ id, type: 'article', title, org, date, venue: org, url, verifiedAt: LATERAL_VERIFIED, check })
const pageOf = (id, title, org, date, url, check) => ({ id, type: 'page', title, org, date, venue: org, url, verifiedAt: LATERAL_VERIFIED, check })
const paper = (id, title, authors, date, venue, url, check) => ({ id, type: 'paper', title, authors, date, venue, url, verifiedAt: LATERAL_VERIFIED, check })
const A = {
  ed2016: article('ed-2016', 'Stanford researchers find students have trouble judging the credibility of information online', 'Stanford Graduate School of Education', '2016-11', S.ed2016, 'students have trouble judging the credibility of information online'),
  ed2017: article('ed-2017', 'Stanford scholars observe experts to see how they evaluate the credibility of information online', 'Stanford Graduate School of Education', '2017-10', S.ed2017, 'fact checkers read less but learn more'),
  expertise: paper('expertise', 'Lateral Reading and the Nature of Expertise: Reading Less and Learning More When Evaluating Digital Information', 'Wineburg and McGrew', '2018-12', 'Stanford Digital Repository', S.expertise, 'Lateral Reading and the Nature of Expertise'),
  stake: pageOf('whats-at-stake', 'What\'s at Stake', 'Digital Inquiry Group', '2024-01', S.stake, 'Our Democracy is at Risk'),
  corHome: pageOf('cor', 'Civic Online Reasoning', 'Digital Inquiry Group', '2025-08', S.corHome, 'The COR curriculum provides free lessons and assessments'),
  corLateral: pageOf('cor-lateral', 'Teaching Lateral Reading', 'Digital Inquiry Group', '2025-06', S.corLateral, 'Teaching Lateral Reading'),
  uwGuide: pageOf('uw-lateral', 'Strategy: Lateral Reading', 'University of Washington Libraries', '2026-11', S.uwGuide, 'What is Lateral Reading?'),
  sift: article('sift', 'SIFT (The Four Moves)', 'Mike Caulfield', '2019-06', S.sift, 'SIFT (The Four Moves)'),
  fieldStudy: pageOf('field-study', 'Lateral Reading on the Open Internet', 'Digital Inquiry Group', '2022-04', S.fieldStudy, 'Lateral Reading on the Open Internet'),
  ignoring: pageOf('critical-ignoring', 'Critical Ignoring as a Core Competence for Digital Citizens', 'Digital Inquiry Group', '2022-10', S.ignoring, 'Critical Ignoring as a Core Competence for Digital Citizens'),
  across: pageOf('across-curriculum', 'Civic Online Reasoning Across the Curriculum', 'Digital Inquiry Group', '2023-06', S.acrossCurriculum, 'Civic Online Reasoning Across the Curriculum'),
  dig: pageOf('dig', 'Digital Inquiry Group', 'Digital Inquiry Group', '2024-01', S.dig, 'DIG spun out of Stanford in January 2024'),
}
const youtube = (id, title) => ({
  provider: 'youtube', url: `https://www.youtube.com/watch?v=${id}`, title, publisher: 'Digital Inquiry Group', verifiedAt: LATERAL_VERIFIED,
  credit: 'Digital Inquiry Group, in YouTube\'s official player',
})
const V = {
  lateral: youtube('SHNprb2hgzU', 'Sort Fact from Fiction Online with Lateral Reading'),
  ai: youtube('HhFsid7Eah8', 'Has AI Killed Lateral Reading? Not So Fast | Evaluating AI #6'),
}
const videoCredit = (media) => ({ what: `Video: ${media.title}`, who: media.publisher, license: 'Official YouTube embed (YouTube Terms of Service); not copied or rehosted', url: media.url })
const video = (stepId, era, media, title, caption) => ({ id: `v-${stepId}-${media.url.slice(-11)}`, pathStepId: stepId, era, kind: 'video', title, caption, media, slateRef: stepId, credits: [videoCredit(media)] })

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Your guess, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: LATERAL_VERIFIED })

/** The practice tree of lesson 4: which SIFT move fits each moment (practice: unlimited tries, a hint, never counted). */
const siftTree = (era) => ({
  id: 'q-which-move', pathStepId: 'sift', era, kind: 'tree', title: 'Practice: which move?', interactionId: 'q-which-move', teaches: 'is-a',
  prompt: 'Which SIFT move fits each moment?',
  root: 'Something reaches you online',
  parents: [
    { id: 'stop', label: 'Stop' },
    { id: 'investigate', label: 'Investigate the source' },
    { id: 'find', label: 'Find better coverage' },
    { id: 'trace', label: 'Trace to the original' },
  ],
  cards: [
    { id: 'urge', label: 'You feel the urge to share it right now', under: 'stop', factId: 'lr-f22' },
    { id: 'dairy', label: 'A video on the benefits of milk, made by a dairy group', under: 'investigate', factId: 'lr-f26' },
    { id: 'koalas', label: 'A post says an animal just went extinct: is it true?', under: 'find', factId: 'lr-f24' },
    { id: 'clip', label: 'A 20-second clip of a fight, nothing before or after', under: 'trace', factId: 'lr-f25' },
  ],
  hint: 'Ask what you need to know: whether to go on at all, who made it, whether the claim holds, or what was cut out.',
  factId: 'lr-f21',
})

/** The script, given the course's path steps (lessons with their facts, checks). */
export function lateralScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`lateral script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    duped: exhibit('easily-duped', 'duped', lesson('easily-duped').title, 'November 2016', 'remote-desk', 'A student at a screen, a feed of posts and ads that all look alike.', [A.ed2016, A.stake], {
      ...notes('easily-duped'),
      quote: quote('Our students are speeding along the information superhighway without a license.', 'Sam Wineburg, What\'s at Stake', S.stake),
      beforeAfter: { before: 'It looks like news, so it is news', after: 'Who made this, and who paid for it?' },
    }),
    checkers: exhibit('fact-checkers', 'checkers', lesson('fact-checkers').title, 'October 2017', 'team-meeting', 'Three groups of expert readers at the same table, judging the same sites.', [A.ed2017, A.expertise], {
      ...notes('fact-checkers'),
      quote: quote('understood the web as a maze filled with trap doors and blind alleys', 'Wineburg and McGrew, on the fact checkers', S.ed2017),
      beforeAfter: { before: 'Read the page closely, top to bottom', after: 'Scan, then open new tabs about the source' },
      buildsOn: [{ id: 'x-easily-duped', label: 'Fluent, not savvy' }],
    }),
    restraint: {
      ...exhibit('fact-checkers', 'checkers', 'Click restraint: choose the next click', 'The search results', 'city-skyline', 'A skyline of search results: the tallest is not always the best.', [A.expertise, A.ed2017], {
        whatChanged: 'Even readers who opened new tabs often clicked the first result. Fact checkers looked over the whole page of results first, then chose the source most likely to know.',
        whyItMattered: 'Search order is shaped by optimization, not truth. A moment of restraint, reading the snippets and the addresses, saves minutes inside the wrong site.',
        beforeAfter: { before: 'Click the top result', after: 'Read the results page, then choose' },
        buildsOn: [{ id: 'x-fact-checkers', label: 'Open new tabs' }],
      }),
      id: 'x-fact-checkers-restraint',
    },
    lateral: exhibit('read-laterally', 'lateral', lesson('read-laterally').title, 'Every unfamiliar site', 'data-cloud', 'Linked sites around one page: learn about it from the others.', [A.corLateral, A.corHome, A.uwGuide], {
      ...notes('read-laterally'),
      beforeAfter: { before: 'The site says it is trustworthy', after: 'Other sites say who runs it and why' },
      // each question paired with its move, before the check matches them (2026-12-10 replay)
      keyFacts: [
        'Who\'s behind it? Find out who runs and funds the site: search its name in a new tab.',
        'What\'s the evidence? Open the study or source the post cites, and check it says what the post claims.',
        'What do other sources say? Look for news and fact-check coverage of the claim itself.',
      ],
      buildsOn: [{ id: 'x-fact-checkers', label: 'How fact checkers read' }],
    }),
    sift: exhibit('sift', 'sift', lesson('sift').title, 'June 2019', 'road-ahead', 'A road with four signposts: stop, investigate, find, trace.', [A.sift], {
      ...notes('sift'),
      quote: quote('Don\'t read it or share media until you know what it is.', 'Mike Caulfield, SIFT (The Four Moves)', S.sift),
      beforeAfter: { before: 'Read it all, then decide', after: 'A minute to know what it is, then read (or not)' },
      buildsOn: [{ id: 'x-read-laterally', label: 'Lateral reading' }],
    }),
    classroom: exhibit('teach-it', 'classroom', lesson('teach-it').title, 'April 2022', 'learning', 'Books under a lamp: research that became free classroom lessons.', [A.fieldStudy, A.ignoring, A.across, A.corHome, A.dig], {
      ...notes('teach-it'),
      quote: quote('Teach students how to think, not what to think.', 'Digital Inquiry Group', S.dig),
      beforeAfter: { before: 'One media literacy unit a year', after: 'A one-minute source check in every subject' },
      buildsOn: [{ id: 'x-sift', label: 'Four moves to practice' }],
    }),
    lessons: {
      ...exhibit('teach-it', 'classroom', 'Free lessons, ready for class', 'Any subject', 'growth-summit', 'A path up a hill: model it, practice together, then alone.', [A.corLateral, A.corHome], {
        whatChanged: 'The Civic Online Reasoning lessons are free to download: start with the introduction to lateral reading, then practice with Wikipedia, news stories and fact-checking sites.',
        whyItMattered: 'Model the move out loud on a real site, practice it together, then let students do it alone. A one-minute check at the start of any research task keeps the habit alive.',
        beforeAfter: { before: 'A checklist handed out once', after: 'Model it, practice together, then alone' },
        buildsOn: [{ id: 'x-teach-it', label: 'It can be taught' }],
      }),
      id: 'x-teach-it-lessons',
    },
  }
  const steps = [
    chapter('ch-open', 'opening', 'easily-duped', 'A Slatebox course', 'Check before you share', { scene: 'lateral-tabs', alt: 'A page with new tabs fanning out beside it and a magnifier: reading laterally.' },
      'Five lessons on reading like a fact checker: why fluent is not savvy, leaving the page to learn about it, the four SIFT moves, and teaching it in any class. For teachers, and for their students.'),
    spectrum('q-start-confidence', 'easily-duped', 'opening', 'Before we start: how sure are you that you could tell a sponsored post from a news story at a glance?', ['Not at all', 'Completely sure'], { title: 'How sure are you?' }),
    // ---- lesson 1: the study, then recall its number
    chapter('ch-duped', 'duped', 'easily-duped', 'Lesson 1', 'Fluent is not the same as savvy', { scene: 'remote-desk', alt: 'A student at a screen.' }),
    X.duped,
    { ...estimate('q-guess-sponsored', 'easily-duped', 'duped', 'What share of middle schoolers took an ad labeled "sponsored content" for a real news story?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 82, tolerance: { kind: 'abs', full: 5, half: 15 },
      reveal: '82 percent: most judged by how the item looked, not by the label saying it was paid for.', factId: 'lr-f5', title: 'Your guess',
    }), hint: 'The label was small and the ad looked like a story. Did most students notice the label, or not?' },
    eraCheck('duped', 'check-easily-duped', 'Badge check: fluent is not savvy'),
    // ---- lesson 2: the expert study, then call who did best
    chapter('ch-checkers', 'checkers', 'fact-checkers', 'Lesson 2', 'What fact checkers do differently', { scene: 'team-meeting', alt: 'Expert readers at one table.' }),
    X.checkers,
    X.restraint,
    predict('q-predict-experts', 'fact-checkers', 'checkers', 'Fact checkers, PhD historians and Stanford students judged the same websites. Who was fastest and most accurate?',
      ['Fact checkers', 'Historians', 'Stanford students', 'All about the same'],
      'Fact checkers',
      'The fact checkers were the fastest and most accurate, by a wide margin; historians and students were easily deceived by unreliable sources. The fact checkers did not read more carefully: they left the page sooner, to learn who was behind it.',
      'lr-f8', [A.ed2017.url]),
    eraCheck('checkers', 'check-fact-checkers', 'Badge check: what fact checkers do'),
    // ---- lesson 3: teach, practice the flow, go deeper
    chapter('ch-lateral', 'lateral', 'read-laterally', 'Lesson 3', 'Leave the page to learn about the page', { scene: 'data-cloud', alt: 'Linked sites.' }),
    X.lateral,
    { ...pipeline('q-lateral-flow', 'read-laterally', 'lateral', 'You land on an unfamiliar site with a strong claim. What comes first, and what next?', {
      slots: [
        { id: 'hold', label: 'First', caption: 'Hold off: you do not know yet who made this.' },
        { id: 'search', label: 'Then', caption: 'Open a new tab and search the group\'s or author\'s name.' },
        { id: 'others', label: 'Then', caption: 'Read what Wikipedia, the news or fact checkers say about it.' },
        { id: 'decide', label: 'Finally', caption: 'Come back and decide how much attention the page deserves.' },
      ],
      pieces: [
        { id: 'p-hold', label: 'Hold off reading', slot: 'hold', factId: 'lr-f14' },
        { id: 'p-search', label: 'Search the name in a new tab', slot: 'search', factId: 'lr-f19' },
        { id: 'p-others', label: 'See what others say', slot: 'others', factId: 'lr-f17' },
        { id: 'p-decide', label: 'Decide, then read (or not)', slot: 'decide', factId: 'lr-f16' },
      ],
      decoys: ['Read the About page closely'],
      factId: 'lr-f14', title: 'Practice: assemble the flow',
    }), hint: 'What the site says about itself comes last, if at all. Start by not trusting it yet.' },
    video('read-laterally', 'lateral', V.lateral, 'Go deeper, watch', 'The Digital Inquiry Group shows lateral reading on a real site, in a few minutes.'),
    eraCheck('lateral', 'check-read-laterally', 'Badge check: read laterally'),
    // ---- lesson 4: stance, teach, practice the tree
    chapter('ch-sift', 'sift', 'sift', 'Lesson 4', 'SIFT: four moves, about a minute', { scene: 'road-ahead', alt: 'A road with signposts.' }),
    spectrum('q-sift-today', 'sift', 'sift', 'Today, how often do you check who made a post before you share it?', ['Almost never', 'Every time']),
    X.sift,
    siftTree('sift'),
    eraCheck('sift', 'check-sift', 'Badge check: SIFT'),
    // ---- lesson 5: stance, teach, go deeper
    chapter('ch-classroom', 'classroom', 'teach-it', 'Lesson 5', 'Does it work? Teaching it in class', { scene: 'learning', alt: 'Books under a lamp.' }),
    spectrum('q-class-today', 'teach-it', 'classroom', 'In your class (or your school days), how often did anyone practice checking a source?', ['Never', 'Every week']),
    X.classroom,
    X.lessons,
    video('teach-it', 'classroom', V.ai, 'Go deeper, watch', 'Does lateral reading still matter when students ask a chatbot? The Digital Inquiry Group answers.'),
    eraCheck('classroom', 'check-teach-it', 'Badge check: teaching it'),
    // ---- closing
    reflect('q-reflect', 'teach-it', 'classroom', 'Which lesson or assignment coming up could carry a one-minute source check, and what would students check?'),
    spectrum('q-end-confidence', 'teach-it', 'opening', 'Now: how sure are you that you could tell a sponsored post from a news story at a glance?', ['Not at all', 'Completely sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'teach-it', 'Where this comes from', 'Built on the research, in our own words', { scene: 'civic-building', alt: 'A civic building: reliable information as a public good.' },
      `Written in our own words from the Stanford studies, the Digital Inquiry Group's research summaries and Mike Caulfield's SIFT post, each cited and linked; quotes are short and named. The free Civic Online Reasoning lessons are linked for teachers, never copied. ${LATERAL_NOT_ENDORSED} Next: make your own course for your class with the agent.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Lateral reading', body: 'Worked through every lesson and passed each badge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'lateral script')
  return {
    v: 1, courseId: 'check-before-you-share', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Fraunces', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Facts and short named quotes from Stanford Graduate School of Education news (2016, 2017) and the Stanford Digital Repository record of Wineburg and McGrew, cited and linked, never copied beyond the quotes.', who: 'Stanford Graduate School of Education', license: 'Cited, not copied', url: S.ed2017 },
      { what: 'Facts and one short quote from the Digital Inquiry Group\'s Civic Online Reasoning pages and research summaries; the lessons themselves (CC BY-NC-ND 4.0 and CC BY 4.0) are linked, not adapted.', who: 'Digital Inquiry Group', license: 'Cited, not copied', url: S.corHome },
      { what: 'Facts and one short quote from "SIFT (The Four Moves)", cited and linked (the post is CC BY 4.0; nothing is adapted).', who: 'Mike Caulfield', license: 'Cited, not copied', url: S.sift },
      { what: 'Facts from the University of Washington Libraries guide "Strategy: Lateral Reading", cited and linked.', who: 'University of Washington Libraries', license: 'Cited, not copied', url: S.uwGuide },
      { what: 'Typefaces: Fraunces, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
