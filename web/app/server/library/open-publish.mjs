// The checks a presentation or infographic passes to be published at once (owner 2026-12-06: the same principle as
// public courses). Pure: core.mjs submit runs them on what it is about to publish. No database, no Meteor.
//
// openPublishChecks({ kind, meta, content, author, parent, principalId })
//   → { blocked: { category, message } | null, notes: [string] }
//   blocked: the content rules (course-policy.mjs checkText 'content', the course builder's own) found harmful material:
//     nothing is published (422 content_policy), as a course is refused.
//   notes: what keeps it out of the library listing for now: it is published link only and waits in review. Personal
//     data (refine-ai.mjs personalDataChecks), an infographic whose facts do not check out or wait for approval, a
//     presentation with no steps, an author name that is missing, unverified or claims an authority, a title that
//     claims one, and a copy of someone else's item (a reviewer confirms the credit).
import { checkText, claimedAuthority } from '../../imports/api/common/learn/course-policy.mjs'
import { checkRecord, checkContent } from '../../imports/api/common/infographics/model.mjs'
import { changedByHand } from '../../imports/api/common/kept-steps.mjs'
import { UNNAMED_AUTHOR } from '../../imports/api/common/library-model.mjs'
import { personalDataChecks } from './refine-ai.mjs'

// The words people read on a slate or a deck: note text, titles, captions and narration, never ids or styles.
const TEXT_KEYS = new Set(['text', 'title', 'name', 'caption', 'narrative', 'narration', 'summary', 'label', 'subtitle', 'headline', 'body', 'note'])
// (of a timetable: the line it stands still with, and the words its buttons write in Ask Slatebox's field)
const TIMED_KEYS = new Set(['still', 'say'])
const stripTags = (value) => value.replace(/<[^<>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** Every string a reader sees in a slate's notes and a deck, tags stripped. */
export function readableText(content) {
  const out = []
  const walk = (value, key, depth, timed = false) => {
    if (depth > 12 || out.length > 4000) return
    if (typeof value === 'string') { if ((TEXT_KEYS.has(key) || (timed && TIMED_KEYS.has(key))) && value.trim()) out.push(stripTags(value)) }
    else if (Array.isArray(value)) value.forEach((entry) => walk(entry, key, depth + 1, timed))
    else if (value && typeof value === 'object') for (const [field, entry] of Object.entries(value)) walk(entry, field, depth + 1, timed || field === 'timetable')
  }
  for (const node of content?.slate?.nodes || []) walk(node?.options?.text ?? '', 'text', 0)
  if (content?.slate?.options?.name) out.push(String(content.slate.options.name))
  if (content?.deck) walk(content.deck, 'deck', 0)
  return out.filter(Boolean)
}

const deckSteps = (deck) => (!changedByHand(deck) && Array.isArray(deck?.direction?.steps) && deck.direction.steps.length) || (Array.isArray(deck?.viewpoints) && deck.viewpoints.length) || 0

export function openPublishChecks({ kind, meta = {}, content = {}, author = null, parent = null, principalId = null } = {}) {
  const texts = readableText(content)
  const words = [meta.title, meta.summary, meta.description, ...texts].filter((text) => typeof text === 'string' && text).join('\n')
  const verdict = checkText(words, { mode: 'content' })
  if (verdict.verdict === 'blocked') return { blocked: { category: verdict.category, message: verdict.message }, notes: [] }
  const notes = []
  // personal data in its details or on its notes (the same scan the review panel shows)
  notes.push(...personalDataChecks({ title: meta.title, summary: meta.summary, description: meta.description, synonyms: texts }, null))
  // an infographic slate (it carries provenance): its facts and their sources
  const record = content?.slate?.options?.infographic
  if (kind === 'infographic' || (kind === 'slate' && record)) {
    const checked = record ? checkRecord(record) : { ok: false, errors: [{ path: '(root)', message: 'has no infographic provenance' }] }
    if (!checked.ok) notes.push(`Its facts do not check out yet: ${checked.errors.slice(0, 3).map((e) => `${e.path} ${e.message}`).join('; ')}.`)
    const facts = record?.provenance?.content || record?.content
    const unsourced = facts ? checkContent(facts).unsourced : []
    if (unsourced.length) notes.push(`${unsourced.length === 1 ? '1 fact has' : `${unsourced.length} facts have`} no source that anyone approved: a reviewer checks ${unsourced.length === 1 ? 'it' : 'them'}.`)
  }
  if (kind === 'presentation' && !deckSteps(content?.deck)) notes.push('Its presentation has no steps to play yet.')
  // the author and the credit
  const name = typeof author?.name === 'string' ? author.name.trim() : ''
  if (!name || name === UNNAMED_AUTHOR) notes.push('Its author has no name to credit yet.')
  if (author?.unverified) notes.push('Its author has not verified their email address yet.')
  const authorClaims = name ? claimedAuthority(name) : []
  if (authorClaims.length) notes.push(`Its author name uses ${authorClaims.map((c) => `"${c.word}"`).join(', ')}, which a reviewer confirms first.`)
  const titleClaims = meta.title ? claimedAuthority(meta.title, { slatebox: 'product' }) : []
  if (titleClaims.length) notes.push(`Its title uses ${titleClaims.map((c) => `"${c.word}"`).join(', ')}, which a reviewer confirms first.`)
  if (parent && parent.authorId !== principalId)
    notes.push(`It is based on "${parent.title || 'a library item'}" by ${parent.origin === 'builtin' ? 'Slatebox' : parent.authorName || 'someone else'}: a reviewer confirms the credit.`)
  return { blocked: null, notes: [...new Set(notes)].slice(0, 12) }
}
