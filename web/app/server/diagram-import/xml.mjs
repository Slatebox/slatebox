// A small XML reader for diagram files (draw.io, Visio parts). It builds a plain tree and nothing
// else: no DTD, no external entities, no namespaces resolved (a prefix stays in the name). A file
// with a DOCTYPE is refused, so no entity can expand. Bounded by its input's length, its depth and
// its number of elements (an import's budget.mjs counts every part it parses).
import { checkTime, elementRoom, spendAttribute, spendElements } from './budget.mjs'

export class XmlError extends Error {
  constructor(message, { tooLarge = false } = {}) {
    super(message)
    this.name = 'XmlError'
    this.tooLarge = tooLarge
  }
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

// A block at a time, so a long text's matches are not all held at once.
const BLOCK = 65536
export function decodeEntities(text) {
  if (text.length <= BLOCK) return decodeBlock(text)
  let out = ''
  for (let at = 0, end; at < text.length; at = end) {
    end = Math.min(text.length, at + BLOCK)
    // (one that reaches over the end goes into the next block: none is longer than ten characters)
    const last = end < text.length ? text.slice(end - 9, end).lastIndexOf('&') : -1
    if (last >= 0) end += last - 9
    out += decodeBlock(text.slice(at, end))
  }
  return out
}

function decodeBlock(text) {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,6});/g, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }
    return NAMED[body] ?? whole
  })
}

const MAX_DEPTH = 200
// A diagram a slate can hold (1,000 notes, 5,000 lines) is a few tens of thousands of elements.
export const MAX_ELEMENTS = 200000

/** Whether `text` opens more than `room` elements, told without building any: a file refused for their number takes no memory first. */
function opensMore(text, room) {
  let count = 0
  for (let at = text.indexOf('<'); at >= 0; at = text.indexOf('<', at)) {
    const past = text.startsWith('<!--', at) ? '-->' : text.startsWith('<![CDATA[', at) ? ']]>' : text[at + 1] === '?' ? '?>' : text[at + 1] === '/' ? '>' : ''
    if (past) {
      const end = text.indexOf(past, at + 2)
      if (end < 0) return false // (not well formed: the reader below says what is wrong)
      at = end + past.length
      continue
    }
    count += 1
    if (count > room) return true
    // to the end of the tag; a quoted value may hold '<' and '>'
    for (at += 1; at < text.length && text[at] !== '>'; at += 1) {
      if (text[at] !== '"' && text[at] !== "'") continue
      at = text.indexOf(text[at], at + 1)
      if (at < 0) return false
    }
  }
  return false
}

const tooMany = () => new XmlError('The file holds far more than a diagram does. Split it into smaller diagrams.', { tooLarge: true })

/** → the root element: { name, attrs, children: [element | string] } */
export function parseXml(text, { maxLength = 32 * 1024 * 1024, maxElements = MAX_ELEMENTS } = {}) {
  if (typeof text !== 'string') throw new XmlError('The file is not text.')
  if (text.length > maxLength) throw new XmlError('The file is too large.', { tooLarge: true })
  if (/<!DOCTYPE/i.test(text)) throw new XmlError('Files with a DOCTYPE are not read.')
  const root = { name: '#root', attrs: {}, children: [] }
  const stack = [root]
  const room = Math.min(maxElements, elementRoom())
  // (an element takes three characters at least)
  if (text.length > room * 3 && opensMore(text, room)) throw tooMany()
  let count = 0
  let i = 0
  const n = text.length
  while (i < n) {
    const lt = text.indexOf('<', i)
    if (lt < 0) {
      const tail = text.slice(i)
      if (tail.trim()) stack[stack.length - 1].children.push(decodeEntities(tail))
      break
    }
    if (lt > i) {
      const chunk = text.slice(i, lt)
      if (chunk.trim() || stack.length > 1) stack[stack.length - 1].children.push(decodeEntities(chunk))
    }
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4)
      if (end < 0) throw new XmlError('A comment is not closed.')
      i = end + 3
      continue
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const end = text.indexOf(']]>', lt + 9)
      if (end < 0) throw new XmlError('A CDATA section is not closed.')
      stack[stack.length - 1].children.push(text.slice(lt + 9, end))
      i = end + 3
      continue
    }
    if (text.startsWith('<?', lt)) {
      const end = text.indexOf('?>', lt + 2)
      if (end < 0) throw new XmlError('A declaration is not closed.')
      i = end + 2
      continue
    }
    if (text.startsWith('<!', lt)) throw new XmlError('This kind of XML is not read.')
    if (text[lt + 1] === '/') {
      const end = text.indexOf('>', lt)
      if (end < 0) throw new XmlError('A closing tag is not closed.')
      const name = text.slice(lt + 2, end).trim()
      const open = stack.pop()
      if (!open || open === root || open.name !== name) throw new XmlError(`The tag ${name} closes something it did not open.`)
      i = end + 1
      continue
    }
    // An opening tag: its name, its attributes (quoted values may hold '>'), maybe self-closed.
    let j = lt + 1
    while (j < n && !/[\s/>]/.test(text[j])) j += 1
    const name = text.slice(lt + 1, j)
    if (!name) throw new XmlError('A tag has no name.')
    // no prototype: a plain object costs a shape of its own for every new name, a file made of them a quarter more memory
    const attrs = Object.create(null)
    let selfClosed = false
    for (;;) {
      while (j < n && /\s/.test(text[j])) j += 1
      if (j >= n) throw new XmlError('A tag is not closed.')
      if (text[j] === '>') {
        j += 1
        break
      }
      if (text[j] === '/' && text[j + 1] === '>') {
        selfClosed = true
        j += 2
        break
      }
      const start = j
      while (j < n && !/[\s=/>]/.test(text[j])) j += 1
      const key = text.slice(start, j)
      spendAttribute()
      while (j < n && /\s/.test(text[j])) j += 1
      if (text[j] !== '=') {
        if (!key) throw new XmlError('A tag is not well formed.')
        attrs[key] = ''
        continue
      }
      j += 1
      while (j < n && /\s/.test(text[j])) j += 1
      const quote = text[j]
      if (quote !== '"' && quote !== "'") throw new XmlError('An attribute value is not quoted.')
      const close = text.indexOf(quote, j + 1)
      if (close < 0) throw new XmlError('An attribute value is not closed.')
      attrs[key] = decodeEntities(text.slice(j + 1, close))
      j = close + 1
    }
    count += 1
    if (count > room) throw tooMany()
    if ((count & 4095) === 0) checkTime()
    const element = { name, attrs, children: [] }
    stack[stack.length - 1].children.push(element)
    if (!selfClosed) {
      if (stack.length > MAX_DEPTH) throw new XmlError('The file nests too deeply.')
      stack.push(element)
    }
    i = j
  }
  spendElements(count)
  if (stack.length !== 1) throw new XmlError(`The tag ${stack[stack.length - 1].name} is not closed.`)
  const top = root.children.find((child) => typeof child === 'object')
  if (!top) throw new XmlError('The file holds no XML.')
  return top
}

export const localName = (name) => String(name).replace(/^.*:/, '')
export const elements = (node, name) => (node?.children || []).filter((child) => typeof child === 'object' && (name === undefined || localName(child.name) === name))
export const first = (node, name) => elements(node, name)[0] || null

/** Every element below node with this local name, in document order. */
export function descendants(node, name, out = []) {
  for (const child of node?.children || []) {
    if (typeof child !== 'object') continue
    if (localName(child.name) === name) out.push(child)
    descendants(child, name, out)
  }
  return out
}

/** The text in an element, its children's included. */
export function textOf(node) {
  if (typeof node === 'string') return node
  return (node?.children || []).map(textOf).join('')
}
