// "Put it on the slate", "Draw it here", "Put the table on the slate": what a file is for when nobody has to think about it.
// Read from the person's words and the files' kinds, so it needs no agent, spends no request and works on a server with none.
// Pure: which files go where, and a picture's or a table's notes; canvas-conversation.js previews and imports them.
import { PLACE_WORDS } from '../../imports/api/common/chat-files.mjs'
import { photosPlan, placePhotos } from '../../imports/api/common/photos/photos.mjs'

const plain = (words) => String(words ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()
const THING = '(?:it|this|that|them|these|those|(?:(?:the|this|that|these|those|my|our|both|all) )?(?:the )?(?:(?:attached|whole) )?(?:files?|pictures?|photos?|images?|pics?|logos?|drawings?|tables?|sheets?|spreadsheets?|rows|diagrams?|flowcharts?|charts?))'
const HERE = '(?:here|(?:on|onto|in|into|to) (?:the|this|my|our) (?:slate|canvas|board|page))'
const ONLY = new RegExp(`^(?:please )?(?:(?:can|could) you )?(?:please )?(?:just )?(?:put|place|add|drop|insert|import|draw|show) ${THING}(?: ${HERE})?(?: please)?$`)

/** Whether the words ask only that the files be put on the slate as they are. */
export const asksToPlace = (message) => Object.values(PLACE_WORDS).some((words) => plain(words) === plain(message)) || ONLY.test(plain(message))

/**
 * What to do with these files (rows with a kind) for these words with no agent: { pictures: [..], tables: [..], diagrams: [..] },
 * or null when the agent has to read them. A document cannot be placed as it is; nor is part of a message done and part left.
 */
export function placement(message, files) {
  if (!files.length || !asksToPlace(message)) return null
  const of = (...kinds) => files.filter(({ kind }) => kinds.includes(kind))
  const found = { pictures: of('picture', 'drawing'), tables: of('table'), diagrams: of('diagram') }
  // one way of landing at a time: pictures are a preview, a table or a diagram is drawn as the import draws it
  const ways = Object.values(found).filter((list) => list.length)
  if (ways.length !== 1 || ways[0].length !== files.length) return null
  return (found.tables.length > 1 || found.diagrams.length > 1) ? null : found
}

export const TABLE_ON_SLATE = Object.freeze({ rows: 40, columns: 12, cellChars: 200 })
const CELL = Object.freeze({ height: 44, least: 90, most: 260, perChar: 8, pad: 28 })
const amount = (n) => n.toLocaleString('en-US')

/** A table as the import's graph model (diagram-import/common.mjs): a note for each cell, where a table has it. → { model, say } */
export function tableModel({ sheets }, name = '') {
  const sheet = sheets.find(({ rows }) => rows.length) ?? sheets[0]
  const columns = sheet.columns.slice(0, TABLE_ON_SLATE.columns)
  const rows = sheet.rows.slice(0, TABLE_ON_SLATE.rows)
  const all = sheet.rows.length + (sheet.more ?? 0)
  const widths = columns.map((head, c) => Math.round(Math.min(CELL.most, Math.max(CELL.least, Math.max(head.length, ...rows.map((row) => (row[c] ?? '').length)) * CELL.perChar + CELL.pad))))
  const notes = []
  ;[columns, ...rows].forEach((cells, r) => {
    let x = 0
    columns.forEach((_, c) => {
      const text = String(cells[c] ?? '').slice(0, TABLE_ON_SLATE.cellChars)
      notes.push({ key: `r${r}c${c}`, text: text || ' ', shape: 'rectangle', x, y: r * CELL.height, width: widths[c], height: CELL.height, ...(r === 0 ? { fill: '#1f3a5f', color: '#ffffff' } : { fill: r % 2 ? '#ffffff' : '#f3f6fa', color: '#1f2937' }), stroke: '#c9d3df' })
      x += widths[c]
    })
  })
  const said = [
    rows.length < all ? `Put the first ${amount(rows.length)} of ${amount(all)} rows on the slate.` : `Put the table on the slate: ${amount(rows.length)} ${rows.length === 1 ? 'row' : 'rows'}.`,
    ...(columns.length < sheet.columns.length ? [`Of its ${amount(sheet.columns.length)} columns, the first ${amount(columns.length)}.`] : []),
    ...(sheets.length > 1 ? [`From the sheet ${sheet.name}; there ${sheets.length === 2 ? 'is 1 more' : `are ${amount(sheets.length - 1)} more`}.`] : []),
  ]
  return { model: { type: 'graph', title: String(sheet.title?.split('\n')[0] ?? sheet.name ?? name).slice(0, 120), positioned: true, notes, lines: [], warnings: [] }, say: said.join(' ') }
}

/**
 * Pictures (their stored addresses and sizes) on the slate, as photos dropped there land: on the page of a design in view,
 * its empty picture places first, else beside what the slate holds. nodes: the slate's.
 */
export function picturesPlan(pictures, nodes = [], pageId = null) {
  const notes = nodes.map((node) => node?.options).filter(Boolean)
  const page = pageId ? notes.find((o) => o.page && o.id === pageId) : null
  const boxes = notes.filter((o) => Number.isFinite(o.xPos) && Number.isFinite(o.yPos))
  const middle = page ? { x: page.xPos + page.width / 2, y: page.yPos + page.height / 2 }
    : boxes.length ? { x: Math.max(...boxes.map((o) => o.xPos + (o.width || 0))) + 240, y: Math.min(...boxes.map((o) => o.yPos)) + 160 } : { x: 400, y: 300 }
  return photosPlan(pictures, placePhotos(pictures, middle, notes))
}
