// The infographics Slatebox puts in the library (owner 2026-12-06: "/infographics ... publicly searchable and
// copyable"), as infographic content (infographics/schema.mjs CONTENT_SCHEMA): every number a fact with its source,
// compiled at start by the same compiler a person's infographic uses (server/library/infographic-showcase.mjs), so a
// copy is an ordinary editable infographic.
//
// HELD until the owner says so (the catalog decks' rule, library-decks/index.mjs): production and self-hosted servers
// do not seed a held one, and unpublish one that was published; a preview server (dev, test, stage) seeds every one
// so each can be walked there first. Drop a slug from HELD_LIBRARY_INFOGRAPHICS to publish it everywhere.
//
// Sources were read 2026-12-06. Topics are ones teams look up: protocols, security frameworks, ways of working.
import { POSTERS } from './posters.mjs'
import { PREVIEW_ENVS } from '../learn/library-courses/index.mjs'

const url = (ref, title) => ({ kind: 'url', ref, title })
const fact = (id, text, display, source, extra = {}) => ({ id, text, display, source, status: 'sourced', ...extra })
const ref = (id) => ({ fact: id })

// ─── How MCP works ─────────────────────────────────────────────────
const MCP_SPEC = url('https://modelcontextprotocol.io/specification/2025-06-18', 'MCP specification (2025-06-18)')
const MCP_NEWS = url('https://www.anthropic.com/news/model-context-protocol', 'Anthropic: Introducing MCP (2024)')

export const HOW_MCP_WORKS = {
  slug: 'how-mcp-works',
  title: 'How MCP works',
  summary: 'The Model Context Protocol on one page: who talks to whom, what a server offers and how messages travel. Sources cited.',
  description: 'An infographic of the Model Context Protocol (MCP): the host, client and server roles, the three things a server offers (tools, resources and prompts), the two standard transports, and one request from question to answer. Every number cites the specification.',
  tags: ['mcp', 'model context protocol', 'agents', 'ai', 'llm', 'tools', 'json-rpc', 'protocol'],
  category: 'learn',
  look: { styleId: 'bold-navy', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Agents, explained',
    title: 'How MCP works',
    subtitle: 'One open way for agents to use your tools.',
    keyMessage: 'An MCP server offers tools, resources and prompts; any MCP client can use them over JSON-RPC.',
    lang: 'en-US',
    facts: [
      fact('f-year', 'Year Anthropic open-sourced the Model Context Protocol', 'Nov 2024', MCP_NEWS, { value: 2024 }),
      fact('f-primitives', 'Kinds of things an MCP server offers: tools, resources and prompts', '3', MCP_SPEC, { value: 3 }),
      fact('f-transports', 'Standard transports: stdio and Streamable HTTP', '2', url('https://modelcontextprotocol.io/specification/2025-06-18/basic/transports', 'MCP spec: Transports'), { value: 2 }),
      fact('f-rpc', 'Message format every MCP message uses', 'JSON-RPC 2.0', url('https://modelcontextprotocol.io/specification/2025-06-18/basic', 'MCP spec: Base protocol')),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'An agent sends a request through one MCP connection to three tools and receives the result back.', sceneId: 'tool-protocol', mode: 'vector' } },
      { id: 'numbers', kind: 'stat', heading: 'The protocol in numbers', icon: 'code', data: { items: [
        { label: 'things a server offers', note: 'tools, resources, prompts', value: ref('f-primitives'), icon: 'gear' },
        { label: 'standard transports', note: 'stdio and Streamable HTTP', value: ref('f-transports'), icon: 'swap' },
        { label: 'every message', note: 'requests, results, notices', value: ref('f-rpc'), icon: 'chat' },
        { label: 'open-sourced', note: 'by Anthropic, as an open standard', value: ref('f-year'), icon: 'rocket' },
      ] } },
      { id: 'flow', kind: 'process', heading: 'One request, start to finish', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Connect', note: 'One client per server.', icon: 'laptop' },
        { label: 'Discover', note: 'List the server’s tools.', icon: 'search' },
        { label: 'Decide', note: 'The model picks one.', icon: 'lightbulb' },
        { label: 'Call', note: 'Send tools/call.', icon: 'bolt' },
        { label: 'Answer', note: 'Result back to chat.', icon: 'check' },
      ] } },
      { id: 'roles', kind: 'comparison', heading: 'Who does what', icon: 'users', data: {
        columns: [{ label: 'Host' }, { label: 'Client' }, { label: 'Server' }],
        rows: [
          { label: 'Talks to the person', cells: [{ mark: 'yes' }, { mark: 'no' }, { mark: 'no' }] },
          { label: 'Holds one connection', cells: [{ mark: 'no' }, { mark: 'yes' }, { mark: 'yes' }] },
          { label: 'Offers tools and data', cells: [{ mark: 'no' }, { mark: 'no' }, { mark: 'yes' }] },
          { label: 'Runs the model', cells: [{ mark: 'yes' }, { mark: 'no' }, { mark: 'no' }] },
        ],
      } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── Incident response life cycle (NIST) ───────────────────────────
const NIST_R2 = url('https://csrc.nist.gov/pubs/sp/800/61/r2/final', 'NIST SP 800-61 Rev. 2')
const NIST_R3 = url('https://csrc.nist.gov/pubs/sp/800/61/r3/final', 'NIST SP 800-61 Rev. 3')
const CSF2 = url('https://www.nist.gov/cyberframework', 'NIST Cybersecurity Framework 2.0')

export const INCIDENT_RESPONSE = {
  slug: 'incident-response-life-cycle-nist',
  title: 'The incident response life cycle (NIST)',
  summary: 'NIST’s four incident response phases, what each one means in practice, and how Rev. 3 ties them to CSF 2.0. Sources cited.',
  description: 'An infographic of incident response as NIST SP 800-61 describes it: the four phases of Rev. 2 (preparation; detection and analysis; containment, eradication and recovery; post-incident activity), the guide’s history, and the six CSF 2.0 functions Rev. 3 maps it to.',
  tags: ['incident response', 'nist', 'sp 800-61', 'security', 'csf', 'soc', 'on-call', 'cybersecurity'],
  category: 'plan',
  look: { styleId: 'civic-serif', layout: 'bands', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Security, on one page',
    title: 'The incident response life cycle',
    subtitle: 'How NIST says to prepare, respond and learn.',
    keyMessage: 'Response is a loop: what you learn after an incident feeds how you prepare for the next one.',
    lang: 'en-US',
    facts: [
      fact('f-phases', 'Phases in the NIST SP 800-61 Rev. 2 incident response life cycle', '4', NIST_R2, { value: 4 }),
      fact('f-functions', 'Functions in the NIST Cybersecurity Framework 2.0', '6', CSF2, { value: 6 }),
      fact('f-rev3', 'Year NIST published SP 800-61 Rev. 3', '2025', NIST_R3, { value: 2025 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Teams prepare, detect an incident, recover, then feed lessons into preparation.', sceneId: 'response-cycle', mode: 'vector' } },
      { id: 'cycle', kind: 'process', heading: 'The four phases', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Preparation', note: 'Plans, contacts, tools, practice.', icon: 'clipboard' },
        { label: 'Detection and analysis', note: 'Spot it, confirm it, size it up.', icon: 'search' },
        { label: 'Contain and recover', note: 'Contain, eradicate, recover.', icon: 'shield' },
        { label: 'Post-incident activity', note: 'Lessons learned feed preparation.', icon: 'lightbulb' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'Numbers that frame it', icon: 'flag', data: { items: [
        { label: 'life cycle phases', note: 'SP 800-61 Rev. 2', value: ref('f-phases') },
        { label: 'CSF 2.0 functions', note: 'from Govern to Recover', value: ref('f-functions') },
        { label: 'Rev. 3 published', note: 'maps response to CSF 2.0', value: ref('f-rev3') },
      ] } },
      { id: 'history', kind: 'timeline', heading: 'The guide over time', icon: 'calendar', data: { orientation: 'horizontal', events: [
        { when: '2004', label: 'First edition', note: 'SP 800-61' },
        { when: '2008', label: 'Rev. 1' },
        { when: '2012', label: 'Rev. 2', note: 'the four-phase cycle' },
        { when: '2025', label: 'Rev. 3', note: 'tied to CSF 2.0' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── The SOC 2 path in 8 steps ─────────────────────────────────────
const AICPA_TSC = { kind: 'document', title: 'AICPA, 2017 Trust Services Criteria (revised points of focus, 2022)' }
const AICPA_SOC2 = { kind: 'document', title: 'AICPA, SOC 2 Guide: reporting on controls at a service organization' }

export const SOC2_PATH = {
  slug: 'soc-2-path-in-8-steps',
  title: 'The SOC 2 path in 8 steps',
  summary: 'From scoping to a Type II report: the eight steps most teams take to SOC 2, and the five criteria auditors test. Sources cited.',
  description: 'An infographic of the road to a SOC 2 report: scope, criteria, gap assessment, policies, controls, evidence, a Type I report and a Type II report over a period. It lists the five Trust Services Criteria categories and which one every report includes.',
  tags: ['soc 2', 'compliance', 'audit', 'security', 'trust services criteria', 'aicpa', 'type ii', 'startup'],
  category: 'plan',
  look: { styleId: 'editorial', layout: 'road', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Compliance, mapped',
    title: 'The SOC 2 path in 8 steps',
    subtitle: 'From scoping to a report you can send.',
    keyMessage: 'Security is in every SOC 2 report; Type II proves your controls worked over a period, not just on one day.',
    lang: 'en-US',
    facts: [
      fact('f-categories', 'Trust Services Criteria categories: security, availability, processing integrity, confidentiality, privacy', '5', AICPA_TSC, { value: 5 }),
      fact('f-required', 'Categories every SOC 2 report includes (security, the common criteria)', '1', AICPA_TSC, { value: 1 }),
      fact('f-types', 'Kinds of SOC 2 report: Type I (design, at a point in time) and Type II (operating, over a period)', '2', AICPA_SOC2, { value: 2 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'An auditor checks multiple pieces of evidence before issuing a report.', sceneId: 'audit-evidence', mode: 'vector' } },
      { id: 'steps', kind: 'process', heading: 'The path', icon: 'flag', data: { numbered: true, steps: [
        { label: 'Scope', note: 'Which systems, people and data the report covers.', icon: 'target' },
        { label: 'Pick criteria', note: 'Security, plus any of the other four you need.', icon: 'check' },
        { label: 'Gap assessment', note: 'Compare what you do today with the criteria.', icon: 'search' },
        { label: 'Write policies', note: 'Access, change, vendors, incidents and more.', icon: 'document' },
        { label: 'Put controls in place', note: 'Reviews, logging, backups, onboarding.', icon: 'lock' },
        { label: 'Collect evidence', note: 'Tickets, screenshots and logs, as you go.', icon: 'clipboard' },
        { label: 'Type I report', note: 'Optional: controls are designed well, on one date.', icon: 'gavel' },
        { label: 'Type II report', note: 'Controls worked over the whole audit period.', icon: 'trophy' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'What auditors test', icon: 'shield', data: { items: [
        { label: 'categories an auditor can test', note: 'security, availability, processing integrity, confidentiality, privacy', value: ref('f-categories'), icon: 'grid' },
        { label: 'category every report must include', note: 'security: the common criteria', value: ref('f-required'), icon: 'lock' },
        { label: 'kinds of report to choose from', note: 'Type I on one date; Type II over a period', value: ref('f-types'), icon: 'document' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── What an LLM eval is ───────────────────────────────────────────
export const LLM_EVALS = {
  slug: 'what-an-llm-eval-is',
  title: 'What an LLM eval is',
  summary: 'How teams test a language model feature: the loop, the ways to grade answers, and three well-known benchmarks by size. Sources cited.',
  description: 'An infographic of LLM evaluation: a fixed set of examples, a grader and a score you track as you change prompts and models. It compares graders (exact match, unit tests, a model as judge, people) and sizes three public benchmarks (MMLU, HumanEval, GSM8K) from their papers.',
  tags: ['llm', 'evals', 'evaluation', 'ai', 'benchmark', 'testing', 'mmlu', 'humaneval', 'gsm8k'],
  category: 'learn',
  look: { styleId: 'friendly', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Models, tested',
    title: 'What an LLM eval is',
    subtitle: 'Fixed examples, a grader, a score that moves.',
    keyMessage: 'An eval turns “it seems better” into a number you can trust before you ship a prompt or model change.',
    lang: 'en-US',
    facts: [
      fact('f-mmlu', 'Tasks (subjects) in the MMLU benchmark', '57 tasks', url('https://arxiv.org/abs/2009.03300', 'Hendrycks et al., Measuring Massive Multitask Language Understanding (2020)'), { value: 57 }),
      fact('f-humaneval', 'Programming problems in the HumanEval benchmark', '164 problems', url('https://arxiv.org/abs/2107.03374', 'Chen et al., Evaluating Large Language Models Trained on Code (2021)'), { value: 164 }),
      fact('f-gsm8k', 'Grade school math word problems in GSM8K', '8.5K problems', url('https://arxiv.org/abs/2110.14168', 'Cobbe et al., Training Verifiers to Solve Math Word Problems (2021)'), { value: 8500 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Pass a fixed test set through a model and inspect the example the grader flagged.', sceneId: 'eval-grader', mode: 'vector' } },
      { id: 'loop', kind: 'process', heading: 'The eval loop', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Pick the job', note: 'One task to get right.', icon: 'target' },
        { label: 'Gather examples', note: 'Real inputs and answers.', icon: 'clipboard' },
        { label: 'Choose a grader', note: 'Rules, a model or people.', icon: 'scale' },
        { label: 'Run and score', note: 'On every change.', icon: 'bolt' },
        { label: 'Read the misses', note: 'Failures tell you what to fix next.', icon: 'search' },
      ] } },
      { id: 'graders', kind: 'comparison', heading: 'Ways to grade an answer', icon: 'check', data: {
        columns: [{ label: 'Exact match' }, { label: 'Unit tests' }, { label: 'Model judge', highlight: true }, { label: 'People' }],
        rows: [
          { label: 'Cost to run', cells: [{ mark: 'text', text: 'Low' }, { mark: 'text', text: 'Low' }, { mark: 'text', text: 'Some' }, { mark: 'text', text: 'High' }] },
          { label: 'Open-ended answers', cells: [{ mark: 'text', text: 'No' }, { mark: 'text', text: 'Code only' }, { mark: 'text', text: 'Yes' }, { mark: 'text', text: 'Yes' }] },
          { label: 'Same score every run', cells: [{ mark: 'text', text: 'Yes' }, { mark: 'text', text: 'Yes' }, { mark: 'text', text: 'Mostly' }, { mark: 'text', text: 'No' }] },
        ],
      } },
      { id: 'benchmarks', kind: 'stat', heading: 'Public benchmarks, by size', icon: 'book', data: { items: [
        { label: 'MMLU', note: 'knowledge across many fields', value: ref('f-mmlu') },
        { label: 'HumanEval', note: 'write a function that passes tests', value: ref('f-humaneval') },
        { label: 'GSM8K', note: 'multi-step arithmetic in words', value: ref('f-gsm8k') },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── OKRs vs KPIs ──────────────────────────────────────────────────
const REWORK = url('https://rework.withgoogle.com/en/guides/set-goals-with-okrs', 'Google re:Work: Set goals with OKRs')
const WHAT_MATTERS = url('https://www.whatmatters.com/faqs/okr-meaning-definition-example', 'What Matters: OKR meaning, definition and examples')

export const OKRS_VS_KPIS = {
  slug: 'okrs-vs-kpis',
  title: 'OKRs vs KPIs',
  summary: 'Goals you reach for versus numbers you keep healthy: how OKRs and KPIs differ, and how they work together. Sources cited.',
  description: 'An infographic comparing objectives and key results (OKRs) with key performance indicators (KPIs): what each is for, how often it changes, how it is scored, and how a KPI that slips becomes next quarter’s OKR. With Google’s guidance on scoring stretch goals.',
  tags: ['okr', 'okrs', 'kpi', 'kpis', 'goals', 'metrics', 'planning', 'strategy', 'management'],
  category: 'track',
  look: { styleId: 'friendly', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Goals, compared',
    title: 'OKRs vs KPIs',
    subtitle: 'OKRs move you somewhere new. KPIs tell you the business is still healthy.',
    keyMessage: 'Track KPIs all the time; set OKRs each quarter for the few changes that matter most.',
    lang: 'en-US',
    facts: [
      fact('f-google', 'Year John Doerr brought OKRs to Google', '1999', WHAT_MATTERS, { value: 1999 }),
      fact('f-sweet', 'Google’s sweet spot for an OKR score', '60–70%', REWORK, { value: 60, unit: '%' }),
      fact('f-kr', 'Key results per objective that John Doerr’s team suggests', '3–5', WHAT_MATTERS, { value: 3 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Aim for a target with an OKR and monitor ongoing performance on a KPI gauge.', sceneId: 'goal-signal', mode: 'vector' } },
      { id: 'compare', kind: 'comparison', heading: 'Side by side', icon: 'scale', data: {
        columns: [{ label: 'OKR', highlight: true }, { label: 'KPI' }],
        rows: [
          { label: 'What it is', cells: [{ mark: 'text', text: 'A goal and how you’ll know' }, { mark: 'text', text: 'A health number' }] },
          { label: 'Changes', cells: [{ mark: 'text', text: 'Every quarter' }, { mark: 'text', text: 'Rarely' }] },
          { label: 'Meant to stretch', cells: [{ mark: 'yes' }, { mark: 'no' }] },
          { label: 'Missing it is fine', cells: [{ mark: 'partial' }, { mark: 'no' }] },
          { label: 'Watched all year', cells: [{ mark: 'no' }, { mark: 'yes' }] },
        ],
      } },
      { id: 'sweet', kind: 'ring', heading: 'A good stretch score', icon: 'target', data: { items: [
        { label: 'of a key result reached is Google’s sweet spot', note: 'Hitting 100% every time means the goal was too easy. Keep key results few, and each one measurable.', value: ref('f-sweet'), icon: 'flag' },
      ] } },
      { id: 'together', kind: 'process', heading: 'How they work together', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Watch KPIs', note: 'Revenue, churn, uptime.', icon: 'search' },
        { label: 'One slips', note: 'Churn rises two quarters.', icon: 'warning' },
        { label: 'Set an OKR', note: 'Keep customers; 3 key results.', icon: 'target' },
        { label: 'Back to a KPI', note: 'Fixed, it is watched again.', icon: 'check' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── A sprint, one page ────────────────────────────────────────────
const SCRUM = url('https://scrumguides.org/scrum-guide.html', 'The 2020 Scrum Guide')

export const SPRINT_ONE_PAGE = {
  slug: 'a-sprint-one-page',
  title: 'A sprint, one page',
  summary: 'The Scrum sprint at a glance: its events, their time limits, and who is accountable for what, from the 2020 Scrum Guide. Sources cited.',
  description: 'An infographic of one Scrum sprint: planning, daily scrums, the review and the retrospective, each with its time box for a one-month sprint, plus the three accountabilities and three artifacts the 2020 Scrum Guide names.',
  tags: ['scrum', 'sprint', 'agile', 'retrospective', 'sprint planning', 'standup', 'daily scrum', 'teams'],
  category: 'meetings',
  look: { styleId: 'friendly', layout: 'bands', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Ways of working',
    title: 'A sprint, one page',
    subtitle: 'Every Scrum event and its time box.',
    keyMessage: 'A sprint is one month or less, and every meeting in it has a time box.',
    lang: 'en-US',
    facts: [
      fact('f-length', 'Longest a sprint may be', '1 month', SCRUM, { value: 1 }),
      fact('f-plan', 'Sprint Planning time box for a one-month sprint, hours', '8 h', SCRUM, { value: 8, unit: 'h' }),
      fact('f-review', 'Sprint Review time box for a one-month sprint, hours', '4 h', SCRUM, { value: 4, unit: 'h' }),
      fact('f-retro', 'Sprint Retrospective time box for a one-month sprint, hours', '3 h', SCRUM, { value: 3, unit: 'h' }),
      fact('f-daily', 'Daily Scrum time box, minutes', '15 min', SCRUM, { value: 15, unit: 'min' }),
      fact('f-roles', 'Accountabilities in a Scrum Team: Product Owner, Scrum Master, Developers', '3', SCRUM, { value: 3 }),
      fact('f-artifacts', 'Scrum artifacts: Product Backlog, Sprint Backlog, Increment', '3', SCRUM, { value: 3 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Only selected backlog items enter the sprint loop and combine into a finished increment.', sceneId: 'sprint-scope', mode: 'vector' } },
      { id: 'events', kind: 'timeline', heading: 'Inside one sprint', icon: 'calendar', data: { orientation: 'horizontal', events: [
        { when: 'Day 1', label: 'Sprint Planning', note: 'Why, what and how for this sprint.', value: ref('f-plan') },
        { when: 'Every day', label: 'Daily Scrum', note: 'Inspect progress, adapt the plan.', value: ref('f-daily') },
        { when: 'Near the end', label: 'Sprint Review', note: 'Show the work, adjust the backlog.', value: ref('f-review') },
        { when: 'Last', label: 'Retrospective', note: 'Improve how the team works.', value: ref('f-retro') },
      ] } },
      { id: 'team', kind: 'stat', heading: 'The team and its tools', icon: 'users', data: { items: [
        { label: 'longest sprint', note: 'shorter is fine', value: ref('f-length') },
        { label: 'accountabilities', note: 'Product Owner, Scrum Master, Developers', value: ref('f-roles') },
        { label: 'artifacts', note: 'Product Backlog, Sprint Backlog, Increment', value: ref('f-artifacts') },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'Time boxes are maximums for a one-month sprint; shorter sprints usually take less.', sources: true, credit: true } },
    ],
  },
}

// ─── The four DORA keys ────────────────────────────────────────────
const DORA = url('https://dora.dev/guides/dora-metrics-four-keys/', 'DORA: The four keys')

export const DORA_FOUR_KEYS = {
  slug: 'dora-four-keys',
  title: 'The four DORA keys',
  summary: 'The four software delivery metrics DORA’s research uses: two for speed, two for stability, and what each one measures. Sources cited.',
  description: 'An infographic of the DORA software delivery metrics: deployment frequency and change lead time (throughput), change failure rate and failed deployment recovery time (stability), what each measures, and why speed and stability go together.',
  tags: ['dora', 'devops', 'metrics', 'deployment frequency', 'lead time', 'change failure rate', 'mttr', 'engineering'],
  category: 'track',
  look: { styleId: 'editorial', layout: 'grid', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Engineering, measured',
    title: 'The four DORA keys',
    subtitle: 'Four numbers for how well a team ships.',
    keyMessage: 'Speed and stability are not a trade-off: teams that ship often also tend to fail less and recover faster.',
    lang: 'en-US',
    facts: [
      fact('f-keys', 'Software delivery metrics DORA calls the four keys', '4', DORA, { value: 4 }),
      fact('f-throughput', 'Of the four keys, metrics of throughput', '2', DORA, { value: 2 }),
      fact('f-stability', 'Of the four keys, metrics of stability', '2', DORA, { value: 2 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Four gauges separate deployment frequency, elapsed time, failures and recovery.', sceneId: 'delivery-signals', mode: 'vector' } },
      { id: 'keys', kind: 'process', heading: 'The four keys: two for speed, two for stability', icon: 'gear', data: { numbered: false, ordered: false, steps: [
        { label: 'Deployment frequency', note: 'Speed: how often you ship.', icon: 'rocket' },
        { label: 'Change lead time', note: 'Speed: commit to production.', icon: 'clock' },
        { label: 'Change failure rate', note: 'Stability: deploys that need a fix.', icon: 'warning' },
        { label: 'Recovery time', note: 'Stability: failed deploy to healthy.', icon: 'refresh' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'Two of each', icon: 'scale', data: { items: [
        { label: 'keys in all', note: 'read together, never one alone', value: ref('f-keys') },
        { label: 'for speed', note: 'how fast changes reach people', value: ref('f-throughput') },
        { label: 'for stability', note: 'how safely they get there', value: ref('f-stability') },
      ] } },
      { id: 'start', kind: 'process', heading: 'Start measuring', icon: 'rocket', data: { numbered: true, steps: [
        { label: 'Pick one service', note: 'One team, one pipeline to start.', icon: 'target' },
        { label: 'Measure the four', note: 'From deploy logs and incidents.', icon: 'search' },
        { label: 'Find the slowest step', note: 'Reviews, tests or releases.', icon: 'clock' },
        { label: 'Improve, then remeasure', note: 'Compare the team with itself.', icon: 'refresh' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── Color contrast, WCAG at a glance ──────────────────────────────
const WCAG_MIN = url('https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html', 'W3C: Understanding SC 1.4.3 Contrast (Minimum)')
const WCAG_ENH = url('https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html', 'W3C: Understanding SC 1.4.6 Contrast (Enhanced)')
const WCAG_NONTEXT = url('https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html', 'W3C: Understanding SC 1.4.11 Non-text Contrast')

export const WCAG_CONTRAST = {
  slug: 'wcag-color-contrast-at-a-glance',
  title: 'Color contrast at a glance (WCAG)',
  summary: 'The contrast ratios WCAG asks for, for body text, large text and interface parts, at levels AA and AAA. Sources cited.',
  description: 'An infographic of WCAG 2.2 color contrast: 4.5:1 for body text and 3:1 for large text at level AA, 7:1 and 4.5:1 at AAA, and 3:1 for icons, borders and focus rings, with what counts as large text.',
  tags: ['accessibility', 'a11y', 'wcag', 'contrast', 'color', 'design', 'ui', 'inclusive design'],
  category: 'make',
  look: { styleId: 'civic-serif', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Accessible design',
    title: 'Color contrast at a glance',
    subtitle: 'The minimum contrast ratios WCAG 2.2 asks for, so everyone can read your work.',
    keyMessage: 'Body text needs 4.5:1 against its background; large text and interface parts need 3:1.',
    lang: 'en-US',
    facts: [
      fact('f-aa-body', 'WCAG level AA contrast for body text', '4.5:1', WCAG_MIN, { value: 4.5 }),
      fact('f-aa-large', 'WCAG level AA contrast for large text', '3:1', WCAG_MIN, { value: 3 }),
      fact('f-aaa-body', 'WCAG level AAA contrast for body text', '7:1', WCAG_ENH, { value: 7 }),
      fact('f-aaa-large', 'WCAG level AAA contrast for large text', '4.5:1', WCAG_ENH, { value: 4.5 }),
      fact('f-ui', 'WCAG level AA contrast for icons, borders and focus indicators', '3:1', WCAG_NONTEXT, { value: 3 }),
      fact('f-large', 'Smallest size that counts as large text', '18 pt', WCAG_MIN, { value: 18, unit: 'pt' }),
      fact('f-large-bold', 'Smallest bold size that counts as large text', '14 pt bold', WCAG_MIN, { value: 14, unit: 'pt' }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'The same shapes disappear in low contrast and stand out in high contrast.', sceneId: 'same-shapes', mode: 'vector' } },
      { id: 'ratios', kind: 'bar', heading: 'Minimum contrast ratio', icon: 'sun', data: { orientation: 'horizontal', highlight: 0, items: [
        { label: 'Body text, AA', value: ref('f-aa-body') },
        { label: 'Large text, AA', value: ref('f-aa-large') },
        { label: 'Body text, AAA', value: ref('f-aaa-body') },
        { label: 'Large text, AAA', value: ref('f-aaa-large') },
        { label: 'Icons and borders, AA', value: ref('f-ui') },
      ] } },
      { id: 'large', kind: 'stat', heading: 'What counts as large text', icon: 'search', data: { items: [
        { label: 'regular weight', note: 'about 24 CSS pixels', value: ref('f-large') },
        { label: 'or bold', note: 'about 18.66 CSS pixels', value: ref('f-large-bold') },
      ] } },
      { id: 'check', kind: 'process', heading: 'Check a color pair', icon: 'check', data: { numbered: true, steps: [
        { label: 'Pick the pair', note: 'Text and what sits behind it.', icon: 'pen' },
        { label: 'Measure', note: 'Any contrast checker.', icon: 'search' },
        { label: 'Compare', note: 'With the ratio above.', icon: 'scale' },
        { label: 'Fix', note: 'Darken text or lighten the page.', icon: 'refresh' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── Wave 3 (2026-12-06, owner-greenlit with no per-item review). Sources read 2026-12-06; every number a fact with
// its source; the words are ours (no source text adapted beyond a fact). Appended after the first eight so their order
// and content stay as they are.

// ─── RAG vs fine-tuning ────────────────────────────────────────────
const RAG_PAPER = url('https://arxiv.org/abs/2005.11401', 'Lewis et al., Retrieval-Augmented Generation for NLP (2020)')
const LORA_PAPER = url('https://arxiv.org/abs/2106.09685', 'Hu et al., LoRA: Low-Rank Adaptation of Large Language Models (2021)')

export const RAG_VS_FINE_TUNING = {
  slug: 'rag-vs-fine-tuning',
  title: 'RAG vs fine-tuning',
  summary: 'Two ways to make a language model fit your work: look things up at answer time, or train the model further. When each wins. Sources cited.',
  description: 'An infographic comparing retrieval-augmented generation (RAG) with fine-tuning: what each changes, how fresh its knowledge stays, whether it can cite sources, and what it costs to update, with the numbers from the RAG and LoRA papers and a simple way to choose.',
  tags: ['rag', 'retrieval-augmented generation', 'fine-tuning', 'lora', 'llm', 'ai', 'embeddings', 'agents'],
  category: 'learn',
  look: { styleId: 'editorial', layout: 'grid', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Models, tailored',
    title: 'RAG vs fine-tuning',
    subtitle: 'Look it up at answer time, or teach the model ahead of time.',
    keyMessage: 'Use RAG for knowledge that changes or must be cited; fine-tune for a style, format or skill the model should always have.',
    lang: 'en-US',
    facts: [
      fact('f-rag-year', 'Year the paper that named retrieval-augmented generation was published', '2020', RAG_PAPER, { value: 2020 }),
      fact('f-lora-params', 'How many times fewer trainable parameters LoRA needs than full fine-tuning of GPT-3 175B', '10,000', LORA_PAPER, { value: 10000 }),
      fact('f-lora-memory', 'How many times less GPU memory LoRA needs than full fine-tuning of GPT-3 175B', '3', LORA_PAPER, { value: 3 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Retrieved context accompanies a request. Training examples change the model itself.', sceneId: 'retrieve-train', mode: 'vector' } },
      { id: 'compare', kind: 'comparison', heading: 'Side by side', icon: 'scale', data: {
        columns: [{ label: 'RAG', highlight: true }, { label: 'Fine-tuning' }],
        rows: [
          { label: 'Adds new facts', cells: [{ mark: 'text', text: 'Yes, at answer time' }, { mark: 'text', text: 'Some, not reliably' }] },
          { label: 'Changes tone and format', cells: [{ mark: 'text', text: 'A little' }, { mark: 'text', text: 'Yes' }] },
          { label: 'Updates without training', cells: [{ mark: 'text', text: 'Yes' }, { mark: 'text', text: 'No' }] },
          { label: 'Can cite its sources', cells: [{ mark: 'text', text: 'Yes' }, { mark: 'text', text: 'No' }] },
        ],
      } },
      { id: 'numbers', kind: 'stat', heading: 'From the papers', icon: 'book', data: { items: [
        { label: 'RAG is named', note: 'Lewis et al.', value: ref('f-rag-year'), icon: 'search' },
        { label: 'times fewer trained weights', note: 'LoRA vs full fine-tuning', value: ref('f-lora-params'), icon: 'gear' },
        { label: 'times less GPU memory', note: 'LoRA, same comparison', value: ref('f-lora-memory'), icon: 'bolt' },
      ] } },
      { id: 'choose', kind: 'process', heading: 'How to choose', icon: 'target', data: { numbered: true, steps: [
        { label: 'Start with a prompt', note: 'Often it is enough.', icon: 'pen' },
        { label: 'Missing facts?', note: 'Add retrieval (RAG).', icon: 'database' },
        { label: 'Wrong style or skill?', note: 'Fine-tune on examples.', icon: 'refresh' },
        { label: 'Measure both', note: 'Same eval, every change.', icon: 'check' },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── How a transformer reads a sentence ────────────────────────────
const ATTENTION = url('https://arxiv.org/abs/1706.03762', 'Vaswani et al., Attention Is All You Need (2017)')
const BERT = url('https://arxiv.org/abs/1810.04805', 'Devlin et al., BERT: Pre-training of Deep Bidirectional Transformers (2018)')
const GPT3 = url('https://arxiv.org/abs/2005.14165', 'Brown et al., Language Models are Few-Shot Learners (2020)')

export const TRANSFORMER_READS = {
  slug: 'how-a-transformer-reads-a-sentence',
  title: 'How a transformer reads a sentence',
  summary: 'From words to tokens to attention to a prediction: the steps inside a transformer, with the sizes of the original model. Sources cited.',
  description: 'An infographic of how a transformer language model reads text: split it into tokens, turn each into a vector, add its position, let every token attend to the others, mix through layers, and predict what comes next. With the original model’s layers, heads and width, and three milestones from 2017 to 2020.',
  tags: ['transformer', 'attention', 'llm', 'ai', 'tokens', 'embeddings', 'gpt', 'bert', 'deep learning'],
  category: 'learn',
  look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Models, explained',
    title: 'How a transformer reads a sentence',
    subtitle: 'Every word looks at every other word, layer after layer.',
    keyMessage: 'Attention lets each token weigh every other token at once, which is why transformers read long context well.',
    lang: 'en-US',
    facts: [
      fact('f-layers', 'Layers in the encoder of the original base Transformer', '6', ATTENTION, { value: 6 }),
      fact('f-heads', 'Attention heads in the original base Transformer', '8', ATTENTION, { value: 8 }),
      fact('f-width', 'Width of each token vector in the original base Transformer', '512', ATTENTION, { value: 512 }),
      fact('f-attn', 'Year the Transformer paper was published', '2017', ATTENTION, { value: 2017 }),
      fact('f-bert', 'Year the BERT paper was published', '2018', BERT, { value: 2018 }),
      fact('f-gpt3', 'Parameters in GPT-3', '175B', GPT3, { value: 175000000000 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Thicker paths show which tokens receive more attention from the selected token.', sceneId: 'token-weights', mode: 'vector' } },
      { id: 'steps', kind: 'process', heading: 'Inside, step by step', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Split into tokens', note: 'Words and word pieces.', icon: 'grid' },
        { label: 'Embed', note: 'Each token becomes a list of numbers.', icon: 'code' },
        { label: 'Add position', note: 'So order still counts.', icon: 'map-pin' },
        { label: 'Attend', note: 'Each token weighs all the others.', icon: 'search' },
        { label: 'Mix and repeat', note: 'Through layer after layer.', icon: 'gear' },
        { label: 'Predict', note: 'The most likely next token.', icon: 'lightbulb' },
      ] } },
      { id: 'sizes', kind: 'stat', heading: 'The original, by the numbers', icon: 'book', data: { items: [
        { label: 'layers', note: 'base model encoder', value: ref('f-layers') },
        { label: 'attention heads', note: 'looking in parallel', value: ref('f-heads') },
        { label: 'numbers per token', note: 'the vector width', value: ref('f-width') },
      ] } },
      { id: 'history', kind: 'timeline', heading: 'Three milestones', icon: 'calendar', data: { orientation: 'horizontal', events: [
        { when: '2017', label: 'The Transformer', note: 'Attention Is All You Need', value: ref('f-attn') },
        { when: '2018', label: 'BERT', note: 'reads both directions', value: ref('f-bert') },
        { when: '2020', label: 'GPT-3', note: '175B parameters', value: ref('f-gpt3') },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── The phishing kill chain ───────────────────────────────────────
const IC3_2024 = url('https://www.ic3.gov/AnnualReport/Reports/2024_IC3Report.pdf', 'FBI Internet Crime Complaint Center, 2024 Internet Crime Report')
const CISA_PHISHING = url('https://www.cisa.gov/resources-tools/resources/phishing-guidance-stopping-attack-cycle-phase-one', 'CISA, NSA, FBI and MS-ISAC: Phishing Guidance: Stopping the Attack Cycle at Phase One (2023)')

export const PHISHING_KILL_CHAIN = {
  slug: 'phishing-kill-chain',
  title: 'The phishing kill chain',
  summary: 'How a phishing attack moves from research to stolen access, and where a team can break the chain at each step. Sources cited.',
  description: 'An infographic of a phishing attack as a chain: research, bait, delivery, the click, stolen sign-in, then the attacker acting as you. Each link shows the defense that breaks it, with the FBI’s 2024 count of phishing complaints and the CISA, NSA, FBI and MS-ISAC guidance on stopping it early.',
  tags: ['phishing', 'security', 'security awareness', 'mfa', 'passkeys', 'email security', 'cybersecurity', 'social engineering'],
  category: 'plan',
  look: { styleId: 'civic-serif', layout: 'road', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Security, on one page',
    title: 'The phishing kill chain',
    subtitle: 'Six links from first look to stolen access. Break any one.',
    keyMessage: 'Phishing is a chain: each link has a defense, and phishing-resistant sign-in breaks it even after someone clicks.',
    lang: 'en-US',
    facts: [
      fact('f-ic3-phish', 'Phishing and spoofing complaints to the FBI’s IC3 in 2024, the most of any type', '193,407', IC3_2024, { value: 193407 }),
      fact('f-ic3-all', 'All complaints to the FBI’s IC3 in 2024', '859,532', IC3_2024, { value: 859532 }),
      fact('f-ic3-share', 'Phishing and spoofing complaints as a share of all 2024 IC3 complaints (193,407 of 859,532, worked out from the report)', '22.5%', IC3_2024, { value: 22.5, unit: '%' }),
      fact('f-cisa-year', 'Year CISA, NSA, FBI and MS-ISAC published joint guidance on stopping phishing', '2023', CISA_PHISHING, { value: 2023 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'An email starts a chain. A defense breaks a link before the chain completes.', sceneId: 'break-chain', mode: 'vector' } },
      { id: 'chain', kind: 'process', heading: 'The chain, and how to break it', icon: 'flag', data: { numbered: true, steps: [
        { label: 'Research', note: 'Names and roles from public pages. Break it: share less.', icon: 'search' },
        { label: 'Bait', note: 'A believable story. Break it: teach the tells.', icon: 'mail' },
        { label: 'Delivery', note: 'Email, text or call. Break it: filter and flag.', icon: 'phone' },
        { label: 'The click', note: 'A fake sign-in page. Break it: easy reporting.', icon: 'warning' },
        { label: 'Stolen sign-in', note: 'Password or code taken. Break it: passkeys.', icon: 'key' },
        { label: 'Acting as you', note: 'Mail, money, data. Break it: alerts, least access.', icon: 'lock' },
      ] } },
      { id: 'share', kind: 'ring', heading: 'How common it is', icon: 'warning', data: { items: [
        { label: 'of all complaints to the FBI in 2024 were phishing or spoofing', note: 'The most of any type: 193,407 of 859,532.', value: ref('f-ic3-share'), icon: 'mail' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'The counts', icon: 'flag', data: { items: [
        { label: 'phishing complaints', note: 'FBI IC3, 2024, the top type', value: ref('f-ic3-phish') },
        { label: 'complaints of every kind', note: 'FBI IC3, 2024', value: ref('f-ic3-all') },
        { label: 'joint guidance', note: 'stop it at phase one', value: ref('f-cisa-year') },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'The six links and their defenses are a Slatebox summary, not a quote from the sources.', sources: true, credit: true } },
    ],
  },
}

// ─── Retro formats at a glance ─────────────────────────────────────
const DERBY_LARSEN = { kind: 'document', title: 'Esther Derby and Diana Larsen, Agile Retrospectives: Making Good Teams Great (Pragmatic Bookshelf, 2006)' }

export const RETRO_FORMATS = {
  slug: 'retro-formats-at-a-glance',
  title: 'Retro formats at a glance',
  summary: 'Five popular retrospective formats side by side, the five stages every good retro moves through, and the time box. Sources cited.',
  description: 'An infographic for teams that run retrospectives: the five stages Derby and Larsen describe (set the stage, gather data, generate insights, decide what to do, close), five popular formats (Start Stop Continue, Mad Sad Glad, the 4Ls, Sailboat, Starfish) and what each is best for, and the Scrum Guide’s time box.',
  tags: ['retrospective', 'retro', 'agile', 'scrum', 'team', 'facilitation', 'meetings', 'start stop continue'],
  category: 'meetings',
  look: { styleId: 'friendly', layout: 'bands', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Ways of working',
    title: 'Retro formats at a glance',
    subtitle: 'Pick the format for the mood, keep the same five stages.',
    keyMessage: 'The format changes the questions; the stages stay the same: set the stage, gather data, find insights, decide, close.',
    lang: 'en-US',
    facts: [
      fact('f-stages', 'Stages of a retrospective in Derby and Larsen’s Agile Retrospectives', '5', DERBY_LARSEN, { value: 5 }),
      fact('f-retro', 'Sprint Retrospective time box for a one-month sprint, hours', '3 h', SCRUM, { value: 3, unit: 'h' }),
      fact('f-book', 'Year Derby and Larsen published Agile Retrospectives', '2006', DERBY_LARSEN, { value: 2006 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Cluster notes from the team, vote and turn the selected issue into one action.', sceneId: 'retro-decision', mode: 'vector' } },
      { id: 'stages', kind: 'process', heading: 'Five stages, any format', icon: 'refresh', data: { numbered: true, steps: [
        { label: 'Set the stage', note: 'Why we are here.', icon: 'flag' },
        { label: 'Gather data', note: 'What happened.', icon: 'clipboard' },
        { label: 'Generate insights', note: 'Why it happened.', icon: 'lightbulb' },
        { label: 'Decide', note: 'One or two actions.', icon: 'target' },
        { label: 'Close', note: 'Thank people.', icon: 'heart' },
      ] } },
      { id: 'formats', kind: 'comparison', heading: 'Five formats', icon: 'grid', data: {
        columns: [{ label: 'Columns' }, { label: 'Best for', highlight: true }],
        rows: [
          { label: 'Start Stop Continue', cells: [{ mark: 'text', text: '3: actions' }, { mark: 'text', text: 'A new team' }] },
          { label: 'Mad Sad Glad', cells: [{ mark: 'text', text: '3: feelings' }, { mark: 'text', text: 'A rough sprint' }] },
          { label: '4Ls', cells: [{ mark: 'text', text: 'Liked, Learned, Lacked, Longed for' }, { mark: 'text', text: 'After a launch' }] },
          { label: 'Sailboat', cells: [{ mark: 'text', text: 'Wind, anchors, rocks' }, { mark: 'text', text: 'Looking ahead' }] },
          { label: 'Starfish', cells: [{ mark: 'text', text: '5: more, less, keep' }, { mark: 'text', text: 'A steady team' }] },
        ],
      } },
      { id: 'numbers', kind: 'stat', heading: 'Rules of thumb', icon: 'clock', data: { items: [
        { label: 'stages', note: 'Derby and Larsen', value: ref('f-stages') },
        { label: 'longest retro', note: 'one-month sprint, Scrum Guide', value: ref('f-retro') },
        { label: 'the book', note: 'Agile Retrospectives', value: ref('f-book') },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'Format summaries are ours; the formats are common practice.', sources: true, credit: true } },
    ],
  },
}

// ─── The C4 model ──────────────────────────────────────────────────
const C4 = url('https://c4model.com/', 'Simon Brown, The C4 model (c4model.com, CC BY 4.0)')

export const C4_MODEL = {
  slug: 'c4-model-for-architecture',
  title: 'The C4 model for architecture',
  summary: 'Four zoom levels for drawing software: context, containers, components and code, and who each one is for. Sources cited.',
  description: 'An infographic of the C4 model for software architecture diagrams by Simon Brown: the four levels (system context, container, component, code) as a zoom from the whole system to its classes, who reads each, and how to start. Adapted from c4model.com, licensed CC BY 4.0.',
  tags: ['c4 model', 'architecture', 'software architecture', 'diagrams', 'engineering', 'documentation', 'system design'],
  category: 'make',
  look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Architecture, drawn',
    title: 'The C4 model',
    subtitle: 'Draw your software like a map: zoom in one level at a time.',
    keyMessage: 'Four levels, each a zoom into the one before: most teams only need the first two.',
    lang: 'en-US',
    facts: [
      fact('f-levels', 'Levels of diagram in the C4 model: system context, container, component, code', '4', C4, { value: 4 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Zoom into one container to see the components and code that implement it.', sceneId: 'architecture-zoom', mode: 'vector' } },
      { id: 'zoom', kind: 'process', heading: 'Zoom in, one level at a time', icon: 'search', data: { numbered: true, steps: [
        { label: 'System context', note: 'Your system, its people and neighbors.', icon: 'globe' },
        { label: 'Containers', note: 'Apps, services and data stores.', icon: 'server' },
        { label: 'Components', note: 'The parts inside one container.', icon: 'gear' },
        { label: 'Code', note: 'Classes and tables, if you need it.', icon: 'code' },
      ] } },
      { id: 'audience', kind: 'comparison', heading: 'Who reads each level', icon: 'users', data: {
        columns: [{ label: 'Everyone', highlight: true }, { label: 'Engineers' }],
        rows: [
          { label: 'System context', cells: [{ mark: 'yes' }, { mark: 'yes' }] },
          { label: 'Containers', cells: [{ mark: 'partial' }, { mark: 'yes' }] },
          { label: 'Components', cells: [{ mark: 'no' }, { mark: 'yes' }] },
          { label: 'Code', cells: [{ mark: 'no' }, { mark: 'partial' }] },
        ],
      } },
      { id: 'numbers', kind: 'stat', heading: 'Keep it small', icon: 'target', data: { items: [
        { label: 'levels of zoom', note: 'context, containers, components, code', value: ref('f-levels') },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'Adapted from c4model.com by Simon Brown, CC BY 4.0.', sources: true, credit: true } },
    ],
  },
}

// ─── Prompt injection ──────────────────────────────────────────────
const LLM01 = url('https://genai.owasp.org/llmrisk/llm01-prompt-injection/', 'OWASP GenAI Security Project: LLM01:2025 Prompt Injection')
const WILLISON = url('https://simonwillison.net/2022/Sep/12/prompt-injection/', 'Simon Willison: Prompt injection attacks against GPT-3 (2022)')

export const PROMPT_INJECTION = {
  slug: 'prompt-injection-how-it-works',
  title: 'Prompt injection: how it works and how to defend',
  summary: 'How text hidden in a message, page or file can take over a model, the two kinds of attack, and the defenses that limit the damage. Sources cited.',
  description: 'An infographic of prompt injection: how an attacker’s words reach a language model directly or hidden in content it reads, what the model then does, and the layered defenses (least privilege, a person approving risky actions, separating untrusted content, checking output). It is first on the 2025 list of LLM app risks.',
  tags: ['prompt injection', 'llm', 'ai', 'security', 'agents', 'application security', 'mcp', 'jailbreak'],
  category: 'learn',
  look: { styleId: 'bold-navy', layout: 'bands', frame: 'portrait' },
  content: {
    v: 1,
    kicker: 'Agents, secured',
    title: 'Prompt injection',
    subtitle: 'When the text a model reads gives the orders.',
    keyMessage: 'A model cannot reliably tell instructions from data, so limit what it can do and check what it wants to do.',
    lang: 'en-US',
    facts: [
      fact('f-rank', 'Rank of prompt injection in the 2025 list of LLM application risks', '#1', LLM01, { value: 1 }),
      fact('f-kinds', 'Kinds of prompt injection the 2025 list describes: direct and indirect', '2', LLM01, { value: 2 }),
      fact('f-named', 'Year the term prompt injection was coined, on Simon Willison’s blog', '2022', WILLISON, { value: 2022 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'A hidden instruction diverts the model from the intended path toward another action.', sceneId: 'instruction-fork', mode: 'vector' } },
      { id: 'how', kind: 'process', heading: 'How an attack works', icon: 'warning', data: { numbered: true, steps: [
        { label: 'Plant', note: 'Hide orders in a page, email or file.', icon: 'pen' },
        { label: 'Read', note: 'The app feeds it to the model.', icon: 'document' },
        { label: 'Obey', note: 'The model follows the hidden orders.', icon: 'bolt' },
        { label: 'Act', note: 'A tool leaks data or acts.', icon: 'warning' },
      ] } },
      { id: 'kinds', kind: 'comparison', heading: 'Two kinds', icon: 'swap', data: {
        columns: [{ label: 'Direct' }, { label: 'Indirect', highlight: true }],
        rows: [
          { label: 'Who types it', cells: [{ mark: 'text', text: 'The user' }, { mark: 'text', text: 'Nobody you see' }] },
          { label: 'Where it hides', cells: [{ mark: 'text', text: 'In the chat' }, { mark: 'text', text: 'Pages, files, mail' }] },
        ],
      } },
      { id: 'defend', kind: 'process', heading: 'Defend in layers', icon: 'shield', data: { numbered: true, steps: [
        { label: 'Least privilege', note: 'Fewest tools and rights.', icon: 'lock' },
        { label: 'A person approves', note: 'Before risky actions.', icon: 'check' },
        { label: 'Mark untrusted text', note: 'Keep it apart from orders.', icon: 'flag' },
        { label: 'Check output', note: 'Before it goes anywhere.', icon: 'search' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'Why it matters', icon: 'flag', data: { items: [
        { label: 'on the 2025 list', note: 'LLM app risks', value: ref('f-rank') },
        { label: 'kinds', note: 'direct and indirect', value: ref('f-kinds') },
        { label: 'term coined', note: 'Simon Willison', value: ref('f-named') },
      ] } },
      { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
    ],
  },
}

// ─── Bloom's taxonomy, revised (wave 4, corpus audit 2026-12-08: no item was aimed at teachers) ─────
// Read 2026-12-08: Krathwohl's 2002 overview (Theory Into Practice 41:4) names the six process categories, their 19
// specific processes (Table 2) and the four knowledge types; the revised table crosses the two. Wording is ours.
const KRATHWOHL = url('https://doi.org/10.1207/s15430421tip4104_2', 'Krathwohl, A Revision of Bloom’s Taxonomy: An Overview (Theory Into Practice, 2002)')
const ANDERSON_KRATHWOHL = { kind: 'document', title: 'Anderson and Krathwohl (eds.), A Taxonomy for Learning, Teaching, and Assessing (Longman, 2001)' }
const BLOOM_1956 = { kind: 'document', title: 'Bloom et al., Taxonomy of Educational Objectives, Handbook I: Cognitive Domain (1956)' }

export const BLOOMS_REVISED = {
  slug: 'blooms-taxonomy-revised',
  title: 'Bloom’s taxonomy, revised, on one page',
  summary: 'The six ways of thinking in the 2001 revision, the four kinds of knowledge, and what changed from 1956, with verbs to write objectives and questions. Sources cited.',
  description: 'An infographic for teachers and course builders: the revised Bloom’s taxonomy (Anderson and Krathwohl, 2001) with its six cognitive processes from remember to create and verbs for each, the four kinds of knowledge with a classroom example, what changed from Bloom’s 1956 original, and the 6 by 4 table that crosses them. Summarized in our own words from Krathwohl (2002).',
  tags: ['blooms taxonomy', 'bloom', 'education', 'teaching', 'teachers', 'learning objectives', 'assessment', 'lesson planning', 'classroom', 'instructional design'],
  category: 'learn',
  look: { styleId: 'friendly', layout: 'bands', frame: 'story' },
  content: {
    v: 1,
    kicker: 'Teaching, on one page',
    title: 'Bloom’s taxonomy, revised',
    subtitle: 'Verbs for objectives and questions, from remember to create.',
    keyMessage: 'Name the thinking you want, and the kind of knowledge it works on, then ask a question at that level.',
    lang: 'en-US',
    facts: [
      fact('f-processes', 'Cognitive process categories in the revised taxonomy: remember, understand, apply, analyze, evaluate, create', '6', KRATHWOHL, { value: 6 }),
      fact('f-knowledge', 'Kinds of knowledge in the revised taxonomy: factual, conceptual, procedural, metacognitive', '4', KRATHWOHL, { value: 4 }),
      fact('f-specific', 'Specific cognitive processes the revision names under its six categories (recognizing, recalling, interpreting and so on)', '19', KRATHWOHL, { value: 19 }),
      fact('f-cells', 'Cells in the taxonomy table: 6 process categories by 4 kinds of knowledge', '24', KRATHWOHL, { value: 24 }),
      fact('f-original', 'Year Bloom and colleagues published the original taxonomy (Handbook I)', '1956', BLOOM_1956, { value: 1956 }),
      fact('f-revised', 'Year Anderson and Krathwohl published the revised taxonomy', '2001', ANDERSON_KRATHWOHL, { value: 2001 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Build from recalling a single detail to creating something new across six levels.', sceneId: 'learning-levels', mode: 'vector' } },
      { id: 'levels', kind: 'process', heading: 'Six ways of thinking, simple to complex', icon: 'graduation', data: { numbered: true, steps: [
        { label: 'Remember', note: 'Recognize, recall, list.', icon: 'book' },
        { label: 'Understand', note: 'Explain, summarize, classify.', icon: 'lightbulb' },
        { label: 'Apply', note: 'Solve, carry out, use.', icon: 'gear' },
        { label: 'Analyze', note: 'Differentiate, organize, attribute.', icon: 'search' },
        { label: 'Evaluate', note: 'Check, critique, justify.', icon: 'scale' },
        { label: 'Create', note: 'Plan, design, produce.', icon: 'sparkle' },
      ] } },
      { id: 'knowledge', kind: 'comparison', heading: 'Four kinds of knowledge', icon: 'book', data: {
        columns: [{ label: 'What it is' }, { label: 'Science example', highlight: true }],
        rows: [
          { label: 'Factual', cells: [{ mark: 'text', text: 'Terms and details' }, { mark: 'text', text: 'Name the parts of a leaf' }] },
          { label: 'Conceptual', cells: [{ mark: 'text', text: 'Ideas, models, how they fit' }, { mark: 'text', text: 'Explain why leaves need light' }] },
          { label: 'Procedural', cells: [{ mark: 'text', text: 'Methods and when to use them' }, { mark: 'text', text: 'Run a starch test on a leaf' }] },
          { label: 'Metacognitive', cells: [{ mark: 'text', text: 'Knowing how you think' }, { mark: 'text', text: 'Pick a study plan, then check it' }] },
        ],
      } },
      { id: 'changed', kind: 'timeline', heading: 'What the revision changed', icon: 'refresh', data: { orientation: 'horizontal', events: [
        { when: 'Bloom and colleagues', value: ref('f-original'), label: 'The original', note: 'Six nouns, from Knowledge up to Evaluation.' },
        { when: 'Anderson and Krathwohl', value: ref('f-revised'), label: 'The revision', note: 'Six verbs, Create on top, knowledge its own axis.' },
      ] } },
      { id: 'numbers', kind: 'stat', heading: 'The taxonomy in numbers', icon: 'grid', data: { items: [
        { label: 'ways of thinking', note: 'remember to create', value: ref('f-processes'), icon: 'lightbulb' },
        { label: 'kinds of knowledge', note: 'factual to metacognitive', value: ref('f-knowledge'), icon: 'book' },
        { label: 'specific processes', note: 'recall, infer, critique…', value: ref('f-specific'), icon: 'pen' },
        { label: 'cells in the table', note: 'aim objectives at one', value: ref('f-cells'), icon: 'grid' },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'Summarized in our own words. Levels overlap: students need not climb them in order.', sources: true, credit: true } },
    ],
  },
}

// ─── Agent workflow patterns (wave 4, corpus audit 2026-12-08: the agent queries Slatebox should answer) ─────
// Read 2026-12-08: Anthropic's "Building effective agents" (Dec 2024) names the augmented LLM, five workflows, agents
// and three principles; OpenAI's "A practical guide to building agents" (Apr 2025) names an agent's three components,
// its two multi-agent patterns and the two triggers for a person to step in. Wording is ours.
const ANTHROPIC_AGENTS = url('https://www.anthropic.com/research/building-effective-agents', 'Anthropic: Building effective agents (2024)')
const OPENAI_AGENTS = url('https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf', 'OpenAI: A practical guide to building agents (2025)')

export const AGENT_WORKFLOW_PATTERNS = {
  slug: 'agent-workflow-patterns',
  title: 'Agent workflow patterns at a glance',
  summary: 'The five workflow patterns, when a real agent is worth it, and when a person should step in, from Anthropic’s and OpenAI’s guides. Sources cited.',
  description: 'An infographic for teams putting agents to work: the five workflow patterns Anthropic describes (prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer) and when each fits, the ladder from one model call to many agents, an agent’s three parts and the two multi-agent patterns from OpenAI’s guide, and the guardrails both recommend. Summarized in our own words.',
  tags: ['agents', 'agentic workflows', 'llm', 'ai', 'prompt chaining', 'routing', 'orchestrator', 'multi-agent', 'guardrails', 'human in the loop'],
  category: 'learn',
  look: { styleId: 'bold-navy', layout: 'grid', frame: 'story' },
  content: {
    v: 1,
    kicker: 'Agents, explained',
    title: 'Agent workflow patterns',
    subtitle: 'Pick the simplest pattern that does the job.',
    keyMessage: 'Start with one good model call; add steps, routes or agents only when they measurably help.',
    lang: 'en-US',
    facts: [
      fact('f-workflows', 'Workflow patterns in Anthropic’s guide: prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer', '5', ANTHROPIC_AGENTS, { value: 5 }),
      fact('f-parts', 'Core components of an agent in OpenAI’s guide: model, tools, instructions', '3', OPENAI_AGENTS, { value: 3 }),
      fact('f-multi', 'Multi-agent patterns in OpenAI’s guide: manager (agents as tools) and decentralized (handoffs)', '2', OPENAI_AGENTS, { value: 2 }),
      fact('f-triggers', 'Triggers for human intervention in OpenAI’s guide: exceeding failure thresholds and high-risk actions', '2', OPENAI_AGENTS, { value: 2 }),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'Compare a single call, a fixed sequence, a feedback loop and a team of agents.', sceneId: 'agent-topologies', mode: 'vector' } },
      { id: 'ladder', kind: 'process', heading: 'Climb only as far as you need', icon: 'target', data: { numbered: true, steps: [
        { label: 'One call', note: 'A good prompt, retrieval, examples.', icon: 'chat' },
        { label: 'Workflow', note: 'Your code sets the path.', icon: 'refresh' },
        { label: 'Agent', note: 'The model picks its steps and tools.', icon: 'rocket' },
        { label: 'Many agents', note: 'A manager, or handoffs.', icon: 'users' },
      ] } },
      { id: 'patterns', kind: 'comparison', heading: 'Five workflows, and when each fits', icon: 'grid', data: {
        columns: [{ label: 'How it works' }, { label: 'Use it when', highlight: true }],
        rows: [
          { label: 'Prompt chaining', cells: [{ mark: 'text', text: 'Fixed steps, a check between' }, { mark: 'text', text: 'The task splits cleanly' }] },
          { label: 'Routing', cells: [{ mark: 'text', text: 'Sort the input, send it on' }, { mark: 'text', text: 'Inputs come in distinct kinds' }] },
          { label: 'Parallelization', cells: [{ mark: 'text', text: 'Run parts at once, combine' }, { mark: 'text', text: 'You need speed or a vote' }] },
          { label: 'Orchestrator-workers', cells: [{ mark: 'text', text: 'A lead splits work as it goes' }, { mark: 'text', text: 'Subtasks are not known ahead' }] },
          { label: 'Evaluator-optimizer', cells: [{ mark: 'text', text: 'One drafts, one critiques, repeat' }, { mark: 'text', text: 'Criteria are clear' }] },
        ],
      } },
      { id: 'numbers', kind: 'stat', heading: 'The guides in numbers', icon: 'book', data: { items: [
        { label: 'workflow patterns', note: 'Anthropic, 2024', value: ref('f-workflows'), icon: 'refresh' },
        { label: 'parts of an agent', note: 'model, tools, instructions', value: ref('f-parts'), icon: 'gear' },
        { label: 'multi-agent patterns', note: 'manager or handoffs', value: ref('f-multi'), icon: 'users' },
        { label: 'reasons a person steps in', note: 'repeated failure, high risk', value: ref('f-triggers'), icon: 'person' },
      ] } },
      { id: 'guard', kind: 'process', heading: 'Keep people in charge', icon: 'shield', data: { numbered: false, ordered: false, steps: [
        { label: 'Clear tools', note: 'Document and test each one.', icon: 'document' },
        { label: 'Show the plan', note: 'Make its steps visible.', icon: 'search' },
        { label: 'Cap retries', note: 'Hand off after repeated failure.', icon: 'refresh' },
        { label: 'Ask first', note: 'A person approves high-risk actions.', icon: 'check' },
      ] } },
      { id: 'footer', kind: 'footer', data: { note: 'Pattern summaries are ours, from the two guides.', sources: true, credit: true } },
    ],
  },
}

/**
 * Every built-in infographic: the first eight newest first, then wave 3 (2026-12-06) and wave 4 (2026-12-08: teachers and
 * agents) appended so the earlier ones keep their place (catalogOrder) and content.
 */

// Preserve the reviewed source sheet and alternate readings. The illustration
// is the planning tool's hero data, using the same layout as any new slate.
export const SOURCE_INFOGRAPHICS = Object.freeze([HOW_MCP_WORKS, SOC2_PATH, INCIDENT_RESPONSE, LLM_EVALS, OKRS_VS_KPIS, SPRINT_ONE_PAGE, DORA_FOUR_KEYS, WCAG_CONTRAST,
  RAG_VS_FINE_TUNING, TRANSFORMER_READS, PHISHING_KILL_CHAIN, RETRO_FORMATS, C4_MODEL, PROMPT_INJECTION,
  BLOOMS_REVISED, AGENT_WORKFLOW_PATTERNS])
export const LIBRARY_INFOGRAPHICS = Object.freeze(SOURCE_INFOGRAPHICS.map(entry => {
  const poster = POSTERS[entry.slug]
  if (!poster) return entry
  const sections = entry.content.sections.map(s => s.kind === 'hero' ? { ...s, data: { ...s.data, ...poster } } : s)
  return { ...entry, look: { ...entry.look, layout: 'stack', frame: 'portrait' }, content: { ...entry.content, sections } }
}))

/**
 * Held until the owner OKs each on production (the walk first happens on a preview server).
 * Released 2026-12-06 (owner/coordinator decision, conductor 11, train c11 t3): the 8 built-ins ship with the infographic
 * Keep fix (fix/infographic-keep), so none is held now. Kept as a set so a new entry can be held again by slug.
 */
export const HELD_LIBRARY_INFOGRAPHICS = Object.freeze(new Set())

/** The infographics a server seeds, by its settings.public.env: every one on a preview, the unheld ones elsewhere. */
export function seededLibraryInfographics(env, list = LIBRARY_INFOGRAPHICS) {
  if (PREVIEW_ENVS.has(env)) return Object.freeze([...list])
  return Object.freeze(list.filter((entry) => !HELD_LIBRARY_INFOGRAPHICS.has(entry.slug)))
}
