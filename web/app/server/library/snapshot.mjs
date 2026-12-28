// What a library version holds, made on the server from stored rows (never from a browser): a
// slate's content without anything that belongs to its author's copy, a deck's look, and a board.
// Pure: tested in scripts/library-snapshot.test.mjs.
import { createHash } from 'node:crypto'
import { withoutShownBefore } from '../methods/presentationDeck.mjs'
import { sourceOnly, sourceOnlyOptions, withoutSecurityRevision } from '../actions/slate-copy.mjs'
import { canonicalJson, scrubSecrets, SLATE_FLAGS, OPTION_FLAGS } from '../team-export/format.mjs'
import { LIBRARY_LIMITS, libraryError } from '../../imports/api/common/library-model.mjs'
import { changedByHand, directionGivenOut } from '../../imports/api/common/kept-steps.mjs'
import { withTimetable } from '../../imports/api/common/presentation-timetable.mjs'
import { describeSpec, specIntegrations, stripRecipe, validateSpec } from '../../imports/api/common/recipe-spec.mjs'

// Beyond what a copy leaves behind (slate-copy.mjs): the people and conversations on the slate,
// its library fields (libraryRef: what a project holds it as), an import's bookkeeping and the directory flags.
const PRIVATE_FIELDS = ['comments', 'collaborators', 'chatHistory', 'aiHistory', 'messages', 'conversation', 'nativeConversation',
  'library', 'libraryOrigin', 'libraryRef', 'teamImportId', 'importedVisibility', 'importedFrom', 'boardSeq', 'guestEditKey', 'invitationLease',
  // the project the author's slate sits in (also in sourceOnly; named here so it never depends on it)
  'projectId']
// What its author typed to make it is left behind by sourceOnlyOptions (makers-words.mjs); collabBaseline is the slate as
// a collaboration session started; the search fields index the author's own copy.
const PRIVATE_OPTIONS = ['isPrivate', 'isPublic', 'isUnlisted', 'isTemplate', 'templateApproved', 'templateMarkdown', 'templateTags',
  'tags', 'basedOnTemplate', 'templateName', 'userNameOverride', 'id',
  'collabBaseline', 'textSearch', 'nameSearch', 'descriptionSearch']
// Who set a rule is a person on the author's slate (a collaborator, a reviewer): the published board
// says "The author" instead. A rule that came with the board keeps its preset mark.
export const RULE_SETTER = 'The author'
// The fields of a published deck the player needs (PresentPublishedSlate), never who made it or its links. `deck` is a
// styled deck's baked steps (version 5): without it a library item's Play, and a copy, would lose the style. `boardStyle`:
// the dress a board's deck plays in (presentationPlan publishedBoardStyle).
const DECK_FIELDS = ['name', 'description', 'showNarrative', 'viewpoints', 'direction', 'style', 'deck', 'presentationData', 'slateJSON', 'playOnHover', 'autoplayOnPublish', 'boardStyle', 'stepWords', 'timetable']

function stripBoard(record) {
  if (!record || typeof record !== 'object') return record
  const board = { ...record }
  delete board.undo
  delete board.trades
  if ('revision' in board) board.revision = 0
  return board
}

/** A slate's content for the library: what a copy keeps, less everything private (the list above). */
export function snapshotSlate(row) {
  if (!row || typeof row !== 'object') throw libraryError(404, 'not_found', 'Slate not found or unavailable.')
  const copy = structuredClone(row)
  for (const key of [...sourceOnly, ...PRIVATE_FIELDS, ...SLATE_FLAGS]) delete copy[key]
  for (const key of Object.keys(copy)) if (key.startsWith('lastSaved')) delete copy[key]
  copy.options = { ...(copy.options || {}) }
  for (const key of [...sourceOnlyOptions, ...PRIVATE_OPTIONS, ...OPTION_FLAGS]) delete copy.options[key]
  for (const key of Object.keys(copy.options)) if (key.startsWith('lastSaved')) delete copy.options[key]
  copy.nodes = Array.isArray(copy.nodes) ? copy.nodes : []
  // The revision the properties last changed at is the source's, not the new slate's.
  withoutSecurityRevision(copy)
  if (copy.creative && typeof copy.creative === 'object') copy.creative = stripBoard(copy.creative)
  if (copy.boards && typeof copy.boards === 'object') {
    copy.boards = Object.fromEntries(Object.entries(copy.boards).map(([id, record]) => [id, stripBoard(record)]))
  }
  if (copy.boardsRevision !== undefined) copy.boardsRevision = 0
  withoutSlateSourceRefs(copy.options.infographic)
  withoutOwnCanvasLinks(copy, row.shareId)
  return scrubSecrets(copy)
}

// The slate's own address is its author's, often private: a library version keeps no link to it (an infographic's
// credit links to the slate it is on, and any note may), and an infographic credit links to no canvas at all. A copy's
// credit is linked to the copy's own canvas when it is made (core.mjs newSlate); a built-in's to its library page.
function withoutOwnCanvasLinks(copy, shareId) {
  const own = shareId ? `/canvas/${shareId}` : null
  const isCredit = (o) => o?.sbPart?.slot === 'credit' || /--credit-\d+$/.test(String(o?.id || ''))
  copy.nodes = copy.nodes.map((node) => {
    const o = node?.options
    const data = String(o?.link?.data ?? '')
    if (!o?.link || !((own && (data.endsWith(own) || data.includes(`${own}?`) || data.includes(`${own}#`) || data.includes(`${own}/`))) || (isCredit(o) && /\/canvas\//.test(data)))) return node
    const { link: _link, ...rest } = o
    return { ...node, options: rest }
  })
}

// An infographic fact drawn from a slate names that slate by its shareId (infographics/sources.mjs): the author's own,
// often private, slate. A library version keeps the source's title (what the source line prints) and drops the link.
function withoutSlateSourceRefs(record) {
  // v2 provenance keeps the fact sheet under provenance.content (a v1 record under content)
  const facts = (record?.provenance?.content || record?.content)?.facts
  if (!Array.isArray(facts)) return
  for (const fact of facts) {
    const source = fact?.source
    if (!source || source.kind !== 'slate' || !('ref' in source)) continue
    delete source.ref
    if (!source.title) source.title = 'A slate'
  }
}

/** A deck's look as a library version keeps it: from a stored presentation row. */
export function snapshotDeck(row) {
  if (!row || typeof row !== 'object') return null
  const deck = {}
  for (const key of DECK_FIELDS) if (row[key] !== undefined) deck[key] = structuredClone(row[key])
  // (its own steps play in a copy too, never the ones its style would make: kept-steps.mjs)
  if (changedByHand(row)) {
    deck.viewpointsManuallyChanged = true
    // (nor the words of those they took out or wrote anew)
    if (row.direction) deck.direction = structuredClone(directionGivenOut(row))
  }
  // (nor the pictures it showed before)
  if (deck.direction) deck.direction = withoutShownBefore(deck).direction
  return scrubSecrets(withTimetable(deck))
}

/** A board's workshop for a component version: the names of who set its rules replaced (RULE_SETTER). */
export function snapshotWorkshop(workshop) {
  if (!workshop || typeof workshop !== 'object') throw libraryError(409, 'no_board', 'There is no board to save yet. Make one by chat first.')
  const copy = structuredClone(workshop)
  for (const rule of Array.isArray(copy.behaviour?.rules) ? copy.behaviour.rules : []) {
    if (rule?.set && typeof rule.set === 'object' && rule.set.via !== 'preset') rule.set.by = RULE_SETTER
  }
  return scrubSecrets(copy)
}

/**
 * A recipe as a library version keeps it: its spec with nothing personal left (stripRecipe: never a
 * pick, a permission, a webhook, a secret, a sync map or whose it was) and its card. A spec that does
 * not check is never saved. check: the engine's own check too (hooks.validate), when recipes run here.
 */
export function snapshotRecipe(spec, check = validateSpec) {
  const clean = stripRecipe(spec)
  if (!clean) throw libraryError(400, 'invalid_request', 'Name the recipe to save (instanceId), or give its spec.', { field: 'spec' })
  const checked = check(clean)
  if (!checked?.ok) throw libraryError(400, 'bad_spec', checked?.problems?.[0] || 'That recipe does not check.', { problems: (checked?.problems || []).slice(0, 12) })
  return { kind: 'recipe', spec: clean, card: describeSpec(clean), integrations: specIntegrations(clean) }
}

export const contentHash = (content) => createHash('sha256').update(canonicalJson(content)).digest('hex')
export const contentSize = (content) => Buffer.byteLength(JSON.stringify(content ?? null), 'utf8')

/** Checks a version's size: at most 1,000,000 bytes. Answers its size. */
export function checkSize(content) {
  const size = contentSize(content)
  if (size > LIBRARY_LIMITS.versionBytes)
    throw libraryError(413, 'too_large', 'This is too large for the library (over 1 MB). Remove some notes or pictures and try again.')
  return size
}
