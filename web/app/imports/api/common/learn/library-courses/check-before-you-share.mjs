// A library course for classroom teachers and their students (corpus audit 2026-12-08: education queries had 0% share
// of voice and no item was aimed at teachers, though /education offers free courses): how to check an online source
// before you believe or share it. Five lessons: what the 2016 student study found, what professional fact checkers do
// differently (lateral reading), the moves of lateral reading, SIFT's four moves, and what the classroom research shows;
// each teaches first, then practices, then a badge check; a certificate of completion at the end.
//
// Rights: nothing is adapted. The Digital Inquiry Group's Civic Online Reasoning lessons are CC BY-NC-ND 4.0 (some CC
// BY 4.0), so the course never copies or remixes a lesson or an assessment: it is written in our own words from the
// research summaries (Stanford Graduate School of Education news, the Stanford Digital Repository, cor.inquirygroup.org)
// and Mike Caulfield's SIFT post, each CITED for its facts with a phrase copied from its page as `check`, and linked so a
// teacher can fetch the free lessons themselves. Quotes are 15 words or fewer and named. Two of DIG's own videos play in
// YouTube's official player. "Not affiliated with or endorsed by" DIG, Stanford or Mike Caulfield.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). Plain words, US spelling, "agent" never needed here.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion, ym } from './interactions.mjs'
import { lateralScript, LATERAL_NOT_ENDORSED, LATERAL_SOURCES as S } from './check-before-you-share.script.mjs'
import { OTHER_QUESTIONS } from './check-before-you-share.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('easily-duped', 'Fluent is not the same as savvy', [
    'Students scroll fast and know every app. That fluency is easy to mistake for judgment about what is true, and a Stanford study set out to test it.',
    'Researchers gave students from middle school to college short tasks built on real posts, ads and sites, then read how each student explained the call they made.',
  ], [
    { id: 'lr-f1', text: 'The researchers wrote 15 age-appropriate tasks: five each for middle school, high school and college.', source: S.ed2016, check: 'five each for middle school, high school and college levels' },
    { id: 'lr-f2', text: 'They collected and analyzed 7,804 student responses from schools in 12 states.', source: S.ed2016, check: 'the researchers collected and analyzed 7,804 student responses' },
    { id: 'lr-f3', text: 'Of 203 middle schoolers, more than 80 percent believed an ad labeled "sponsored content" was a real news story.', source: S.ed2016, check: 'more than 80 percent believed a native ad' },
    { id: 'lr-f4', text: 'In high school, only a quarter of students (25 percent) recognized and explained what the blue checkmark on a verified account meant.', source: S.ed2016, check: 'Only a quarter of the students recognized and explained the significance of the blue checkmark' },
    { id: 'lr-f5', text: 'Across the study, 82 percent of middle school students mistook advertisements for news.', source: S.stake, check: 'Eighty-two percent of middle school students mistook advertisements for news' },
    { id: 'lr-f6', text: 'Old rules such as "trust .org, be suspicious of .com" have not been true since people went online by dial-up modem.', source: S.stake, check: 'haven\'t been true since dial-up modems were used to get online' },
  ]),
  check('check-easily-duped', 'Badge check: fluent is not savvy', [
    { type: 'single', prompt: 'What did most middle schoolers think an ad labeled "sponsored content" was?', choices: ['A real news story', 'An advertisement', 'An opinion column', 'A press release'], answer: 'A real news story', explain: 'More than 80 percent believed the sponsored ad was a real news story.', factId: 'lr-f3' },
    { type: 'truefalse', prompt: 'A .org address is a reliable sign that a site can be trusted.', answer: false, explain: 'The .org and .com rules have not been true since the days of dial-up modems: anyone can register either.', factId: 'lr-f6' },
    estimateQuestion('What share of high schoolers recognized and explained the blue checkmark on a verified account?', {
      range: [0, 100], unit: 'percent', format: 'percent', answer: 25, tolerance: { kind: 'abs', full: 5, half: 15 },
      explain: 'Only a quarter: most judged the post by its look, not by who posted it.', factId: 'lr-f4',
    }),
  ]),
  lesson('fact-checkers', 'What fact checkers do differently', [
    'A year later the same team watched three kinds of expert readers judge real websites: professional fact checkers, historians with PhDs, and Stanford undergraduates.',
    'The fact checkers did not read the page more carefully. They read less of it and left it sooner, to find out who was behind it.',
  ], [
    { id: 'lr-f7', text: 'The study watched 10 historians, 10 fact checkers and 25 students as they searched.', source: S.ed2017, check: 'The study sample consisted of 10 historians, 10 fact checkers and 25 students' },
    { id: 'lr-f8', text: 'The fact checkers were the fastest and most accurate; historians and students were easily deceived by unreliable sources.', source: S.ed2017, check: 'The fact checkers proved to be fastest and most accurate' },
    { id: 'lr-f9', text: 'Fact checkers read laterally: a quick scan of the site, then new browser tabs to see what other sites say about it.', source: S.ed2017, check: 'open a series of additional browser tabs' },
    { id: 'lr-f10', text: 'Historians and students read vertically: they stayed on the site to judge it.', source: S.ed2017, check: 'historians and students read vertically' },
    { id: 'lr-f11', text: 'Vertical readers were taken in by a professional-looking name and logo, many scholarly references, or a nonprofit address.', source: S.ed2017, check: 'a professional-looking name and logo, an array of scholarly references or a nonprofit URL' },
    { id: 'lr-f12', text: 'Fact checkers showed click restraint: they looked over the search results before choosing one.', source: S.ed2017, check: 'Fact checkers showed what the researchers called click restraint' },
    { id: 'lr-f13', text: 'The full report compares how fact checkers, historians and first-year college students evaluated online information.', source: S.expertise, check: 'This study compares how professional fact checkers, historians, and first year college students evaluated online information' },
  ]),
  check('check-fact-checkers', 'Badge check: what fact checkers do', [
    { type: 'single', prompt: 'What did the fact checkers do that most historians and students did not?', choices: ['Left the site to see what others said about it', 'Read the whole page slowly', 'Read the About page first', 'Trusted .org addresses'], answer: 'Left the site to see what others said about it', explain: 'They read laterally: a quick scan, then new tabs to learn about the source from elsewhere.', factId: 'lr-f9' },
    treeQuestion('Is each move lateral or vertical reading?', {
      root: 'Judging an unfamiliar site',
      parents: [
        { id: 'lateral', label: 'Lateral: leave the page' },
        { id: 'vertical', label: 'Vertical: stay on the page' },
      ],
      cards: [
        { id: 'search-name', label: 'Search the group\'s name in a new tab', under: 'lateral', factId: 'lr-f9' },
        { id: 'scan-results', label: 'In a new tab, look over the search results before clicking', under: 'lateral', factId: 'lr-f12' },
        { id: 'logo', label: 'Judge it by its logo and design', under: 'vertical', factId: 'lr-f11' },
        { id: 'references', label: 'Count the references on the page', under: 'vertical', factId: 'lr-f11' },
      ],
      explain: 'Fact checkers left the page and chose their next click with care; vertical readers judged the page by its own look.', factId: 'lr-f10',
    }),
    { type: 'truefalse', prompt: 'In the study, the Stanford students were the fastest and most accurate group.', answer: false, explain: 'The fact checkers were fastest and most accurate; students and historians were easily deceived.', factId: 'lr-f8' },
  ]),
  lesson('read-laterally', 'Leave the page to learn about the page', [
    'Lateral reading means leaving an unfamiliar site to see what other sources say about it, before you spend attention on the site itself.',
    'Three questions guide it: who is behind the information, what is the evidence, and what do other sources say. Wikipedia, news coverage and fact-checking sites are good first stops.',
  ], [
    { id: 'lr-f14', text: 'The best way to learn about a website is lateral reading: leaving a site to see what other digital sources say about it.', source: S.corLateral, check: 'leaving a site to see what other digital sources say about it' },
    { id: 'lr-f15', text: 'Vertical reading is staying on a single webpage.', source: S.corLateral, check: 'vertical reading (staying on a single webpage)' },
    { id: 'lr-f16', text: 'Checking what other websites say about a source is a better strategy than trusting what the source says about itself.', source: S.corLateral, check: 'is a better evaluation strategy than trusting what the source says about itself' },
    { id: 'lr-f17', text: 'Good resources for reading laterally: Wikipedia, news stories, and fact-checking organizations.', source: S.corLateral, check: 'Wikipedia, news stories, and fact-checking organizations' },
    { id: 'lr-f18', text: 'Ask three questions: Who\'s behind the information? What\'s the evidence? What do other sources say?', source: S.corHome, check: 'What do other sources say?' },
    { id: 'lr-f19', text: 'Meeting an unfamiliar source, open a new browser tab and search for information about it.', source: S.uwGuide, check: 'open a new browser tab and search for information about that source' },
    { id: 'lr-f20', text: 'When a source reports on a study or another story, check the original source for accuracy.', source: S.uwGuide, check: 'check the original source for accuracy' },
  ]),
  check('check-read-laterally', 'Badge check: read laterally', [
    { type: 'single', prompt: 'What is vertical reading?', choices: ['Staying on a single webpage to judge it', 'Reading a page twice, top to bottom', 'Searching other sites about a source', 'Reading on a phone held upright'], answer: 'Staying on a single webpage to judge it', explain: 'Vertical reading stays on the page; lateral reading leaves it to see what others say.', factId: 'lr-f15' },
    { type: 'match', prompt: 'Which question does each move answer?', targets: ['Who\'s behind it?', 'What\'s the evidence?', 'What do other sources say?'], pairs: [{ item: 'Find out who runs and funds the site', target: 'Who\'s behind it?', factId: 'lr-f19' }, { item: 'Open the study the post cites', target: 'What\'s the evidence?', factId: 'lr-f20' }, { item: 'Look for news and fact-check coverage of the claim', target: 'What do other sources say?', factId: 'lr-f17' }], explain: 'Three questions, three moves: the source, the evidence, and the wider coverage.', factId: 'lr-f18' },
    { type: 'truefalse', prompt: 'A site\'s own About page is the best place to learn whether the site can be trusted.', answer: false, explain: 'What other sites say about a source beats what the source says about itself.', factId: 'lr-f16' },
  ]),
  lesson('sift', 'SIFT: four moves, about a minute', [
    'Mike Caulfield, a digital literacy researcher, turned these habits into four moves students can remember: Stop, Investigate the source, Find better coverage, and Trace claims back to their original context.',
    'Most checks are quick: about a minute to learn what you are looking at. Save the deep digging for the claims that matter to you.',
  ], [
    { id: 'lr-f21', text: 'The four moves: Stop, Investigate the source, Find better coverage, Trace the original context.', source: S.sift, check: 'Stop, Investigate the source, find better coverage, trace the original context' },
    { id: 'lr-f22', text: 'Stop: don\'t read it or share it until you know what it is.', source: S.sift, check: 'Don\'t read it or share media until you know what it is' },
    { id: 'lr-f23', text: 'Taking about sixty seconds to learn where something is from helps you decide whether it is worth your time.', source: S.sift, check: 'Taking sixty seconds to figure out where media is from before reading' },
    { id: 'lr-f24', text: 'When you care about the claim more than the article, ignore the source that reached you and look for trusted coverage of the claim.', source: S.sift, check: 'ignore the source that reached you, and look for trusted reporting or analysis on the claim' },
    { id: 'lr-f25', text: 'Much of what we find online has been stripped of its context: trace a claim, quote or clip back to the original.', source: S.sift, check: 'Much of what we find on the internet has been stripped of context' },
    { id: 'lr-f26', text: 'Knowing a source\'s expertise and agenda matters: a video on milk made by the dairy industry is worth knowing as such.', source: S.sift, check: 'knowing the expertise and agenda of the source is crucial to your interpretation' },
    { id: 'lr-f27', text: 'Quick and shallow checks will be most of what we do on the web.', source: S.sift, check: 'Quick and shallow investigations will form most of what we do on the web' },
  ]),
  check('check-sift', 'Badge check: SIFT', [
    slotQuestion('The four SIFT moves, first to last:', {
      slots: [
        // the captions give each move's purpose, never its name (2026-12-10 replay: named captions made it word matching)
        { id: 's', label: 'First', caption: 'Before you read or share anything, know what it is.' },
        { id: 'i', label: 'Then', caption: 'Who made it: their expertise and agenda.' },
        { id: 'f', label: 'Then', caption: 'What others report about the claim itself.' },
        { id: 't', label: 'Finally', caption: 'Back to where the claim, quote or clip first appeared.' },
      ],
      pieces: [
        { id: 'p-stop', label: 'Stop', slot: 's', factId: 'lr-f22' },
        { id: 'p-investigate', label: 'Investigate the source', slot: 'i', factId: 'lr-f26' },
        { id: 'p-find', label: 'Find better coverage', slot: 'f', factId: 'lr-f24' },
        { id: 'p-trace', label: 'Trace to the original', slot: 't', factId: 'lr-f25' },
      ],
      decoys: ['Share it to ask friends'],
      explain: 'Stop, Investigate, Find, Trace: SIFT.', factId: 'lr-f21',
    }),
    estimateQuestion('About how many seconds does a quick check of where something is from take?', {
      range: [0, 600], unit: 'number', format: 'count', answer: 60, tolerance: { kind: 'abs', full: 15, half: 45 },
      explain: 'About sixty seconds: enough to know what you are looking at before you spend more.', factId: 'lr-f23',
    }),
    { type: 'truefalse', prompt: 'Every claim you see deserves a deep investigation before you move on.', answer: false, explain: 'Quick and shallow checks are most of what we do; deep digging is for claims that matter to you.', factId: 'lr-f27' },
  ]),
  lesson('teach-it', 'Does it work? Teaching it in class', [
    'A district-wide field study taught lateral reading in high school classes, and students in those classrooms grew significantly at judging credibility. The skill can be taught.',
    'It sticks when it is practiced often and in every subject, not as a one-off unit. A companion habit is critical ignoring: choosing what not to give your attention to.',
  ], [
    { id: 'lr-f28', text: 'In a cluster-randomized study across an urban school district, students in experimental classrooms grew significantly in judging the credibility of digital content.', source: S.fieldStudy, check: 'students in experimental classrooms grew significantly in their ability to judge the credibility of digital content' },
    { id: 'lr-f29', text: 'Critical ignoring is choosing what to ignore and where to spend your limited attention.', source: S.ignoring, check: 'choosing what to ignore and where to invest one\'s limited attentional capacities' },
    { id: 'lr-f30', text: 'Critical ignoring has three strategies: self-nudging, lateral reading, and "do not feed the trolls".', source: S.ignoring, check: 'do not feed the trolls' },
    { id: 'lr-f38', text: 'Self-nudging means ignoring temptations by removing them from your digital surroundings, for example by turning off the notifications that pull you in.', source: S.ignoring, check: 'ignore temptations by removing them from their digital environments' },
    { id: 'lr-f39', text: '"Do not feed the trolls" means not rewarding people who post to provoke with your attention.', source: S.ignoring, check: 'advises people to not reward malicious actors with attention' },
    { id: 'lr-f31', text: 'Teaching students to evaluate online sources should happen across the curriculum, not in a single subject.', source: S.acrossCurriculum, check: 'this instruction should happen across the curriculum' },
    { id: 'lr-f32', text: 'The Civic Online Reasoning curriculum offers free lessons and assessments for teachers.', source: S.corHome, check: 'The COR curriculum provides free lessons and assessments' },
    { id: 'lr-f37', text: 'In the lateral reading lessons, teachers model the move first, then guide students through structured activities.', source: S.corLateral, check: 'teachers model lateral reading and guide students through a series of structured activities' },
    { id: 'lr-f33', text: 'The Digital Inquiry Group spun out of Stanford in January 2024 as an independent nonprofit, and keeps the materials free.', source: S.dig, check: 'DIG spun out of Stanford in January 2024' },
    { id: 'lr-f34', text: 'The student study was reported in November 2016.', source: S.ed2016, check: 'November 22, 2016' },
    { id: 'lr-f35', text: 'The fact checker study was reported in October 2017.', source: S.ed2017, check: 'October 24, 2017' },
    { id: 'lr-f36', text: 'SIFT (The Four Moves) was posted in June 2019.', source: S.sift, check: 'June 19, 2019' },
  ]),
  check('check-teach-it', 'Badge check: teaching it', [
    { type: 'single', prompt: 'What did the district-wide field study find?', choices: ['Taught students got better at judging credibility', 'Lateral reading only works for college students', 'Students did better with a checklist', 'Nothing changed'], answer: 'Taught students got better at judging credibility', explain: 'Students in experimental classrooms grew significantly in judging the credibility of digital content.', factId: 'lr-f28' },
    placeQuestion('When did each come out?', {
      unit: 'month', range: [ym(2016, 1), ym(2024, 12)], tolerance: { full: 1, half: 4 },
      chips: [
        { id: 'students', label: 'The student study', at: ym(2016, 11), factId: 'lr-f34' },
        { id: 'checkers', label: 'The fact checker study', at: ym(2017, 10), factId: 'lr-f35' },
        { id: 'sift', label: 'SIFT, the four moves', at: ym(2019, 6), factId: 'lr-f36' },
        { id: 'dig', label: 'The Digital Inquiry Group goes independent', at: ym(2024, 1), factId: 'lr-f33' },
      ],
      explain: 'November 2016, October 2017, June 2019, January 2024: from finding the problem to free lessons that teach the fix.', factId: 'lr-f34',
    }),
    { type: 'match', prompt: 'Which critical ignoring strategy is each?', targets: ['Self-nudging', 'Lateral reading', 'Do not feed the trolls'], pairs: [{ item: 'Turn off the notifications that pull you in', target: 'Self-nudging', factId: 'lr-f38' }, { item: 'Check a source elsewhere before reading it', target: 'Lateral reading', factId: 'lr-f30' }, { item: 'Do not reply to a post built to provoke', target: 'Do not feed the trolls', factId: 'lr-f39' }], explain: 'Remove the temptation, vet the source elsewhere, and deny bad actors your attention.', factId: 'lr-f30', factIds: ['lr-f29'] },
  ]),
]

export const CHECK_BEFORE_YOU_SHARE = Object.freeze({
  slug: 'check-before-you-share',
  title: 'Check before you share: lateral reading for students',
  summary: 'A course for teachers and students: why fluent is not savvy, what fact checkers do differently, lateral reading, SIFT, and teaching it in class.',
  description: `Five lessons on checking an online source before you believe or share it, written in our own words from the Stanford studies of students and fact checkers, the Digital Inquiry Group's Civic Online Reasoning research, and Mike Caulfield's SIFT, each cited and linked. About 30 minutes on the slate. Practice in every lesson with hints; pass each badge check to earn a certificate of completion. The free classroom lessons are linked, not copied. ${LATERAL_NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Check before you share: lateral reading for students',
    summary: 'Read like a fact checker: leave the page to learn about it, SIFT in about a minute, and teach it in any class. Practice with hints, then pass each badge check.',
    level: 'intro',
    minutes: 30,
    completion: { passMark: 80 },
    badge: { name: 'Lateral reading', color: '#2563eb', criteria: 'Worked through every lesson and passed each of the five badge checks at 80% or better, with no hints, in at most three attempts per window.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: lateralScript(steps),
})
