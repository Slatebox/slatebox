// The words of a Word or PowerPoint file, its tables as rows ("a | b | c"), in the order a person reads them. What was taken
// out while changes are tracked, a field's instructions and the copy kept for older programs are no words of the document.
// Pure: a file's parts (diagram-import/zip.mjs readZip) in, { text, left } out.
import { checkTime } from '../diagram-import/budget.mjs'
import { walk } from './walk.mjs'

/** More than any request takes (read.mjs): past it nothing is kept, and it is said. */
export const OFFICE_CHARS = 400_000

const part = (parts, name) => (parts.has(name) ? parts.get(name)().toString('utf8').replace(/^\ufeff/, '') : null)
const line = (text) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[ \u00a0\t]+/g, ' ').trim()
const cellText = (text) => line(text.replace(/\s*\n\s*/g, ' ')).replace(/\|/g, '/')
const pictures = (n) => (n === 1 ? 'a picture in it' : `${n.toLocaleString('en-US')} pictures in it`)

/**
 * One part of WordprocessingML or DrawingML → { lines, pictures, full }. style(attrs): the mark before a paragraph, from its
 * style's name. The two differ in their tags only by the prefix, which walk() leaves out.
 */
function wordsOf(xml, room = OFFICE_CHARS) {
  const lines = []
  let used = 0
  let full = false
  let shown = 0
  let skip = 0 // inside mc:Fallback, w:del, w:moveFrom: not what the document says now
  let inText = false
  const paragraphs = [] // the ones being read, the innermost last (a text box stands inside a paragraph): { words, mark }
  const tables = [] // the tables being read, the innermost last: { rows, row, cell, span }
  const put = (text) => {
    if (used > room) { full = true; return false }
    used += text.length + 1
    lines.push(text)
    return true
  }
  walk(xml, {
    open(name, attrs) {
      if (SKIPPED.has(name)) { skip += 1; return undefined }
      if (skip) return undefined
      const p = paragraphs.at(-1)
      if (name === 'p') paragraphs.push({ words: '', mark: '' })
      else if (name === 't') inText = true
      else if (name === 'tab' || name === 'ptab') { if (p?.words) p.words += ' ' }
      else if (name === 'br' || name === 'cr') { if (p?.words) p.words += '\n' }
      else if (name === 'pStyle' && p) { const level = /^(?:heading|title|berschrift|titre|t[ií]tulo)\s?(\d?)/i.exec((attrs().val ?? '').replace(/^Ü/i, '')); if (level) p.mark = `${'#'.repeat(Math.min(6, Number(level[1]) || 1))} ` }
      else if (name === 'numPr' && p && !p.mark) p.mark = '- '
      else if (name === 'tbl') tables.push({ rows: [], row: null, cell: null, span: 1 })
      else if (name === 'tr' && tables.length) tables.at(-1).row = []
      else if (name === 'tc' && tables.length) { const t = tables.at(-1); t.cell = ''; const a = attrs(); t.span = Number(a.gridSpan) || 1; t.over = a.hMerge === '1' }
      else if (name === 'gridSpan' && tables.length) tables.at(-1).span = Math.min(60, Number(attrs().val) || 1)
      else if (name === 'blip') shown += 1
      return used > room ? ((full = true), false) : undefined
    },
    close(name) {
      if (SKIPPED.has(name)) { skip = Math.max(0, skip - 1); return }
      if (skip) return
      const table = tables.at(-1)
      if (name === 't') inText = false
      else if (name === 'p' && paragraphs.length) {
        const { words, mark } = paragraphs.pop()
        const said = words.split('\n').map(line).filter(Boolean).join('\n')
        if (!said) return
        if (table && table.cell !== null) table.cell = table.cell ? `${table.cell}\n${said}` : said
        else put(mark + said)
      } else if (name === 'tc' && table?.row) {
        // a cell over several columns: its words once, the columns kept
        if (!table.over) table.row.push(cellText(table.cell ?? ''), ...Array(Math.max(0, Math.min(60, table.span) - 1)).fill(''))
        table.cell = null
      } else if (name === 'tr' && table?.row) { if (table.row.some(Boolean)) table.rows.push(table.row.join(' | ')); table.row = null }
      else if (name === 'tbl' && table) {
        tables.pop()
        const outer = tables.at(-1)
        // a table inside a cell is that cell's words
        if (outer && outer.cell !== null) outer.cell = [outer.cell, ...table.rows].filter(Boolean).join('\n')
        else if (table.rows.length) { put(''); for (const row of table.rows) if (!put(row)) break; put('') }
      }
    },
    text(more) { const p = paragraphs.at(-1); if (inText && !skip && p && p.words.length < OFFICE_CHARS) p.words += more },
  })
  return { lines, pictures: shown, full }
}
const SKIPPED = new Set(['Fallback', 'del', 'moveFrom', 'instrText', 'delText'])

const joined = (lines) => lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()

export function readDocx(parts) {
  const read = wordsOf(part(parts, 'word/document.xml'))
  const notes = ['word/footnotes.xml', 'word/endnotes.xml'].flatMap((name) => { const xml = part(parts, name); return xml ? wordsOf(xml, 20_000).lines : [] }).filter(Boolean)
  return {
    text: joined([...read.lines, ...(notes.length ? ['', 'Notes:', ...notes] : [])]),
    left: [...(read.full ? ['the rest of a very long document'] : []), ...(read.pictures ? [pictures(read.pictures)] : [])],
  }
}

/** The slides' parts in the order they are shown; a hidden one is named, not read. */
function slidesOf(parts) {
  const targets = new Map()
  const rels = part(parts, 'ppt/_rels/presentation.xml.rels')
  if (rels) walk(rels, { open(name, attrs) {
    if (name !== 'Relationship') return
    const { Id, Target = '', TargetMode } = attrs()
    if (TargetMode !== 'External') targets.set(Id, Target.startsWith('/') ? Target.slice(1) : `ppt/${Target}`)
  } })
  const order = []
  walk(part(parts, 'ppt/presentation.xml'), { open(name, attrs) { if (name === 'sldId') order.push(targets.get(attrs()['r:id'])) } })
  return order.filter((name) => name && parts.has(name)).slice(0, 500)
}

function notesOf(parts, slide) {
  const rels = part(parts, slide.replace(/([^/]+)$/, '_rels/$1.rels'))
  let target = null
  if (rels) walk(rels, { open(name, attrs) { if (name === 'Relationship') { const a = attrs(); if (/\/notesSlide$/.test(a.Type ?? '')) target = `ppt/${a.Target.replace(/^(?:\.\.\/|\/ppt\/)/, '')}` } } })
  const xml = target && part(parts, target)
  // (a notes page also holds its slide's number)
  return xml ? wordsOf(xml, 20_000).lines.filter((text) => !/^\d*$/.test(text)) : []
}

export function readPptx(parts) {
  const out = []
  let used = 0
  let shown = 0
  let hidden = 0
  let full = false
  const slides = slidesOf(parts)
  for (const [i, name] of slides.entries()) {
    checkTime()
    const xml = part(parts, name)
    if (/<(?:p:)?sld\b[^>]{0,2000}\sshow="(?:0|false)"/.test(xml.slice(0, 4000))) { hidden += 1; continue }
    if (used > OFFICE_CHARS) { full = true; break }
    const { lines, pictures: found } = wordsOf(xml)
    shown += found
    const said = notesOf(parts, name)
    const text = joined([`Slide ${i + 1}`, ...lines, ...(said.length ? [`Speaker notes: ${said.join(' ')}`] : [])])
    used += text.length
    out.push(text)
  }
  return {
    text: out.join('\n\n'),
    slides: slides.length,
    left: [...(full ? ['the rest of a very long presentation'] : []), ...(hidden ? [hidden === 1 ? 'a hidden slide' : `${hidden} hidden slides`] : []), ...(shown ? [pictures(shown)] : [])],
  }
}
