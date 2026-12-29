// A file drawn while a font was still on its way had its words in another font, broken and centered for that one: a style's fonts
// are asked for as its notes are drawn, and a person can press Download before they are here.
import { fontsSettled } from '../../api/common/settled-sizes.mjs'
import { loadSlateFaces, slateFaces } from '../components/presentations/slateFaces.mjs'

/** How long a file waits for its fonts, and when it says so: one that does not come leaves its words in the font they have on the screen. */
export const LETTERS_MS = 15000
export const TELL_MS = 2000

const familyOf = (options) => String(options?.fontFamily || '').split(',')[0].replace(/['"]/g, '').trim()
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])

// A font of the person's own computer: words in it are as wide as it is, whatever stands behind it (the engine tells them so too).
function onDevice(family) {
  const ink = document.createElement('canvas').getContext?.('2d')
  if (!ink) return false
  const width = (list) => { ink.font = `72px ${list}`; return ink.measureText('mmMwWLliI0&@').width }
  return ['serif', 'monospace'].some((other) => width(`'${family}', ${other}`) !== width(other))
}

const isDeclared = (family) => { let known = false; document.fonts.forEach((face) => { known ||= familyOf({ fontFamily: face.family }).toLowerCase() === family.toLowerCase() }); return known }

/** What the notes ask of their fonts: { family, font: the weight and slant of their words, letters }. A bold face is a file of its own, and so is a script. */
function asksOf(nodes) {
  const asks = new Map()
  for (const { options = {} } of nodes) {
    const family = familyOf(options)
    if (!family) continue
    // (a paragraph may have a weight of its own)
    for (const [i, words] of String(options.text ?? '').split('\n').entries()) {
      if (!words.trim()) continue
      const [font] = slateFaces({ nodes: [{ options: { ...options, fontWeight: options.textLines?.[i]?.weight ?? options.fontWeight } }] }, { has: () => true }), ask = asks.get(font) ?? { family, font, letters: new Set() }
      for (const letter of options.textTransform ? words + words.toUpperCase() + words.toLowerCase() : words) ask.letters.add(letter)
      asks.set(font, ask)
    }
  }
  return [...asks.values()].map((ask) => ({ ...ask, letters: [...ask.letters].join('') }))
}

/** Whether the page still lacks a file these words need: it is on its way, or it did not come. (A font of the person's computer needs none.) */
async function notHere({ family, font, letters }) {
  // (letters that are here are given at once)
  if (isDeclared(family)) return Promise.race([document.fonts.load(font, letters).then(() => false, () => true), new Promise((resolve) => { setTimeout(resolve, 100, true) })])
  try { return !onDevice(family) && Boolean(await globalThis.SLATEBOX_FONTS?.(family)) } catch { return false }
}

/** What the window says while it waits for these fonts, and of a file they came too late for ('' when there are none). */
export const fontsAwaitedWords = (names) => `Still waiting for the font${names.length > 1 ? 's' : ''} ${listed(names)}.`
export const fontsLateWords = (names) => (!names?.length ? ''
  : names.length > 1 ? `The fonts ${listed(names)} did not arrive, so their words are in other fonts.` : `The font ${names[0]} did not arrive, so its words are in another font.`)

/**
 * Resolves once the fonts of the slate's notes are here and their lines are broken in them, with the names of those that did not come.
 * only: the ids of the notes that are drawn, when not all are. wait: who waits for it (slatePictures's): { signal, onWait }; onWait hears
 * { fonts: names } once they take long, and null when that is over; signal stops it with an error that is .canceled.
 */
export async function lettersIn(engine, only = null, { wait = null, limitMs = LETTERS_MS, tellMs = TELL_MS } = {}) {
  if (!globalThis.document?.fonts) return []
  const nodes = (engine?.nodes?.allNodes ?? []).filter((node) => !only || only.has(node?.options?.id)).map(({ options }) => ({ options }))
  const asks = asksOf(nodes)
  const missing = async () => { const none = await Promise.all(asks.map(notHere)); return [...new Set(asks.filter((_, i) => none[i]).map(({ family }) => family))] }
  // The engine's own wait first: until its stylesheet is read, the page knows no such font to wait for.
  const all = (async () => {
    if (!only) await Promise.resolve(engine?.loadAllFonts?.()).catch(() => {})
    await loadSlateFaces({ nodes }, { timeoutMs: limitMs })
    await Promise.all(asks.filter(({ family }) => isDeclared(family)).map(({ font, letters }) => document.fonts.load(font, letters).catch(() => {})))
  })().catch(() => {})
  const timers = []
  const after = (ms) => new Promise((resolve) => { timers.push(setTimeout(resolve, ms)) })
  let telling = false, over = false, stop = null
  const canceled = new Promise((_, reject) => {
    stop = () => reject(Object.assign(new Error('Canceled.'), { canceled: true }))
    if (wait?.signal?.aborted) stop()
    wait?.signal?.addEventListener('abort', stop, { once: true })
  })
  canceled.catch(() => {})
  try {
    if (wait?.onWait) after(tellMs).then(missing).then((fonts) => { if (fonts.length && !over) { telling = true; wait.onWait({ fonts }) } })
    await Promise.race([all, after(limitMs), canceled])
    const late = await missing()
    if (!late.length) await Promise.race([fontsSettled(), canceled])
    return late
  } finally {
    over = true
    timers.forEach(clearTimeout)
    wait?.signal?.removeEventListener('abort', stop)
    if (telling) wait.onWait(null)
  }
}
