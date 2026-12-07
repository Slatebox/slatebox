// Infographics: the shared names every infographic module uses (docs/infographics-contract.md).
// The architect owns this file. A builder who needs a new name adds it here in its own commit and
// adds a line to the contract's change log, so the four app builders never disagree on a string.
//
// Pure data: no Meteor, no engine import (scripts/engine-imports.test.mjs), so the browser, the
// server, exec and the node tests can all read it.

/**
 * The slate key that holds an infographic's provenance (engine keys/slate.ts `infographic`). v2 (native slates,
 * docs/infographics-contract.md §12): inert provenance only, { v: 2, provenance: { contentHash, look, content, builtAt?,
 * from?, hero?, prompts? } }. Nothing draws, listens to or lays out a slate from it: an agent may choose to re-lay out
 * from its facts (infographics.relayout), always as a suggestion.
 */
export const SLATE_KEY = 'infographic'
export const RECORD_VERSION = 2
/** The content's own version (CONTENT_SCHEMA v): unchanged by native slates. */
export const CONTENT_VERSION = 1
/** The record version before native slates (a locked page, a live write-back): read only to migrate it. */
export const LEGACY_RECORD_VERSION = 1
/** The slate option a migrated v1 slate is stamped with (its content hash): the migration skips a stamped slate. */
export const MIGRATED_KEY = 'infographicMigrated'

/**
 * The note key that keeps a note's facts and their sources on the note itself (engine E1, keys/cite.ts):
 * { facts: [{ id, text, display, value?, status, source: { kind, ref, title } }] }. Data only.
 */
export const CITE_KEY = 'cite'
/** A cited fact's status: sourced, unsourced (no source, or the person said yes), changed (edited, its source not confirmed). */
export const CITE_STATUS = Object.freeze(['sourced', 'unsourced', 'changed'])
/** A cited fact's source kinds (url: an address; doc: a document, slate or person named in words). */
export const CITE_SOURCE_KINDS = Object.freeze(['url', 'doc'])
/** The most facts one note cites. */
export const CITE_MAX_FACTS = 12

/** The role of a page's backdrop: an ordinary unlocked rectangle at the lowest order (engine NOTE_ROLES once E1 lands). */
export const BACKDROP_ROLE = 'backdrop'
/** The footer credit's words; its link is the item's library page, or the copy's own canvas. */
export const CREDIT_TEXT = 'Made as a slate in Slatebox'

/** What the library calls an infographic: a slate (kind) in the infographic format, tagged infographic for search. */
export const LIBRARY_FORMAT = 'infographic'
export const LIBRARY_TAG = 'infographic'
/** The record's most characters as JSON (the engine refuses more). */
export const RECORD_MAX_CHARS = 200000

// ─── Section kinds ───────────────────────────────────────────────────

/** The data-bound section kinds of the MVP (A1). Each has a data schema in schema.mjs. */
export const DATA_KINDS = Object.freeze(['stat', 'bar', 'ring', 'segmented', 'process', 'timeline', 'comparison', 'funnel'])
/** Chrome kinds: placed by the compiler around the data sections. */
export const CHROME_KINDS = Object.freeze(['title', 'callout', 'legend', 'footer', 'hero'])
export const SECTION_KINDS = Object.freeze([...DATA_KINDS, ...CHROME_KINDS])

/** How much room a section asks for. */
export const EMPHASIS = Object.freeze(['hero', 'normal', 'minor'])

/**
 * The roles a note in an infographic carries (engine NOTE_ROLES, operations key `role`, drawn as
 * data-sb-role). Kept equal to the engine's list by scripts/infographic-contract.test.mjs once the
 * engine exports it.
 */
export const NOTE_ROLES = Object.freeze([
  'title', 'subtitle', 'kicker', 'body', 'stat', 'label', 'callout', 'badge',
  'icon', 'art', 'hero', 'chart-mark', 'legend', 'divider', 'source', 'footer',
  'card', 'frame', 'background',
])

// ─── Page frames (A5) ────────────────────────────────────────────────

/** Artboard presets, in canvas units (1 unit = 1 CSS px at 1x export). */
export const FRAME_PRESETS = Object.freeze({
  portrait: Object.freeze({ id: 'portrait', label: 'Portrait post (1080 x 1350)', w: 1080, h: 1350 }),
  wide: Object.freeze({ id: 'wide', label: 'Widescreen (16:9)', w: 1920, h: 1080 }),
  a4: Object.freeze({ id: 'a4', label: 'A4 page', w: 1240, h: 1754 }),
  story: Object.freeze({ id: 'story', label: 'Story (1080 x 1920)', w: 1080, h: 1920 }),
})
export const FRAME_IDS = Object.freeze(Object.keys(FRAME_PRESETS))
export const DEFAULT_FRAME = 'portrait'

// ─── Styles (A2) ─────────────────────────────────────────────────────

/** The MVP themes, in picker order. themes.mjs (AppB) defines each by the theme schema. */
export const THEME_IDS = Object.freeze(['editorial', 'bold-navy', 'friendly', 'civic-serif'])
export const DEFAULT_VARIANT_THEMES = Object.freeze(['editorial', 'bold-navy', 'friendly'])
/** Layout families the compiler can lay sections out in; a variant is a theme plus a layout. */
export const LAYOUTS = Object.freeze(['stack', 'bands', 'grid', 'road'])
export const VARIANT_COUNT = 3

/**
 * Fonts a theme may use: self-hosted (public/fonts), OFL (so the server may subset and embed
 * them) and offered by Canva, so an editable Canva design keeps them. canvaChecked turns true
 * only after the S0 fidelity check confirms the family in Canva's library.
 */
export const THEME_FONTS = Object.freeze({
  Inter: Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  Manrope: Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  Fraunces: Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  'Space Grotesk': Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  Lora: Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  Anton: Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
  'IBM Plex Mono': Object.freeze({ license: 'OFL-1.1', selfHosted: true, canvaChecked: false }),
})

// ─── Facts ───────────────────────────────────────────────────────────

/** Where a fact came from. none = the agent could not name a source: the person must approve it. */
export const SOURCE_KINDS = Object.freeze(['url', 'document', 'slate', 'person', 'computed', 'none'])
/** sourced: has a url, document, slate or person source. computed: worked out in code from other facts. unsourced: kept only when approved. */
export const FACT_STATUS = Object.freeze(['sourced', 'computed', 'unsourced'])

// ─── Agent surfaces and prompts (A4, P2-6) ───────────────────────────

/**
 * The AI-control surfaces (server/ai-control/catalogue.mjs rows, added by AppC). Never hardcode a
 * model: each is bound in AI control, and follows its parent while unbound.
 */
export const SURFACES = Object.freeze({
  /** Facts and content planning: the fact sheet and the content JSON. Follows default. */
  plan: 'infographic',
  /** The vision check of rendered variants. Follows vision. */
  critique: 'infographic.critique',
  /** The optional image hero. Follows images (the existing image surface) while unbound. */
  hero: 'images.accent',
})

/** Request features (req() `feature`) and meter features, one owner each (catalogue rules). */
export const REQUEST_FEATURES = Object.freeze({ plan: 'infographic', critique: 'infographic-critique', hero: 'image-accent' })
/** Meter features. plan and hero join the free agent allowance (metering/agent-allowance.mjs AGENT_FEATURES). The critique is metered inside the plan's action. */
export const METER_FEATURES = Object.freeze({ plan: 'infographic', hero: 'infographic-hero' })

/** Versioned prompt ids (server/ai-control/prompts/infographic.mjs, added by AppC). */
export const PROMPT_IDS = Object.freeze({
  facts: 'infographic.facts',
  plan: 'infographic.plan',
  critique: 'infographic.critique',
  heroRaster: 'images.accent.hero',
  heroSpot: 'images.accent.spot',
})

/**
 * Configuration defaults, overridden by settings.infographics (operator) and the admin's AI
 * control values (stored, wins). Never a constant in a call site.
 */
export const CONFIG_DEFAULTS = Object.freeze({
  /** Hero images an infographic may make after its first (owner, 2026-12-02: 3). */
  heroRegenerations: 3,
  /** Vision fix rounds after the bounding-box check. */
  critiqueRounds: 2,
  /** Smallest text the compiler places, in canvas units at 1x. */
  minTextSize: 11,
  /** Most sections in one infographic. */
  maxSections: 8,
  /** Most facts on one fact sheet. */
  maxFacts: 40,
  /**
   * The most tokens each agent call may answer with (G1, 2026-12-03): the fact sheet, the plan and one look at a
   * rendered variant. A good plan is about 1,000 tokens and a fact sheet about 800 (the bake-off and e2e plans); the
   * caps leave room for both and stop a model that loops (G1 saw a plan run to its 8,000-token cap with ten junk
   * sections). server/infographics/cost.mjs prices a whole run from them before the first call.
   * G1 run 2 (2026-12-03) measured plans of 1,205 to 2,855 tokens, and Muse Ember's plans for the bill brief ran past
   * 3,000 and were cut off mid-object: the plan's cap is 6,000.
   */
  factsMaxTokens: 4000,
  planMaxTokens: 6000,
  critiqueMaxTokens: 600,
})

// ─── Actions: one registry entry each = Meteor method + /api/v1 + exec + MCP tool + CLI ───

/**
 * id: [owner, kind, HTTP route, MCP tool name]. The exec client exposes them as
 * slatebox.infographics.<verb>. Owners write the action files under server/actions/infographics/.
 */
export const ACTIONS = Object.freeze({
  'infographics.plan': Object.freeze(['AppC', 'write', 'POST /api/v1/infographics/plan', 'plan_infographic']),
  'infographics.create': Object.freeze(['AppC', 'write', 'POST /api/v1/infographics', 'create_infographic']),
  'infographics.get': Object.freeze(['AppC', 'read', 'GET /api/v1/slates/{shareId}/infographic', 'get_infographic']),
  'infographics.update': Object.freeze(['AppC', 'write', 'PATCH /api/v1/slates/{shareId}/infographic', 'update_infographic']),
  'infographics.themes': Object.freeze(['AppC', 'read', 'GET /api/v1/infographics/themes', 'list_infographic_themes']),
  'infographics.hero': Object.freeze(['AppC', 'write', 'POST /api/v1/slates/{shareId}/infographic/hero', 'make_infographic_hero']),
  'infographics.export': Object.freeze(['AppD', 'write', 'POST /api/v1/slates/{shareId}/infographic/export', 'export_infographic']),
  // Native slates (§12): the facts on a slate's notes (cite), one ordinary edit to one fact, and a re-layout from the
  // facts as a suggestion people keep or discard.
  'infographics.facts.get': Object.freeze(['AppC', 'read', 'GET /api/v1/slates/{shareId}/facts', 'get_slate_facts']),
  'infographics.facts.update': Object.freeze(['AppC', 'write', 'PATCH /api/v1/slates/{shareId}/facts', 'update_slate_fact']),
  'infographics.relayout': Object.freeze(['AppC', 'write', 'POST /api/v1/slates/{shareId}/infographic/relayout', 'relayout_infographic']),
})

/**
 * Actions only the person runs, from Slatebox (Meteor methods: no HTTP route, exec verb or MCP tool). Send to Canva
 * writes into the person's own Canva, which an agent with read access to the slate must never do on its own.
 * id: [owner, kind].
 */
export const PERSON_ACTIONS = Object.freeze({
  'infographics.sendToCanva': Object.freeze(['AppD', 'write']),
  'infographics.fonts': Object.freeze(['AppD', 'read']),
})

// ─── Export (A5, P2-1) ───────────────────────────────────────────────

/**
 * svg: portable (fonts embedded, a11y, real filters). svg-design: for design tools (no CSS,
 * filters flattened). png: from the portable SVG at 1x, 2x or 4x. pptx: editable shapes and text.
 */
export const EXPORT_FORMATS = Object.freeze(['svg', 'svg-design', 'png', 'pptx'])
export const PNG_SCALES = Object.freeze([1, 2, 4])
/** design: an editable Canva design (PPTX import). graphic: one picture in Canva (SVG upload). */
export const CANVA_TARGETS = Object.freeze(['design', 'graphic'])

/** data-sb-accent values: a note drawn by an outside model (the hero). */
export const ACCENTS = Object.freeze(['raster', 'svg'])
