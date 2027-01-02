// What reading one large file takes at its peak, for bigger-import-files.test.mjs: one file, one process (its high-water mark
// cannot be reset). Says { base, peak, ms, said } in MB and ms. argv: a name of FILES, and its size in MB. MIT, test support.
import { deflateRawSync, deflateSync } from 'node:zlib'
import { readDiagram } from '../web/app/server/diagram-import/index.mjs'
import { sourceOf } from '../web/app/server/diagram-import/vision.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'

const fill = (head, piece, tail = '') => (size) => {
  const [bytes, from, each] = [Buffer.alloc(size, ' '), Buffer.byteLength(head), Buffer.byteLength(piece)]
  bytes.write(head, 0)
  bytes.fill(piece, from, from + Math.floor((size - from - Buffer.byteLength(tail)) / each) * each)
  bytes.write(tail, size - Buffer.byteLength(tail))
  return bytes
}
const many = (head, make, tail) => (size) => {
  const bytes = Buffer.alloc(size, ' ')
  let at = bytes.write(head, 0)
  for (let i = 0; at < size - 200; i += 1) at += bytes.write(make(i), at, 'latin1')
  bytes.write(tail, size - Buffer.byteLength(tail))
  return bytes
}
const word = (make) => writeZip([{ name: 'word/document.xml', data: make(15 * 1048576) }])
// a stream that unpacks to nearly 4 MB and then breaks
function broken() {
  const packed = deflateSync(Buffer.alloc(3.9 * 1048576, ' '))
  packed.writeUInt32BE(0, packed.length - 4)
  return Buffer.concat([Buffer.from(`<< /Type /ObjStm /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`), packed, Buffer.from('\nendstream\n')])
}
const EX = '{"type":"excalidraw","elements":['
const TL = '{"tldrawFileFormatVersion":1,"records":['
const MX = '<mxfile><diagram><mxGraphModel><root>'
export const FILES = {
  'nested lists': ['excalidraw', fill(EX, '[')],
  'nested objects': ['tldraw', fill(TL, '{"a":')],
  'empty objects': ['excalidraw', fill(EX, '{},', '{}]}')],
  'empty lists': ['excalidraw', fill(EX, '[],', '[]]}')],
  numbers: ['excalidraw', fill(EX, '1.5,', '1]}')],
  'short words': ['tldraw', fill(TL, '"é",', '"a"]}')],
  'names, all different': ['excalidraw', many(`${EX}{`, (i) => `"${i.toString(36)}":1,`, '"z":1}]}')],
  'objects of one name each': ['excalidraw', many(EX, (i) => `{"${i.toString(36)}":1},`, '{}]}')],
  'one long word': ['excalidraw', fill(`${EX}{"id":"`, 'x', '"}]}')],
  'one long word of escapes': ['excalidraw', fill(`${EX}{"id":" `, '\\"', '"}]}')],
  'an attribute of entities': ['drawio', fill(`${MX}<mxCell value="`, '&amp;', '"/></root></mxGraphModel></diagram></mxfile>')],
  'an attribute of ampersands': ['drawio', fill(`${MX}<mxCell value="`, '&', '"/></root></mxGraphModel></diagram></mxfile>')],
  'text of entities': ['drawio', fill('<mxfile><diagram>', '&amp;', '</diagram></mxfile>')],
  'attributes, all different': ['drawio', many(`${MX}<mxCell `, (i) => `a${i.toString(36)}="" `, '/></root></mxGraphModel></diagram></mxfile>')],
  'attributes of short words': ['drawio', many(`${MX}<mxCell `, (i) => `a${(i % 1000).toString(36)}="é${i}" `, '/></root></mxGraphModel></diagram></mxfile>')],
  'comments between letters': ['freemind', fill('<map><node TEXT="a">', 'x<!---->', '</node></map>')],
  'cdata': ['freemind', fill('<map><node TEXT="a">', '<![CDATA[]]>', '</node></map>')],
  'elements of many names': ['opml', many('<opml><body>', (i) => `<a b${i.toString(36)}="" c${i.toString(36)}="" d="" e="" f=""/>`, '</body></opml>')],
  'points of a hand': ['excalidraw', fill(`${EX}{"type":"freedraw","points":[`, '[12.3456789012,45.678901234],', '[1,2]]}]}')],
  'points of a line': ['excalidraw', fill(`${EX}{"type":"line","roundness":{"type":2},"angle":1,"points":[`, '[12.3456789012,45.678901234],[9,8],', '[1,2]]}]}')],
  'points of a turned hand': ['excalidraw', fill(`${EX}{"type":"freedraw","angle":1,"points":[`, '[12.3456789012,45.678901234],', '[1,2]]}]}')],
  elements: ['opml', fill('<opml><body>', '<a/>', '</body></opml>')],
  'points of a draw.io line': ['drawio', fill(`${MX}<mxCell id="2" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint as="sourcePoint"/><mxPoint x="900" as="targetPoint"/><Array as="points">`, '<mxPoint x="12.345678" y="45.678901"/>', '</Array></mxGeometry></mxCell></root></mxGraphModel></diagram></mxfile>')],
  'words of many marks': ['drawio', fill(`${MX}<mxCell id="2" vertex="1" parent="1" style="html=1" value="`, '&lt;b&gt;a&lt;br&gt;', '"><mxGeometry width="90" height="90" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>')],
  'names that stand for long words': ['drawio', fill(`${MX}<object id="p" label="p" a="${'x'.repeat(1000)}"><mxCell vertex="1" parent="1"><mxGeometry width="90" height="90"/></mxCell></object>`, `<object placeholders="1" label="${'%a%'.repeat(21000)}"><mxCell vertex="1" parent="p"><mxGeometry width="90" height="90"/></mxCell></object>`, '</root></mxGraphModel></diagram></mxfile>')],
  'names nothing says, deep in groups': ['drawio', fill(`${MX}${Array.from({ length: 99 }, (_, i) => `<object id="d${i}" label="d" b${i}=""><mxCell vertex="1" parent="${i ? `d${i - 1}` : 1}"/></object>`).join('')}`, `<object placeholders="1" label="${Array.from({ length: 30000 }, (_, k) => `%${k.toString(36)}%`).join('')}"><mxCell vertex="1" parent="d98"><mxGeometry width="90" height="90"/></mxCell></object>`, '</root></mxGraphModel></diagram></mxfile>')],
  'labels of one line': ['drawio', many(`${MX}<mxCell id="a" vertex="1"><mxGeometry width="90" height="90"/></mxCell><mxCell id="b" vertex="1"><mxGeometry x="300" width="90" height="90"/></mxCell><mxCell id="e" edge="1" source="a" target="b"/>`, (i) => `<mxCell value="w${i}" vertex="1" parent="e"><mxGeometry x="${(i % 19 - 9) / 10}" relative="1"/></mxCell>`, '</root></mxGraphModel></diagram></mxfile>')],
  'styles': ['drawio', fill(`${MX}<mxCell vertex="1" style="`, 'a;b=1;c', '"><mxGeometry width="9" height="9"/></mxCell></root></mxGraphModel></diagram></mxfile>')],
  'styles, all different': ['drawio', many(`${MX}<mxCell vertex="1" style="`, (i) => `${i.toString(36)};`, '"><mxGeometry width="9" height="9"/></mxCell></root></mxGraphModel></diagram></mxfile>')],
  'an outline of lines': ['outline', fill('- a\n', '- b\n')],
  'an outline of empty lines': ['outline', fill('- a\n', '\n')],
  'mermaid lines': ['mermaid', fill('flowchart LR\n', 'a-->b\n')],
  'mermaid one line': ['mermaid', fill('flowchart LR\n', 'a')],
  'plantuml lines': ['plantuml', fill('@startuml\n', '[a]\n', '\n@enduml')],
  'plantuml empty lines': ['plantuml', fill('@startuml\n', '\n', '\n@enduml')],
  'plantuml comments': ['plantuml', fill('@startuml\n', "/''/", '\n@enduml')],
  'dot words': ['dot', fill('digraph {', 'a ', '}')],
  'dot marks': ['dot', fill('digraph {', ';', '}')],
  'dot nested': ['dot', fill('digraph {', '{')],
  'csv rows': ['lucid', fill('Id,Name,Line Source,Line Destination\n', '1,2\n')],
  'csv cells': ['lucid', fill('Id,Name,Line Source,Line Destination\n', `${','.repeat(9990)}\n`)],
  'csv empty rows': ['lucid', fill('Id,Name,Line Source,Line Destination\n', '\n')],
  'a packed tldraw stroke': ['tldraw', fill(`${TL}{"typeName":"shape","id":"shape:a","type":"draw","props":{"segments":[{"path":"`, 'AEkAwAAA', '"}]}}]}')],
  'points of a tldraw stroke': ['tldraw', fill(`${TL}{"typeName":"shape","id":"shape:a","type":"draw","props":{"segments":[{"points":[`, '{"x":12.34,"y":5,"z":0.5},', '{"x":1,"y":2}]}]}}]}')],
  'paragraphs of a tldraw text': ['tldraw', fill(`${TL}{"typeName":"shape","id":"shape:a","type":"text","props":{"richText":{"type":"doc","content":[`, '{"type":"paragraph"},', '{"type":"text","text":"a"}]}}}]}')],
  'a packed page': ['drawio', (size) => { const packed = deflateRawSync(Buffer.alloc(15 * 1048576, 'a')).toString('base64'); return fill(`<mxfile><diagram>${packed}</diagram><diagram>`, 'A', '</diagram></mxfile>')(size) }],
  'a Word file of words': ['document', () => word(many('<w:document>', (i) => `<w:p><w:t>${(i * 7919 % 99991).toString(36)}</w:t></w:p>`, '</w:document>'))],
  'a Word file of one paragraph': ['document', () => word(many('<w:document><w:p>', (i) => `<w:t>&lt;${(i * 7919 % 99991).toString(36)}</w:t>`, '</w:p></w:document>'))],
  'a text file': ['document', fill('a', 'é ')],
  'a PDF of pages': ['document', fill('%PDF-1.7\n', '<</Type/Pages/Count 9>>')],
  'a PDF of streams that break': ['document', fill('%PDF-1.7\n', broken())],
  'an XMind file of lists': ['xmind', () => writeZip([{ name: 'content.json', data: Buffer.alloc(15 * 1048576, '[') }])],
}

if (process.argv[2] === '--names') console.log(JSON.stringify(Object.keys(FILES)))
else if (process.argv[2]) {
  const [format, make] = FILES[process.argv[2]]
  const bytes = make(Number(process.argv[3] ?? 20) * 1048576)
  const base = process.resourceUsage().maxRSS / 1024
  const from = performance.now()
  let said
  try { const model = format === 'document' ? sourceOf(format, bytes, { maxBytes: bytes.length }) : readDiagram(format, bytes, { maxBytes: bytes.length }); said = `read: ${model.notes?.length ?? model.kind ?? 'a mind map'}` } catch (error) { said = error.message }
  console.log(JSON.stringify({ base: Math.round(base), peak: Math.round(process.resourceUsage().maxRSS / 1024 - base), ms: Math.round(performance.now() - from), said: said.slice(0, 90) }))
}
