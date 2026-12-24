// A presentation as a PowerPoint file (.pptx), in plain JavaScript: the one PPTX path for every
// download, in the browser (Export in the slate menu) and on the server for agents
// (exports.presentation, format pptx). Each slide is a step: its picture (the page the PDF draws, a
// PNG or a JPEG) filling a 16:9 slide, the step's words as real text where the picture does not
// already hold them, and the step's speaker notes on its notes page, where PowerPoint, Keynote and
// Google Slides show them in presenter view. Nothing else is added: no footer, no mark.
// The file is a zip of XML parts, stored (pictures do not pack, the XML is small), so it needs no
// compression library on either side. Given the same slides and date, the bytes are the same.
//
// Everything lives inside pptxBuilder(), which reads nothing from outside itself (no imports, no
// module-level names): the server builds a file in a worker thread from pptxBuilder's own source
// (server/common/pptx-worker.mjs), so a big deck never holds the app's event loop. Keep it that way:
// scripts/presentation-pptx.test.mjs evaluates the source on its own and refuses any outside name.

export function pptxBuilder() {
  const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  // Points to EMU (English Metric Units, PowerPoint's own): 12,700 to the point.
  const EMU = 12700
  // The most text one slide's caption or notes carries into the file.
  const MAX_SLIDE_TEXT = 4000

  const isJpeg = (bytes) => bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const isPng = (bytes) => bytes.length > 7 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47

  // XML text: the five escapes, and no character XML 1.0 forbids (a control character would make
  // PowerPoint refuse the whole file).
  // eslint-disable-next-line no-control-regex
  const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
  const xmlText = (value) =>
    String(value ?? '')
      .slice(0, MAX_SLIDE_TEXT)
      .replace(FORBIDDEN, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')

  const encoder = new TextEncoder()
  const utf8 = (text) => encoder.encode(text)

  // ---- zip (stored entries) -------------------------------------------------------------------

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    return table
  })()

  function crc32(bytes) {
    let c = 0xffffffff
    for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }

  function dosTime(date) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(Date.UTC(1980, 0, 1))
    const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2)
    const day = ((Math.min(2107, Math.max(1980, d.getUTCFullYear())) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()
    return { time, day }
  }

  /** A zip of these entries ([{ name, data: Uint8Array }]), stored, not packed. */
  function storedZip(entries, { at = null } = {}) {
    const { time, day } = dosTime(at)
    const parts = []
    const central = []
    let offset = 0
    for (const entry of entries) {
      const name = utf8(entry.name)
      const data = entry.data
      const crc = crc32(data)
      const local = new Uint8Array(30 + name.length)
      const lv = new DataView(local.buffer)
      lv.setUint32(0, 0x04034b50, true)
      lv.setUint16(4, 20, true)
      lv.setUint16(6, 0x0800, true) // names are UTF-8
      lv.setUint16(8, 0, true) // stored
      lv.setUint16(10, time, true)
      lv.setUint16(12, day, true)
      lv.setUint32(14, crc, true)
      lv.setUint32(18, data.length, true)
      lv.setUint32(22, data.length, true)
      lv.setUint16(26, name.length, true)
      lv.setUint16(28, 0, true)
      local.set(name, 30)
      const head = new Uint8Array(46 + name.length)
      const cv = new DataView(head.buffer)
      cv.setUint32(0, 0x02014b50, true)
      cv.setUint16(4, 20, true)
      cv.setUint16(6, 20, true)
      cv.setUint16(8, 0x0800, true)
      cv.setUint16(10, 0, true)
      cv.setUint16(12, time, true)
      cv.setUint16(14, day, true)
      cv.setUint32(16, crc, true)
      cv.setUint32(20, data.length, true)
      cv.setUint32(24, data.length, true)
      cv.setUint16(28, name.length, true)
      cv.setUint32(42, offset, true)
      head.set(name, 46)
      parts.push(local, data)
      central.push(head)
      offset += local.length + data.length
    }
    const centralSize = central.reduce((sum, part) => sum + part.length, 0)
    const end = new Uint8Array(22)
    const ev = new DataView(end.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(8, entries.length, true)
    ev.setUint16(10, entries.length, true)
    ev.setUint32(12, centralSize, true)
    ev.setUint32(16, offset, true)
    const all = [...parts, ...central, end]
    const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0))
    let at2 = 0
    for (const part of all) {
      out.set(part, at2)
      at2 += part.length
    }
    return out
  }

  // ---- the parts of a presentation ------------------------------------------------------------

  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const CT = 'application/vnd.openxmlformats-officedocument.presentationml'
  const ROOT = `xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"`

  const rels = (list) =>
    `${XML}<Relationships xmlns="${PKG_REL}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`

  const THEME_COLORS = [
    ['dk1', '<a:sysClr val="windowText" lastClr="000000"/>'], ['lt1', '<a:sysClr val="window" lastClr="FFFFFF"/>'],
    ['dk2', '<a:srgbClr val="1F2937"/>'], ['lt2', '<a:srgbClr val="F3F4F6"/>'],
    ['accent1', '<a:srgbClr val="2563EB"/>'], ['accent2', '<a:srgbClr val="F59E0B"/>'], ['accent3', '<a:srgbClr val="10B981"/>'],
    ['accent4', '<a:srgbClr val="EF4444"/>'], ['accent5', '<a:srgbClr val="8B5CF6"/>'], ['accent6', '<a:srgbClr val="14B8A6"/>'],
    ['hlink', '<a:srgbClr val="2563EB"/>'], ['folHlink', '<a:srgbClr val="7C3AED"/>'],
  ]
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const line = (w) => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr">${solid}<a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>`
  const THEME = `${XML}<a:theme xmlns:a="${NS_A}" name="Slatebox"><a:themeElements>`
    + `<a:clrScheme name="Slatebox">${THEME_COLORS.map(([n, c]) => `<a:${n}>${c}</a:${n}>`).join('')}</a:clrScheme>`
    + '<a:fontScheme name="Slatebox"><a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>'
    + '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'
    + `<a:fmtScheme name="Slatebox"><a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst>`
    + `<a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst>`
    + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
    + `<a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst></a:fmtScheme>`
    + '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>'

  const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
    + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
  const MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'

  const MASTER = `${XML}<p:sldMaster ${ROOT}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld>`
    + `${MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>`
    + '<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>'
  const LAYOUT = `${XML}<p:sldLayout ${ROOT} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`

  // The notes master and a notes page: the slide's picture above, the notes below (placeholders the
  // apps fill from the master; the notes page carries the words).
  const notesPlaceholder = (id, name, type, idx, [x, y, cx, cy], body = '') =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"${type === 'sldImg' ? ' noRot="1" noChangeAspect="1"' : ''}/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx != null ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr>`
    + `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`
    + (type === 'sldImg' ? '' : `<p:txBody><a:bodyPr/><a:lstStyle/>${body || '<a:p><a:endParaRPr lang="en-US"/></a:p>'}</p:txBody>`)
    + '</p:sp>'
  const NOTES_W = 6858000
  const NOTES_H = 9144000
  const NOTES_IMG = [381000, 685800, 6096000, 3429000]
  const NOTES_BODY = [685800, 4400550, 5486400, 3600450]
  const NOTES_MASTER = `${XML}<p:notesMaster ${ROOT}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}`
    + notesPlaceholder(2, 'Slide Image Placeholder 1', 'sldImg', 1, NOTES_IMG)
    + notesPlaceholder(3, 'Notes Placeholder 2', 'body', 2, NOTES_BODY)
    + `</p:spTree></p:cSld>${MAP}<p:notesStyle><a:lvl1pPr marL="0" algn="l"><a:defRPr sz="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`

  // Words as paragraphs: one per line the person wrote (blank lines kept as empty paragraphs).
  const paragraphs = (text, run = '') => {
    const lines = String(text ?? '').slice(0, MAX_SLIDE_TEXT).replace(/\r\n?/g, '\n').split('\n')
    return lines.map((l) => (l ? `<a:p><a:r><a:rPr lang="en-US"${run}/><a:t>${xmlText(l)}</a:t></a:r></a:p>` : '<a:p><a:endParaRPr lang="en-US"/></a:p>')).join('')
  }

  const notesSlide = (notes) => `${XML}<p:notes ${ROOT}><p:cSld><p:spTree>${EMPTY_TREE}`
    + notesPlaceholder(2, 'Slide Image Placeholder 1', 'sldImg', null, NOTES_IMG)
    + notesPlaceholder(3, 'Notes Placeholder 2', 'body', 1, NOTES_BODY, paragraphs(notes))
    + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>'

  // A slide: its picture over the whole slide (alt text: the step's words, so a screen reader says
  // them; one that comes as two, a JPEG and the see-through PNG over it, is one group), and, when
  // the picture does not hold the step's words, a caption as real, editable text along the bottom.
  function slideXml({ name, width, height, kicker, caption, captionAsText, index, over }) {
    const words = [kicker, caption].map((part) => String(part ?? '').trim()).filter(Boolean)
    const alt = words.join(': ') || `Step ${index + 1}`
    const place = `<a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/>`
    const pic = (id, rel, title, words) => `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${xmlText(title)}" descr="${xmlText(words)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
      + `<p:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>`
      + `<p:spPr><a:xfrm>${place}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    const picture = !over ? pic(2, 'rId2', name, alt)
      : `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="4" name="${xmlText(name)}" descr="${xmlText(alt)}"/><p:cNvGrpSpPr><a:grpSpLocks noChangeAspect="1"/></p:cNvGrpSpPr><p:nvPr/></p:nvGrpSpPr>`
        + `<p:grpSpPr><a:xfrm>${place}<a:chOff x="0" y="0"/><a:chExt cx="${width}" cy="${height}"/></a:xfrm></p:grpSpPr>`
        + `${pic(2, 'rId2', `${name}, picture`, '')}${pic(5, 'rId4', `${name}, words and lines`, '')}</p:grpSp>`
    let text = ''
    if (captionAsText && words.length) {
      const band = Math.round(height * 0.16)
      const margin = Math.round(height * 0.03)
      const body = (kicker ? paragraphs(String(kicker).trim(), ' sz="1400" b="1"') : '') + (caption ? paragraphs(String(caption).trim(), ' sz="2400"') : '')
      text = `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Caption"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
        + `<p:spPr><a:xfrm><a:off x="${margin}" y="${height - band - margin}"/><a:ext cx="${width - 2 * margin}" cy="${band}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`
        + '<a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="88000"/></a:srgbClr></a:solidFill></p:spPr>'
        + `<p:txBody><a:bodyPr wrap="square" lIns="182880" tIns="91440" rIns="182880" bIns="91440" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/>${body}</p:txBody></p:sp>`
    }
    return `${XML}<p:sld ${ROOT}><p:cSld name="${xmlText(alt.slice(0, 200))}"><p:spTree>${EMPTY_TREE}${picture}${text}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  }

  const isoDate = (date) => (date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(0)).toISOString().replace(/\.\d{3}Z$/, 'Z')

  /**
   * The slides as a .pptx file.
   * @param {Array<{size: [number, number], png: Uint8Array|ArrayBuffer, kicker?: string, caption?: string, over?: Uint8Array, notes?: string, captionAsText?: boolean}>} slides
   *   size: the slide in points (every slide takes the first one's size); png: a PNG or JPEG of the
   *   whole slide; over: a see-through PNG that belongs on top of it; captionAsText: put the kicker
   *   and caption on the slide as real text (when the picture does not already show them); notes: the
   *   speaker notes.
   * @param {{title?: string, date?: Date}} [meta]
   * @returns {Uint8Array}
   */
  function picturesToPptx(slides, { title = '', date = null } = {}) {
    if (!Array.isArray(slides) || !slides.length) throw new Error('A presentation needs at least one slide.')
    const [pw, ph] = slides[0].size
    const width = Math.round(pw * EMU)
    const height = Math.round(ph * EMU)
    const entries = []
    const add = (name, data) => entries.push({ name, data: typeof data === 'string' ? utf8(data) : data })
    const kinds = new Set()
    const slideParts = slides.map((slide, i) => {
      const bytes = slide.png instanceof Uint8Array ? slide.png : new Uint8Array(slide.png)
      const ext = isJpeg(bytes) ? 'jpeg' : isPng(bytes) ? 'png' : null
      if (!ext) throw new Error('A slide\'s picture is a PNG or a JPEG.')
      kinds.add(ext)
      if (slide.over) {
        if (!isPng(slide.over)) throw new Error('What belongs over a slide\'s picture is a PNG.')
        kinds.add('png')
      }
      return Object.assign({}, slide, { bytes, ext, n: i + 1 })
    })

    const when = isoDate(date)
    add('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + [...kinds].sort().map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`).join('')
      + `<Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentation.main+xml"/>`
      + `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.slideMaster+xml"/>`
      + `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.slideLayout+xml"/>`
      + `<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="${CT}.notesMaster+xml"/>`
      + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
      + '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
      + `<Override PartName="/ppt/presProps.xml" ContentType="${CT}.presProps+xml"/>`
      + `<Override PartName="/ppt/viewProps.xml" ContentType="${CT}.viewProps+xml"/>`
      + `<Override PartName="/ppt/tableStyles.xml" ContentType="${CT}.tableStyles+xml"/>`
      + slideParts.map(({ n }) => `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${CT}.slide+xml"/><Override PartName="/ppt/notesSlides/notesSlide${n}.xml" ContentType="${CT}.notesSlide+xml"/>`).join('')
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
      + '</Types>')
    add('_rels/.rels', `${XML}<Relationships xmlns="${PKG_REL}">`
      + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>`
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`)
    add('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>${xmlText(String(title || 'Presentation').slice(0, 200))}</dc:title><dc:creator>Slatebox</dc:creator>`
      + `<dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified></cp:coreProperties>`)
    add('docProps/app.xml', `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Slatebox</Application><Slides>${slideParts.length}</Slides><Notes>${slideParts.length}</Notes></Properties>`)

    // presentation.xml: rId1 master, rId2 notes master, rId3 theme, rId4-6 props, slides from rId10.
    add('ppt/presentation.xml', `${XML}<p:presentation ${ROOT} saveSubsetFonts="1">`
      + '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
      + '<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>'
      + `<p:sldIdLst>${slideParts.map(({ n }) => `<p:sldId id="${255 + n}" r:id="rId${9 + n}"/>`).join('')}</p:sldIdLst>`
      + `<p:sldSz cx="${width}" cy="${height}"/><p:notesSz cx="${NOTES_W}" cy="${NOTES_H}"/>`
      + '<p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>')
    add('ppt/_rels/presentation.xml.rels', rels([
      ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ['rId2', 'notesMaster', 'notesMasters/notesMaster1.xml'],
      ['rId3', 'theme', 'theme/theme1.xml'],
      ['rId4', 'presProps', 'presProps.xml'],
      ['rId5', 'viewProps', 'viewProps.xml'],
      ['rId6', 'tableStyles', 'tableStyles.xml'],
      ...slideParts.map(({ n }) => [`rId${9 + n}`, 'slide', `slides/slide${n}.xml`]),
    ]))
    add('ppt/presProps.xml', `${XML}<p:presentationPr ${ROOT}/>`)
    add('ppt/viewProps.xml', `${XML}<p:viewPr ${ROOT}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="80000"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`)
    add('ppt/tableStyles.xml', `${XML}<a:tblStyleLst xmlns:a="${NS_A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`)
    add('ppt/theme/theme1.xml', THEME)
    add('ppt/theme/theme2.xml', THEME)
    add('ppt/slideMasters/slideMaster1.xml', MASTER)
    add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]))
    add('ppt/slideLayouts/slideLayout1.xml', LAYOUT)
    add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]))
    add('ppt/notesMasters/notesMaster1.xml', NOTES_MASTER)
    add('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme2.xml']]))

    for (const slide of slideParts) {
      const { n, ext } = slide
      add(`ppt/slides/slide${n}.xml`, slideXml(Object.assign({}, slide, { name: `Step ${n}`, width, height, index: n - 1 })))
      add(`ppt/slides/_rels/slide${n}.xml.rels`, rels([
        ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
        ['rId2', 'image', `../media/image${n}.${ext}`],
        ['rId3', 'notesSlide', `../notesSlides/notesSlide${n}.xml`],
        ...(slide.over ? [['rId4', 'image', `../media/over${n}.png`]] : []),
      ]))
      add(`ppt/media/image${n}.${ext}`, slide.bytes)
      if (slide.over) add(`ppt/media/over${n}.png`, slide.over)
      add(`ppt/notesSlides/notesSlide${n}.xml`, notesSlide(slide.notes || ''))
      add(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, rels([
        ['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'],
        ['rId2', 'slide', `../slides/slide${n}.xml`],
      ]))
    }
    // [Content_Types].xml first, as Office writes it.
    return storedZip(entries, { at: date })
  }

  return { PPTX_MIME, MAX_SLIDE_TEXT, xmlText, storedZip, picturesToPptx }
}

export const { PPTX_MIME, MAX_SLIDE_TEXT, xmlText, storedZip, picturesToPptx } = pptxBuilder()
