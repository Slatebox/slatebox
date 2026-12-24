// The faces a slate's notes are written in, loaded before the engine draws them. The engine wraps a
// note's words (and grows a plain note to fit them) with the face it has when the note is drawn: a
// face still loading measures as the fallback, so the same slate wrapped one way on the canvas and
// another in the player. The canvas (createSlate) and the player (livePresenter, also the site's
// player) both wait here, so both draw every note in its own face and wrap its words the same way.
//
// Faces the page declares itself (its own @font-face: the app's and the site's fonts.css), and the families this
// server keeps in stylesheets of their own (globalThis.SLATEBOX_FONTS, imports/api/client/hostFonts.mjs), are waited for;
// nothing is fetched from a font host. A face that does not arrive within `timeoutMs` is not waited for any longer.

const familyOf = (value) => String(value || '').split(',')[0].replace(/['"]/g, '').trim()

const notesOf = (slateJSON) => {
  let json = slateJSON
  if (typeof json === 'string') {
    try { json = JSON.parse(json) } catch { return [] }
  }
  return json?.nodes || []
}

/** The font shorthands (style, weight, family) the slate's notes are drawn in, among `declared` families. */
export function slateFaces(slateJSON, declared) {
  const wanted = new Set()
  for (const node of notesOf(slateJSON)) {
    const o = node?.options || {}
    const family = familyOf(o.fontFamily)
    if (!family || !declared.has(family.toLowerCase())) continue
    // The weight and style the engine draws with (Node.textWeight): "bold", or a weight of its own, whose letters are a
    // file of their own and as wide as they are; a design's words measured in another weight broke in other places.
    const weight = o.fontWeight === 'bold' || (/^[1-9]00$/.test(String(o.fontWeight ?? '')) && Number(o.fontWeight) !== 400) ? `${o.fontWeight} ` : ''
    wanted.add(`${o.fontStyle === 'italic' ? 'italic ' : ''}${weight}16px "${family}"`)
  }
  return [...wanted]
}

/** How many of the page's font faces have loaded, or -1 when the page cannot say. */
export function facesLoaded(doc) {
  try {
    if (typeof doc?.fonts?.forEach !== 'function') return -1
    let n = 0
    doc.fonts.forEach((face) => { if (face?.status === 'loaded') n += 1 })
    return n
  } catch {
    return -1
  }
}

/**
 * Add the stylesheets of the families the slate's notes use that the page does not declare and this server has
 * (SLATEBOX_FONTS). Resolves once each has been read, or could not be: its faces are then declared like any other.
 */
async function addHostFaces(slateJSON, declared, doc) {
  const host = globalThis.SLATEBOX_FONTS
  if (typeof host !== 'function' || !doc.head || !doc.createElement) return
  const families = new Set(notesOf(slateJSON).map((node) => familyOf(node?.options?.fontFamily)).filter((f) => f && !declared.has(f.toLowerCase())))
  await Promise.all([...families].map(async (family) => {
    const href = await host(family)
    if (!href) return
    await new Promise((resolve) => {
      const link = doc.createElement('link')
      link.rel = 'stylesheet'
      link.crossOrigin = 'anonymous'
      link.href = href
      link.onload = () => { declared.add(family.toLowerCase()); resolve() }
      link.onerror = () => { link.remove(); resolve() }
      doc.head.appendChild(link)
    })
  }))
}

/** The slate's letters that no Latin file holds, by font: the other scripts come in files of their own. */
const otherLetters = (slateJSON) => {
  const seen = new Set()
  for (const node of notesOf(slateJSON)) for (const ch of String(node?.options?.text ?? '')) if (ch > '\u00ff') seen.add(ch)
  return [...seen].slice(0, 200).join('')
}

/**
 * Load the declared faces `slateJSON`'s notes use; resolves when they are in (or after `timeoutMs`), with how many of
 * the page's faces have loaded by then (facesLoaded: the player tells a face that came in later from these).
 */
export async function loadSlateFaces(slateJSON, { doc = globalThis.document, timeoutMs = 3000 } = {}) {
  const fonts = doc?.fonts
  if (!fonts || typeof fonts.load !== 'function' || typeof fonts.forEach !== 'function') return -1
  const declared = new Set()
  try {
    fonts.forEach((face) => declared.add(familyOf(face?.family).toLowerCase()))
  } catch {
    return -1
  }
  const others = otherLetters(slateJSON)
  const all = async () => {
    const load = (font) => Promise.all([fonts.load(font), others && fonts.load(font, others)]).catch(() => null)
    const here = slateFaces(slateJSON, declared)
    await Promise.all([
      ...here.map(load),
      addHostFaces(slateJSON, declared, doc).then(() => Promise.all(slateFaces(slateJSON, declared).filter((font) => !here.includes(font)).map(load))),
    ])
  }
  let timer = null
  await Promise.race([
    all().catch(() => null),
    new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs) }),
  ])
  clearTimeout(timer)
  return facesLoaded(doc)
}

/** The weights a slate's words are drawn in beyond the note's own: a note's rich text sets semibold and bold runs. */
const WARM_WEIGHTS = ['', '600 ', 'bold ']

/**
 * Ask for every declared face the slate's notes use, in every weight their words may take (normal, semibold, bold;
 * italic where a note is italic), all at once and without waiting: the player's own waits (loadSlateFaces, then the
 * engine's loadAllFonts) then find them in, instead of fetching the bold faces only after the regular ones.
 * → the font shorthands asked for.
 */
export function warmSlateFaces(slateJSON, { doc = globalThis.document } = {}) {
  const fonts = doc?.fonts
  if (!fonts || typeof fonts.load !== 'function' || typeof fonts.forEach !== 'function') return []
  const declared = new Set()
  try {
    fonts.forEach((face) => declared.add(familyOf(face?.family).toLowerCase()))
  } catch {
    return []
  }
  const asked = new Set()
  for (const font of slateFaces(slateJSON, declared)) {
    asked.add(font)
    const italic = font.startsWith('italic ') ? 'italic ' : ''
    const family = font.slice(font.indexOf('16px '))
    for (const weight of WARM_WEIGHTS) asked.add(`${italic}${weight}${family}`)
  }
  for (const font of asked) Promise.resolve().then(() => fonts.load(font)).catch(() => null)
  return [...asked]
}
