// Mind maps from mind-map apps, as Slatebox mind maps (the layout a Mermaid mindmap or an outline
// gets): OPML (.opml, from MindNode, OmniOutliner, Workflowy and most outliners), FreeMind and
// Freeplane (.mm) with their node colors and arrow links, and XMind (.xmind: content.json from XMind
// 2020 and later, content.xml from XMind 8) with its relationships as labeled lines, and a topic's
// picture (its image, a resources/ or attachments/ part of the file) as a photo note under the topic
// (pictures.mjs).
import { checkCounts, cleanText, color, IMPORT_LIMITS, readJson, refuse, textOn, xmlBody } from '../common.mjs'
import { descendants, elements, first, localName, parseXml, textOf, XmlError } from '../xml.mjs'
import { readZip, ZipError } from '../zip.mjs'
import { pictureTaker } from '../pictures.mjs'
// Mind-map text is plain: XML text and attribute values (already decoded), JSON strings.

export const sniffOpml = (text) => /^<opml\b/i.test(xmlBody(text))
export function sniffFreemind(text) {
  const body = xmlBody(text)
  const m = /^<map\b[^>]{0,2000}>/i.exec(body)
  return Boolean(m) && /^<(node|attribute_registry|properties)\b/i.test(xmlBody(body.slice(m[0].length)))
}

const xml = (text, what) => {
  try {
    return parseXml(String(text).replace(/^﻿/, ''))
  } catch (error) {
    if (error instanceof XmlError) refuse(`This ${what} file could not be read: ${error.message}`, error.tooLarge ? 'diagram_too_large' : undefined)
    throw error
  }
}

/** A tree ({ text, children, style?, id? }) as the mind map model, counted against a slate's limits. */
function treeModel(root, { title, relations = [], warnings = [] } = {}) {
  let count = 0
  const ids = new Map()
  const walk = (node, depth) => {
    if (depth > IMPORT_LIMITS.depth * 4) refuse('The mind map nests too deeply.')
    count += 1
    if (count > IMPORT_LIMITS.notes) checkCounts(count, 0)
    const id = `idea${count}`
    if (node.id !== undefined) ids.set(String(node.id), id)
    // A topic's picture is a leaf of its own, first under the topic (a photo note once it is stored).
    if (node.pictureLeaf) return { id, text: ' ', shape: 'default', children: [], picture: node.picture }
    const children = node.picture ? [{ pictureLeaf: true, picture: node.picture }, ...node.children] : node.children
    return { id, text: cleanText(node.text) || ' ', shape: 'default', children: children.map((child) => walk(child, depth + 1)), ...(node.style && { style: node.style }) }
  }
  const model = walk(root, 0)
  const lines = relations.map((r) => ({ from: ids.get(String(r.from)), to: ids.get(String(r.to)), text: cleanText(r.label) })).filter((r) => r.from && r.to)
  checkCounts(count, count + lines.length)
  return { type: 'mindmap', root: model, title: title || model.text, warnings, ...(lines.length && { relations: lines }) }
}

const around = (tops, title) => (tops.length === 1 ? tops[0] : { text: title, children: tops })

// ------------------------------------------------------------------ OPML

export function readOpml(text) {
  const doc = xml(text, 'OPML')
  if (localName(doc.name) !== 'opml') refuse('This is not an OPML outline (no <opml>).')
  const head = first(doc, 'head')
  const title = cleanText(textOf(first(head, 'title') || { children: [] })) || null
  const body = first(doc, 'body')
  const read = (outline) => ({ text: outline.attrs.text ?? outline.attrs.title ?? '', children: elements(outline, 'outline').map(read) })
  const tops = elements(body, 'outline').map(read)
  if (!tops.length) refuse('The OPML outline has no items.', 'diagram_empty')
  return treeModel(around(tops, title || 'Outline'), { title })
}

// ------------------------------------------------------------------ FreeMind / Freeplane

export function readFreemind(text) {
  const doc = xml(text, 'FreeMind')
  if (localName(doc.name) !== 'map') refuse('This is not a FreeMind or Freeplane mind map (no <map>).')
  const relations = []
  const read = (node) => {
    const rich = elements(node, 'richcontent').find((r) => !r.attrs.TYPE || r.attrs.TYPE === 'NODE')
    const words = node.attrs.TEXT ?? (rich ? textOf(rich) : '')
    const fill = color(node.attrs.BACKGROUND_COLOR)
    const ink = color(node.attrs.COLOR)
    for (const link of elements(node, 'arrowlink')) if (node.attrs.ID && link.attrs.DESTINATION) relations.push({ from: node.attrs.ID, to: link.attrs.DESTINATION, label: link.attrs.MIDDLE_LABEL || '' })
    return {
      id: node.attrs.ID,
      text: words,
      children: elements(node, 'node').map(read),
      ...((fill || ink) && { style: { ...(fill && { fill }), ...(ink ? { color: ink } : fill && { color: textOn(fill) }) } }),
    }
  }
  const tops = elements(doc, 'node').map(read)
  if (!tops.length) refuse('The mind map has no nodes.', 'diagram_empty')
  return treeModel(around(tops, 'Mind map'), { relations })
}

// ------------------------------------------------------------------ XMind

export function readXmind(buffer) {
  let parts
  try {
    parts = readZip(buffer)
  } catch (error) {
    refuse(error instanceof ZipError ? `This is not an XMind file: ${error.message}` : 'This is not an XMind file.')
  }
  const read = (name) => {
    try {
      return parts.get(name)().toString('utf8')
    } catch (error) {
      if (error?.name === 'DiagramImportError') throw error
      return refuse(`A part of the XMind file could not be read (${name}).`)
    }
  }
  const warnings = []
  // A topic's picture: xap:resources/... (XMind 2020) or xap:attachments/... (XMind 8), a part of the file.
  const pictures = pictureTaker()
  const pictureOf = (src) => {
    if (typeof src !== 'string' || !src) return null
    const name = src.replace(/^xap:/, '')
    if (/^https?:/i.test(name)) return pictures.take({ url: name })
    const part = /^(resources|attachments)\/[^/]{1,200}$/.test(name) && !name.includes('..') && parts.has(name) ? parts.get(name) : null
    return part ? pictures.take({ part }) : pictures.leaveOut('missing')
  }
  const withPicture = (src) => {
    const picture = pictureOf(src)
    return picture && !picture.missing ? { picture } : {}
  }
  if (parts.has('content.json')) {
    const sheets = readJson(read('content.json'), 'XMind')
    const list = Array.isArray(sheets) ? sheets : [sheets]
    const sheet = list.find((s) => s?.rootTopic)
    if (!sheet) refuse('The XMind file holds no topics.', 'diagram_empty')
    if (list.length > 1) warnings.push(`The XMind file has ${list.length} sheets; the first, "${cleanText(sheet.title) || 'Sheet 1'}", was drawn.`)
    const topic = (t, depth = 0) => {
      if (!t || typeof t !== 'object' || depth > 200) return { text: '', children: [] }
      const children = t.children || {}
      const fill = color(t.style?.properties?.['svg:fill'])
      return {
        id: t.id,
        text: t.title ?? '',
        children: [...(Array.isArray(children.attached) ? children.attached : []), ...(Array.isArray(children.detached) ? children.detached : [])].map((c) => topic(c, depth + 1)),
        ...(fill && { style: { fill, color: textOn(fill) } }),
        ...withPicture(t.image?.src),
      }
    }
    const relations = (Array.isArray(sheet.relationships) ? sheet.relationships : []).map((r) => ({ from: r.end1Id, to: r.end2Id, label: r.title || '' }))
    const root = topic(sheet.rootTopic)
    return treeModel(root, { title: cleanText(sheet.rootTopic.title) || cleanText(sheet.title), relations, warnings: [...warnings, ...pictures.warnings()] })
  }
  if (parts.has('content.xml')) {
    const doc = xml(read('content.xml'), 'XMind')
    const sheets = descendants(doc, 'sheet')
    const sheet = sheets[0]
    const root = sheet && first(sheet, 'topic')
    if (!root) refuse('The XMind file holds no topics.', 'diagram_empty')
    if (sheets.length > 1) warnings.push(`The XMind file has ${sheets.length} sheets; the first was drawn.`)
    const topic = (t) => {
      const kids = first(t, 'children')
      const topics = elements(kids, 'topics').flatMap((group) => elements(group, 'topic'))
      const img = first(t, 'img')
      return { id: t.attrs.id, text: textOf(first(t, 'title') || { children: [] }), children: topics.map(topic), ...withPicture(img && (img.attrs['xhtml:src'] ?? img.attrs.src)) }
    }
    const relations = descendants(sheet, 'relationship').map((r) => ({ from: r.attrs.end1, to: r.attrs.end2, label: textOf(first(r, 'title') || { children: [] }) }))
    const tree = topic(root)
    return treeModel(tree, { relations, warnings: [...warnings, ...pictures.warnings()] })
  }
  return refuse('This is not an XMind file: it has no content.json or content.xml.')
}
