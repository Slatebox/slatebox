// A library course for anyone at a company with EU or UK users who handles personal data: what counts as personal data
// (and which kinds need extra care), collecting only what you need, a lawful basis for every use, answering a subject
// access request on time, and the first 72 hours after a breach. Seven short lessons, four knowledge checks, a team
// exercise to map where the team's customer data lives, and a badge that lapses after 12 months so people take it again
// each year (badge-standards.md: privacy is a yearly topic). Catalog plan 2026-12-05, Track F, course F1.
//
// Rights (catalog plan 6.2, F1; 6.6): two sources, each read on its own page on 2026-12-05.
//   - The ICO's UK GDPR guidance, TEXT ONLY, under the Open Government Licence v3.0 ("All text content on this website
//     is available under the Open Government Licence (OGL) v3.0, except where otherwise stated", ico.org.uk/global/
//     copyright-and-re-use-of-materials/). The ICO grants no rights to its images or logos, and its Data Protection
//     Essentials service is outside the OGL: none of them is used. Attribution in the ICO's own words, page by page, with
//     each page's date as it showed it ("Latest updates") or, for an undated page, the day it was read. The ICO says
//     several of these pages are under review after the Data (Use and Access) Act 2025: each fact names its page so it
//     can be checked again (scripts/learn-course-sources.mjs).
//   - Regulation (EU) 2016/679 (GDPR) as EUR-Lex publishes it ("you can re-use the legal documents published in EUR-Lex
//     for commercial or non-commercial purposes", Commission Decision 2011/833/EU). EUR-Lex lists no amending act (two
//     amendments are proposed, none adopted, 2026-12-05), so the Official Journal text is cited. Only it is authentic.
//   - No EDPB material (its notice grants reproduction, not adaptation). No logos or emblems.
// Quotes are 15 words or fewer and name where they come from. The UK GDPR (seven lawful bases since the 2025 Act) and the
// EU GDPR (six) differ in places: the course says which one a fact is from. US spelling in our own words; names and
// quotations keep their own spelling.
import { estimateQuestion, placeQuestion, treeQuestion, ym } from './interactions.mjs'
import { personalDataScript, GDPR, ICO } from './personal-data-at-work.script.mjs'
import { OTHER_QUESTIONS } from './personal-data-at-work.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const art = (n) => `${GDPR}#art_${n}`

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('what-is-personal-data', 'What counts as personal data', [
    'Personal data is any information about a living person who can be identified from it, directly or with other information. A work email address counts.',
    'Swapping names for reference numbers you can link back does not change that. Information about a company, rather than a person, is not personal data.',
  ], [
    { id: 'pd-f1', text: 'The GDPR (Article 4(1)) defines personal data as any information relating to an identified or identifiable natural person, directly or indirectly, for example by a name, an identification number, location data or an online identifier.', source: art(4), check: 'any information relating to an identified or identifiable natural person' },
    { id: 'pd-f2', text: 'A name and a corporate email address relate to a particular person, so they are personal data.', source: ICO.personal, check: 'A name and a corporate email address clearly relates to a particular individual and is therefore personal data' },
    { id: 'pd-f3', text: 'Information about a limited company or another legal person is not personal data. Information about a sole trader, employee, partner or director can be, when they can be identified and it relates to them as an individual.', source: ICO.personal, check: 'does not constitute personal data and does not fall within the scope of the UK GDPR' },
    { id: 'pd-f4', text: 'Pseudonymized data (names swapped for reference numbers that can be linked back) is still personal data. Pseudonymization is a security measure.', source: ICO.personal, check: 'It does not change the status of the data as personal data' },
    { id: 'pd-f5', text: 'The UK GDPR applies only to information about an identifiable living person: information about someone who has died is not personal data under it.', source: ICO.personal, check: 'Information relating to a deceased person does not constitute personal data' },
  ]),
  lesson('special-category', 'Data that needs extra care', [
    'Some personal data is special category data: health, racial or ethnic origin, political opinions, religious or philosophical beliefs, trade union membership, genetics, biometrics used to identify someone, and sex life or sexual orientation.',
    'Misusing it can do people real harm, so it needs extra care, even when it looks minor, like a note about a broken leg.',
  ], [
    { id: 'pd-f6', text: 'Special category data (GDPR Article 9): data revealing racial or ethnic origin, political opinions, religious or philosophical beliefs or trade union membership, genetic data, biometric data used to identify someone, health data, and data about a person\'s sex life or sexual orientation.', source: art(9), check: 'religious or philosophical beliefs, or trade union membership' },
    { id: 'pd-f7', text: 'Financial information, like a salary or bank details, may be sensitive, but it is not special category data under the UK GDPR.', source: ICO.special, check: 'this doesn\'t count as special category data for the purposes of the UK GDPR' },
    { id: 'pd-f8', text: 'Criminal allegations and convictions are not special category data either: separate rules cover them.', source: ICO.special, check: 'it doesn\'t count as special category data because separate rules cover this' },
    { id: 'pd-f9', text: 'Special category data is framed broadly: a note about a broken leg is health data, just as mental health details are.', source: ICO.special, check: 'However, both are data concerning health' },
  ]),
  check('check-what-is-personal-data', 'Check: what counts as personal data', [
    { type: 'truefalse', prompt: 'Once names are swapped for reference numbers that your company can link back, the data is no longer personal data.', answer: false, explain: 'Pseudonymized data is still personal data. Pseudonymization is a security measure.', factId: 'pd-f4' },
    // a real family tree: special category data is a kind of personal data (the learner places it), and a card under
    // personal data when it belongs in the special branch earns half (the right family, not the exact kind)
    treeQuestion('Where does special category data belong, and which group does each item fall under?', {
      root: 'Information your team holds',
      parents: [
        { id: 'personal', label: 'Personal data' },
        { id: 'not-personal', label: 'Not personal data' },
        { id: 'special', label: 'Special category data', under: 'personal', place: true },
      ],
      cards: [
        { id: 'company-number', label: 'A supplier company\'s registration number', under: 'not-personal', factId: 'pd-f3' },
        { id: 'broken-leg', label: 'A note that an employee broke a leg', under: 'special', factId: 'pd-f9' },
        { id: 'union', label: 'A list of staff in a trade union', under: 'special', factId: 'pd-f6' },
        { id: 'salary', label: 'An employee\'s salary', under: 'personal', factId: 'pd-f7' },
        { id: 'deceased', label: 'Records about a customer who has died (UK GDPR)', under: 'not-personal', factId: 'pd-f5' },
      ],
      explain: 'Special category data is a kind of personal data: health (even a broken leg), trade union membership and biometrics used to identify someone. A salary is personal but not special. A company\'s number, and under the UK GDPR someone who has died, are not personal data.', factId: 'pd-f6',
    }),
    { type: 'match', prompt: 'How does the UK GDPR treat each kind of data?', targets: ['Special category: extra protection', 'Personal, but not special category', 'Covered by separate rules'], pairs: [{ item: 'Health details', target: 'Special category: extra protection', factId: 'pd-f6' }, { item: 'Bank details', target: 'Personal, but not special category', factId: 'pd-f7' }, { item: 'Criminal convictions', target: 'Covered by separate rules', factId: 'pd-f8' }], explain: 'Health data is special category data; financial information is personal but not special; criminal offence data has separate rules of its own.', factId: 'pd-f8' },
  ]),
  lesson('collect-less', 'Collect only what you need', [
    'Every field on a form is data you must protect, explain and one day delete. The law asks for what is enough for the purpose, and no more.',
    'If you cannot say why you need a piece of data, do not collect it.',
  ], [
    { id: 'min-f1', text: 'Data minimization (GDPR Article 5(1)(c)): personal data shall be adequate, relevant and limited to what is necessary for the purposes it is processed for.', source: art(5), check: 'adequate, relevant and limited to what is necessary in relation to the purposes for which they are processed' },
    { id: 'min-f2', text: 'You must not collect personal data on the off-chance that it might be useful in the future.', source: ICO.minimisation, check: 'You must not collect personal data on the off-chance that it might be useful in the future' },
    { id: 'min-f3', text: 'The ICO\'s example: a recruitment agency asking every applicant about health conditions that matter only for some manual jobs is collecting irrelevant, excessive data from office job applicants.', source: ICO.minimisation, check: 'It would be irrelevant and excessive to obtain such information from an individual who was applying for an office job' },
    { id: 'min-f4', text: 'Review the data you hold now and then, and delete anything you no longer need.', source: ICO.minimisation, check: 'We periodically review the data we hold' },
  ]),
  lesson('lawful-basis', 'A lawful basis for every use', [
    'Before you use personal data for anything, you need a lawful basis for that use, decided up front and written down.',
    'Consent is only one of them. For most everyday work, another basis fits better.',
  ], [
    { id: 'lb-f1', text: 'GDPR Article 6(1): processing is lawful only if, and as far as, at least one lawful basis applies.', source: art(6), check: 'Processing shall be lawful only if and to the extent that at least one of the following applies' },
    { id: 'lb-f2', text: 'Contract: the processing is necessary for a contract with the person, or for steps they asked for before entering into one.', source: art(6), check: 'necessary for the performance of a contract to which the data subject is party' },
    { id: 'lb-f3', text: 'Legal obligation: the processing is necessary to comply with a legal obligation the controller is subject to.', source: art(6), check: 'necessary for compliance with a legal obligation to which the controller is subject' },
    { id: 'lb-f4', text: 'Consent: the person has given consent to the processing of their personal data for one or more specific purposes.', source: art(6), check: 'the data subject has given consent to the processing of his or her personal data' },
    { id: 'lb-f5', text: 'Legitimate interests: the processing is necessary for the legitimate interests of the controller or a third party, unless the person\'s interests or rights override them.', source: art(6), check: 'necessary for the purposes of the legitimate interests pursued by the controller' },
    { id: 'lb-f6', text: 'Vital interests: the processing is necessary to protect someone\'s life.', source: ICO.lawful, check: 'the processing is necessary to protect someone' },
    { id: 'lb-f7', text: 'The UK GDPR now has seven lawful bases: the EU GDPR\'s six plus recognised legitimate interest, added by the Data (Use and Access) Act.', source: ICO.lawful, check: 'There are seven lawful bases available for you to use' },
    { id: 'lb-f8', text: 'You must decide your lawful basis before you start using the personal information, and document it.', source: ICO.lawful, check: 'determine your lawful basis before you start using the personal information' },
    { id: 'lb-f9', text: 'No lawful basis ranks above the others.', source: ICO.lawful, check: 'There is no hierarchy in the order of the list in the UK GDPR' },
  ]),
  check('check-collect-and-basis', 'Check: collect less, with a reason', [
    { type: 'multi', prompt: 'A signup form for a monthly email newsletter asks for these. Which go beyond what the newsletter needs?', choices: ['Email address', 'Date of birth', 'Home address', 'Gender'], answer: ['Date of birth', 'Home address', 'Gender'], explain: 'An email newsletter needs an email address to send to. The rest is collected on the off-chance it might be useful, which the minimization principle rules out.', factId: 'min-f2' },
    { type: 'match', prompt: 'Which lawful basis fits each everyday use?', targets: ['Contract', 'Legal obligation', 'Consent'], pairs: [{ item: 'Shipping a customer the order they paid for', target: 'Contract', factId: 'lb-f2' }, { item: 'Reporting staff pay to the tax authority', target: 'Legal obligation', factId: 'lb-f3' }, { item: 'Emailing people who ticked a box to get the newsletter', target: 'Consent', factId: 'lb-f4' }], explain: 'Delivering an order is necessary for the contract; tax reporting is a legal obligation; a newsletter people opted into rests on their consent.', factId: 'lb-f2' },
    estimateQuestion('How many lawful bases does the UK GDPR list today?', {
      range: [0, 12], unit: 'number', format: 'plain', answer: 7, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Seven: the EU GDPR\'s six plus recognised legitimate interest, added in the UK by the Data (Use and Access) Act.', factId: 'lb-f7', factIds: ['lb-f5', 'lb-f6'],
    }),
    { type: 'truefalse', prompt: 'You can start using personal data first and pick its lawful basis later, if anyone asks.', answer: false, explain: 'Decide your lawful basis before you start, and document it.', factId: 'lb-f8' },
  ]),
  lesson('subject-access', 'When someone asks for their data', [
    'Anyone can ask what personal data you hold about them and get a copy. They do not need a form, a special phrase or the right inbox.',
    'The clock starts when the request arrives (or, if you need proof of who is asking, when that proof arrives), so everyone who reads customer messages must recognize one.',
  ], [
    { id: 'sar-f1', text: 'GDPR Article 15: a person has the right to confirmation of whether their personal data is being processed and, if so, access to it and information about the processing.', source: art(15), check: 'the right to obtain from the controller confirmation as to whether or not personal data concerning him or her are being processed' },
    { id: 'sar-f2', text: 'GDPR Article 12(3): the controller replies without undue delay and within one month of receiving the request. That can be extended by two further months where needed, for complex or numerous requests, if the person is told within the first month.', source: art(12), check: 'That period may be extended by two further months where necessary' },
    { id: 'sar-f3', text: 'People can make a subject access request verbally or in writing, including on social media.', source: ICO.sar, check: 'People can make SARs verbally or in writing, including via social media' },
    { id: 'sar-f4', text: 'A person does not need to use particular words, name the law, or send the request to a particular contact.', source: ICO.sar, check: 'A person does not need to use a specific form of words' },
    { id: 'sar-f5', text: 'In most cases you cannot charge a fee to deal with a subject access request.', source: ICO.sar, check: 'In most cases, you cannot charge a fee to comply with a SAR' },
    { id: 'sar-f6', text: 'If you need proof of identity, ask as soon as possible: the time limit starts when you receive it.', source: ICO.sar, check: 'The timescale for responding to a SAR does not start until you receive the information you requested' },
    { id: 'sar-f7', text: 'You must make a reasonable and proportionate search for the information requested.', source: ICO.sar, check: 'make a reasonable and proportionate search for the requested information' },
    { id: 'sar-f8', text: 'You must take all reasonable steps to provide the information securely, in a form that is clear and accessible to the person.', source: ICO.sar, check: 'take all reasonable steps to make sure you provide the information securely' },
  ]),
  check('check-subject-access', 'Check: when someone asks for their data', [
    { type: 'truefalse', prompt: 'A request sent to a support agent on social media, without the words "subject access", can still be a valid request.', answer: true, explain: 'Requests can be verbal or written, including on social media, and need no particular words or contact.', factId: 'sar-f4' },
    placeQuestion('A customer asks for their data in March 2026. When does each deadline fall?', {
      // worked out from what was taught, not a number the course states (teach before you test: course-teach.mjs)
      derive: true,
      unit: 'month', range: [ym(2026, 1), ym(2026, 8)], tolerance: { full: 0, half: 1 },
      chips: [
        { id: 'arrives', label: 'The request arrives', at: ym(2026, 3), factId: 'sar-f2' },
        { id: 'due', label: 'The reply is due', at: ym(2026, 4), factId: 'sar-f2' },
        { id: 'extended', label: 'The latest, with a full extension', at: ym(2026, 6), factId: 'sar-f2' },
      ],
      explain: 'One month from receipt: April. A complex request can take two further months: June, if you tell the person within the first month.', factId: 'sar-f2',
    }),
    { type: 'order', prompt: 'You are not sure who sent a request, so you ask for proof of identity. What happens, first to last?', items: ['The request arrives', 'You ask for proof of identity', 'The proof arrives: the month starts', 'Your reply is due'], explain: 'Ask for identity as soon as possible: the one-month time limit starts only when you receive it.', factId: 'sar-f6' },
  ]),
  lesson('breaches', 'A breach at 4pm on a Friday', [
    'A breach is more than a hack: a spreadsheet sent to the wrong client is one too. What matters is the risk to the people in it.',
    'The 72 hours run from when you become aware, weekends included, so tell the right person straight away. If you lack details, report what you know and add the rest later.',
  ], [
    { id: 'br-f1', text: 'GDPR Article 4(12): a personal data breach is a breach of security leading to the accidental or unlawful destruction, loss, alteration, unauthorized disclosure of, or access to, personal data.', source: art(4), check: 'a breach of security leading to the accidental or unlawful destruction, loss, alteration' },
    { id: 'br-f2', text: 'Sending personal data to the wrong recipient is a personal data breach.', source: ICO.breach, check: 'sending personal data to an incorrect recipient' },
    { id: 'br-f3', text: 'GDPR Article 33(1): the controller notifies the supervisory authority without undue delay and, where feasible, not later than 72 hours after becoming aware of the breach, unless it is unlikely to result in a risk to people\'s rights and freedoms.', source: art(33), check: 'not later than 72 hours after having become aware of it' },
    { id: 'br-f4', text: 'If a risk to people is likely, you must notify the ICO; if it is unlikely, you do not have to report it, but you should document why.', source: ICO.breach, check: 'If a risk is likely, you must notify the ICO' },
    { id: 'br-f5', text: 'The ICO\'s examples: the theft of a customer database that could be used for identity fraud would need to be notified; the loss of a staff telephone list normally would not.', source: ICO.breach, check: 'about the loss or inappropriate alteration of a staff telephone list' },
    { id: 'br-f8', text: 'If you do not have every detail within 72 hours, you can report and then give the information in phases.', source: ICO.breach, check: 'allows you to provide the required information in phases' },
    { id: 'br-f9', text: 'Human error is the leading cause of reported data breaches.', source: ICO.breach, check: 'Human error is the leading cause of reported data breaches' },
  ]),
  lesson('who-to-tell', 'Who you tell, and what you keep', [
    'When a breach is likely to put people at high risk, tell them too, without undue delay, so they can protect themselves.',
    'Every breach goes in your own record, reported or not, with the facts, the effects and what you did about it.',
  ], [
    { id: 'br-f6', text: 'GDPR Article 34(1): when a breach is likely to result in a high risk to people, the controller tells those people without undue delay.', source: art(34), check: 'the controller shall communicate the personal data breach to the data subject without undue delay' },
    { id: 'br-f7', text: 'You must keep a record of every personal data breach, whether or not you have to report it.', source: ICO.breach, check: 'You must also keep a record of any personal data breaches, regardless of whether you are required to notify' },
    { id: 'br-f10', text: 'GDPR Article 83(5): breaking the basic principles, including the lawful bases, can bring fines of up to 20 million euros or, for a company, up to 4% of its worldwide annual turnover, whichever is higher.', source: art(83), check: 'of the total worldwide annual turnover of the preceding financial year, whichever is higher' },
  ]),
  check('check-breaches', 'Check: the first 72 hours', [
    { type: 'single', prompt: 'Which of these would normally need to be reported to the ICO?', choices: ['A stolen customer database usable for identity fraud', 'A lost staff telephone list', 'A file deleted and restored from backup the same hour', 'An email sent to the right person a day late'], answer: 'A stolen customer database usable for identity fraud', explain: 'The ICO gives these two examples: a stolen customer database usable for identity fraud needs reporting; a lost staff phone list normally does not.', factId: 'br-f5' },
    estimateQuestion('Within how many hours of becoming aware of a reportable breach must it reach the regulator, where feasible?', {
      range: [0, 168], unit: 'number', format: 'plain', answer: 72, tolerance: { kind: 'abs', full: 0, half: 24 },
      explain: 'Not later than 72 hours after becoming aware of it, where feasible; if it takes longer, give the reasons for the delay.', factId: 'br-f3',
    }),
    { type: 'match', prompt: 'Who do you tell in each situation?', targets: ['The regulator, within 72 hours', 'The regulator and the people affected', 'Your own breach record only'], pairs: [{ item: 'A risk to people is likely', target: 'The regulator, within 72 hours', factId: 'br-f4' }, { item: 'A high risk to people is likely', target: 'The regulator and the people affected', factId: 'br-f6' }, { item: 'A risk to people is unlikely', target: 'Your own breach record only', factId: 'br-f7' }], explain: 'A likely risk is reported to the regulator; a likely high risk also means telling the people affected; an unlikely risk is still recorded, with the reasons, like every breach.', factId: 'br-f7' },
  ]),
  {
    stepId: 'data-map', kind: 'exercise', title: 'Team exercise: where our customer data lives', required: false,
    exercise: {
      template: 'private-round', mode: 'live', minPeople: 2,
      title: 'Where our customer data lives',
      prompt: 'Each of you writes, privately, every place you put or find customer data at work: tools, inboxes, exports, laptops. Reveal them together, group the ones that agree, and choose up to three places to clean up or lock down first.',
      roles: [], injects: [],
    },
  },
]

export const PERSONAL_DATA_AT_WORK = Object.freeze({
  slug: 'personal-data-at-work',
  title: 'Handling personal data at work: GDPR and UK GDPR basics',
  summary: 'For anyone who handles customer or staff data: what counts as personal data, collecting less, lawful bases, access requests and breaches. Yearly badge.',
  description: 'Seven short lessons built from the UK regulator\'s guidance and the text of the GDPR, four knowledge checks, and a team exercise to map where your customer data lives. Every fact links to the page or article it comes from. Pass each check to earn a certificate of completion relevant to staff data protection training under the GDPR; it lapses after 12 months, so the course is taken again each year. Sources: Information Commission’s Office, UK GDPR guidance pages (named in the course, each with its date), licensed under the Open Government Licence v3.0 (https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/); Regulation (EU) 2016/679 (GDPR), © European Union, https://eur-lex.europa.eu, reused under the EUR-Lex reuse policy (Commission Decision 2011/833/EU); only the Official Journal text is authentic. Changes: restructured as an interactive Slatebox course, explained in plain words, with our own questions and visuals; no ICO images or logos. This course is general information, not legal advice. Slatebox is not affiliated with or endorsed by the ICO, the European Union or its institutions. Course text: CC BY 4.0.',
  course: {
    title: 'Handling personal data at work: GDPR and UK GDPR basics',
    summary: 'What counts as personal data and which kinds need extra care, collecting only what you need, a lawful basis for every use, answering a subject access request on time, and the first 72 hours after a breach. Pass each check to earn the badge, and take it again each year.',
    level: 'intro',
    minutes: 40,
    completion: { passMark: 80 },
    badge: { name: 'Handling personal data at work', color: '#0f766e', criteria: 'Finished every lesson and passed each knowledge check at 80%. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2, camera 2): each lesson's exhibit, the learner's answers, and its check
  script: personalDataScript(steps),
})
