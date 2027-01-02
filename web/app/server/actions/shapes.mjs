// Custom shapes for agents and exec: draw shapes from a description (the AI feature `shape`,
// counted like any AI use), list the shape library and the technical shape packs (cloud,
// Kubernetes, UML, ERD, BPMN, sequence: free, imports/api/common/shape-packs.mjs), find icons as
// shapes (the packs' and The Noun Project's), and put a shape on notes. Applying goes through slates.applyOperations' canvas path (applyToCanvas),
// so revisions, permissions, presence and the save core are the same as any other edit. A drawing placed or recolored goes
// through canvasEdit, as a photo or a design does: an agent's is a suggestion people keep, or its own undoable action where a
// person lets it edit, and is refused while the slate's agents are paused.
import { askedForIcon, refusalCode } from '../classroom/outside-search.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { otherId } from '../teams/own-team.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { namedTeamOf } from '../teams/named-team.mjs'
import { applyToCanvas, canvasEdit, refuseWhilePaused, showAgent } from './slate-operations.mjs'
import { withOwnGhosts } from '../agents/suggestions.mjs'
import { ALL_PACK_IDS, shapePlan } from '../shapes/shape-service.mjs'
import { LOOKS } from '../shapes/drawing-core.mjs'
import { ART_KINDS } from 'slateboxjs/art'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { designDrawing, drawingFrom } from '../shapes/design-drawing.mjs'
import { designAt, holdsArt } from '../../imports/api/common/design-art/brief.mjs'
import { artRequest } from '../../imports/api/common/design-art/asks.mjs'
import { placeArt, recolorArt } from '../../imports/api/common/design-art/plan.mjs'
import { drawingOf, slatePalette } from '../../imports/api/common/drawings.mjs'
import { creditLegend, creditOperations } from '../../imports/api/common/vendor-icons/legend.mjs'

const shapeOut = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    candidateId: { type: 'string' },
    name: { type: 'string' },
    d: { type: 'string', description: 'The outline: one SVG path in a 0..100 box.' },
    fillRule: { type: 'string', enum: ['nonzero', 'evenodd'] },
    aspect: { type: 'number', description: 'Width / height.' },
    textBox: { type: ['object', 'null'], description: 'Where a label sits, in 0..1 of the box.' },
    visibility: { type: 'string', enum: ['private', 'team'] },
    mine: { type: 'boolean' },
    credit: { type: 'object', properties: { text: { type: 'string' }, url: { type: ['string', 'null'] } }, description: 'For an icon (The Noun Project, AWS, Azure, Google Cloud, Kubernetes): the credit to show with it.' },
    pack: { type: 'string', enum: ALL_PACK_IDS, description: 'For a pack shape: its pack. Its id is "pack:<pack>/<key>".' },
    kind: { type: 'string', enum: ['shape', 'icon', 'picture'], description: 'For a pack shape: an outline to write in, an icon outline, or a vendor icon picture (aws-icons, azure-icons, gcp-icons, kubernetes-icons: put on a note as its own icon note, never redrawn).' },
    src: { type: 'string', description: 'For a vendor icon picture: the file Slatebox serves, unchanged (an add_nodes photo url).' },
    width: { type: 'number' },
    height: { type: 'number' },
    license: { type: ['string', 'null'], description: 'For a vendor icon: its license (see /credits).' },
    licenseUrl: { type: 'string', description: 'For a vendor icon: the license text, to show with the icon where its license asks (CC BY-ND, CC BY).' },
    rows: { type: 'boolean', description: 'For a pack shape drawn with rows (a class, an entity, a table): its words go one row a line from the top left.' },
  },
}

// Who asks: the person behind the token, with their team.
async function shapePrincipal(principal, deps) {
  const user = principal.userId ? await deps.loadUser(principal.userId) : null
  if (!user || user.isAnonymous) throw problem(401, 'sign_in', 'Sign in to use shapes.')
  const away = await deps.ownTeam?.leftOut(user._id)
  return { userId: user._id, teamId: user.orgId ?? null, isAnonymous: false, ...(away && { notTeams: away.orgIds }) }
}

const service = (deps) => {
  if (!deps.shapes) throw problem(503, 'unavailable', 'Shapes are not available on this server.')
  return deps.shapes
}

export const shapesGenerate = defineAction({
  id: 'shapes.generate',
  title: 'Draw shapes',
  description:
    'Draw 1 to 4 outlines for notes from a description ("a rocket", "a speech bubble with the tail on the left"), using the Slatebox agent\'s shape feature (counted like other agent use). Each candidate is one checked SVG path: shapes.apply takes its candidateId (good for 30 days), and an applyOperations update_nodes or add_nodes plan takes {name, d, fillRule} as the shape. The same description again returns the same candidates at no cost unless fresh is true. At most 20 drawings per person per hour.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/shapes/generate', operationId: 'generateShapes' } },
  // Not read-only and not idempotent: it spends AI (Pro credits or top-ups on Cloud, the
  // person's or team's own key anywhere, the operator's on a self-host) and fresh draws anew, so a client that
  // approves read-only tools by itself still asks. It changes no slate (changesNoSlate) and
  // reaches the AI provider (openWorld); a preview run draws too.
  changesNoSlate: true,
  openWorld: true,
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      describe: { type: 'string', minLength: 1, maxLength: 200, description: 'The shape, in plain words.' },
      count: { type: 'integer', minimum: 1, maximum: 4, default: 3 },
      fresh: { type: 'boolean', default: false, description: 'Draw new ones instead of returning the last ones for this description.' },
    },
    required: ['describe'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      requestId: { type: 'string' },
      candidates: { type: 'array', items: shapeOut },
      cached: { type: 'boolean' },
    },
    required: ['candidates'],
  },
  tool: { name: 'generate_shape', title: 'Draw a custom shape', description: 'Draw custom outlines for notes from a description, such as a rocket or a speech bubble.' },
  async handler(principal, input, { deps }) {
    const who = await shapePrincipal(principal, deps)
    const { requestId, candidates, cached } = await service(deps).generate(who, { describe: input.describe, count: input.count ?? 3, fresh: Boolean(input.fresh) })
    return { requestId, candidates, cached }
  },
})

export const shapesList = defineAction({
  id: 'shapes.list',
  // Short: the exec description lists every method within its budget.
  title: 'Shapes',
  description:
    'The shapes in your library and your team\'s (newest used first): id, name, proportions, visibility, and the outline when 24 or fewer come back. shapes.apply takes one as shape "lib:<id>". With pack, the technical shape packs instead, the same for everyone: cloud (vendor-neutral parts, found by AWS, Azure or Google Cloud service name such as lambda or s3), kubernetes, uml, erd, bpmn and sequence; the vendor icon pictures aws-icons, azure-icons, gcp-icons and kubernetes-icons (official art, unchanged, credited); or all; q finds them by name or service name, and shapes.apply takes one as its id "pack:<pack>/<key>".',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/shapes', operationId: 'listShapes' } },
  input: {
    type: 'object',
    properties: {
      q: { type: 'string', maxLength: 60, description: 'Words in the shape name.' },
      scope: { type: 'string', enum: ['mine', 'team', 'all'], default: 'all' },
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
      pack: { type: 'string', enum: [...ALL_PACK_IDS, 'all'], description: 'List a technical shape pack (or all of them) instead of the library.' },
    },
    additionalProperties: false,
  },
  output: { type: 'object', properties: { shapes: { type: 'array', items: shapeOut } }, required: ['shapes'] },
  tool: { name: 'list_shapes', title: 'List shapes', description: 'List the custom note shapes saved by the person and their team, or a technical shape pack: cloud, kubernetes, uml, erd, bpmn, sequence, or the AWS, Azure, Google Cloud and Kubernetes icons.' },
  async handler(principal, input, { deps }) {
    // The packs are the same for everyone: no library to read.
    if (input.pack) return service(deps).packs({ pack: input.pack === 'all' ? undefined : input.pack, q: input.q, limit: input.limit ?? 100 })
    const who = await shapePrincipal(principal, deps)
    return service(deps).library.list(who, { q: input.q, scope: input.scope ?? 'all', limit: input.limit ?? 24 })
  },
})

// The slate a search says it is for.
const slateNamed = async (principal, shareId, deps) => (!shareId || !deps.opensPlace || await deps.opensPlace(principal, { shareId }) ? shareId ?? null : otherId(shareId))

export const shapesSearchIcons = defineAction({
  id: 'shapes.searchIcons',
  title: 'Icons',
  description:
    'Search icons by words: the technical shape packs first (cloud, Kubernetes, UML, ERD, BPMN and sequence shapes, and the official AWS, Azure, Google Cloud and Kubernetes icons as pictures with kind "picture" and src, each with its pack and id "pack:<pack>/<key>"; these need no key), then The Noun Project\'s icons. Each result is one checked outline in a 0..100 box (icons that cannot be one outline are left out) with credit: the text and link The Noun Project asks to show with the icon. An applyOperations update_nodes or add_nodes plan takes {name, d, fillRule} as the shape, and shapes.apply takes a pack shape\'s id. Not counted as agent use. Answers 503 icons_not_set_up on a server without a Noun Project key when no pack shape matches.',
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/shapes/icons', operationId: 'searchIcons' } },
  // It asks The Noun Project (an outside service) and changes nothing.
  openWorld: true,
  input: {
    type: 'object',
    properties: {
      q: { type: 'string', minLength: 1, maxLength: 100, description: 'Words for the icon, such as songbird.' },
      limit: { type: 'integer', minimum: 1, maximum: 24, default: 12 },
      shareId: { ...shareIdInput, description: 'The slate the icons are for. On a class slate only the built-in icons are searched.' },
    },
    required: ['q'],
    additionalProperties: false,
  },
  heldInputs: ['shareId'],
  output: {
    type: 'object',
    properties: {
      icons: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            iconId: { type: 'string' },
            name: { type: 'string' },
            d: { type: 'string', description: 'The outline: one SVG path in a 0..100 box.' },
            fillRule: { type: 'string', enum: ['nonzero', 'evenodd'] },
            aspect: { type: 'number', description: 'Width / height.' },
            textBox: { type: ['object', 'null'], description: 'Where a label sits, in 0..1 of the box.' },
            credit: { type: 'object', properties: { text: { type: 'string' }, url: { type: 'string' } } },
            license: { type: ['string', 'null'] },
            id: { type: 'string', description: 'For a pack shape: "pack:<pack>/<key>", which shapes.apply takes.' },
            pack: { type: 'string', enum: ALL_PACK_IDS },
            kind: { type: 'string', enum: ['shape', 'icon', 'picture'] },
            rows: { type: 'boolean' },
            src: { type: 'string', description: 'For a vendor icon picture (kind "picture"): the file Slatebox serves, unchanged.' },
            width: { type: 'number' },
            height: { type: 'number' },
          },
        },
      },
      hasMore: { type: 'boolean' },
      credit: { type: 'object', properties: { text: { type: 'string' }, url: { type: 'string' } } },
    },
    required: ['icons'],
  },
  tool: { name: 'search_icons', core: true, title: 'Search icons', description: 'Search icons for notes: the technical shape packs (cloud, Kubernetes, UML, ERD, BPMN, sequence), the official AWS, Azure, Google Cloud and Kubernetes icons, and The Noun Project, each with the credit to show.' },
  async handler(principal, input, { deps }) {
    const who = await shapePrincipal(principal, deps)
    // (in the app's own conversation the server knows the slate and what the person wrote: exec/conversation.mjs)
    const { shareId = await slateNamed(principal, input.shareId, deps), words = null } = principal.asked ?? {}
    const { icons, hasMore, credit, builtInOnly } = await service(deps).icons.search(who, { q: input.q, limit: input.limit ?? 12, shareId, unasked: true, typed: askedForIcon(words, input.q) })
    if (builtInOnly && !icons.length) throw problem(403, refusalCode(builtInOnly), builtInOnly)
    return { icons, hasMore, credit }
  },
})

export const shapesApply = defineAction({
  id: 'shapes.apply',
  title: 'Shape notes',
  description:
    'Give notes a shape: a built-in name (ellipse, star), "lib:<id>" or a name from shapes.list, a technical pack shape "pack:<pack>/<key>" (shapes.list with pack; a pack shape\'s name such as Lifeline works too; a vendor icon such as "pack:azure-icons/storage-accounts" goes on each note as its own icon note, grouped with it, the words moved below it), or a candidateId from shapes.generate (saved to your library). Each note keeps its width and takes the shape\'s proportions; a pack shape with rows (class, entity, table) also puts its words at the top left, one row a line. One save; mode "preview" saves nothing.',
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/shape', operationId: 'applyShape' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      ids: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'string', minLength: 1, maxLength: 128 }, description: 'The notes.' },
      shape: { type: 'string', minLength: 1, maxLength: 120 },
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision you read; the current one when left out.' },
    },
    required: ['shareId', 'ids', 'shape'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string' },
      shareId: { type: 'string' },
      revision: { type: 'integer' },
      message: { type: 'string' },
      shape: { type: 'object', properties: { name: { type: 'string' }, id: { type: ['string', 'null'] }, pack: { type: 'string', description: 'For a pack shape: its id "pack:<pack>/<key>".' } } },
      report: { type: 'object' },
    },
    required: ['ok', 'shareId', 'message'],
  },
  load: loadSlate(true),
  tool: { name: 'apply_shape', title: 'Give notes a shape', description: 'Give notes on a slate a built-in or custom shape, such as one from the shape library, a technical shape pack (cloud, Kubernetes, UML, ERD, BPMN, sequence) or one just drawn.', annotations: { destructiveHint: true } },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    // Where the design studio is on, a shape an agent gives a note lands as its drawings do (canvasEdit); with it off, as it always has.
    const asEdit = designHere()
    if (asEdit) await refuseWhilePaused(principal, ctx)
    const slate = asEdit ? await withItsOwn(principal, ctx.resource, deps) : ctx.resource
    const who = await shapePrincipal(principal, deps)
    const resolved = await service(deps).resolve(who, input.shape, { save: ctx.mode !== 'preview' })
    const known = new Set((slate.nodes || []).map((node) => node?.options?.id))
    const missing = input.ids.filter((id) => !known.has(id))
    if (missing.length) throw problem(409, 'no_match', `No note on the slate has the id ${missing.slice(0, 3).join(', ')}.`)
    const plan = shapePlan(resolved, input.ids, { nodes: slate.nodes })
    // A vendor icon brings the slate's icon credit legend with it, in the same save: made once,
    // brought up to date for a new set, never made again once a person deleted it (legend.mjs).
    const legend = resolved.picture && deps.iconCredits
      ? creditLegend({ nodes: slate.nodes, record: await deps.iconCredits.get(slate._id), add: [resolved.picture.pack] })
      : null
    if (legend) plan.operations.push(...creditOperations(legend))
    const result = await (asEdit ? canvasEdit : applyToCanvas)(principal, {
      shareId: input.shareId,
      plan,
      userMessage: `Shape: ${input.shape}`.slice(0, 200),
      expectedRevision: input.expectedRevision ?? slate.revision ?? 0,
      // a shape a teammate may have drawn: the save log says it came from the library
    }, { ...ctx, ...(resolved.shared && { source: 'library', classChecked: true }), ...(!asEdit && { savedAtOnce: true }) }) // (a shape is an outline alone: it brings nobody's words)
    if (asEdit && ctx.mode === 'save' && result.status === 201) await showAgent(principal, slate, result.body, deps)
    // (a suggestion is not used yet, and its legend not made: a person may discard it)
    const waits = asEdit && result.body.outcome === 'suggested'
    if (ctx.mode !== 'preview' && !waits && resolved.libraryId) await service(deps).library.used(who, resolved.libraryId, input.ids.length)
    if (ctx.mode !== 'preview' && !waits && legend?.record) await deps.iconCredits.set(slate._id, legend.record)
    const name = resolved.builtin || resolved.custom?.name || resolved.picture?.name
    return {
      status: result.status,
      body: { ok: true, mode: ctx.mode, shareId: result.body.shareId, revision: result.body.revision, message: result.body.message, shape: { name, id: resolved.libraryId ?? null, ...(resolved.pack ? { pack: resolved.pack } : {}) }, report: result.body.report, ...(asEdit && landed(result.body, ctx.mode)) },
    }
  },
})

// ---- drawings: full-color pictures from a description (slateboxjs/draw, server/shapes/drawing-core.mjs) ----------
// Tool-only (client-render.mjs TOOL_ONLY_TOOLSETS, drafting): drawing is a slow, metered model call an agent makes on its
// own, and exec's description has no room left. A namespace of its own (drawings.*): an area is in exec's
// description whole or not at all. describe({ area: 'drawings' }) and the client name both methods.

// Part of the design studio (studio-gate.mjs): a drawing can be made for a design, a kind of art, for a page or a slot, in
// the design's colors and hand (server/shapes/design-drawing.mjs).
function artTarget(slate, noteId) {
  const note = noteOn(slate, noteId)
  if (!note) throw problem(409, 'no_match', `No note on the slate has the id ${noteId}.`)
  if (note.options.isLocked) throw problem(409, 'locked', 'That note is locked. Unlock it first.')
  if (!holdsArt(note.options)) throw problem(409, 'not_a_slot', `The note ${noteId} is not a picture slot and holds no drawing.`)
  return note
}

const noteOn = (slate, noteId) => (slate?.nodes || []).find((node) => node?.options?.id === noteId)
function drawingOn(slate, noteId) {
  const note = noteOn(slate, noteId)
  if (!note) throw problem(409, 'no_match', `No note on the slate has the id ${noteId}.`)
  const found = drawingOf(note.options)
  if (!found) throw problem(409, 'not_a_drawing', `The note ${noteId} does not hold a drawing.`)
  return found
}

// The drawing a request changes, from a slate or an earlier answer; null when it asks for a new one.
async function drawingToChange(input, { slate, who, deps }) {
  if (input.candidateId) return service(deps).drawing(who, input.candidateId)
  if (!input.noteId) return null
  const note = noteOn(slate, input.noteId)
  if (!note) throw problem(409, 'no_match', `No note on the slate has the id ${input.noteId}.`)
  const from = drawingFrom(note.options)
  if (!from) throw problem(409, 'not_a_drawing', `The note ${input.noteId} does not hold a drawing.`)
  return from
}

export const shapesDraw = defineAction({
  id: 'drawings.create',
  title: 'Describe a drawing',
  description:
    'Draw full-color pictures from a description ("a rocket over a city at night", "a badge with a mountain"), using the Slatebox agent\'s shape feature: counted like shapes.generate, with the same hourly limit. Answers one drawing as a checked, self-contained SVG with a title and its proportions. drawings.place puts one on a slate by its candidateId (good for 30 days). To change a drawing, say what to change in describe and name it: candidateId, or shareId with noteId. slateColors with shareId draws in that slate\'s colors. A drawing can take a minute, so call this on its own rather than in a script.',
  toolset: 'drafting',
  heldTool: true,
  heldInputs: ['kind', 'pageId', 'intoNoteId', 'words', 'take'],
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/drawings', operationId: 'drawPicture' } },
  changesNoSlate: true,
  openWorld: true,
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      describe: { type: 'string', minLength: 1, maxLength: 600, description: 'The drawing in plain words, or what to change about it.' },
      look: { type: 'string', maxLength: 80, description: `A look, in words: ${LOOKS.join(', ')}, or your own.` },
      colors: { type: 'array', maxItems: 8, items: { type: 'string', pattern: '^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' }, description: 'Colors to draw in, the most important first.' },
      slateColors: { type: 'boolean', default: false, description: 'Draw in the colors of the slate named by shareId.' },
      candidateId: { type: 'string', minLength: 1, maxLength: 64, description: 'A drawing to change, from an earlier answer.' },
      shareId: { type: 'string', minLength: 1, maxLength: 128, description: 'The slate whose colors, or whose drawing, to use.' },
      noteId: { type: 'string', minLength: 1, maxLength: 128, description: 'With shareId: the note that holds the drawing to change.' },
      kind: { type: 'string', enum: [...ART_KINDS], description: 'What to make: scene (fills its frame), object, sticker (cut edge), pattern (repeats with no seams), border (open in the middle), icons (six that match), logo (a simple mark).' },
      pageId: { type: 'string', minLength: 1, maxLength: 128, description: 'With shareId: the page of the design it is for. It takes the design\'s colors and the hand of its other art.' },
      intoNoteId: { type: 'string', minLength: 1, maxLength: 128, description: 'With shareId: the picture slot it is for, or the drawing it takes the place of. It is drawn at that note\'s shape; pass the same note to drawings.place as noteId.' },
      words: { type: 'string', minLength: 1, maxLength: 120, description: 'What the design says beside the drawing. Never drawn: drawings.place adds it as a note of real text.' },
      take: { type: 'integer', minimum: 0, maximum: 50, description: 'With fresh: which take of the same words this is. Each number comes out different.' },
      fresh: { type: 'boolean', default: false, description: 'Draw new ones instead of returning the last ones for this request.' },
      tries: { type: 'boolean', default: false, description: 'Also answer every try, refused ones with the reasons and the unchecked text (never show that text as markup). For judging a model: only on a test server that allows it, refused everywhere else.' },
    },
    required: ['describe'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      requestId: { type: 'string' },
      candidates: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            candidateId: { type: 'string' },
            title: { type: 'string' },
            svg: { type: 'string', description: 'The whole drawing: one <svg> element that stands alone as a file.' },
            width: { type: 'number' },
            height: { type: 'number' },
            viewBox: { type: 'array', items: { type: 'number' } },
            kind: { type: 'string', enum: [...ART_KINDS] },
            tokens: { type: 'object', description: 'The design\'s colors it is painted with, by name. A new look recolors them.' },
            words: { type: 'string', description: 'The design\'s words, placed as real text beside it.' },
            parts: { type: 'array', items: { type: 'object' }, description: 'A set of icons one by one: { title, svg, width, height }. Placed as a note each.' },
          },
        },
      },
      cached: { type: 'boolean' },
      spentMicros: { type: ['integer', 'null'], description: 'With tries: what the whole request cost, in millionths of a dollar.' },
      tries: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            attempt: { type: 'integer' },
            ok: { type: 'boolean' },
            chars: { type: 'integer' },
            seconds: { type: 'number' },
            spent: { type: 'object', description: 'Model, tokens in and out, and cost in millionths of a dollar.' },
            problems: { type: 'array', items: { type: 'object' } },
            answer: { type: 'string', description: 'What the model wrote, unchecked, up to 60,000 characters.' },
          },
        },
      },
    },
    required: ['candidates'],
  },
  load: async (principal, input, ctx) => (input.shareId ? loadSlate(false)(principal, input, ctx) : null),
  tool: { name: 'draw_picture', title: 'Describe a drawing', description: 'Draw a full-color picture from a description, such as a rocket over a city at night, or change one in words. Answers checked SVG drawings; place_drawing puts one on a slate.' },
  async handler(principal, input, { deps, resource: slate }) {
    const who = await shapePrincipal(principal, deps)
    if ((input.noteId || input.slateColors) && !slate) throw problem(400, 'invalid_request', 'Name the slate with shareId.', { details: { field: 'shareId' } })
    if (input.noteId && input.candidateId) throw problem(400, 'invalid_request', 'Name one drawing to change: candidateId, or shareId with noteId.')
    if ((input.pageId || input.intoNoteId) && !slate) throw problem(400, 'invalid_request', 'Name the slate with shareId.', { details: { field: 'shareId' } })
    if (input.pageId && !noteOn(slate, input.pageId)) throw problem(409, 'no_match', `No page on the slate has the id ${input.pageId}.`)
    if (input.intoNoteId) artTarget(slate, input.intoNoteId)
    const from = await drawingToChange(input, { slate, who, deps })
    const asked = artRequest(input.describe, { kind: input.kind ?? null })
    const design = designDrawing(slate?.nodes, {
      kind: input.kind ?? null, words: input.words ?? asked.words, from, noteId: input.intoNoteId ?? input.noteId, pageId: input.pageId,
      colors: input.colors ?? [],
    })
    const change = design ? design.change : input.noteId ? drawingOn(slate, input.noteId).svg
      : input.candidateId ? (await service(deps).drawing(who, input.candidateId)).svg : undefined
    const { requestId, candidates, cached, tries, spentMicros } = await service(deps).draw(who, {
      describe: design ? asked.describe || input.describe : input.describe, look: input.look, fresh: Boolean(input.fresh), tries: Boolean(input.tries), ...(input.take && { take: input.take }),
      ...(design ? { art: design.art, words: design.words } : { colors: input.colors?.length ? input.colors : input.slateColors ? slatePalette(slate.nodes) : [] }),
      ...(change && { change }),
    })
    return { requestId, candidates, cached, ...(tries && { tries, spentMicros }) }
  },
})

/** How a drawing's change landed, for its answer: saved, or suggested with the suggestion people see. */
const landed = (body, mode) => (mode === 'save' ? { outcome: body.outcome || 'saved', ...(body.suggestion && { suggestion: body.suggestion }) } : {})
const landedOut = {
  outcome: { type: 'string', enum: ['saved', 'suggested'], description: 'suggested: made by an agent, the change is shown live on the slate for a person to keep or discard; nothing is saved yet.' },
  suggestion: { type: 'object', description: 'outcome suggested: the suggestion (actionId, items) as list_suggestions gives it.' },
}
/** The slate with this agent's own waiting notes on it, as its next edit finds it (suggestToCanvas): a page it started is there to draw on. */
async function withItsOwn(principal, slate, deps) {
  if (principal.kind !== 'agent' || !deps.suggestions || !deps.presence?.identify) return slate
  const { agentId } = await deps.presence.identify(principal, slate)
  return withOwnGhosts(slate, (await deps.suggestions.list(slate._id)).filter((action) => action.agentId === agentId))
}

// drawings.place: into a slot, onto a page, or beside the rest, and kept in the person's drawings.
async function placeForDesign(principal, { input, drawing, who, slate }, ctx) {
  if (input.noteId) artTarget(slate, input.noteId)
  if (input.pageId && !designAt(slate.nodes, { pageId: input.pageId })) throw problem(409, 'no_match', `No page on the slate has the id ${input.pageId}.`)
  const { plan, noteId } = placeArt(slate.nodes, drawing, { noteId: input.noteId, pageId: input.pageId, x: input.x, y: input.y, width: input.width })
  const result = await canvasEdit(principal, {
    shareId: input.shareId, plan, userMessage: `Drawing: ${drawing.title}`.slice(0, 200), expectedRevision: input.expectedRevision ?? slate.revision ?? 0,
  }, ctx)
  if (ctx.mode === 'save' && result.status === 201) await showAgent(principal, slate, result.body, ctx.deps)
  // kept once it is really on the slate; a full library never undoes the placing, it says so
  const kept = ctx.mode === 'save' && result.status === 201 ? await service(ctx.deps).keepDrawing(who, input.candidateId) : null
  return {
    status: result.status,
    body: {
      ok: true, mode: ctx.mode, shareId: result.body.shareId, revision: result.body.revision, message: result.body.message,
      noteId: noteId && (result.body.report?.created?.includes(noteId) || noteId === input.noteId) ? noteId : result.body.report?.created?.[0], report: result.body.report,
      ...landed(result.body, ctx.mode),
      ...(kept?.id && { drawingId: kept.id }), ...(kept?.problem && { notKept: kept.problem }),
    },
  }
}

export const shapesPlaceDrawing = defineAction({
  id: 'drawings.place',
  title: 'Put a drawing on a slate',
  description:
    'Put a drawing from drawings.create on a slate as a note of its own (it moves, resizes, connects and exports like any note), or in place of the drawing a note holds (noteId). Without x and y it goes beside what the slate holds. By an agent it is a live suggestion (202, outcome "suggested") for people on the slate to keep or discard, unless a person lets that agent edit directly.',
  toolset: 'drafting',
  heldTool: true,
  heldInputs: ['pageId'],
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/drawings', operationId: 'placeDrawing' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      candidateId: { type: 'string', minLength: 1, maxLength: 64 },
      noteId: { type: 'string', minLength: 1, maxLength: 128, description: 'The note whose drawing this replaces, where it stands.' },
      pageId: { type: 'string', minLength: 1, maxLength: 128, description: 'The page of a design it joins.' },
      x: { type: 'number' },
      y: { type: 'number' },
      width: { type: 'number', minimum: 40, maximum: 2000, description: 'The height follows the drawing.' },
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision you read; the current one when left out.' },
    },
    required: ['shareId', 'candidateId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      mode: { type: 'string' },
      shareId: { type: 'string' },
      revision: { type: 'integer' },
      message: { type: 'string' },
      noteId: { type: 'string' },
      report: { type: 'object' },
      ...landedOut,
      drawingId: { type: 'string', description: 'Its id in the person\'s drawings (drawings.list), to use again on any slate.' },
      notKept: { type: 'string', description: 'Why it was not kept in the person\'s drawings. It is on the slate all the same.' },
    },
    required: ['ok', 'shareId', 'message'],
  },
  load: loadSlate(true),
  tool: { name: 'place_drawing', title: 'Put a drawing on a slate', description: 'Put a drawing made with draw_picture on a slate as a note, or in place of the drawing a note already holds.' },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    await refuseWhilePaused(principal, ctx)
    const who = await shapePrincipal(principal, deps)
    const drawing = await service(deps).drawing(who, input.candidateId)
    const slate = await withItsOwn(principal, ctx.resource, deps)
    return placeForDesign(principal, { input, drawing, who, slate }, ctx)
  },
})

// ---- the person's drawings: the shape library's drawings (shape-library.mjs), used again on any slate -------------

const drawingId = { type: 'string', pattern: '^lib:[A-Za-z0-9_-]{1,64}$', description: 'A kept drawing, from drawings.list.' }
const keptOut = {
  type: 'object',
  properties: {
    id: { type: 'string' }, title: { type: 'string' }, describe: { type: 'string' }, art: { type: 'string', enum: [...ART_KINDS] },
    width: { type: 'number' }, height: { type: 'number' }, viewBox: { type: 'array', items: { type: 'number' } },
    visibility: { type: 'string', enum: ['private', 'team'] }, mine: { type: 'boolean' }, usedAt: { type: ['string', 'null'] },
    svg: { type: 'string' }, tokens: { type: 'object' }, fit: { type: 'string' }, parts: { type: 'array', items: { type: 'object' } },
  },
}
const plainKept = ({ usedAt, ...drawing }) => ({ ...drawing, usedAt: usedAt instanceof Date ? usedAt.toISOString() : usedAt ?? null })

export const drawingsList = defineAction({
  id: 'drawings.list',
  title: 'List your drawings',
  description: 'The drawings this person has put on slates before, and those their team shares, the last used first. q finds them by the words they were asked for with ("fox", "market at night"). drawings.place puts one on any slate by its id, free of charge and with no agent asked. svg: true answers the pictures too.',
  toolset: 'drafting',
  heldTool: true,
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/drawings', operationId: 'listDrawings' } },
  input: {
    type: 'object',
    properties: {
      q: { type: 'string', maxLength: 100, description: 'Words to find it by.' },
      limit: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
      svg: { type: 'boolean', default: false, description: 'Answer the pictures too.' },
      removed: { type: 'boolean', default: false, description: 'Those removed in the last 30 days instead, which drawings.update can restore.' },
    },
    additionalProperties: false,
  },
  output: { type: 'object', properties: { drawings: { type: 'array', items: keptOut } }, required: ['drawings'] },
  tool: { name: 'list_drawings', title: 'List your drawings', description: 'Find a drawing made before by its words, to use again on any slate with place_drawing.' },
  async handler(principal, input, { deps }) {
    const { drawings } = await service(deps).library.listDrawings(await shapePrincipal(principal, deps), { q: input.q, limit: input.limit, removed: Boolean(input.removed) })
    return { drawings: drawings.map(plainKept).map((one) => (input.svg ? one : (({ svg: _svg, parts: _parts, ...rest }) => rest)(one))) }
  },
})

export const drawingsUpdate = defineAction({
  id: 'drawings.update',
  title: 'Rename or share a drawing',
  description: 'Rename one of this person\'s drawings, or share it with their team (visibility team) or take it back (private). restore: true brings back one removed in the last 30 days. Slates that use it do not change.',
  toolset: 'drafting',
  heldTool: true,
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'PATCH', path: '/drawings/{id}', operationId: 'updateDrawing' } },
  changesNoSlate: true,
  modes: ['save'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: { id: drawingId, title: { type: 'string', minLength: 1, maxLength: 60 }, visibility: { type: 'string', enum: ['private', 'team'] }, restore: { type: 'boolean', description: 'Bring back a drawing that was removed in the last 30 days.' } },
    required: ['id'],
    additionalProperties: false,
  },
  output: keptOut,
  tool: { name: 'update_drawing', title: 'Rename or share a drawing', description: 'Rename a kept drawing, or share it with the team.' },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    const who = await shapePrincipal(principal, deps)
    // shared with the team: the one the token was made in
    if (input.visibility === 'team') namedTeamOf(principal, ctx, who.teamId, { here: true })
    const { svg: _svg, parts: _parts, ...kept } = plainKept(await service(deps).library.update(who, input.id.slice(4), { name: input.title, visibility: input.visibility, restore: input.restore }))
    return kept
  },
})

export const drawingsRemove = defineAction({
  id: 'drawings.remove',
  title: 'Remove one of your drawings',
  description: 'Take a drawing out of this person\'s drawings. Slates that use it keep it, and drawings.update with restore brings it back for 30 days.',
  toolset: 'drafting',
  heldTool: true,
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'DELETE', path: '/drawings/{id}', operationId: 'removeDrawing' } },
  destructive: true,
  modes: ['save'],
  idempotency: 'optional',
  input: { type: 'object', properties: { id: drawingId }, required: ['id'], additionalProperties: false },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, id: { type: 'string' }, title: { type: 'string' } }, required: ['ok', 'id'] },
  // Before it is held for the person's yes: a drawing that is not theirs is refused, not asked about.
  async precheck(principal, input, { deps }) {
    if (deps.shapes && typeof input.id === 'string') await deps.shapes.library.removable(await shapePrincipal(principal, deps), input.id.slice(4))
  },
  tool: { name: 'remove_drawing', title: 'Remove a drawing', description: 'Take a drawing out of the person\'s kept drawings. Slates that use it keep it.' },
  async handler(principal, input, { deps }) {
    const { id, title } = await service(deps).library.remove(await shapePrincipal(principal, deps), input.id.slice(4))
    return { ok: true, id, title }
  },
})

export const drawingsRecolor = defineAction({
  id: 'drawings.recolor',
  title: 'Give a design\'s drawings its colors',
  description: 'Paint the drawings of a design in the colors of its look, in one step that can be undone. pageId: the design that page belongs to; left out, every drawing on the slate that wears named colors. colors: other values by name ({ accent: "#0a7d6c" }) in place of the look\'s. Free: no agent is asked. By an agent it is a live suggestion (202, outcome "suggested") for people on the slate to keep or discard, unless a person lets that agent edit directly.',
  toolset: 'drafting',
  heldTool: true,
  kind: 'write',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/drawings/colors', operationId: 'recolorDrawings' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      pageId: { type: 'string', minLength: 1, maxLength: 128 },
      colors: { type: 'object', additionalProperties: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' } },
      expectedRevision: { type: 'integer', minimum: 0, description: 'The revision you read; the current one when left out.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, mode: { type: 'string' }, shareId: { type: 'string' }, revision: { type: 'integer' }, message: { type: 'string' }, changed: { type: 'integer' }, ...landedOut }, required: ['ok', 'shareId', 'message', 'changed'] },
  load: loadSlate(true),
  tool: { name: 'recolor_drawings', title: 'Give a design\'s drawings its colors', description: 'Paint a design\'s drawings in the colors its look has now.' },
  async handler(principal, input, ctx) {
    await refuseWhilePaused(principal, ctx)
    const slate = await withItsOwn(principal, ctx.resource, ctx.deps)
    if (input.pageId && !designAt(slate.nodes, { pageId: input.pageId })) throw problem(409, 'no_match', `No page on the slate has the id ${input.pageId}.`)
    const plan = recolorArt(slate.nodes, { pageId: input.pageId, colors: Object.entries(input.colors ?? {}).map(([name, hex]) => ({ name, hex })) })
    if (!plan) return { ok: true, mode: ctx.mode, shareId: input.shareId, revision: slate.revision ?? 0, message: 'The drawings have these colors already.', changed: 0 }
    const { status, body } = await canvasEdit(principal, { shareId: input.shareId, plan, userMessage: 'Recolor the drawings', expectedRevision: input.expectedRevision ?? slate.revision ?? 0 }, ctx)
    if (ctx.mode === 'save' && status === 201) await showAgent(principal, slate, body, ctx.deps)
    return { status, body: { ok: true, mode: ctx.mode, shareId: body.shareId, revision: body.revision, message: body.message, changed: plan.operations.length, ...landed(body, ctx.mode) } }
  },
})

export default [shapesGenerate, shapesList, shapesSearchIcons, shapesApply, shapesDraw, shapesPlaceDrawing, drawingsList, drawingsUpdate, drawingsRemove, drawingsRecolor]
