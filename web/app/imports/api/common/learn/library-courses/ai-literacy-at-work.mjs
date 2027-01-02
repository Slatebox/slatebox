// A library course for EU AI Act Article 4 (AI literacy): what the Act asks of a team that uses AI at work, how it sorts
// uses by risk, what a person overseeing an AI system must be able to do, and what a deployer owes the people around
// it. Four short lessons, a knowledge check after each, a team exercise to agree the team's own rules, and a badge that
// lapses after 12 months so people take it again each year (badge-standards.md: AI literacy is a yearly topic). It
// pairs with the "AI from 2010 to 2026" course.
//
// Rights (catalog plan 2026-12-05, E1): every fact comes from Regulation (EU) 2024/1689 as EUR-Lex publishes it, in the
// consolidated text of 27 July 2026 (as amended by Regulation (EU) 2026/1744, which replaced Article 4 and moved the
// high-risk dates; the 2024 Official Journal text alone is out of date). The
// EUR-Lex legal notice: "you can re-use the legal documents published in EUR-Lex for commercial or non-commercial
// purposes" (Commission Decision 2011/833/EU). The NIST AI RMF PDF (NIST AI 100-1) was read first, as the plan asks:
// its front matter carries no copyright or "not subject to copyright" line (and its Figure 2 is adapted from the
// OECD), so nothing here is drawn from it; the course is the Regulation's text plus our own explanations. Quotes are 15
// words or fewer and name the article they come from. No logos or emblems.
//
// Every fact names the article it comes from (an anchor on the EUR-Lex page) and `check` is a phrase copied from that
// page (scripts/learn-course-sources.mjs fetches it again). AI is the subject of this course, so the copy says AI;
// plain words and US spelling otherwise.
import { estimateQuestion, placeQuestion, treeQuestion, ym } from './interactions.mjs'
import { aiLiteracyScript, ACT } from './ai-literacy-at-work.script.mjs'
import { OTHER_QUESTIONS } from './ai-literacy-at-work.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const art = (n) => `${ACT}#art_${n}`
const ANNEX_III = `${ACT}#anx_III`

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('article-4', 'What Article 4 asks of your team', [
    'Article 4 applies to providers, who build AI systems, and to deployers, who use them at work. If your company uses AI tools at work, it is a deployer.',
    'Article 4 asks for measures that support each person\'s AI literacy, suited to them and to how the tools are used. It sets no exam and no fixed level.',
  ], [
    { id: 'lit-f1', text: 'Article 4: providers and deployers of AI systems shall take measures to support the development of AI literacy of their staff and of others who operate or use AI systems on their behalf.', source: art(4), check: 'take measures to support the development of AI literacy of their staff' },
    { id: 'lit-f9', text: 'Article 4 also says the obligation does not require providers or deployers to guarantee any specific level of AI literacy of any individual.', source: art(4), check: 'does not require providers or deployers to guarantee any specific level of AI literacy' },
    { id: 'lit-f2', text: 'Those measures take into account people\'s technical knowledge, experience, education and training, the context the AI systems are used in, and the people they are used on.', source: art(4), check: 'taking into account their technical knowledge, experience, education and training' },
    { id: 'lit-f3', text: 'The Act defines AI literacy as the skills, knowledge and understanding to deploy AI systems in an informed way and to be aware of the opportunities and risks of AI and the harm it can cause.', source: art(3), check: 'gain awareness about the opportunities and risks of AI and possible harm it can cause' },
    { id: 'lit-f4', text: 'A deployer is any person or organization using an AI system under its authority, except when the use is a personal, non-professional activity.', source: art(3), check: 'except where the AI system is used in the course of a personal non-professional activity' },
    { id: 'lit-f12', text: 'A provider is a person or organization that develops an AI system, or has one developed, and places it on the market or puts it into service under its own name or trademark.', source: art(3), check: 'puts the AI system into service under its own name or trademark' },
  ]),
  lesson('when-it-applies', 'When each part applies', [
    'The Act does not switch on all at once, and a 2026 amendment moved some of its dates. Article 4 is one of the first parts to apply.',
    'Knowing the dates tells your team what already applies today and what is still to come.',
  ], [
    // in date order: the room draws them as its key facts, first to last (teach before you test)
    { id: 'lit-f8', text: 'The Regulation was published in the Official Journal of the European Union on 12 July 2024 and entered into force on the twentieth day after.', source: ACT, check: 'enter into force on the twentieth day following that of its publication' },
    { id: 'lit-f5', text: 'Chapters I and II, which hold Article 4 and the banned practices, apply from 2 February 2025.', source: art(113), check: 'Chapters I and II shall apply from 2 February 2025' },
    { id: 'lit-f6', text: 'The Regulation applies in general from 2 August 2026.', source: art(113), check: 'It shall apply from 2 August 2026' },
    { id: 'lit-f7', text: 'The rules for high-risk AI systems listed in Annex III apply from 2 December 2027.', source: art(113), check: '2 December 2027 as regards AI systems classified as high-risk pursuant to Article 6(2) and Annex III' },
    { id: 'lit-f10', text: 'The rules for high-risk AI systems under Article 6(1) and Annex I (safety parts of regulated products) apply from 2 August 2028.', source: art(113), check: '2 August 2028 as regards AI systems classified as high-risk pursuant to Article 6(1) and Annex I' },
    { id: 'lit-f11', text: 'The Act was amended by Regulation (EU) 2026/1744 of 8 July 2026.', source: ACT, check: 'REGULATION (EU) 2026/1744' },
  ]),
  check('check-article-4', 'Check: what Article 4 asks', [
    { type: 'truefalse', prompt: 'Someone who uses an AI tool only for a personal, non-professional activity counts as a deployer under the Act.', answer: false, explain: 'The Act\'s definition of a deployer leaves out personal, non-professional use.', factId: 'lit-f4' },
    placeQuestion('In which month does each date of the Act fall?', {
      unit: 'month', range: [ym(2024, 1), ym(2028, 6)], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'published', label: 'Published in the Official Journal', at: ym(2024, 7), factId: 'lit-f8' },
        { id: 'article-4', label: 'Article 4 and the bans apply', at: ym(2025, 2), factId: 'lit-f5' },
        { id: 'general', label: 'Most of the Act applies', at: ym(2026, 8), factId: 'lit-f6' },
        { id: 'annex-iii', label: 'High-risk rules for Annex III uses apply', at: ym(2027, 12), factId: 'lit-f7' },
      ],
      explain: 'Published on 12 July 2024; Article 4 and the bans from 2 February 2025; most of the Act from 2 August 2026; the high-risk rules for Annex III uses from 2 December 2027, after the 2026 amendment.', factId: 'lit-f5',
    }),
    { type: 'single', prompt: 'Who must take AI literacy measures under Article 4?', choices: ['Providers and deployers of AI systems', 'Only companies that build AI', 'Only public authorities', 'Only staff in technical jobs'], answer: 'Providers and deployers of AI systems', explain: 'Article 4 names both providers and deployers, for their staff and others who use AI systems on their behalf.', factId: 'lit-f1', factIds: ['lit-f12'] },
  ]),
  lesson('banned-uses', 'Uses the Act bans', [
    'A few uses of AI are banned outright, because of what they can do to people.',
    'Breaking a ban is the most expensive mistake the Act describes.',
  ], [
    { id: 'risk-f1', text: 'Banned (Article 5): AI systems that infer the emotions of a person at the workplace or in education, except for medical or safety reasons.', source: art(5), check: 'to infer emotions of a natural person in the areas of workplace and education institutions' },
    { id: 'risk-f2', text: 'Banned (Article 5): building or expanding facial recognition databases by untargeted scraping of facial images from the internet or from camera footage.', source: art(5), check: 'untargeted scraping of facial images from the internet' },
    { id: 'risk-f3', text: 'Banned (Article 5): scoring people by their social behavior or personal traits when the score leads to unjustified or unrelated harmful treatment.', source: art(5), check: 'with the social score leading to either or both of the following' },
    { id: 'risk-f9', text: 'Using a banned practice can bring fines of up to 35 million euros or, for a company, up to 7% of its worldwide annual turnover, whichever is higher.', source: art(99), check: 'total worldwide annual turnover for the preceding financial year, whichever is higher' },
  ]),
  lesson('risk-tiers', 'High-risk uses, and a duty to tell', [
    'The Act does not treat every AI tool the same. Beyond the bans, some uses are high-risk, and some carry a duty to tell people.',
    'Knowing which group a tool falls in tells your team how careful to be before you use it.',
  ], [
    { id: 'risk-f4', text: 'High-risk (Annex III): AI systems for recruiting or selecting people, such as placing targeted job ads, analyzing and filtering applications, and evaluating candidates.', source: ANNEX_III, check: 'to analyse and filter job applications, and to evaluate candidates' },
    { id: 'risk-f5', text: 'High-risk (Annex III): AI systems used to evaluate learning outcomes in education and vocational training.', source: ANNEX_III, check: 'AI systems intended to be used to evaluate learning outcomes' },
    { id: 'risk-f6', text: 'High-risk (Annex III): AI systems that evaluate a person\'s creditworthiness or set their credit score, except systems that detect financial fraud.', source: ANNEX_III, check: 'with the exception of AI systems used for the purpose of detecting financial fraud' },
    { id: 'risk-f7', text: 'A duty to tell (Article 50): AI systems that interact directly with people must let them know they are interacting with an AI system, unless that is obvious.', source: art(50), check: 'informed that they are interacting with an AI system' },
    { id: 'risk-f8', text: 'A duty to tell (Article 50): a deployer that makes a deep fake image, audio or video must disclose that it was artificially generated or manipulated.', source: art(50), check: 'constituting a deep fake, shall disclose that the content has been artificially generated or manipulated' },
    { id: 'risk-f10', text: 'Annex III groups its high-risk uses into named areas, among them employment and workers\' management, education and vocational training, and access to essential services such as credit.', source: ANNEX_III, check: 'Education and vocational training' },
  ]),
  check('check-risk-tiers', 'Check: sorted by risk', [
    { type: 'truefalse', prompt: 'Annex III lists a system that sets a person\'s credit score as high-risk, but not one used only to detect financial fraud.', answer: true, explain: 'Annex III lists credit scoring as high-risk, with an exception for detecting financial fraud.', factId: 'risk-f6' },
    // a real family tree, not three columns: employment and education are kinds of high-risk use (the learner places
    // them), and a card under high-risk alone earns half (the right family, not the exact area)
    // two trees, not one: one tree of all five uses drew 2180 wide, its words at 11px at 1440 (course train c11)
    treeQuestion('Which uses does the Act ban, and which only carry a duty to tell?', {
      root: 'Uses the Act names',
      parents: [
        { id: 'banned', label: 'Banned (Article 5)' },
        { id: 'tell', label: 'A duty to tell (Article 50)' },
      ],
      cards: [
        { id: 'emotions', label: 'Reading how employees feel at work', under: 'banned', factId: 'risk-f1' },
        { id: 'chatbot', label: 'A chatbot customers talk to', under: 'tell', factId: 'risk-f7' },
        { id: 'scraping', label: 'Scraping faces online for a database', under: 'banned', factId: 'risk-f2' },
        { id: 'deep-fake', label: 'A deep fake video in an ad', under: 'tell', factId: 'risk-f8' },
      ],
      explain: 'Inferring emotions at work and scraping faces are banned; chatbots and deep fakes carry a duty to tell people.', factId: 'risk-f1',
    }),
    treeQuestion('Which areas are high-risk, and which use falls under each?', {
      root: 'High-risk (Annex III)',
      parents: [
        { id: 'employment', label: 'Employment', place: true },
        { id: 'education', label: 'Education', place: true },
      ],
      cards: [
        { id: 'screening', label: 'Filtering job applications', under: 'employment', factId: 'risk-f4' },
        { id: 'grading', label: 'Grading students\' learning outcomes', under: 'education', factId: 'risk-f5' },
      ],
      explain: 'Annex III lists employment and education among its high-risk areas: tools that filter job applications or grade students\' learning outcomes are high-risk.', factId: 'risk-f4', factIds: ['risk-f10'],
    }),
    estimateQuestion('Up to what share of a company\'s worldwide annual turnover can a fine for a banned practice reach?', {
      range: [0, 20], unit: 'percent', format: 'percent', answer: 7, tolerance: { kind: 'abs', full: 0, half: 2 },
      explain: 'Up to 7% of worldwide annual turnover, or 35 million euros, whichever is higher.', factId: 'risk-f9',
    }),
  ]),
  lesson('human-oversight', 'Keep a person in charge', [
    'An AI tool can sound sure and still be wrong. The Act expects the people overseeing high-risk systems to know that.',
    'Oversight means understanding the tool\'s limits, reading its output with care, and being able to overrule it or stop it.',
  ], [
    { id: 'over-f1', text: 'People overseeing a high-risk AI system must be able to understand its capacities and limitations and watch its operation for anomalies and unexpected performance.', source: art(14), check: 'to properly understand the relevant capacities and limitations of the high-risk AI system' },
    { id: 'over-f2', text: 'They must stay aware of automation bias: the tendency to rely, or over-rely, automatically on what the system produces.', source: art(14), check: 'automatically relying or over-relying on the output produced by a high-risk AI system (automation bias)' },
    { id: 'over-f3', text: 'They must be able to interpret the output correctly, using the interpretation tools and methods available.', source: art(14), check: 'taking into account, for example, the interpretation tools and methods available' },
    { id: 'over-f4', text: 'They must be able to decide not to use the system in a given case, or to disregard, override or reverse its output.', source: art(14), check: 'disregard, override or reverse the output of the high-risk AI system' },
    { id: 'over-f5', text: 'They must be able to step in or interrupt the system with a stop button or a similar way to bring it to a halt in a safe state.', source: art(14), check: 'a similar procedure that allows the system to come to a halt in a safe state' },
  ]),
  // In our own words (catalog walk 2026-12-05: the course was a tour of the law, and the plan's everyday literacy, the
  // limits, wrong answers and data that leaks, had been dropped with the NIST text it came from). No fact here: these are
  // Slatebox's plain explanations, not claims about the Act, so nothing is graded on them; the lesson's own questions are
  // ungraded (a ranking with the class view). The Act's side of it (limits, over-reliance) is Article 14's, just above.
  lesson('everyday-use', 'Using AI tools well, day to day', [
    'AI tools can be wrong and still sound sure. They can make up facts, quotes, sources and numbers that look real, and they can miss what changed after they were trained. Check anything that matters against a source you trust before you use it, and say when a draft came from an AI tool.',
    'What you type into an AI tool can leave your hands: some tools keep it, and some use it to train. Keep personal data, customer data, passwords and anything confidential out of tools your company has not approved for it, and ask before you paste in someone else\'s work.',
  ], []),
  lesson('deployer-duties', 'What a deployer owes', [
    'A team that uses a high-risk system has duties of its own: who watches it, who is told, and what is kept.',
    'For high-risk uses listed in Annex III they apply from 2 December 2027. Before it goes live: tell the workers it affects and assign trained overseers. While it runs: follow its instructions and monitor it. Afterwards: keep its logs for at least six months.',
  ], [
    { id: 'over-f6', text: 'Deployers must give human oversight to people who have the necessary competence, training and authority, and the support they need.', source: art(26), check: 'assign human oversight to natural persons who have the necessary competence, training and authority' },
    { id: 'dep-f1', text: 'Before using a high-risk AI system at work, an employer must inform workers\' representatives and the affected workers that they will be subject to it.', source: art(26), check: 'and the affected workers that they will be subject to the use of the high-risk AI system' },
    { id: 'dep-f2', text: 'Deployers must use a high-risk system according to its instructions for use and monitor its operation.', source: art(26), check: 'shall monitor the operation of the high-risk AI system on the basis of the instructions for use' },
    { id: 'dep-f3', text: 'Deployers must keep the logs a high-risk system generates, as far as they control them, for at least six months unless other law says otherwise.', source: art(26), check: 'for a period appropriate to the intended purpose of the high-risk AI system, of at least six months' },
  ]),
  check('check-human-oversight', 'Check: keep a person in charge', [
    { type: 'multi', prompt: 'Which of these must a person overseeing a high-risk AI system be able to do?', choices: ['Override or reverse its output', 'Stop it safely', 'Understand its limits', 'Let it decide alone when it seems sure'], answer: ['Override or reverse its output', 'Stop it safely', 'Understand its limits'], explain: 'Article 14 names understanding limits, overriding or reversing the output, and stopping the system safely.', factId: 'over-f4', factIds: ['over-f1', 'over-f5'] },
    // phases, not a made-up order: telling workers and assigning overseers both come before go-live, and Article 26 sets
    // no order between them (2026-12-10 replay: a four-slot flow keyed one, and its captions gave each slot away)
    treeQuestion('Your company will use a high-risk hiring tool. When does each of the deployer\'s duties fall?', {
      root: 'The deployer\'s duties',
      parents: [
        { id: 'before', label: 'Before it goes live' },
        { id: 'during', label: 'While it runs' },
        { id: 'after', label: 'Afterwards' },
      ],
      cards: [
        { id: 'logs', label: 'Keep its logs for at least six months', under: 'after', factId: 'dep-f3' },
        { id: 'inform', label: 'Tell the workers it affects', under: 'before', factId: 'dep-f1' },
        { id: 'monitor', label: 'Follow its instructions and monitor it', under: 'during', factId: 'dep-f2' },
        { id: 'assign', label: 'Assign trained overseers', under: 'before', factId: 'over-f6' },
      ],
      explain: 'Before it goes live, tell the workers it affects and give oversight to trained people; while it runs, follow its instructions and monitor it; afterwards, keep its logs for at least six months.', factId: 'over-f6',
    }),
    { type: 'truefalse', prompt: 'Automation bias is the tendency to rely on an AI system\'s output without enough thought.', answer: true, explain: 'Article 14 names it: automatically relying or over-relying on the output.', factId: 'over-f2' },
  ]),
  lesson('people-and-data', 'Tell people, keep records', [
    'People have a right to know when AI is used on them, whether it is a chatbot they talk to or a system that helps decide about them.',
    'Some duties fall on the provider that builds a tool, some on the deployer that uses it. Know which one your team is.',
  ], [
    { id: 'ppl-f2', text: 'Deployers of high-risk systems listed in Annex III that make or help make decisions about people must tell those people the system is used on them.', source: art(26), check: 'shall inform the natural persons that they are subject to the use of the high-risk AI system' },
    { id: 'ppl-f5', text: 'Where a deployer controls the input data, it must make sure the data is relevant and sufficiently representative for the system\'s purpose.', source: art(26), check: 'input data is relevant and sufficiently representative' },
    { id: 'ppl-f6', text: 'Providers of AI systems that generate synthetic audio, images, video or text must mark the output in a machine-readable way as artificially generated or manipulated.', source: art(50), check: 'marked in a machine-readable format and detectable as artificially generated or manipulated' },
    { id: 'ppl-f7', text: 'Providers must design and develop high-risk AI systems so that people can oversee them effectively while they are in use (Article 14, with Article 16).', source: art(14), check: 'that they can be effectively overseen by natural persons during the period in which they are in use' },
  ]),
  check('check-people-and-data', 'Check: tell people, keep records', [
    { type: 'truefalse', prompt: 'A customer chatbot must let people know they are talking to an AI system, unless that is obvious.', answer: true, explain: 'Article 50 asks for it, unless it is obvious to a reasonably well-informed person.', factId: 'risk-f7' },
    // who owes what: the provider builds, the deployer uses, and an employer deploying at work owes its workers a word
    treeQuestion('Who owes each duty, and which role is the employer a kind of?', {
      root: 'Duties in the Act',
      parents: [
        { id: 'provider', label: 'The provider (builds it)' },
        { id: 'deployer', label: 'The deployer (uses it)' },
        { id: 'employer', label: 'An employer using it at work', under: 'deployer', place: true },
      ],
      cards: [
        { id: 'mark', label: 'Mark generated content as machine-readable', under: 'provider', factId: 'ppl-f6' },
        { id: 'logs', label: 'Keep the logs of a system it uses, six months', under: 'deployer', factId: 'dep-f3' },
        { id: 'workers', label: 'Tell workers before it goes live', under: 'employer', factId: 'dep-f1' },
        { id: 'design', label: 'Design it so people can oversee it', under: 'provider', factId: 'ppl-f7' },
        { id: 'data', label: 'Check the input data it controls is representative', under: 'deployer', factId: 'ppl-f5' },
      ],
      explain: 'Providers design for oversight and mark generated content; deployers keep logs and check their input data; an employer deploying at work tells its workers first.', factId: 'dep-f1',
    }),
    { type: 'single', prompt: 'A high-risk system listed in Annex III helps decide about a loan applicant. What does the deployer owe the applicant?', choices: ['To tell them the system is used on them', 'Nothing, if a person signs off', 'A copy of the system\'s code', 'A refund of any fee'], answer: 'To tell them the system is used on them', explain: 'Article 26 asks deployers of Annex III systems that help decide about people to inform those people.', factId: 'ppl-f2' },
  ]),
  {
    stepId: 'team-rules', kind: 'exercise', title: 'Team exercise: our three AI rules', required: false,
    exercise: {
      template: 'private-round', mode: 'live', minPeople: 2,
      title: 'Our three AI rules',
      prompt: 'Each of you writes, privately, the rules you think your team needs for using AI tools at work. Reveal them together, group the ones that agree, and keep up to three as your team\'s rules.',
      roles: [], injects: [],
    },
  },
]

export const AI_LITERACY_AT_WORK = Object.freeze({
  slug: 'ai-literacy-at-work',
  title: 'AI literacy at work',
  summary: 'A course for EU AI Act Article 4: what the Act asks, how it sorts AI uses by risk, human oversight and people\'s right to know. Yearly badge.',
  description: 'Four short lessons built from the text of the EU AI Act (Regulation (EU) 2024/1689), each followed by a knowledge check, and a team exercise to agree your own rules for AI at work. Every fact links to the article it comes from. Pass each check to earn a certificate of completion relevant to Article 4; it lapses after 12 months, so the course is taken again each year. Source: Article 4 and related articles, Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744 (consolidated text of 27 July 2026), © European Union, https://eur-lex.europa.eu, reused under the EUR-Lex reuse policy (Commission Decision 2011/833/EU); only the Official Journal text is authentic. Changes: selected articles explained in plain words, with our own questions and visuals. This course is not legal advice. Slatebox is not affiliated with or endorsed by the European Union or its institutions. Course text: CC BY 4.0.',
  course: {
    title: 'AI literacy at work',
    summary: 'What the EU AI Act asks of a team that uses AI: AI literacy under Article 4, the uses it bans or calls high-risk, keeping a person in charge, and telling people. Pass each check to earn the badge, and take it again each year.',
    level: 'intro',
    minutes: 40,
    completion: { passMark: 80 },
    badge: { name: 'AI literacy at work', color: '#2b6cb0', criteria: 'Finished every lesson and passed each knowledge check at 80%. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2, camera 2): each lesson's exhibit, the learner's answers, and its check
  script: aiLiteracyScript(steps),
})
