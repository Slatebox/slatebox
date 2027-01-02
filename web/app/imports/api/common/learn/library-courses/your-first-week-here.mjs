// A library course for small teams and their new hires (corpus audit 2026-12-08: recommended item 6, a course a team
// copies and makes its own): what the first weeks decide, the four signs a newcomer is settling in, a buddy and a
// mentor, being secure from day one, and keeping the course current. Five lessons; each teaches first, then practices
// with a hint (or guesses first, never scored), then a badge check; a certificate at the end. A manager takes it to
// plan a first week; a new hire takes it on day one.
//
// Rights: nothing is adapted. Gallup's onboarding post (which reports SHRM's turnover and cost figures), Wikipedia's
// "Onboarding" article (which summarizes Bauer and Erdogan's adjustment research and Ostroff and Kozlowski's mentoring
// study), CISA's small business guidance and Secure Our World page (US government works, public domain), and NIST SP
// 800-50 Rev. 1's record (public domain) are CITED for facts in our own words, each with a phrase copied from its page as
// `check`, and linked; quotes are 15 words or fewer and named. The SHRM Foundation's own report is not reachable at its
// old address, so the course cites only what Gallup and Wikipedia say of it. "Not affiliated with or endorsed by"
// Gallup, SHRM, CISA or NIST.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). Plain words, US spelling.
import { estimateQuestion, placeQuestion, treeQuestion, ym } from './interactions.mjs'
import { firstWeekScript, FIRST_WEEK_NOT_ENDORSED, FIRST_WEEK_SOURCES as S } from './your-first-week-here.script.mjs'
import { OTHER_QUESTIONS } from './your-first-week-here.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('first-weeks', 'Why the first weeks decide so much', [
    'A new hire arrives on a promise made during hiring. The first weeks either keep that promise or quietly break it, and people decide early whether they will stay.',
    'Onboarding is more than paperwork: it is how a newcomer becomes an insider who knows the work, the people and the way things are done. Leaving it to sink or swim (no plan, the new hire works it out alone) is still a choice. For the newcomer it is a series of firsts: first day, first time meeting a manager and coworkers, first projects.',
  ], [
    { id: 'ob-f1', text: 'Gallup finds that only 12% of employees strongly agree their organization does a great job onboarding new employees.', source: S.gallup, check: 'only 12% of employees strongly agree that their organization does a great job onboarding new employees' },
    { id: 'ob-f2', text: 'As Gallup reports it, SHRM says employee turnover can be as much as 50% in the first 18 months.', source: S.gallup, check: 'employee turnover can be as much as 50% in the first 18 months of employment' },
    { id: 'ob-f3', text: 'SHRM estimates that finding and onboarding a replacement costs six to nine months of the employee\'s salary.', source: S.gallup, check: 'six to nine months of an employee\'s salary' },
    { id: 'ob-f4', text: 'For the new hire, onboarding is a series of firsts: first day, first time meeting a manager and coworkers, first projects.', source: S.gallup, check: 'onboarding involves a series of firsts' },
    { id: 'ob-f5', text: 'Onboarding is how new employees gain the knowledge, skills and behaviors to become effective members and insiders.', source: S.wiki, check: 'acquire the necessary knowledge, skills, and behaviors to become effective organizational members and insiders' },
    { id: 'ob-f6', text: 'Organizations take either a systematic approach or a "sink or swim" one, where newcomers work things out alone.', source: S.wiki, check: 'sink or swim' },
  ]),
  check('check-first-weeks', 'Badge check: why the first weeks matter', [
    estimateQuestion('By SHRM\'s estimate, turnover in the first 18 months can be as much as what share?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 50, tolerance: { kind: 'abs', full: 5, half: 15 },
      explain: 'As much as 50 percent in the first 18 months: half the people a team works hard to hire.', factId: 'ob-f2',
    }),
    { type: 'truefalse', prompt: 'Replacing someone who leaves usually costs about a week of their salary.', answer: false, explain: 'SHRM estimates six to nine months of the employee\'s salary to find and onboard a replacement.', factId: 'ob-f3' },
    { type: 'match', prompt: 'Which is each?', targets: ['Onboarding', 'Sink or swim', 'A series of firsts'], pairs: [{ item: 'Becoming an effective insider', target: 'Onboarding', factId: 'ob-f5' }, { item: 'No plan: the new hire works it out', target: 'Sink or swim', factId: 'ob-f6' }, { item: 'First day, first manager meeting, first project', target: 'A series of firsts', factId: 'ob-f4' }], explain: 'Onboarding makes an insider on purpose; sink or swim leaves it to chance; the newcomer lives it as a run of firsts.', factId: 'ob-f5' },
  ]),
  lesson('four-signs', 'Four signs a new hire is settling in', [
    'Research on newcomers points to four signs that someone is settling in: role clarity (they know what is expected), self-efficacy (they feel able to do it), social acceptance (they feel accepted) and knowledge of the culture (they understand how things work here).',
    'Each one can be planned for. A clear first project builds the first two; people and stories build the last two.',
  ], [
    { id: 'ob-f7', text: 'Role clarity is a new employee\'s understanding of their job responsibilities and their role.', source: S.wiki, check: 'Role clarity describes a new employee\'s understanding of their job responsibilities and organizational role' },
    { id: 'ob-f8', text: 'Role clarity is linked to productivity, and to both job satisfaction and organizational commitment.', source: S.wiki, check: 'it has also been linked to both job satisfaction and organizational commitment' },
    { id: 'ob-f9', text: 'Self-efficacy is how capable new employees feel of doing their job and meeting their responsibilities.', source: S.wiki, check: 'Self-efficacy is the degree to which new employees feel capable of successfully completing and fulfilling their responsibilities' },
    { id: 'ob-f10', text: 'Social acceptance gives new employees the support they need; feeling they fit in raises commitment and lowers turnover.', source: S.wiki, check: 'Social acceptance gives new employees the support needed to be successful' },
    { id: 'ob-f11', text: 'Knowledge of organizational culture is how well a newcomer understands the company\'s values, goals, norms and unspoken rules.', source: S.wiki, check: 'Knowledge of organizational culture refers to how well a new employee understands a company\'s values' },
    { id: 'ob-f12', text: 'Short-term outcomes of onboarding include self-efficacy, role clarity and social integration (feeling accepted).', source: S.wiki, check: 'Short term outcomes include self-efficacy, role clarity, and social integration' },
  ]),
  check('check-four-signs', 'Badge check: four signs', [
    { type: 'single', prompt: 'Which describes self-efficacy?', choices: ['Feeling capable of doing the job well', 'Knowing who to eat lunch with', 'Knowing the company\'s history', 'Having a long job title'], answer: 'Feeling capable of doing the job well', explain: 'Self-efficacy is how capable a newcomer feels of meeting their responsibilities.', factId: 'ob-f9' },
    { type: 'match', prompt: 'Which sign does each thought show?', targets: ['Role clarity', 'Self-efficacy', 'Social acceptance'], pairs: [{ item: '"I know what is expected of me"', target: 'Role clarity', factId: 'ob-f7' }, { item: '"I can do this job"', target: 'Self-efficacy', factId: 'ob-f9' }, { item: '"I fit in here"', target: 'Social acceptance', factId: 'ob-f10' }], explain: 'Clarity, confidence and belonging: three of the four signs, with culture the fourth.', factId: 'ob-f12' },
    { type: 'truefalse', prompt: 'Role clarity has been linked to job satisfaction and organizational commitment.', answer: true, explain: 'Beyond productivity, role clarity is linked to both satisfaction and commitment.', factId: 'ob-f8' },
  ]),
  lesson('buddy-and-mentor', 'A buddy and a mentor', [
    'A buddy is a peer the newcomer can ask anything, from where the supplies are to whose opinion really counts. A mentor builds their knowledge of the organization over months.',
    'Start before day one with a realistic job preview: tell them what the job is really like. People who know more about the job before they start tend to settle in better.',
  ], [
    { id: 'ob-f13', text: 'What often separates fast onboarding from slow is not the availability of a mentor but the presence of a buddy.', source: S.wiki, check: 'What often separates rapid onboarding programs from their slower counterparts is not the availability of a mentor' },
    { id: 'ob-f14', text: 'A buddy fields trivial questions ("How do I order office supplies?") and politically sensitive ones ("Whose opinion really matters here?").', source: S.wiki, check: 'How do I order office supplies?' },
    { id: 'ob-f15', text: 'Newcomers with mentors became more knowledgeable about the organization than those without (Ostroff and Kozlowski, 1993).', source: S.wiki, check: 'Ostroff and Kozlowski (1993) discovered that newcomers with mentors become more knowledgeable' },
    { id: 'ob-f16', text: 'New employees who get a great deal of information about the job before they start tend to adjust better.', source: S.wiki, check: 'new employees who receive a great amount of information about the job prior to being socialized tend to adjust better' },
    { id: 'ob-f17', text: 'A realistic job preview shows what life inside the organization is really like.', source: S.wiki, check: 'realistic job preview of what life inside the organization is like' },
  ]),
  check('check-buddy-and-mentor', 'Badge check: a buddy and a mentor', [
    { type: 'single', prompt: 'What often separates fast onboarding from slow?', choices: ['A buddy to ask anything', 'A longer handbook', 'A bigger welcome gift', 'More meetings'], answer: 'A buddy to ask anything', explain: 'Not the availability of a mentor, but the presence of a buddy.', factId: 'ob-f13' },
    { type: 'match', prompt: 'Who or what helps in each way?', targets: ['Buddy', 'Mentor', 'Realistic job preview'], pairs: [{ item: 'Answers "how do I order supplies?"', target: 'Buddy', factId: 'ob-f14' }, { item: 'Builds knowledge of the organization', target: 'Mentor', factId: 'ob-f15' }, { item: 'Shows the real job before day one', target: 'Realistic job preview', factId: 'ob-f17' }], explain: 'A buddy for everyday questions, a mentor for the long view, and an honest preview before the start.', factId: 'ob-f14' },
    { type: 'truefalse', prompt: 'New hires who get a lot of information about the job before starting tend to adjust better.', answer: true, explain: 'More information before day one is linked to better adjustment.', factId: 'ob-f16' },
  ]),
  lesson('secure-day-one', 'Secure from day one', [
    'New accounts are where security slips. CISA notes that multifactor sign-in (MFA) often has gaps for recently onboarded staff, so check it is on before the first email is sent.',
    'Every new teammate should learn four habits in week one: spot and report phishing, use strong passwords with a password manager, turn on MFA, and keep software updated.',
  ], [
    { id: 'ob-f18', text: 'There are often MFA gaps for recently onboarded staff, and for people who have moved to a new phone.', source: S.cisaSmb, check: 'There are often MFA gaps for recently onboarded staff' },
    { id: 'ob-f19', text: 'All staff must be formally trained: the organization\'s commitment to security, their own tasks (MFA, updates, avoiding suspicious links) and how to escalate.', source: S.cisaSmb, check: 'All staff must be formally trained' },
    { id: 'ob-f20', text: 'CISA\'s 4 core steps for everyone: avoid and report phishing, use strong passwords, use MFA and a password manager, update software.', source: S.cisaWorld, check: 'Everyone should take these 4 core steps' },
    { id: 'ob-f21', text: 'Any form of MFA is better than no MFA.', source: S.cisaSmb, check: 'Any form of MFA is better than no MFA' },
    { id: 'ob-f22', text: 'Make sure MFA is required by technical controls, not faith, and look for accounts that skipped it.', source: S.cisaSmb, check: 'Ensure MFA is mandated using technical controls, not faith' },
    { id: 'ob-f23', text: 'Old advice such as never shopping online on a coffee shop\'s wi-fi is not how people are compromised today.', source: S.cisaSmb, check: 'that\'s not how people and organizations are compromised today' },
    { id: 'ob-f24', text: 'The only widely available phishing-resistant sign-in is FIDO authentication, built into the browsers and phones people already use.', source: S.cisaSmb, check: 'the only widely available phishing resistant authentication is called' },
    { id: 'ob-f25', text: 'Culture cannot be delegated: security is not the IT team\'s job alone.', source: S.cisaSmb, check: 'Culture cannot be delegated' },
  ]),
  check('check-secure-day-one', 'Badge check: secure from day one', [
    treeQuestion('One of CISA\'s core steps, or out-of-date advice?', {
      root: 'Security advice for a new teammate',
      parents: [
        { id: 'core', label: 'One of the 4 core steps' },
        { id: 'dated', label: 'Out-of-date advice' },
      ],
      cards: [
        { id: 'mfa', label: 'Turn on multifactor sign-in', under: 'core', factId: 'ob-f20' },
        { id: 'update', label: 'Keep software updated', under: 'core', factId: 'ob-f20' },
        { id: 'report', label: 'Report phishing when you see it', under: 'core', factId: 'ob-f20' },
        { id: 'wifi', label: 'Never shop online on cafe wi-fi', under: 'dated', factId: 'ob-f23' },
      ],
      explain: 'Phishing, passwords, MFA and updates are the core; the cafe wi-fi rule is how attacks worked a decade ago.', factId: 'ob-f20',
    }),
    { type: 'single', prompt: 'What should make sure every new account has MFA on?', choices: ['Technical controls that require it', 'Asking people nicely', 'A poster in the kitchen', 'Trusting new hires to do it'], answer: 'Technical controls that require it', explain: 'MFA should be mandated with technical controls, not faith.', factId: 'ob-f22' },
    { type: 'truefalse', prompt: 'A weaker kind of MFA, such as text-message codes, is worse than no MFA at all.', answer: false, explain: 'Any form of MFA is better than no MFA, though FIDO is the phishing-resistant one.', factId: 'ob-f21' },
  ]),
  lesson('make-it-yours', 'Make it yours, and keep it current', [
    'A good onboarding course is a living thing. Copy this one, add your team\'s people, tools and stories, and change it when something changes.',
    'NIST\'s guidance on learning programs, written for organizations large and small, asks for a life cycle: plan it, run it, measure whether behavior changed, and improve it.',
  ], [
    { id: 'ob-f26', text: 'NIST SP 800-50 Rev. 1 guides organizations to build and manage a cybersecurity and privacy learning program with a life cycle approach.', source: S.nist, check: 'develop and manage a life cycle approach to building a Cybersecurity and Privacy Learning Program' },
    { id: 'ob-f27', text: 'The approach is meant for large and small organizations, and for those building a program from nothing.', source: S.nist, check: 'address the needs of large and small organizations as well as those building an entirely new program' },
    { id: 'ob-f28', text: 'The program should encourage behavior change and build a privacy and security culture.', source: S.nist, check: 'The program should encourage behavior change' },
    { id: 'ob-f29', text: 'It suggests metrics and evaluation methods to improve the program as needs change.', source: S.nist, check: 'suggested metrics and evaluation methods' },
    { id: 'ob-f30', text: 'NIST published SP 800-50 Rev. 1 in September 2024.', source: S.nist, check: 'Date Published: September 2024' },
    { id: 'ob-f31', text: 'It replaced SP 800-50 from October 2003 and SP 800-16 from April 1998.', source: S.nist, check: 'Supersedes: SP 800-50 (10/01/2003)' },
    { id: 'ob-f32', text: 'CISA asks small businesses to review their incident response plan quarterly and after every incident or near miss.', source: S.cisaSmb, check: 'Review it quarterly and after every security incident' },
    { id: 'ob-f33', text: 'Gallup\'s post on onboarding and retention was published in February 2018.', source: S.gallup, check: 'Feb 27, 2018' },
  ]),
  check('check-make-it-yours', 'Badge check: make it yours', [
    { type: 'single', prompt: 'NIST\'s guidance says a learning program should encourage what?', choices: ['Behavior change', 'A yearly box to tick', 'Longer slide decks', 'Fewer questions'], answer: 'Behavior change', explain: 'The program should encourage behavior change and build a security and privacy culture.', factId: 'ob-f28' },
    placeQuestion('When did each come out?', {
      unit: 'month', range: [ym(1997, 1), ym(2025, 12)], tolerance: { full: 2, half: 12 },
      chips: [
        { id: 'sp800-16', label: 'NIST SP 800-16', at: ym(1998, 4), factId: 'ob-f31' },
        { id: 'sp800-50', label: 'NIST SP 800-50', at: ym(2003, 10), factId: 'ob-f31' },
        { id: 'gallup', label: 'Gallup\'s onboarding post', at: ym(2018, 2), factId: 'ob-f33' },
        { id: 'sp800-50r1', label: 'NIST SP 800-50 Rev. 1', at: ym(2024, 9), factId: 'ob-f30' },
      ],
      explain: 'April 1998, October 2003, February 2018, September 2024: guidance on training people keeps being rewritten, so your course should be too.', factId: 'ob-f30',
    }),
    { type: 'truefalse', prompt: 'NIST\'s learning program guidance is only for large federal agencies.', answer: false, explain: 'It is meant for large and small organizations, including those starting from nothing.', factId: 'ob-f27' },
  ]),
]

export const YOUR_FIRST_WEEK_HERE = Object.freeze({
  slug: 'your-first-week-here',
  title: 'Your first week here: an onboarding course you copy and make yours',
  summary: 'A course for new hires and the teams who welcome them: why the first weeks matter, four signs of settling in, a buddy, secure accounts, and keeping it current.',
  description: `Five lessons on a first week that works, for the new teammate and for the manager planning it, written in our own words from Gallup, Wikipedia's summary of onboarding research, CISA's small business guidance and NIST SP 800-50 Rev. 1, each cited and linked. About 30 minutes on the slate. Practice in every lesson with hints; pass each badge check to earn a certificate of completion. Start it for your own team, then make a version with your people and tools. ${FIRST_WEEK_NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Your first week here: an onboarding course you copy and make yours',
    summary: 'Plan a first week that keeps the promise: clear work, a buddy, secure accounts on day one, and a course you keep current. Practice with hints, then pass each badge check.',
    level: 'intro',
    minutes: 30,
    completion: { passMark: 80 },
    badge: { name: 'First week, done well', color: '#0d9488', criteria: 'Worked through every lesson and passed each of the five badge checks at 80% or better, with no hints, in at most three attempts per window.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: firstWeekScript(steps),
})
