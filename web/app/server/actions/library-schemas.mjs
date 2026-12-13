// The shapes the library.* actions share (server/library/core.mjs does the work).
import { INTEGRATION_AUTH, INTEGRATION_CATEGORIES, INTEGRATION_LIMITS, LIBRARY_AUDIENCES, LIBRARY_CATEGORIES, LIBRARY_FORMATS, LIBRARY_KINDS, LIBRARY_LIMITS, LIBRARY_STATUSES } from '../../imports/api/common/library-model.mjs'
import { problem } from './errors.mjs'

export const itemRef = { type: 'string', minLength: 1, maxLength: 120, pattern: '^[A-Za-z0-9_-]+$', description: 'The item: its id or its slug (library.list items[].id or .slug).' }
export const kindInput = { type: 'string', enum: [...LIBRARY_KINDS] }
// What library.list and library.submit still take from callers made before infographics were slates: kind infographic,
// read as the slates in the infographic format (list) or the slate to publish (submit).
export const kindOrInfographicInput = { type: 'string', enum: [...LIBRARY_KINDS, 'infographic'], description: `${LIBRARY_KINDS.join(', ')}; infographic is read as a slate in the infographic format.` }
/** How a slate item is shown and found (an infographic is a slate in the infographic format). */
export const formatInput = { type: 'string', enum: [...LIBRARY_FORMATS], description: 'infographic: a slate made as an infographic (every number with its source). A display and search hint only.' }
export const categoryInput = { type: 'string', enum: [...LIBRARY_CATEGORIES, ...INTEGRATION_CATEGORIES], description: `One of the categories ${LIBRARY_CATEGORIES.join(', ')}. An integration takes ${INTEGRATION_CATEGORIES.slice(0, -1).join(', ')} or ${INTEGRATION_CATEGORIES.at(-1)}.` }
// A suggested integration (kind integration): the person's connected MCP server, and what they say about it.
export const integrationInputs = {
  integrationId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'kind integration: the connected integration to submit (integrations.list).' },
  homepage: { type: 'string', maxLength: INTEGRATION_LIMITS.homepage, description: 'kind integration: its homepage or docs (https).' },
  auth: { type: 'string', enum: [...INTEGRATION_AUTH], description: 'kind integration: how it signs people in: none, oauth or key.' },
  consent: { type: 'boolean', description: 'kind integration: the person agrees its address, name and description become public if approved.' },
}
export const audienceInput = { type: 'string', enum: [...LIBRARY_AUDIENCES], description: 'Who sees it: private (only you), team (your team, at once, no review), or public (sent for review; everyone once approved).' }
// A recipe built from words or one of yours (kind recipe): its spec, or the recipe in your project it is saved from.
export const recipeInputs = {
  instanceId: { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_:.-]+$', description: 'kind recipe: one of your recipes (recipes.list instanceId) to save; nothing personal of it is kept.' },
  spec: { type: 'object', maxProperties: 14, description: 'kind recipe: a spec (recipes.draft) to save instead.' },
}
export const versionInput = { type: 'integer', minimum: 1, description: 'A version number (item.publishedVersion by default).' }
export const cursorInput = { type: 'string', maxLength: 12, pattern: '^[0-9]+$', description: 'The next value the previous page gave.' }
export const messageInput = { type: 'string', minLength: 1, maxLength: LIBRARY_LIMITS.message }
export const metaInputs = {
  title: { type: 'string', minLength: 1, maxLength: LIBRARY_LIMITS.title, description: 'Plain text, up to 80 characters.' },
  summary: { type: 'string', minLength: 1, maxLength: LIBRARY_LIMITS.summary, description: 'One line, up to 160 characters.' },
  description: { type: 'string', maxLength: LIBRARY_LIMITS.description, description: 'Plain text, up to 2,000 characters.' },
  category: categoryInput,
  synonyms: { type: 'array', maxItems: LIBRARY_LIMITS.synonyms, items: { type: 'string', minLength: 1, maxLength: LIBRARY_LIMITS.synonym }, description: 'Smart components only: words people might search for.' },
}

// A presentation or infographic published at once (owner 2026-12-06, as public courses are): where it stands.
export const listingShape = {
  type: 'object',
  description: 'A presentation or infographic published at once: visibility public (in the library under New) or unlisted (link only); catalog listed, in_review (link only until a reviewer lists it) or link_only; whether it is indexable and a staff pick. Its author and reviewers also read notes: what kept it in review.',
  properties: {
    visibility: { type: 'string', enum: ['public', 'unlisted'] }, catalog: { type: 'string', enum: ['listed', 'in_review', 'link_only'] },
    indexable: { type: 'boolean' }, staffPick: { type: 'boolean' }, notes: { type: 'array', items: { type: 'string' } },
  },
}
const counts = { type: 'object', properties: { copies: { type: 'integer' }, adds: { type: 'integer' }, branches: { type: 'integer' } } }
export const itemSummary = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: 'string' }, kind: kindInput, format: formatInput, origin: { type: 'string', enum: ['builtin', 'user', 'imported'] },
    title: { type: 'string' }, summary: { type: 'string' }, category: categoryInput, authorName: { type: 'string' },
    publishedAt: { type: 'string' }, counts, provenance: { type: 'object', description: 'branchedFrom or forkedFrom: { itemId, version, title }; upstream (origin imported): { origin, itemId, version, digest, author, license, url, title, importedAt }, where a library package brought it from; madeFor: { kind: "for-you", ideaId } for a component Slatebox built for its author from an idea in For you, or { kind: "tile", tileId } for one built from their tile on the start page.' },
    url: { type: 'string' },
    quickRunUrl: { type: 'string', description: 'A course with a quick run, in a list of courses (kind course), a search, or one item read: "Quick run, about 10 minutes" (/library/<slug>/play?run=quick), the link to hand the person first. Absent otherwise.' },
    preview: { type: 'object', properties: { kind: kindInput, boardKind: { type: 'string' }, notes: { type: 'integer' }, trigger: { type: ['string', 'null'] }, repeat: { type: ['string', 'null'], description: 'A recipe: when it runs again, in words ("On every push", "Every Monday at 7:30"), from its spec.' }, integrations: { type: 'array', items: { type: 'string' } }, lines: { type: 'array', items: { type: 'string' } }, presentation: { type: 'boolean', description: 'A slate or infographic published with its presentation (its card says "Has a presentation" and offers Play).' }, steps: { type: 'integer', description: 'How many steps its presentation plays.' } } },
    audience: audienceInput,
    indexed: { type: 'boolean', description: 'Whether search engines and agents may index it: Slatebox\'s own items and the ones a reviewer approved; a public course, presentation or infographic published at once only after an administrator indexes or staff-picks it (or, for a course, learners rate it well). A page or list that shows the others marks them noindex, nofollow.' },
    listing: listingShape,
  },
  required: ['id', 'slug', 'kind', 'origin', 'title', 'summary', 'authorName', 'counts', 'url'],
}
export const itemDetail = {
  type: 'object',
  properties: {
    ...itemSummary.properties,
    description: { type: 'string' }, synonyms: { type: 'array', items: { type: 'string' } }, license: { type: 'string' },
    attribution: { type: 'object', description: 'An item brought in from a library package: its author and where it came from before ({ author, chain: [{ origin, itemId, version, author, license, title }], credits }).' },
    categoryLocked: { type: 'boolean' }, versionCount: { type: 'integer' }, publishedVersion: { type: 'integer' }, publishedCount: { type: 'integer', description: 'How many times it has been published, when more than once (absent: once).' },
    status: { type: 'string', enum: [...LIBRARY_STATUSES], description: 'Its author and reviewers only.' },
    reviewStatus: { type: 'string', description: 'The state of the version waiting for review (its author and reviewers only).' },
    pendingVersion: { type: 'integer' }, pendingMeta: { type: 'object', description: 'An update to a published item: its proposed details, public once approved.' }, draftMeta: { type: 'object', description: 'A published item\'s saved draft details, not yet submitted (its author only).' }, sourceShareId: { type: 'string' }, reviewShareId: { type: 'string' }, lastMessage: { type: 'object' },
  },
  required: itemSummary.required,
}
export const versionOutput = {
  type: 'object',
  properties: { n: { type: 'integer' }, meta: { type: 'object' }, content: { type: 'object', description: '{ kind: component, workshop } | { kind: slate, slate, deck?, sources? } (an infographic slate: its notes cite their facts, sources lists them, slate.options.infographic is its provenance) | { kind: presentation, slate, deck } | { kind: recipe, spec, card }. A slate with a deck was published with its presentation.' }, createdAt: { type: 'string' } },
  required: ['n', 'meta', 'content'],
}
export const statusOutput = {
  type: 'object',
  properties: {
    itemId: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' }, reviewStatus: { type: ['string', 'null'] }, version: { type: 'integer' }, audience: audienceInput,
    url: { type: 'string', description: 'A presentation or infographic published at once: its page.' },
    listing: { type: 'object', description: 'A presentation or infographic published at once: state listed (in the library under New now) or in_review (link only until a reviewer lists it), the words to tell the person, and the notes on what kept it in review.', properties: { state: { type: 'string' }, words: { type: 'string' }, notes: { type: 'array', items: { type: 'string' } } } },
  },
  required: ['itemId', 'status'],
}
export const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

// The review actions' check, before anything is held (precheck, which the exec gate asks) or run
// (load): the caller is an administrator of this server.
export async function requireReviewer(principal, _input, { deps }) {
  if (!(await deps.library.isReviewer(principal.userId)))
    throw problem(403, 'reviewer_required', 'Only an administrator of this server reviews library submissions.')
  return null
}
