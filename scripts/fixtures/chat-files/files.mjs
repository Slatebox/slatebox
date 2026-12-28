// Files as the programs people use write them, made here byte by byte, for the tests of attached files (chat-files*.test.mjs).
import { deflateRawSync } from 'node:zlib'
import { crc32, writeZip } from '../../../web/app/server/diagram-import/zip.mjs'

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const xml = (text) => HEAD + text
const zip = (parts) => writeZip(Object.entries(parts).map(([name, data]) => ({ name, data })), { at: new Date('2026-12-26T00:00:00Z') })
const relations = (rows) => xml(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rows.map(([id, type, target, more = '']) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${more}/>`).join('')}</Relationships>`)

// ---- Excel -----------------------------------------------------------------------------------------------------------

const STYLES = xml(`<styleSheet xmlns="${MAIN}"><numFmts count="3"><numFmt numFmtId="164" formatCode="[$€-407] #,##0.00"/><numFmt numFmtId="165" formatCode="d&quot;. &quot;mmmm yyyy"/><numFmt numFmtId="166" formatCode="[h]:mm"/></numFmts>`
  + '<cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs>'
  + `<cellXfs count="8">${[0, 14, 9, 10, 164, 165, 22, 166].map((id) => `<xf numFmtId="${id}" fontId="0" xfId="0"/>`).join('')}</cellXfs></styleSheet>`)
export const STYLE = Object.freeze({ plain: 0, date: 1, percent: 2, percent2: 3, euro: 4, longDate: 5, moment: 6, span: 7 })

/** sheets: [{ name, state?, xml }] (sheetData and what follows it), shared: the shared words, each its <si>. */
export function xlsx(sheets, { shared = [], book = '', more = {} } = {}) {
  return zip({
    '[Content_Types].xml': xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    'xl/workbook.xml': xml(`<workbook xmlns="${MAIN}" xmlns:r="${REL}">${book}<sheets>${sheets.map(({ name, state }, i) => `<sheet name="${name}" sheetId="${i + 1}"${state ? ` state="${state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': relations(sheets.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`])),
    'xl/sharedStrings.xml': xml(`<sst xmlns="${MAIN}">${shared.join('')}</sst>`),
    'xl/styles.xml': STYLES,
    ...Object.fromEntries(sheets.map(({ xml: inner }, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml(`<worksheet xmlns="${MAIN}">${inner}</worksheet>`)])),
    ...more,
  })
}

/** A budget as a treasurer keeps it: a title over the table, dates, percentages, money, a formula, merged cells, more sheets. */
export function budget() {
  const shared = ['<si><t>Bake sale 2027</t></si>', '<si><t>Item</t></si>', '<si><t>Day</t></si>', '<si><t>Share</t></si>', '<si><t>Cost</t></si>', '<si><r><t>Flour </t></r><r><rPr><b/></rPr><t>&amp; sugar</t></r><rPh sb="0" eb="1"><t>never this</t></rPh></si>', '<si><t>Kitchen</t></si>', '<si><t>Plates | cups</t></si>', '<si><t>Total</t></si>', '<si><t>Area</t></si>']
  const s = (ref, i) => `<c r="${ref}" t="s"><v>${i}</v></c>`
  const n = (ref, value, style = 0, formula = '') => `<c r="${ref}" s="${style}">${formula ? `<f>${formula}</f>` : ''}<v>${value}</v></c>`
  return xlsx([
    { name: 'Budget', xml: `<dimension ref="B2:F7"/><sheetData>`
      + `<row r="2">${s('B2', 0)}<c r="C2"/><c r="D2"/></row>`
      + `<row r="4">${s('B4', 9)}${s('C4', 1)}${s('D4', 2)}${s('E4', 3)}${s('F4', 4)}</row>`
      + `<row r="5">${s('B5', 6)}${s('C5', 5)}${n('D5', 46402, STYLE.date)}${n('E5', 0.125, STYLE.percent2)}${n('F5', '30.300000000000001', STYLE.euro)}</row>`
      + `<row r="6"><c r="B6"/>${s('C6', 7)}${n('D6', 46403.4375, STYLE.moment)}${n('E6', 0.5, STYLE.percent)}${n('F6', 12, STYLE.euro)}</row>`
      + `<row r="7">${s('B7', 8)}<c r="F7" s="4"><f>WEBSERVICE("http://169.254.169.254/")+SUM(F5:F6)</f><v>42.3</v></c></row>`
      + '</sheetData><mergeCells count="2"><mergeCell ref="B2:F2"/><mergeCell ref="B5:B6"/></mergeCells>' },
    { name: 'Helpers &amp; hours', xml: `<sheetData><row><c t="inlineStr"><is><t>Name</t></is></c><c t="inlineStr"><is><t>Hours</t></is></c><c t="inlineStr"><is><t>Paid</t></is></c></row><row><c t="str"><f>A9</f><v>Mia</v></c><c s="${STYLE.span}"><v>1.0625</v></c><c t="b"><v>1</v></c></row></sheetData>` },
    { name: 'Salaries', state: 'hidden', xml: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>secret pay</t></is></c></row></sheetData>' },
    { name: 'Empty', xml: '<sheetData/>' },
  ], { shared, more: { 'xl/vbaProject.bin': Buffer.from('macro'), 'xl/externalLinks/externalLink1.xml': xml('<externalLink/>') } })
}

/** Rows of numbers: `rows` by `columns`, as compact as a program writes them. */
export function numbersSheet(rows, columns) {
  let n = 1
  const cell = () => { n = n * 48_271 % 2_147_483_647; return `<c><v>${n % 1000}</v></c>` }
  return `<sheetData>${Array.from({ length: rows }, () => `<row>${Array.from({ length: columns }, cell).join('')}</row>`).join('')}</sheetData>`
}

// ---- Word -----------------------------------------------------------------------------------------------------------

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
export const p = (text, style = '') => `<w:p>${style && `<w:pPr>${style}</w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
export const docx = (body, more = {}) => zip({ '[Content_Types].xml': xml('<Types/>'), 'word/document.xml': xml(`<w:document ${W}><w:body>${body}</w:body></w:document>`), ...more })

export function january() {
  const cell = (inner, props = '') => `<w:tc>${props && `<w:tcPr>${props}</w:tcPr>`}${inner}</w:tc>`
  return docx([
    p('January events', '<w:pStyle w:val="Heading1"/>'),
    p('Come &lt;early&gt; &amp; bring a friend.'),
    p('Soup', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'),
    `<w:tbl><w:tblPr/><w:tr>${cell(p('Day'))}${cell(p('Event'))}${cell(p('Place'))}</w:tr><w:tr>${cell(p('January 9'))}${cell(p('Parents') + p('evening'))}${cell(p('Hall'))}</w:tr><w:tr>${cell(p('January 16, all day'), '<w:gridSpan w:val="2"/>')}${cell(p('Gym'))}</w:tr></w:tbl>`,
    '<w:p><w:r><w:t>Price: 5</w:t></w:r><w:del w:id="1"><w:r><w:delText>0 crossed out</w:delText></w:r></w:del><w:r><w:tab/><w:t>dollars</w:t></w:r><w:r><w:instrText>HYPERLINK "http://169.254.169.254/"</w:instrText></w:r></w:p>',
    '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:txbxContent><w:p><w:r><w:t>In a box</w:t></w:r></w:p></w:txbxContent></mc:Choice><mc:Fallback><w:p><w:r><w:t>In a box</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent><a:blip r:embed="rId4"/><w:t>After it</w:t></w:r></w:p>',
  ].join(''), { 'word/footnotes.xml': xml(`<w:footnotes ${W}><w:footnote>${p('Doors open at 6.')}</w:footnote></w:footnotes>`) })
}

// ---- PowerPoint -----------------------------------------------------------------------------------------------------

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="' + REL + '"'
const slide = (inner, attrs = '') => xml(`<p:sld ${A}${attrs}><p:cSld><p:spTree>${inner}</p:spTree></p:cSld></p:sld>`)
const said = (...lines) => `<p:sp><p:txBody>${lines.map((text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`
export const talk = () => zip({
  '[Content_Types].xml': xml('<Types/>'),
  'ppt/presentation.xml': xml(`<p:presentation ${A}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/><p:sldId id="258" r:id="rId3"/></p:sldIdLst></p:presentation>`),
  'ppt/_rels/presentation.xml.rels': relations([['rId1', 'slide', 'slides/slide1.xml'], ['rId2', 'slide', 'slides/slide2.xml'], ['rId3', 'slide', 'slides/slide3.xml']]),
  'ppt/slides/slide1.xml': slide(`${said('Numbers')}<a:tbl><a:tr><a:tc><a:txBody><a:p><a:r><a:t>Year</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>Members</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody><a:p><a:r><a:t>2026</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:p><a:r><a:t>412</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl>`),
  'ppt/slides/slide2.xml': slide(said('The chess club', 'Since 1998')),
  'ppt/slides/slide3.xml': slide(said('Not ready'), ' show="0"'),
  'ppt/slides/_rels/slide2.xml.rels': relations([['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml']]),
  'ppt/notesSlides/notesSlide1.xml': xml(`<p:notes ${A}>${said('Thank the sponsors', '1')}</p:notes>`),
})

// ---- PDF ------------------------------------------------------------------------------------------------------------

// A page that is one picture, as a scanner writes it; locked: as a program with a password does.
export function pdf({ pages = 1, locked = false } = {}) {
  const parts = ['%PDF-1.6\n%\xe2\xe3\xcf\xd3\n']
  const at = []
  const object = (n, body) => { at[n] = Buffer.byteLength(parts.join(''), 'latin1'); parts.push(`${n} 0 obj\n${body}\nendobj\n`) }
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Kids [${Array.from({ length: pages }, () => '3 0 R').join(' ')}] /Count ${pages} >>`)
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>')
  object(4, '<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4 >>\nstream\n\x00\xff\xff\x00\nendstream')
  object(5, '<< /Length 30 >>\nstream\nq 595 0 0 842 0 0 cm /Im0 Do Q\nendstream')
  if (locked) object(6, `<< /Filter /Standard /V 4 /R 4 /Length 128 /P -3904 /O <${'ab'.repeat(32)}> /U <${'cd'.repeat(32)}> >>`)
  const start = Buffer.byteLength(parts.join(''), 'latin1')
  parts.push(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length} /Root 1 0 R${locked ? ' /Encrypt 6 0 R /ID [<00> <00>]' : ''} >>\nstartxref\n${start}\n%%EOF\n`)
  return Buffer.from(parts.join(''), 'latin1')
}

/** What Word and Excel make of a file with a password: an old-style container with the file, packed and locked, in it. */
export const lockedOffice = () => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504), Buffer.from('EncryptionInfo\0EncryptedPackage\0', 'utf16le'), Buffer.alloc(512, 7)])
export const oldOffice = () => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504), Buffer.from('Workbook\0', 'utf16le'), Buffer.alloc(512)])

// ---- bombs -----------------------------------------------------------------------------------------------------------

/** A Word file whose one part says it is small and unpacks to `bytes` spaces, or says its real size. */
export function bomb({ bytes = 40 * 1024 * 1024, honest = false } = {}) {
  const inside = Buffer.alloc(bytes, 32)
  const packed = deflateRawSync(inside, { level: 9 })
  const size = honest ? inside.length : packed.length * 100
  const name = Buffer.from('word/document.xml')
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(crc32(inside), 14)
  local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(name.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10)
  central.writeUInt32LE(crc32(inside), 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(size, 24); central.writeUInt16LE(name.length, 28)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(local.length + name.length + packed.length, 16)
  return Buffer.concat([local, name, packed, central, name, end])
}
export const zipOf = zip
