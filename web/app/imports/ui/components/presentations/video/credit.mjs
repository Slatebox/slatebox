// Whose pictures a step shows, written into a video. On a page this is a small line with addresses in it; nobody can press an address
// in a video, and three of them would cover what the step says. So here it is the title, who made it, whose collection it is from and
// the license, a long title made shorter, the maker and the license never. All of it, addresses too, is in the dialog, to put
// under the video where it is posted (VideoSheet.jsx).
import { sharedCredits } from '../../../../api/common/picture-credit.mjs'
import { linesIn } from './paint.mjs'

/** How large it is written, how small it may get, and how high a line of it is, in its size. */
const SIZE = 11, LEAST = 8, LINE = 1.3
/** At the foot of a wide picture it has no more lines than this. */
const LINES = 3
/** How long it may get before titles are made shorter: as long as there is room for. */
const LONG = [Infinity, 600, 500, 400, 320, 260, 200, 0]
const face = (size) => `400 ${size}px system-ui, sans-serif`

/** Pictures' credits (picture-credit.mjs) as a video says them: without addresses, what they share said once. most: longer than that, titles are made shorter */
export const shortCredits = (credits, most = Infinity) => sharedCredits(credits.map((one) => String(one ?? '').replace(/ · https?:\/\/\S+$/, '')), { most }).replace(/ \(https?:\/\/[^\s)]+\)/g, '')

/**
 * credits: of the step's pictures; page: { w, h }
 * above: how much of a narrow picture's top is free: there it stands over everything the step shows. 0 in a wide one: there it stands
 *   at the right of the foot, over what is `below`
 * → { size, lines, y: each line's lower edge }, in the page's pixels
 */
export function creditIn(pen, credits, { page, above = 0, below = 0 }) {
  // (in a narrow one the little mark may stand at the left of the same place: closing.mjs markOver)
  const most = above ? page.w - 72 : page.w * 0.6, high = above ? above - 14 : LINES * LINE * SIZE + 1
  let size = SIZE, lines = []
  const fits = () => lines.length * size * LINE <= high
  for (; ; size -= 1) {
    pen.font = face(size)
    for (const letters of LONG) { lines = linesIn(pen, `Pictures: ${shortCredits(credits, letters)}`, most); if (fits()) break }
    if (fits() || size <= LEAST) break
  }
  const foot = above ? above - 8 : page.h - 10 - below
  return { size, lines, y: lines.map((_, k) => foot - (lines.length - 1 - k) * size * LINE) }
}

/** color, ground: the slate's own, for the words and for a breath of it round them, where a picture fills the frame */
export function writeCredit(pen, credits, { page, scale, above, below, color, ground }) {
  if (!credits?.length) return
  pen.save(); pen.setTransform(scale, 0, 0, scale, 0, 0); pen.globalAlpha = 0.75; pen.fillStyle = color; pen.textAlign = 'right'; pen.textBaseline = 'bottom'
  pen.shadowColor = ground; pen.shadowBlur = 5 * scale
  const { lines, y } = creditIn(pen, credits, { page, above, below })
  lines.forEach((line, k) => pen.fillText(line, page.w - 16, y[k]))
  pen.restore()
}

/** Every credit of a presentation once, whole, to put under the video where it is posted; '' where no picture asks for one. */
export const creditsToPost = (steps) => { const all = [...new Set(steps.flatMap(({ credits }) => credits ?? []))]; return all.length ? ['Pictures:', ...all].join('\n') : '' }
