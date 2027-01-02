// A starter security awareness course Slatebox puts in the library (server/learn/course-pack.mjs seeds it as
// builtin-course-security-awareness): five short lessons, a knowledge check after each, an incident tabletop the team
// runs together, and a badge that lapses after 12 months so people take it again each year.
//
// Every fact names the page it comes from (CISA, NIST and the UK's NCSC), and `check` is a phrase copied from that page
// when the fact was written (scripts/learn-course-sources.mjs fetches each page again and looks for it). Plain words, US
// spelling, "agent" not "AI".
//
// The guided script (security-awareness.script.mjs) plays the lessons with the learner's answers in between. Each
// check mixes the classic questions with the component that teaches its idea best (course interactions round 2): an
// estimate for the length to commit to, pipelines for steps that feed each other, a tree for the kinds of social
// engineering. Every graded truth names its fact.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { securityScript } from './security-awareness.script.mjs'
import { OTHER_QUESTIONS } from './security-awareness.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const CISA = 'https://www.cisa.gov/'
const PHISH = CISA + 'secure-our-world/recognize-and-report-phishing'
const PASSWORDS = CISA + 'secure-our-world/use-strong-passwords'
const MFA = CISA + 'MFA'
const SOCIAL = CISA + 'news-events/news/avoiding-social-engineering-and-phishing-attacks'
const NIST_PASSWORDS = 'https://pages.nist.gov/800-63-4/sp800-63b.html'
const NIST_SANITIZE = 'https://csrc.nist.gov/pubs/sp/800/88/r2/final'
const NIST_INCIDENTS = 'https://csrc.nist.gov/pubs/sp/800/61/r3/final'
const NCSC_PHISHING = 'https://www.ncsc.gov.uk/guidance/phishing'
const NCSC_PASSWORDS = 'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online/use-a-strong-and-separate-password-for-email'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('phishing', 'Spot a phishing message', [
    'Phishing is a message that tries to get you to open a harmful link or attachment, or to hand over personal information.',
    'Slow down when a message pushes you to act fast. Check who it is really from before you click anything.',
  ], [
    { id: 'phishing-f1', text: 'Phishing can arrive as an email, a text, a direct message on social media or a phone call, and is often made to look like it comes from someone you trust.', source: PHISH, check: 'direct message on social media or phone call' },
    { id: 'phishing-f2', text: 'Common signs: urgent or emotional language, requests for personal or financial information, untrusted shortened links, and email addresses or links that are slightly wrong.', source: PHISH, check: 'Urgent or emotionally appealing language' },
    { id: 'phishing-f3', text: 'Good grammar is no longer a safe sign: some phishing emails written with chatbots or other writing tools have perfect spelling and grammar.', source: PHISH, check: 'some emails will now have perfect grammar and spelling' },
    { id: 'phishing-f4', text: 'If a message might be real, don\'t use its links or phone numbers. Contact the company or person another way, such as through their official website.', source: PHISH, check: 'Look up another way to contact the company or person directly' },
  ]),
  check('check-phishing', 'Check: phishing', [
    { type: 'multi', prompt: 'Which of these are common signs of phishing?', choices: ['Urgent or emotional language', 'A request for personal information', 'A slightly wrong email address', 'A message you were expecting'], answer: ['Urgent or emotional language', 'A request for personal information', 'A slightly wrong email address'], explain: 'Urgency, requests for information and slightly wrong addresses are all common signs.', factId: 'phishing-f2' },
    { type: 'truefalse', prompt: 'A message with perfect grammar is safe.', answer: false, explain: 'Some phishing emails now have perfect grammar and spelling.', factId: 'phishing-f3' },
    // a flow, not one pick: what to do, in order, with the message's own ways back in as decoys
    slotQuestion('A message from your bank might be real. What do you do, step by step?', {
      slots: [
        { id: 'leave', label: 'First', caption: 'Leave the message\'s links and phone numbers alone.' },
        { id: 'find', label: 'Then', caption: 'Look up another way to reach the bank, such as its official website.' },
        { id: 'contact', label: 'Finally', caption: 'Contact the bank that way and ask.' },
      ],
      pieces: [
        { id: 'p-leave', label: 'Leave its links and numbers alone', slot: 'leave', factId: 'phishing-f4' },
        { id: 'p-find', label: 'Find the bank\'s own website', slot: 'find', factId: 'phishing-f4' },
        { id: 'p-contact', label: 'Contact the bank from there', slot: 'contact', factId: 'phishing-f4' },
      ],
      decoys: ['Call the number in the message', 'Reply and ask if it is real'],
      explain: 'Use another way to reach them, not the message\'s own links or numbers.', factId: 'phishing-f4',
    }),
  ]),
  lesson('passwords-mfa', 'Passwords and multifactor sign-in', [
    'A strong password is long, random and used for one account only. A password manager remembers them for you.',
    'Turn on multifactor sign-in for email first: whoever controls your email can reset your other accounts.',
  ], [
    { id: 'passwords-f1', text: 'CISA, the US government\'s Cybersecurity and Infrastructure Security Agency, advises passwords of at least 16 characters, random, and different for every account, kept in a password manager.', source: PASSWORDS, check: 'At least 16 characters' },
    { id: 'passwords-f2', text: 'NIST\'s guidance says a password used on its own must be at least 15 characters, and services should not force regular password changes or rules about mixing character types.', source: NIST_PASSWORDS, check: 'SHALL NOT require subscribers to change passwords periodically' },
    { id: 'passwords-f3', text: 'Multifactor authentication asks for two or more proofs of who you are, so a stolen password alone is not enough to get in.', source: MFA, check: 'combination of two or more authenticators' },
    { id: 'passwords-f4', text: 'The NCSC suggests three random words as one way to make a strong password, and notes that password managers can help protect against phishing.', source: NCSC_PASSWORDS, check: 'three random words is a good method' },
  ]),
  check('check-passwords-mfa', 'Check: passwords and multifactor sign-in', [
    // an estimate, not four options: you commit to a length (exactly 16 full marks, one off half)
    estimateQuestion('At least how many characters does CISA advise a password to have?', {
      range: [4, 32], unit: 'number', format: 'plain', answer: 16, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'At least 16 characters: longer is stronger. NIST\'s minimum for a password used on its own is 15.', factId: 'passwords-f1',
    }),
    { type: 'truefalse', prompt: 'NIST guidance says services should make people change their passwords every few months.', answer: false, explain: 'NIST says services should not require periodic password changes.', factId: 'passwords-f2' },
    // the flow shows why a stolen password is not enough: each step causes the next, and the decoy is the ending
    // multifactor sign-in prevents
    slotQuestion('Someone stole your password, but you use multifactor sign-in. What happens, step by step?', {
      slots: [
        { id: 'stolen', label: 'First', caption: 'An attacker has your password.' },
        { id: 'try', label: 'Then', caption: 'They try to sign in with it.' },
        { id: 'second', label: 'Next', caption: 'The service asks for a second proof of who you are.' },
        { id: 'out', label: 'Finally', caption: 'Without it they stay out: a stolen password alone is not enough.' },
      ],
      pieces: [
        { id: 'p-stolen', label: 'A stolen password', slot: 'stolen', factId: 'passwords-f3' },
        { id: 'p-try', label: 'A sign-in attempt', slot: 'try', factId: 'passwords-f3' },
        { id: 'p-second', label: 'A second proof is asked for', slot: 'second', factId: 'passwords-f3' },
        { id: 'p-out', label: 'No way in', slot: 'out', factId: 'passwords-f3' },
      ],
      decoys: ['They are signed in'],
      explain: 'Multifactor sign-in asks for two or more proofs, so a stolen password alone is not enough.', factId: 'passwords-f3',
    }),
    { type: 'single', prompt: 'Which way of making a strong password does the NCSC suggest?', choices: ['Three random words', 'Your pet\'s name and a number', 'One password for everything', 'A word with letters swapped for symbols'], answer: 'Three random words', explain: 'Three random words is one good method.', factId: 'passwords-f4' },
  ]),
  lesson('social-engineering', 'Social engineering', [
    'Social engineering targets people, not computers: phishing by message, vishing (phishing by phone), or a visitor in a uniform in person.',
    'It is fine to say no and check. A real colleague or supplier will understand.',
  ], [
    { id: 'social-f1', text: 'In a social engineering attack, someone uses human interaction to get information about an organization or its systems, often posing as a new employee, a repair person or a researcher.', source: SOCIAL, check: 'claiming to be a new employee, repair person, or researcher' },
    { id: 'social-f2', text: 'An attacker may contact several people in the same organization, using what one person told them to seem believable to the next.', source: SOCIAL, check: 'rely on the information from the first source to add to his or her credibility' },
    { id: 'social-f3', text: 'Phishing is a form of social engineering. Vishing is phishing by voice, over a phone call, and caller ID can be spoofed.', source: SOCIAL, check: 'Vishing is the social engineering approach that leverages voice communication' },
  ]),
  check('check-social-engineering', 'Check: social engineering', [
    { type: 'truefalse', prompt: 'Caller ID can be spoofed, so a familiar number does not prove who is calling.', answer: true, explain: 'Caller ID can be faked.', factId: 'social-f3' },
    // a real family tree, not three columns: vishing is phishing by voice, so it hangs under phishing (the learner
    // places it), and a phone call under phishing alone earns half (right family, not the exact kind). Columns would
    // flatten that "is a kind of" into three equal buckets.
    treeQuestion('Where does each kind of social engineering belong in its family tree?', {
      root: 'Social engineering',
      parents: [
        { id: 'phishing', label: 'Phishing' },
        { id: 'in-person', label: 'In person' },
        { id: 'vishing', label: 'Vishing (by voice)', under: 'phishing', place: true },
      ],
      // listed mixed, never grouped by parent: the tray shows them in an order of their own
      cards: [
        { id: 'text', label: 'A text message with a link', under: 'phishing', factId: 'phishing-f1' },
        { id: 'visitor', label: 'A visitor posing as a repair person', under: 'in-person', factId: 'social-f1' },
        { id: 'email', label: 'A fake email from your bank', under: 'phishing', factId: 'phishing-f1' },
        { id: 'call', label: 'A phone call asking for your password', under: 'vishing', factId: 'social-f3' },
        { id: 'social-dm', label: 'A direct message on social media', under: 'phishing', factId: 'phishing-f1' },
      ],
      explain: 'Phishing is a form of social engineering and can arrive by email, text, social media or a phone call; vishing is phishing by voice; posing as a repair person works in person.', factId: 'social-f3',
    }),
    { type: 'truefalse', prompt: 'An attacker may use what one colleague told them to seem believable to another.', answer: true, explain: 'Attackers build credibility one person at a time.', factId: 'social-f2' },
  ]),
  lesson('data-handling', 'Handle data with care', [
    'Know what is sensitive where you work: customer details, passwords, money and plans that are not public yet.',
    'Share it only with the people who need it, and only through the tools your team approved.',
  ], [
    { id: 'data-f1', text: 'Share sensitive information only on official, secure websites: a lock or https:// in the address means you are connected safely.', source: PHISH, check: 'Share sensitive information only on official, secure websites' },
    { id: 'data-f2', text: 'Don\'t keep passwords in a file on your computer. Use a password manager instead.', source: PASSWORDS, check: 'save them in a file on a computer' },
    { id: 'data-f3', text: 'Before a device or drive is reused or thrown away, its data should be sanitized, so that getting it back is not feasible, as NIST\'s media sanitization guide describes.', source: NIST_SANITIZE, check: 'renders access to target data on the media infeasible' },
  ]),
  check('check-data-handling', 'Check: data handling', [
    // a flow, not one pick: get to the real site yourself, then check its address, then share; pressure is the decoy
    slotQuestion('You are about to type sensitive information into a website. In what order do you do these?', {
      slots: [
        { id: 'official', label: 'First', caption: 'Go to the official website yourself, not through a link in a message.' },
        { id: 'secure', label: 'Then', caption: 'Look for a lock or https:// in the address: you are connected safely.' },
        { id: 'share', label: 'Finally', caption: 'Only then share the information.' },
      ],
      pieces: [
        { id: 'p-official', label: 'Go to the official site yourself', slot: 'official', factId: 'phishing-f4' },
        { id: 'p-secure', label: 'Look for the lock or https://', slot: 'secure', factId: 'data-f1' },
        { id: 'p-share', label: 'Share the information', slot: 'share', factId: 'data-f1' },
      ],
      decoys: ['Hurry because a pop-up says so', 'Trust the bright colors'],
      explain: 'Share sensitive information only on official, secure websites.', factId: 'data-f1',
    }),
    { type: 'truefalse', prompt: 'It is fine to keep your passwords in a file on your computer.', answer: false, explain: 'Use a password manager instead.', factId: 'data-f2' },
    { type: 'single', prompt: 'An old laptop is being given away. What happens to its data first?', choices: ['It is sanitized so it can\'t be recovered', 'The desktop icons are deleted', 'The files are renamed', 'Nothing'], answer: 'It is sanitized so it can\'t be recovered', explain: 'Sanitizing makes getting the data back not feasible.', factId: 'data-f3' },
  ]),
  lesson('incident-reporting', 'Report it fast', [
    'Reporting quickly matters more than being sure. A report that turns out to be nothing costs a few minutes.',
    'Clicked something you should not have? Say so straight away. The sooner the team knows, the smaller the problem.',
  ], [
    { id: 'report-f1', text: 'CISA, the US Cybersecurity and Infrastructure Security Agency, asks organizations to report unusual cyber activity and incidents any time, day or night, to report@cisa.gov or 1-844-Say-CISA.', source: MFA, check: 'report anomalous cyber activity and or cyber incidents 24/7' },
    { id: 'report-f2', text: 'The NCSC advises a culture where people feel comfortable reporting phishing, including messages they already clicked, so they can act as an early warning.', source: NCSC_PHISHING, check: 'feel comfortable reporting phishing incidents' },
    { id: 'report-f3', text: 'NIST\'s incident response guide (SP 800-61 Revision 3, published April 2025) makes incident response part of an organization\'s wider cybersecurity risk management.', source: NIST_INCIDENTS, check: 'Date Published: April 2025' },
    { id: 'report-f4', text: 'Report a phish to protect yourself and others, often with the report option next to the sender\'s address or a report spam button, then delete it.', source: PHISH, check: 'report the phish to protect yourself and others' },
  ]),
  check('check-incident-reporting', 'Check: reporting', [
    // a flow with a decoy: forwarding it to colleagues to ask is the step that spreads it
    slotQuestion('A phishing email arrives. What do you do, step by step?', {
      slots: [
        { id: 'recognize', label: 'First', caption: 'Recognize the signs: urgency, a request for information, a slightly wrong address.' },
        { id: 'report', label: 'Then', caption: 'Report it, often with the report option next to the sender\'s address.' },
        { id: 'delete', label: 'Finally', caption: 'Delete it.' },
      ],
      pieces: [
        { id: 'p-recognize', label: 'Recognize the signs', slot: 'recognize', factId: 'phishing-f2' },
        { id: 'p-report', label: 'Report it instead of clicking', slot: 'report', factId: 'report-f4' },
        { id: 'p-delete', label: 'Delete it', slot: 'delete', factId: 'report-f4' },
      ],
      decoys: ['Click the link to check it'],
      explain: 'Recognize the signs, report it instead of clicking, then delete it.', factId: 'report-f4',
    }),
    { type: 'truefalse', prompt: 'If you already clicked a phishing link, it is better not to tell anyone.', answer: false, explain: 'Report it, including messages you clicked: it is an early warning for everyone.', factId: 'report-f2' },
    { type: 'single', prompt: 'In the US, where can an organization report a cyber incident at any hour?', choices: ['CISA, at report@cisa.gov', 'Only its internet provider', 'Nowhere until Monday', 'A social media page'], answer: 'CISA, at report@cisa.gov', explain: 'CISA takes reports 24/7 at report@cisa.gov or 1-844-Say-CISA.', factId: 'report-f1' },
  ]),
  {
    stepId: 'tabletop', kind: 'exercise', title: 'Tabletop: a phishing incident', required: false,
    exercise: {
      template: 'incident-tabletop', mode: 'live', minPeople: 2,
      title: 'Tabletop: a phishing incident',
      prompt: 'A colleague entered their password on a page that looked like the payroll site. As each update arrives, add what you would do in Detect, Contain, Communicate and Recover.',
      roles: ['Incident lead', 'Communications', 'Security', 'Operations'],
      injects: [
        'Monday 9:10: a colleague says they typed their password into a page that looked like the payroll site.',
        'Monday 9:40: two more people forward the same email and ask if it is real.',
        'Monday 10:15: the colleague\'s mailbox sent the same email to customers overnight.',
        'Monday 11:00: a reporter asks whether customer data was exposed.',
      ],
    },
  },
]

export const SECURITY_AWARENESS = Object.freeze({
  slug: 'security-awareness',
  title: 'Security awareness basics',
  summary: 'A course: phishing, passwords and multifactor sign-in, social engineering, data handling and reporting, with checks, a tabletop and a yearly badge.',
  description: 'Five short lessons with a knowledge check after each, built from guidance by CISA, NIST and the UK\'s National Cyber Security Centre, with every fact linked to its source. Finish the lessons and pass each check to earn the badge; it lapses after 12 months, so the course is taken again each year. Run the phishing tabletop with your team to practice what to do when it happens.',
  course: {
    title: 'Security awareness basics',
    summary: 'Spot phishing, use strong passwords and multifactor sign-in, resist social engineering, handle data with care and report problems fast. Pass each check to earn the badge, and take it again each year.',
    level: 'intro',
    minutes: 50,
    completion: { passMark: 80 },
    badge: { name: 'Security awareness', color: '#0f7b6c', criteria: 'Finished every lesson and passed each knowledge check. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2): each lesson's exhibit, the learner's answers, and its check
  script: securityScript(steps),
})
