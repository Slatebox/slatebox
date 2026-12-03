// Baked badges (Open Badges 3.0 §5.3, "Baking"): the signed credential carried inside the badge picture, so the
// picture alone is the certificate. Pure, no packages.
//
//   PNG: one iTXt chunk, keyword "openbadgecredential", uncompressed, no language tag, the credential's JSON as its
//        text, placed before IEND. A picture that already carries one has it replaced (only one per picture).
//   SVG: xmlns:openbadges="https://purl.imsglobal.org/ob/v3p0" on the root, and the credential's JSON in an
//        <openbadges:credential> element (CDATA) as the root's first child.
//
//   bakePng(png, credential) -> Buffer        unbakePng(png) -> the credential's JSON text, or null
//   bakeSvg(svg, credential) -> string        unbakeSvg(svg) -> the credential's JSON text, or null
export const PNG_KEYWORD = 'openbadgecredential'
export const SVG_NAMESPACE = 'https://purl.imsglobal.org/ob/v3p0'
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes) {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const asText = (credential) => (typeof credential === 'string' ? credential : JSON.stringify(credential))

/** The chunks of a PNG: [{ type, data, start, end }]. Throws when it is not a PNG. */
function chunksOf(png) {
  const bytes = Buffer.from(png)
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('That is not a PNG picture.')
  const out = []
  let at = 8
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('latin1', at + 4, at + 8)
    const end = at + 12 + length
    if (end > bytes.length) throw new Error('The PNG picture is cut short.')
    out.push({ type, data: bytes.subarray(at + 8, at + 8 + length), start: at, end })
    at = end
    if (type === 'IEND') break
  }
  if (out.at(-1)?.type !== 'IEND') throw new Error('The PNG picture has no end.')
  return { bytes, chunks: out }
}

function chunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

const isCredentialChunk = ({ type, data }) => type === 'iTXt' && data.subarray(0, PNG_KEYWORD.length + 1).equals(Buffer.from(PNG_KEYWORD + '\0', 'latin1'))

/** The PNG with the credential baked in (any credential it carried before is replaced). */
export function bakePng(png, credential) {
  const { bytes, chunks } = chunksOf(png)
  // keyword \0, compression flag 0, compression method 0, language tag "" \0, translated keyword "" \0, text (UTF-8)
  const data = Buffer.concat([Buffer.from(PNG_KEYWORD + '\0', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from(asText(credential), 'utf8')])
  const kept = chunks.filter((c) => c.type !== 'IEND' && !isCredentialChunk(c)).map((c) => bytes.subarray(c.start, c.end))
  return Buffer.concat([SIGNATURE, ...kept, chunk('iTXt', data), bytes.subarray(chunks.at(-1).start, chunks.at(-1).end)])
}

/** The credential's JSON text a baked PNG carries, or null. */
export function unbakePng(png) {
  const found = chunksOf(png).chunks.find(isCredentialChunk)
  if (!found) return null
  const { data } = found
  let at = PNG_KEYWORD.length + 1
  if (data[at] !== 0) return null // compressed: never baked so by this server
  at += 2
  const lang = data.indexOf(0, at)
  const translated = data.indexOf(0, lang + 1)
  if (lang < 0 || translated < 0) return null
  return data.subarray(translated + 1).toString('utf8')
}

/** The SVG with the credential baked in, as the root's first child. */
export function bakeSvg(svg, credential) {
  const text = String(svg).replace(/<openbadges:credential[\s\S]*?<\/openbadges:credential>/g, '')
  const root = text.match(/<svg\b[^>]*>/)
  if (!root) throw new Error('That is not an SVG picture.')
  let open = root[0]
  if (!/\sxmlns:openbadges=/.test(open)) open = open.replace(/^<svg\b/, `<svg xmlns:openbadges="${SVG_NAMESPACE}"`)
  // "]]>" inside the JSON would end the CDATA section: split it across two sections.
  const cdata = asText(credential).replace(/]]>/g, ']]]]><![CDATA[>')
  return text.slice(0, root.index) + open + `<openbadges:credential><![CDATA[${cdata}]]></openbadges:credential>` + text.slice(root.index + root[0].length)
}

/** The credential's JSON text a baked SVG carries, or null. */
export function unbakeSvg(svg) {
  const found = String(svg).match(/<openbadges:credential(?:\s[^>]*)?>([\s\S]*?)<\/openbadges:credential>/)
  if (!found) return null
  const inner = found[1].trim()
  const sections = [...inner.matchAll(/<!\[CDATA\[([\s\S]*?)]]>/g)]
  return sections.length ? sections.map((m) => m[1]).join('') : inner
}
