// The guided script of "Security awareness basics" (course v2; imports/api/common/learn/course-script.mjs has the
// schema): a section per lesson, each with its exhibit (the lesson's sources as artifacts), the learner's own answers
// in between, and the lesson's knowledge check, then the phishing tabletop the team runs together.
//
// Every interactive step names what it teaches and uses the component that shows it best (course interactions round
// 2, wave A): a spectrum for where you stand, a ranking for what comes first, an estimate for a number you must commit
// to, a tree for "is a kind of", a pipeline for steps that feed each other. The ungraded ones are a team's security
// culture check as much as a lesson: where phishing reaches people, how often passwords are shared between accounts,
// how comfortable people are saying no or reporting a click. Only class totals are ever shown, never a person.
//
// Every graded truth names its fact (security-awareness.mjs), and every fact names its page (CISA, NIST, the UK's NCSC)
// with a check phrase scripts/learn-course-sources.mjs looks for. Kit art only: no real bank, brand or person. Plain
// words, US spelling, "agent" not "AI".
import { rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-phishing', 'q-spot-tells', 'c-check-phishing', 'x-passwords-mfa', 'c-check-passwords-mfa', 'x-social-engineering'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-phishing': ['phishing-f1', 'phishing-f2', 'phishing-f3', 'phishing-f4'],
  'x-passwords-mfa': ['passwords-f1', 'passwords-f2', 'passwords-f3', 'passwords-f4'],
  'x-social-engineering': ['social-f1', 'social-f2', 'social-f3'],
  'x-data-handling': ['data-f1', 'data-f2', 'data-f3'],
  'x-incident-reporting': ['report-f1', 'report-f2', 'report-f3', 'report-f4'],
})

const VERIFIED = '2026-12-04'

// A section per lesson, each with its own palette (each passes WCAG AA: ink and muted 4.5:1 on bg and bg2, accents
// 3:1 on bg), and a warm black for the opening and the close.
const ERAS = [
  { id: 'opening', title: 'Security awareness basics', span: 'Five lessons', palette: { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', accent2: '#f08a5d', muted: '#cbbca5' } },
  { id: 'phishing', title: 'Spot a phishing message', span: 'Lesson 1', palette: { bg: '#0b1626', bg2: '#16294a', ink: '#f6eedf', accent: '#f4a940', accent2: '#62c7be', muted: '#b3bed0' } },
  { id: 'passwords', title: 'Passwords and multifactor sign-in', span: 'Lesson 2', palette: { bg: '#0a1b28', bg2: '#123a4c', ink: '#f3efe6', accent: '#5fd3c6', accent2: '#f2b84b', muted: '#b4c8d1' } },
  { id: 'social', title: 'Social engineering', span: 'Lesson 3', palette: { bg: '#1b0c2b', bg2: '#35184c', ink: '#fbf1fa', accent: '#ff7f91', accent2: '#bca6ff', muted: '#cdbbd8' } },
  { id: 'data', title: 'Handle data with care', span: 'Lesson 4', palette: { bg: '#05211d', bg2: '#0d3a33', ink: '#ecf8f2', accent: '#7fe3a4', accent2: '#ffd36e', muted: '#aacdc1' } },
  { id: 'reporting', title: 'Report it fast', span: 'Lesson 5', palette: { bg: '#0b0e0c', bg2: '#1a2a1f', ink: '#f4f6ef', accent: '#c6f36b', accent2: '#7fd6ff', muted: '#bccabb' } },
]

/** The organization behind each source page, by host. */
const ORGS = [[/cisa\.gov/, 'CISA (US)'], [/nist\.gov/, 'NIST'], [/ncsc\.gov\.uk/, 'The UK\'s National Cyber Security Centre']]
const orgOf = (url) => ORGS.find(([pattern]) => pattern.test(url))?.[1] || new URL(url).hostname

/**
 * A lesson's exhibit: its sources as artifacts (one per page; the check phrase is the fact's, which the sources script
 * confirms), the lesson's two notes as what to know and why it matters. Guidance pages change over time, so each is
 * dated by the day it was read, as the default script did.
 */
function lessonExhibit(lesson, era, hero, alt, titles) {
  const pages = new Map()
  for (const fact of lesson.facts) if (!pages.has(fact.source)) pages.set(fact.source, fact)
  return {
    id: `x-${lesson.stepId}`, pathStepId: lesson.stepId, era, kind: 'exhibit', title: lesson.title, slateRef: lesson.stepId, when: '2026',
    hero: { scene: hero, alt },
    artifacts: [...pages.values()].map((fact) => ({
      type: 'page', title: titles[`${lesson.stepId} ${fact.source}`] || titles[fact.source] || lesson.title, org: orgOf(fact.source), date: '2026', url: fact.source, verifiedAt: VERIFIED, check: fact.check, summary: fact.text,
    })),
    whatChanged: lesson.notes[0],
    whyItMattered: lesson.notes[1],
    // a skills course: its notes are what to know and why it matters, not a history's what changed
    labels: { changed: 'What to know', why: 'Why it matters' },
  }
}

const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })

/**
 * The practice tree of lesson 1: spot the tells (practice: unlimited tries, a hint, never counted). Each card is
 * something a message shows; it goes under a warning sign, or under what looks reassuring but proves nothing. Its own
 * cards, never the badge check's questions word for word.
 */
const spotTells = (era) => ({
  id: 'q-spot-tells', pathStepId: 'phishing', era, kind: 'tree', title: 'Practice: spot the tells', interactionId: 'q-spot-tells', teaches: 'is-a',
  prompt: 'A message lands in your inbox. Which of these are warning signs, and which only look safe?',
  root: 'What the message shows',
  parents: [
    { id: 'sign', label: 'A warning sign' },
    { id: 'not-proof', label: 'Looks safe, proves nothing' },
  ],
  cards: [
    { id: 'rush', label: '"Act within the hour or lose your account"', under: 'sign', factId: 'phishing-f2' },
    { id: 'details', label: 'It asks you to confirm your card number', under: 'sign', factId: 'phishing-f2' },
    { id: 'address', label: 'The sender\'s address is one letter off', under: 'sign', factId: 'phishing-f2' },
    { id: 'short-link', label: 'A shortened link you cannot read', under: 'sign', factId: 'phishing-f2' },
    { id: 'grammar', label: 'Perfect spelling and a polished tone', under: 'not-proof', factId: 'phishing-f3' },
    { id: 'trusted', label: 'It looks like it is from someone you trust', under: 'not-proof', factId: 'phishing-f1' },
  ],
  hint: 'Pressure, a request for your details and an address or link that is slightly wrong are the signs. Good writing and a familiar name can be faked.',
  factId: 'phishing-f2',
})

/** The pages' titles as the learner sees them on an artifact card. */
const TITLES = {
  'https://www.cisa.gov/secure-our-world/recognize-and-report-phishing': 'Recognize and report phishing',
  'https://www.cisa.gov/secure-our-world/use-strong-passwords': 'Use strong passwords',
  'https://www.cisa.gov/MFA': 'Multifactor authentication',
  // a page a lesson cites for something else is titled for what that lesson takes from it (2026-12-10 replay: the
  // reporting lesson's lead card read "Multifactor authentication")
  'incident-reporting https://www.cisa.gov/MFA': 'Report cyber incidents any time (CISA)',
  'data-handling https://www.cisa.gov/secure-our-world/recognize-and-report-phishing': 'Share sensitive information safely (CISA)',
  'https://www.cisa.gov/news-events/news/avoiding-social-engineering-and-phishing-attacks': 'Avoiding social engineering and phishing attacks',
  'https://pages.nist.gov/800-63-4/sp800-63b.html': 'Digital identity guidelines: authentication (SP 800-63B)',
  'https://csrc.nist.gov/pubs/sp/800/88/r2/final': 'Guidelines for media sanitization (SP 800-88)',
  'https://csrc.nist.gov/pubs/sp/800/61/r3/final': 'Incident response recommendations (SP 800-61)',
  'https://www.ncsc.gov.uk/guidance/phishing': 'Phishing attacks: defending your organization',
  'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online/use-a-strong-and-separate-password-for-email': 'Use a strong and separate password for email',
}

/** The script, given the course's path steps (lessons with their facts, checks, the tabletop). */
export function securityScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`security script: no lesson ${stepId}`) })()
  const steps = [
    chapter('ch-open', 'opening', 'phishing', 'A Slatebox course', 'Security awareness basics', { scene: 'phish-hook', alt: 'A message dangling on a hook, and a person who reports it instead of biting.' },
      'Five short lessons: spot phishing, use strong passwords and multifactor sign-in, resist social engineering, handle data with care and report problems fast.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'phishing', 'opening', 'Before we start: how confident are you at spotting a scam message?', ['Not at all', 'Very confident'], { title: 'How sure are you?' }),
    // ---- lesson 1: phishing
    chapter('ch-phishing', 'phishing', 'phishing', 'Lesson 1', 'Spot a phishing message', { scene: 'team-meeting', alt: 'A team around a table, reading their messages.' }),
    lessonExhibit(lesson('phishing'), 'phishing', 'magnifier', 'A magnifying glass over a message: look before you click.', TITLES),
    // a ranking with the class view: where your team should look hardest
    rank('q-phish-channels', 'phishing', 'phishing', 'Where do suspicious messages reach you most?', ['Email', 'Text message', 'Phone call', 'Social media message'], { title: 'Rank it, then see the class', direction: 'most often first' }),
    // practice before the badge check (2026-12-11: the phishing check averaged 31% over its first attempts, with no
    // practice before it): sort what a message shows into warning signs and things that only look reassuring
    spotTells('phishing'),
    eraCheck('phishing', 'check-phishing', 'Check: phishing'),
    // ---- lesson 2: passwords and multifactor sign-in
    chapter('ch-passwords', 'passwords', 'passwords-mfa', 'Lesson 2', 'Passwords and multifactor sign-in', { scene: 'data-cloud', alt: 'Servers linked to a cloud, behind a lock.' }),
    lessonExhibit(lesson('passwords-mfa'), 'passwords', 'lock', 'A padlock: one strong key for each door.', TITLES),
    // honest answers stay private: the class sees only the spread
    spectrum('q-password-reuse', 'passwords-mfa', 'passwords', 'Be honest, only the class spread is shown: how many of your accounts share a password?', ['None of them', 'Most of them']),
    rank('q-mfa-first', 'passwords-mfa', 'passwords', 'You can turn on multifactor sign-in for one account today. Where would you start?', ['Email', 'Bank', 'Social media', 'Online shopping'], { title: 'Where would you start?', direction: 'where you would start first' }),
    eraCheck('passwords', 'check-passwords-mfa', 'Check: passwords and multifactor sign-in'),
    // ---- lesson 3: social engineering
    chapter('ch-social', 'social', 'social-engineering', 'Lesson 3', 'Social engineering', { scene: 'city-skyline', alt: 'An office tower at dusk: attacks aimed at people.' }),
    lessonExhibit(lesson('social-engineering'), 'social', 'phone', 'A phone ringing: a friendly voice asking for a favor.', TITLES),
    spectrum('q-say-no', 'social-engineering', 'social', 'A caller who sounds senior asks you to skip a check. How comfortable are you saying no?', ['Very uneasy', 'Fine saying no']),
    eraCheck('social', 'check-social-engineering', 'Check: social engineering'),
    // ---- lesson 4: data handling
    chapter('ch-data', 'data', 'data-handling', 'Lesson 4', 'Handle data with care', { scene: 'science-lab', alt: 'A careful workbench: handle with care.' }),
    lessonExhibit(lesson('data-handling'), 'data', 'shield', 'A shield: guarding what is sensitive.', TITLES),
    // the result is the start of a real list: what your team should protect first
    rank('q-leak-rank', 'data-handling', 'data', 'Which leak would hurt your team most?', ['Customer details', 'Passwords', 'Money and payment details', 'Plans that are not public yet'], { title: 'Rank it, then see the class', direction: 'worst first' }),
    eraCheck('data', 'check-data-handling', 'Check: data handling'),
    // ---- lesson 5: reporting
    chapter('ch-reporting', 'reporting', 'incident-reporting', 'Lesson 5', 'Report it fast', { scene: 'civic-building', alt: 'A building with its lights on: someone is always there to call.' }),
    lessonExhibit(lesson('incident-reporting'), 'reporting', 'megaphone', 'A megaphone: say so straight away.', TITLES),
    spectrum('q-report-click', 'incident-reporting', 'reporting', 'You clicked a link you should not have. How likely are you to tell someone straight away?', ['I would keep quiet', 'I would tell them at once']),
    eraCheck('reporting', 'check-incident-reporting', 'Check: reporting'),
    // the tabletop's first question, asked alone first: the class order starts the team's discussion
    rank('q-first-move', 'tabletop', 'reporting', 'A colleague typed their password into a fake page. What should happen first?', ['Tell the security team', 'Change that password', 'Warn the people who got the same email', 'Check the account for changes'], { title: 'What comes first?', direction: 'first step at the top' }),
    reflect('q-reflect', 'incident-reporting', 'reporting', 'What is one thing you will do differently this week?'),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-confidence', 'incident-reporting', 'opening', 'Now: how confident are you at spotting a scam message?', ['Not at all', 'Very confident'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    { id: 'e-tabletop', pathStepId: 'tabletop', era: 'opening', kind: 'exercise', title: 'Tabletop: a phishing incident', slateRef: 'tabletop' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Security awareness', body: 'Finished every lesson and passed each knowledge check. Take it again in 12 months.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'security script')
  return {
    v: 1, courseId: 'security-awareness', readOnly: true,
    // a guided journey across the one slate: the road of five lessons, each lesson's source pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
