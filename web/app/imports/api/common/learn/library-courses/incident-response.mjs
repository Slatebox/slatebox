// "Incident response for teams" (catalog C1, 2026-12-05): a Slatebox library course built from NIST SP 800-61 Rev. 3,
// "Incident Response Recommendations and Considerations for Cybersecurity Risk Management: A CSF 2.0 Community
// Profile" (April 2025). Five short lessons, a knowledge check after each, and a badge that lapses after 12 months.
// It is the solo prep for the ransomware tabletop (ransomware-tabletop.mjs), which a team runs together.
//
// Rights: a work of the US government, not subject to copyright in the United States (the publication's own
// Authority section says so), with NIST's worldwide grant for derivative works of its technical series. Every fact is
// our own paraphrase; no third-party figure, no logo. Attribution travels with the course (the script's sources
// chapter and credits, and the badge's basedOn).
//
// Every fact names the page it comes from and `check`, a phrase copied from that page (scripts/learn-course-sources.mjs
// looks for it again). Facts from the body of the publication cite the publication's PDF; the HTML landing and project
// pages carry the dates and the life cycle summary. Plain words, US spelling, "agent" not "AI".
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { incidentResponseScript } from './incident-response.script.mjs'
import { OTHER_QUESTIONS } from './incident-response.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

export const NIST_IR_PDF = 'https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-61r3.pdf'
export const NIST_IR_PAGE = 'https://csrc.nist.gov/pubs/sp/800/61/r3/final'
export const NIST_IR_PROJECT = 'https://csrc.nist.gov/projects/incident-response'
const PDF = NIST_IR_PDF
const PAGE = NIST_IR_PAGE
const PROJECT = NIST_IR_PROJECT

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('incidents', 'Event, adverse event, incident', [
    'Most things that happen on your systems are just events. Some are bad news. A few are incidents, and those start the response.',
    'Calling an incident early and clearly is what lets the whole team move at once.',
  ], [
    { id: 'inc-f1', text: 'An event is anything observable that involves your computing assets, such as a sign-in attempt, a software update being installed or an app answering a request.', source: PDF, check: 'an event is any observable occurrence that involves computing assets' },
    { id: 'inc-f2', text: 'Adverse events are events with a negative consequence, whatever the cause: a natural disaster, a power failure or an attack.', source: PDF, check: 'Adverse events are any events associated with a negative consequence regardless of cause' },
    { id: 'inc-f3', text: 'An incident actually or imminently puts at risk, without lawful authority, the integrity, confidentiality or availability of information or a system, or breaks (or threatens to break) laws, security policies or acceptable use policies.', source: PDF, check: 'actually or imminently jeopardizes, without lawful authority' },
    { id: 'inc-f4', text: 'NIST\'s examples of incidents include ransomware that stops people using their computers while copying files out, and phishing emails used to take over accounts for financial fraud.', source: PDF, check: 'Deploying ransomware to prevent the use of computer systems' },
    { id: 'inc-f5', text: 'More analysis is often needed before you can say whether adverse events mean an incident has happened.', source: PDF, check: 'Additional analysis is often needed to determine whether adverse cybersecurity events indicate' },
  ]),
  check('check-incidents', 'Check: event or incident', [
    // three bins with a meaning, not a pick: each thing that happens is placed where NIST puts it
    treeQuestion('Where does NIST put each thing that happens on your systems?', {
      root: 'What happens on your systems',
      parents: [
        { id: 'event', label: 'An ordinary event' },
        { id: 'adverse', label: 'An adverse event that is not an incident' },
        { id: 'incident', label: 'An incident' },
      ],
      cards: [
        { id: 'ransom', label: 'Ransomware locks the office computers', under: 'incident', factId: 'inc-f4' },
        { id: 'signin', label: 'Someone signs in to their own account', under: 'event', factId: 'inc-f1' },
        { id: 'power', label: 'A power failure takes the office offline', under: 'adverse', factId: 'inc-f2' },
        { id: 'fraud', label: 'A phishing email takes over an account used for fraud', under: 'incident', factId: 'inc-f4' },
        { id: 'update', label: 'A software update is installed', under: 'event', factId: 'inc-f1' },
      ],
      explain: 'Sign-ins and updates are ordinary events. A power failure is adverse, but nothing acts without lawful authority, so on its own it is not an incident. Ransomware and account takeover for fraud are NIST\'s own examples of incidents.', factId: 'inc-f4',
    }),
    { type: 'truefalse', prompt: 'Whether an adverse event is an incident is always obvious at once.', answer: false, explain: 'More analysis is often needed to tell whether adverse events mean an incident has happened.', factId: 'inc-f5' },
    { type: 'single', prompt: 'Which of these puts the confidentiality, integrity or availability of a system at risk without lawful authority?', choices: ['An attacker copying customer files', 'A planned software update', 'A user reading their own email', 'A scheduled backup'], answer: 'An attacker copying customer files', explain: 'An incident jeopardizes confidentiality, integrity or availability without lawful authority.', factId: 'inc-f3' },
  ]),
  lesson('life-cycle', 'Six functions, one life cycle', [
    'NIST now maps incident response onto the six functions of its Cybersecurity Framework 2.0: Govern, Identify, Protect, Detect, Respond and Recover.',
    'Preparation is not a phase you finish. Lessons from every function feed back into all of them.',
  ], [
    { id: 'life-f1', text: 'The six functions: Govern sets strategy, expectations and policy; Identify understands current risks; Protect uses safeguards; Detect finds and analyzes possible attacks; Respond acts on a detected incident; Recover restores what was affected.', source: PDF, check: 'Detect (DE): Possible cybersecurity attacks and compromises are found and analyzed' },
    { id: 'life-f2', text: 'Govern, Identify and Protect are preparation: broader risk management that supports incident response but is not part of the response itself. Detect, Respond and Recover are the incident response.', source: PROJECT, check: 'preparation activities of Govern, Identify, and Protect are not part of the incident response itself' },
    { id: 'life-f3', text: 'Lessons learned in every function feed into Improvement, a category of Identify, and are used to inform all of the functions.', source: PROJECT, check: 'Lessons learned from performing all activities in all Functions are fed into Improvement' },
    { id: 'life-f4', text: 'When the previous guide was written, incidents were relatively rare and response and recovery usually took a day or two.', source: PDF, check: 'incident response and recovery was usually completed within a day or two' },
    { id: 'life-f5', text: 'Today incidents happen often and do more damage, and recovering from them often takes weeks or months.', source: PDF, check: 'Recovering from them often takes weeks or months' },
    { id: 'life-f6', text: 'Lessons learned during a response should often be shared as soon as they are found, not held until recovery ends.', source: PDF, check: 'should often be shared as soon as they are identified' },
    { id: 'life-f7', text: 'Revision 3 replaces Revision 2 of the guide, published in August 2012.', source: PDF, check: 'Supersedes NIST SP 800-61r2 (August 2012)' },
    { id: 'life-f8', text: 'The definition of an incident the guide uses comes from the Federal Information Security Modernization Act of 2014.', source: PDF, check: 'Federal Information Security Modernization Act (FISMA) of 2014' },
    { id: 'life-f10', text: 'All six functions have vital roles in incident response: Govern, Identify and Protect help prevent and prepare, and Detect, Respond and Recover discover, manage, contain and recover from incidents.', source: PDF, check: 'All six Functions have vital roles in incident response' },
    { id: 'life-f9', text: 'The draft of Revision 3 was released on April 3, 2024, and the final version on April 3, 2025.', source: PAGE, check: '04/03/25: SP 800-61 Rev. 3 (Final)' },
  ]),
  check('check-life-cycle', 'Check: the life cycle', [
    // a real family tree, not two columns: each function hangs under the level it belongs to
    treeQuestion('Where does each function sit in the life cycle?', {
      root: 'Incident response life cycle (CSF 2.0)',
      parents: [
        { id: 'prepare', label: 'Preparation (supports the response)' },
        { id: 'respond-level', label: 'Incident response itself' },
      ],
      cards: [
        { id: 'detect', label: 'Detect', under: 'respond-level', factId: 'life-f2' },
        { id: 'govern', label: 'Govern', under: 'prepare', factId: 'life-f2' },
        { id: 'recover', label: 'Recover', under: 'respond-level', factId: 'life-f2' },
        { id: 'identify', label: 'Identify', under: 'prepare', factId: 'life-f2' },
        { id: 'respond', label: 'Respond', under: 'respond-level', factId: 'life-f2' },
        { id: 'protect', label: 'Protect', under: 'prepare', factId: 'life-f2' },
      ],
      explain: 'Govern, Identify and Protect are preparation; Detect, Respond and Recover are the incident response itself.', factId: 'life-f2',
    }),
    // a number to commit to, not four options
    estimateQuestion('How many CSF 2.0 functions does NIST say have a vital role in incident response?', {
      range: [1, 12], unit: 'number', format: 'plain', answer: 6, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'All six have vital roles: Govern, Identify and Protect prepare; Detect, Respond and Recover handle the incident.', factId: 'life-f10',
    }),
    { type: 'truefalse', prompt: 'Lessons learned should wait until recovery is over.', answer: false, explain: 'They should often be shared as soon as they are found.', factId: 'life-f6' },
  ]),
  lesson('roles', 'Who does what', [
    'Incident response is not one team\'s job any more. Leaders, engineers, legal, communications, HR and the owners of each system all have a part.',
    'Name an incident lead for each incident, and agree in advance what your providers may do for you.',
  ], [
    { id: 'roles-f1', text: 'Leadership oversees incident response, funds it, and may have the authority to decide on high-impact actions such as shutting down or rebuilding critical services.', source: PDF, check: 'may have decision-making authority on high-impact response actions' },
    { id: 'roles-f2', text: 'Incident handlers verify that an incident happened, collect and analyze evidence, prioritize, limit damage, find root causes and restore operations. They may be on staff, on contract (such as a managed security services provider) or available when needed (such as a law enforcement agency).', source: PDF, check: 'Incident handlers verify that an incident has occurred' },
    { id: 'roles-f3', text: 'Legal experts can review incident response plans, policies and procedures for compliance with laws, including privacy, and advise when an incident may have legal consequences.', source: PDF, check: 'Legal experts can review incident response plans, policies, and procedures' },
    { id: 'roles-f4', text: 'The media sometimes learns of an incident from other sources before you announce it. A media engagement strategy prepared in advance helps a great deal.', source: PDF, check: 'Having a media engagement strategy in place can greatly aid' },
    { id: 'roles-f5', text: 'Asset owners (system, data and business process owners) know what to restore first and need to hear how the response is going.', source: PDF, check: 'may have valuable insights on response and recovery priorities' },
    { id: 'roles-f6', text: 'NIST suggests considering an incident lead for each incident.', source: PDF, check: 'Consider designating an incident lead for each incident' },
    { id: 'roles-f7', text: 'Cloud and internet service providers may take part in some responses. It is a shared responsibility model, so what each side does should be clear in the contract.', source: PDF, check: 'This is a shared responsibility model' },
  ]),
  check('check-roles', 'Check: who does what', [
    treeQuestion('Who takes part, and where does each one sit?', {
      root: 'People in an incident response',
      parents: [
        { id: 'inside', label: 'Inside your organization' },
        { id: 'outside', label: 'Outside parties' },
      ],
      cards: [
        { id: 'mssp', label: 'A managed security services provider', under: 'outside', factId: 'roles-f2' },
        { id: 'legal', label: 'Your in-house legal team', under: 'inside', factId: 'roles-f3' },
        { id: 'csp', label: 'Your cloud service provider', under: 'outside', factId: 'roles-f7' },
        { id: 'owners', label: 'The owners of the affected systems', under: 'inside', factId: 'roles-f5' },
        { id: 'police', label: 'A law enforcement agency', under: 'outside', factId: 'roles-f2' },
        { id: 'leaders', label: 'Your leadership team', under: 'inside', factId: 'roles-f1' },
      ],
      explain: 'Handlers can be on staff, on contract or available when needed; providers share responsibility under contract.', factId: 'roles-f2',
    }),
    { type: 'single', prompt: 'Who may have the authority to decide to shut down a critical service?', choices: ['Leadership', 'Whoever saw the alert first', 'Any user who notices a problem', 'The newest hire on call'], answer: 'Leadership', explain: 'Leadership may have decision-making authority on high-impact actions like shutting down or rebuilding critical services.', factId: 'roles-f1' },
    { type: 'truefalse', prompt: 'Every incident handler has to be on your own staff.', answer: false, explain: 'Handlers may be on staff, on contract or available when needed.', factId: 'roles-f2' },
  ]),
  lesson('respond', 'Respond: triage, contain, tell', [
    'Once an incident is declared, check it, size it and put it in line by risk, not by arrival. Then stop it spreading before you clean it out.',
    'Tell the right people at the right time: some of that is required by law, and the rules change often.',
  ], [
    { id: 'resp-f1', text: 'An incident is declared when adverse events meet the incident criteria you defined in advance.', source: PDF, check: 'Incidents are declared when adverse events meet the defined incident criteria' },
    { id: 'resp-f2', text: 'After an incident is declared, triage starts with a quick review of the new report to validate it, then an estimate of how severe and how urgent the incident is, so it can be put in line by risk.', source: PDF, check: 'Perform a preliminary review of a new incident report' },
    { id: 'resp-f3', text: 'Because resources are limited, incidents should not be handled first come, first served. Prioritize by scope, likely impact, time pressure and the people available.', source: PDF, check: 'Because of resource limitations, incidents should not be handled' },
    { id: 'resp-f4', text: 'Containment keeps an incident from spreading, prevents more damage and keeps the response from being overwhelmed. Most incidents need some containment.', source: PDF, check: 'Containment refers to preventing the expansion of an incident' },
    { id: 'resp-f5', text: 'After containment, eradication removes the attacker\'s foothold: deleting malware, disabling breached accounts and fixing every exploited weakness.', source: PDF, check: 'After containment, eradication may be necessary' },
    { id: 'resp-f6', text: 'Every response strategy has trade-offs: watching an attacker to learn more can be at odds with getting back to normal quickly.', source: PDF, check: 'Every response strategy decision has trade-offs' },
    { id: 'resp-f7', text: 'Incident communication falls into four kinds: coordination among the people responding, notification of those affected, public communication such as answering the media, and voluntary information sharing about threats.', source: PDF, check: 'tend to fall into four categories' },
    { id: 'resp-f8', text: 'Notifications must follow the laws for your sectors and locations. Incident notification is an evolving topic, with new laws and regulations arriving often.', source: PDF, check: 'Incident notification is an evolving topic' },
    { id: 'resp-f9', text: 'Law enforcement and regulators are notified based on the criteria in your incident response plan and with management approval.', source: PDF, check: 'Notify law enforcement agencies and regulatory bodies' },
  ]),
  check('check-respond', 'Check: respond', [
    // a flow, not one pick: each step feeds the next, and arrival order is the decoy NIST warns against
    slotQuestion('How does the response go, step by step?', {
      slots: [
        { id: 'declare', label: 'First', caption: 'Declare it: the events meet your incident criteria.' },
        { id: 'triage', label: 'Then', caption: 'Triage it: validate the report, then prioritize by severity, impact and urgency.' },
        { id: 'contain', label: 'Next', caption: 'Contain it so it stops spreading.' },
        { id: 'eradicate', label: 'Finally', caption: 'Eradicate: remove malware, disable breached accounts, fix weaknesses.' },
      ],
      pieces: [
        { id: 'p-declare', label: 'Declare the incident', slot: 'declare', factId: 'resp-f1' },
        { id: 'p-triage', label: 'Triage and prioritize by risk', slot: 'triage', factId: 'resp-f3' },
        { id: 'p-contain', label: 'Contain it', slot: 'contain', factId: 'resp-f4' },
        { id: 'p-eradicate', label: 'Eradicate it', slot: 'eradicate', factId: 'resp-f5' },
      ],
      decoys: ['Work on incidents in the order they arrived'],
      explain: 'Declare, triage and prioritize by risk, contain, then eradicate. Never first come, first served.', factId: 'resp-f3', factIds: ['resp-f2'],
    }),
    treeQuestion('What kind of incident communication is each message?', {
      root: 'Incident communication',
      parents: [
        { id: 'coordination', label: 'Coordination' },
        { id: 'notification', label: 'Notification' },
        { id: 'public', label: 'Public communication' },
        { id: 'sharing', label: 'Information sharing' },
      ],
      cards: [
        { id: 'media', label: 'Answering a reporter\'s questions', under: 'public', factId: 'resp-f7' },
        { id: 'customers', label: 'Formally telling affected customers about a breach', under: 'notification', factId: 'resp-f7' },
        { id: 'isac', label: 'Sharing the attacker\'s techniques with an industry group', under: 'sharing', factId: 'resp-f7' },
        { id: 'plan', label: 'Updating your provider on who is doing what in the response', under: 'coordination', factId: 'resp-f7' },
      ],
      explain: 'Coordination among responders, notification of those affected, public communication, and voluntary information sharing.', factId: 'resp-f7',
    }),
    { type: 'single', prompt: 'When are law enforcement and regulators notified?', choices: ['Based on your plan\'s criteria, with management approval', 'As soon as any adverse event is seen', 'Only after recovery is complete', 'Only once the media has the story'], answer: 'Based on your plan\'s criteria, with management approval', explain: 'Notify them based on the criteria in the incident response plan and with management approval.', factId: 'resp-f9' },
  ]),
  lesson('recover', 'Recover, then improve', [
    'Recovery is more than restoring a backup: check what you restore from, restore in the right order, and check again before going live.',
    'Close with an after-action report, and practice: exercises are how the next response goes better.',
  ], [
    { id: 'rec-f1', text: 'Recovery includes restoring systems from clean backups, rebuilding systems, replacing compromised files, installing patches, changing passwords and tightening security controls.', source: PDF, check: 'Recovery operations include restoring systems from clean backups' },
    { id: 'rec-f2', text: 'Check backups and other restoration assets for signs of compromise, file corruption and other integrity problems before you use them.', source: PDF, check: 'Check restoration assets for indicators of compromise' },
    { id: 'rec-f3', text: 'Restore essential services in the appropriate order, and confirm with the system owners that they are back to normal.', source: PDF, check: 'Validate that essential services are restored in the appropriate order' },
    { id: 'rec-f4', text: 'Check restored systems for signs of compromise, and fix the root causes, before they go back into production.', source: PDF, check: 'Check restored assets for indicators of compromise' },
    { id: 'rec-f5', text: 'Recovery ends with an after-action report: what happened, what was done to respond and recover, and the lessons learned.', source: PDF, check: 'Prepare an after-action report' },
    { id: 'rec-f6', text: 'Exercises and tests, such as simulations and tabletop discussions, help evaluate the program and prepare staff and outside partners for the next incident.', source: PDF, check: 'simulations, tabletop discussions, and other forms of exercises' },
    { id: 'rec-f7', text: 'A lessons-learned meeting as recovery winds down is a chance to review what happened, what was done and how well it worked, hearing from everyone involved.', source: PDF, check: 'This provides an opportunity to review what happened' },
  ]),
  check('check-recover', 'Check: recover and improve', [
    slotQuestion('How does the recovery go, step by step?', {
      slots: [
        { id: 'verify-backup', label: 'First', caption: 'Check the backups for compromise and corruption.' },
        { id: 'restore', label: 'Then', caption: 'Restore essential services in the right order.' },
        { id: 'verify-restored', label: 'Next', caption: 'Check restored systems before they go back into production.' },
        { id: 'report', label: 'Finally', caption: 'Write the after-action report and its lessons.' },
      ],
      pieces: [
        { id: 'p-verify-backup', label: 'Check the backups', slot: 'verify-backup', factId: 'rec-f2' },
        { id: 'p-restore', label: 'Restore in order', slot: 'restore', factId: 'rec-f3' },
        { id: 'p-verify-restored', label: 'Check what you restored', slot: 'verify-restored', factId: 'rec-f4' },
        { id: 'p-report', label: 'Write the after-action report', slot: 'report', factId: 'rec-f5' },
      ],
      decoys: ['Restore the newest backup without checking it'],
      explain: 'Check what you restore from, restore in order, check again before going live, then write it up.', factId: 'rec-f2',
    }),
    { type: 'truefalse', prompt: 'A tabletop discussion is one of the exercises NIST says can prepare staff for the next incident.', answer: true, explain: 'Simulations, tabletop discussions and other exercises help prepare staff and partners.', factId: 'rec-f6' },
    { type: 'single', prompt: 'What does the after-action report record?', choices: ['The incident, the actions taken and the lessons learned', 'Only who was to blame', 'Only the cost', 'Only the list of systems restored'], answer: 'The incident, the actions taken and the lessons learned', explain: 'It documents the incident, the response and recovery actions, and lessons learned.', factId: 'rec-f5' },
  ]),
]

export { NIST_IR_CITATION } from './incident-response.script.mjs'

export const INCIDENT_RESPONSE = Object.freeze({
  slug: 'incident-response',
  title: 'Incident response for teams',
  summary: 'A course: what counts as an incident, the CSF 2.0 life cycle, who does what, how to respond and recover, with checks and a yearly badge.',
  description: 'Five short lessons with a knowledge check after each, adapted from NIST SP 800-61 Revision 3 (April 2025), with every fact linked to its source. Learn what counts as an incident, how incident response maps onto the six functions of the NIST Cybersecurity Framework 2.0, who does what, how to respond, and how to recover and improve. Pass each check to earn a certificate of completion; it lapses after 12 months, so the course is taken again each year. Then run the Ransomware tabletop with your team to rehearse it together.\n\nRelevant to the yearly incident response training and rehearsal records that SOC 2, ISO 27001, HIPAA and PCI Data Security Standard audits ask about. A training record, not a compliance guarantee. Slatebox is not affiliated with or endorsed by NIST.',
  course: {
    title: 'Incident response for teams',
    summary: 'What counts as an incident, the six-function life cycle, who does what, how to respond and how to recover and improve. Pass each check to earn the certificate of completion, and take it again each year.',
    level: 'intro',
    minutes: 25,
    completion: { passMark: 80 },
    badge: { name: 'Incident response for teams', color: '#c2410c', criteria: 'Finished every lesson and passed each knowledge check at 80%. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: incidentResponseScript(steps),
})
