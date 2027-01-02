// "Ransomware tabletop" (catalog C2, 2026-12-05): a Slatebox library course a team runs together on one slate. Three
// short briefings from NIST SP 800-61 Rev. 3 (before, during and after a ransomware incident), a briefing check each
// person takes alone, then the live tabletop: everyone joins (a laptop or a phone, through the shared project; joining by QR code is not built yet), takes a role card, and works four
// injects the facilitator reveals one at a time, with private rounds and dot votes; closing it credits each person who
// took part (the group exercise of Learn U5b: server/learn/sessions.mjs). A retro after it records the lessons.
// Incident response for teams (incident-response.mjs) is the solo prep; two library decks are the pre-reads.
//
// Rights: NIST SP 800-61r3 is a work of the US government, not subject to copyright in the United States, with NIST's
// worldwide grant for derivative works. The plan also named the FTC's ransomware page; ftc.gov refused every fetch on
// 2026-12-05 (404 to automated clients), so nothing here rests on it: a fact we could not read is a fact we do not
// teach. The injects are our own invented scenario about a fictional team, never a real company.
//
// Every fact names the page it comes from and `check`, a phrase copied from that page. Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { NIST_IR_PDF } from './incident-response.mjs'
import { ransomwareScript } from './ransomware-tabletop.script.mjs'
import { RANSOMWARE_PRE_READS } from './pre-reads.mjs'
import { OTHER_QUESTIONS } from './ransomware-tabletop.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const PDF = NIST_IR_PDF

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

export { RANSOMWARE_PRE_READS }

const steps = [
  lesson('prepare', 'Before: a plan you have practiced', [
    'A tabletop is a rehearsal: the team talks through a realistic incident, step by step, before a real one forces it.',
    'Know who leads, what the playbook says and who may decide the big calls, then find the gaps while it is still cheap.',
  ], [
    { id: 'rw-f1', text: 'NIST\'s examples of incidents include ransomware that stops people using their computers and causes data breaches by copying files out.', source: PDF, check: 'Deploying ransomware to prevent the use of computer systems' },
    { id: 'rw-f2', text: 'Incident response exercises and tests, such as simulations and tabletop discussions, help evaluate the program and prepare staff and outside partners for the next incident.', source: PDF, check: 'Incident response exercises and tests may provide helpful information' },
    { id: 'rw-f3', text: 'Procedures can be tested or exercised from time to time to check they are accurate, and used to train new people.', source: PDF, check: 'Procedures can be tested or exercised periodically' },
    { id: 'rw-f4', text: 'Playbooks give people actionable steps to take in particular situations.', source: PDF, check: 'Playbooks provide actionable steps or tasks' },
    { id: 'rw-f5', text: 'NIST suggests considering an incident lead for each incident.', source: PDF, check: 'Consider designating an incident lead for each incident' },
    { id: 'rw-f19', text: 'Improvements are identified from security tests and exercises, including those done with suppliers and other outside parties.', source: PDF, check: 'Improvements are identified from security tests and exercises' },
    { id: 'rw-f20', text: 'Incident response plans are established, communicated, maintained and improved.', source: PDF, check: 'are established, communicated, maintained, and improved' },
  ]),
  check('check-prepare', 'Check: before', [
    // a flow, not one pick: an exercise is worth running because what it finds goes back into the plan
    slotQuestion('How does a tabletop make the plan better, step by step?', {
      slots: [
        { id: 'exercise', label: 'First', caption: 'Run an exercise, such as a tabletop discussion.' },
        { id: 'find', label: 'Then', caption: 'Identify improvements from what the exercise showed.' },
        { id: 'improve', label: 'Finally', caption: 'Maintain and improve the incident response plan.' },
      ],
      pieces: [
        { id: 'p-exercise', label: 'Run the tabletop', slot: 'exercise', factId: 'rw-f2' },
        { id: 'p-find', label: 'Find the improvements', slot: 'find', factId: 'rw-f19' },
        { id: 'p-improve', label: 'Improve the plan', slot: 'improve', factId: 'rw-f20' },
      ],
      decoys: ['File the notes away unread'],
      explain: 'Exercises identify improvements, and the incident response plan is maintained and improved with them.', factId: 'rw-f19',
    }),
    { type: 'truefalse', prompt: 'A tabletop discussion is one of the exercises NIST says prepare staff for the next incident.', answer: true, explain: 'Simulations, tabletop discussions and other exercises help prepare staff and partners.', factId: 'rw-f2' },
    { type: 'single', prompt: 'What does a playbook give people?', choices: ['Actionable steps for a particular situation', 'The organization\'s overall risk strategy', 'A record of past incidents', 'The legal duty to notify'], answer: 'Actionable steps for a particular situation', explain: 'Playbooks provide actionable steps or tasks for people to perform in various scenarios.', factId: 'rw-f4' },
  ]),
  lesson('during', 'During: contain, clean out, tell', [
    'During is the Respond function: contain the infected computer, clean it out and tell people. Ransomware is an incident type with its own criteria, so decide in advance how you contain an infected computer and for how long.',
    'While you work, keep the right people informed: affected parties as the law and contracts require, and leadership regularly.',
  ], [
    { id: 'rw-f6', text: 'Incidents are categorized by type, such as a data breach, ransomware, account takeover or denial of service.', source: PDF, check: 'categorize them by incident type' },
    { id: 'rw-f7', text: 'Choosing containment is easier and faster with criteria in place, which can depend on the incident type, such as a ransomware infection on one person\'s computer.', source: PDF, check: 'a user endpoint ransomware infection' },
    { id: 'rw-f8', text: 'Containment can be automatic, such as moving a compromised computer onto an isolated network to be cleaned.', source: PDF, check: 'transferring a compromised endpoint to an isolated remediation network' },
    { id: 'rw-f9', text: 'After containment, eradication (cleaning it out) removes the attacker\'s foothold, such as deleting malware and disabling breached user accounts.', source: PDF, check: 'disabling breached user accounts' },
    { id: 'rw-f10', text: 'Once an incident is analyzed and prioritized, the response team coordinates with the right people inside and outside the organization so everyone plays their role.', source: PDF, check: 'When an incident is analyzed and prioritized, the incident response team should coordinate' },
    { id: 'rw-f11', text: 'Affected third parties are notified of data breaches and other incidents as regulations, laws and contracts require.', source: PDF, check: 'Notify affected third parties of data breaches' },
    { id: 'rw-f12', text: 'Senior leadership gets regular updates on the status of major incidents.', source: PDF, check: 'Regularly update senior leadership on the status of major incidents' },
    { id: 'rw-f13', text: 'Incident communication falls into four kinds: coordination, notification, public communication and voluntary information sharing.', source: PDF, check: 'tend to fall into four categories' },
    { id: 'rw-f23', text: 'In NIST\'s CSF 2.0 profile, Respond is the function that acts on a detected incident: containing it, cleaning it out, coordinating, and notifying affected parties.', source: PDF, check: 'Respond (RS): Actions regarding a detected cybersecurity incident are taken' },
  ]),
  check('check-during', 'Check: during', [
    // the moves of this lesson, sorted by what they do (teach before you test, owner 2026-12-08: the Respond or
    // Recover sort below needs the recovery lesson first, so it is asked in the last check)
    treeQuestion('Which part of the response is each move?', {
      root: 'During a ransomware incident',
      parents: [
        { id: 'contain', label: 'Contain it' },
        { id: 'eradicate', label: 'Clean it out (eradicate)' },
        { id: 'tell', label: 'Tell people' },
      ],
      cards: [
        { id: 'isolate', label: 'Move the infected computer onto an isolated network', under: 'contain', factId: 'rw-f8' },
        { id: 'delete', label: 'Delete the malware', under: 'eradicate', factId: 'rw-f9' },
        { id: 'disable', label: 'Disable the breached user accounts', under: 'eradicate', factId: 'rw-f9' },
        { id: 'notify', label: 'Notify affected partners as the contract requires', under: 'tell', factId: 'rw-f11' },
      ],
      explain: 'Moving the computer onto an isolated network contains it; deleting malware and disabling breached accounts is eradication, which removes the attacker\'s foothold; partners are notified as the law and contracts require.', factId: 'rw-f9',
    }),
    estimateQuestion('How many kinds of incident communication does NIST name?', {
      range: [1, 10], unit: 'number', format: 'plain', answer: 4, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Four: coordination, notification, public communication and information sharing.', factId: 'rw-f13',
    }),
    { type: 'single', prompt: 'During a major incident, who gets regular status updates?', choices: ['Senior leadership', 'Nobody until it is over', 'Only the engineers fixing it', 'Only the customers affected'], answer: 'Senior leadership', explain: 'Regularly update senior leadership on the status of major incidents.', factId: 'rw-f12' },
  ]),
  lesson('after', 'After: restore, verify, learn', [
    'After is the Recover function: restore from clean backups, but check them first, and check what you restored before it goes live.',
    'Recovery takes longer than people expect. Public updates explain what you are doing to recover and to stop it happening again.',
  ], [
    { id: 'rw-f14', text: 'Recovery includes restoring systems from clean backups, rebuilding systems, replacing compromised files, patching, changing passwords and tightening controls.', source: PDF, check: 'Recovery operations include restoring systems from clean backups' },
    { id: 'rw-f15', text: 'Check backups and other restoration assets for signs of compromise, file corruption and other integrity problems before using them.', source: PDF, check: 'Check restoration assets for indicators of compromise' },
    { id: 'rw-f16', text: 'Today incidents happen often and do more damage, and recovering from them often takes weeks or months.', source: PDF, check: 'Recovering from them often takes weeks or months' },
    { id: 'rw-f17', text: 'Public updates on recovery explain the steps being taken to recover and to prevent it happening again.', source: PDF, check: 'Explain the steps being taken to recover from the incident' },
    { id: 'rw-f21', text: 'Restored systems are checked for signs of compromise, and the root causes fixed, before they go back into production.', source: PDF, check: 'Check restored assets for indicators of compromise' },
    { id: 'rw-f22', text: 'When NIST\'s previous guide was written, incidents were relatively rare and response and recovery usually took a day or two.', source: PDF, check: 'incident response and recovery was usually completed within a day or two' },
    { id: 'rw-f18', text: 'A lessons-learned meeting as recovery winds down is a chance to review what happened, what was done and how well it worked.', source: PDF, check: 'recovery efforts are concluding, especially if the incident was major' },
    { id: 'rw-f24', text: 'Recover is the function that restores the assets and operations an incident affected: checking backups, restoring from them, and public updates on recovery.', source: PDF, check: 'Recover (RC): Assets and operations affected by a cybersecurity incident are restored' },
  ]),
  check('check-after', 'Check: after', [
    // asked here, after the recovery lesson: two of its moves are Recover (teach before you test, course-teach.mjs)
    treeQuestion('Which function does each ransomware move belong to?', {
      root: 'Ransomware response: Respond or Recover?',
      parents: [
        { id: 'respond', label: 'Respond' },
        { id: 'recover', label: 'Recover' },
      ],
      cards: [
        { id: 'isolate', label: 'Move the infected computer onto an isolated network', under: 'respond', factId: 'rw-f8' },
        { id: 'check-backups', label: 'Check the backups for corruption first', under: 'recover', factId: 'rw-f15' },
        { id: 'disable', label: 'Disable the breached user accounts', under: 'respond', factId: 'rw-f9' },
        { id: 'restore', label: 'Restore systems from clean backups', under: 'recover', factId: 'rw-f14' },
        { id: 'notify', label: 'Notify affected partners as the contract requires', under: 'respond', factId: 'rw-f11' },
      ],
      explain: 'Containment, eradication and notification are Respond; checking backups and restoring are Recover.', factId: 'rw-f14', factIds: ['rw-f23', 'rw-f24'],
    }),
    // every slot's order is NIST's: check before restoring, check before production, lessons as recovery concludes (public
    // updates go on throughout, so they are not a step in this line)
    slotQuestion('How does the recovery go, step by step?', {
      slots: [
        { id: 'verify-backup', label: 'First', caption: 'Check the backups for compromise and corruption.' },
        { id: 'restore', label: 'Then', caption: 'Restore from the clean backups.' },
        { id: 'verify-restored', label: 'Next', caption: 'Check restored systems before they go back into production.' },
        { id: 'learn', label: 'Finally', caption: 'Hold a lessons-learned meeting as recovery winds down.' },
      ],
      pieces: [
        { id: 'p-verify-backup', label: 'Check the backups', slot: 'verify-backup', factId: 'rw-f15' },
        { id: 'p-restore', label: 'Restore from clean backups', slot: 'restore', factId: 'rw-f14' },
        { id: 'p-verify-restored', label: 'Check what you restored', slot: 'verify-restored', factId: 'rw-f21' },
        { id: 'p-learn', label: 'Hold the lessons-learned meeting', slot: 'learn', factId: 'rw-f18' },
      ],
      decoys: ['Pay and hope the files come back'],
      explain: 'Check what you restore from, restore, check again before going live, then hold the lessons-learned meeting as recovery winds down.', factId: 'rw-f15',
    }),
    { type: 'truefalse', prompt: 'Today, recovering from an incident often takes weeks or months.', answer: true, explain: 'Recovering from today\'s incidents often takes weeks or months.', factId: 'rw-f16' },
    estimateQuestion('In NIST\'s previous guide, response and recovery usually took at most about how many days?', {
      range: [0, 30], unit: 'number', format: 'plain', answer: 2, tolerance: { kind: 'abs', full: 1, half: 3 },
      explain: 'A day or two then; weeks or months now.', factId: 'rw-f22',
    }),
  ]),
  {
    stepId: 'tabletop', kind: 'exercise', title: 'Tabletop: ransomware on a Monday morning', required: true,
    exercise: {
      template: 'incident-tabletop', mode: 'live', minPeople: 2,
      title: 'Tabletop: ransomware on a Monday morning',
      prompt: 'Take a role card. As each update arrives, add what your role would do in Detect, Contain, Communicate and Recover, then put your dots on the moves the team should make first.',
      roles: ['Incident lead', 'Communications', 'Legal', 'Engineering'],
      // an invented scenario about a fictional team: no real company, no real figures
      injects: [
        'Monday 7:40: people say files on the shared drive will not open, and their names end in an extension nobody recognizes.',
        'Monday 8:30: a note on the drive demands payment and says copied files will be published if the team does not pay.',
        'Monday 10:00: a customer emails to ask whether their data is safe, and says they heard about it from a friend.',
        'Monday 11:30: the newest backups turn out to be partly corrupted, so a full restore will take longer than planned.',
      ],
    },
  },
  { stepId: 'retro', kind: 'exercise', title: 'Retro: what we keep, change and fix', required: false, exercise: { template: 'retro', mode: 'live', minPeople: 2, title: 'Retro: what we keep, change and fix', prompt: 'Went well: what to keep. To improve: what to change, and the gaps you found. Actions: who fixes each, and by when. This is your record of lessons learned.' } },
]

export const RANSOMWARE_TABLETOP = Object.freeze({
  slug: 'ransomware-tabletop',
  title: 'Ransomware tabletop',
  summary: 'A team course: three short briefings, then a live ransomware tabletop on one slate with four injects, roles and votes. Each person who takes part is credited.',
  description: 'A live exercise for a team, on one shared slate. Three short briefings adapted from NIST SP 800-61 Revision 3 (before, during and after a ransomware incident), each with a short check, then the tabletop: everyone joins from a laptop or a phone, takes a role card, and works through four updates the facilitator reveals one at a time, adding private ideas and voting on what to do first. Closing the session credits each person who joined and took part, and a retro records the lessons learned. Pass the checks and take part in the tabletop to earn a certificate of completion; take it again every 12 months.\n\nBefore the session: the Incident response for teams course, and the decks "How a breach happens: the Lapsus$ story" and the Cybersecurity Framework 2.0 deck in the library.\n\nRelevant to the incident response rehearsal records that SOC 2, ISO 27001, HIPAA and PCI Data Security Standard audits ask about. A training record, not a compliance guarantee. Slatebox is not affiliated with or endorsed by NIST.',
  course: {
    title: 'Ransomware tabletop',
    summary: 'Three briefings with checks, then a live tabletop your team runs together: roles, four injects, private ideas and dot votes. Each person who takes part is credited.',
    level: 'core',
    minutes: 40,
    completion: { passMark: 80 },
    badge: { name: 'Ransomware tabletop', color: '#b91c1c', criteria: 'Passed each briefing check at 80% and took part in a live ransomware tabletop with a team: joined the session and added an idea or a vote. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: ransomwareScript(steps, RANSOMWARE_PRE_READS),
})
