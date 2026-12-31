// Designs for an agent, a script or a program, the same ones people get on "What should we make?" and by the page's bar:
//   designs.starters   the finished designs, by what is asked for, with the words each needs, and the finished pages to look
//                      through with every part they have (server/design/ready/gallery.mjs)
//   designs.start      one of them on a new slate, or beside what a slate holds, in the words given. No agent, nothing counted
//   designs.resize     the same design in other sizes beside it, as people say them: "post", "18 x 24 in poster", "A3"
//   designs.check      what is wrong with a page before it is handed over, each with the notes it is about
//   designs.export     a page's file. Files are made where the fonts are, on an open slate, so this answers with the link
// An agent's design waits on a slate where people work until one of them keeps it: check and export look at the slate with that
// agent's own waiting changes in it, and say so (includesWaiting; a page nobody has kept yet has waiting: true).
// Everything else about a page (its size, its words, its colors, its order) is a note's own keys: slates.applyOperations.
// While the design studio is off none of these answer (studio-gate.mjs). Their typed tools wait (scripts/held-tools.mjs).
import * as design from 'slateboxjs/design'
import * as content from 'slateboxjs/design/content'
import { runDesignAction } from '../../imports/api/common/design/actions.mjs'
import { readPages } from '../../imports/api/common/design/pages.mjs'
import { oneSize } from '../../imports/api/common/design/sizes-said.mjs'
import { boxOf, SIZES } from '../../imports/api/common/design/sizes.mjs'
import { samplesLeft } from '../../imports/api/common/design/samples.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { designMeasure, designReach } from '../design/words-width.mjs'
import { trulyFound } from '../../imports/api/common/design/letters-clear.mjs'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { applyAll, createImportedSlate, placementOn, refuseOwnDrawing } from './slate-import-core.mjs'
import { canvasEdit, canvasEditRoute, refuseWhilePaused, showAgent } from './slate-operations.mjs'
import { publicAction, shownTo, withOwnGhosts } from '../agents/suggestions.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { WORDS_MAX } from '../../imports/api/common/words-limit.mjs'
import { includesWaitingOut, sharedInput, slateSeenBy } from './solids/shared.mjs'

const { checkPage, loadContent } = design

// the ready-made designs, fetched when one is asked for: none of them is read as the server starts
const picks = () => import('../../imports/api/common/make/starters.mjs')
const gallery = () => import('../design/ready/gallery.mjs')

export const DESIGNS_OFF = 'Designs are part of the design studio, which is not turned on on this server.'
export const KINDS_MADE = Object.freeze(['invitation', 'flyer', 'poster', 'menu', 'card', 'business-card', 'post', 'story'])
// These are made from the finished pages alone: no drawn starter is of their kind.
export const KINDS_READY = Object.freeze(['newsletter', 'cover', 'resume', 'certificate'])
// The words anybody uses for these, for describe({ q }).
const WORDS = 'poster flyer flier leaflet invitation invite wedding birthday card business card menu social post instagram story banner design canva graphic print page newsletter gazette bulletin cover resume cv certificate award diploma'
export const WAITS_WORDS = 'It is waiting on the slate for a person to keep it.'
export const WAITS_ALREADY = 'This design is on the slate already, waiting for a person to keep it. No second one was made.'
export const EXPORT_WORDS = 'Open the slate to download this page.'
export const KEEP_FIRST = 'Keep what waits on the slate first, then download this page there.'
const PRESS = 'Select the page, then Download on its bar.'
const WHOLE_SLATE = Object.freeze({
  method: 'exports.slate',
  message: 'exports.slate gives a PDF, PNG or SVG at an address that lasts 15 minutes. Its PDF, asked for without layout or paper, has one page for each page of the design, at its true size (with many other notes beside the design it shows the whole slate, and its warnings say which). A PNG or SVG shows the whole slate. All of them leave out photos, effects such as shadows, and what waits to be kept.',
})

const kindInput = { type: 'string', enum: [...KINDS_MADE, ...KINDS_READY], description: 'What is being made. cover is the cover of a presentation or a report.' }
const pageIdInput = { type: 'string', minLength: 1, maxLength: 200, description: 'A page\'s note id. Leave it out for every page.' }
const sizeOutput = { type: 'object', properties: { w: { type: 'number' }, h: { type: 'number' }, unit: { type: 'string', enum: ['px', 'in', 'mm'] }, width: { type: 'number', description: 'In slate units.' }, height: { type: 'number' } }, required: ['w', 'h', 'unit', 'width', 'height'] }

const pageSizeOutput = { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, w: { type: 'number' }, h: { type: 'number' }, unit: { type: 'string' } }, required: ['id', 'name', 'w', 'h', 'unit'] }

const said = ({ width, height, print }) => { const size = print ? { w: print.w, h: print.h, unit: print.unit } : { w: width, h: height, unit: 'px' }; return { ...size, ...boxOf(size) } }
// (a look made of the person's own words is drawn for a kind: its pages and parts come with it)
const partsOf = (starter, kind) => (starter.plain ? starter.partsOf(kind) : starter.parts ?? [])
const starterRow = (name, kind, starter) => ({
  starter: name, kind, title: starter.title,
  pages: (starter.plain ? starter.example(kind) : starter).pages.map(({ shape }) => ({ id: shape.id, name: shape.name, size: said(shape) })),
  parts: partsOf(starter, kind).map(({ id, is, needed }) => ({ id, is, needed })),
})
const PAGE_OF = { news: 'newsletter', event: 'flyer', invite: 'invitation', post: 'post', list: 'menu', cover: 'cover', card: 'card', business: 'business-card', resume: 'resume', certificate: 'certificate' }
const templateRow = ({ partsOf, sizeOf }, one, kind) => ({
  template: one.id, kind: kind ?? PAGE_OF[one.family], name: one.name, is: one.is, sizes: one.sizes.map((id) => { const { width, height, ...size } = sizeOf(id); return size }),
  ...(kind && { parts: partsOf(one.family) }),
})
/** Words given for a part as the part takes them, or null when they are blank: names are a list however they are written, everything else is one line of words or, for dishes, names and prices. */
function partGiven(id, given) {
  const lines = (Array.isArray(given) ? given : id === 'names' ? given.split(/\s*(?:&|,|\+|(?<!\p{L})and(?!\p{L}))\s*/iu) : id === 'dishes' ? given.split(/\s*[,;\n]\s*/) : [given]).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return null
  // a menu's dish is a name and a price; "Flatbread 9" says both
  if (id === 'dishes') return lines.map((dish) => { const [, name, price] = /^(.+?)\s+(\S*\d\S*)$/u.exec(dish) ?? [null, dish, '']; return { name, price } })
  return id === 'names' ? lines : lines.join('\n')
}

/** The pages on a slate, in their own order: [{ id, name, index }]. */
export const pagesOf = (slate) => (slate?.nodes ?? []).map((node) => node?.options).filter((o) => o?.page && o.id).map((o) => ({ id: o.id, name: o.pageName || 'Page', index: Number(o.pageIndex) || 0 })).sort((a, b) => a.index - b.index)
const pageAsked = (pages, id) => {
  if (!pages.length) throw problem(409, 'no_page', 'This slate has no page of a design yet. Start one with designs.start.')
  if (id === undefined) return pages
  const one = pages.find((page) => page.id === id)
  if (!one) throw problem(404, 'page_not_found', `No page has that id. The pages here: ${pages.map((page) => `${page.id} (${page.name})`).join(', ')}.`.slice(0, 400))
  return [one]
}
/**
 * The pages a caller asks about, on the slate as it sees it.
 * → { drawn, pages: [{ id, name, waiting? }], includesWaiting: how many of its own changes on these pages wait, or null }
 */
async function pagesSeen(principal, { pageId, saved }, ctx) {
  const seen = await slateSeenBy(principal, { saved }, ctx), drawn = slatePreview(seen.slate), there = pagesOf(drawn)
  const has = (pages) => (pageId === undefined ? pages.length > 0 : pages.some((page) => page.id === pageId))
  if (saved && !has(there) && has(pagesOf((await slateSeenBy(principal, {}, ctx)).slate)))
    throw problem(409, 'no_page', 'Your design here still waits for a person to keep it, so nothing of it is saved. Leave out saved to look at it as it waits.')
  const asked = pageAsked(there, pageId), ids = new Set(asked.map(({ id }) => id))
  const stored = new Map((ctx.resource.nodes ?? []).map(({ options }) => [options?.id, options])), now = new Map(drawn.nodes.map(({ options }) => [options?.id, options]))
  const onThese = seen.noteIds.filter((id) => [now.get(id), stored.get(id)].some((note) => note && (ids.has(note.id) || ids.has(note.pageId))))
  return {
    drawn,
    pages: asked.map(({ id, name }) => ({ id, name, ...(!stored.has(id) && { waiting: true }) })),
    includesWaiting: onThese.length ? { suggestions: onThese.length } : null,
  }
}
const waitingOut = { type: 'boolean', description: 'true: your own page, which waits for a person to keep it.' }
const savedInput = sharedInput.saved

export const designsStarters = defineAction({
  id: 'designs.starters',
  title: 'Find a design to start from',
  description:
    'Finished designs to start from: invitations, flyers, posters, menus, cards, business cards, posts and stories, each a set of real pages with editable notes. words (a sentence: "a wedding invitation for Wren and Otis, June 6") puts the ones made for that occasion first. parts are the words a design needs, by id; needed says it makes no sense without them. pages are its sizes. sizes lists every page size there is, for a page of your own (slates.applyOperations: a note with style.page { w, h, unit, name }, and its parts with style.design { page: "<the page\'s id>" }). templates are finished pages with a part for every word on them: newsletters, covers, flyers, invitations, posts, menus, cards, business cards, resumes. With kind, each says its parts by id; designs.start takes one as template, with the words by part. Changes nothing.',
  heldTool: true,
  words: `${WORDS} template templates starter ready made example gallery`,
  tool: { name: 'list_design_starters', title: 'Find a design to start from', description: 'Finished invitations, flyers, posters, menus, cards, posts and stories to start from, best match first.' },
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'GET', path: '/designs/starters', operationId: 'listDesignStarters' } },
  input: { type: 'object', properties: { kind: kindInput, words: { type: 'string', maxLength: 1200, description: 'What it is for, as somebody would say it.' } }, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      starters: { type: 'array', items: { type: 'object', properties: {
        starter: { type: 'string', description: 'What designs.start takes.' }, kind: { type: 'string' }, title: { type: 'string' },
        pages: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, size: sizeOutput }, required: ['id', 'name', 'size'] } },
        parts: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, is: { type: 'string', description: 'What it is, in words.' }, needed: { type: 'boolean' } }, required: ['id', 'is', 'needed'] } },
      }, required: ['starter', 'kind', 'title', 'pages', 'parts'] } },
      templates: { type: 'array', description: 'Finished pages, best match first.', items: { type: 'object', properties: {
        template: { type: 'string', description: 'What designs.start takes as template.' }, kind: { type: 'string' }, name: { type: 'string' }, is: { type: 'string', description: 'What it looks like.' },
        sizes: { type: 'array', items: pageSizeOutput, description: 'The sizes it is laid out for, its own first.' },
        parts: { type: 'array', description: 'The words on it by part, when kind was named. A list is named by its first place: stories.0.title, then stories.1.title.', items: { type: 'object', properties: { id: { type: 'string' }, is: { type: 'string' }, needed: { type: 'boolean' } }, required: ['id', 'is', 'needed'] } },
      }, required: ['template', 'kind', 'name', 'is', 'sizes'] } },
      sizes: { type: 'array', items: pageSizeOutput },
    },
    required: ['starters', 'templates', 'sizes'],
  },
  async handler(_principal, { kind, words = '' }) {
    const [{ loadStarter, startersFit }, ready] = await Promise.all([picks(), gallery()])
    const starters = [], known = kind === undefined || ready.FAMILY_OF[kind]
    for (const one of kind ? KINDS_MADE.filter((made) => made === kind) : KINDS_MADE) for (const name of startersFit(one, words).names) starters.push(starterRow(name, one, await loadStarter(name)))
    return { starters, templates: known ? ready.galleryRows({ kind, words }).map((one) => templateRow(ready, one, kind)) : [], sizes: SIZES.map(({ id, name, w, h, unit }) => ({ id, name, w, h, unit })) }
  },
})

// words given by their part, over what the sentence says; a list is two names, or a menu's dishes
const partsInput = { type: 'object', description: 'The words by part id (designs.starters lists a design\'s parts), used before anything read from words: { "day": "Saturday, June 6", "names": ["Wren", "Otis"] }.', additionalProperties: { oneOf: [{ type: 'string', maxLength: 400 }, { type: 'array', maxItems: 24, items: { type: 'string', maxLength: 200 } }] } }

async function wordsOn(input) {
  const { loadStarter, pagedPlans, starterNames, startersFit, toldOf, wordStarter } = await picks()
  const known = starterNames(input.kind)
  if (input.starter !== undefined && !known.includes(input.starter)) throw problem(400, 'invalid_request', `No ${input.kind} design has that name. There are: ${known.join(', ')}.`, { details: { field: 'starter' } })
  const words = String(input.words ?? '')
  const fit = startersFit(input.kind, words)
  const starter = await loadStarter(input.starter ?? fit.names[0])
  const own = {}, parts = partsOf(starter, input.kind)
  for (const [id, given] of Object.entries(input.parts ?? {})) {
    if (!parts.some((part) => part.id === id)) throw problem(400, 'invalid_request', `This design has no part called ${id}. It has: ${parts.map((part) => part.id).join(', ') || 'none; change its words with slates.applyOperations'}.`.slice(0, 400), { details: { field: 'parts' } })
    const put = partGiven(id, given)
    if (put) own[id] = put
  }
  const one = wordStarter(starter, input.kind, { ...fit.said, parts: { ...fit.said.parts, ...own } })
  return { name: input.starter ?? fit.names[0], title: starter.title, one, missing: one.missing, left: one.left, ours: one.added.filter((words) => /\p{L}{3}/u.test(words)), message: toldOf(one), called: one.called, pagedPlans }
}

/** One of the finished pages with the words they gave: by part, in a sentence, or none yet, when every part says what goes there. */
async function wordsOnPage(input, now, logo = null) {
  const { FAMILY_OF, contentFrom, galleryRows, isTemplate, pageOf, partsOf: ownParts, sizeOf, templateOf, toldOf: saidOn, tooLong } = await gallery()
  const field = (name, message) => problem(400, 'invalid_request', message.slice(0, 400), { details: { field: name } })
  if (input.starter !== undefined) throw field('starter', input.template === undefined ? `A ${input.kind} is made from a template: designs.starters lists them.` : 'Name a starter or a template, not both.')
  const own = galleryRows({ kind: input.kind, words: input.words ?? '' }), id = input.template ?? own[0]?.id
  if (!FAMILY_OF[input.kind] || !isTemplate(id) || !own.some((one) => one.id === id)) throw field('template', `No ${input.kind} template has that name. There are: ${FAMILY_OF[input.kind] ? own.map((one) => one.id).join(', ') : 'none'}.`)
  const facts = templateOf(id)
  if (input.size !== undefined && !facts.sizes.includes(input.size)) throw field('size', `${facts.name} is laid out for: ${facts.sizes.map((size) => `${size} (${sizeOf(size).name})`).join(', ')}.`)
  const { content, unknown, half } = contentFrom(facts.family, input.parts)
  if (unknown.length) throw field('parts', `This page has no part called ${unknown.join(', ')}. It has: ${ownParts(facts.family).map((part) => part.id).join(', ')}.`)
  const long = tooLong(facts.family, input.parts)
  if (long.length) throw field('parts', `Too long for their places: ${long.map(({ part, has, most }) => `${part} has ${has} letters and takes ${most}`).join('; ')}.`)
  const made = await pageOf({ template: id, words: input.words ?? '', content, size: input.size, kind: input.kind, now: new Date(now()), logo })
  const left = [...half.map((part) => String(input.parts[part] ?? part)), ...made.left]
  return {
    name: id, title: facts.name, made, missing: made.samples, left, ours: [], message: saidOn({ ...made, left }),
    called: made.example ? facts.name : textOf(made) || facts.name,
  }
}
const textOf = ({ record: { content } }) => [content.name, content.title, content.host, content.front, content.who].map((one) => (typeof one === 'string' ? one : null)).find(Boolean)?.slice(0, 80)

export const designsStart = defineAction({
  id: 'designs.start',
  title: 'Start a design',
  description:
    'Start a design from a finished one: an invitation, flyer, poster, menu, card, business card, post, story, newsletter, cover or resume, as real pages of editable notes. template takes a page from designs.starters with your words by part (a newsletter, a cover and a resume are always made from one); with no words at all it opens with samples, each saying what goes there. Say what goes on it in words ("Wren and Otis, Saturday June 6, 3 pm, in the orchard"), or by part in parts. What was not said is left off and named in missing; ours names words of Slatebox\'s own that stayed. What it had no room for is named in left: put it on with slates.applyOperations. Without starter, the best match for the words. Without shareId, a new private slate; with it, the pages go beside what the slate holds, one save like slates.applyOperations, and an agent\'s are a live suggestion (202) for people on the slate to keep, unless a person lets it edit; the same start again while it waits answers with the one that waits. No agent runs and nothing is counted. For a design of your own, add a note with style.page and its parts with style.design (designs.starters says how); check it with designs.check.',
  heldTool: true,
  words: `${WORDS} make create new start template resize linkedin`,
  tool: { name: 'start_design', title: 'Start a design', description: 'Start an invitation, flyer, poster, menu, card, post, story or newsletter from a finished design, in your words, on a new slate or beside what a slate holds.' },
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  // (a guest, from their page only, puts one on a slate they may edit; a new slate is refused them below)
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/designs', operationId: 'startDesign' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      kind: kindInput,
      starter: { type: 'string', minLength: 1, maxLength: 60, pattern: '^[a-z0-9-]+$', description: 'A design from designs.starters.' },
      template: { type: 'string', minLength: 1, maxLength: 60, pattern: '^[a-z]+/[a-z0-9-]+$', description: 'A finished page from designs.starters (templates), in place of a starter: "news/hillside".' },
      size: { type: 'string', maxLength: 20, pattern: '^[a-z0-9-]+$', description: 'With a template: one of its sizes, by id. Its first when left out.' },
      words: { type: 'string', maxLength: WORDS_MAX, description: 'Everything that goes on it, as somebody would say it: who, the day, the time, the place, how to reply.' },
      parts: partsInput,
      pages: { type: 'string', enum: ['asked', 'all'], description: 'asked (what kind names, the default on a slate that holds notes) or all of the design\'s sizes (the default on a new slate).' },
      shareId: shareIdInput,
      projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Make the new slate in this project or folder (you need to be an editor of it).' },
    },
    required: ['kind'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' }, mode: { type: 'string' },
      shareId: { oneOf: [{ type: 'string' }, { type: 'null' }] }, url: { oneOf: [{ type: 'string', format: 'uri' }, { type: 'null' }] }, revision: { type: 'integer' },
      starter: { type: 'string', description: 'The starter or the template it was made from.' }, title: { type: 'string' },
      pages: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'The page\'s note id.' }, name: { type: 'string' } }, required: ['id', 'name'] } },
      missing: { type: 'array', items: { type: 'string' }, description: 'What was not said and is not on it, in words.' },
      left: { type: 'array', items: { type: 'string' }, description: 'Words that were given and are not on it.' },
      ours: { type: 'array', items: { type: 'string' }, description: 'Words of Slatebox\'s own that stayed.' },
      message: { type: 'string', description: 'What to tell the person.' },
      outcome: { type: 'string', enum: ['saved', 'suggested'] },
      suggestion: { type: 'object' },
      operations: { type: 'array', items: { type: 'object' }, description: 'mode "preview": the operations that would be made.' },
    },
    required: ['ok', 'shareId', 'url', 'starter', 'title', 'pages', 'missing', 'ours', 'message'],
  },
  load: (principal, input, ctx) => (input.shareId === undefined ? null : loadSlateForCaller(true)(principal, input, ctx)),
  async handler(principal, input, ctx) {
    const { deps, mode, now, resource: slate } = ctx
    await refuseWhilePaused(principal, ctx)
    if (slate && input.projectId !== undefined) throw problem(400, 'invalid_request', 'projectId is for a new slate: leave out shareId, or move the slate with projects.moveSlate.')
    const user = slate ? null : await deps.loadUser(principal.userId)
    if (!slate && (!user || user.isAnonymous)) throw problem(403, 'registration_required', 'Create an account to do this.')
    const isFinished = input.template !== undefined || KINDS_READY.includes(input.kind)
    if (input.size !== undefined && !isFinished) throw problem(400, 'invalid_request', 'size goes with a template; a starter has its own sizes (pages).', { details: { field: 'size' } })
    const [design] = await Promise.all([isFinished ? wordsOnPage(input, now, principal.kind === 'person' && slate && mode === 'save' && deps.teamLogo ? (how) => deps.teamLogo({ userId: principal.userId, slateId: slate._id, teamId: (principal.tokenId ? principal.teamId : ctx.teamId) ?? null, plate: how?.plate === true }) : null) : wordsOn(input), loadContent()]), { name, title } = design
    if (slate) refuseOwnDrawing(slate, 'a design')
    const asked = (input.pages ?? (slate ? 'asked' : 'all')) === 'asked'
    const route = slate ? await canvasEditRoute(principal, ctx) : null
    const waiting = slate && deps.suggestions ? await deps.suggestions.list(slate._id) : []
    const request = JSON.stringify([input.kind, name, input.words ?? '', Object.entries(input.parts ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)), asked, ...(input.size ? [input.size] : [])])
    const same = route?.kind === 'suggest' ? waiting.find((action) => action.agentId === route.who.agentId && action.asked === request && action.items.every((item) => item.state === 'pending')) : null
    const place = slate ? placeBeside(slate, waiting, principal) : null
    const { plans, record = null, open = null } = design.made ? (await gallery()).putOn(design.made, { ...(place?.origin ?? { x: 10000, y: 10000 }), id: `${prefixFor(place?.existingIds ?? [], name.split('/')[1])}page` }) : startPlans(design, asked, place)
    if (slate && plans.length > 1) throw problem(400, 'too_many_notes', 'All of this design\'s sizes are more than one save holds. Use pages "asked", or leave out shareId for a slate of their own.')
    const operations = plans.flatMap((plan) => plan.operations)
    const answer = {
      ok: true, mode, starter: name, title,
      pages: operations.filter((op) => op.style?.page).map((op) => ({ id: op.ids[0], name: op.style.page.name })),
      missing: design.missing, left: design.left, ours: design.ours, message: design.message,
    }
    // what the page was made of, so that it can be laid out again when they change it by talking (server/design/ready/records.mjs)
    const remember = (boardId) => (record && boardId && deps.designPages ? deps.designPages.save({ boardId, userId: principal.userId, pageId: open, record }).catch(() => {}) : null)
    const url = (shareId) => new URL(`/canvas/${shareId}`, deps.appOrigin()).href
    if (same) {
      const pages = same.items.map((item) => item.node?.options).filter((o) => o?.page).map((o) => ({ id: o.id, name: o.pageName || 'Page' }))
      return { status: 202, body: { ...answer, pages, message: `${WAITS_ALREADY} ${answer.message}`, shareId: slate.shareId, url: url(slate.shareId), revision: slate.revision ?? 0, outcome: 'suggested', suggestion: publicAction(same) } }
    }
    if (!slate) {
      const { slate: content } = applyAll(deps, { options: { name: title, description: '' }, nodes: [] }, plans, `Start ${title}`, { ownPage: Boolean(design.made) })
      if (mode === 'preview') return { status: 200, body: { ...answer, shareId: null, url: null, revision: 0, operations } }
      let boardId = null
      const content2 = { ...content, options: { ...content.options, name: design.called, openOn: answer.pages[0].id } }
      const made = await createImportedSlate(principal, user, content2, { deps, now, projectId: input.projectId, source: 'design', onRow: ({ _id }) => { boardId = _id } })
      await remember(boardId)
      return { status: 201, body: { ...answer, ...made, outcome: 'saved' } }
    }
    const result = await canvasEdit(principal, { shareId: input.shareId, plan: { message: `Added ${title}.`, operations }, userMessage: `Start ${title}`, expectedRevision: slate.revision ?? 0, asked: request }, { ...ctx, ownPage: Boolean(design.made) }, route)
    const { body } = result
    if (mode !== 'preview') await remember(slate._id)
    if (mode !== 'preview' && principal.kind === 'agent' && result.status === 201) await showAgent(principal, slate, body, deps)
    return {
      status: result.status,
      body: { ...answer, ...(body.outcome === 'suggested' && { message: `${WAITS_WORDS} ${answer.message}` }), shareId: body.shareId, url: url(body.shareId), revision: body.revision, ...(mode === 'preview' ? { operations } : { outcome: body.outcome || 'saved' }), ...(body.suggestion && { suggestion: body.suggestion }) },
    }
  },
})
function startPlans({ name, one, pagedPlans }, asked, place) {
  const wanted = asked ? { ...one.starter, pages: one.starter.pages.filter(({ shape }) => shape.id === one.page) } : one.starter
  return { plans: pagedPlans(wanted, { first: one.page, ...(place && { at: place.origin, prefix: prefixFor(place.existingIds, name) }) }).plans }
}
// Beside what the slate holds and what waits on it to be kept: a design a person keeps later finds its ids and its place free.
// (an id somebody else's private suggestion has is taken too, and where that one lies is not said)
const placeBeside = (slate, waiting, principal) => ({
  ...placementOn(withOwnGhosts(slate, shownTo(waiting, principal.userId))),
  existingIds: placementOn(withOwnGhosts(slate, waiting)).existingIds,
})
const prefixFor = (taken, name) => {
  for (let n = 1; ; n += 1) {
    const prefix = `${name.replace(/-/g, '_')}${n > 1 ? `_${n}` : ''}_`
    if (!taken.some((id) => id.startsWith(prefix))) return prefix
  }
}

const issueOutput = {
  type: 'object',
  properties: {
    code: { type: 'string', enum: ['overlap', 'words_too_long', 'contrast', 'past_safe', 'empty_slot', 'not_sharp', 'cut_off'] },
    level: { type: 'string', enum: ['stop', 'warn'], description: 'stop: do not hand it to a printer like this. warn: worth a look.' },
    noteIds: { type: 'array', items: { type: 'string' } },
    message: { type: 'string' },
    fix: { type: 'object', properties: { label: { type: 'string' }, operations: { type: 'array', items: { type: 'object' }, description: 'A ready change, for slates.applyOperations, when there is one; empty when the change is yours to choose (label says what would help).' } }, required: ['label', 'operations'] },
    measured: { type: 'object', properties: { value: { type: 'number' }, least: { type: 'number' }, unit: { type: 'string' } } },
  },
  required: ['code', 'level', 'noteIds', 'message'],
}

export const designsCheck = defineAction({
  id: 'designs.check',
  title: 'Check a design',
  description:
    'What is wrong with a page before it is printed or posted, in plain words: words too long for their place, too close in color to what is behind them, over another part, past the margin or cut by the edge, a place still empty, a picture too small for its size. Each problem has the notes it is about and what was measured; you make the change (slates.applyOperations), and where fix is there its label says what would help. unchecked names what could not be looked at and why: tell the person, never call those fine. Checks every page, or the one pageId names, with your own suggestions that still wait (includesWaiting), so check a design before you hand it over. Changes nothing.',
  heldTool: true,
  words: `design poster flyer page print ready proof contrast readable too small spelling margin bleed cut off dpi resolution quality problems`,
  tool: { name: 'check_design', title: 'Check a design', description: 'What is wrong with a page of a design before it is printed or posted, and which parts each problem is about.' },
  toolset: 'slates',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'GET', path: '/slates/{shareId}/design-check', operationId: 'checkDesign' } },
  input: { type: 'object', properties: { shareId: shareIdInput, pageId: pageIdInput, saved: savedInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' }, revision: { type: 'integer' }, ok: { type: 'boolean', description: 'No page has a problem that should stop it.' },
      pages: { type: 'array', items: { type: 'object', properties: {
        pageId: { type: 'string' }, name: { type: 'string' }, waiting: waitingOut, ok: { type: 'boolean' }, size: sizeOutput,
        issues: { type: 'array', items: issueOutput },
        unchecked: { type: 'array', items: { type: 'object', properties: { noteId: { type: 'string' }, what: { type: 'string', enum: ['words', 'contrast', 'picture'] }, why: { type: 'string' } }, required: ['noteId', 'what', 'why'] } },
      }, required: ['pageId', 'name', 'ok', 'size', 'issues', 'unchecked'] } },
      includesWaiting: includesWaitingOut,
    },
    required: ['shareId', 'ok', 'pages', 'includesWaiting'],
  },
  load: loadSlateForCaller(false),
  async handler(principal, input, ctx) {
    const { resource: slate } = ctx, { drawn, pages: asked, includesWaiting } = await pagesSeen(principal, input, ctx)
    const by = new Map(drawn.nodes.map(({ options }) => [options.id, options]))
    const pages = asked.map(({ id, ...page }) => {
      const { ok, size, issues, unchecked } = checkPage(drawn, id, { measure: designMeasure }), samples = samplesLeft(drawn.nodes.map((node) => node.options).filter((o) => o?.pageId === id))
      return { pageId: id, ...page, ok: ok && !samples, size, issues: [...(samples ? [samples] : []), ...trulyFound(issues, by, { design, content, measure: designMeasure, reach: designReach })], unchecked }
    })
    return { shareId: slate.shareId, revision: slate.revision ?? 0, ok: pages.every((page) => page.ok), pages, includesWaiting }
  },
})

export const designsExport = defineAction({
  id: 'designs.export',
  title: 'Download a design',
  description:
    'A page of a design as a file at its exact size. The file is made on an open slate, where its fonts are drawn, so this answers with the link to open and what to press there (Download, on the page\'s bar: PNG, JPEG or PDF): give the person both. file is null until this server draws a page exactly as the screen does. A page of yours that is still a suggestion is downloaded once it is saved. exports.slate gives a file you can fetch yourself: a PDF with one page for each page of the design, at its true size (send no layout or paper), or a PNG or SVG of the whole slate, without photos, effects such as shadows, and what waits (wholeSlate says so).',
  heldTool: true,
  words: `design poster flyer post page png jpeg jpg exact size`,
  tool: { name: 'export_design', title: 'Download a design', description: 'The link where a page of a design is downloaded at its exact size, as a PNG, JPEG or PDF.' },
  toolset: 'exports',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'GET', path: '/slates/{shareId}/design-file', operationId: 'exportDesign' } },
  input: { type: 'object', properties: { shareId: shareIdInput, pageId: pageIdInput, saved: savedInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' }, file: { type: 'null' }, message: { type: 'string' }, press: { type: 'string' }, url: { type: 'string', format: 'uri' },
      pages: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, waiting: waitingOut }, required: ['id', 'name'] } },
      wholeSlate: { type: 'object', description: 'The way to a file you can fetch yourself now, and what it leaves out.', properties: { method: { type: 'string' }, message: { type: 'string' } }, required: ['method', 'message'] },
      includesWaiting: includesWaitingOut,
    },
    required: ['shareId', 'file', 'message', 'press', 'url', 'pages', 'wholeSlate', 'includesWaiting'],
  },
  load: loadSlateForCaller(false),
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx, { pages, includesWaiting } = await pagesSeen(principal, input, ctx)
    return {
      shareId: slate.shareId, file: null, message: includesWaiting ? KEEP_FIRST : EXPORT_WORDS, press: includesWaiting ? `Press Keep. ${PRESS}` : PRESS,
      url: new URL(`/canvas/${slate.shareId}`, deps.appOrigin()).href, pages, wholeSlate: { ...WHOLE_SLATE }, includesWaiting,
    }
  },
})

// what one save holds (plan-grammar.mjs)
const MOST_OPERATIONS = 50
export const designsResize = defineAction({
  id: 'designs.resize',
  title: 'Make a design in other sizes',
  description:
    'The same design in other sizes, each laid out again for its shape with its words, beside the page it was made from (every line stays: a size too small to print them all is not made, and message says which line had no room): what "make a post, a story and an 18 x 24 poster of this too" does in Ask Slatebox. Never draw another size yourself. sizes are said as people say them: "post", "story", "reel cover", "square", "LinkedIn post", "poster", "18 x 24 in", "A3", "business card", "1080 x 1350 px"; "18 x 24 in poster" gives the page its name. A size that is there already is not made twice (there names it). One save like slates.applyOperations; what one save had no room for is named in left: ask again for those. mode "preview" saves nothing.',
  heldTool: true,
  words: 'resize size sizes format formats post story reel poster banner business card a3 a4 instagram linkedin facebook also same design social usual',
  tool: { name: 'resize_design', title: 'Make a design in other sizes', description: 'The same design in other sizes beside it: a post, a story, a poster, A3, a business card, each laid out for its shape.' },
  toolset: 'slates',
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'POST', path: '/slates/{shareId}/design-sizes', operationId: 'resizeDesign' } },
  modes: ['save', 'preview'],
  idempotency: 'optional',
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      sizes: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'string', minLength: 2, maxLength: 60 }, description: 'The sizes, as somebody says them: ["post", "story", "18 x 24 in poster"].' },
      pageId: { type: 'string', minLength: 1, maxLength: 200, description: 'The page to make them from, by its note id. Leave it out when the slate holds one design.' },
    },
    required: ['shareId', 'sizes'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' }, mode: { type: 'string' }, shareId: { type: 'string' }, url: { type: 'string', format: 'uri' }, revision: { type: 'integer' },
      pages: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'The new page\'s note id.' }, name: { type: 'string' }, size: sizeOutput }, required: ['id', 'name', 'size'] } },
      there: { type: 'array', items: { type: 'string' }, description: 'Sizes the design has already, so they were not made.' },
      left: { type: 'array', items: { type: 'string' }, description: 'Sizes this save had no room for: ask again for these.' },
      message: { type: 'string', description: 'What to tell the person.' },
      outcome: { type: 'string', enum: ['saved', 'suggested'] },
      suggestion: { type: 'object' },
      operations: { type: 'array', items: { type: 'object' }, description: 'mode "preview": the operations that would be made.' },
    },
    required: ['ok', 'shareId', 'url', 'pages', 'there', 'left', 'message'],
  },
  load: loadSlateForCaller(true),
  async handler(principal, input, ctx) {
    const { deps, mode, resource: slate } = ctx
    await refuseWhilePaused(principal, ctx)
    const pages = readPages(slate.nodes)
    if (input.pageId !== undefined && !pages.some(({ id }) => id === input.pageId) && (await pagesSeen(principal, { pageId: input.pageId }, ctx)).pages[0]?.waiting) throw problem(409, 'no_page', 'This page still waits for a person to keep it. Its other sizes are made once it is kept.')
    pageAsked(pagesOf(slate), input.pageId)
    const page = pages.find(({ id }) => id === input.pageId) ?? pages[0]
    if (input.pageId === undefined && pages.some((one) => one.id !== page.id && !(page.set && one.set === page.set))) throw problem(400, 'invalid_request', `This slate holds more than one design: name the page in pageId. The pages here: ${pages.map(({ id, name }) => `${id} (${name})`).join(', ')}.`.slice(0, 400), { details: { field: 'pageId' } })
    const sizes = input.sizes.map((said) => oneSize(said, page)), unread = input.sizes.filter((_, i) => !sizes[i])
    if (unread.length) throw problem(400, 'invalid_request', `No size is called ${unread.map((said) => `"${said}"`).join(' or ')}. Say it in numbers ("5 x 7 in"), or by a name: ${SIZES.map(({ name }) => name.toLowerCase()).join(', ')}.`.slice(0, 600), { details: { field: 'sizes' } })
    const make = (some) => runDesignAction('sizes', { sizes: some, once: true }, { slate: { nodes: slate.nodes }, pages, target: { ids: [page.id], page: page.id } })
    const tried = new Map(sizes.map((one) => [one, make([one])])), small = sizes.filter((one) => tried.get(one)?.small), has = (one) => !tried.get(one)?.pages?.length && !small.includes(one), wanted = sizes.filter((one) => !has(one) && !small.includes(one)), there = [...new Set(sizes.filter(has).map(({ as }) => as))], no = [...new Set(small.map((one) => tried.get(one).say))].join(' '), url = new URL(`/canvas/${slate.shareId}`, deps.appOrigin()).href
    if (!wanted.length) return { status: 200, body: { ok: true, mode, shareId: slate.shareId, url, revision: slate.revision ?? 0, pages: [], there, left: [], message: no || 'The design has those sizes already, so nothing was made.' } }
    // (as many as one save holds, in the order they were said)
    let count = wanted.length, out = make(wanted)
    while (count > 1 && out.ops.length > MOST_OPERATIONS) { count -= 1; out = make(wanted.slice(0, count)) }
    if (out.ops.length > MOST_OPERATIONS) throw problem(400, 'too_many_notes', 'This page has more on it than one save holds. Open the slate and say it to Ask Slatebox there.')
    const made = out.ops.filter((op) => op.kind === 'update_nodes' && op.changes?.page?.w && out.pages.includes(op.target.ids[0])).map((op) => ({ id: op.target.ids[0], name: op.changes.page.name, size: said({ print: op.changes.page }) }))
    const result = await canvasEdit(principal, { shareId: slate.shareId, plan: { message: 'Made the design in other sizes', operations: out.ops }, userMessage: `Also as ${input.sizes.join(', ')}`.slice(0, 400), expectedRevision: slate.revision ?? 0 }, ctx)
    const { body } = result
    if (mode !== 'preview' && principal.kind === 'agent' && result.status === 201) await showAgent(principal, slate, body, deps)
    return { status: result.status, body: { ok: true, mode, shareId: body.shareId, url, revision: body.revision, pages: made, there, left: wanted.slice(count).map(({ as }) => as), message: `${body.outcome === 'suggested' ? `${WAITS_WORDS} ` : ''}${out.say}${no ? ` ${no}` : ''}`, ...(mode === 'preview' ? { operations: out.ops } : { outcome: body.outcome || 'saved' }), ...(body.suggestion && { suggestion: body.suggestion }) } }
  },
})

export const designActions = [designsStarters, designsStart, designsResize, designsCheck, designsExport]
