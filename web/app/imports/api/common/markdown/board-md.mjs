// A slate's boards as Markdown (Sync to GitHub, enterprise/common/recipes/repo-sync.mjs): one
// "## <board title>" per board, then a table | Lane | Card | Owner | Due | Link |, lanes in their
// order and cards in theirs. A board of more than BOARD_MD_LIMITS.tableCards cards is a bulleted list
// per lane instead, with a line saying so. Pure and deterministic: the same slate gives the same bytes
// (no dates, no ids), so a run that changes nothing writes nothing.
import { boardTitle, slateBoards } from '../slate-boards.mjs'

export const BOARD_MD_LIMITS = Object.freeze({ tableCards: 200, cellChars: 300 })

// Control characters and the bidirectional overrides, as the board's own words take them
const UNSAFE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g

/** One line of words: no control characters, single spaces, at most max. */
export function mdText(value, max = BOARD_MD_LIMITS.cellChars) {
  const text = `${value ?? ''}`.replace(UNSAFE, '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** Words for a table cell: | escaped, < and > as entities (never markup in the repository). */
export const cellText = (value) => mdText(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Words for a list item or heading: < and > as entities, a leading Markdown marker escaped. */
export const lineText = (value, max) => mdText(value, max).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/^([#>*+-]|\d+\.)(\s)/, '\\$1$2')

const urlOf = (card) => {
  const url = typeof card?.link === 'string' ? card.link : card?.link?.url ?? card?.url ?? null
  return typeof url === 'string' && /^https?:\/\/[^\s()<>]+$/.test(url) ? url : null
}
const ownerOf = (card) => card?.owner ?? card?.assignee ?? card?.tile?.owner ?? null
const dueOf = (card) => card?.due ?? card?.dueDate ?? card?.tile?.due ?? null
const ownerText = (owner) => (owner && typeof owner === 'object' ? owner.name ?? owner.label ?? '' : owner ?? '')

/** One board's lanes in order, each with its cards in order. */
function lanesOf(workshop) {
  const lanes = Array.isArray(workshop?.lanes) ? workshop.lanes : []
  const cards = Array.isArray(workshop?.cards) ? workshop.cards : []
  return lanes.map((lane) => ({ label: lane?.label ?? lane?.title ?? '', cards: cards.filter((card) => card?.laneId === lane?.id) }))
}

/** The Markdown of one board (its heading, then its table or lists). */
export function boardSection(board, { headingLevel = 2 } = {}) {
  const workshop = board?.model?.workshop || board?.workshop || null
  const lanes = lanesOf(workshop)
  const total = lanes.reduce((n, lane) => n + lane.cards.length, 0)
  const out = [`${'#'.repeat(headingLevel)} ${lineText(boardTitle(board?.model ? board : { model: { workshop } }), 120) || 'Board'}`, '']
  if (!total) {
    out.push(lanes.length ? `Lanes: ${lanes.map((lane) => lineText(lane.label, 80)).join(', ')}. No cards yet.` : 'No cards yet.', '')
    return out.join('\n')
  }
  if (total > BOARD_MD_LIMITS.tableCards) {
    out.push(`This board has ${total} cards, more than a table shows well (${BOARD_MD_LIMITS.tableCards}), so each lane is a list.`, '')
    for (const lane of lanes) {
      out.push(`${'#'.repeat(headingLevel + 1)} ${lineText(lane.label, 120) || 'Lane'}`, '')
      if (!lane.cards.length) out.push('No cards.', '')
      else out.push(...lane.cards.map((card) => {
        const url = urlOf(card)
        const extra = [ownerText(ownerOf(card)) && `owner ${mdText(ownerText(ownerOf(card)), 80)}`, dueOf(card) && `due ${mdText(dueOf(card), 40)}`].filter(Boolean)
        return `- ${url ? `[${lineText(card.label).replace(/[[\]]/g, '\\$&')}](${url})` : lineText(card.label)}${extra.length ? ` (${extra.join(', ')})` : ''}`
      }), '')
    }
    return out.join('\n')
  }
  out.push('| Lane | Card | Owner | Due | Link |', '| --- | --- | --- | --- | --- |')
  for (const lane of lanes) {
    for (const card of lane.cards) {
      const url = urlOf(card)
      out.push(`| ${cellText(lane.label)} | ${cellText(card.label)} | ${cellText(ownerText(ownerOf(card)))} | ${cellText(dueOf(card))} | ${url ? `[Open](${url})` : ''} |`)
    }
  }
  out.push('')
  return out.join('\n')
}

/**
 * A slate's boards as one Markdown file. title: the file's first heading (the slate's name);
 * header: the first line (Sync to GitHub's "Kept by Slatebox" comment), when given.
 */
export function boardToMarkdown(slate, { title = null, header = null } = {}) {
  const boards = slateBoards(slate)
  const name = lineText(title ?? slate?.options?.name ?? 'Board', 120) || 'Board'
  const out = [...(header ? [header, ''] : []), `# ${name}`, '']
  if (!boards.length) out.push('This slate has no board yet.', '')
  for (const board of boards) out.push(boardSection(board))
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/(?<!\s)\s+$/, '')}\n`
}
