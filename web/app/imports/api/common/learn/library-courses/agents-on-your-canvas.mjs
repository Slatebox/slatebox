// A library course for teams bringing an agent into their work (corpus audit 2026-12-08: agent queries had 8.3% share
// of voice; no course showed how to put an agent on a shared canvas safely). Five lessons: workflows or agents and the
// simplest thing that works, the five workflow patterns, MCP (one plug for many tools, and Slatebox's own server), a
// person in the loop (approvals, held saves, ghost notes), and least agency (OWASP's excessive agency and indirect
// prompt injection); each teaches first, then practices with a hint, then a badge check; a certificate at the end.
//
// Rights: nothing is adapted. Anthropic's "Building effective agents" and its MCP announcement, the MCP specification
// and docs (modelcontextprotocol.io), and the OWASP Top 10 for LLM Applications 2025 entries are CITED for facts in our
// own words, each with a phrase copied from its page as `check`, and linked; quotes are 15 words or fewer and named.
// Slatebox's own docs (docs.slatebox.com) are ours. "Not affiliated with or endorsed by" Anthropic, the MCP project or
// OWASP.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). Plain words, US spelling; "agent" for the thing that acts, "LLM" where the sources mean the model.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { agentsScript, AGENTS_NOT_ENDORSED, AGENTS_SOURCES as S } from './agents-on-your-canvas.script.mjs'
import { OTHER_QUESTIONS } from './agents-on-your-canvas.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('simplest-thing', 'Workflows, agents, and the simplest thing that works', [
    'An agent is not magic: it is a model calling tools in a loop, deciding its own next step. A workflow is the same parts wired in a fixed order by code. Both are built from an augmented LLM: a model with retrieval, tools and memory.',
    'Start with the simplest thing that could work, often one good model call. Add a workflow when the steps are known, and an agent only when they are not.',
  ], [
    { id: 'ag-f1', text: 'Workflows are systems where LLMs and tools are orchestrated through predefined code paths.', source: S.bea, check: 'Workflows are systems where LLMs and tools are orchestrated through predefined code paths' },
    { id: 'ag-f2', text: 'Agents are systems where LLMs dynamically direct their own processes and tool use.', source: S.bea, check: 'systems where LLMs dynamically direct their own processes and tool usage' },
    { id: 'ag-f3', text: 'Find the simplest solution possible, and only add complexity when needed; that might mean no agent at all.', source: S.bea, check: 'we recommend finding the simplest solution possible, and only increasing complexity when needed' },
    { id: 'ag-f4', text: 'Across dozens of teams, the most successful implementations used simple, composable patterns rather than complex frameworks.', source: S.bea, check: 'they were building with simple, composable patterns' },
    { id: 'ag-f5', text: 'The basic building block is an augmented LLM: one model with retrieval, tools and memory. Workflows and agents are both built from it.', source: S.bea, check: 'an LLM enhanced with augmentations such as retrieval, tools, and memory' },
    { id: 'ag-f6', text: 'Agentic systems often trade speed and cost for better task performance.', source: S.bea, check: 'Agentic systems often trade latency and cost for better task performance' },
  ]),
  check('check-simplest-thing', 'Badge check: workflows and agents', [
    { type: 'single', prompt: 'What makes a system an agent rather than a workflow?', choices: ['The model directs its own steps and tools', 'It makes more than one model call', 'It runs on a schedule', 'It has a chat window'], answer: 'The model directs its own steps and tools', explain: 'Agents direct their own process and tool use; workflows follow code paths set in advance.', factId: 'ag-f2' },
    { type: 'truefalse', prompt: 'For a well-defined task, an autonomous agent is always the best choice.', answer: false, explain: 'Find the simplest solution possible: for known steps a workflow, or one model call, is often enough.', factId: 'ag-f3' },
    { type: 'match', prompt: 'Which is each?', targets: ['Workflow', 'Agent', 'Augmented LLM'], pairs: [{ item: 'Code calls the model in a fixed order', target: 'Workflow', factId: 'ag-f1' }, { item: 'The model picks its next tool', target: 'Agent', factId: 'ag-f2' }, { item: 'One model with retrieval, tools, memory', target: 'Augmented LLM', factId: 'ag-f5' }], explain: 'Fixed code paths, a model in charge of its own loop, and the building block both use.', factId: 'ag-f1' },
  ]),
  lesson('five-patterns', 'Five workflow patterns', [
    'Most useful systems are built from a few patterns: chain the steps, route by kind, run in parallel, let an orchestrator split the work, or loop a draft past an evaluator.',
    'Pick the pattern from the shape of the job, not from what sounds advanced. Each one trades a little speed for steps a person can see and check.',
  ], [
    { id: 'ag-f7', text: 'Prompt chaining breaks a task into a sequence of steps, each LLM call working on the output of the one before.', source: S.bea, check: 'Prompt chaining decomposes a task into a sequence of steps' },
    { id: 'ag-f8', text: 'Routing classifies an input and sends it to a specialized follow-up task.', source: S.bea, check: 'Routing classifies an input and directs it to a specialized followup task' },
    { id: 'ag-f9', text: 'Parallelization runs calls at the same time: sectioning splits a task into independent subtasks; voting runs the same task several times for diverse outputs.', source: S.bea, check: 'Breaking a task into independent subtasks run in parallel' },
    { id: 'ag-f10', text: 'In orchestrator-workers, a central LLM breaks down the task, hands the parts to worker LLMs, and combines their results.', source: S.bea, check: 'a central LLM dynamically breaks down tasks, delegates them to worker LLMs, and synthesizes their results' },
    { id: 'ag-f11', text: 'In evaluator-optimizer, one LLM call writes a response while another evaluates it and gives feedback, in a loop.', source: S.bea, check: 'one LLM call generates a response while another provides evaluation and feedback in a loop' },
    { id: 'ag-f12', text: 'Routing suits customer service: general questions, refund requests and technical support each go to their own process.', source: S.bea, check: 'Directing different types of customer service queries' },
    { id: 'ag-f13', text: 'Voting suits a code review for vulnerabilities, with several prompts each flagging what they find.', source: S.bea, check: 'Reviewing a piece of code for vulnerabilities' },
    { id: 'ag-f14', text: 'Orchestrator-workers suits coding changes across many files, where the subtasks cannot be known in advance.', source: S.bea, check: 'Coding products that make complex changes to multiple files each time' },
    { id: 'ag-f15', text: 'Evaluator-optimizer suits literary translation, where a critic catches nuance the first pass missed.', source: S.bea, check: 'Literary translation where there are nuances' },
    { id: 'ag-f44', text: 'Sectioning suits guardrails: one model answers the person while another screens the request for unsafe content.', source: S.bea, check: 'one model instance processes user queries while another screens them for inappropriate content or requests' },
    { id: 'ag-f45', text: 'Voting suits judging whether content is inappropriate, with several prompts and a vote threshold that balances false alarms and misses.', source: S.bea, check: 'Evaluating whether a given piece of content is inappropriate' },
  ]),
  check('check-five-patterns', 'Badge check: five patterns', [
    { type: 'single', prompt: 'Which pattern has a central model decide the subtasks at run time?', choices: ['Orchestrator-workers', 'Prompt chaining', 'Routing', 'Voting'], answer: 'Orchestrator-workers', explain: 'The orchestrator breaks the task down as it goes, hands parts to workers and combines their results.', factId: 'ag-f10' },
    { type: 'match', prompt: 'Which pattern is each?', targets: ['Prompt chaining', 'Routing', 'Evaluator-optimizer'], pairs: [{ item: 'Each call works on the last one\'s output', target: 'Prompt chaining', factId: 'ag-f7' }, { item: 'Classify first, then hand off', target: 'Routing', factId: 'ag-f8' }, { item: 'Draft, critique, revise in a loop', target: 'Evaluator-optimizer', factId: 'ag-f11' }], explain: 'Chains pass output along, routers sort, evaluator loops refine.', factId: 'ag-f7' },
    treeQuestion('Parallel calls: sectioning or voting?', {
      root: 'Model calls run at the same time',
      parents: [
        { id: 'sectioning', label: 'Sectioning: split the work' },
        { id: 'voting', label: 'Voting: same task, many tries' },
      ],
      cards: [
        { id: 'guardrail', label: 'One answers while another screens the request', under: 'sectioning', factId: 'ag-f44' },
        { id: 'aspects', label: 'Each call checks a different part of the task', under: 'sectioning', factId: 'ag-f9' },
        { id: 'vulns', label: 'Several prompts review the same code', under: 'voting', factId: 'ag-f13' },
        { id: 'threshold', label: 'Several prompts judge one post, then a vote', under: 'voting', factId: 'ag-f45' },
      ],
      explain: 'Sectioning gives each call its own part; voting gives every call the same task and compares the answers.', factId: 'ag-f9',
    }),
  ]),
  lesson('mcp-plug', 'MCP: one plug for many tools', [
    'Before MCP, every tool an assistant used needed its own custom integration. MCP is an open standard: a tool is wrapped once as a server, and any assistant that speaks MCP can use it.',
    'The assistant\'s app (the host) opens a client for each server, asks each server for its tools, and the model picks which to call. Slatebox runs one such server for its slates.',
  ], [
    { id: 'ag-f16', text: 'Every new data source used to need its own custom implementation, which made connected systems hard to scale.', source: S.mcpNews, check: 'Every new data source requires its own custom implementation' },
    { id: 'ag-f17', text: 'Anthropic open-sourced the Model Context Protocol on November 25, 2024, as a standard for connecting assistants to where data lives.', source: S.mcpNews, check: 'Published Nov 25, 2024' },
    { id: 'ag-f18', text: 'Developers either expose their data through MCP servers or build apps (MCP clients) that connect to them.', source: S.mcpNews, check: 'expose their data through MCP servers' },
    { id: 'ag-f19', text: 'MCP\'s own docs compare it to a USB-C port: one standard way for assistants to connect to outside systems.', source: S.mcpIntro, check: 'Think of MCP like a USB-C port for AI applications' },
    { id: 'ag-f20', text: 'An MCP host, such as Claude Desktop, creates one MCP client for each MCP server it connects to.', source: S.mcpArch, check: 'The MCP host accomplishes this by creating one MCP client for each MCP server' },
    { id: 'ag-f21', text: 'To discover the tools a server offers, a client sends a tools/list request.', source: S.mcpTools, check: 'To discover available tools, clients send a tools/list request' },
    { id: 'ag-f22', text: 'Tools are model-controlled: the model can discover and call them from context and the person\'s prompts. Each tool has a unique name and an input schema that says what it takes.', source: S.mcpTools, check: 'Tools in MCP are designed to be model-controlled' },
    { id: 'ag-f23', text: 'To connect an assistant to Slatebox, add https://app.slatebox.com/mcp as a remote MCP server; you sign in and choose what it may do.', source: S.sbMcp, check: 'It sends you to Slatebox to sign in and choose what it may do' },
    { id: 'ag-f24', text: 'Slatebox lists about ten core tools by default: listing every tool would take well over 100,000 tokens of the assistant\'s context, the default list about 9,000.', source: S.sbMcp, check: 'Listing every typed tool would take well over 100,000 tokens' },
  ]),
  check('check-mcp-plug', 'Badge check: MCP', [
    { type: 'single', prompt: 'How does a client learn which tools a server offers?', choices: ['It sends a tools/list request', 'It reads the server\'s home page', 'The person types them in', 'It guesses from the server\'s name'], answer: 'It sends a tools/list request', explain: 'Clients discover tools with tools/list; each tool comes with a name and a schema.', factId: 'ag-f21' },
    { type: 'truefalse', prompt: 'An MCP host opens one client for each server it connects to.', answer: true, explain: 'The host creates one MCP client per MCP server, each with its own connection.', factId: 'ag-f20' },
    { type: 'match', prompt: 'Which part is each?', targets: ['Host', 'Server', 'Tool'], pairs: [{ item: 'The assistant\'s app, such as Claude Desktop', target: 'Host', factId: 'ag-f20' }, { item: 'Exposes data and actions over MCP', target: 'Server', factId: 'ag-f18' }, { item: 'A named action with an input schema', target: 'Tool', factId: 'ag-f22' }], explain: 'The host runs the clients, servers expose tools, and each tool has a name and a schema.', factId: 'ag-f18' },
  ]),
  lesson('person-in-the-loop', 'A person in the loop', [
    'The MCP specification asks for a person who can say no: show which tools are exposed, show when one is called, and ask before operations. Annotations from a server you do not trust are only claims.',
    'On a shared canvas this is concrete. In Slatebox an agent\'s edits arrive as ghost notes in its color, and nothing is saved until someone who can edit keeps it. Risky saves are held for confirmation.',
  ], [
    { id: 'ag-f25', text: 'For trust and safety, there should always be a human in the loop with the ability to deny tool calls.', source: S.mcpTools, check: 'there SHOULD always be a human in the loop with the ability to deny tool invocations' },
    { id: 'ag-f26', text: 'Apps should present confirmation prompts to the user for operations.', source: S.mcpTools, check: 'Present confirmation prompts to the user for operations' },
    { id: 'ag-f27', text: 'Clients must treat tool annotations as untrusted unless they come from trusted servers.', source: S.mcpTools, check: 'clients MUST consider tool annotations to be untrusted unless they come from trusted servers' },
    { id: 'ag-f28', text: 'Clients should show tool inputs to the user before calling the server, and log tool usage for audit.', source: S.mcpTools, check: 'Show tool inputs to the user before calling the server' },
    { id: 'ag-f29', text: 'Agents can pause for human feedback at checkpoints; stopping conditions, such as a maximum number of steps, keep control.', source: S.bea, check: 'stopping conditions (such as a maximum number of iterations)' },
    { id: 'ag-f30', text: 'In Slatebox, an agent\'s changes appear as ghost notes; nothing is saved until someone who can edit the slate keeps it.', source: S.sbSuggest, check: 'Nothing is saved until someone who can edit the slate keeps it' },
    { id: 'ag-f31', text: 'Pause all agents refuses every agent\'s edits on a slate until someone who can edit chooses Resume agents.', source: S.sbSuggest, check: 'Agents\' edits on this slate are refused until someone who can edit chooses Resume agents' },
    { id: 'ag-f32', text: 'For an invited agent, tools that change things outside Slatebox and delete, close or merge something start switched off, and nothing changes until a person chooses Approve.', source: S.sbInvite, check: 'Nothing changes until a person chooses Approve' },
    { id: 'ag-f33', text: 'A Slatebox script\'s save is held for confirmation when it deletes notes, rewrites the text of more than 10 existing notes, or grants access.', source: S.sbExec, check: 'A save is held, not made, when the script' },
  ]),
  check('check-person-in-the-loop', 'Badge check: a person in the loop', [
    { type: 'single', prompt: 'What should a client do with tool annotations from a server it does not trust?', choices: ['Treat them as untrusted', 'Trust them as written', 'Show them only to admins', 'Turn the server into a host'], answer: 'Treat them as untrusted', explain: 'Annotations such as "read only" are claims: clients must treat them as untrusted unless the server is trusted.', factId: 'ag-f27' },
    { type: 'truefalse', prompt: 'In Slatebox, an assistant\'s edits are saved the moment it makes them.', answer: false, explain: 'They appear as ghost notes; nothing is saved until someone who can edit keeps it.', factId: 'ag-f30' },
    estimateQuestion('A Slatebox script that rewrites the text of more than how many existing notes is held for confirmation?', {
      range: [0, 50], unit: 'number', format: 'count', answer: 10, tolerance: { kind: 'abs', full: 0, half: 3 },
      explain: 'More than 10 notes rewritten in all, across the whole script, and the save is held until it is confirmed.', factId: 'ag-f33',
    }),
  ]),
  lesson('least-agency', 'Least agency: what to switch off', [
    'OWASP calls it excessive agency: an agent able to do damage when its output is wrong, vague or manipulated. The causes are too many functions, too many permissions, and too much autonomy.',
    'Manipulation often arrives indirectly, in a web page, file or email the agent reads. So give each agent only the tools and rights its job needs, run it as the person, and enforce permissions outside the model.',
  ], [
    { id: 'ag-f34', text: 'Excessive Agency is the weakness that lets damaging actions happen in response to unexpected, ambiguous or manipulated LLM output.', source: S.owaspAgency, check: 'Excessive Agency is the vulnerability that enables damaging actions to be performed' },
    { id: 'ag-f35', text: 'Its root causes: excessive functionality, excessive permissions, excessive autonomy.', source: S.owaspAgency, check: 'excessive functionality; excessive permissions; excessive autonomy' },
    { id: 'ag-f36', text: 'Too much functionality: an extension chosen to read documents that can also modify and delete them.', source: S.owaspAgency, check: 'also includes the ability to modify and delete documents' },
    { id: 'ag-f46', text: 'Too much functionality also means a tool tried during development and dropped for a better one, but still available to the agent.', source: S.owaspAgency, check: 'remains available to the LLM agent' },
    { id: 'ag-f37', text: 'Too many permissions: a read-only job connecting with an identity that can also update, insert and delete.', source: S.owaspAgency, check: 'but also UPDATE, INSERT and DELETE permissions' },
    { id: 'ag-f38', text: 'Too much autonomy: an extension that deletes a person\'s documents without any confirmation from them.', source: S.owaspAgency, check: 'performs deletions without any confirmation from the user' },
    { id: 'ag-f39', text: 'Enforce authorization in the downstream systems rather than relying on an LLM to decide whether an action is allowed.', source: S.owaspAgency, check: 'Implement authorization in downstream systems rather than relying on an LLM to decide if an action is allowed or not' },
    { id: 'ag-f40', text: 'In OWASP\'s example, a crafted incoming email tricks a mail-summarizing assistant that can also send mail into forwarding private messages.', source: S.owaspAgency, check: 'a maliciously-crafted incoming email tricks the LLM' },
    { id: 'ag-f41', text: 'Indirect prompt injection happens when an LLM takes in outside content, such as websites or files, that changes its behavior.', source: S.owaspInjection, check: 'Indirect prompt injections occur when an LLM accepts input from external sources' },
  ]),
  check('check-least-agency', 'Badge check: least agency', [
    treeQuestion('Which root cause does each case show?', {
      root: 'Excessive agency',
      parents: [
        { id: 'functionality', label: 'Too many functions' },
        { id: 'permissions', label: 'Too many permissions' },
        { id: 'autonomy', label: 'Too much autonomy' },
      ],
      cards: [
        { id: 'read-delete', label: 'A reader tool that can also delete', under: 'functionality', factId: 'ag-f36' },
        { id: 'left-connected', label: 'A tool tried once, dropped, still connected', under: 'functionality', factId: 'ag-f46' },
        { id: 'db-write', label: 'A read-only job with write rights', under: 'permissions', factId: 'ag-f37' },
        { id: 'no-confirm', label: 'Deletes files without asking anyone', under: 'autonomy', factId: 'ag-f38' },
      ],
      explain: 'Cut the tools it does not need, the rights it does not need, and the actions it takes without a person.', factId: 'ag-f35',
    }),
    { type: 'single', prompt: 'Where should the rule about whether an action is allowed be enforced?', choices: ['In the downstream system itself', 'In the model\'s prompt', 'In the tool\'s description', 'Nowhere: trust the model'], answer: 'In the downstream system itself', explain: 'Complete mediation: authorize in the systems the agent reaches, not by asking the model.', factId: 'ag-f39' },
    // the lesson's own case, not publication dates (2026-12-10 replay: a timeline of three dates sat in a badge check
    // about least agency, while indirect prompt injection was never scored)
    slotQuestion('How does OWASP\'s crafted-email attack on a mail assistant unfold, step by step?', {
      slots: [
        { id: 'arrives', label: 'First', caption: 'Outside content reaches the model.' },
        { id: 'steers', label: 'Then', caption: 'That content, not the person, now steers it.' },
        { id: 'acts', label: 'Finally', caption: 'A function it never needed does the damage.' },
      ],
      pieces: [
        { id: 'p-arrives', label: 'A crafted email arrives', slot: 'arrives', factId: 'ag-f40' },
        { id: 'p-steers', label: 'Indirect prompt injection', slot: 'steers', factId: 'ag-f41' },
        { id: 'p-acts', label: 'Its send tool forwards private mail', slot: 'acts', factId: 'ag-f36' },
      ],
      decoys: ['The person asks it to forward them'],
      explain: 'Outside content changed its behavior (indirect prompt injection), and a summarizer that could also send mail had more function than it needed.', factId: 'ag-f40',
    }),
  ]),
]

export const AGENTS_ON_YOUR_CANVAS = Object.freeze({
  slug: 'agents-on-your-canvas',
  title: 'Put an agent on your team\'s canvas: MCP, tools and approvals',
  summary: 'A course for teams: workflows or agents, five patterns, MCP in plain words, a person in the loop, and least agency, with Slatebox as the worked example.',
  description: `Five lessons on bringing an agent into a team's shared work safely, written in our own words from Anthropic's "Building effective agents", the MCP specification and docs, the OWASP Top 10 for LLM Applications 2025 and Slatebox's own docs, each cited and linked. About 30 minutes on the slate. No code needed. Practice in every lesson with hints; pass each badge check to earn a certificate of completion. ${AGENTS_NOT_ENDORSED} Course text: CC BY 4.0.`,
  course: {
    title: 'Put an agent on your team\'s canvas: MCP, tools and approvals',
    summary: 'Pick the simplest pattern, connect tools over MCP, keep a person in the loop, and switch off what an agent does not need. Practice with hints, then pass each badge check.',
    level: 'core',
    minutes: 30,
    completion: { passMark: 80 },
    badge: { name: 'Agents on a team canvas', color: '#7c3aed', criteria: 'Worked through every lesson and passed each of the five badge checks at 80% or better, with no hints, in at most three attempts per window.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  script: agentsScript(steps),
})
