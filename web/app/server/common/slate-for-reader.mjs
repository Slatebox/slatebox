// The slate as the person asking may read it. A board can keep notes back until it is answered (imports/api/common/
// waiting-notes.mjs). Whoever may edit the slate, or owns it, gets it whole. Anyone else gets it without those notes,
// without what a style wrote out of them, and without the lines that start or end on either.
// Asked where an action is handed the slate it reads (actions/slate-access.mjs), so no read has a rule of its own. What
// compares or keeps the slate itself (a sign-off's hash, a copy) takes it from the store's own doors, whole.
import { quotingArt, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { waitingWords } from '../../imports/api/common/waiting-words.mjs'
import { citeOfNode, factsOf } from '../../imports/api/common/infographics/model.mjs'
import { SEARCH_FIELDS } from '../slate-search-fields.mjs'

// What was left out, on the copy itself: a symbol is never stored, sent or listed.
const LEFT_OUT = Symbol('left out of this read')

// What a slate's options keep a second time of its notes, words or picture: the slate from before its first style, the
// Slates page's search (the server's alone), the pictures last taken of it, the files it was made from and its last export.
const SECOND_COPIES = ['styleOriginal', ...SEARCH_FIELDS, 'staticImage', 'staticImageTimestamp', 'staticFrameImage', 'uploadedFiles', 'lastSavedGoogleDocUrl']
const withoutCopies = (options) => {
  const { ...left } = options || {}
  for (const key of SECOND_COPIES) delete left[key]
  return left
}

// hidden: the notes this person waits for, where that is known better than from the board alone (learn/check-copy.mjs).
export function slateForReader(slate, { canEdit = false, isOwner = false, hidden = slate && !canEdit && !isOwner ? waitingNotes(slate) : null } = {}) {
  if (!slate || !hidden) return slate
  if (!hidden.size) return slate
  const nodes = Array.isArray(slate.nodes) ? slate.nodes : []
  const gone = new Set([...hidden, ...quotingArt(nodes, hidden)])
  const left = nodes.filter((node) => !gone.has(node?.options?.id))
  const options = withoutCopies(slate.options)
  // (a talk given live keeps its captions here for the session; whoever follows it is sent them by slates.presentationState.
  // Here only the number of its steps stays, which says that it is on: visibleLiveSession)
  const live = slate.livePresentation, steps = live?.deck?.viewpoints
  if (options.infographic) options.infographic = recordForReader(options.infographic, nodes, hidden, gone)
  return {
    ...slate,
    ...(live && { livePresentation: { ...live, deck: { name: '', viewpoints: (Array.isArray(steps) ? steps : []).map(() => ({ nodeIds: [], narrative: '' })) } } }),
    ...(slate.security && { security: securityFor(slate.security, nodes, gone) }),
    options,
    nodes: left.map((node) => {
      const lines = node?.relationships?.associations
      if (!Array.isArray(lines) || !lines.some((line) => gone.has(line?.childId) || gone.has(line?.parentId))) return node
      return { ...node, relationships: { ...node.relationships, associations: lines.filter((line) => !gone.has(line?.childId) && !gone.has(line?.parentId)) } }
    }),
    [LEFT_OUT]: { ids: gone, notes: nodes.filter((node) => hidden.has(node?.options?.id)).length },
  }
}

/** What the slate says of its notes and lines in security terms, without what it says of those left out. */
function securityFor(security, nodes, gone) {
  const lines = nodes.flatMap((node) => (node?.relationships?.associations || []).map((line) => ({ id: line?.id, ends: [node?.options?.id, line?.childId, line?.parentId] })))
  const out = new Set([...gone, ...lines.filter(({ ends }) => ends.some((id) => gone.has(id))).map(({ id }) => id)])
  const kept = (all) => Object.fromEntries(Object.entries(all || {}).filter(([id]) => !out.has(id)))
  return { ...security, notes: kept(security.notes), lines: kept(security.lines) }
}

// fields of a record that name something for the software, not words anyone reads
const NAMES = new Set(['id', 'kind', 'fact', 'from', 'status', 'mode', 'mark', 'target', 'color', 'paper', 'orientation', 'sceneId', 'icon', 'layout', 'frame', 'styleId', 'emphasis'])
const factIds = (nodes) => nodes.flatMap((node) => (citeOfNode(node)?.facts || []).map((fact) => fact?.id))
/**
 * What an infographic was built from (options.infographic, either version), without the parts and facts of the notes left
 * out: a part one of them belongs to, a fact only they show, and any other words that repeat theirs.
 */
function recordForReader(record, nodes, hidden, gone) {
  const content = record.provenance?.content ?? record.content
  if (!content || typeof content !== 'object') return record
  const out = nodes.filter((node) => gone.has(node?.options?.id)), kept = new Set(factIds(nodes.filter((node) => !out.includes(node))))
  const parts = new Set(out.map((node) => node.options.sbPart?.section).filter(Boolean)), facts = new Set(factIds(out).filter((id) => !kept.has(id)))
  // (a slate whose notes name no facts: a part's facts are those of its own data)
  const inSight = new Set((content.sections || []).filter((section) => !parts.has(section?.id)).flatMap(factsOf))
  for (const section of content.sections || []) if (parts.has(section?.id)) for (const id of factsOf(section)) if (!inSight.has(id) && !kept.has(id)) facts.add(id)
  // every text of the record, told apart by where it stands, judged as a style's captions are (quotingArt)
  const texts = []
  const walk = (value, see) => {
    if (typeof value === 'string') return see(value)
    if (Array.isArray(value)) return value.map((one) => walk(one, see))
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, NAMES.has(key) ? one : walk(one, see)])) : value
  }
  const shown = {
    ...content,
    ...(Array.isArray(content.sections) && { sections: content.sections.filter((section) => !parts.has(section?.id)) }),
    ...(Array.isArray(content.facts) && { facts: content.facts.filter((fact) => !facts.has(fact?.id)) }),
  }
  walk(shown, (text) => { texts.push({ options: { id: `record:${texts.length}`, styleRole: 'record', text } }); return text })
  const telling = quotingArt([...nodes, ...texts], hidden)
  let at = 0
  const clean = walk(shown, (text) => (telling.has(`record:${at++}`) ? '' : text))
  return record.provenance ? { ...record, provenance: { ...record.provenance, content: clean } } : { ...record, content: clean }
}

/**
 * A row of a list of slates, for its card alone: each such note keeps its place and size, so the card is drawn and fitted
 * to them as before (no longer to unseen words that run over a note), and has no words. The card never shows them: it is a picture nobody answers in.
 */
export function rowForCard(row) {
  const hidden = waitingNotes(row)
  if (!hidden.size) return row
  const options = withoutCopies(row.options)
  const nodes = Array.isArray(row.nodes) ? row.nodes : []
  // what a style wrote out of such a note, and what stands on a line to either, says its words too
  const gone = new Set([...hidden, ...quotingArt(nodes, hidden)])
  // (a line stored without its start starts at the note it is kept on)
  const quiet = (line, on) => (gone.has(line?.childId) || gone.has(line?.parentId ?? on) ? wordlessLine(line) : line)
  return {
    ...row,
    options,
    nodes: nodes.map((node) => {
      const was = node?.relationships?.associations, lines = Array.isArray(was) ? was.map((line) => quiet(line, node?.options?.id)) : []
      const kept = lines.some((line, at) => line !== was[at]) ? { ...node, relationships: { ...node.relationships, associations: lines } } : node
      return gone.has(node?.options?.id) ? { ...kept, options: wordless(node.options) } : kept
    }),
  }
}
const WORDS = ['image', 'link', 'embed', 'filters', 'alt', 'altText', 'title', 'description', 'sbCite', 'cite']
const wordlessLine = ({ label, text, ...line }) => line // eslint-disable-line no-unused-vars
const wordless = (options) => {
  const { ...left } = options
  for (const key of WORDS) delete left[key]
  return { ...left, text: '' }
}

/** Whether a note was left out of this read: what hangs on it (a comment) is left out with it. */
export const leftOutOfRead = (slate, noteId) => Boolean(slate?.[LEFT_OUT]?.ids.has(noteId))

/** What an answer says of them, as a file and a picture say it ([] when nothing was left out). */
export const readerNotices = (slate) => waitingWords(slate?.[LEFT_OUT]?.notes)

/** What agents suggested here (publicAction), without what they suggested for a note that was left out, and without their own words on it. */
export const suggestedForReader = (slate, action) =>
  slate?.[LEFT_OUT]
    ? { ...action, message: null, items: action.items.filter((item) => ![item.nodeId, item.parentId, item.association?.childId, item.association?.parentId].some((id) => leftOutOfRead(slate, id))) }
    : action

/** How many notes of a slate its boards still keep back, as an answer says it: for a copy, which holds them all. */
export const holdsWaiting = (slate) => {
  const ids = waitingNotes(slate), held = (slate?.nodes || []).filter((node) => ids.has(node?.options?.id)).length
  return held ? [`This copy also holds notes a board still hides: ${waitingWords(held)[0]}.`] : []
}
