// Infographics: the JSON Schemas every builder codes against (docs/infographics-contract.md §2-§4).
// The architect owns this file; change it only with a change-log line in the contract.
//
// Three documents:
//   CONTENT_SCHEMA  what the planning agent returns (surface `infographic`) and infographics.create
//                   takes: words, facts and optional vector compositions.
//   RECORD_SCHEMA   what the slate keeps under the `infographic` key: the content, the chosen
//                   theme, frame and variant, and where each section's notes are.
//   THEME_SCHEMA    one infographic theme as data (themes.mjs).
// Plus KIND_DATA_SCHEMAS: each section kind's `data`.
//
// The rule behind the fact references: every number drawn on an infographic is a fact on the
// fact sheet, with a source, or computed from facts in code, or approved by the person. A section
// never holds a bare number for something it draws; it holds { fact: '<id>' }.
//
// Pure data (no imports beyond contract.mjs), JSON Schema draft 2020-12 subset the action
// registry's validator reads (server/actions/schema.mjs): type, properties, required,
// additionalProperties, items, enum, minimum/maximum, minLength/maxLength, minItems/maxItems,
// pattern. No oneOf or anyOf: some model providers' constrained decoding refuses them.
import { CHROME_KINDS, CITE_MAX_FACTS, CITE_SOURCE_KINDS, CITE_STATUS, DATA_KINDS, EMPHASIS, FACT_STATUS, FRAME_IDS, LAYOUTS, NOTE_ROLES, SOURCE_KINDS, THEME_IDS, ACCENTS } from './contract.mjs'

const ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }
const text = (max, min = 1) => ({ type: 'string', minLength: min, maxLength: max })
const COLOR = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const list = (items, max, min = 0) => ({ type: 'array', items, minItems: min, maxItems: max })

/** A number drawn on the infographic: a reference to a fact on the fact sheet. */
export const FACT_REF = object({ fact: ID }, ['fact'])

// ─── Facts ───────────────────────────────────────────────────────────

export const SOURCE_SCHEMA = object({
  kind: { type: 'string', enum: SOURCE_KINDS },
  /** url: the address; document: its name; slate: the shareId; person: who said it. */
  ref: text(2000),
  /** A short title to print in the source line. */
  title: text(200),
  /** computed: the facts it was worked out from. */
  from: list(ID, 12),
  /** computed: how, in words the person can check ("sum of f2, f3 and f4"). */
  method: text(200),
}, ['kind'])

export const FACT_SCHEMA = object({
  id: ID,
  /** The claim in plain words ("Share of US workers fully remote in 2026"). */
  text: text(300),
  /** The value as a number, when it is one (drives geometry). */
  value: { type: 'number' },
  /** Unit word or symbol ("%", "people", "$", "days"). */
  unit: text(24),
  /** Exactly what is printed ("62%", "$4.2M", "1 in 4"); the compiler never reformats it. */
  display: text(40),
  source: SOURCE_SCHEMA,
  status: { type: 'string', enum: FACT_STATUS },
  /** The person said yes to an unsourced fact. Only a person sets this, never the agent. */
  approved: { type: 'boolean' },
}, ['id', 'text', 'display', 'source', 'status'])

// ─── Section data, per kind ──────────────────────────────────────────

const item = (extra = {}, required = []) => object({ label: text(80), note: text(160), icon: text(40), ...extra }, ['label', ...required])

/** Each kind's `data`. icon: an icon key from the kit (AppB icons.mjs), never a raw path. */
export const KIND_DATA_SCHEMAS = Object.freeze({
  stat: object({ items: list(item({ value: FACT_REF }, ['value']), 4, 1) }, ['items']),
  bar: object({
    orientation: { type: 'string', enum: ['horizontal', 'vertical'] },
    /** The axis maximum; omitted = the largest value. A fact when it is printed. */
    max: FACT_REF,
    highlight: { type: 'integer', minimum: 0, maximum: 11 },
    items: list(item({ value: FACT_REF }, ['value']), 12, 2),
  }, ['items']),
  ring: object({
    /** One to three rings; value is a share (0 to 100 when unit is %, else of `of`). */
    items: list(item({ value: FACT_REF, of: FACT_REF }, ['value']), 3, 1),
  }, ['items']),
  segmented: object({
    /** Parts of one whole; they must reconcile with `total` (or sum to 100 for %). */
    total: FACT_REF,
    items: list(item({ value: FACT_REF }, ['value']), 8, 2),
  }, ['items']),
  /** ordered false: the steps are a set in no order (a page's guardrails, the four keys), drawn with no arrow between them. */
  process: object({ steps: list(item({ svg: text(1200) }), 8, 2), numbered: { type: 'boolean' }, ordered: { type: 'boolean' } }, ['steps']),
  timeline: object({
    orientation: { type: 'string', enum: ['horizontal', 'vertical', 'road'] },
    /** when: the date or period exactly as printed ("March 2026", "Day 3"). */
    events: list(item({ when: text(40), value: FACT_REF }, ['when']), 10, 2),
  }, ['events']),
  comparison: object({
    /** 2 to 4 columns (the things compared); highlight marks "our pick". */
    columns: list(object({ label: text(60), highlight: { type: 'boolean' } }, ['label']), 4, 2),
    rows: list(object({
      label: text(80),
      /** One cell per column: yes, partial, no, or text; a number cell holds a fact. */
      cells: list(object({ mark: { type: 'string', enum: ['yes', 'partial', 'no', 'text'] }, text: text(60), value: FACT_REF }, ['mark']), 4, 2),
    }, ['label', 'cells']), 10, 1),
  }, ['columns', 'rows']),
  funnel: object({ stages: list(item({ value: FACT_REF }, ['value']), 7, 2) }, ['stages']),
  title: object({ title: text(90), subtitle: text(160), kicker: text(40) }, ['title']),
  callout: object({ text: text(160), note: text(80), value: FACT_REF, target: ID, number: { type: 'integer', minimum: 1, maximum: 20 } }, ['text']),
  legend: object({ items: list(object({ label: text(60), color: { type: 'string', pattern: '^(anchor|accent[1-4]|series[1-8])$' } }, ['label', 'color']), 8, 1) }, ['items']),
  footer: object({ sources: { type: 'boolean' }, note: text(200), credit: { type: 'boolean' } }),
  hero: object({
    /** What the picture shows, in words (also the vector scene search and the image prompt's subject). */
    concept: text(500),
    /** A kit scene id (AppB kit), when the vector hero uses one. */
    sceneId: ID,
    /** Compact explanatory drawing. Only the engine's sanitized SVG subset is accepted. */
    svg: text(5000),
    /** A poster consists of independently bounded vectors and native one-line inscriptions. */
    paper: COLOR, pieces: list(text(6000), 10, 3), labels: list(text(200), 32, 3),
    /** vector: a kit scene or agent SVG art (artwork note); raster: the optional image hero (P2-6); none. */
    mode: { type: 'string', enum: ['vector', 'raster', 'none'] },
  }, ['concept']),
})

export const SECTION_SCHEMA = object({
  id: ID,
  kind: { type: 'string', enum: [...DATA_KINDS, ...CHROME_KINDS] },
  /** The section's heading as printed (optional for title, hero, footer). */
  heading: text(80),
  /** The icon its heading wears: a kit icon key or a word (calendar, users, check); the compiler picks one when none. */
  icon: text(40),
  emphasis: { type: 'string', enum: EMPHASIS },
  /** Checked against KIND_DATA_SCHEMAS[kind] by the model's validator (model.mjs). */
  data: { type: 'object' },
}, ['id', 'kind', 'data'])

// ─── Content (agent output and infographics.create input) ────────────

export const CONTENT_SCHEMA = object({
  v: { type: 'integer', minimum: 1, maximum: 1 },
  title: text(90),
  subtitle: text(160),
  kicker: text(40),
  /** The one sentence the reader should leave with. */
  keyMessage: text(200),
  facts: list(FACT_SCHEMA, 40),
  sections: list(SECTION_SCHEMA, 12, 1),
  /** Up to three variant intents; the compiler fills any missing with DEFAULT_VARIANT_THEMES. */
  variants: list(object({ styleId: { type: 'string', enum: THEME_IDS }, layout: { type: 'string', enum: LAYOUTS }, why: text(120) }, ['styleId', 'layout']), 3),
  /** BCP 47, e.g. en-US (the a11y export and the hero prompt's language). */
  lang: text(16),
}, ['v', 'title', 'keyMessage', 'facts', 'sections'])

// ─── The slate's record ──────────────────────────────────────────────

const BOX = object({ x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number', minimum: 1 }, h: { type: 'number', minimum: 1 } }, ['x', 'y', 'w', 'h'])

// v1 (before native slates): read only by the migration (server/migrations/infographic-native.mjs).
export const LEGACY_RECORD_SCHEMA = object({
  v: { type: 'integer', minimum: 1, maximum: 1 },
  content: CONTENT_SCHEMA,
  styleId: { type: 'string', enum: THEME_IDS },
  layout: { type: 'string', enum: LAYOUTS },
  /** The variant seed, so a recompile places the same way. */
  seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
  frame: object({ preset: { type: 'string', enum: FRAME_IDS }, box: BOX, noteId: ID }, ['preset', 'box']),
  /** Section id to where it is: its group of notes and box. manual: moved by hand (the reflow keeps its offset). */
  sections: { type: 'object', additionalProperties: object({ groupId: ID, box: BOX, manual: { type: 'boolean' }, offset: object({ x: { type: 'number' }, y: { type: 'number' } }, ['x', 'y']) }, ['groupId', 'box']) },
  hero: object({
    noteId: ID,
    mode: { type: 'string', enum: ['vector', 'raster', 'none'] },
    accent: { type: 'string', enum: ACCENTS },
    /** The model as AI control resolved it (provider/model), and when, for the provenance label. */
    model: text(120),
    madeAt: text(40),
    /** Hero images made after the first; capped by CONFIG_DEFAULTS.heroRegenerations. */
    regenerations: { type: 'integer', minimum: 0, maximum: 100 },
  }, ['mode']),
  /** The prompt versions the content was planned with (promptRef), for the audit trail. */
  prompts: list(text(120), 8),
}, ['v', 'content', 'styleId', 'layout', 'frame', 'sections'])

const HERO_PROVENANCE = object({
  noteId: ID,
  mode: { type: 'string', enum: ['vector', 'raster', 'none'] },
  accent: { type: 'string', enum: ACCENTS },
  model: text(120),
  madeAt: text(40),
  regenerations: { type: 'integer', minimum: 0, maximum: 100 },
  /** Where it was put (a re-layout leaves a picture that a person has moved since), and how far the page grew above its heading for it. */
  box: BOX,
  grew: { type: 'number', minimum: 0 },
}, ['mode'])

/**
 * v2 (native slates, docs/infographics-contract.md §12): inert provenance. look: the theme, layout and frame it was
 * built with, and (for a re-layout from facts) the seed, the page box and the note id prefix. content: the plan and
 * fact sheet it was built from. from: the library item and version a copy came from. Nothing draws from it.
 */
export const PROVENANCE_SCHEMA = object({
  contentHash: text(80),
  look: object({
    styleId: { type: 'string', enum: THEME_IDS },
    layout: { type: 'string', enum: LAYOUTS },
    frame: { type: 'string', enum: FRAME_IDS },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    box: BOX,
    prefix: text(48),
  }, ['styleId', 'layout', 'frame']),
  content: CONTENT_SCHEMA,
  builtAt: text(40),
  from: object({ itemId: text(120), version: { type: 'integer', minimum: 1 } }, ['itemId']),
  hero: HERO_PROVENANCE,
  prompts: list(text(120), 8),
}, ['contentHash', 'look', 'content'])

export const RECORD_SCHEMA = object({
  v: { type: 'integer', minimum: 2, maximum: 2 },
  provenance: PROVENANCE_SCHEMA,
}, ['v', 'provenance'])

/** A note's cited facts (engine node key `cite`): what the note shows, and where each number comes from. */
export const CITE_SCHEMA = object({
  facts: list(object({
    id: ID,
    text: text(300),
    display: text(80),
    value: { type: 'number' },
    status: { type: 'string', enum: CITE_STATUS },
    source: object({ kind: { type: 'string', enum: CITE_SOURCE_KINDS }, ref: text(2000), title: text(200) }, ['kind']),
  }, ['id', 'display', 'status']), CITE_MAX_FACTS, 1),
}, ['facts'])

// ─── Theme ───────────────────────────────────────────────────────────

const TYPE_STYLE = object({
  family: text(60),
  size: { type: 'number', minimum: 8, maximum: 240 },
  weight: { type: 'integer', minimum: 100, maximum: 900 },
  /** letterSpacing in em (engine TYPE_LIMITS). */
  tracking: { type: 'number', minimum: -0.1, maximum: 1 },
  lineHeight: { type: 'number', minimum: 0.8, maximum: 3 },
  case: { type: 'string', enum: ['none', 'uppercase', 'lowercase', 'capitalize'] },
  numeric: { type: 'string', enum: ['proportional', 'tabular'] },
}, ['family', 'size', 'weight'])

export const THEME_SCHEMA = object({
  id: { type: 'string', enum: THEME_IDS },
  name: text(40),
  blurb: text(120),
  /** The type scale (sizes at the portrait frame; the compiler scales by frame width). */
  type: object({
    display: TYPE_STYLE, h2: TYPE_STYLE, kicker: TYPE_STYLE, item: TYPE_STYLE,
    body: TYPE_STYLE, caption: TYPE_STYLE, stat: TYPE_STYLE,
  }, ['display', 'h2', 'kicker', 'item', 'body', 'caption', 'stat']),
  colors: object({
    paper: COLOR, ink: COLOR, inkMuted: COLOR, anchor: COLOR, onAnchor: COLOR,
    /** 2 to 4 semantic accents; each one meaning per infographic. */
    accents: list(COLOR, 4, 2),
    /** Tinted neutrals for cards, tracks and dividers. */
    neutrals: list(COLOR, 4, 2),
    /** Chart series order. */
    series: list(COLOR, 8, 3),
  }, ['paper', 'ink', 'inkMuted', 'anchor', 'onAnchor', 'accents', 'neutrals', 'series']),
  card: object({
    radius: { type: 'number', minimum: 0, maximum: 48 },
    elevation: { type: 'string', enum: ['e0', 'e1', 'e2', 'e3', 'e4'] },
    fill: COLOR,
    border: object({ color: COLOR, width: { type: 'number', minimum: 0, maximum: 8 } }, ['color', 'width']),
  }, ['radius', 'elevation', 'fill']),
  /** The slate background (engine background: gradient stops, glows, grain). */
  background: object({
    color: COLOR,
    gradient: object({ type: { type: 'string', enum: ['linear', 'radial'] }, angle: { type: 'integer', minimum: 0, maximum: 359 }, stops: list(object({ offset: { type: 'number', minimum: 0, maximum: 1 }, color: COLOR }, ['offset', 'color']), 8, 2) }, ['type', 'stops']),
    glows: list(object({ x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 }, radius: { type: 'number', minimum: 0.05, maximum: 2 }, color: COLOR, opacity: { type: 'number', minimum: 0, maximum: 1 } }, ['x', 'y', 'radius', 'color', 'opacity']), 4),
    grain: object({ opacity: { type: 'number', minimum: 0, maximum: 0.3 }, frequency: { type: 'number', minimum: 0.2, maximum: 2 }, seed: { type: 'integer', minimum: 0, maximum: 9999 } }, ['opacity']),
  }, ['color']),
  icon: object({ style: { type: 'string', enum: ['line-in-tint', 'filled'] }, badge: { type: 'string', enum: ['circle', 'rounded', 'none'] }, tint: { type: 'number', minimum: 0, maximum: 1 } }, ['style', 'badge']),
  divider: object({ color: COLOR, width: { type: 'number', minimum: 0, maximum: 8 }, dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] } }, ['color', 'width']),
  leader: object({ color: COLOR, width: { type: 'number', minimum: 0.5, maximum: 6 }, dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] }, dot: { type: 'boolean' } }, ['color', 'width']),
  /** Kit scene token name to theme color key or hex (AppB kit: sky, ground, accent1-3, skin, ink...). */
  artTokens: { type: 'object', additionalProperties: { type: 'string', maxLength: 16 } },
  /** The presentation style Present plays it in (presentationStyles STYLE_IDS). */
  presentStyle: text(40),
}, ['id', 'name', 'type', 'colors', 'card', 'background', 'icon', 'divider', 'leader', 'presentStyle'])

/** The role list (for builders that tag compiled notes). */
export const ROLE_ENUM = Object.freeze({ type: 'string', enum: NOTE_ROLES })
