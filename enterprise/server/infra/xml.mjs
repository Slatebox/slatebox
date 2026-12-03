// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A small XML reader for cloud APIs' answers (AWS's Query and REST-XML services): elements become
// objects, a name seen twice under one parent becomes a list, text-only elements become strings.
// Attributes, namespaces' prefixes and processing instructions are dropped. No entities beyond the
// five XML ones and numeric references, no DTDs (so no entity expansion), no external anything.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })

export const MAX_XML_BYTES = 8 * 1024 * 1024
const local = (name) => name.slice(name.indexOf(':') + 1)

/** Parses a document; returns { [rootName]: value }. Throws on a malformed or oversized document. */
export function parseXml(text) {
  const source = String(text ?? '')
  if (source.length > MAX_XML_BYTES) throw new Error('XML answer too large.')
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error('XML with a DTD is refused.')
  const body = source.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const root = { name: '#root', children: {}, text: '' }
  const stack = [root]
  const put = (parent, name, value) => {
    if (name === '__proto__' || name === 'constructor' || name === 'prototype') return
    if (!Object.hasOwn(parent.children, name)) parent.children[name] = value
    else if (Array.isArray(parent.children[name]) && parent.children[name].__many) parent.children[name].push(value)
    else {
      const many = [parent.children[name], value]
      Object.defineProperty(many, '__many', { value: true })
      parent.children[name] = many
    }
  }
  const settle = (node) => (Object.keys(node.children).length ? node.children : node.text.trim() === '' ? '' : decode(node.text.trim()))
  const tags = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
  let match
  let consumed = 0
  while ((match = tags.exec(body))) {
    if (match.index !== consumed) throw new Error('Malformed XML.')
    consumed = tags.lastIndex
    const [, cdata, closing, rawName, , selfClosing, text] = match
    const top = stack[stack.length - 1]
    if (cdata !== undefined) top.text += cdata
    else if (text !== undefined) top.text += text
    else if (closing) {
      if (stack.length < 2 || top.name !== local(rawName)) throw new Error('Malformed XML.')
      stack.pop()
      put(stack[stack.length - 1], top.name, settle(top))
    } else if (selfClosing) put(top, local(rawName), '')
    else stack.push({ name: local(rawName), children: {}, text: '' })
  }
  if (consumed !== body.length || stack.length !== 1) throw new Error('Malformed XML.')
  return root.children
}

/** A value that may be one item, a list, absent or '' -> always a list. */
export const many = (value) => (value === undefined || value === null || value === '' ? [] : Array.isArray(value) ? value : [value])
/** Follows a path of names ('a.b.c'); undefined when a step is missing. */
export const at = (value, path) => {
  let current = value
  for (const step of path.split('.')) {
    if (current === undefined || current === null || typeof current !== 'object') return undefined
    current = current[step]
  }
  return current
}
