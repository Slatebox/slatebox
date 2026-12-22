// Whether a SAML response has the shape an identity provider gives one, read from its text in one pass before anything
// parses it: well-formed tags, quoted attributes, closed in order, and no more of anything than these limits.
//
// The limits come from what providers send at most. The long part of a response is its groups, one element each: Google
// sends up to 75, Microsoft Entra ID up to 150, and AD FS those of the Active Directory account, which can be in at most
// 1,015 (each may be sent twice, as a name and as an identifier). Okta names no limit. 5,000 elements hold all of these
// more than twice over, with a signature on the response and one on the assertion. Okta also declares two namespaces and
// a type on every value. No provider nests more than some ten elements, or uses more than some forty different ones.
//
// No Meteor import: unit-tested with node.
export const SHAPE = Object.freeze({ elements: 5000, depth: 32, attributes: 10_000, perElement: 64, names: 200, comments: 100 })

const NAME = '[^\\t\\n\\r "\'<>/=]+'
const OPEN = new RegExp(`<(${NAME})`, 'y')
const CLOSE = new RegExp(`</(${NAME})[\\t\\n\\r ]*>`, 'y')
const ATTRIBUTE = new RegExp(`[\\t\\n\\r ]+${NAME}[\\t\\n\\r ]*=[\\t\\n\\r ]*(?:"[^"<]*"|'[^'<]*')`, 'y')
const END = /[\t\n\r ]*(\/?)>/y
const INSTRUCTION = /<\?[A-Za-z][^<>?]*\?>/y

const at = (pattern, text, index) => {
  pattern.lastIndex = index
  return pattern.exec(text)
}

/** → { ok, elements }: elements counts everything that opens, up to one past the limit. */
export function samlShape(xml, limits = SHAPE) {
  const open = []
  const names = new Set()
  let elements = 0
  let attributes = 0
  let comments = 0
  const no = () => ({ ok: false, elements })
  for (let i = xml.indexOf('<'); i !== -1; i = xml.indexOf('<', i)) {
    const next = xml[i + 1]
    if (next === '/') {
      const close = at(CLOSE, xml, i)
      if (!close || open.pop() !== close[1]) return no()
      i += close[0].length
      continue
    }
    elements += 1
    if (elements > limits.elements) return no()
    if (next === '?') {
      const instruction = at(INSTRUCTION, xml, i)
      if (!instruction) return no()
      i += instruction[0].length
    } else if (next === '!') {
      // a comment or character data; a document type is never part of a SAML message
      const comment = xml.startsWith('<!--', i)
      if (!comment && !xml.startsWith('<![CDATA[', i)) return no()
      if (comment && (comments += 1) > limits.comments) return no()
      const end = comment ? xml.indexOf('-->', i + 4) : xml.indexOf(']]>', i + 9)
      if (end === -1) return no()
      i = end + 3
    } else {
      const start = at(OPEN, xml, i)
      if (!start) return no()
      i += start[0].length
      if (names.add(start[1]).size > limits.names) return no()
      let own = 0
      for (let one = at(ATTRIBUTE, xml, i); one; one = at(ATTRIBUTE, xml, i)) {
        own += 1
        attributes += 1
        if (own > limits.perElement || attributes > limits.attributes) return no()
        i += one[0].length
      }
      const end = at(END, xml, i)
      if (!end) return no()
      i += end[0].length
      if (!end[1] && open.push(start[1]) > limits.depth) return no()
    }
  }
  return { ok: elements > 0 && !open.length, elements }
}
