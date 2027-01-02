// "Threat modeling as a team" (catalog G1, 2026-12-05): a library course a team runs together on one slate. Five short
// briefings each person takes alone (what threat modeling is and its four questions; the five values; the four
// principles; the patterns that help and the anti-patterns that hurt; making it a team habit), a check after each part,
// then the live session: the team draws what it is working on, everyone writes what can go wrong in a private round,
// the threats are revealed and grouped, and up to three become actions with a mitigation and an owner. Closing the
// session credits each person who joined and took part (the group exercise of Learn U5b: server/learn/sessions.mjs).
// An optional retro asks the fourth question: did we do a good enough job?
//
// Rights (catalog plan 2026-12-05, G1; licenses read on the pages 2026-12-05): the Threat Modeling Manifesto
// (https://www.threatmodelingmanifesto.org/) and Threat Modeling Capabilities
// (https://www.threatmodelingmanifesto.org/capabilities/), by the Threat Modeling Manifesto and Threat Modeling Capabilities working groups, both
// "licensed under a Creative Commons Attribution 4.0 International License" as each page says. The full author lists
// are copied from the pages into the credits. No trademark limits are stated; we still never imply endorsement and
// never say "certified threat modeler". OWASP's threat modeling pages were read too: their footer puts the content under
// CC BY-SA 4.0, and share-alike may not go into a CC BY course (plan 6.1), so nothing here comes from them. No logos, no
// poster art. The live session's feature is the team's own: no invented system or company.
//
// Every fact names the page it comes from and `check`, a phrase copied from that page. Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { threatScript, MANIFESTO, CAPABILITIES } from './threat-modeling-as-a-team.script.mjs'
import { OTHER_QUESTIONS } from './threat-modeling-as-a-team.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('what-it-is', 'Four questions', [
    'Threat modeling is a team looking at a picture of a system and asking what could go wrong, before an attacker or an accident asks for you.',
    'It comes down to four questions anyone can ask, about any feature, at any stage: that is why it belongs to the whole team, not one expert.',
  ], [
    { id: 'tm-f1', text: 'Threat modeling is analyzing representations of a system to highlight concerns about security and privacy characteristics.', source: MANIFESTO, check: 'Threat modeling is analyzing representations of a system to highlight concerns about security and privacy characteristics' },
    { id: 'tm-f2', text: 'At the highest level it asks four key questions: What are we working on? What can go wrong? What are we going to do about it? Did we do a good enough job?', source: MANIFESTO, check: 'What are we going to do about it?' },
    { id: 'tm-f3', text: 'It helps you recognize what can go wrong in a system and pinpoint design and implementation issues that need mitigation, early or throughout the system\'s life.', source: MANIFESTO, check: 'pinpoint design and implementation issues that require mitigation' },
    { id: 'tm-f4', text: 'Its output, known as threats, informs decisions in later design, development, testing and post-deployment.', source: MANIFESTO, check: 'informs decisions that you might make in subsequent design, development, testing, and post-deployment phases' },
    { id: 'tm-f5', text: 'Who should threat model? You. Everyone. Anyone who is concerned about the privacy, safety and security of their system.', source: MANIFESTO, check: 'Anyone who is concerned about the privacy, safety, and security of their system' },
    { id: 'tm-f6', text: 'The Manifesto contains ideas, but is not a how-to, and is methodology-agnostic.', source: MANIFESTO, check: 'is not a how-to, and is methodology-agnostic' },
    { id: 'tm-f7', text: 'Its principles include patterns that are highly recommended and anti-patterns that should be avoided.', source: MANIFESTO, check: 'anti-patterns that should be avoided' },
  ]),
  check('check-what-it-is', 'Check: four questions', [
    { type: 'match', prompt: 'What does the Manifesto mean by each word?', targets: ['Analyzing representations of a system', 'What threat modeling produces', 'A habit to avoid'], pairs: [{ item: 'Threat modeling', target: 'Analyzing representations of a system', factId: 'tm-f1' }, { item: 'Threats', target: 'What threat modeling produces', factId: 'tm-f4' }, { item: 'Anti-pattern', target: 'A habit to avoid', factId: 'tm-f7' }], explain: 'Threat modeling analyzes representations of a system; its output is known as threats; anti-patterns should be avoided.', factId: 'tm-f1' },
    // the four questions are asked in this order: each answer is what the next one works on
    slotQuestion('In what order does a team ask the four questions?', {
      slots: [
        { id: 'q1', label: 'First', caption: 'What are we working on?' },
        { id: 'q2', label: 'Then', caption: 'What can go wrong?' },
        { id: 'q3', label: 'Next', caption: 'What are we going to do about it?' },
        { id: 'q4', label: 'Finally', caption: 'Did we do a good enough job?' },
      ],
      pieces: [
        { id: 'p-q1', label: 'What are we working on?', slot: 'q1', factId: 'tm-f2' },
        { id: 'p-q2', label: 'What can go wrong?', slot: 'q2', factId: 'tm-f2' },
        { id: 'p-q3', label: 'What will we do about it?', slot: 'q3', factId: 'tm-f2' },
        { id: 'p-q4', label: 'Did we do a good enough job?', slot: 'q4', factId: 'tm-f2' },
      ],
      decoys: ['Whose fault is it?'],
      explain: 'What are we working on, what can go wrong, what are we going to do about it, and did we do a good enough job.', factId: 'tm-f2',
    }),
    { type: 'truefalse', prompt: 'The Manifesto is a step-by-step how-to for one method.', answer: false, explain: 'It contains ideas, is not a how-to, and is methodology-agnostic.', factId: 'tm-f6' },
  ]),
  lesson('values', 'Five values', [
    'Each value is a trade: both sides matter, but when they pull apart, the left side wins.',
    'Read them as a team\'s promises: fix design issues rather than tick boxes, put people before tools, do it rather than talk about it, keep coming back.',
  ], [
    { id: 'val-f1', text: 'A culture of finding and fixing design issues over checkbox compliance.', source: MANIFESTO, check: 'A culture of finding and fixing design issues over checkbox compliance' },
    { id: 'val-f2', text: 'People and collaboration over processes, methodologies and tools.', source: MANIFESTO, check: 'People and collaboration over processes, methodologies, and tools' },
    { id: 'val-f3', text: 'A journey of understanding over a security or privacy snapshot.', source: MANIFESTO, check: 'A journey of understanding over a security or privacy snapshot' },
    { id: 'val-f4', text: 'Doing threat modeling over talking about it.', source: MANIFESTO, check: 'Doing threat modeling over talking about it' },
    { id: 'val-f5', text: 'Continuous refinement over a single delivery.', source: MANIFESTO, check: 'Continuous refinement over a single delivery' },
    { id: 'val-f6', text: 'In each of the five pairs the first item is valued more, though the second still has value.', source: MANIFESTO, check: 'while there is value in the items on the right, we value the items on the left more' },
  ]),
  lesson('principles', 'Four principles', [
    'Start early and come back often: a threat model follows the design as it changes, one manageable piece at a time.',
    'The talking is the point. The document records what the team came to understand, so it can be measured and shared.',
  ], [
    { id: 'pri-f1', text: 'The best use of threat modeling is to improve the security and privacy of a system through early and frequent analysis.', source: MANIFESTO, check: 'through early and frequent analysis' },
    { id: 'pri-f2', text: 'Threat modeling must align with an organization\'s development practices and follow design changes in iterations, each scoped to a manageable portion of the system.', source: MANIFESTO, check: 'follow design changes in iterations that are each scoped to manageable portions of the system' },
    { id: 'pri-f3', text: 'The outcomes of threat modeling are meaningful when they are of value to stakeholders.', source: MANIFESTO, check: 'The outcomes of threat modeling are meaningful when they are of value to stakeholders' },
    { id: 'pri-f4', text: 'Dialog is key to establishing common understandings; documents record those understandings and enable measurement.', source: MANIFESTO, check: 'Dialog is key to establishing the common understandings that lead to value' },
  ]),
  check('check-values-principles', 'Check: values and principles', [
    { type: 'match', prompt: 'What does the Manifesto value each value over?', targets: ['Checkbox compliance', 'Processes, methodologies and tools', 'Talking about it'], pairs: [{ item: 'Finding and fixing design issues', target: 'Checkbox compliance', factId: 'val-f1' }, { item: 'People and collaboration', target: 'Processes, methodologies and tools', factId: 'val-f2' }, { item: 'Doing threat modeling', target: 'Talking about it', factId: 'val-f4' }], explain: 'Finding and fixing design issues over checkbox compliance, people and collaboration over processes and tools, doing it over talking about it.', factId: 'val-f2' },
    { type: 'single', prompt: 'In a threat modeling session, what records the understanding the team reached by talking?', choices: ['Documents', 'Nobody\'s memory in particular', 'The tool\'s default report', 'Nothing: the talk is enough'], answer: 'Documents', explain: 'Dialog establishes the common understanding; documents record it and enable measurement.', factId: 'pri-f4' },
    estimateQuestion('How many values does the Manifesto list?', {
      range: [0, 12], unit: 'number', format: 'plain', answer: 5, tolerance: { kind: 'abs', full: 0, half: 1 },
      // all five values are drawn in the room, so the count is of values the learner has read
      explain: 'Five values, each a trade: this over that.', factId: 'val-f6', factIds: ['val-f1', 'val-f2', 'val-f3', 'val-f4', 'val-f5'],
    }),
  ]),
  lesson('patterns', 'Patterns that help, anti-patterns that hurt', [
    'Five patterns make it work: a structured approach, room for creativity, a varied team, useful tools, and techniques proven in the field.',
    'Four anti-patterns stall it: one hero who does it all, admiring the problem instead of fixing it, staring at one part, and waiting for the one perfect diagram.',
  ], [
    { id: 'pat-f1', text: 'Systematic approach: achieve thoroughness and reproducibility by applying security and privacy knowledge in a structured manner.', source: MANIFESTO, check: 'Achieve thoroughness and reproducibility by applying security and privacy knowledge in a structured manner' },
    { id: 'pat-f2', text: 'Informed creativity: allow for creativity by including both craft and science.', source: MANIFESTO, check: 'Allow for creativity by including both craft and science' },
    { id: 'pat-f3', text: 'Varied viewpoints: assemble a diverse team with appropriate subject matter experts and cross-functional collaboration.', source: MANIFESTO, check: 'Assemble a diverse team with appropriate subject matter experts and cross-functional collaboration' },
    { id: 'pat-f4', text: 'Useful toolkit: support your approach with tools that increase productivity, enhance workflows, enable repeatability and provide measurability.', source: MANIFESTO, check: 'enable repeatability and provide measurability' },
    { id: 'pat-f5', text: 'Theory into practice: use field-tested techniques aligned to local needs.', source: MANIFESTO, check: 'Use successfully field-tested techniques aligned to local needs' },
    { id: 'anti-f1', text: 'Hero threat modeler: threat modeling does not depend on one\'s innate ability or unique mindset; everyone can and should do it.', source: MANIFESTO, check: 'everyone can and should do it' },
    { id: 'anti-f2', text: 'Admiration for the problem: go beyond just analyzing the problem; reach for practical and relevant solutions.', source: MANIFESTO, check: 'Go beyond just analyzing the problem; reach for practical and relevant solutions' },
    { id: 'anti-f3', text: 'Tendency to overfocus: do not lose sight of the big picture, as parts of a model may be interdependent.', source: MANIFESTO, check: 'Do not lose sight of the big picture' },
    { id: 'anti-f4', text: 'Perfect representation: it is better to create several representations, because there is no single ideal view and others may show different problems.', source: MANIFESTO, check: 'there is no single ideal view' },
  ]),
  check('check-patterns', 'Check: patterns and anti-patterns', [
    { type: 'match', prompt: 'What is the Manifesto\'s way out of each anti-pattern?', targets: ['Everyone can and should do it', 'Reach for practical solutions', 'Make more than one representation'], pairs: [{ item: 'Hero threat modeler', target: 'Everyone can and should do it', factId: 'anti-f1' }, { item: 'Admiration for the problem', target: 'Reach for practical solutions', factId: 'anti-f2' }, { item: 'Perfect representation', target: 'Make more than one representation', factId: 'anti-f4' }], explain: 'Nobody needs a special mindset, analysis must reach solutions, and no single view is ideal.', factId: 'anti-f1' },
    // values and anti-patterns really are two kinds of statement in the Manifesto (four cards, so the board reads at
    // 12.5 px or more at 1440)
    treeQuestion('Value or anti-pattern: where does the Manifesto put each statement?', {
      root: 'The Manifesto',
      parents: [
        { id: 'value', label: 'Values' },
        { id: 'anti', label: 'Anti-patterns' },
      ],
      cards: [
        { id: 'collab', label: 'People and collaboration over tools', under: 'value', factId: 'val-f2' },
        { id: 'refine', label: 'Continuous refinement over one delivery', under: 'value', factId: 'val-f5' },
        { id: 'hero', label: 'One expert does all of it', under: 'anti', factId: 'anti-f1' },
        { id: 'perfect', label: 'Wait for the one perfect diagram', under: 'anti', factId: 'anti-f4' },
      ],
      explain: 'The values are trades (this over that) a team holds to; the anti-patterns are what stalls a team.', factId: 'anti-f1',
    }),
    { type: 'truefalse', prompt: 'Assembling a varied team with the right experts is one of the patterns that help.', answer: true, explain: 'Varied viewpoints: assemble a diverse team with appropriate subject matter experts and cross-functional collaboration.', factId: 'pat-f3' },
  ]),
  lesson('team-habit', 'Make it a team habit', [
    'A habit, not an event: everyone owns it, nobody is blamed, and a change to the system means looking at its threats again.',
    'Version each threat model, agree in advance when the work is done, and aim for reasonable, not perfect.',
  ], [
    { id: 'cap-f1', text: 'All teams own and are accountable for doing threat modeling; it might include the team that builds the system or feature, with the help of a facilitator.', source: CAPABILITIES, check: 'All teams own and are accountable for doing threat modeling' },
    { id: 'cap-f2', text: 'A blame-free activity: everyone is actively participating and listening in a non-adversarial manner.', source: CAPABILITIES, check: 'Everyone is actively participating and listening in a non-adversarial manner' },
    { id: 'cap-f3', text: 'Threat modeling is iterative: changes to the system or its environment trigger analysis of previous threats and mitigations.', source: CAPABILITIES, check: 'changes to the system or its environment trigger analysis of previous threats and mitigations' },
    { id: 'cap-f4', text: 'Threat models are versioned to keep a historical record.', source: CAPABILITIES, check: 'Threat models are versioned to maintain a historical record' },
    { id: 'cap-f5', text: 'Criteria exist to show when threat modeling outputs have met their security and privacy objectives: a definition of done.', source: CAPABILITIES, check: 'Criteria exist to indicate when threat modeling outputs have met objectives for security and privacy' },
    { id: 'cap-f6', text: 'An organization should not aim for perfect security and privacy: "reasonable" is the goal.', source: CAPABILITIES, check: 'should not aim for perfection of security and privacy' },
    { id: 'cap-f7', text: 'Ideally, threat modeling happens at the beginning, where ideas take form, but it may happen at any time in a system\'s life.', source: CAPABILITIES, check: 'Ideally, threat modeling occurs at the beginning where ideas take form' },
    { id: 'cap-f9', text: 'The working group came together to write the Threat Modeling Manifesto in 2020.', source: CAPABILITIES, check: 'came together to create the Threat Modeling Manifesto in 2020' },
    { id: 'cap-f10', text: 'The Capabilities were written over most of 2023.', source: CAPABILITIES, check: 'The creation of the capabilities project took place over most of 2023' },
    { id: 'cap-f8', text: 'The Capabilities catalog groups its capabilities into seven process areas: strategy, education, creating threat models, acting on them, communications, measurement and program management.', source: CAPABILITIES, check: 'into the following seven process areas' },
  ]),
  check('check-team-habit', 'Check: a team habit', [
    { type: 'multi', prompt: 'Which belong in a team\'s threat modeling habit?', choices: ['Version each threat model', 'Look again when the system changes', 'Agree when the work counts as done', 'Wait until the model is perfect'], answer: ['Version each threat model', 'Look again when the system changes', 'Agree when the work counts as done'], explain: 'Threat models are versioned, changes trigger a new look at past threats, and a definition of done says when outputs meet their objectives. Reasonable, not perfect, is the goal.', factId: 'cap-f3' },
    estimateQuestion('Into how many process areas does the Capabilities catalog group its capabilities?', {
      range: [0, 15], unit: 'number', format: 'plain', answer: 7, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Seven: strategy, education, creating threat models, acting on them, communications, measurement and program management.', factId: 'cap-f8',
    }),
    { type: 'truefalse', prompt: 'A good threat modeling program aims for perfect security and privacy.', answer: false, explain: 'Not perfection: "reasonable" is the goal.', factId: 'cap-f6' },
  ]),
  {
    stepId: 'threat-round', kind: 'exercise', title: 'Live session: what can go wrong?', required: true,
    exercise: {
      template: 'private-round', mode: 'live', minPeople: 2,
      title: 'Live session: what can go wrong?',
      prompt: 'What are we working on: pick one feature and sketch its parts and data flows together on this slate. What can go wrong: each of you writes threats privately, then reveal them all and group the ones that match. What are we going to do about it: move up to three into Actions, each with a mitigation and an owner.',
      roles: [], injects: [],
    },
  },
  { stepId: 'good-enough', kind: 'exercise', title: 'Retro: did we do a good enough job?', required: false, exercise: { template: 'retro', mode: 'live', minPeople: 2, title: 'Retro: did we do a good enough job?', prompt: 'Went well: what to keep in how we threat model. To improve: what we missed or rushed. Actions: who follows up each mitigation, and when we look at this feature again.' } },
]

export const THREAT_MODELING_AS_A_TEAM = Object.freeze({
  slug: 'threat-modeling-as-a-team',
  title: 'Threat modeling as a team',
  summary: 'A team course: five short briefings with checks, then a live session where your team models a real feature. Each person who takes part is credited.',
  description: 'A live exercise for a team, on one shared slate. Five short briefings adapted from the Threat Modeling Manifesto and its Threat Modeling Capabilities (the four questions, the values, the principles, the patterns and anti-patterns, and making it a habit), each part with a short check. Then the session: everyone joins from a laptop or a phone, the team sketches one real feature, each person writes what can go wrong in a private round, the threats are revealed and grouped, and up to three become actions with a mitigation and an owner. Closing the session credits each person who joined and took part; a retro asks whether you did a good enough job. Pass the checks and take part in the session to earn a certificate of completion; take it again every 12 months.\n\nRelevant to the secure design and risk assessment records that SOC 2 and ISO 27001 audits ask about. A training record, not a compliance guarantee.\n\nAdapted from the Threat Modeling Manifesto (https://www.threatmodelingmanifesto.org/) and Threat Modeling Capabilities (https://www.threatmodelingmanifesto.org/capabilities/) by the Threat Modeling Manifesto working group, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); full author lists in the credits. Changes: summarized and restructured as an interactive Slatebox course with new visuals, checks and a live session. Slatebox is not affiliated with or endorsed by the agencies or organizations whose public materials this course adapts. Course text: CC BY 4.0.',
  course: {
    title: 'Threat modeling as a team',
    summary: 'Five briefings with checks, then a live session your team runs together on a real feature: the four questions, private threat writing, grouping, and actions with owners. Each person who takes part is credited.',
    level: 'core',
    minutes: 45,
    completion: { passMark: 80 },
    badge: { name: 'Threat modeling as a team', color: '#b45309', criteria: 'Passed each briefing check at 80% and took part in a live threat modeling session with a team: joined the session and added a threat or a vote. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: threatScript(steps),
})
