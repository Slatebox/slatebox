// What to take next after each built-in course (corpus audit 2026-12-08: "No item ends with a next step"; detail pages
// had no related items and the finale's Next course only ever offered a course of 15 minutes or less, which no
// built-in course is). Data only: the course page's "Keep going" row reads it, and the finale's Next course
// (recall.mjs nextCourse) falls back to the first related course here when no quick course of the same topic fits.
//
// Each entry names library items by slug (courses in this folder, presentations in library-decks/, infographics in
// library-infographics/), most useful first, with the title the library lists them under. Kept beside the course
// entries, not in them, so a change here never makes a new course version. scripts/learn-course-related.test.mjs
// holds every slug to a real built-in item.

const course = (slug, title) => Object.freeze({ kind: 'course', slug, title })
const deck = (slug, title) => Object.freeze({ kind: 'presentation', slug, title })
const info = (slug, title) => Object.freeze({ kind: 'infographic', slug, title })

const C = {
  ai: course('ai-2010-2026', 'AI from 2010 to 2026'),
  security: course('security-awareness', 'Security awareness basics'),
  ir: course('incident-response', 'Incident response for teams'),
  ransomware: course('ransomware-tabletop', 'Ransomware tabletop'),
  literacy: course('ai-literacy-at-work', 'AI literacy at work'),
  git: course('git-for-teams', 'Git for teams: branches, reviews and undo'),
  startup: course('secure-your-startup', 'Secure your startup: the founder\'s decisions'),
  threat: course('threat-modeling-as-a-team', 'Threat modeling as a team'),
  personal: course('personal-data-at-work', 'Handling personal data at work: GDPR and UK GDPR basics'),
  a11y: course('accessibility-for-product-teams', 'Accessibility for product teams'),
  backprop: course('backprop-from-scratch', 'Backprop from scratch: how a neural network learns'),
  gpt: course('gpt-from-scratch', 'Build a GPT from scratch'),
  transformer: course('transformer-visually', 'Inside a transformer, visually: one token\'s trip through an LLM'),
  tokenizer: course('tokenizer-from-scratch', 'Build a tokenizer from scratch'),
  bigrams: course('bigrams-to-mlp', 'Bigrams to an MLP: build a name generator'),
  evals: course('evals-for-llm-apps', 'Evals: how to tell if an LLM app works'),
  lateral: course('check-before-you-share', 'Check before you share: lateral reading for students'),
  agents: course('agents-on-your-canvas', 'Put an agent on your team\'s canvas: MCP, tools and approvals'),
  firstWeek: course('your-first-week-here', 'Your first week here: an onboarding course you copy and make yours'),
}
const D = {
  lapsus: deck('lapsus-how-a-breach-happens', 'How a breach happens: the Lapsus$ story'),
  passkeys: deck('passkeys-explained', 'Passkeys explained: the end of phishable passwords'),
  csf: deck('nist-csf-2-in-10-minutes', 'NIST CSF 2.0 in 10 minutes'),
  webTop10: deck('web-app-security-risks-2025', 'Top 10 web app security risks of 2025, at a glance'),
  govuk: deck('eleven-design-principles-govuk', 'Eleven design principles from GOV.UK'),
  scrum: deck('scrum-guide-in-10-minutes', 'The Scrum Guide in 10 minutes'),
  mcp: deck('mcp-in-10-minutes', 'MCP in 10 minutes: how agents use tools'),
  llmTop10: deck('llm-app-security-risks-2025', 'Top 10 security risks for LLM apps (2025), at a glance'),
  postmortem: deck('running-a-blameless-postmortem', 'Running a blameless postmortem'),
  zeroTrust: deck('zero-trust-explained', 'Zero trust, explained'),
  retrieval: deck('retrieval-practice-in-10-minutes', 'Make it stick: retrieval practice in 10 minutes'),
  formative: deck('formative-assessment-in-10-minutes', 'Where are they now? Formative assessment in 10 minutes'),
  retro: deck('running-a-team-retrospective', 'Run a retrospective that changes something'),
}
const I = {
  contrast: info('wcag-color-contrast-at-a-glance', 'Color contrast at a glance (WCAG)'),
  soc2: info('soc-2-path-in-8-steps', 'The SOC 2 path in 8 steps'),
  phishing: info('phishing-kill-chain', 'The phishing kill chain'),
  mcp: info('how-mcp-works', 'How MCP works'),
  irCycle: info('incident-response-life-cycle-nist', 'The incident response life cycle (NIST)'),
  eval: info('what-an-llm-eval-is', 'What an LLM eval is'),
  sprint: info('a-sprint-one-page', 'A sprint, one page'),
  dora: info('dora-four-keys', 'The four DORA keys'),
  rag: info('rag-vs-fine-tuning', 'RAG vs fine-tuning'),
  transformer: info('how-a-transformer-reads-a-sentence', 'How a transformer reads a sentence'),
  c4: info('c4-model-for-architecture', 'The C4 model for architecture'),
  injection: info('prompt-injection-how-it-works', 'Prompt injection: how it works and how to defend'),
  blooms: info('blooms-taxonomy-revised', 'Bloom’s taxonomy, revised, on one page'),
  agentPatterns: info('agent-workflow-patterns', 'Agent workflow patterns at a glance'),
}

export const LIBRARY_COURSE_RELATED = Object.freeze({
  'ai-2010-2026': Object.freeze([C.transformer, I.transformer, C.literacy, D.mcp]),
  'security-awareness': Object.freeze([I.phishing, D.passkeys, C.ir, C.personal]),
  'incident-response': Object.freeze([I.irCycle, D.postmortem, C.ransomware, D.csf]),
  'ransomware-tabletop': Object.freeze([C.ir, D.lapsus, D.csf, I.irCycle]),
  'ai-literacy-at-work': Object.freeze([C.agents, I.injection, C.lateral, C.evals]),
  'git-for-teams': Object.freeze([I.dora, D.postmortem, I.sprint, C.threat]),
  'secure-your-startup': Object.freeze([I.soc2, D.zeroTrust, C.security, C.ransomware]),
  'threat-modeling-as-a-team': Object.freeze([I.c4, D.webTop10, C.startup, D.llmTop10]),
  'personal-data-at-work': Object.freeze([C.security, I.phishing, C.firstWeek, D.passkeys]),
  'accessibility-for-product-teams': Object.freeze([I.contrast, D.govuk, C.git]),
  'backprop-from-scratch': Object.freeze([C.bigrams, C.gpt, C.tokenizer, I.transformer]),
  'gpt-from-scratch': Object.freeze([C.transformer, C.tokenizer, I.transformer, C.evals]),
  'transformer-visually': Object.freeze([C.gpt, I.transformer, C.tokenizer, C.ai]),
  'tokenizer-from-scratch': Object.freeze([C.gpt, C.transformer, I.transformer, I.injection]),
  'bigrams-to-mlp': Object.freeze([C.gpt, C.backprop, C.tokenizer, I.transformer]),
  'evals-for-llm-apps': Object.freeze([I.eval, C.agents, I.injection, C.literacy]),
  // the corpus additions of 2026-12-08; three older lists now point at them too (personal data, AI literacy, evals)
  // teachers: the other new teaching items (corpus wave, 2026-12-08) come right after the next course
  'check-before-you-share': Object.freeze([C.literacy, D.retrieval, I.blooms, D.formative]),
  'agents-on-your-canvas': Object.freeze([I.agentPatterns, D.mcp, I.mcp, C.evals]),
  'your-first-week-here': Object.freeze([C.security, D.retro, D.passkeys, C.personal]),
})

/** The related items of a course (by its slug), most useful first; [] for a course with none listed. */
export const relatedFor = (slug) => LIBRARY_COURSE_RELATED[String(slug || '')] || []

/** The related courses only, in order (the finale's Next course falls back to the first one the learner has not started). */
export const relatedCourseSlugs = (slug) => relatedFor(slug).filter((r) => r.kind === 'course').map((r) => r.slug)
