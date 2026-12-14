import { namedKind, namedKinds } from './start-kind.mjs'

// The signed-out "Create slate" first run (/new with no hash): one question, eight jobs, a second
// one-click question for five of them, an own-words row, and Skip. Each answer names one plan: the
// board it opens (a business brief, a library preset or sample with its cards, typed steps or lanes),
// its title, the two lines of its "How this board works" note, three Ask Slatebox starters, and who
// Share invites. Pure data and reading: no engine import, so the page that asks loads nothing heavy.
// The server builds the board from the plan (server/first-slate-board.mjs) with no agent call.

export const FIRST_SLATE_VERSION = 1
export const FIRST_TEXT_LIMIT = 1200
export const STORAGE_KEY = 'slatebox.start'

/** The eight jobs, in the order the page shows them. `group` orders the library for this person. */
export const JOBS = Object.freeze([
  { id: 'ship', title: 'Ship something by a date', line: 'Tasks on real workdays, a launch line, slips push what’s waiting.', group: 'plan', label: 'shipping by a date' },
  { id: 'week', title: 'Run our week', line: 'A board where Doing holds 3 and nothing skips review.', group: 'track', label: 'running the week' },
  { id: 'deals', title: 'Track deals to a target', line: 'A pipeline with a live weighted forecast.', group: 'track', label: 'tracking deals' },
  { id: 'golive', title: 'Get a customer live', line: 'One plan for your steps and theirs, toward a go-live date.', group: 'plan', label: 'customer go-lives' },
  { id: 'feedback', title: 'Make sense of feedback', line: 'Customer quotes that re-rank as you sort them.', group: 'decide', label: 'customer feedback' },
  { id: 'lookback', title: 'Look back and improve', line: 'A retro, an incident review, or a 5 whys.', group: 'meetings', label: 'looking back and improving' },
  { id: 'money', title: 'Plan a budget or hires', line: 'A fixed total, or runway that moves as hires move.', group: 'plan', label: 'budgets and hiring' },
  { id: 'plan', title: 'Plan my week or term', line: 'Now, Next, Later, where Next holds 3.', group: 'plan', label: 'planning a week or term' },
])

const WHO = [{ id: 'team', label: 'My team' }, { id: 'me', label: 'Just me' }, { id: 'client', label: 'A client' }]
/** The second question, for the jobs that ask one. */
export const STEP_TWO = Object.freeze({
  ship: { question: 'Who’s it with?', chips: WHO },
  week: { question: 'Who’s it with?', chips: WHO },
  lookback: { question: 'Who’s it with?', chips: [{ id: 'team', label: 'My team, a sprint or project' }, { id: 'broke', label: 'Something broke' }, { id: 'me', label: 'Just me, a stubborn problem' }] },
  money: { question: 'Which one?', chips: [{ id: 'team', label: 'A team budget' }, { id: 'personal', label: 'A personal budget' }, { id: 'hires', label: 'Hires and runway' }] },
  plan: { question: 'Who’s it with?', chips: [{ id: 'school', label: 'School' }, { id: 'life', label: 'Work and life' }] },
})

export const jobOf = id => JOBS.find(job => job.id === id) ?? null
/**
 * A job tile's opening line when the start conversation is on (start.textTalk): the tile opens a slate with the job as its
 * first note and the agent asks its quick question before it builds. Only the job's title: plain words, no names the site
 * guess (server/common/site-guess.mjs) could take for a brand.
 */
export const jobOpening = id => jobOf(id)?.title ?? null
export const asksStepTwo = id => Object.hasOwn(STEP_TWO, id ?? '')
export const validWith = (job, value) => asksStepTwo(job) ? STEP_TWO[job].chips.some(chip => chip.id === value) : value === undefined || value === null
/**
 * A job card's answer: the job and, for a job that asks a second question, its first chip. The card opens its board at
 * once (no step two, no agent, nothing metered); the agent beside it asks the rest ("fit it to your team").
 */
export const cardAnswer = id => (jobOf(id) ? { job: id, with: asksStepTwo(id) ? STEP_TWO[id].chips[0].id : null } : null)
/** What the page says while it builds: "Building your launch plan…". */
export const buildingLine = title => 'Building your ' + String(title || 'board').toLowerCase() + '…'

// A starter is a whole message; `part` is what a person most likely replaces (selected when it fills
// the box). `kind` says how it is read: a change to the board ('edit'), a board brief ('brief'), a library
// add ('add') or typed steps ('steps').
const starter = (text, part, kind = 'edit') => {
  const from = part ? text.lastIndexOf(part) : -1
  return from < 0 ? { text, kind } : { text, kind, select: [from, from + part.length] }
}
const edit = (text, part) => starter(text, part, 'edit')
const add = text => starter(text, null, 'add')

const ADD_RETRO = add('Add a retro')
const ADD_NNL = add('Add a now next later board')
const ADD_GOLIVE = add('Add a customer go-live')
const ADD_TEAM = add('Add a team board')

// A launch plan's note: which task to drag, and what waits on it (first-slate-board.mjs writes it again
// from the new board when "Make it yours" rebuilds the board in place).
export const launchNote = (first, rest) => ['Drag ' + first + ' later and ' + rest + ' move with it.', 'The red line is launch day; nothing may cross it.']
// "Make it yours": each plan's own tasks, shorter, with the part a person swaps selected.
const ownPlan = (day, steps) => starter('Plan a launch for day ' + day + ': ' + steps, steps, 'brief')
const cards = (lane, ...labels) => labels.map(label => ({ lane, label }))
const weekNote = ['Doing holds 3. Cards move one column at a time; Won’t do is the bin.', 'Drag a card across, or ask Slatebox to move one.']

/**
 * Every answer's plan, by "job.with" (or the job alone). Dates count from next Monday, in workdays.
 * Launch days leave a few workdays of slack past the critical path, so a first slip still lands.
 */
const PLANS = {
  'ship.team': { title: 'Launch plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 25: Scope 2 days on Product, Design 4 days after Scope on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering, Launch copy 2 days on Marketing, Announce 1 day after QA on Marketing' },
    note: launchNote('Build', 'QA and Announce'),
    starters: [ownPlan(18, 'Design 4 days on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering'), edit('Make Build 8 days'), ADD_RETRO], share: 'team' },
  'ship.me': { title: 'My launch plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 18: Outline 2 days on Me, Draft 4 days after Outline on Me, Review 2 days after Draft on Reviewer, Polish 2 days after Review on Me, Publish 1 day after Polish on Me' },
    note: launchNote('Draft', 'Review, Polish and Publish'),
    starters: [ownPlan(18, 'Outline 2 days on Me, Draft 4 days after Outline on Me, Publish 1 day after Draft on Me'), edit('Make Draft 6 days'), ADD_NNL], share: null },
  'ship.client': { title: 'Client delivery plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 25: Kickoff 1 day on Us, Draft 5 days after Kickoff on Us, Client review 3 days after Draft on Client, Revisions 3 days after Client review on Us, Sign-off 1 day after Revisions on Client' },
    note: launchNote('Draft', 'Client review, Revisions and Sign-off'),
    starters: [ownPlan(20, 'Kickoff 1 day on Us, Draft 5 days after Kickoff on Us, Client review 3 days after Draft on Client, Sign-off 1 day after Client review on Client'), edit('Make Client review 5 days'), ADD_GOLIVE], share: 'client' },

  'week.team': { title: 'Our week', board: { kind: 'preset', preset: 'team-board',
    cards: [...cards('todo', 'Write the weekly update', 'Review open requests', 'Fix the top customer issue', 'Prep the demo'), ...cards('doing', 'Plan next sprint')] },
    note: weekNote, starters: [edit('Add a card called your first task to To do', 'your first task'), edit('Move Prep the demo to Doing'), ADD_RETRO], share: 'team' },
  'week.me': { title: 'My week', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']], capacity: { doing: 2 },
    cards: cards('todo', 'Inbox to zero', 'Finish the proposal', 'Book 1:1s', 'Plan next week') },
    note: ['Doing holds 2, so finish before you start.', 'Cards move one column at a time.'],
    starters: [edit('Add a card called your first task to To do', 'your first task'), edit('Move Plan next week to Doing'), ADD_NNL], share: null },
  'week.client': { title: 'Client work', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'Requested'], ['doing', 'In progress'], ['review', 'With client'], ['done', 'Done']],
    cards: cards('todo', 'Homepage copy', 'Logo files', 'Launch checklist') },
    note: ['In progress holds 3. Work moves one column at a time, so nothing skips the client.', 'Share it with your client so both sides see where things are.'],
    starters: [edit('Add a card called your first request to Requested', 'your first request'), edit('Move Launch checklist to In progress'), ADD_GOLIVE], share: 'client' },

  deals: { title: 'Pipeline', board: { kind: 'brief', brief: 'Make a sales pipeline with Clinic chain 40k, Regional bank 25k, Retail group 60k, Design studio 15k, target 250k' },
    note: ['These deals are examples. The forecast is each deal times its stage’s odds.', 'Proposal holds 3; deals move one stage at a time.'],
    starters: [starter('Make a sales pipeline with Clinic chain 40k, Regional bank 25k, Retail group 60k, target 250k', 'Clinic chain 40k, Regional bank 25k, Retail group 60k', 'brief'), edit('Move Regional bank to Qualified'), ADD_GOLIVE], share: null },

  golive: { title: 'Customer go-live', board: { kind: 'sample', sample: 'go-live' },
    note: ['Their steps and yours, on workdays.', 'Share it with your customer so both sides see the date.'],
    starters: [edit('Rename the board to our go-live with your customer', 'your customer'), edit('Make Security review 5 days'), ADD_RETRO], share: 'client' },

  feedback: { title: 'Customer feedback', board: { kind: 'sample', sample: 'sort-evidence',
    // Plain example customers in place of the sample's made-up company names (each still one customer).
    sources: { Acme: 'Clinic chain', Globex: 'Regional bank', Initech: 'Design studio', Umbrella: 'Retail group', Hooli: 'Law firm' } },
    note: ['Piles re-rank by how many customers said it.', 'These quotes are examples; paste yours.'],
    starters: [edit('Add a card called paste a customer quote to Onboarding', 'paste a customer quote'), edit('Move I don’t trust the numbers to Reporting'), add('Add a discovery tree')], share: null },

  'lookback.team': { title: 'Retro', board: { kind: 'preset', preset: 'retro',
    cards: [...cards('well', 'Shipped on time'), ...cards('change', 'Too many meetings'), ...cards('try', 'Pair on reviews')] },
    note: ['Each column holds 3, so pick what matters.', 'Present walks the team through it.'],
    starters: [edit('Add a card called what went well to Went well', 'what went well'), edit('Move Too many meetings to Try'), ADD_TEAM], share: 'team' },
  'lookback.broke': { title: 'Incident review', board: { kind: 'sample', sample: 'incident-review',
    relabel: { outage: 'What broke and when', certificate: 'What we saw first', rollback: 'Why it reached customers', 'rota-alerts': 'Add an alert for it', 'script-rollback': 'Make the fix stick' },
    reparent: { 'rota-alerts': 'certificate' }, remove: ['alert-inbox', 'status-page'] },
    note: ['Causes sit under the problem, and fixes under their causes.', 'Write what happened first; ask Slatebox to add a cause or a fix.'],
    starters: [edit('Add a cause called Missing alert', 'Missing alert'), edit('Rename the board to what broke, in a few words', 'what broke, in a few words'), ADD_TEAM], share: 'team' },
  'lookback.me': { title: 'Break it down', board: { kind: 'sample', sample: 'break-down',
    relabel: { problem: 'The stubborn problem', 'drop-off': 'Why does it happen?', 'price-rise': 'What makes it worse?', 'needs-engineer': 'And why is that?', guided: 'One small thing to try', survey: 'Ask someone who solved it' },
    remove: ['free-tier'] },
    note: ['Ask why, then why again, until you reach something you can change.', 'Put a fix under the cause it answers.'],
    starters: [edit('Add a cause called Not enough time', 'Not enough time'), edit('Rename the board to the problem, in a few words', 'the problem, in a few words'), ADD_NNL], share: null },

  'money.team': { title: 'Budget', board: { kind: 'brief', brief: 'Split a 1.2M budget across Product, Sales, Marketing and Operations; Product at least 400k' },
    note: ['The total stays fixed: give one team more and the rest give way.', 'Product can’t drop below 400k.'],
    starters: [starter('Split a 1.2M budget across Product, Sales and Marketing', '1.2M', 'brief'), edit('Move $50k from Sales to Marketing'), add('Add a hiring plan')], share: null },
  'money.personal': { title: 'My budget', board: { kind: 'brief', brief: 'Split a 60k budget across Rent, Savings, Travel and Everyday; Savings at least 10k' },
    note: ['The total stays fixed: give one line more and the rest give way.', 'Savings can’t drop below 10k.'],
    starters: [starter('Split a 60k budget across Rent, Savings and Everyday', '60k', 'brief'), edit('Move $5k from Travel to Savings'), ADD_NNL], share: null },
  'money.hires': { title: 'Hiring plan and runway', board: { kind: 'sample', sample: 'hiring-plan' },
    note: ['These numbers are examples. Move a hire and runway updates.', 'Rename a hire by typing on it, or ask Slatebox to change one.'],
    starters: [edit('Rename the board to our hiring plan', 'our hiring plan'), edit('Make Designer 4 weeks'), starter('Split a 1.2M budget across Engineering, Product and Sales', 'Engineering, Product and Sales', 'brief')], share: null },

  'plan.school': { title: 'This term', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Read chapters 4 and 5', 'Problem set 3'), ...cards('next', 'Essay outline', 'Lab report'), ...cards('later', 'Final review')] },
    note: ['Next holds 3, so the list stays honest.', 'Drag a card to Now when you start it.'],
    starters: [edit('Add a card called your next assignment to Now', 'your next assignment'), edit('Move Lab report to Now'), starter('Read chapter 5 → Make flash cards → Practice test', null, 'steps')], share: null },
  'plan.life': { title: 'This week', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Finish the application', 'Plan the trip'), ...cards('next', 'Call the bank'), ...cards('later', 'Gym 3 times')] },
    note: ['Next holds 3, so the list stays honest.', 'Drag a card to Now when you start it.'],
    starters: [edit('Add a card called your next task to Now', 'your next task'), edit('Move Call the bank to Now'), add('Add a break down a problem board')], share: null },

  skip: { title: 'This week', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review'], ['done', 'Done']],
    // Doing starts with 2: "Drag me to Doing" makes 3, and the next card dragged in is refused.
    cards: [...cards('todo', 'Write your first task here', 'Drag me to Doing'), ...cards('doing', 'Doing holds 3: try a 4th', 'Drop a note in to make a card')] },
    note: ['Doing holds 3. Cards move one column at a time.', 'Rename anything by typing on it, or ask Slatebox.'],
    starters: [edit('Add a card called your first task to To do', 'your first task'), edit('Move Drag me to Doing to Doing'), edit('Add a column called Blocked', 'Blocked')], share: null },

  // Reached from their own words only (resolveFirstText).
  roadmap: { title: 'Roadmap', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Finish the current release', 'Fix the top customer issue'), ...cards('next', 'Self-serve onboarding', 'Usage reporting'), ...cards('later', 'Integrations')] },
    note: ['Next holds 3, so the roadmap stays honest.', 'These items are examples: rename them, or ask Slatebox to add yours.'],
    starters: [edit('Add a card called your top priority to Now', 'your top priority'), edit('Move Usage reporting to Now'), ADD_TEAM], share: 'team' },
  onboard: { title: 'Onboarding checklist', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']],
    cards: cards('todo', 'Laptop and accounts ready', 'Meet the team', 'First small task', 'Week one check-in', 'Goals for the first month') },
    note: ['Doing holds 3. Drag each step across as it happens.', 'Add a step, or ask Slatebox to add one.'],
    starters: [edit('Add a card called a step of your own to To do', 'a step of your own'), edit('Move Meet the team to Doing'), ADD_RETRO], share: 'team' },
}

// The plans a one-click answer can open (the rest are reached from their own words).
const TEXT_ONLY = new Set(['roadmap', 'onboard'])
/** Every one-click plan's key, for the tests and the server's check. */
export const PLAN_KEYS = Object.freeze(Object.keys(PLANS).filter(key => !TEXT_ONLY.has(key)))
/** The plans their own words can open by keyword. */
export const TEXT_PLAN_KEYS = Object.freeze([...TEXT_ONLY])

const clone = value => JSON.parse(JSON.stringify(value))
const keyOf = (job, withId) => asksStepTwo(job) ? job + '.' + withId : job

/**
 * The plan for a one-click answer: `{ key, job, with, title, board, note, starters, share }`. An unknown
 * job, or a step-two answer that is not one of its chips, opens the Skip board.
 */
export function firstSlatePlan({ job, with: withId } = {}) {
  const key = jobOf(job) && validWith(job, withId) ? keyOf(job, withId) : 'skip'
  const plan = clone(PLANS[key])
  const skip = key === 'skip'
  return { key, job: skip ? null : job, with: skip || !asksStepTwo(job) ? null : withId, ...plan }
}

// Their own words. The openers the server's brief readers take (business-board-brief.mjs and
// native-lane-brief.mjs), kept here as patterns so the page that asks loads no board rules; the tests
// check they agree with the readers.
export const BRIEF_OPENER = /^(?:plan\s+a\s+launch|make\s+a\s+launch\s+plan|make\s+a\s+(?:sales\s+)?pipeline|make\s+a\s+budget|split\s+(?:a\s+|the\s+)?\S+\s+budget)\b/i
const LANES_OPENER = /^(?:make|create|build|start|add) (?:an? )?(?:interactive )?(?:lane )?workshop (?:with|using) /i
const COLUMNS = /^(?:(?:make|create|build|start|add)\s+(?:an?\s+)?(?:board\s+)?)?(?:with\s+)?columns?\s*(?:with\s+)?:?\s*(.+)$/i
// A phrase that names a job opens that job's board, titled with their words: first match wins, so the
// narrow readings come before the broad ones ("Write up the outage" is an incident review, "Onboard a
// new hire" a checklist, not runway). Words inside others never count ("long-term" is not a term).
const DATE_WORDS = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|q[1-4]|\\d{1,2}(?:st|nd|rd|th)?\\b|the end of|end of|next|eo[dwmqy]\\b'
const KEYWORDS = [
  [/\b(?:feedback|interviews?|surveys?|(?:user|customer|market) research|nps)\b/i, 'feedback'],
  [/\b(?:outages?|incidents?|broke|broken|postmortem|post-mortem|downtime)\b/i, 'lookback.broke'],
  [/\b(?:retros?|retrospective|sprint review|lessons learned)\b/i, 'lookback.team'],
  [/\bonboard(?:ing)?\b.*\b(?:hires?|starters?|joiners?|employees?|teammates?)\b|\bnew (?:hire|starter|joiner|employee|teammate)s?\b/i, 'onboard'],
  [/\b(?:hires?|hiring|runway|headcount|recruit(?:ing|ment)?)\b/i, 'money.hires'],
  [/\bbudgets?\b/i, 'money.team'],
  [/\b(?:pipeline|deals?|sales|leads|prospects|forecast)\b/i, 'deals'],
  [/\bgo[- ]live\b|\bimplementation\b|\b(?:customers?|clients?)\b.*\b(?:live|launch|onboard(?:ing)?|rollout)\b|\b(?:live|launch|onboard(?:ing)?|rollout)\b.*\b(?:customers?|clients?)\b|\bonboarding\b/i, 'golive'],
  [/\b(?:school|semester|exams?|homework|essays?|study|studying|coursework|lectures?|syllabus|thesis)\b/i, 'plan.school'],
  [/\b(?:write|writing|draft|drafting)\b|\b(?:newsletter|blog|article|whitepaper)\b/i, 'ship.me'],
  [new RegExp('\\b(?:launch(?:es|ing)?|ship(?:ping)?|release|deadline|due)\\b|\\bby\\s+(?:' + DATE_WORDS + ')', 'i'), 'ship.team'],
  [/\b(?:standups?|stand-ups?|sprints?|backlog|kanban|tasks?|to-?dos?|weekly|queue|tickets|requests)\b/i, 'week.team'],
  [/\b(?:roadmap|quarters?|goals?|okrs?|objectives|priorities|strategy)\b/i, 'roadmap'],
]
// The jobs those plans belong to, for profile.start.
const KEYWORD_JOB = { onboard: ['week', null], roadmap: ['plan', null] }

// A team board without Won't do: room for a column of their own ("Add a column called Blocked").
const FOUR_LANES = [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review'], ['done', 'Done']]
const tidy = text => String(text ?? '').replace(/\r\n?/g, '\n').trim()
const titled = text => {
  const line = tidy(text).replace(/\s+/g, ' ')
  return line.length > 60 ? line.slice(0, 59).replace(/\s+\S*$/, '') + '…' : line
}
const words = text => text.split(/\s+/).filter(Boolean).length
// Their list: one item a line (bullets or newlines), or items split by commas. A comma line is a list only when it is
// clearly one (fun 12-14 P1-1: "Explain how k12.io works, read their site" was a board of two cards):
// - after a heading ("Kanban for the launch: design, build, ship") or a kind they name: two or more items;
// - else three or more short noun phrases ("Design, Build, QA, Launch"): each 4 words or fewer, none with a linking
//   word in it ("onboarding for new hires"), and the line not opening on an imperative with an object ("compare Miro").
// A site to read (a URL or domain) is never a list; on one line, neither is a question, nor (with no heading) words
// about themselves ("Help me plan…", "our offsite"). Those are talked through.
const SITE = /\bhttps?:\/\/|\bwww\.|\b[a-z0-9][\w-]*\.(?:com|io|org|net|dev|ai|edu|gov|co|app|so|me|us|uk|ca|de|xyz)\b/i
// a bare "I" only before a word ("I need…"), never a numeral ("Phase I, Phase II")
const FIRST_PERSON = /\bI(?=\s+[a-z])|\b(?:I'm|I’m|I've|I’ve|I'd|I’d)\b|\b(?:me|my|mine|we|our|ours|myself|ourselves)\b|\bus\b/
const FIRST_PERSON_CAP = /\b(?:Me|My|We|Our)\b/
// a linking word between words ("onboarding for new hires"); one that opens an item is a column name ("To do", "In review")
const LINKING = /\s(?:for|to|in|on|at|with|about|from|by|of|into|than|how|what|why|when|where|who|which|if|so|but|or|is|are|was|were|be)\b/i
const IMPERATIVE = /^(?:explain|help|compare|plan|make|write|read|build|show|teach|map|design|create|draw|tell|describe|summari[sz]e|find|list|give|research|analy[sz]e|outline|review)\s+\S/i
const firstPerson = text => FIRST_PERSON.test(text) || FIRST_PERSON_CAP.test(text)
const nounPhrase = part => words(part) <= 4 && !LINKING.test(part.replace(/^and\s+/i, '').trim())
const itemsOf = (text, { headed = false } = {}) => {
  if (SITE.test(text)) return []
  const lines = tidy(text).split('\n').map(line => line.trim().replace(/^[-*•]\s+|^\d+[.)]\s+/, '')).filter(Boolean)
  if (lines.length > 1) return lines.map(part => part.slice(0, 80))
  const line = lines[0] ?? ''
  if (line.includes('?')) return []
  const parts = line.split(/\s*[,;]\s*/).filter(Boolean)
  const list = headed
    ? parts.length > 2 || (parts.length === 2 && parts.every(part => words(part) <= 4))
    : parts.length > 2 && !firstPerson(line) && !IMPERATIVE.test(line) && parts.every(nounPhrase)
  return list ? parts.map(part => part.replace(/^and\s+/i, '').slice(0, 80)) : []
}
// the items after a heading (or after a kind they name): read as a headed list
const headedItems = text => (SITE.test(text) ? [] : itemsOf(afterHeading(text), { headed: true }))

// A roadmap they name ("A roadmap for Q1: …", "Product roadmap"), read by the roadmap plan
const ROADMAP = /\broad[\s-]?maps?\b/i
// a roadmap named in the heading of their list, or anywhere in words with no heading ("Plan: roadmap, hiring" is a list)
const roadmapNamed = text => ROADMAP.test(HEADING.exec(tidy(text))?.[1] ?? tidy(text))
// "Kanban for the launch: design, build, ship": the words before the first colon head the list after it
const HEADING = /^([^:\n]{1,80}):\s*(\S[\s\S]*)$/
const headingOf = text => { const found = HEADING.exec(tidy(text)); return found ? titled(found[1]) : '' }
// more than one specific kind named, one of them a drawing: "Kanban and a mind map for the launch: design, build, test"
const mixedKinds = text => { const strong = namedKinds(text).filter(kind => !kind.weak); return strong.length > 1 && strong.some(kind => kind.board === 'slate') }
const afterHeading = text => { const found = HEADING.exec(tidy(text)); return found ? found[2] : tidy(text) }

/**
 * Their own words, read with no agent call (first match wins): a launch, pipeline or budget brief; lanes
 * ("Make a workshop with Ideas, Pilot and Done" or "columns: …"); typed steps (→ or ->); a list (the lines
 * or comma items they wrote, as cards on a team board, whatever words are in them); a keyword that names a
 * job, titled with their words; else a team board with the one phrase as its title and first card.
 * `route` names which.
 */
export function resolveFirstText(input) {
  const text = tidy(input)
  if (!text || text.length > FIRST_TEXT_LIMIT) throw new Error('Say it in up to 1,200 characters.')
  const brief = text.replace(/\s*\n\s*/g, ' ')
  if (BRIEF_OPENER.test(brief)) return { route: 'brief', key: 'text.brief', title: null, board: { kind: 'brief', brief, dated: /^(?:plan\s+a\s+launch|make\s+a\s+launch\s+plan)/i.test(brief) } }
  if (LANES_OPENER.test(brief)) return { route: 'lanes', key: 'text.lanes', title: null, board: { kind: 'lanes', brief } }
  const columns = COLUMNS.exec(brief)
  if (columns && /,|\band\b/i.test(columns[1])) return { route: 'lanes', key: 'text.lanes', title: null, board: { kind: 'lanes', brief: 'Make a workshop with ' + columns[1].replace(/\.$/, '') } }
  if (/→|->/.test(text)) return { route: 'steps', key: 'text.steps', title: null, board: { kind: 'steps', brief: text } }
  // A kind they name wins over the topic's words (start-kind.mjs): "A mind map for our team offsite: goals, agenda,
  // budget" is a mind map of those, never a board of them. A drawing they name (a mind map, flowchart, org chart,
  // timeline, Gantt chart, presentation) opens the slate with their words and Ask Slatebox, which draws it; a retro
  // is the retro board; a kanban is the team board, with their list as its cards.
  // Two kinds named at once ("a kanban and a mind map for the launch") is a mix the agent plans, never only the first.
  const kind = mixedKinds(text) ? { id: 'mixed', board: 'slate' } : namedKind(text)
  const items = kind ? headedItems(text) : itemsOf(text)
  if (kind?.id === 'kanban' && items.length > 1) return { route: 'list', key: 'text.list', title: headingOf(text) || 'Our board', kind: kind.id, board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...items.slice(0, 12)) } }
  // an infographic (or a comparison) they name is made by the agent from their words, never a board of their commas
  if (kind?.board === 'slate' || kind?.board === 'infographic') return { route: 'named', key: `text.named.${kind.id}`, kind: kind.id, title: titled(text), board: null }
  if (kind?.id === 'retro') return { route: 'keyword', key: 'text.lookback.team', plan: 'lookback.team', job: 'lookback', with: 'team', kind: kind.id, title: titled(text) }
  if (kind?.id === 'kanban') return { route: 'keyword', key: 'text.week.team', plan: 'week.team', job: 'week', with: 'team', kind: kind.id, title: titled(text) }
  // "X: a, b, c" is the kind X names with a, b and c as its items (PROD v2.13.1 walk, 2026-12-06: "A roadmap for Q1: research,
  // design, build, launch" made the generic board, its first card "A roadmap for Q1: research"): a roadmap is the roadmap
  // board with their items as its cards; any other heading titles the board, and is never one of its cards.
  const headed = headingOf(text) ? headedItems(text) : []
  if (roadmapNamed(text)) {
    if (headingOf(text) && headed.length > 1) return { route: 'keyword', key: 'text.roadmap', plan: 'roadmap', job: 'plan', with: null, title: headingOf(text), items: headed.slice(0, 12) }
  } else if (headingOf(text) && headed.length > 1) {
    return { route: 'list', key: 'text.list', title: headingOf(text), board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...headed.slice(0, 12)) } }
  } else if (items.length > 1) return { route: 'list', key: 'text.list', title: 'Our board', board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...items.slice(0, 12)) } }
  const found = KEYWORDS.find(([pattern]) => pattern.test(text))
  if (found) {
    const [job, withId] = KEYWORD_JOB[found[1]] ?? found[1].split('.')
    return { route: 'keyword', key: 'text.' + found[1], plan: found[1], job, with: withId ?? null, title: titled(text) }
  }
  // Anything else is never a generic board with their words pasted as its one card (owner, 2026-12-02): the slate
  // opens with their words as its first note, and Ask Slatebox takes it from there.
  return { route: 'phrase', key: 'text.phrase', title: titled(text), board: null }
}

/**
 * The job board their words name by keyword (KEYWORDS, first match wins), titled with their words: what a talk falls
 * back to when the agent cannot answer (a junk answer twice, a timeout), and what a guest refused at Build gets, so the
 * canvas never stays a one-note slate. `orTeam`: the team board when no keyword matches; `title`: the words to title it
 * with (else the first line of `input`). No agent call; null otherwise.
 */
export function keywordPlan(input, { orTeam = false, title = '' } = {}) {
  const text = tidy(input).slice(0, FIRST_TEXT_LIMIT)
  const named = tidy(title) || text.split('\n')[0]
  const found = text ? KEYWORDS.find(([pattern]) => pattern.test(text)) : null
  const key = found?.[1] ?? (orTeam ? 'week.team' : null)
  if (!key) return null
  const [job, withId] = KEYWORD_JOB[key] ?? key.split('.')
  const plan = clone(PLANS[key])
  return { ...plan, key: 'fallback.' + key, route: 'keyword', job, with: withId ?? null, title: named ? titled(named) : plan.title, ...(text && { creationBrief: text }) }
}

/** The whole plan a fallback names ({ key: 'fallback.<plan>', title }), for the server to build; null for any other key. */
export function fallbackPlanOf(picked) {
  const name = /^fallback\.(.+)$/.exec(String(picked?.key ?? ''))?.[1]
  if (!name || !Object.hasOwn(PLANS, name)) return null
  const [job, withId] = KEYWORD_JOB[name] ?? name.split('.')
  const plan = clone(PLANS[name])
  const title = typeof picked.title === 'string' && picked.title.trim() ? titled(picked.title) : plan.title
  return { ...plan, key: picked.key, route: 'keyword', job, with: withId ?? null, title }
}

/**
 * Whether their own words open a board at once ('structured': a launch, pipeline or budget brief, lanes or columns,
 * typed steps, a list) or a conversation with the agent first ('talk': everything else, a job's keywords included,
 * so "track our hiring pipeline" is talked through rather than given a stock board). Pure; no agent call.
 */
export function textRoute(input) {
  const text = tidy(input)
  if (!text) return 'talk'
  const brief = text.replace(/\s*\n\s*/g, ' ')
  if (BRIEF_OPENER.test(brief) || LANES_OPENER.test(brief)) return 'structured'
  const columns = COLUMNS.exec(brief)
  if (columns && /,|\band\b/i.test(columns[1])) return 'structured'
  if (/→|->/.test(text)) return 'structured'
  // a kind they name wins over a list's shape: only a kanban of their list is built at once
  if (mixedKinds(text)) return 'talk'
  const kind = namedKind(text)
  if (kind) return kind.id === 'kanban' && headedItems(text).length > 1 ? 'structured' : 'talk'
  // a roadmap of their items ("A roadmap for Q1: research, design, build, launch") is built at once; a roadmap with no
  // heading for its list is talked through, never a board of its commas
  if (roadmapNamed(text)) return headingOf(text) && headedItems(text).length > 1 ? 'structured' : 'talk'
  return itemsOf(text).length > 1 || (headingOf(text) && headedItems(text).length > 1) ? 'structured' : 'talk'
}

/** The note their own words make on a slate opened for a conversation: the slate's first note, a heading at the top left. */
export const BRIEF_NOTE_ID = 'first-run-brief'
export function briefNote(text) {
  const words = tidy(text).slice(0, FIRST_TEXT_LIMIT)
  const lines = Math.max(1, Math.ceil(words.length / 32))
  return { options: { id: BRIEF_NOTE_ID, name: 'What this slate is for', text: words, xPos: 40, yPos: 40, width: 360,
    height: Math.min(400, Math.round(lines * 22 * 1.4 + 36)), shapeHint: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#1f2a37',
    borderColor: '#c9ced6', borderWidth: 1, fontSize: 20, fontWeight: 'bold' }, relationships: { associations: [] } }
}

// The first lane a lanes brief names ("Make a workshop with Ideas, Pilot and Done" → Ideas).
const firstLaneOf = brief => (/\b(?:with|using)\s+(?:lanes?[: ]+)?(.+)$/i.exec(brief)?.[1] ?? 'To do').split(/\s*(?:,|\band\b)\s*/i)[0].trim()

/**
 * The plan for their own words: a job's plan (keywords) with their title, or a plan of its own.
 * `creationBrief` is what Ask Slatebox says they asked for.
 */
export function firstTextPlan(input) {
  const read = resolveFirstText(input)
  const creationBrief = tidy(input).slice(0, FIRST_TEXT_LIMIT)
  if (read.route === 'keyword' && read.items) {
    // the roadmap of their items: the first is Now, the next three Next (it holds 3), the rest Later
    const plan = clone(PLANS[read.plan])
    const [now, ...rest] = read.items
    plan.board.cards = [...cards('now', now), ...cards('next', ...rest.slice(0, 3)), ...cards('later', ...rest.slice(3))]
    plan.note = ['Next holds 3, so the roadmap stays honest.', 'Drag a card to Now when its work starts, or ask Slatebox to add one.']
    plan.starters = [edit('Add a card called your top priority to Now', 'your top priority'), ...(rest[0] ? [edit('Move ' + rest[0] + ' to Now', rest[0])] : []), ADD_TEAM]
    return { ...plan, key: read.key, route: read.route, job: read.job, with: read.with, title: read.title, creationBrief }
  }
  if (read.route === 'keyword') {
    return { ...clone(PLANS[read.plan]), key: read.key, route: read.route, job: read.job, with: read.with, title: read.title, creationBrief }
  }
  // their words, no board: the slate opens with them as its first note, and Ask Slatebox takes it from there
  if (!read.board) {
    return { key: read.key, route: read.route, job: null, with: null, title: read.title, board: null, creationBrief, note: null, starters: [], share: null }
  }
  const lanes = read.board.kind === 'preset'
  return {
    key: read.key, route: read.route, job: null, with: null, title: read.title, board: read.board, creationBrief,
    note: read.board.kind === 'steps' ? ['Each step is a note you can drag, rename or delete.', 'Type more steps with arrows in Ask Slatebox to add to it.']
      : read.board.kind === 'lanes' ? ['Each column is yours: drag cards across, rename anything.', 'Ask Slatebox to add a card or set a limit.']
      : read.board.kind === 'brief' ? ['Built from your words. Change a number in Ask Slatebox and the board follows.', 'Every rule is listed under the board.']
      : ['Doing holds 3. Cards move one column at a time.', 'Drag a card across, or ask Slatebox to move one.'],
    starters: read.board.kind === 'steps' ? [starter('Add Review after ' + read.board.brief.split(/→|->/)[0].trim(), 'Review', 'steps'), ADD_TEAM, ADD_NNL]
      : lanes ? [edit('Add a card called your next task to To do', 'your next task'), edit('Add a column called Blocked', 'Blocked'), ADD_RETRO]
      : read.board.kind === 'lanes' ? [edit('Add a card called your first card to ' + firstLaneOf(read.board.brief), 'your first card'), edit('Rename the board to our board', 'our board'), ADD_RETRO]
      : [edit('Rename the board to our plan', 'our plan'), ADD_RETRO, ADD_TEAM],
    share: null,
  }
}

/** What the browser remembers (localStorage 'slatebox.start'), and what the server stores on the guest. */
export function startRecord({ job = null, with: withId = null, via }) {
  return { job: job ?? null, with: withId ?? null, via, v: FIRST_SLATE_VERSION }
}

/**
 * How the answer was given, as the server reads it (never as the page claims): their words when there
 * are any, Skip, else a card or a deep link. The first run's counts (spec §10) read this.
 */
export function viaOfAnswer({ text, via }) {
  if (via === 'skip') return 'skip'
  if (typeof text === 'string' && text.trim()) return 'text'
  return via === 'deeplink' ? 'deeplink' : 'card'
}

/** Whether this browser or account has answered (or skipped) the first run. */
export function hasStarted(profileStart, stored) {
  if (profileStart && typeof profileStart === 'object') return true
  if (!stored) return false
  try { const read = JSON.parse(stored); return Boolean(read && typeof read === 'object' && read.v) } catch { return false }
}

/** The one line an agent hears about this person, after sign-in: "Works on: shipping by a date". */
export function worksOnLine(profileStart) {
  const job = jobOf(profileStart?.job)
  return job ? 'Works on: ' + job.label : null
}

/** The library group to show first for this person, or null. */
export const startGroup = profileStart => jobOf(profileStart?.job)?.group ?? null

/**
 * The Share button's words on a first-run slate until Share is first opened: who the board is for. On a
 * narrow header (`short`) the words stay as short as "Share", so the slate's title keeps its room.
 */
export function firstShareLabel(firstRun, { short = false } = {}) {
  if (!firstRun || firstRun.shareSeen) return 'Share'
  if (firstRun.share === 'team') return short ? 'Invite' : 'Invite your team'
  return firstRun.share === 'client' && !short ? 'Share with your customer' : 'Share'
}
