// The guided script of "Put an agent on your team's canvas: MCP, tools and approvals" (course v2, camera 2;
// imports/api/common/learn/course-script.mjs has the schema): a section per lesson, each teaching first (its exhibit:
// the posts, specification pages and docs it cites, one short named quote where it helps), then practice with a hint,
// then the badge check. A guess (a prediction or an estimate, never scored) comes after the teaching it asks about
// (owner 2026-12-13: never ask what was not covered).
//
// Interactions, each picked for its concept: a prediction about what the most successful teams used, a tree for which
// pattern fits a job, a flow for one tool call over MCP, an estimate for the context a full tool list costs, a ranking
// of which actions need a person, a tree for who decides on Slatebox, spectrums for where the team stands, and a
// reflection that names one agent and what to switch off. Every graded truth names its fact
// (agents-on-your-canvas.mjs); every fact names its page. Art is the app's own kit; no logo.
import { estimate, pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-simplest-thing', 'c-check-simplest-thing', 'x-five-patterns', 'c-check-five-patterns', 'x-mcp-plug'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-simplest-thing': ['ag-f1', 'ag-f2', 'ag-f3', 'ag-f4', 'ag-f5'],
  'x-five-patterns': ['ag-f7', 'ag-f8', 'ag-f9', 'ag-f10', 'ag-f11', 'ag-f12', 'ag-f13', 'ag-f14', 'ag-f15', 'ag-f44', 'ag-f45'],
  'x-mcp-plug': ['ag-f16', 'ag-f18', 'ag-f20', 'ag-f21', 'ag-f22', 'ag-f24'],
  'x-person-in-the-loop': ['ag-f27', 'ag-f30', 'ag-f32', 'ag-f33'],
  'x-least-agency': ['ag-f35', 'ag-f36', 'ag-f46', 'ag-f37', 'ag-f38', 'ag-f39', 'ag-f40', 'ag-f41'],
})

export const AGENTS_VERIFIED = '2026-12-08'
export const AGENTS_NOT_ENDORSED = 'Not affiliated with or endorsed by Anthropic, the Model Context Protocol project or OWASP.'
/** The pages the course cites (facts and short quotes only; nothing adapted). */
export const AGENTS_SOURCES = Object.freeze({
  bea: 'https://www.anthropic.com/engineering/building-effective-agents',
  mcpNews: 'https://www.anthropic.com/news/model-context-protocol',
  mcpIntro: 'https://modelcontextprotocol.io/docs/getting-started/intro',
  mcpArch: 'https://modelcontextprotocol.io/docs/learn/architecture',
  mcpTools: 'https://modelcontextprotocol.io/specification/2025-11-25/server/tools',
  owaspAgency: 'https://genai.owasp.org/llmrisk/llm062025-excessive-agency/',
  owaspInjection: 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/',
  sbMcp: 'https://docs.slatebox.com/developers/slateboxapi/mcp/',
  sbSuggest: 'https://docs.slatebox.com/using-slatebox/agent-suggestions/',
  sbInvite: 'https://docs.slatebox.com/using-slatebox/invite-agents/',
  sbExec: 'https://docs.slatebox.com/developers/slateboxapi/exec/',
})
const S = AGENTS_SOURCES

// One palette per lesson, each from a course already passing the contrast test (ink and muted 4.5:1 on bg and bg2,
// accent 3:1 on bg): a canvas at night, then a circuit green, a signal blue, an approval amber and a warning red.
const ERAS = [
  { id: 'opening', title: 'Agents on a team canvas', span: 'Five lessons', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
  { id: 'simple', title: 'Workflows and agents', span: 'Lesson 1', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'patterns', title: 'Five patterns', span: 'Lesson 2', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'mcp', title: 'MCP', span: 'Lesson 3', palette: { bg: '#071a2b', bg2: '#0f2f4d', ink: '#eaf6ff', accent: '#4fd1ff', accent2: '#ffd166', muted: '#a9c4da' } },
  { id: 'loop', title: 'A person in the loop', span: 'Lesson 4', palette: { bg: '#18140b', bg2: '#332a14', ink: '#fdf8ec', accent: '#fbbf24', accent2: '#67e8f9', muted: '#d8cba8' } },
  { id: 'least', title: 'Least agency', span: 'Lesson 5', palette: { bg: '#120808', bg2: '#2a1112', ink: '#fbefee', accent: '#ff4d4f', accent2: '#5fd4f4', muted: '#d0b3b2' } },
]

const article = (id, title, org, date, url, check) => ({ id, type: 'article', title, org, date, venue: org, url, verifiedAt: AGENTS_VERIFIED, check })
const pageOf = (id, title, org, date, url, check) => ({ id, type: 'page', title, org, date, venue: org, url, verifiedAt: AGENTS_VERIFIED, check })
const A = {
  bea: article('building-effective-agents', 'Building effective agents', 'Anthropic', '2024-12', S.bea, 'Building effective agents'),
  mcpNews: pageOf('mcp-announcement', 'Introducing the Model Context Protocol', 'Anthropic', '2024-11', S.mcpNews, 'Introducing the Model Context Protocol'),
  mcpIntro: pageOf('mcp-intro', 'What is the Model Context Protocol (MCP)?', 'Model Context Protocol', '2025-11', S.mcpIntro, 'Think of MCP like a USB-C port for AI applications'),
  mcpArch: pageOf('mcp-architecture', 'Architecture overview', 'Model Context Protocol', '2025-11', S.mcpArch, 'MCP follows a client-server architecture'),
  mcpTools: pageOf('mcp-tools', 'Specification: Tools (version 2025-11-25)', 'Model Context Protocol', '2025-11', S.mcpTools, 'Tools enable models to interact with external systems'),
  owaspAgency: pageOf('owasp-llm06', 'LLM06:2025 Excessive Agency', 'OWASP Gen AI Security Project', '2024-11', S.owaspAgency, 'LLM06:2025 Excessive Agency'),
  owaspInjection: pageOf('owasp-llm01', 'LLM01:2025 Prompt Injection', 'OWASP Gen AI Security Project', '2024-11', S.owaspInjection, 'Indirect prompt injections occur when an LLM accepts input from external sources'),
  sbMcp: pageOf('slatebox-mcp', 'Connect an assistant: Agents and MCP', 'Slatebox', '2026-12', S.sbMcp, 'Connect an assistant: Agents and MCP'),
  sbSuggest: pageOf('slatebox-suggestions', 'Keep or discard what agents suggest', 'Slatebox', '2026-12', S.sbSuggest, 'Keep or discard one change'),
  sbInvite: pageOf('slatebox-invite', 'Invite an outside agent onto a slate', 'Slatebox', '2026-12', S.sbInvite, 'Invite an outside agent, any MCP server, onto a slate'),
  sbExec: pageOf('slatebox-exec', 'Exec: how agents work with Slatebox', 'Slatebox', '2026-12', S.sbExec, 'Saves that wait for confirmation'),
}

const exhibit = (stepId, era, title, when, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when, hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Your guess, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: AGENTS_VERIFIED })
/** A practice tree (unlimited tries, a hint, never counted toward the badge). */
const practiceTree = (id, stepId, era, prompt, { root, parents, cards, hint, factId, title = 'Practice: sort them' }) => ({
  id, pathStepId: stepId, era, kind: 'tree', title, interactionId: id, teaches: 'is-a', prompt, root, parents, cards, hint, factId,
})

/** The script, given the course's path steps (lessons with their facts, checks). */
export function agentsScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`agents script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    simple: exhibit('simplest-thing', 'simple', lesson('simplest-thing').title, 'December 2024', 'road-ahead', 'A road ahead: the simplest path that gets there.', [A.bea], {
      ...notes('simplest-thing'),
      quote: quote('they were building with simple, composable patterns', 'Anthropic, Building effective agents', S.bea),
      beforeAfter: { before: 'Start with the most autonomous agent', after: 'Start with one good call; add steps only when needed' },
    }),
    patterns: exhibit('five-patterns', 'patterns', lesson('five-patterns').title, 'Pick by the job', 'data-cloud', 'Linked points: five ways to wire models and tools together.', [A.bea], {
      ...notes('five-patterns'),
      beforeAfter: { before: 'One giant prompt does everything', after: 'Chain, route, split, orchestrate or evaluate' },
      buildsOn: [{ id: 'x-simplest-thing', label: 'The simplest thing' }],
    }),
    mcp: exhibit('mcp-plug', 'mcp', lesson('mcp-plug').title, 'November 2024', 'city-skyline', 'A skyline of services, each reachable through the same plug.', [A.mcpNews, A.mcpIntro, A.mcpArch, A.mcpTools], {
      ...notes('mcp-plug'),
      quote: quote('Think of MCP like a USB-C port for AI applications.', 'Model Context Protocol docs', S.mcpIntro),
      beforeAfter: { before: 'A custom integration per tool, per assistant', after: 'One server per tool, for any assistant' },
      buildsOn: [{ id: 'x-five-patterns', label: 'Patterns need tools' }],
    }),
    slatebox: {
      ...exhibit('mcp-plug', 'mcp', 'Your canvas as an MCP server', 'Try it', 'remote-desk', 'A desk with an assistant and a shared slate side by side.', [A.sbMcp], {
        whatChanged: 'Slatebox runs a hosted MCP server (its address is in the docs linked here). Add it to Claude, ChatGPT or Cursor as a remote server; you sign in and choose what the assistant may do.',
        whyItMattered: 'A short default tool list keeps the assistant\'s context free for your work, and every other tool still answers by name. The same rules and approvals apply on your own server.',
        beforeAfter: { before: 'Copy and paste between chat and the board', after: 'The assistant draws on the shared slate' },
        buildsOn: [{ id: 'x-mcp-plug', label: 'One plug, many tools' }],
      }),
      id: 'x-mcp-plug-slatebox',
    },
    loop: exhibit('person-in-the-loop', 'loop', lesson('person-in-the-loop').title, 'Every tool call', 'team-meeting', 'A team around one table, deciding together what to keep.', [A.mcpTools, A.bea, A.sbSuggest], {
      ...notes('person-in-the-loop'),
      quote: quote('always be a human in the loop with the ability to deny tool invocations', 'Model Context Protocol specification, Tools', S.mcpTools),
      beforeAfter: { before: 'The agent acts, you find out later', after: 'The agent suggests, a person keeps or discards' },
      buildsOn: [{ id: 'x-mcp-plug-slatebox', label: 'Your canvas over MCP' }],
    }),
    held: {
      ...exhibit('person-in-the-loop', 'loop', 'Held, ghosted, approved', 'On a slate', 'civic-building', 'A civic building: rules that hold no matter who asks.', [A.sbSuggest, A.sbInvite, A.sbExec], {
        whatChanged: 'Three gates on Slatebox: an agent\'s edits wait as ghost notes to keep or discard; an invited agent\'s outside changes wait for Approve; a script\'s risky save is held for confirmation.',
        whyItMattered: 'Anyone who can edit can pause every agent on a slate at once. The approval is a button a person presses, not a promise in a prompt.',
        beforeAfter: { before: 'Trust the agent\'s judgment', after: 'Keep, discard, approve or pause' },
        buildsOn: [{ id: 'x-person-in-the-loop', label: 'Someone can say no' }],
      }),
      id: 'x-person-in-the-loop-held',
    },
    least: exhibit('least-agency', 'least', lesson('least-agency').title, '2025 Top 10', 'growth-summit', 'A narrow path up: only the tools the climb needs.', [A.owaspAgency, A.owaspInjection, A.mcpTools], {
      ...notes('least-agency'),
      quote: quote('excessive functionality; excessive permissions; excessive autonomy', 'OWASP, LLM06:2025 Excessive Agency', S.owaspAgency),
      beforeAfter: { before: 'Give it every tool, just in case', after: 'Only the tools, rights and autonomy the job needs' },
      buildsOn: [{ id: 'x-person-in-the-loop-held', label: 'Gates a person controls' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'simplest-thing', 'A Slatebox course', 'Put an agent on your team\'s canvas', { scene: 'agent-canvas', alt: 'A shared canvas of cards, an agent\'s cursor drafting a new one, and Approve and Deny buttons under a person\'s hand.' },
      'Five lessons: when an agent is worth it, the patterns that work, MCP in plain words, a person in the loop, and what to switch off. Slatebox is the worked example; the ideas fit any team and any agent.'),
    spectrum('q-start-confidence', 'simplest-thing', 'opening', 'Before we start: how sure are you that you could let an agent edit your team\'s work without it doing something you did not want?', ['Not at all', 'Completely sure'], { title: 'How sure are you?' }),
    // ---- lesson 1: the post, then what the best teams shared
    chapter('ch-simple', 'simple', 'simplest-thing', 'Lesson 1', 'Workflows, agents, and the simplest thing that works', { scene: 'road-ahead', alt: 'A road ahead.' }),
    X.simple,
    predict('q-predict-simple', 'simplest-thing', 'simple', 'Across dozens of teams building agents, what did the most successful ones have in common?',
      ['Simple, composable patterns', 'The most complex framework', 'The biggest model available', 'Fully autonomous agents'],
      'Simple, composable patterns',
      'Simple, composable patterns: not complex frameworks. Start with the simplest thing, and add steps only when they earn their cost.',
      'ag-f4', [A.bea.url]),
    eraCheck('simple', 'check-simplest-thing', 'Badge check: workflows and agents'),
    // ---- lesson 2: teach, practice the tree
    chapter('ch-patterns', 'patterns', 'five-patterns', 'Lesson 2', 'Five workflow patterns', { scene: 'data-cloud', alt: 'Linked points.' }),
    X.patterns,
    practiceTree('q-which-pattern', 'five-patterns', 'patterns', 'Which pattern fits each job?', {
      root: 'A job for models and tools',
      parents: [
        { id: 'chain', label: 'Prompt chaining' },
        { id: 'route', label: 'Routing' },
        { id: 'parallel', label: 'Parallelization' },
        { id: 'orchestrate', label: 'Orchestrator-workers' },
        { id: 'evaluate', label: 'Evaluator-optimizer' },
      ],
      cards: [
        { id: 'outline', label: 'Outline, check it, then write the document', under: 'chain', factId: 'ag-f7' },
        { id: 'support', label: 'Send refunds and tech questions to different handlers', under: 'route', factId: 'ag-f12' },
        { id: 'review', label: 'Several prompts each scan code for vulnerabilities', under: 'parallel', factId: 'ag-f13' },
        { id: 'files', label: 'Change many files, which ones unknown in advance', under: 'orchestrate', factId: 'ag-f14' },
        { id: 'translate', label: 'Translate, critique, translate again', under: 'evaluate', factId: 'ag-f15' },
      ],
      hint: 'Look at the shape: fixed steps, sorting by kind, the same work many times, unknown subtasks, or a draft and a critic.',
      factId: 'ag-f10',
    }),
    eraCheck('patterns', 'check-five-patterns', 'Badge check: five patterns'),
    // ---- lesson 3: teach, then before MCP, practice the flow, guess, then Slatebox's server
    chapter('ch-mcp', 'mcp', 'mcp-plug', 'Lesson 3', 'MCP: one plug for many tools', { scene: 'city-skyline', alt: 'A skyline of services.' }),
    X.mcp,
    predict('q-predict-before-mcp', 'mcp-plug', 'mcp', 'Before MCP, how did an assistant connect to each new data source?',
      ['A custom integration for each one', 'One shared standard', 'It could not connect at all', 'By email'],
      'A custom integration for each one',
      'Every new source needed its own custom implementation. MCP replaces that with one open standard any assistant can speak.',
      'ag-f16', [A.mcpNews.url]),
    { ...pipeline('q-tool-call', 'mcp-plug', 'mcp', 'One tool, from connecting to calling: what happens first, and what next?', {
      slots: [
        { id: 'connect', label: 'First', caption: 'The host opens a client for the server.' },
        { id: 'discover', label: 'Then', caption: 'The client asks for the server\'s tools with tools/list.' },
        { id: 'call', label: 'Finally', caption: 'The model chooses a tool from its name and schema, and calls it.' },
      ],
      pieces: [
        { id: 'p-connect', label: 'Open a client per server', slot: 'connect', factId: 'ag-f20' },
        { id: 'p-discover', label: 'List the tools', slot: 'discover', factId: 'ag-f21' },
        { id: 'p-call', label: 'Model picks and calls one', slot: 'call', factId: 'ag-f22' },
      ],
      decoys: ['Paste a password into the chat'],
      factId: 'ag-f20', title: 'Practice: assemble the flow',
    }), hint: 'A client cannot list tools before it is connected, and the model cannot call a tool it has not seen.' },
    { ...estimate('q-guess-context', 'mcp-plug', 'mcp', 'Listing every Slatebox tool would take about how many tokens of an assistant\'s context?', {
      scale: 'log', range: [1000, 1000000], unit: 'number', format: 'count', answer: 100000, tolerance: { kind: 'ratio', full: 0.5, half: 1 },
      reveal: 'Well over 100,000 tokens, before you type a word. So Slatebox lists about ten core tools (about 9,000 tokens) and every other tool still answers by name.', factId: 'ag-f24', title: 'Your guess',
    }), hint: 'Each tool carries a name, a description and a full input schema. Think thousands of tokens for ten tools, then scale up.' },
    X.slatebox,
    eraCheck('mcp', 'check-mcp-plug', 'Badge check: MCP'),
    // ---- lesson 4: rank, teach, practice the tree, Slatebox's gates
    chapter('ch-loop', 'loop', 'person-in-the-loop', 'Lesson 4', 'A person in the loop', { scene: 'team-meeting', alt: 'A team around one table.' }),
    rank('q-rank-approve', 'person-in-the-loop', 'loop', 'Which agent action would you most want a person to approve first?', ['Deleting notes', 'Sharing a slate more widely', 'Rewriting many notes at once', 'Adding one sticky note'], { direction: 'needs a person most', teaches: 'priority', title: 'Rank it' }),
    X.loop,
    X.held,
    practiceTree('q-who-decides', 'person-in-the-loop', 'loop', 'On Slatebox, what happens to each change?', {
      root: 'An agent wants to change something',
      parents: [
        { id: 'ghost', label: 'A ghost until someone keeps it' },
        { id: 'approve', label: 'Waits for Approve' },
        { id: 'held', label: 'Held for confirmation' },
      ],
      cards: [
        { id: 'add-notes', label: 'An assistant adds two notes to a slate', under: 'ghost', factId: 'ag-f30' },
        { id: 'close-issue', label: 'An invited agent wants to close an outside issue', under: 'approve', factId: 'ag-f32' },
        { id: 'delete-notes', label: 'A script deletes three notes', under: 'held', factId: 'ag-f33' },
      ],
      hint: 'Edits on the slate wait as ghosts; changes outside Slatebox wait for Approve; risky script saves are held.',
      factId: 'ag-f30', title: 'Practice: who decides?',
    }),
    eraCheck('loop', 'check-person-in-the-loop', 'Badge check: a person in the loop'),
    // ---- lesson 5: stance, teach
    chapter('ch-least', 'least', 'least-agency', 'Lesson 5', 'Least agency: what to switch off', { scene: 'growth-summit', alt: 'A narrow path up.' }),
    spectrum('q-agency-today', 'least-agency', 'least', 'Today, how much can the agents your team uses do without asking anyone?', ['Nothing without asking', 'Anything they like']),
    X.least,
    eraCheck('least', 'check-least-agency', 'Badge check: least agency'),
    // ---- closing
    reflect('q-reflect', 'least-agency', 'least', 'Name one agent your team uses or wants. Which tool, permission or bit of autonomy would you switch off first, and who approves the rest?'),
    spectrum('q-end-confidence', 'least-agency', 'opening', 'Now: how sure are you that you could let an agent edit your team\'s work without it doing something you did not want?', ['Not at all', 'Completely sure'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'least-agency', 'Where this comes from', 'Built on the sources, in our own words', { scene: 'learning', alt: 'Books under a lamp: posts, specifications and docs, read and retold.' },
      `Written in our own words from Anthropic's "Building effective agents" and its MCP announcement, the MCP specification and docs, the OWASP Top 10 for LLM Applications 2025 and Slatebox's docs, each cited and linked; quotes are short and named. ${AGENTS_NOT_ENDORSED} Try it: add Slatebox's MCP server to your assistant and ask it to draw on a slate.`),
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Agents on a team canvas', body: 'Worked through every lesson and passed each badge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'agents script')
  return {
    v: 1, courseId: 'agents-on-your-canvas', readOnly: true,
    camera: 2,
    eras: ERAS,
    type: { display: 'Space Grotesk', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Facts and one short named quote from Anthropic\'s "Building effective agents" (2024-12-19) and "Introducing the Model Context Protocol" (2024-11-25), cited and linked, never copied beyond the quote.', who: 'Anthropic', license: 'Cited, not copied', url: S.bea },
      { what: 'Facts and short named quotes from the Model Context Protocol docs and specification (Tools, version 2025-11-25), cited and linked.', who: 'Model Context Protocol', license: 'Cited, not copied', url: S.mcpTools },
      { what: 'Facts and one short named quote from the OWASP Top 10 for LLM Applications 2025 (LLM06 Excessive Agency, LLM01 Prompt Injection), cited and linked.', who: 'OWASP Gen AI Security Project', license: 'Cited, not copied', url: S.owaspAgency },
      { what: 'Facts from Slatebox\'s own documentation (agents and MCP, agent suggestions, invited agents, exec), cited and linked.', who: 'Slatebox LLC and contributors', license: 'Cited, not copied', url: S.sbMcp },
      { what: 'Typefaces: Space Grotesk, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
