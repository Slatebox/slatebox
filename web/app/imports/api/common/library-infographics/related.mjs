// Where each built-in infographic leads next (corpus audit 2026-12-08: "No item ends with a next step"): the course,
// presentation, smart component or slate that goes deeper on the same topic, in the order a reader would want them.
// Kept apart from index.mjs (the infographics' content, read by the server at start) so the item page, which shows
// these, does not carry the content of every infographic in its code. Pure data; library-next.mjs reads it.
//
// Each entry: { slug, kind, title } for an item in Slatebox's own library (built-ins, seeded on every server), or
// { href, kind: 'page', title } for a page on slatebox.com. Titles are the items' own.

const course = (slug, title) => Object.freeze({ slug, kind: 'course', title })
const deck = (slug, title) => Object.freeze({ slug, kind: 'presentation', title })
const sheet = (slug, title) => Object.freeze({ slug, kind: 'infographic', title })
const component = (slug, title) => Object.freeze({ slug, kind: 'component', title })
const slate = (slug, title) => Object.freeze({ slug, kind: 'slate', title })
const page = (href, title) => Object.freeze({ href, kind: 'page', title })

export const INFOGRAPHIC_RELATED = Object.freeze({
  'how-mcp-works': [
    deck('mcp-in-10-minutes', 'MCP in 10 minutes: how agents use tools'),
    sheet('prompt-injection-how-it-works', 'Prompt injection: how it works and how to defend'),
    page('https://slatebox.com/developers/', 'Connect your own agent to Slatebox over MCP'),
  ],
  'soc-2-path-in-8-steps': [
    course('secure-your-startup', 'Secure your startup: the founder’s decisions'),
    deck('nist-csf-2-in-10-minutes', 'NIST CSF 2.0 in 10 minutes'),
    sheet('incident-response-life-cycle-nist', 'The incident response life cycle (NIST)'),
  ],
  'incident-response-life-cycle-nist': [
    course('incident-response', 'Incident response for teams'),
    deck('running-a-blameless-postmortem', 'Running a blameless postmortem'),
    course('ransomware-tabletop', 'Ransomware tabletop'),
  ],
  'what-an-llm-eval-is': [
    course('evals-for-llm-apps', 'Evals: how to tell if an LLM app works'),
    sheet('rag-vs-fine-tuning', 'RAG vs fine-tuning'),
    sheet('prompt-injection-how-it-works', 'Prompt injection: how it works and how to defend'),
  ],
  'okrs-vs-kpis': [
    slate('okr-health-check', 'OKR health check'),
    component('goals-owners', 'Goals & owners'),
    sheet('dora-four-keys', 'The four DORA keys'),
  ],
  'a-sprint-one-page': [
    deck('scrum-guide-in-10-minutes', 'The Scrum Guide in 10 minutes'),
    sheet('retro-formats-at-a-glance', 'Retro formats at a glance'),
    component('retro', 'Retro'),
  ],
  'dora-four-keys': [
    deck('running-a-blameless-postmortem', 'Running a blameless postmortem'),
    course('git-for-teams', 'Git for teams: branches, reviews and undo'),
    sheet('okrs-vs-kpis', 'OKRs vs KPIs'),
  ],
  'wcag-color-contrast-at-a-glance': [
    course('accessibility-for-product-teams', 'Accessibility for product teams'),
    deck('eleven-design-principles-govuk', 'Eleven design principles from GOV.UK'),
  ],
  'rag-vs-fine-tuning': [
    sheet('what-an-llm-eval-is', 'What an LLM eval is'),
    course('evals-for-llm-apps', 'Evals: how to tell if an LLM app works'),
    sheet('how-a-transformer-reads-a-sentence', 'How a transformer reads a sentence'),
  ],
  'how-a-transformer-reads-a-sentence': [
    course('transformer-visually', 'Inside a transformer, visually'),
    course('tokenizer-from-scratch', 'Build a tokenizer from scratch'),
    course('gpt-from-scratch', 'Build a GPT from scratch'),
  ],
  'phishing-kill-chain': [
    course('security-awareness', 'Security awareness basics'),
    deck('passkeys-explained', 'Passkeys explained: the end of phishable passwords'),
    deck('lapsus-how-a-breach-happens', 'How a breach happens: the Lapsus$ story'),
  ],
  'retro-formats-at-a-glance': [
    component('retro', 'Retro'),
    deck('running-a-team-retrospective', 'Run a retrospective that changes something'),
    sheet('a-sprint-one-page', 'A sprint, one page'),
  ],
  'c4-model-for-architecture': [
    page('https://slatebox.com/recipes/architecture-diagram-from-code/', 'Keep an architecture diagram in step with your code'),
    slate('threat-model-data-flow-diagram', 'Threat model: data-flow diagram'),
    course('threat-modeling-as-a-team', 'Threat modeling as a team'),
  ],
  'prompt-injection-how-it-works': [
    deck('llm-app-security-risks-2025', 'Top 10 security risks for LLM apps (2025)'),
    sheet('how-mcp-works', 'How MCP works'),
    course('threat-modeling-as-a-team', 'Threat modeling as a team'),
  ],
  // wave 4 (2026-12-08): teachers and agents
  'blooms-taxonomy-revised': [
    deck('retrieval-practice-in-10-minutes', 'Make it stick: retrieval practice in 10 minutes'),
    deck('formative-assessment-in-10-minutes', 'Where are they now? Formative assessment in 10 minutes'),
    course('check-before-you-share', 'Check before you share: lateral reading for students'),
    page('https://slatebox.com/education/', 'Free for K-12 and higher ed'),
  ],
  'agent-workflow-patterns': [
    course('agents-on-your-canvas', 'Put an agent on your team\'s canvas: MCP, tools and approvals'),
    sheet('how-mcp-works', 'How MCP works'),
    course('evals-for-llm-apps', 'Evals: how to tell if an LLM app works'),
    sheet('prompt-injection-how-it-works', 'Prompt injection: how it works and how to defend'),
  ],
})
