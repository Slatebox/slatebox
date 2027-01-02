# Infographics contract (app: A1 to A6, P2-1, P2-6)

Status: the shared contract for four parallel app builders. Written 2026-12-02 on
`feat/infographics-base`, from `community/main` 9637f9c94.

The engine side is `docs/infographics-engine-contract.md` on slateboxjs branch
`feat/infographics-engine-base`. It covers the note keys `fillGradient`, `elevation`,
`shadowColor`, `glow`, `fontWeight`, `fontStyle`, `letterSpacing`, `lineHeight`,
`textTransform`, `numeric`, `artwork`, `role` and `part`, the background `grain`, `glows` and
`gradient.stops`, the slate key `infographic`, and the export modes.

Owner decisions (2026-12-02):
- Build the full MVP now, landing well before Show HN (Dec 8).
- Editable Canva from day one: the PPTX writer and Canva Stage A.
- The optional image hero now.

## 0. Ground rules

**Branches**
- Each builder branches from `feat/infographics-base`:
  - AppA: `feat/ig-runtime`
  - AppB: `feat/ig-themes-kit`
  - AppC: `feat/ig-agent`
  - AppD: `feat/ig-export`
- Work in worktrees under the session scratchpad on the Mac, never inside a repo dir. Run tests in
  roscoe's app repo (`~/Projects/node/app.slatebox.com`) after fetching your branch.
- Rebase onto the latest `community/main` before each handoff; never merge. The remote is
  `community`, not origin. No `git stash`. Don't push main, don't ship, no prod writes.

**Engine dependency**
- New engine keys are strings inside operations, so compiling them needs no engine import.
- Don't import any new engine name (`sanitizeArtwork`, `fontsUsed`, `exportSVGReport`, the
  constants) until it is on engine main and the ship consumes it. `scripts/engine-imports.test.mjs`
  fails otherwise.
- Until then, put integration tests that apply plans through the engine behind
  `SLATEBOX_ENGINE_DIR=<engine integration build>`. Pure tests run against the installed engine.

**Models**
- Always config-driven, through the surfaces in §5. Never hardcode a model.
- Test's OpenAI key is stale, so no test may depend on a live provider. Use the fixtures
  (`server/ai-control/fixtures`) and injected model functions.

**Copy**
- Say "agent", not "AI", in product strings. Provider names are fine.
- US spelling.
- No all-caps placeholder words in seed or prompt content.
- Self-host shows no payment, credit or top-up wording.
- An outside-model hero is labeled "Agent-drawn image".

**Truth and safety**
- Every number on an infographic is a fact with a source, computed in code from facts, or
  approved by the person (§2.1).
- Text is placed exactly as written. The compiler never rewrites, abbreviates or reformats a
  string.
- Generated content lands as agent edits the person keeps or discards: write mode `propose`, the
  same Keep/Discard bar as other agent edits.
- Artwork SVG is sanitized (engine `sanitizeArtwork` through the `artwork` key): no script, no
  event attributes, no outside href or `url()`, no foreignObject.
- URLs are read through the existing SSRF-safe reader only.

**Tests and secrets**
- Never loosen a test. Add `scripts/infographic-<area>.test.mjs` for your area (§9) and run the
  targeted groups you touch.
- Run gitleaks both ways (`gitleaks protect --staged` before committing, `gitleaks detect` on your
  range before pushing).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Shared names**
- Every shared string lives in `web/app/imports/api/common/infographics/contract.mjs`.
- Every shared shape lives in `schema.mjs` beside it.
- Both are the architect's files. To change one, commit it on its own with a change-log line
  (§11) and tell the other builders.

## 1. Files in this commit

| file | what |
|---|---|
| `web/app/imports/api/common/infographics/contract.mjs` | names: kinds, roles, frames, theme ids, fonts, fact statuses, surfaces, request/meter features, prompt ids, config defaults, actions, export formats, Canva tools |
| `web/app/imports/api/common/infographics/schema.mjs` | JSON Schemas: content, fact, source, per-kind data, section, record, theme |
| `web/app/imports/api/common/infographics/model.mjs` | AppA stub: `checkContent`, `readRecord`, `writeBack` |
| `web/app/imports/api/common/infographics/compile.mjs` | AppA stub: `compile`, `compileVariants`, `recompileSection` (with the Fix and Compiled types) |
| `web/app/imports/api/common/infographics/components/index.mjs` | AppA stub: the `SectionKind` and `Part` interface, `KINDS` registry |
| `web/app/imports/ui/components/presentations/presentationInfographic.mjs` | AppA stub: `composeInfographicDeck` |
| `web/app/imports/api/common/infographics/themes.mjs` | AppB stub: `THEMES`, `themeById`, `checkTheme` |
| `web/app/imports/api/common/infographics/kit/index.mjs` | AppB stub: `SCENES`, `SPOTS`, `ICONS`, `findScenes` |
| `web/app/server/infographics/pipeline.mjs` | AppC stub: `planInfographic`, `makeHero` |
| `web/app/server/infographics/export.mjs` | AppD stub: `subsetFonts`, `buildInfographicPptx`, `sendToCanva` |
| `web/app/server/actions/infographics/index.mjs` | the actions list (empty), spread into `server/actions/index.mjs` |
| `scripts/infographic-contract.test.mjs` | guards the shared names |

## 2. Content, facts and the record

### 2.1 Facts

`FACT_SCHEMA`: `{ id, text, value?, unit?, display, source: { kind, ref?, title?, from?, method? }, status, approved? }`.

- `display` is printed exactly. `value` drives geometry.
- `source.kind` is one of url, document, slate, person, computed or none.
- `status`:
  - `sourced`: has a url, document, slate or person source.
  - `computed`: `from` names the facts used and `method` says how. **The model checks the
    computation in code**; a mismatch is an error, not a warning.
  - `unsourced`: drawn with the mark "No source yet" until `approved: true`, which only the person sets (the fact-sheet
    card's "Use it", their words in Ask Slatebox, or the action's `approve` list). The page is never refused for it.
- A section never holds a bare number for something it draws. It holds `{ fact: '<id>' }`
  (`FACT_REF`).
- Parts reconcile with their total (segmented bar, funnel when it is a share).
- The footer's source line lists every source used, so sources are printed on the infographic,
  not only stored.

### 2.2 Content (`CONTENT_SCHEMA`)

`{ v: 1, title, subtitle?, kicker?, keyMessage, facts[], sections[], variants?[], lang? }`.

- **What produces and takes it.** The planning agent returns it (surface `infographic`).
  `infographics.create` and `update` take it.
- **Page layout** belongs to the compiler. Coordinates, sizes and colors are local to an illustration.
- **Sections:** `{ id, kind, heading?, emphasis?: hero|normal|minor, data }`, where `data` is
  checked by `KIND_DATA_SCHEMAS[kind]`.
- **Kinds:**
  - Data kinds (MVP): stat, bar, ring, segmented, process, timeline, comparison, funnel.
  - Chrome kinds: title, callout, legend, footer, hero.
  - `hero.data` accepts `{ concept, sceneId?, svg?, mode?: vector|raster|none }`. A custom
    vector drawing takes up to 5,000 characters. The concept describes the relationship shown.
    Built-in scenes have their own editable keys. Raster is the optional image hero (§5.3).
  - `process.data.steps[].svg` takes up to 1,200 characters per step. A sequence of illustrated
    steps suppresses the automatic scene. Set `ordered: false` for independent alternatives.
    Native notes carry all labels and citations, and native connectors join ordered steps.
  - Supply a single SVG with a viewBox and visible geometric elements. The engine sanitizer
    checks it before placement and the server checks it again before drawing a share cover.
    Fit the complete graphic inside its box. Keep every number in the fact sheet.
- **Variants:** up to 3 `{ styleId, layout, why? }`. Missing ones are filled from
  `DEFAULT_VARIANT_THEMES` (editorial, bold-navy, friendly) and `LAYOUTS` (stack, bands, grid,
  road).

### 2.3 The slate's record (`RECORD_SCHEMA`, slate key `infographic`)

`{ v: 1, content, styleId, layout, seed, frame: { preset, box, noteId? }, sections: { [id]: { groupId, box, manual?, offset? } }, hero?: { noteId, mode, accent, model, madeAt, regenerations }, prompts?[] }`

- Stored with `update_slate { infographic }`. The engine stores it and never reads it.
- At most `RECORD_MAX_CHARS` (200,000 characters).
- Hero image bytes are never in the record, only the note id.

**Notes.** Every compiled note carries:
- `role` (one of `NOTE_ROLES`), drawn as `data-sb-role`;
- `part`: `{ section, slot, index?, manual? }`;
- the section's `groupId`.

**Write-back.** Editing a bound note's text changes the section's `data` (or a fact's `display`
and `value`) through `model.writeBack`; the section then recompiles.
- A changed number keeps its source only if the person confirms it. Otherwise its status becomes
  unsourced and shows the flag chip.
- Moving or resizing a note sets `part.manual = true`, and the next reflow keeps its offset.
  This rule is AppA's and needs care so reflow never fights the person.

## 3. Runtime and kinds (AppA: A1)

- **SectionKind interface** (`components/index.mjs`): `kind`, `dataSchema`, `check`, `measure`,
  `layout(data, box, ctx) → Part[]`, `writeBack`, `present`.
- **ctx:** `{ theme, facts, frame, scale, measureText }`.
- **Notes from layout:** every Part's `note.style` uses engine note keys only. Examples:
  - `fillGradient`, `elevation`, `fontWeight`, `letterSpacing`, `textTransform`, `artwork`;
  - plus today's keys: `backgroundColor` as the solid fallback, `borderColor`, `fontFamily`,
    `fontSize`, `shape`.
- **Exact geometry** (unit-tested):
  - bar lengths proportional to values;
  - ring sweep = share × 360°;
  - segmented widths sum to the track;
  - funnel stages ordered and proportional when they are shares;
  - timeline spacing either even or by date, as declared.
- **Compiler** (`compile.mjs`): content + `{ styleId, layout, frame, origin, seed, fixes }` →
  `{ operations, record, boxes, problems }`.
  - Deterministic.
  - Ports the bake-off generators (gen-b.py, gen-c.py) and follows the dressPlan pattern.
  - Places the frame note (role `frame`, locked), the background (theme background through
    `update_slate background`), the chrome and the sections.
  - The hero takes 35 to 45% of the frame when present.
  - Icons come from AppB's `ICONS` and are drawn as notes in theme badges.
- **Fix vocabulary** from AppC's check loop: shrinkText, reflow, swapLayout, dropMinor, growHero,
  moreSpace, each per section with an optional amount.

## 4. Styles, kit and icons (AppB: A2, A3)

**Styles**
- `THEME_SCHEMA`: type scale (display, h2, kicker, item, body, caption, stat; each with family,
  size, weight, tracking, lineHeight, case, numeric), colors (paper, ink, inkMuted, anchor,
  onAnchor, 2-4 accents, neutrals, 3-8 series), card (radius, elevation e0-e4, fill, border),
  background (color, gradient stops, up to 4 glows, grain), icon badge, divider, leader,
  artTokens, presentStyle.
- MVP themes (`THEME_IDS`): `editorial`, `bold-navy`, `friendly`, `civic-serif`. Each
  `presentStyle` names a `presentationStyles.mjs` STYLE_ID.
- Add themes in `themes.mjs`. Don't fold them into `presentationStyles.mjs`; import its helpers if
  needed.
- `checkTheme` checks:
  - WCAG AA for every text/background pair the compiler draws: 4.5:1, or 3:1 for text at 24px
    and over, or 700 weight at 18.66px and over;
  - 2 to 4 accents;
  - fonts from `THEME_FONTS` only.

**Fonts**
- `THEME_FONTS` lists self-hosted, OFL families: Inter, Manrope, Fraunces, Space Grotesk, Lora,
  Anton, IBM Plex Mono.
- `canvaChecked` stays false until the S0 fidelity check confirms each family in Canva.
- A new family must be self-hosted (`public/fonts`, woff2 plus an `@font-face` rule) and OFL, and
  must be in the instance's font list, because the engine's `fontFamily` is an enum of the fonts
  the instance offers.

**Kit** (`kit/`)
- 12 scenes and 30 spot items as artwork markup with `data-sb-token-fill`, `-stroke` and `-stop`
  slots.
- Built with the bake-off recipe: 3-stop sky, radial glow, layered gradient hills, contact
  shadows, glare, about 40 shapes. Render-check each one.
- No text inside artwork.
- Every piece must pass the engine sanitizer. A test runs them through `validatePlan` once the
  engine lands.

**Icons**
- About 60 pinned Noun Project icons, written by a script like `scripts/architecture-role-icons.mjs`.
- Each icon keeps its credit and license; public domain (CC0) where available.
- Never hand-drawn (house rule).
- `ICONS` keys are the `icon` values section data may use.

## 5. Agent pipeline, surfaces, hero (AppC: A4, P2-6)

### 5.1 Surfaces (rows AppC adds to `server/ai-control/catalogue.mjs`)

| surface | title (sentence case) | follows | needs | request feature | meter feature |
|---|---|---|---|---|---|
| `infographic` | Infographics: facts and content planning | default | tools | `infographic` | `infographic` (estimate about 8,000, ceiling about 200,000 µ$) |
| `infographic.critique` | Infographics: checking the rendered design | vision | vision | `infographic-critique` | none (inside the plan action) |
| `images.accent` | Infographic hero images | images | images | `image-accent` | `infographic-hero` (estimate about 80,000, ceiling about 450,000 µ$) |

- All three are bindable in AI control.
- `images.accent` follows `images` while unbound (the existing image surface). An admin binds
  OpenAI gpt-image-2.6 (Flare or Sunburst) later.
- **Charged when made** (owner, 2026-12-21): a person pays for a plan, a change in words or a hero picture only when it
  reaches a slate (`runAIAction` `whenMade`, `infographics/kept.mjs`, `metering/when-made.mjs`). A plan's content
  sent back as `content` uses that plan only when the request names it (`planId`). Discard in Ask Slatebox gives a waiting plan back (`canvasConversation.discard`).
  A failure charges nobody, ever. A finished preview nobody kept is free only so many times a day; past that it is
  charged when it is shown (`metering/unmade-limit.mjs`). In Ask Slatebox the page says when that is
  (`canvasConversation.shown`), so one canceled before it was there is charged to nobody.
- **Allowance:** add `infographic` and `infographic-hero` to `metering/agent-allowance.mjs`
  `AGENT_FEATURES`, so both count against the free agent allowance. Add prices in
  `metering/prices.mjs` if the meter needs them.
- **Hero cap:** `CONFIG_DEFAULTS.heroRegenerations` (3), overridable by
  `settings.infographics.heroRegenerations` and an AI-control value.
- **Self-host:** the hero stays off until an admin binds a model with a key. No payment wording
  there.

### 5.2 Prompts (`server/ai-control/prompts/infographic.mjs`, registered in `prompts/index.mjs`)

| id | surface | what it asks for |
|---|---|---|
| `infographic.facts` | infographic | the fact sheet from the sources, one source per number |
| `infographic.plan` | infographic | the content JSON |
| `infographic.critique` | infographic.critique | the vision critique, answered as a Fix list |
| `images.accent.hero` | images.accent | the raster hero: no text, theme palette, the concept |
| `images.accent.spot` | images.accent | the 2.6 SVG spot-art mode |

- Versioned through the registry. Lowercase prose only, never all-caps placeholders.
- Use `promptRef` in `record.prompts`.

**Pipeline** (`server/infographics/`): facts → plan → `compileVariants` (AppA) → bbox check →
one critique per variant, at most `critiqueRounds` (2) fix rounds → previews.
- Facts come from: URLs (safe reader), pasted text, selected notes ("Make an infographic" from a
  selection), and a slate.
- Picking a variant lands it as `propose`.

**Also AppC's:**
- Board kind `infographic` in start `propose_plan` (`server/start/talk-build.mjs`,
  `prompts/start.mjs`).
- The canvas agent's guidance (`prompts/exec.mjs`).
- Remove the dead generation-kinds "Infographic Architect" prompts
  (`server/methods/ai/generation-kinds-data.mjs`), the svgToPng path
  (`server/methods/ai/processConversation.js`, `server/methods/images.js` where only it uses it)
  and the `comingSoon` flag (`imports/api/common/constants.js`).

### 5.3 Image hero (P2-6)

- **Raster mode:** a picture note with role `hero` and `sbAccent: 'raster'` (exports write
  `data-sb-accent="raster"`), cover-fit in the hero panel.
  - The prompt has no text in it.
  - One hero is shared across the 3 variants, made after the pick; previews use the vector hero.
- **SVG spot mode:** sanitized and landed as an artwork note with `sbAccent: 'svg'`.
- **Label:** "Agent-drawn image" chip on the canvas, hidden in Present. The model and date go in
  `record.hero`.
- **Refusals:** cap reached, off (no binding or key), or allowance spent. Each comes back as a
  plain sentence. In Cloud, the allowance sentence may offer the person's own key or Pro, the way
  the existing allowance refusals do.

## 6. Present (AppA: A6)

`composeInfographicDeck(record, slate, options)` in `presentationInfographic.mjs`:
- cover;
- a camera flight per section with a build per mark (bars grow, the ring sweeps, steps reveal);
- `bigNumber` per stat item, `compare` for comparison, `trace` for process and timeline;
- `finale` with the sources.

Speaker notes come from the fact sheet, with each number and its source. The theme's
`presentStyle` styles the deck.

AppA adds one seam line in `presentationCompose.mjs` (an infographic slate uses this composer)
and touches nothing else there.

## 7. Picker, frame, export, Canva (AppD: A5, P2-1)

**Picker** (`imports/ui/components/infographics/`)
- Three live previews side by side: read-only engine mounts of each variant's operations, like
  `BrandPreviewSlate.jsx`.
- Under them, the fact-sheet card ("Here's what I'll use", with unsourced numbers flagged and a "Use it"
  per fact).
- Pick, or "more like B but warmer", which goes back to AppC's update.
- Frame preset switch (`FRAME_PRESETS`).

**Export menu** (`EXPORT_FORMATS`; additive entries in `SlateExport.jsx`, AppD's only edit there)

| format | what it is |
|---|---|
| `svg` | engine portable mode, `embedFonts` from `subsetFonts`, `a11y` from the title, keyMessage and every fact with its source |
| `svg-design` | engine designTools mode |
| `png` | 1x, 2x or 4x, drawn from the portable SVG |
| `pptx` | editable |

**Font subsets** (`server/infographics/export.mjs` `subsetFonts`)
- fonttools (pyftsubset) or hb-subset on the server.
- OFL faces from `THEME_FONTS` only, glyphs from the engine's `fontsUsed`.
- Cache by family, weight and character set.

**Editable PPTX** (P2-1)
- New module `imports/api/common/infographics/pptx-native.mjs`. Keep it self-contained like
  `pptxBuilder` (worker-safe; `scripts/presentation-pptx.test.mjs` explains why).
- Drawn as `p:sp` with `custGeom` from note paths, solid and `gradFill` fills (from
  `fillGradient`), shadows from engine `ELEVATION_LAYERS` (`outerShdw`), and real text runs with
  the theme fonts, weights and spacing.
- Icons as `svgBlip` with a PNG fallback. Artwork as `svgBlip` with a PNG fallback.
- No native chart objects.
- Don't edit `export-pptx.mjs` (the presentation PPTX). Another agent works there. Add a format
  through `server/common/pptx-worker.mjs` only if it needs a worker entry, and say so in the
  change log.

**Send to Canva** (Stage A, `sendToCanva`; the connector code goes in
`enterprise/server/canva-handoff.mjs`, new)
- `design` (labeled "Send to Canva", editable):
  1. Build the PPTX.
  2. Store it through `server/actions/export-files.mjs` (15-minute signed ticket).
  3. Send the file to Canva's Connect API as a design import job (`POST /v1/imports`), as the
     person, and poll it until Canva makes the design (`enterprise/server/canva/canva.mjs`; the
     stored address stays as the download when Canva is not there; see [canva.md](canva.md)).
  4. Return the design's link.
- `graphic` (labeled "Send to Canva as a graphic"): the designTools SVG as an asset upload job
  (`POST /v1/asset-uploads`) into the person's Canva uploads.
  - Product copy never calls this one editable.
- If Canva isn't connected, return `needsConnect` (the UI offers the one-click connect) and offer
  the download. Where the server has no Canva integration, `reason` is `not_configured` and the UI
  says "Canva isn't set up on this server yet" instead of offering Connect.
- Integrations are free everywhere.

## 8. Actions: exec, MCP, API, CLI (one registry entry each; `ACTIONS` in contract.mjs)

| id | owner | kind | route | MCP tool |
|---|---|---|---|---|
| `infographics.plan` | AppC | write | POST /api/v1/infographics/plan | plan_infographic |
| `infographics.create` | AppC | write | POST /api/v1/infographics | create_infographic |
| `infographics.get` | AppC | read | GET /api/v1/slates/{shareId}/infographic | get_infographic |
| `infographics.update` | AppC | write | PATCH /api/v1/slates/{shareId}/infographic | update_infographic |
| `infographics.themes` | AppC | read | GET /api/v1/infographics/themes | list_infographic_themes |
| `infographics.hero` | AppC | write | POST /api/v1/slates/{shareId}/infographic/hero | make_infographic_hero |
| `infographics.export` | AppD | write | POST /api/v1/slates/{shareId}/infographic/export | export_infographic |

Only the person runs these, from Slatebox (Meteor methods; no HTTP route, exec verb or MCP tool):
`infographics.sendToCanva` (AppD, write: it writes into the person's own Canva, so an agent with read access to
the slate never does it on its own; an agent hands the person the editable PPTX download instead) and
`infographics.fonts` (AppD, read).

`create`:
- Takes a planId or content, a variant, a frame, an optional `shareId` (new slate if omitted) and
  an `approve` list of unsourced fact ids.
- Modes: `save`, `preview`, `propose`. The default for agents is `propose`.

`update` takes section data patches, a theme, a frame, a layout or a whole content, and
recompiles only what changed. Content that came from a plan names it (`planId`), and that plan is then used.

Notes that a board keeps back until it is answered are never read, printed or sent to a model, whoever asks: `plan` and
`create` read the slate as every reader has it (`plan.mjs readersSlate`), and the answer says how many were left out. Asked
for such notes only, they answer 400 `notes_hidden` before anything runs.

A slate may hold several infographics. The first one's note ids start with `ig-1-`. Each later one takes the next
prefix that no note there uses, also none in a waiting suggestion, and is placed to the right of what is there. The
facts its notes cite carry the prefix too (`ig-2-f1`). The slate's record is of the one made last, so `update`,
`relayout`, `hero` and `get` are about that one, and they never touch another one's notes (`model.mjs ownNotes`). Once none of its notes are left they answer
404 `no_infographic` (`shared.mjs recordOf`); an undo puts the record before it back with the notes.
On a slate that holds other notes a page ends with an `update_nodes` that sends its backdrop, its glows and the cards
under its connectors to the back: the engine paints lines over the run of notes there only.

**Files and contract**
- One file per action under `server/actions/infographics/`, listed in
  `server/actions/infographics/index.mjs`. Each owner appends its own lines; that list is the only
  shared edit.
- `slatebox.infographics.*` appears in the generated exec client. Check `client-render.mjs`
  `DESCRIPTION_BUDGET` (it is nearly full) and fit the namespace without dropping others.
- Never hand-edit `server/actions/generated/*` or `packages/slatebox-mcp/generated/*`. Whoever
  rebases last reruns `node scripts/generate-action-contract.mjs`; on a conflict, rerun it.
- Agent policy and audit:
  - Add each action to `server/audit/action-specs.mjs`.
  - Mark `openWorld` for AI-spending actions.
  - Give `changesNoSlate` where true.
  - Use `idempotency: 'optional'` for writes.

## 9. File ownership

| area | owner |
|---|---|
| `imports/api/common/infographics/contract.mjs`, `schema.mjs`, this doc | architect (change log §11) |
| `imports/api/common/infographics/{model,compile}.mjs`, `components/**` | AppA |
| `imports/ui/components/presentations/presentationInfographic.mjs`, the one seam line in `presentationCompose.mjs` | AppA |
| canvas write-back hook (the slate's text-edit and move listeners for infographic notes, a new `imports/ui/components/infographics/useInfographicSections.js`) | AppA |
| `imports/api/common/infographics/themes.mjs`, `theme-check.mjs`, `kit/**`, `scripts/infographic-icons.mjs`, `public/fonts` additions | AppB |
| `server/ai-control/catalogue.mjs` rows, `prompts/infographic.mjs`, `prompts/index.mjs` line, `metering/agent-allowance.mjs` `AGENT_FEATURES`, `metering/prices.mjs` | AppC |
| `server/infographics/**` except `export.mjs`; `server/actions/infographics/*` except AppD's two files | AppC |
| `server/start/talk-build.mjs`, `server/ai-control/prompts/start.mjs`, `prompts/exec.mjs` (infographic parts) | AppC |
| dead-code removal: generation-kinds "Infographic Architect", svgToPng, `comingSoon` | AppC |
| `imports/ui/components/infographics/**` (except AppA's hook), `SlateExport.jsx` export entries | AppD |
| `server/infographics/export.mjs`, `imports/api/common/infographics/pptx-native.mjs`, `enterprise/server/canva-handoff.mjs` | AppD |
| `server/actions/infographics/{export,canva}.mjs` | AppD |
| `server/actions/infographics/index.mjs` | append-only, each owner its own lines |
| `server/actions/generated/*`, `packages/slatebox-mcp/generated/*` | regenerated by whoever rebases last |
| tests: `scripts/infographic-{model,kinds,compile,present}*.test.mjs` | AppA |
| tests: `scripts/infographic-{themes,kit,icons}*.test.mjs` | AppB |
| tests: `scripts/infographic-{pipeline,actions,hero,prompts}*.test.mjs` | AppC |
| tests: `scripts/infographic-{export,pptx,canva,picker}*.test.mjs` | AppD |
| `scripts/infographic-contract.test.mjs` | architect |

If you need another builder's file, message them, or add a seam call and let them fill it.

**Cross-builder calls.** Each one is a function in the callee's file, with the signature in its
stub:

| caller | callee |
|---|---|
| AppC | AppA `compileVariants`, `recompileSection`, `checkContent` |
| AppC | AppB `THEMES`, `findScenes` |
| AppD | AppA's compiled operations (previews) and `readRecord` |
| AppD | AppB `themeById` (PPTX fonts and colors) |
| AppA | AppB `themeById`, `ICONS`, `SCENES` |

## 10. Done means (G1 gate follows the MVP)

- Each builder's tests are green.
- `node --test scripts/infographic-contract.test.mjs` is green.
- Run the targeted groups you touched (for actions, `test:slate-operations` includes the action
  registry and agent parity).
- Typecheck and lint where the area has them. Build and smoke-start on roscoe before handoff.
- Push your branch, rebased on the latest `community/main`. Report the sha and what is stubbed.

G1, run later through the real pipeline:
- the bake-off's three briefs on the default bound model;
- rendered from a shipped test build: fresh session, bundle-hash grep, kubectl logs;
- passes at 62/80 or better on criteria 3-10.

Fix the bake-off footers ("Made as a slate in Slatebox" was untrue for the hand-written files) and
fact-check the Miro piece before any public use.

## 11. Change log

- 2026-12-17. Optional hero.data.paper, pieces and labels define an editable 1080 by 1214 composition above the source area for portrait stack. A piece stores x y width height|local SVG fragment. Labels store x y width size #rrggbb alignment|words, using {fact-id} for a cited display. Each becomes its own movable note. The renderer rejects bad references, unsafe art and collisions, retaining standard layouts as fallbacks.

- 2026-12-16 Added explanatory vector art to the planner and editor, process steps, library
  examples and their covers. Regenerate prompt fixtures with
  `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`.
  In AI Control, the optional SVG preset binds only `infographic` at medium effort.
  It appears with one enabled OpenAI Astra 6.3 chat model configured for tools, a key,
  input and output prices and sufficient output capacity for planning. Select it and save
  to apply the audited binding. Check the effective route and try a plan before rollout.
  Personal connections, image generation and vision critique keep their existing routes.
  The selection is based on a local comparison with Opus 5.5 on sprint selection, color
  contrast and attention. Both passed the SVG checks and a full sprint plan. Astra's
  standalone drawings used 6,208 characters combined versus 7,937 for Opus. The check
  did not measure provider API compatibility, production latency or cost.

- 2026-12-02 architect: contract, names, schemas, stubs, actions seam, contract test.
- 2026-12-03 AppD, per the coordinator's decision (no-themes guard stays): the record's and
  variants' `themeId` is `styleId`; headings say Styles. Constant and module names
  (THEME_IDS, THEME_FONTS, themes.mjs, themeById) are left for the integrator to rename.
- 2026-12-03 G1 fix (fix/infographics-g1): CONFIG_DEFAULTS gains the answer caps `factsMaxTokens` 4000,
  `planMaxTokens` 3000 and `critiqueMaxTokens` 600 (bounded in server/infographics/config.mjs). A plan run is
  priced whole before its first call (server/infographics/cost.mjs) and the meter held that; the plan is asked
  for as structured output with a strict schema (content.mjs planSchema) and normalized before it is checked;
  infographics.create answers with the plan's `looks` for the conversation's Compare looks (VariantPicker).
- 2026-12-03 G2 fix (fix/infographics-g2): `planMaxTokens` is 6000 (G1 run 2's plans ran past 3000) and the
  `infographic` ceiling $0.42; the plan's wire schema has no array counts (Gemini on DeepInfra refuses them) and asks
  for structured output only where the route's model says `json` in AI control, else the forced tool call, never
  both; a plan cut off at its cap is repaired once, then `plan_incomplete` ("The plan came back incomplete"); a
  comparison cell no fact backs prints as a dash; icon words are settled to the kit's icons and the architecture
  roles' Noun Project icons; Ask Slatebox makes an explicit infographic ask with infographics.create.
- 2026-12-07 native slates (feat/infographic-native-slate, workstream A): §12 replaces the record (§2.3), the
  write-back and the locked page. RECORD_VERSION is 2; the v1 record is read only by the migration.
- 2026-12-21 first-try fix (fix/first-infographic-1221): a run starts when a short one with the longest answers on
  record fits (cost.mjs `startMicros`), not its most. The meter sets aside `holdMicros` (Slatebox pays) or up to
  `ceilingMicros` (Pro, a balance), budget.mjs caps every call to what is still set aside, and asks the meter for more
  (up to `mostMicros`) before it cuts or stops anything. When there is no more: part of the sources, fewer facts, a
  shorter plan without a drawing, no retry, no repair, no last look. `leftOut` says which, and what was asked for that the
  page lacks. A run that cannot finish ends 402 `over_budget`.
- 2026-12-21 wire schemas (fix/infographic-schema-1221): the plan, the change and the fact sheet go on the wire with one
  form (`anyOf`) per section kind or kind of fact, each requiring what its check requires (server/infographics/wire.mjs,
  built from KIND_DATA_SCHEMAS). Each request carries its flat schema too (`flatSchema`), sent where a model's `anyOf` is
  off in AI control, once after a 400, 422 or 500, and when the money there is, set aside or still to be, is too short for the longer one
  (budget.mjs `roomy`). The repair turn shows a correct section of each kind refused.
  `plan_unusable`, `plan_incomplete`, `edit_unusable` and `edit_unfit` end an Ask Slatebox turn
  (server/infographics/refusals.mjs), and so does any 5xx from `infographics.create`, `update` or `plan`, a limit or a model that cannot do it, in its own words,
  each with what it did not cost (`budget.mjs notCharged`). A failed infographic of the turn holds nothing afterward. On a slate with
  nothing on it a plan that cannot be used is drawn as notes instead. What a person answers about numbers with no source (use them,
  take them out, go on) is done by code from the page that was made (`server/exec/no-source-turn.mjs`): no model, no charge.
  A change in words (`instructions`) that cannot be laid out is repaired once in the same agent request, then refused with
  `edit_unfit`; sections the caller wrote itself are still refused with `invalid_content` and its problems.

## 12. Native slates (v2): every infographic is an ordinary slate

An infographic is a slate. Its notes move, resize, restyle and delete as any note does: there is no locked page, no
listener that writes edits back, and no reflow that puts back a deleted note or resets a restyle.

### I1. The slate (v2)
- **Notes.** `{ groupId: '<prefix>-<sectionId>', part: { section, slot, index? }, role, cite? }`. No infographic note
  is `locked`. A page backdrop (the theme's paper, gradient and card) is an ordinary unlocked rectangle at the lowest
  order with role `backdrop` (role `background` with `part.slot` `backdrop` until the engine's NOTE_ROLES has
  `backdrop`, engine E1).
- **Connectors.** Process steps and timeline events are joined by real connectors (`connect_nodes`, kept in
  `associations`), in the theme's line color; the drawn chevrons, spines and rails are gone.
- **Background.** A new slate made from an infographic takes the theme's paper and glows as its slate `background`.
- **Facts on the notes.** `cite = { facts: [{ id, text, display, value?, status: 'sourced'|'unsourced'|'changed',
  source?: { kind: 'url'|'doc', ref?, title? } }] }` on every note that shows a fact (`CITE_SCHEMA`; engine E1 key
  `keys/cite.ts`, left out while the engine lacks it: `degraded` names it). The footer prints numbered citation
  notes (`[1] Title`), each linked to its source address.
- **Credit.** The footer's "Made as a slate in Slatebox" links to `<origin>/library/<slug>` on a built-in, and to the
  copy's own `<origin>/canvas/<shareId>` on a copy or a made slate (land.mjs and library.fork rewrite it).
- **Provenance.** `options.infographic = { v: 2, provenance: { contentHash, look: { styleId, layout, frame, seed?,
  box?, prefix? }, content, builtAt?, from?: { itemId, version? }, hero?, prompts? } }` (`RECORD_SCHEMA`). Inert:
  nothing draws, listens to or lays out a slate from it. An agent may re-lay out from its facts (I3), always as a
  suggestion. In Ask Slatebox the preview is that suggestion: the person's Keep saves the change, once.
- **Present.** Library content and copies carry `deck` (one framing per section group, made at compile time).

### I2. Library content
- Item: `kind: 'slate'`, `format: 'infographic'` (display and search hint only), `synonyms`/tags include
  `infographic`, `pinnedVersion` (the version served when none is asked for: posters and `og.png` keep it until the
  pin is bumped).
- Version content: `{ kind: 'slate', slate, deck?, sources: [{ title, url? }] }`.
- `settings.infographics.on` (`SLATEBOX_INFOGRAPHICS=1` for an app started from source; flag.mjs) gates only the paid generation pipeline; it never hides or changes a slate.

### I3. Methods
- `library.get({ itemId | slug, version? })`: unchanged; serves `pinnedVersion` when no version is given.
- `library.fork({ itemId })` → `{ shareId, url: '<origin>/canvas/<shareId>', title }`.
- `infographics.facts.get({ shareId })` → `{ facts: [{ id, text, display, status, source, noteIds: [] }] }`, gathered
  from the notes' `cite` (model.mjs `citesOf`).
- `infographics.facts.update({ shareId, factId, display?, source?, expectedRevision })` → `{ revision }`: one ordinary
  edit to the cite of every note citing the fact, and to the text of each such note that shows the number. A new
  number with no new source is `changed`. No reflow.
- `infographics.relayout({ shareId, sectionIds? })` → `{ outcome: 'suggested', suggestions }`: the page (or the named
  sections) laid out again from the cited facts, always a Keep/Discard suggestion.

### I4. Routes
- Workstream B owns the client route `/library/:slugOrId/slate`. `/library/<slug>/og.png` stays, drawn from the
  pinned version's slate.

### Migration (server/migrations/infographic-native.mjs)
One-shot and idempotent for slates with a v1 record: the locked page and glows become an unlocked backdrop (glows go
to the slate background); every fact-bearing note gets its `cite`; the footer credit gets its link; the record becomes
v2 provenance; the slate is stamped `options.infographicMigrated = <contentHash>` and skipped once stamped. It never
moves or restyles a person's notes and never adds connectors to an existing copy. Library items of kind
`infographic` become `kind: 'slate'`, `format: 'infographic'`.
