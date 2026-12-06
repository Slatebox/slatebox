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
import { PREVIEW_ENVS } from '../learn/library-courses/index.mjs'

const url = (ref, title) => ({ kind: 'url', ref, title })
const fact = (id, text, display, source, extra = {}) => ({ id, text, display, source, status: 'sourced', ...extra })
const ref = (id) => ({ fact: id })

// ─── How MCP works ─────────────────────────────────────────────────
const MCP_SPEC = url('https://modelcontextprotocol.io/specification/2025-06-18', 'Model Context Protocol specification (2025-06-18)')
const MCP_NEWS = url('https://www.anthropic.com/news/model-context-protocol', 'Anthropic: Introducing the Model Context Protocol')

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
      fact('f-transports', 'Standard transports: stdio and Streamable HTTP', '2', url('https://modelcontextprotocol.io/specification/2025-06-18/basic/transports', 'MCP specification: Transports'), { value: 2 }),
      fact('f-rpc', 'Message format every MCP message uses', 'JSON-RPC 2.0', url('https://modelcontextprotocol.io/specification/2025-06-18/basic', 'MCP specification: Base protocol')),
    ],
    sections: [
      { id: 'hero', kind: 'hero', data: { concept: 'servers and data in the cloud, connected to an assistant', sceneId: 'data-cloud', mode: 'vector' } },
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
        columns: [{ label: 'Host' }, { label: 'Client' }, { label: 'Server', highlight: true }],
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
        { label: 'criteria categories', note: 'security, availability, processing integrity, confidentiality, privacy', value: ref('f-categories') },
        { label: 'in every report', note: 'security (the common criteria)', value: ref('f-required') },
        { label: 'report types', note: 'Type I and Type II', value: ref('f-types') },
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
      { id: 'hero', kind: 'hero', data: { concept: 'a lab bench where results are measured', sceneId: 'science-lab', mode: 'vector' } },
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
          { label: 'Cheap to run', cells: [{ mark: 'yes' }, { mark: 'yes' }, { mark: 'partial' }, { mark: 'no' }] },
          { label: 'Open-ended answers', cells: [{ mark: 'no' }, { mark: 'partial' }, { mark: 'yes' }, { mark: 'yes' }] },
          { label: 'Same score every run', cells: [{ mark: 'yes' }, { mark: 'yes' }, { mark: 'partial' }, { mark: 'no' }] },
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
  look: { styleId: 'bold-navy', layout: 'grid', frame: 'portrait' },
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
      { id: 'numbers', kind: 'stat', heading: 'Rules of thumb', icon: 'target', data: { items: [
        { label: 'a good stretch score', note: 'hitting 100% means it was too easy', value: ref('f-sweet') },
        { label: 'key results per objective', note: 'each one measurable, no more', value: ref('f-kr') },
        { label: 'OKRs reach Google', note: 'brought by John Doerr', value: ref('f-google') },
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
      { id: 'events', kind: 'timeline', heading: 'Inside one sprint', icon: 'calendar', data: { orientation: 'horizontal', events: [
        { when: 'Day 1', label: 'Sprint Planning', note: 'Why, what and how for this sprint.', value: ref('f-plan') },
        { when: 'Every day', label: 'Daily Scrum', note: 'Inspect progress, adapt the plan.', value: ref('f-daily') },
        { when: 'Near the end', label: 'Sprint Review', note: 'Show the work, adjust the backlog.', value: ref('f-review') },
        { when: 'Last', label: 'Retrospective', note: 'Improve how the team works.', value: ref('f-retro') },
      ] } },
      { id: 'boxes', kind: 'bar', heading: 'Time boxes, one-month sprint', icon: 'clock', data: { orientation: 'horizontal', highlight: 0, items: [
        { label: 'Sprint Planning', value: ref('f-plan') },
        { label: 'Sprint Review', value: ref('f-review') },
        { label: 'Retrospective', value: ref('f-retro') },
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
      { id: 'keys', kind: 'comparison', heading: 'The four keys', icon: 'gear', data: {
        columns: [{ label: 'What it measures' }, { label: 'Kind', highlight: true }],
        rows: [
          { label: 'Deployment frequency', cells: [{ mark: 'text', text: 'How often you ship' }, { mark: 'text', text: 'Speed' }] },
          { label: 'Change lead time', cells: [{ mark: 'text', text: 'Commit to production' }, { mark: 'text', text: 'Speed' }] },
          { label: 'Change failure rate', cells: [{ mark: 'text', text: 'Deploys that need a fix' }, { mark: 'text', text: 'Stability' }] },
          { label: 'Recovery time', cells: [{ mark: 'text', text: 'Failed deploy to healthy' }, { mark: 'text', text: 'Stability' }] },
        ],
      } },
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
      { id: 'hero', kind: 'hero', data: { concept: 'a screen of text people read at work', sceneId: 'remote-desk', mode: 'vector' } },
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

/** Every built-in infographic, newest first. */
export const LIBRARY_INFOGRAPHICS = Object.freeze([HOW_MCP_WORKS, SOC2_PATH, INCIDENT_RESPONSE, LLM_EVALS, OKRS_VS_KPIS, SPRINT_ONE_PAGE, DORA_FOUR_KEYS, WCAG_CONTRAST])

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
