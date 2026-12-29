// A file drawn while a font was still on its way had its words in another font, broken and centered for that one: a style's fonts
// are asked for as its notes are drawn, and a person can press Download before they are here.
import { fontsSettled } from '../../api/common/settled-sizes.mjs'
import { loadSlateFaces } from '../components/presentations/slateFaces.mjs'

/** How long a file waits for its fonts: one that cannot be had leaves its words in the font they have on the screen. */
const LETTERS_MS = 12000

/** Resolves once the fonts of the slate's notes are here and their lines are broken in them. only: the ids of the notes that are drawn, when not all are. */
export async function lettersIn(engine, only = null) {
  if (!globalThis.document?.fonts) return
  const nodes = (engine?.nodes?.allNodes ?? []).filter((node) => !only || only.has(node?.options?.id)).map(({ options }) => ({ options }))
  // (the engine's own wait too: until its stylesheet is read, the page knows no such font to wait for)
  const all = async () => {
    if (!only) await Promise.resolve(engine?.loadAllFonts?.()).catch(() => {})
    await loadSlateFaces({ nodes }, { timeoutMs: LETTERS_MS })
  }
  let timer = null
  await Promise.race([all().catch(() => {}), new Promise((resolve) => { timer = setTimeout(resolve, LETTERS_MS) })])
  clearTimeout(timer)
  await fontsSettled()
}
