import { namedKind, namedKinds } from './start-kind.mjs'
import { FIRST_TEXT_LIMIT, STORAGE_KEY, hasStarted } from './first-slate-stored.mjs'
import { WORDS_SAID, fitsWords } from './words-limit.mjs'

// The signed-out "Create slate" first run (/new with no hash): one question, eight jobs, a second
// one-click question for five of them, an own-words row, and Skip. Each answer names one plan: the
// board it opens (a business brief, a library preset or sample with its cards, typed steps or lanes),
// its title, three Ask Slatebox starters, and who Share invites. Pure data and reading: no engine import, so the page that asks loads nothing heavy.
// The server builds the board from the plan (server/first-slate-board.mjs) with no agent call.

export const FIRST_SLATE_VERSION = 1
// the stored answer's key, the words' limit and hasStarted live in first-slate-stored.mjs (every page's first load)
export { FIRST_TEXT_LIMIT, STORAGE_KEY, hasStarted }

/** The eight jobs, in the order the page shows them. `group` orders the library for this person. */
export const JOBS = Object.freeze([
  { id: 'ship', title: 'Ship something by a date', line: 'Tasks on real workdays, a launch line, slips push what’s waiting.', group: 'plan', label: 'shipping by a date' },
  { id: 'week', title: 'Run our week', line: 'A board where Doing holds 3 and nothing skips review.', group: 'track', label: 'running the week' },
  { id: 'deals', title: 'Track deals to a target', line: 'A pipeline with a live weighted forecast.', group: 'track', label: 'tracking deals' },
  { id: 'golive', title: 'Get a customer live', line: 'One plan for your steps and theirs, toward a go-live date.', group: 'plan', label: 'customer go-lives' },
  { id: 'feedback', title: 'Make sense of feedback', line: 'Customer quotes that re-rank as you sort them.', group: 'decide', label: 'customer feedback' },
  { id: 'lookback', title: 'Look back and improve', line: 'A retro, an incident review, or a 5 whys.', group: 'meetings', label: 'looking back and improving' },
  { id: 'money', title: 'Plan a budget or hires', line: 'A total you can split and change, or runway that moves as hires move.', group: 'plan', label: 'budgets and hiring' },
  { id: 'plan', title: 'Plan my week or term', line: 'Now, Next, Later, where Next holds 3.', group: 'plan', label: 'planning a week or term' },
])

const WHO = [{ id: 'team', label: 'My team' }, { id: 'me', label: 'Just me' }, { id: 'client', label: 'A client' }]
/** The second question, for the jobs that ask one. */
export const STEP_TWO = Object.freeze({
  ship: { question: 'Who’s it with?', chips: WHO },
  week: { question: 'Who’s it with?', chips: WHO },
  lookback: { question: 'Who’s it with?', chips: [{ id: 'team', label: 'My team, a sprint or project' }, { id: 'broke', label: 'Something broke' }, { id: 'me', label: 'Just me, a stubborn problem' }] },
  money: { question: 'Which one?', chips: [{ id: 'team', label: 'A team budget' }, { id: 'personal', label: 'A personal budget' }, { id: 'hires', label: 'Hires and runway' }] },
  plan: { question: 'Who’s it with?', chips: [{ id: 'school', label: 'School' }, { id: 'life', label: 'Work and life' }, { id: 'team', label: 'My team' }] },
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
/** What a tile of the start page opens: as its job's card, but "Our plan" is a team's, never a term's reading list. */
export const tileAnswer = id => (id === 'plan' ? { job: 'plan', with: 'team' } : cardAnswer(id))
/** What the page says while it builds: "Building your launch plan…". */
/** "Building your launch plan…", and "Building our week…" for a title that already says whose it is. */
export const buildingLine = title => {
  const what = String(title || 'board').toLowerCase()
  return 'Building ' + (/^(?:our|your|my|the)\b/.test(what) ? what : 'your ' + what) + '…'
}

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

// "Make it yours": each plan's own tasks, shorter, with the part a person swaps selected.
const ownPlan = (day, steps) => starter('Plan a launch for day ' + day + ': ' + steps, steps, 'brief')
// The most items of a list a board opens with: it holds 24 cards, and a few more are always added.
const LIST_MOST = 20
const cards = (lane, ...labels) => labels.map(label => ({ lane, label }))

/**
 * Every answer's plan, by "job.with" (or the job alone). Dates count from next Monday, in workdays.
 * Launch days leave a few workdays of slack past the critical path, so a first slip still lands.
 */
const PLANS = {
  'ship.team': { title: 'Launch plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 25: Scope 2 days on Product, Design 4 days after Scope on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering, Launch copy 2 days on Marketing, Announce 1 day after QA on Marketing' },
    starters: [ownPlan(18, 'Design 4 days on Product, Build 6 days after Design on Engineering, QA 2 days after Build on Engineering'), edit('Make Build 8 days'), ADD_RETRO], share: 'team' },
  'ship.me': { title: 'My launch plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 18: Outline 2 days on Me, Draft 4 days after Outline on Me, Review 2 days after Draft on Reviewer, Polish 2 days after Review on Me, Publish 1 day after Polish on Me' },
    starters: [ownPlan(18, 'Outline 2 days on Me, Draft 4 days after Outline on Me, Publish 1 day after Draft on Me'), edit('Make Draft 6 days'), ADD_NNL], share: null },
  'ship.client': { title: 'Client delivery plan', board: { kind: 'brief', dated: true,
    brief: 'Plan a launch for day 25: Kickoff 1 day on Us, Draft 5 days after Kickoff on Us, Client review 3 days after Draft on Client, Revisions 3 days after Client review on Us, Sign-off 1 day after Revisions on Client' },
    starters: [ownPlan(20, 'Kickoff 1 day on Us, Draft 5 days after Kickoff on Us, Client review 3 days after Draft on Client, Sign-off 1 day after Client review on Client'), edit('Make Client review 5 days'), ADD_GOLIVE], share: 'client' },

  'week.team': { title: 'Our week', board: { kind: 'preset', preset: 'team-board',
    cards: [...cards('todo', 'Write the weekly update', 'Review open requests', 'Fix the top customer issue', 'Prep the demo'), ...cards('doing', 'Plan next sprint')] },
    starters: [edit('Add Book the team lunch to To do', 'Book the team lunch'), edit('Move Prep the demo to Doing'), ADD_RETRO], share: 'team' },
  'week.me': { title: 'My week', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']], capacity: { doing: 2 },
    cards: cards('todo', 'Inbox to zero', 'Finish the proposal', 'Book 1:1s', 'Plan next week') },
    starters: [edit('Add Call the dentist to To do', 'Call the dentist'), edit('Move Plan next week to Doing'), ADD_NNL], share: null },
  'week.client': { title: 'Client work', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'Requested'], ['doing', 'In progress'], ['review', 'With client'], ['done', 'Done']], oneAtATime: true, // (nothing is done before the client has had it)
    cards: cards('todo', 'Homepage copy', 'Logo files', 'Launch checklist') },
    starters: [edit('Add Pricing page copy to Requested', 'Pricing page copy'), edit('Move Launch checklist to In progress'), ADD_GOLIVE], share: 'client' },

  deals: { title: 'Pipeline', board: { kind: 'brief', brief: 'Make a sales pipeline with Clinic chain 40k, Regional bank 25k, Retail group 60k, Design studio 15k, target 250k' },
    starters: [starter('Make a sales pipeline with Clinic chain 40k, Regional bank 25k, Retail group 60k, target 250k', 'Clinic chain 40k, Regional bank 25k, Retail group 60k', 'brief'), edit('Move Regional bank to Qualified'), ADD_GOLIVE], share: null },

  golive: { title: 'Customer go-live', board: { kind: 'sample', sample: 'go-live' },
    starters: [edit('Rename the board to Clinic chain go-live', 'Clinic chain'), edit('Make Security review 5 days'), ADD_RETRO], share: 'client' },

  feedback: { title: 'Customer feedback', board: { kind: 'sample', sample: 'sort-evidence',
    // Plain example customers in place of the sample's made-up company names (each still one customer).
    sources: { Acme: 'Clinic chain', Globex: 'Regional bank', Initech: 'Design studio', Umbrella: 'Retail group', Hooli: 'Law firm' } },
    starters: [edit('Add a note called The first login took an hour to Onboarding', 'The first login took an hour'), edit('Move I don’t trust the numbers to Reporting'), add('Add a discovery tree')], share: null },

  'lookback.team': { title: 'Retro', board: { kind: 'preset', preset: 'retro',
    cards: [...cards('well', 'Shipped on time'), ...cards('change', 'Too many meetings'), ...cards('try', 'Pair on reviews')] },
    starters: [edit('Add Fewer late nights to Went well', 'Fewer late nights'), edit('Move Too many meetings to Try'), ADD_TEAM], share: 'team' },
  'lookback.broke': { title: 'Incident review', board: { kind: 'sample', sample: 'incident-review',
    relabel: { outage: 'What broke and when', certificate: 'What we saw first', rollback: 'Why it reached customers', 'rota-alerts': 'Add an alert for it', 'script-rollback': 'Make the fix stick' },
    reparent: { 'rota-alerts': 'certificate' }, remove: ['alert-inbox', 'status-page'] },
    starters: [edit('Add a cause called Missing alert', 'Missing alert'), edit('Rename the board to Sign-up outage', 'Sign-up outage'), ADD_TEAM], share: 'team' },
  'lookback.me': { title: 'Break it down', board: { kind: 'sample', sample: 'break-down',
    relabel: { problem: 'The stubborn problem', 'drop-off': 'Why does it happen?', 'price-rise': 'What makes it worse?', 'needs-engineer': 'And why is that?', guided: 'One small thing to try', survey: 'Ask someone who solved it' },
    remove: ['free-tier'] },
    starters: [edit('Add a cause called Not enough time', 'Not enough time'), edit('Rename the board to Why mornings run late', 'Why mornings run late'), ADD_NNL], share: null },

  'money.team': { title: 'Budget', board: { kind: 'brief', brief: 'Split a 1.2M budget across Product, Sales, Marketing and Operations; Product at least 400k' },
    starters: [starter('Split a 1.2M budget across Product, Sales and Marketing', '1.2M', 'brief'), edit('Move $50k from Sales to Marketing'), add('Add a hiring plan')], share: null },
  'money.personal': { title: 'My budget', board: { kind: 'brief', brief: 'Split a 60k budget across Rent, Savings, Travel and Everyday; Savings at least 10k' },
    starters: [starter('Split a 60k budget across Rent, Savings and Everyday', '60k', 'brief'), edit('Move $5k from Travel to Savings'), ADD_NNL], share: null },
  'money.hires': { title: 'Hiring plan and runway', board: { kind: 'sample', sample: 'hiring-plan' },
    starters: [edit('Rename the board to Hiring for the new team', 'Hiring for the new team'), edit('Make Designer 4 weeks'), starter('Split a 1.2M budget across Engineering, Product and Sales', 'Engineering, Product and Sales', 'brief')], share: null },

  'plan.school': { title: 'This term', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Read chapters 4 and 5', 'Problem set 3'), ...cards('next', 'Essay outline', 'Lab report'), ...cards('later', 'Final review')] },
    starters: [edit('Add Read chapter 6 to Now', 'Read chapter 6'), edit('Move Lab report to Now'), starter('Read chapter 5 → Make flash cards → Practice test', null, 'steps')], share: null },
  'plan.life': { title: 'This week', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Finish the application', 'Plan the trip'), ...cards('next', 'Call the bank'), ...cards('later', 'Gym 3 times')] },
    starters: [edit('Add Renew the passport to Now', 'Renew the passport'), edit('Move Call the bank to Now'), add('Add a break down a problem board')], share: null },

  'plan.team': { title: 'Our plan', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Finish the current release', 'Fix the top customer issue'), ...cards('next', 'Self-serve onboarding', 'Usage reporting'), ...cards('later', 'Integrations')] },
    starters: [edit('Add Faster search to Now', 'Faster search'), edit('Move Usage reporting to Now'), ADD_TEAM], share: 'team' },

  skip: { title: 'This week', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['review', 'Review'], ['done', 'Done']],
    cards: [...cards('todo', 'Write the weekly update', 'Prep the demo'), ...cards('doing', 'Plan next sprint', 'Fix the sign-up form')] },
    starters: [edit('Add Book the team lunch to To do', 'Book the team lunch'), edit('Move Prep the demo to Doing'), edit('Add a column called Blocked', 'Blocked')], share: null },

  // Reached from their own words only (resolveFirstText).
  roadmap: { title: 'Roadmap', board: { kind: 'preset', preset: 'now-next-later',
    cards: [...cards('now', 'Finish the current release', 'Fix the top customer issue'), ...cards('next', 'Self-serve onboarding', 'Usage reporting'), ...cards('later', 'Integrations')] },
    starters: [edit('Add Faster search to Now', 'Faster search'), edit('Move Usage reporting to Now'), ADD_TEAM], share: 'team' },
  onboard: { title: 'Onboarding checklist', board: { kind: 'preset', preset: 'team-board',
    lanes: [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']],
    cards: cards('todo', 'Laptop and accounts ready', 'Meet the team', 'First small task', 'Week one check-in', 'Goals for the first month') },
    starters: [edit('Add Order a desk to To do', 'Order a desk'), edit('Move Meet the team to Doing'), ADD_RETRO], share: 'team' },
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
 * The plan for a one-click answer: `{ key, job, with, title, board, starters, share }`. An unknown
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
// What the brief readers can place: a launch's tasks with their days, a total split across named teams, deals with their
// amounts. "Plan a launch party for forty: food, music" and "Make a budget for the offsite: venue, travel" only open alike:
// they are talked through, never refused with how to write a brief, and never a sample plan of somebody else's launch.
const BRIEF_FITS = [
  /^(?:plan a launch|make a launch plan)(?: for day \d+| in \d+ days?)?(?: ?: ?.*\b\d+ (?:work)?days?\b.*)?$/i,
  /^split (?:a |the )?\S*\d\S* budget (?:across|between|among) \S/i,
  /^make a (?:sales )?pipeline (?:with|and) .*\d/i,
]
const BARE_BRIEF = /^(?:plan a launch|make a launch plan|make a (?:sales )?pipeline|make a budget)[.!]?$/i
const oneLine = text => String(text ?? '').replace(/\s+/g, ' ').trim()
const briefFits = text => { const brief = oneLine(text); return !BARE_BRIEF.test(brief) && BRIEF_FITS.some(form => form.test(brief)) }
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
/** The name of a slate opened with these words: their first line, in whole words. */
export const slateNameOf = (text) => titled(String(text ?? '').trim().split('\n')[0])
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
const LINKING = /\s(?:for|to|in|on|at|with|about|from|by|of|into|than|how|what|why|when|where|who|which|if|so|but|or|is|are|was|were|be)\b|\s(?:mit|für|von|vom|zum|zur|wie|con|para|del|cómo|avec|pour|sur|comment|per|com)(?=\s)/i
const IMPERATIVE = /^(?:explain|help|compare|plan|make|write|read|build|show|teach|map|design|create|draw|tell|describe|summari[sz]e|find|list|give|research|analy[sz]e|outline|review)\s+\S/i
// "Planning board, velocity 24, bugs first" says what board they want, it is no list
const A_BOARD = /\b(?:board|tablero|tableau)$/i
const firstPerson = text => FIRST_PERSON.test(text) || FIRST_PERSON_CAP.test(text)
const nounPhrase = part => words(part) <= 4 && !LINKING.test(part.replace(/^and\s+/i, '').trim())
// "Drinks: lemonade 3, iced tea 2.50, coffee 2", "Cookie class: December 12, 2 pm, the library, $5": prices, days and times are words to print,
// never cards to do. Money that is planned ("Budget: rent $1,200, food $400") is work.
const PRICE = /(^|\s)([$€£] ?\d[\d.,]*|\d[\d.,]* ?[$€£]|\d*[.,]\d\d)\.?$/, NUMBERED = /\p{L}.* \d{1,3}\.?$/u
const FACTS = [PRICE, /^([a-z]{3,6}day)?((^|,? )(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(st|nd|rd|th)?)?\.?$/i, /^(at |from )?(\d{1,2}(:\d\d)? ?[ap]\.?m\b.*|\d{1,2}:\d\d|noon|midnight)\.?$/i]
const MONEY_WORK = /\b(budget|expense|cost|spend|saving|pipeline|deal|forecast|invoice|quote|salar|task|to-?do|sprint|plan|backlog|estimate)/i
const toPrint = text => {
  const [, heading, rest = text] = HEADING.exec(tidy(text)) ?? [], items = tidy(rest).split(/\s*[,;\n]\s*/).filter(Boolean)
  if (items.length < 3 || MONEY_WORK.test(heading)) return false
  // three days, or three times, are the columns of a week and of a day; a day, a time and a price are something to come to
  const found = FACTS.map(fact => items.filter(item => fact.test(item)).length)
  return ((found[0] > 0 || /\bmenu$/i.test(heading)) && items.every(item => PRICE.test(item) || NUMBERED.test(item))) || (found.filter(Boolean).length > 1 && (found[0] + found[1] + found[2]) * 2 >= items.length)
}
const itemsOf = (text, { headed = false } = {}) => {
  if (SITE.test(text) || toPrint(text)) return []
  const lines = tidy(text).split('\n').map(line => line.trim().replace(/^[-*•]\s+|^\d+[.)]\s+/, '')).filter(Boolean)
  if (lines.length > 1) return lines.map(part => part.slice(0, 80))
  const line = lines[0] ?? ''
  if (line.includes('?')) return []
  const parts = line.split(/\s*[,;]\s*/).filter(Boolean)
  const list = headed
    ? parts.length > 2 || (parts.length === 2 && parts.every(part => words(part) <= 4))
    : parts.length > 2 && !firstPerson(line) && !IMPERATIVE.test(line) && !A_BOARD.test(parts[0]) && parts.every(nounPhrase)
  return list ? parts.map(part => part.replace(/^and\s+/i, '').slice(0, 80)) : []
}
// the items after a heading (or after a kind they name): read as a headed list
const headedItems = text => (SITE.test(text) || toPrint(text) ? [] : itemsOf(afterHeading(text), { headed: true }))

// ---- a list, a sentence, or the names of columns ----------------------------------------------------------------------
// Typed words are understood first (owner, 2026-12-02): "Our sprint board with To do, Doing and Done, and a drawing of how a card
// moves" was a board whose cards were pieces of that sentence (TEST, 2026-12-31). A board they name takes cards only from lines
// they wrote or from what stands after a colon; without either the words are a sentence, and the agent's.
const linesOf = text => tidy(text).split('\n').map(line => line.trim()).filter(Boolean)
const BULLET = /^(?:[-*•]|\d+[.)])\s+/
/** The line over their bullets is the list's name ("Office move", then "- Book the movers"), as if they had written a colon. */
const withHeading = text => {
  const [first, ...rest] = linesOf(text)
  return rest.length > 1 && first.length <= 80 && !BULLET.test(first) && !/[:.?!]$/.test(first) && !first.includes(':') && rest.every(line => BULLET.test(line)) ? [first + ':', ...rest].join('\n') : tidy(text)
}
const boardItems = text => (headingOf(text) || linesOf(text).length > 1 ? headedItems(text) : [])
// a drawing or an explanation asked for beside the list ("and a drawing of how a card moves", "explain why cards wait")
const DRAWN = /(?:^|[\s,;])(?:drawings?|diagrams?|sketch(?:es)?|pictures?|illustrations?|explanations?|zeichnung|skizze|schaubild|diagramm|erklärung|dibujo|diagrama|esquema|explicación|dessin|schéma|croquis|explication|disegno|spiegazione|desenho|explicação),?\s+(?:of|for|how|that|which|showing|von|vom|für|der|des|wie|de|del|sobre|cómo|du|sur|comment|di|che|do|da|como)(?=\s)|(?:^|[\s,;])(?:explain|show|tell|erkläre?|zeige?|explica|explique|spiega)\s+(?:me\s+|us\s+|mir\s+|uns\s+)?(?:how|why|what|who|wie|warum|was|wer|cómo|por qué|qué|comment|pourquoi|come|perché)(?=\s)/iu
/** Whether they want more than a list, in words that are no list of bullets: it is the agent's, whole. */
const OPENS = /^(?:(?:an?|the|eine?n?|die|das|una?|el|la|une?|le|um|uma|uno)\s+)?(?:\p{L}+\s+)?$/iu
const ALSO = /^(?:and|plus|also|und|dazu|y|e|et)\s+(?:(?:then|also|dann|auch|luego|también|puis|aussi|poi|anche|depois|também)\s+)*/iu
const wantsMore = text => !linesOf(text).some(line => BULLET.test(line)) && [...tidy(text).matchAll(new RegExp(DRAWN, 'giu'))].some(found => {
  // the part it stands in, up to it: "review the drawing of the hall" is a task
  const said = tidy(text).slice(0, found.index + 1), part = said.slice(Math.max(...[...'\n,;:.?!'].map(end => said.lastIndexOf(end))) + 1).trim()
  if (!part || part === found[0].trim()[0]) return true
  // after "and" it may have a few words of its own before it: "and we need a diagram of the flow"
  const own = `${part} `.replace(ALSO, ''), added = own !== `${part} `
  return !DOING.test(`${own}x`) && !JOB.test(own) && !JOB_ES.test(own) && (OPENS.test(own) || (added && words(own) <= 4))
})
// the names a board's columns carry: "To do, Doing, Done" are columns, never three cards
const COLUMN_NAME = /^(?:to[\s-]?do|backlog|ready|next(?: up)?|doing|in[\s-]progress|wip|(?:in |to )?review|in testing|blocked|waiting|on hold|done|completed?|finished|zu tun|offen|geplant|in (?:arbeit|bearbeitung|prüfung)|geprüft|wartet|blockiert|fertig|erledigt|pendientes?|por hacer|en (?:curso|progreso|proceso|revisión)|haciendo|revisión|bloqueado|hecho|terminado|listo|à faire|en cours|en revue|à valider|terminé|fait|bloqué|da fare|in corso|fatto|a fazer|em (?:andamento|progresso)|fazendo|feito|concluído)$/i
// and what a card goes through on a board of its own ("Hiring board: Applied, Interview, Offer, Hired"): columns only where the heading says board
const STAGE_NAME = /^(?:new|open|assigned|closed|applied|screen(?:ing|ed)|interview(?:ing|s)?|offer(?:ed)?|hired|rejected|leads?|qualified|proposal|negotiation|won|lost|draft|approved|published|shipped|delivered|paid)$/i
const BOARD_NAMED = /(?:^|[\s-])(?:boards?|kanban|pipeline|tablero|tableau|funnel)(?:\s|$)/i
/** Their columns, when that is what they wrote: { columns } to make at once, { doubt: true } for the agent, or null (no columns). */
const columnsIn = (items, heading) => {
  const names = items.flatMap(item => item.split(/\s+(?:and|und|y|et|e)\s+/i)).map(name => name.trim()).filter(Boolean)
  const board = BOARD_NAMED.test(heading), known = names.filter(name => COLUMN_NAME.test(name) || (board && STAGE_NAME.test(name))).length
  if (known < 2) return null
  const others = names.filter(name => !COLUMN_NAME.test(name) && !(board && STAGE_NAME.test(name)))
  const clean = (others.length < 2 || COLUMN_NAME.test(names.at(-1))) && !others.some(name => JOB.test(name) || DOING.test(name) || DOING_DE.test(name)) && names.length <= 5 && new Set(names.map(name => name.toLowerCase())).size === names.length && names.every(name => words(name) <= 3)
  return clean && (heading ? known * 2 >= names.length : known === names.length) ? { columns: names } : known * 2 >= names.length ? { doubt: true } : null
}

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

// ---- a list of theirs, or what they want in it ----------------------------------------------------------------------
// "Launch checklist: design, build, ship" is a list. "Plan a two-hour kickoff for a team of six: agenda with times, who
// prepares what" asks for something and says what should be in it: cut at its commas it was a board of two cards (owner's
// rule of 2026-12-02: understand first, never a template with the prompt in it). When it could be either, it is talked through.
const LIST_WORD = /\b(?:lists?|checklists?|tasks?|to[\s-]?dos?|to do|backlog|board|cards?|agenda|errands|groceries|shopping|packing|items|topics|steps|stages|columns|lanes)\b/i
const MAKING = /^(?:please\s+)?(?:make|create|build|start|add|write|set up|put)\s/i
const ASKING = /^(?:(?:please|can you|could you|would you|can we|let[’']?s|i want to|i need to|we need to|help (?:me|us)(?: to)?)\s+)*(?:plan|organi[sz]e|arrange|prepare|prep|help|draft|outline|map|sketch|draw|design|explain|compare|show|give|teach|brainstorm|schedule|run|figure|suggest|propose|create|make|write|build|set up|put together|split|find|research|review|describe|summari[sz]e|work out|think)\s+\S/i
// a part that says what is wanted ("who prepares what", "agenda with times"), not a thing on a list
const WANTED = /(?:^|\s)(?:who|what|when|where|why|how|which|with|by when)(?:\s|$)/i
// a part that only measures ("two people", "800 euros", "budget 5k"): a condition of what they ask for
const MEASURE = /^(?:(?:for|about|around|max|under|budget(?: of)?|up to)\s+)?(?:[$€£]\s?)?(?:\d[\d.,]*\s?k?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty)(?:[\s-](?:people|persons|adults|kids|children|guests|days?|nights?|weeks?|months?|hours?|minutes?|euros?|dollars?|pounds?|eur|usd|gbp))?$/i
// "Schedule for a wedding day", "Workshop for ten people": something to work out for someone; "Site map for our site" is a name
const FOR_SOME = /\b(?:for|with|of)\s+(?:an?|\d+|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty)\s/i
// ---- what the heading names: things of a kind, or something to be made --------------------------------------------------
// The owner's rule (2026-12-28): a list stays a list only when its parts are the things themselves ("Bugs to fix: login, export,
// print"), not when they are the criteria, chapters or stages of something to be made ("Compare three vendors: price, support",
// "Lesson on photosynthesis: warm-up, lab, quiz"). English, German and Spanish; in doubt it is talked through.
// The words before "for", "of", "on": what it is; the rest says what it is about.
const HEAD_ENDS = /\s+(?:for|of|on|about|to|in|at|with|from|by|für|über|zum|zur|zu|von|vom|mit|im|am|bis|para|de|del|sobre|en|con|por)\s/i
const headNoun = heading => heading.trim().split(HEAD_ENDS)[0]
// things of a kind, in its last word ("Party supplies", "Einkaufsliste", "Tareas")
const THINGS = /(?:^|[\s-])(?:lists?|checklists?|tasks?|to-?dos?|to do|backlog|errands|chores|groceries|shopping|packing|items|topics|ideas|bugs|issues|questions|guests|names|supplies|materials|ingredients|things|cards|lanes|columns|\p{L}*liste|\p{L}*aufgaben|einkauf|einkäufe|besorgungen|\p{L}*themen|ideen|fehler|fragen|gäste|zutaten|sachen|dinge|lista|tareas|compras?|pendientes|recados|temas|errores|preguntas|invitados|ingredientes|materiales|cosas)$/iu
// something to be made or held, wherever it stands in it ("Lesson plan", "Hochzeit im Mai", "Clase sobre Roma")
const MADE_THING = /(?:^|[\s-])(?:lessons?|course|class|curriculum|syllabus|workshop|talk|presentation|speech|webinar|seminar|training|tutorial|guide|handbook|essay|report|article|newsletter|proposal|pitch|agenda|itinerary|trip|vacation|holiday|weekend|party|wedding|event|conference|meeting|offsite|retreat|interview|exam|quiz|comparison|analysis|strategy|program(?:me)?|schedule|steps|stages|swot|supply chain|lieferkette|cadena de suministro|\p{L}*analyse|análisis|analisi|análise|\p{L}+plan|unterricht|\p{L}*stunde|\p{L}*kurs|vortrag|präsentation|tagesordnung|ablauf|\p{L}*reise|ausflug|\p{L}*feier|hochzeit|\p{L}*fest|vergleich|bericht|aufsatz|schulung|konferenz|besprechung|programm|strategie|konzept|leitfaden|wochenende|clase|lección|curso|taller|charla|presentación|discurso|formación|guía|ensayo|informe|artículo|propuesta|orden del día|viaje|vacaciones|fiesta|boda|evento|conferencia|reunión|comparación|comparativa|análisis|estrategia|programa|horario)$|(?:^|[\s-])(?:lesson|course|class|workshop|training|onboarding|meeting|trip|event|wedding|party|reise|ausflug|kurs|vortrag|clase|curso|taller|charla|viaje|fiesta|boda|evento)\s|^plan\s+(?:for|of|to|de|del|para|für)\s/iu
// the same words anywhere, for a request that makes a list ("Erstelle eine Packliste für Rom", "Haz una lista de compras")
const THINGS_NAMED = /(?:^|\s)(?:\p{L}*liste|\p{L}*aufgaben|lista|tareas|pendientes)(?:\s|$)/iu
// how something works, or what it is built of: its parts are drawn, joined to each other, never tasks to do ("How our AWS setup works: users, CloudFront, S3").
// "Office setup: desks, chairs" names things to get: a setup counts only where it is one of computers
const WORKINGS = /^(?:how\s.+\s(?:works?|connects?|talks?|flows?|fits? together|hangs? together|(?:is|are) (?:built|connected|wired|hosted|deployed|set up))|wie\s.+\s(?:funktioniert|funktionieren|zusammenh\p{L}+|aufgebaut (?:ist|sind))|cómo\s+(?:funciona\p{L}*|se conecta\p{L}*|están?\s(?:conectad|construid|hech|montad|organizad)[oa]s?)\s.+)$/iu
const BUILT_OF = /(?:^|[\s-])(?:architectures?|infrastructure|tech stack|topology|\p{L}*architektur|\p{L}*infrastruktur|arquitectura|infraestructura|(?:aws|azure|gcp|google cloud|cloud|server|network|system|hosting|deployment|software|app|web ?shop|website|home ?lab|wifi|wi-fi|smart home) set-?up)(?:\s|$)/iu
const COMPARES = /(?:^|\s)(?:compar(?:e|es|ing|ison|ar|a|ación|ativa)|versus|vs\.?|vergleich\p{L}*|comparer|comparez|comparaison|confront\p{L}*|pros and cons|pros y contras|vor- und nachteile)(?:\s|$)/iu
const ASKING_DE_ES = /^(?:(?:bitte|kannst du|können wir|könntest du|ich (?:möchte|will|brauche)|wir (?:möchten|wollen|brauchen)|hilf (?:mir|uns)(?: bei)?|por favor|puedes|podemos|quiero|queremos|necesito|necesitamos|ayúda(?:me|nos)(?: a)?)\s+)*(?:plane|organisiere|erstelle|mache?|entwirf|schreibe?|zeige?|erkläre?|bereite|gestalte|skizziere|zeichne|baue?|planea|planifica|organiza|crea|haz(?:me|nos)?|prepara|diseña|escribe|explica|muestra|dibuja|arma|planear|planificar|organizar|crear|hacer|preparar|diseñar)\s+\S/iu
// parts that say what about it, not which ones: criteria, chapters, stages
const FACET = /^(?:the\s+)?(?:prices?|costs?|pricing|support|security|privacy|quality|speed|features|pros|cons|goals?|risks?|timeline|budget|agenda|intro(?:duction)?|background|problem|solution|methods?|results?|summary|conclusion|next steps|warm-?up|wrap-?up|labs?|quiz|exercises?|discussion|homework|q&a|practice|theory|preise?|kosten|sicherheit|qualität|ziele?|risiken|zeitplan|einleitung|einstieg|hauptteil|schluss|übung(?:en)?|zusammenfassung|fazit|hausaufgaben?|precios?|costos?|costes?|soporte|seguridad|calidad|objetivos?|metas?|riesgos?|presupuesto|introducción|desarrollo|cierre|ejercicios?|práctica|teoría|resumen|conclusión|tarea)$/iu
const THINGS_NAMED_IN = /\b(?:lists?|checklists?|tasks?|to-?dos?|backlog|issues|bugs|questions)\b/i
// parts that are jobs to do ("App setup: create account, invite team, import data"), in English, German ("Domain kaufen") and Spanish ("comprar dominio")
const DOING = /^(?:please\s+)?(?:call|book|fix|hire|send|buy|order|update|ship|test|check|ask|meet|pay|clean|email|finish|get|pick|move|add|invite|print|publish|launch|sign|set|create|make|write|import|export|install|configure|connect|register|choose|upload|download|build|design|plan|draw|find|review|schedule|migrate|train|open|close|cancel|remove|delete|comprar|llamar|crear|invitar|importar|escribir|elegir|pagar|configurar|instalar|reservar|enviar|preparar|publicar)\s+\S/iu
const DOING_DE = /^\p{L}.*\s\p{Ll}+(?:en|ern|eln)$/u
const jobs = parts => parts.filter(part => DOING.test(part.trim()) || DOING_DE.test(part.trim())).length * 2 > parts.length
/** 'things' (a list of theirs), 'made' (its parts are what it should hold), or null: the heading alone does not say. */
const headingSays = (heading, parts) => {
  const head = headNoun(heading)
  if (COMPARES.test(heading) || (!THINGS_NAMED_IN.test(heading) && !jobs(parts) && (WORKINGS.test(heading.trim()) || BUILT_OF.test(heading)))) return 'made'
  if (THINGS.test(head)) return 'things'
  // "meeting friday 3pm agenda: budget, hiring, office": the points of a meeting that stands, written down
  if (/\S\s+agenda$/i.test(head) && /\b\d{1,2}(?::\d\d)?\s?(?:am|pm|uhr|h)\b|\b\d{1,2}:\d\d\b/i.test(head)) return null
  return MADE_THING.test(head) || MADE_THING.test(heading.trim()) || parts.filter(part => FACET.test(part.trim())).length > 1 ? 'made' : null
}
const measures = parts => parts.some(part => MEASURE.test(part) && !/^\d+$/.test(part))
const asksInHeading = (heading, parts) => {
  const says = headingSays(heading, parts)
  if (says === 'made') return true
  if (ASKING_DE_ES.test(heading)) return !THINGS_NAMED.test(heading)
  if (MAKING.test(heading)) return !LIST_WORD.test(heading)
  // "Design review", "Research tasks" are names; "Plan the offsite", "Prepare a board meeting" ask
  if (ASKING.test(heading) && (words(heading) > 4 || /\b(?:an?|the|our|my|me|us|this|next)\b/i.test(heading))) return true
  if (/\b(?:I|we|me|us|you)\b/i.test(heading) && !LIST_WORD.test(heading)) return true
  if (parts.some(part => WANTED.test(part)) || measures(parts)) return true
  // "Trip to Lisbon in May: flights, hotel": the name of something to plan, unless it says it is a list
  return words(heading) > 6 || (!LIST_WORD.test(heading) && (/^an?\s/i.test(heading) || FOR_SOME.test(heading)))
}
/** Whether their words ask for something, where their commas or lines alone would read as a list of cards. */
const asksFor = text => {
  const lines = tidy(text).split('\n').map(line => line.trim()).filter(Boolean)
  const found = HEADING.exec(lines[0] ?? '') ?? (/:$/.test(lines[0] ?? '') ? [null, lines[0].slice(0, -1), ''] : null)
  if (lines.length > 1) {
    if (found && headingSays(found[1], [...found[2].split(/\s*[,;]\s*/), ...lines.slice(1)]) === 'made') return true
    if (found && (!found[2] || /,/.test(found[2]))) return (ASKING.test(found[1]) || (ASKING_DE_ES.test(found[1]) && !THINGS_NAMED.test(found[1]))) && !(MAKING.test(found[1]) && LIST_WORD.test(found[1]))
    // one request over several lines ("Plan a kickoff for six people / two hours / who prepares what"); a list of jobs opens each line alike
    return words(lines[0]) > 5 && ASKING.test(lines[0]) && !lines.slice(1).some(line => IMPERATIVE.test(line) || JOB.test(line))
  }
  if (found) return asksInHeading(found[1].trim(), found[2].split(/\s*[,;]\s*/).filter(Boolean))
  // no heading: "Compare Acme, Globex, Initech" asks; "Buy paint, call Ana, send the invites" is a list of jobs
  const [first = '', ...rest] = (lines[0] ?? '').split(/\s*[,;]\s*|\s+(?:and|und|y)\s+/)
  if (rest.length && (COMPARES.test(first) || ((ASKING.test(first) || ASKING_DE_ES.test(first)) && !rest.every(part => IMPERATIVE.test(part) || JOB.test(part + ' ') || ASKING.test(part) || ASKING_DE_ES.test(part))))) return true
  return measures(rest)
}
// bullets that are jobs ("Wedding", then "- Book the hall", "- Order the cake") are their tasks, whatever the line above them names
const JOB_ES = /^(?!(?:wir|mir|dir|ihr|hier|vier|par|her|their)\s)\p{L}+[aei]r(?:\s|$)/iu
const asksOf = input => {
  const said = tidy(input), text = withHeading(input)
  const parts = text === said ? [] : linesOf(text).slice(1).map(line => line.replace(BULLET, ''))
  return asksFor(parts.length && (jobs(parts) || parts.filter(part => JOB_ES.test(part)).length * 2 > parts.length) ? said : text)
}
// how a line of a list of jobs opens
const JOB = /^(?:[-*•]|\d+[.)]|call|book|fix|hire|send|buy|order|update|ship|test|check|ask|meet|pay|clean|email|finish|get|pick|move|add|invite|print|publish|launch|sign|set)\s/i

// the cards of a kanban they name: none where the parts say who, how or how many ("Kanban: login, export, who does what")
const kanbanItems = text => {
  const items = wantsMore(text) ? [] : boardItems(text)
  return linesOf(text).length < 2 && (items.some(part => WANTED.test(part)) || measures(items)) ? [] : items
}
/** The columns they name in place of tasks (columnsIn), on a kanban, under any heading or alone. */
const columnsOf = (text, kind, asked) => (asked || (kind && kind.id !== 'kanban') || roadmapNamed(text) || (!kind && THINGS_NAMED_IN.test(headingOf(text))) ? null
  : columnsIn(headingOf(text) || kind ? boardItems(text) : itemsOf(text), headingOf(text)))

/** The columns their words name and nothing else ("Board: To do, Doing, Done"), or null. Read as resolveFirstText reads them. */
export function namesColumns(input) {
  const text = withHeading(input)
  if (!text || !fitsWords(text) || wantsMore(text)) return null
  const kind = mixedKinds(text) ? { id: 'mixed', board: 'slate' } : namedKind(text)
  return columnsOf(text, kind, !kind && asksOf(input))?.columns ?? null
}
/** Whether a drawing is asked for beside the rest ("and a drawing of how a card moves"). */
export const wantsDrawingToo = wantsMore
/** The words before their list's colon, as a title, or ''. */
export const listHeading = headingOf

/**
 * Their own words, read with no agent call (first match wins): a launch, pipeline or budget brief; lanes
 * ("Make a workshop with Ideas, Pilot and Done" or "columns: …"); typed steps (→ or ->); a list (the lines
 * or comma items they wrote, as cards on a team board, whatever words are in them); a keyword that names a
 * job, titled with their words; else a team board with the one phrase as its title and first card.
 * `route` names which.
 */
export function resolveFirstText(input) {
  const text = withHeading(input)
  if (!text || !fitsWords(text)) throw new Error(`Say it in up to ${WORDS_SAID} characters.`)
  const brief = text.replace(/(?<!\s)\s*\n\s*/g, ' '), more = wantsMore(text)
  if (BRIEF_OPENER.test(brief) && (briefFits(brief) || BARE_BRIEF.test(brief))) return { route: 'brief', key: 'text.brief', title: null, board: { kind: 'brief', brief, dated: /^(?:plan\s+a\s+launch|make\s+a\s+launch\s+plan)/i.test(brief) } }
  if (!more && LANES_OPENER.test(brief)) return { route: 'lanes', key: 'text.lanes', title: null, board: { kind: 'lanes', brief } }
  const columns = more ? null : COLUMNS.exec(brief)
  if (columns && /,|\band\b/i.test(columns[1])) return { route: 'lanes', key: 'text.lanes', title: null, board: { kind: 'lanes', brief: 'Make a workshop with ' + columns[1].replace(/\.$/, '') } }
  if (!more && /→|->/.test(text)) return { route: 'steps', key: 'text.steps', title: null, board: { kind: 'steps', brief: text } }
  // A kind they name wins over the topic's words (start-kind.mjs): "A mind map for our team offsite: goals, agenda,
  // budget" is a mind map of those, never a board of them. A drawing they name (a mind map, flowchart, org chart,
  // timeline, Gantt chart, presentation) opens the slate with their words and Ask Slatebox, which draws it; a retro
  // is the retro board; a kanban is the team board, with their list as its cards.
  // Two kinds named at once ("a kanban and a mind map for the launch") is a mix the agent plans, never only the first.
  const kind = mixedKinds(text) ? { id: 'mixed', board: 'slate' } : namedKind(text)
  const asked = more || (!kind && asksOf(input))
  // eslint-disable-next-line no-nested-ternary
  const items = kind?.id === 'kanban' ? kanbanItems(text) : kind ? headedItems(text) : asked ? [] : itemsOf(text)
  const named = columnsOf(text, kind, asked)
  if (named?.columns) return { route: 'lanes', key: 'text.lanes', title: headingOf(text) || null, board: { kind: 'lanes', brief: 'Make a workshop with ' + named.columns.join(', ') } }
  if (named?.doubt) return { route: 'phrase', key: 'text.phrase', title: titled(text), board: null }
  // a list longer than a board opens with is the agent's to lay out, whole: no item is left out in silence
  if (!['slate', 'infographic'].includes(kind?.board) && Math.max(items.length, headedItems(text).length) > LIST_MOST) return { route: 'phrase', key: 'text.phrase', title: titled(text), board: null }
  if (kind?.id === 'kanban' && items.length > 1) return { route: 'list', key: 'text.list', title: headingOf(text) || 'Our board', kind: kind.id, board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...items) } }
  // an infographic (or a comparison) they name is made by the agent from their words, never a board of their commas
  if (kind?.board === 'slate' || kind?.board === 'infographic') return { route: 'named', key: `text.named.${kind.id}`, kind: kind.id, title: titled(text), board: null }
  if (kind?.id === 'retro') return { route: 'keyword', key: 'text.lookback.team', plan: 'lookback.team', job: 'lookback', with: 'team', kind: kind.id, title: titled(text) }
  if (kind?.id === 'kanban') return { route: 'keyword', key: 'text.week.team', plan: 'week.team', job: 'week', with: 'team', kind: kind.id, title: titled(text) }
  // "X: a, b, c" is the kind X names with a, b and c as its items (PROD v2.13.1 walk, 2026-12-06: "A roadmap for Q1: research,
  // design, build, launch" made the generic board, its first card "A roadmap for Q1: research"): a roadmap is the roadmap
  // board with their items as its cards; any other heading titles the board, and is never one of its cards.
  const headed = headingOf(text) && !(asked && !roadmapNamed(text)) ? headedItems(text) : []
  if (roadmapNamed(text)) {
    if (headingOf(text) && headed.length > 1) return { route: 'keyword', key: 'text.roadmap', plan: 'roadmap', job: 'plan', with: null, title: headingOf(text), items: headed }
  } else if (headingOf(text) && headed.length > 1) {
    return { route: 'list', key: 'text.list', title: headingOf(text), board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...headed) } }
  } else if (items.length > 1) return { route: 'list', key: 'text.list', title: 'Our board', board: { kind: 'preset', preset: 'team-board', lanes: FOUR_LANES, cards: cards('todo', ...items) } }
  // a request that says what it wants in it opens with their words, never with a stock board of somebody else's numbers
  const found = asked ? null : KEYWORDS.find(([pattern]) => pattern.test(text))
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
  const text = tidy(input)
  const named = tidy(title) || text.split('\n')[0]
  const found = text ? KEYWORDS.find(([pattern]) => pattern.test(text)) : null
  const key = found?.[1] ?? (orTeam ? 'week.team' : null)
  if (!key) return null
  const [job, withId] = KEYWORD_JOB[key] ?? key.split('.')
  const plan = clone(PLANS[key])
  return withSteps({ ...plan, key: 'fallback.' + key, route: 'keyword', job, with: withId ?? null, title: named ? titled(named) : plan.title, ...(text && { creationBrief: text }) }, text)
}

/** The whole plan a fallback names ({ key: 'fallback.<plan>', title }), for the server to build; null for any other key. */
export function fallbackPlanOf(picked) {
  const name = /^fallback\.(.+)$/.exec(String(picked?.key ?? ''))?.[1]
  if (!name || !Object.hasOwn(PLANS, name)) return null
  const [job, withId] = KEYWORD_JOB[name] ?? name.split('.')
  const plan = clone(PLANS[name])
  const title = typeof picked.title === 'string' && picked.title.trim() ? titled(picked.title) : plan.title
  return withSteps({ ...plan, key: picked.key, route: 'keyword', job, with: withId ?? null, title }, title)
}

/**
 * Whether their own words open a board at once ('structured': a launch, pipeline or budget brief, lanes or columns,
 * typed steps, a list) or a conversation with the agent first ('talk': everything else, a job's keywords included,
 * so "track our hiring pipeline" is talked through rather than given a stock board). Pure; no agent call.
 */
export function textRoute(input) {
  const text = withHeading(input)
  if (!text) return 'talk'
  const brief = text.replace(/(?<!\s)\s*\n\s*/g, ' ')
  if (briefFits(brief)) return 'structured'
  if (wantsMore(text)) return 'talk'
  if (LANES_OPENER.test(brief)) return 'structured'
  const columns = COLUMNS.exec(brief)
  if (columns && /,|\band\b/i.test(columns[1])) return 'structured'
  if (/→|->/.test(text)) return 'structured'
  // a kind they name wins over a list's shape: only a kanban of their list is built at once
  if (mixedKinds(text)) return 'talk'
  const kind = namedKind(text), named = columnsOf(text, kind, !kind && asksOf(input))
  if (named) return named.columns ? 'structured' : 'talk'
  if (kind) return kind.id === 'kanban' && kanbanItems(text).length > 1 ? 'structured' : 'talk'
  // a roadmap of their items ("A roadmap for Q1: research, design, build, launch") is built at once; a roadmap with no
  // heading for its list is talked through, never a board of its commas
  if (roadmapNamed(text)) return headingOf(text) && headedItems(text).length > 1 ? 'structured' : 'talk'
  if (asksOf(input)) return 'talk'
  return itemsOf(text).length > 1 || (headingOf(text) && headedItems(text).length > 1) ? 'structured' : 'talk'
}

// The first lane a lanes brief names ("Make a workshop with Ideas, Pilot and Done" → Ideas).
const firstLaneOf = brief => (/\b(?:with|using)\s+(?:lanes?[: ]+)?(.+)$/i.exec(brief)?.[1] ?? 'To do').split(/\s*(?:,|\band\b)\s*/i)[0].trim()

/**
 * The plan for their own words: a job's plan (keywords) with their title, or a plan of its own.
 * `creationBrief` is what Ask Slatebox says they asked for.
 */
export function firstTextPlan(input) {
  return withSteps(textPlan(input), input)
}
// "one column at a time", "no skipping of columns": then a card of their board can't go straight to another column.
// The words must be about columns, in one part of a sentence: "Don't skip lunch" and "one step at a time" are tasks. "No skipping" alone counts
// only before the list, where they say what the board is.
const COLUMN = /(?<!\p{L})(?:columns?|lanes?|spalten?|columnas?|colonnes?|colunas?)(?!\p{L})/iu
const SKIPS = /(?<!\p{L})(?:skip|jump|leap|überspring|übersprung|salt[aeo]|saut|pul[ae])\p{L}*/iu, NEVER = /(?<!\p{L})(?:no|not|never|without|cannot|\p{L}+n[’']t|keine?|nicht|nie|ohne|sin|nunca|sans|pas|jamais|sem|não)(?!\p{L})/iu
const ONE_ON = /(?<!\p{L})(?:(?:one|a|single|1) (?:column|lane) at a time|(?:column|lane) by (?:column|lane)|eine spalte (?:nach der anderen|auf einmal|weiter)|spalte für spalte|una columna (?:a la|cada) vez|de columna en columna|une colonne à la fois|colonne par colonne|uma coluna (?:por|de cada) vez|coluna (?:a|por) coluna)(?!\p{L})/iu
// ("write the next column" is a task: it must be cards that go there)
const CARDS_ON = /(?<!\p{L})(?:cards?|karten?)(?!\p{L}).*(?<!\p{L})(?:next (?:column|lane)|nächste spalte)(?!\p{L})/iu
const BARE = /^(?:.*\s)?(?:(?:no|without) skipping(?: ahead)?|one (?:step|stage) at a time|ohne überspringen|sin saltar(?:se)?|sans sauter|sem (?:pular|saltar))$/iu
const oneAtATime = (text, heading) => text.split(/[.,;:!?()\n]+/).some(part => ONE_ON.test(part) || CARDS_ON.test(part) || (COLUMN.test(part) && SKIPS.test(part) && NEVER.test(part))) ||
  heading.split(/[,;.()]/).some(part => BARE.test(part.trim()))
/** Whether they ask that cards never skip a column. */
export const cardsKeepSteps = text => oneAtATime(tidy(text), tidy(text))
// (what is said before the list; all of it where they wrote no list)
const headOf = (plan, text) => (plan.route === 'keyword' ? text : text.includes(':') ? text.split(':')[0] : '')
const withSteps = (plan, words) => (plan?.board?.preset === 'team-board' && oneAtATime(tidy(words), headOf(plan, tidy(words))) ? { ...plan, board: { ...plan.board, oneAtATime: true } } : plan)

function textPlan(input) {
  const read = resolveFirstText(input)
  const creationBrief = tidy(input)
  if (read.route === 'keyword' && read.items) {
    // the roadmap of their items: the first is Now, the next two Next (it holds 3, and one place stays free for the first drag), the rest Later
    const plan = clone(PLANS[read.plan])
    const [now, ...rest] = read.items
    plan.board.cards = [...cards('now', now), ...cards('next', ...rest.slice(0, 2)), ...cards('later', ...rest.slice(2))]
    plan.starters = [edit('Add Faster search to Now', 'Faster search'), ...(rest[0] ? [edit('Move ' + rest[0] + ' to Now', rest[0])] : []), ADD_TEAM]
    return { ...plan, key: read.key, route: read.route, job: read.job, with: read.with, title: read.title, creationBrief }
  }
  if (read.route === 'keyword') {
    return { ...clone(PLANS[read.plan]), key: read.key, route: read.route, job: read.job, with: read.with, title: read.title, creationBrief }
  }
  // their words, no board: the slate opens with them as its first note, and Ask Slatebox takes it from there
  if (!read.board) {
    return { key: read.key, route: read.route, job: null, with: null, title: read.title, board: null, creationBrief, starters: [], share: null }
  }
  const lanes = read.board.kind === 'preset'
  return {
    key: read.key, route: read.route, job: null, with: null, title: read.title, board: read.board, creationBrief,
    starters: read.board.kind === 'steps' ? [starter('Add Review after ' + read.board.brief.split(/→|->/)[0].trim(), 'Review', 'steps'), ADD_TEAM, ADD_NNL]
      : lanes ? [edit('Add Book the team lunch to To do', 'Book the team lunch'), edit('Add a column called Blocked', 'Blocked'), ADD_RETRO]
      : read.board.kind === 'lanes' ? [edit('Add a card called Call three customers to ' + firstLaneOf(read.board.brief), 'Call three customers'), edit('Rename the board to Team board', 'Team board'), ADD_RETRO]
      : [edit('Rename the board to Spring plan', 'Spring plan'), ADD_RETRO, ADD_TEAM],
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
