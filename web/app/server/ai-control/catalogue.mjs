// The surface catalogue: every place Slatebox asks a model or exposes an agent, in one list.
// A surface has a stable id (never renamed, only archived), a plain-English title, and `follows`:
// whose choice applies while nothing is set for it. Everything else that names AI features is
// derived from this list: the parts an administrator binds to a model (bindings.mjs), the features
// people choose for their own AI (connections.mjs AI_FEATURES, USE_KEYS), the request features each
// call site sends to req(), and the meter's estimates and ceilings (metering/prices.mjs). A new
// surface is one row here.
//
// Row fields:
//   id              slug, ^[a-z0-9][a-z0-9.-]{0,47}$ (a dot marks a part of a parent surface)
//   title           plain English, sentence case
//   follows         the surface whose choice applies while this one is unset; null for the root
//   needs           what a model must do for it: tools | vision | images | voice (talks in real time:
//                   only a realtime provider's models, server/voice; a voice part never falls back
//                   to a text model, and a text part never to a voice model) | listen (turns speech
//                   into text: only a listening provider's models, a streaming speech-to-text
//                   service; a listen part never falls back to a text or voice model, nor they to it)
//   requestFeatures the `feature` names call sites pass to req() for it
//   meterFeatures   the `feature` names runAIAction meters it under; estimate and ceiling (µ$) apply
//                   to each of them
//   builtinOnly     served by a built-in service, never a model choice (image search)
//   useKey          false: not a choice people make (admin test runs name their model per call)
//   ownServes       true with useKey false: no choice of its own, but a person's or team's own AI for the part it follows
//                   serves it too, and pays for it (a step of something they ask for, not work Slatebox pays for)
//   bindable        an administrator binds it to a model in AI control (default: when people choose it too);
//                   true with useKey false: an administrator's choice only (the eval judge)
//   ownRow          true: a row of its own on the AI settings page although it follows another
//                   surface (library follows chat but people choose it on the first row too)
//   branch          the surface ships on that branch; until it lands it is "Not in this build"
//   edition         'cloud' when only Slatebox Cloud has it
// Pure data and functions: no Meteor, so the node tests, exec and the browser can all read it.

const ID = /^[a-z0-9][a-z0-9.-]{0,47}$/
const NEEDS = ['tools', 'vision', 'images', 'voice', 'listen']

function defineSurfaces(rows) {
  const byId = new Map()
  const requestOwner = new Map()
  const meterOwner = new Map()
  for (const row of rows) {
    if (!ID.test(row.id || '')) throw new Error(`ai-control catalog: bad surface id ${row.id}`)
    if (byId.has(row.id)) throw new Error(`ai-control catalog: ${row.id} is listed twice`)
    if (typeof row.title !== 'string' || !row.title) throw new Error(`ai-control catalog: ${row.id} has no title`)
    if (row.follows != null && !byId.has(row.follows)) throw new Error(`ai-control catalog: ${row.id} follows ${row.follows}, which is not listed above it`)
    if (row.ownRow && (row.follows == null || row.follows === 'default')) throw new Error(`ai-control catalog: ${row.id} has its own row only when it follows a surface other than default`)
    if (row.builtinOnly && row.follows != null) throw new Error(`ai-control catalog: built-in-only ${row.id} follows nothing`)
    for (const need of row.needs || []) if (!NEEDS.includes(need)) throw new Error(`ai-control catalog: ${row.id} needs ${need}`)
    if ((row.needs || []).includes('voice') && row.needs.length !== 1) throw new Error(`ai-control catalog: voice part ${row.id} needs voice only (its tool runs through the surface's own text path)`)
    if ((row.needs || []).includes('listen') && row.needs.length !== 1) throw new Error(`ai-control catalog: listen part ${row.id} needs listen only (what it hears is read by the surface's own text path)`)
    const parent = row.follows != null ? byId.get(row.follows) : null
    if (parent && parent.id !== 'default' && parent.needs.includes('voice') !== (row.needs || []).includes('voice')) throw new Error(`ai-control catalog: ${row.id} and ${parent.id} must both talk or both not`)
    if (parent && parent.id !== 'default' && parent.needs.includes('listen') !== (row.needs || []).includes('listen')) throw new Error(`ai-control catalog: ${row.id} and ${parent.id} must both listen or both not`)
    if ((row.needs || []).includes('listen') && row.follows === 'default') throw new Error(`ai-control catalog: listen part ${row.id} never follows default (a text model cannot listen)`)
    for (const feature of row.requestFeatures || []) {
      if (requestOwner.has(feature)) throw new Error(`ai-control catalog: request feature ${feature} belongs to ${requestOwner.get(feature)} and ${row.id}`)
      requestOwner.set(feature, row.id)
    }
    for (const feature of row.meterFeatures || []) {
      if (meterOwner.has(feature)) throw new Error(`ai-control catalog: meter feature ${feature} belongs to ${meterOwner.get(feature)} and ${row.id}`)
      meterOwner.set(feature, row.id)
    }
    const surface = Object.freeze({
      id: row.id,
      title: row.title,
      follows: row.follows ?? null,
      needs: Object.freeze([...(row.needs || [])]),
      requestFeatures: Object.freeze([...(row.requestFeatures || [])]),
      meterFeatures: Object.freeze([...(row.meterFeatures || [])]),
      estimate: row.estimate ?? null,
      ceiling: row.ceiling ?? null,
      builtinOnly: Boolean(row.builtinOnly),
      useKey: row.useKey !== false && !row.builtinOnly,
      ownServes: row.ownServes === true,
      bindable: row.bindable ?? (row.useKey !== false && !row.builtinOnly),
      ownRow: Boolean(row.ownRow),
      branch: row.branch ?? null,
      edition: row.edition ?? null,
      inBuild: !row.branch,
    })
    byId.set(surface.id, surface)
  }
  return Object.freeze([...byId.values()])
}

// Order matters only for display: the rows that follow `default` are the features people choose
// first, in this order (Conversation and edits, Drafts and layouts, ...).
export const SURFACES = defineSurfaces([
  { id: 'default', title: 'Everything not set below', follows: null },
  { id: 'chat', title: 'Conversation and edits', follows: 'default', needs: ['tools'], requestFeatures: ['welcome', 'chat'], meterFeatures: ['welcome'], estimate: 2000, ceiling: 50000 },
  { id: 'chat.route', title: 'Deciding whether a message is an edit or a question', follows: 'chat', needs: ['tools'], requestFeatures: ['welcome-route'] },
  { id: 'generation', title: 'Drafts and layouts', follows: 'default', needs: ['tools'], requestFeatures: ['generation', 'layout'], meterFeatures: ['generation'], estimate: 30000, ceiling: 200000 },
  // Its own request feature arrives with the server-side ad-hoc prompts; until then it follows Drafting.
  { id: 'generation.notes', title: 'Rewriting, shortening and expanding a note', follows: 'generation', needs: [] },
  { id: 'presentation', title: 'Presentation planning', follows: 'default', needs: ['tools'], requestFeatures: ['presentation'], meterFeatures: ['presentation'], estimate: 10000, ceiling: 200000 },
  // Walkthroughs (server/walkthroughs): naming a recorded walkthrough's chapters and writing its summary.
  { id: 'walkthrough', title: 'Walkthroughs: chapter titles and summary', follows: 'presentation', needs: ['tools'], requestFeatures: ['walkthrough'], meterFeatures: ['walkthrough'], estimate: 3000, ceiling: 50000 },
  { id: 'vision', title: 'Reading images and diagrams', follows: 'default', needs: ['vision'], requestFeatures: ['vision'], meterFeatures: ['vision'], ceiling: 200000 },
  // Picture or document to diagram (server/diagram-import/vision.mjs, slates.importDiagram): one forced draw_diagram call reads
  // a whiteboard photo, a sketch, a screenshot, a PDF or a document into notes and lines, drawn as a new slate or as suggestions
  // to keep or discard. An agent request: the free agent allowance pays for it (metering/agent-allowance.mjs AGENT_FEATURES),
  // then Pro credits, a balance or the person's own key. Unset, it follows Reading images and diagrams.
  { id: 'vision.diagram', title: 'Turning pictures and documents into diagrams', follows: 'vision', needs: ['vision', 'tools'], requestFeatures: ['picture-diagram'], meterFeatures: ['picture-diagram'], estimate: 8000, ceiling: 200000 },
  // Roster picture to a class (server/roster/photo.mjs, Classes › Add a class): one forced read_roster call reads a
  // picture of a class list into first names and last initials the teacher reviews. The picture is never kept. An agent
  // request, as picture to diagram. Unset, it follows Reading images and diagrams.
  { id: 'vision.roster', title: 'Reading a picture of a class roster', follows: 'vision', needs: ['vision', 'tools'], requestFeatures: ['roster-picture'], meterFeatures: ['roster-picture'], estimate: 4000, ceiling: 100000 },
  { id: 'images', title: 'Generating images', follows: 'default', needs: ['images'], requestFeatures: ['image-generation', 'images'], meterFeatures: ['image-generation'], estimate: 30000 },
  { id: 'images.search', title: 'Finding pictures on the web', builtinOnly: true, requestFeatures: ['image-search'], meterFeatures: ['image-search'], estimate: 5000 },
  // Infographics (server/infographics, docs/infographics-contract.md §5): the agent reads the person's words, pages and
  // notes into a fact sheet (a source for every number) and plans the content as JSON only; code lays it out. An agent
  // request: the free agent allowance pays for it (metering/agent-allowance.mjs AGENT_FEATURES), then Pro credits, a
  // balance or the person's own key. Its vision check of the rendered variants runs inside the plan's metered action
  // (no meter feature of its own); unset, it follows Reading images and diagrams. The optional hero picture (P2-6) is made
  // on its own surface, which follows Generating images while unbound (an administrator binds an image model later), and
  // is metered under infographic-hero, on the free agent allowance too, at this row's estimate per picture.
// Planning follows Drafts and layouts while unset, so the features people choose first stay as they were.
  // A plan is priced whole before it starts (server/infographics/cost.mjs: the fact sheet, the content and a look at
  // each variant, at the bound models' prices): enough for a short one must be left to start, and every call is capped
  // to what the meter holds for it (budget.mjs). The estimate here is what a run usually costs at gemini-3.5-flash prices (G1
  // briefs, 2026-12-03: $0.042 to $0.043), the fallback when a run cannot be priced; the ceiling covers the most a run
  // may cost there at the default caps with the most sources it reads ($0.42 with the plan's 6,000-token cap, G2), and
  // a run at dearer prices has its own (cost.mjs ceilingMicros).
  { id: 'infographic', title: 'Infographics: facts and content planning', follows: 'generation', needs: ['tools'], requestFeatures: ['infographic'], meterFeatures: ['infographic'], estimate: 45000, ceiling: 420000 },
  { id: 'infographic.critique', title: 'Infographics: checking the rendered design', follows: 'vision', needs: ['vision'], requestFeatures: ['infographic-critique'] },
  { id: 'images.accent', title: 'Infographic hero images', follows: 'images', needs: ['images'], requestFeatures: ['image-accent'], meterFeatures: ['infographic-hero'], estimate: 80000, ceiling: 450000 },
  // Designs made in steps (server/design, README there; off unless settings.design.steps turns it on): the words and
  // the ideas, the drawing, and looking at true pictures of the result. A run is one metered request under `design`,
  // priced at the models these rows are bound to and held to settings.design.steps.ceilingMicros ($0.04 by default);
  // the estimate is what a usual run costs, for one that can't be priced. Each step is bound on its own, so a stronger
  // model can draw while a small one looks. They have no row of their own on the settings page; a person's or team's own
  // AI for the part each follows serves it (ownServes).
  { id: 'design.idea', title: 'Designs: the words and the idea', follows: 'generation', needs: ['tools'], requestFeatures: ['design-idea'], meterFeatures: ['design'], estimate: 23000, ceiling: 40000, useKey: false, ownServes: true, bindable: true },
  { id: 'design.draw', title: 'Designs: drawing the picture', follows: 'design.idea', requestFeatures: ['design-draw'], useKey: false, ownServes: true, bindable: true },
  { id: 'design.look', title: 'Designs: looking at the result', follows: 'vision', needs: ['vision'], requestFeatures: ['design-look'], useKey: false, ownServes: true, bindable: true },
  { id: 'shape', title: 'Drawing custom shapes', follows: 'default', needs: ['tools'], requestFeatures: ['shape'], meterFeatures: ['shape'], estimate: 8000, ceiling: 60000 },
  { id: 'workshop', title: 'Lane and map board conversation', follows: 'chat', needs: ['tools'], requestFeatures: ['lane-chat', 'map-chat'], meterFeatures: ['lane-chat', 'map-chat'], estimate: 3000, ceiling: 50000 },
  // Board drafting owns the `workshop` meter key; the canvas conversation and the agent meter under it too. A For you
  // build (workshops.js draftForYou) is a board draft on this surface metered under `personal.build`, a key of its own
  // so the personalization allowance (metering/allowance.mjs) can pay for it without paying for every board draft;
  // it has this row's estimate and ceiling (5,000 µ$, and the meter's default 50,000 µ$).
  // A start page tile's build (server/start/tiles-core.mjs) drafts each of its boards here too: one metered action for the
  // whole build, under `personal.build` for a signed-in person (the personalization allowance) and under `start.build` for a
  // guest (the guest allowance, metering/allowance.mjs GUEST_FEATURES), with this row's estimate per board.
  { id: 'workshop.draft', title: 'Drafting a new board or its rules', follows: 'workshop', needs: ['tools'], requestFeatures: ['workshop'], meterFeatures: ['workshop', 'personal.build', 'start.build'], estimate: 5000 },
  { id: 'canvas', title: 'Canvas conversation (drawing chat)', follows: 'chat', needs: ['tools'], requestFeatures: ['canvas'] },
  { id: 'agent.slatebox', title: 'The Slatebox agent (tasks, ask_agent, @mentions)', follows: 'canvas', needs: ['tools'], requestFeatures: ['agent'] },
  // Library refinement (server/library/refine-ai.mjs) has a row on the settings page of its own;
  // unset, it follows the conversation.
  // Library and connectors meter as they did when they landed: no estimate or ceiling of their own, so
  // the meter's workshop estimate and default ceiling apply (5,000 and 50,000 µ$).
  { id: 'library', title: 'Library review and refinement', follows: 'chat', ownRow: true, needs: ['tools'], requestFeatures: ['library-refine'], meterFeatures: ['library-refine'] },
  { id: 'connectors', title: 'Outside agents: planning and laying out results', follows: 'chat', needs: ['tools'], requestFeatures: ['connectors'], meterFeatures: ['connectors'] },
  // Recipes (enterprise/server/recipes): the agents that keep a project's slates up to date from a team's tools.
  // Unset, they follow outside agents; they meter as connectors do (the workshop estimate, the default ceiling).
  // Auto-organize with the agent (server/projects/organize.mjs): one forced tool call proposes folders and moves for a
  // project's slates, which a person keeps or discards. An agent request: the free agent allowance pays for it
  // (metering/agent-allowance.mjs AGENT_FEATURES), then Pro credits, a balance or the person's own key.
  { id: 'projects.organize', title: 'Organizing a project\u2019s slates', follows: 'chat', needs: ['tools'], requestFeatures: ['project-organize'], meterFeatures: ['project-organize'], estimate: 6000, ceiling: 80000 },
  // Building a course with the agent (server/learn/builder.mjs, Slatebox Learn): one forced tool call proposes a course
  // outline (modules, steps, key facts with sources) or drafts one step (a lesson, an overview, a knowledge check, an
  // exercise), which the author keeps or discards. An agent request: the free agent allowance pays for it
  // (metering/agent-allowance.mjs AGENT_FEATURES), then Pro credits, a balance or the person's own key.
  // Public courses (slatebox.com/courses, 2026-12-03) meter as 'course-public-build': Slatebox pays inside each build's own
  // ledger (server/learn/public-caps.mjs, the plan route: metering/policy.mjs SPONSORED_FEATURES), never the free agent allowance;
  // the public builder (server/learn/public-builder.mjs) sends its requests under that feature too, on this surface's model.
  { id: 'learn', title: 'Building courses with the agent', follows: 'chat', needs: ['tools'], requestFeatures: ['course-build', 'course-public-build'], meterFeatures: ['course-build', 'course-public-build'], estimate: 8000, ceiling: 120000 },
  { id: 'recipes', title: 'Recipes: keeping project slates up to date', follows: 'connectors', needs: ['tools'], requestFeatures: ['recipes'], meterFeatures: ['recipes'] },
  // Living architecture's architect (enterprise/recipes/github-architecture/architect.mjs, 2026-12-01): one run asks at
  // most 8 forced calls over a repository's folder and file names (never code), metered as one action under its own key
  // so the free agent allowance pays for it first (metering/agent-allowance.mjs AGENT_FEATURES), then Pro credits, a
  // balance or the person's own key. Its requests ask as 'architecture' (enterprise/server/recipes/runner.mjs
  // recipeFeature): unset, they follow the recipes row's model; an administrator may bind a model of its own here
  // (2026-12-02: the architect's naming may want a stronger model than the other recipes). Not a choice people
  // make (useKey false): a person's own key for recipes still pays for it, through the follow chain.
  { id: 'recipes.architecture', title: 'Living architecture: describing a repository', follows: 'recipes', needs: ['tools'], useKey: false, bindable: true, requestFeatures: ['architecture'], meterFeatures: ['architecture'], estimate: 20000, ceiling: 500000 },
  // The interview (About you): the agent asks about the person's work, one question a turn, and proposes facts
  // with its remember tool for the person to keep. A conversation turn, metered as one (chat's estimate and ceiling).
  { id: 'interview', title: 'Getting to know you (the interview)', follows: 'chat', needs: ['tools'], requestFeatures: ['interview'], meterFeatures: ['interview'], estimate: 2000, ceiling: 50000 },
  // For you (server/personal): from what the person keeps in About you and the names of the tools they connected, the
  // agent suggests 3 to 6 smart components and printable pages made for their work. One forced tool call (and at most
  // one retry), metered under its own key; building one is board drafting (workshop.draft, metered under 'personal.build').
  // Both are part of the personalization allowance (metering/allowance.mjs PERSONAL_FEATURES).
  { id: 'personal.suggest', title: 'Ideas made for you (For you)', follows: 'chat', needs: ['tools'], requestFeatures: ['personal.suggest'], meterFeatures: ['personal.suggest'], estimate: 3000, ceiling: 50000 },
  // Learning from a connected tool (About you › "Use <tool> to personalize", S3): one call turns a small, quarantined
  // sample of the tool into a few proposed facts with its propose_facts tool. One call, metered as a conversation turn.
  { id: 'profile.sources', title: 'Learning from your tools (About you)', follows: 'chat', needs: ['tools'], requestFeatures: ['profile.sources'], meterFeatures: ['profile.sources'], estimate: 2000, ceiling: 50000 },
  // Learning from a data export (About you › "Learn from a data export", S3): one call turns a few scrubbed fields of the
  // person's LinkedIn, Facebook or Instagram export into a few proposed facts with its propose_facts tool. Its sample is a
  // little longer than a tool's, so a little more than a conversation turn is held (3,000 µ$; the default 50,000 ceiling).
  { id: 'profile.import', title: 'Learning from your data exports (About you)', follows: 'chat', needs: ['tools'], requestFeatures: ['profile.import'], meterFeatures: ['profile.import'], estimate: 3000, ceiling: 50000 },
  // The use-case interview on the start page (/new, "Talk it through with Slatebox", server/start): the agent asks what the
  // person wants Slatebox to make and a few specific questions with its ask tool, one at a time, and ends with a plan of one
  // to four boards (propose_plan), kept as their own tile. A conversation turn, metered as one (chat's estimate and
  // ceiling); part of the personalization allowance for signed-in people and of the guest allowance for guests.
  { id: 'start.interview', title: 'Talking it through on the start page', follows: 'chat', needs: ['tools'], requestFeatures: ['start.interview'], meterFeatures: ['start.interview'], estimate: 2000, ceiling: 50000 },
  // Voice: talking with the agent in real time, full duplex (server/voice: the browser holds one
  // socket to this server, the server holds the provider's). One binding (voice) covers every voice
  // part, and each part can be bound on its own. The realtime model has one tool, send_to_slatebox,
  // which the browser runs through the part's own text path (Preview and Keep, the meter and the
  // audit trail stay that path's), so a voice part needs only voice. Metered per minute under its
  // own feature (server/voice/meter.mjs): the estimate is what one minute is held for, the ceiling
  // the most one minute may spend.
  { id: 'voice', title: 'Talking with the agent (voice)', follows: 'default', needs: ['voice'], requestFeatures: ['voice'], meterFeatures: ['voice'], estimate: 50000, ceiling: 200000 },
  { id: 'voice.chat', title: 'Voice: Ask Slatebox on slates and boards', follows: 'voice', needs: ['voice'], requestFeatures: ['voice-chat'], meterFeatures: ['voice-chat'], estimate: 50000, ceiling: 200000 },
  { id: 'voice.interview', title: 'Voice: getting to know you (the interview)', follows: 'voice', needs: ['voice'], requestFeatures: ['voice-interview'], meterFeatures: ['voice-interview'], estimate: 50000, ceiling: 200000 },
  // Slatebox Live (enterprise/server/live): the agent that builds a slate from a call. Both parts are an
  // administrator's choice only (useKey false): Slatebox pays for them on its own bindings (the meter's
  // plan route, metering/policy.mjs PLAN_PAID_FEATURES), so a person's or team's own connection never
  // serves them. Listening turns the call's audio into text with a streaming speech-to-text provider
  // (needs listen); unset, it uses the Deepgram key saved under AI control › Services, if any
  // (ai-control/resolve.mjs DEEPGRAM_LISTEN_ROUTE), never a text or voice model. It is metered per
  // minute held: the estimate is what one minute is held for, the ceiling the most one minute may spend
  // (µ$). Building folds each few seconds of what was said into the slate (one small tool call a window,
  // the call's recap and plain-language steering); unset, it follows the conversation's binding.
  { id: 'call.listen', title: 'Listening to calls: speech to text', follows: null, needs: ['listen'], useKey: false, bindable: true, requestFeatures: ['call-listen'], meterFeatures: ['call-listen'], estimate: 8000, ceiling: 20000 },
  { id: 'call.build', title: 'Building a slate from a call', follows: 'chat', needs: ['tools'], useKey: false, bindable: true, requestFeatures: ['call-build', 'call-recap', 'call-steer'], meterFeatures: ['call-build'], estimate: 2000, ceiling: 50000 },
  // Walkthroughs (server/walkthroughs): a voice recorded over a slate's presentation. Its speech to text
  // turns the saved recording into a transcript once it is saved (one file, not a stream); unset, it
  // follows Listening to calls. Its text part (walkthrough, above) names the chapters and writes the
  // summary; unset, it follows Presentation planning. Both are metered as agent use, never the plan
  // route (the free allowance first, then Pro credits or a balance): listening is held up front at the
  // model's price per minute for the recording's length; the estimate is a full-length recording at the
  // dearest price, the ceiling twice that.
  { id: 'walkthrough.listen', title: 'Walkthroughs: speech to text', follows: 'call.listen', needs: ['listen'], useKey: false, bindable: true, requestFeatures: ['walkthrough-listen'], meterFeatures: ['walkthrough-listen'], estimate: 120000, ceiling: 240000 },
  // Prompt test runs and eval gates name their model per call; the row keeps them out of `chat`.
  { id: 'admin.test', title: 'Admin test runs', follows: null, useKey: false, estimate: 30000, ceiling: 200000 },
  // The judge of the live evals (scripts/evals): an administrator's choice only, never a person's, so a model other
  // than the one that drafted can grade the drafts. Unset, it falls to the default, which may be the drafter's.
  { id: 'eval', title: 'Grading eval runs (the judge)', follows: null, useKey: false, bindable: true, requestFeatures: ['eval'] },
])

const BY_ID = new Map(SURFACES.map((s) => [s.id, s]))
export const SURFACE_IDS = Object.freeze(SURFACES.map((s) => s.id))
export const surface = (id) => BY_ID.get(id) || null
/** Whether a surface talks (needs a realtime voice model). */
export const isVoiceSurface = (id) => Boolean(BY_ID.get(id)?.needs.includes('voice'))
/** Whether a surface listens (needs a streaming speech-to-text model). */
export const isListenSurface = (id) => Boolean(BY_ID.get(id)?.needs.includes('listen'))
/** The listen parts: Slatebox Live's call.listen and walkthrough.listen, which follows it when unset. */
export const LISTEN_SURFACES = Object.freeze(SURFACES.filter((s) => s.needs.includes('listen')).map((s) => s.id))
/** The voice parts people open a voice session for (voice.open): every voice surface but the root. */
export const VOICE_SURFACES = Object.freeze(SURFACES.filter((s) => s.needs.includes('voice') && s.follows !== 'default').map((s) => s.id))

// Paths that are not a model at all: video calls are metered under `call` but never reach req().
const NOT_AI_FEATURES = Object.freeze(['call'])
export const BUILTIN_ONLY_FEATURES = Object.freeze([
  ...SURFACES.filter((s) => s.builtinOnly).flatMap((s) => s.requestFeatures), ...NOT_AI_FEATURES,
])

// request feature -> surface id (every row in this build and on branches: a request feature that
// reaches this server names its surface whether or not the surface's admin row is ready)
export const REQUEST_FEATURES = Object.freeze(Object.fromEntries(
  SURFACES.filter((s) => !s.builtinOnly).flatMap((s) => s.requestFeatures.map((f) => [f, s.id])),
))

// meter feature -> surface id, for a meter feature that is not also a request feature (surfaceForRequest)
export const METER_FEATURE_SURFACES = Object.freeze(Object.fromEntries(
  SURFACES.filter((s) => !s.builtinOnly).flatMap((s) => s.meterFeatures.filter((f) => !Object.hasOwn(REQUEST_FEATURES, f)).map((f) => [f, s.id])),
))

// The surfaces a person's or team's own `use` object may name (the original keys default, chat,
// generation, presentation, vision, images and shape are rows here).
export const USE_SURFACES = Object.freeze(SURFACES.filter((s) => s.useKey))

/** The surface itself, its parent, and so on up to the root (`default`). */
export function followChain(id) {
  const out = []
  for (let at = surface(id); at && !out.includes(at.id); at = surface(at.follows)) out.push(at.id)
  return out
}

/**
 * The feature people choose for a surface on the first row of their AI settings: the surface that
 * follows `default` directly (workshop -> chat, agent.slatebox -> chat, generation.notes ->
 * generation), or the nearest one with a row of its own (library). The root and surfaces outside
 * the tree are their own.
 */
export function rootSurface(id) {
  const chain = followChain(id)
  const i = chain.indexOf('default')
  if (i <= 0) return chain[0] ?? id
  const own = chain.slice(0, i).find((at) => surface(at).ownRow)
  return own ?? chain[i - 1]
}

const warned = new Set()
function warnOnce(name, text) {
  if (warned.has(name)) return
  warned.add(name)
  console.warn(text)
}

/**
 * The surface a request feature belongs to, or null for a path that is not a model choice (image
 * search, video calls). A router step (<feature>-route) belongs to its feature's surface unless it
 * has a row of its own (welcome-route -> chat.route). A feature no row names follows the
 * conversation choice, never the built-in AI behind the person's back, and is logged once.
 */
export function surfaceForRequest(feature) {
  if (BUILTIN_ONLY_FEATURES.includes(feature)) return null
  if (Object.hasOwn(REQUEST_FEATURES, feature)) return REQUEST_FEATURES[feature]
  // The meter asks with the feature an action is metered under (metering/meteor.js: whose key pays, can this person
  // start one), which is not always a request feature: infographic-hero (images.accent), personal.build and
  // start.build (workshop.draft). It belongs to the row that lists it, not to the conversation (2026-12-06: these
  // logged "unknown surface" and were looked up against the conversation choice).
  if (Object.hasOwn(METER_FEATURE_SURFACES, feature)) return METER_FEATURE_SURFACES[feature]
  if (typeof feature === 'string' && feature.endsWith('-route')) return surfaceForRequest(feature.slice(0, -'-route'.length))
  if (typeof feature === 'string' && feature !== 'default' && BY_ID.has(feature) && !BY_ID.get(feature).builtinOnly) return feature
  warnOnce(feature, `ai-control: unknown surface ${String(feature).slice(0, 60)}; it follows chat`)
  return 'chat'
}

/** The meter's pre-check estimate (µ$) by meter feature, from the rows in this build. */
export const METER_ESTIMATES = Object.freeze(Object.fromEntries(
  SURFACES.filter((s) => s.inBuild && s.estimate != null).flatMap((s) => s.meterFeatures.map((f) => [f, s.estimate])),
))
/** The most one request may spend (µ$) by meter feature, from the rows in this build that set one. */
export const METER_CEILINGS = Object.freeze(Object.fromEntries(
  SURFACES.filter((s) => s.inBuild && s.ceiling != null).flatMap((s) => s.meterFeatures.map((f) => [f, s.ceiling])),
))
