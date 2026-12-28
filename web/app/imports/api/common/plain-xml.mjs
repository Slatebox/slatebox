// Words as an XML file may hold them. Pasted text can carry a control character (PowerPoint's soft line break is a
// vertical tab), half of an emoji or a noncharacter: XML 1.0 has no place for any of them, even escaped, and one is
// enough for a browser, a design tool or PowerPoint to refuse the whole file. They are dropped; a vertical tab and a
// form feed stood between two words, so a space is left there.

const BREAKS = /[\u000b\u000c]/g
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u0008\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/** Text without the characters XML forbids. */
export const plainXmlText = (value) => String(value ?? '').replace(BREAKS, ' ').replace(FORBIDDEN, '')

/** An XML document's text (an SVG) without them, written as themselves or as &#…; references. */
export const plainXml = (xml) => plainXmlText(xml).replace(/&#(x[0-9a-f]+|\d+);/gi, (whole, code) => {
  const n = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code)
  if (n === 0x0b || n === 0x0c) return ' '
  const allowed = n === 0x09 || n === 0x0a || n === 0x0d || (n >= 0x20 && n <= 0xd7ff) || (n >= 0xe000 && n <= 0xfffd) || (n >= 0x10000 && n <= 0x10ffff)
  return allowed ? whole : ''
})
