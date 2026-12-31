// Which part of a slate a link's picture shows, above the strip with its name (link-card.mjs): 1200 by 630 is shown small in a chat or a post, so a whole board there is
// a page of gray lines. The whole slate when its words can be read at that size, or when a part of it would show next to nothing; else the part, as near the top left as
// may be, that holds the most whole notes and cuts the fewest. Pure: notes as a picture has them (mcp/slate-view.mjs
// slateViewModel: x, y, w, h, text, fontSize).
export const LINK_PICTURE = Object.freeze({ width: 1200, height: 564 })
/** The usual words of a picture are this large on it at least, in its pixels; and this much room stands round the notes. */
export const READABLE = 22, ROOM = 30
const NEARLY = 1.17
// What a note costs that goes on past the right or the bottom, for each it would be worth whole: it fades out there (link-card.mjs goingOn).
const CUT = 0.3
const SHAPE = LINK_PICTURE.width / LINK_PICTURE.height
// The corners looked at: as many as this along each side (a slate of thousands of notes is not looked at from each).
const CORNERS = 48, WIDTHS = [1, 0.86, 0.72]

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/** What a note's words need: a frame round other notes speaks only along its top. (Its own icon doesn't make a note a frame.) */
const wordsBox = (note, notes) => {
  const holds = notes.filter((other) => other !== note && other.text?.trim() && inside(other, note)).length
  const line = (note.fontSize || 16) * 1.6
  return holds ? { holds, x: note.x, y: note.y, w: Math.min(note.w, note.text.length * (note.fontSize || 16) * 0.62 + 24), h: Math.min(note.h, line) } : { x: note.x, y: note.y, w: note.w, h: note.h }
}
// A slate's headline: words this much larger than its usual ones, standing in its upper part. A picture may show this much
// more of a slate than its usual words ask for, to hold the headline whole.
const LARGER = 1.3, UPPER = 0.4, WIDER = 1.6
// Under a headline stand at least so many whole notes, and none cut at its beginning; where that can't be, the picture steps back by these.
const UNDER = 2, BACK = [1.07, 1.17]
/** The words of a slate's headline as a box, or null when it has none. */
function headlineOf(speaking, usual, y0, height) {
  // (a counter or a score may be the largest thing on a board, and is no headline)
  const worded = speaking.filter((n) => /\p{L}{2}/u.test(n.text))
  if (!worded.length) return null
  const size = Math.max(...worded.map((n) => n.fontSize || 16))
  if (size < usual * LARGER) return null
  const note = worded.filter((n) => (n.fontSize || 16) === size).sort((a, b) => a.y - b.y || a.x - b.x)[0]
  if (note.y - y0 > height * UPPER) return null
  // its words may be much narrower than its note
  const said = Math.max(...note.text.trim().split('\n').map((line) => line.length)) * size * 0.62
  const w = Math.min(note.w, said + 24)
  const x = note.alignX === 'left' ? note.x : note.alignX === 'right' ? note.x + note.w - w : note.x + (note.w - w) / 2
  return { note, x, y: note.y, w, h: note.h }
}
// A list that goes on past the bottom is read from its beginning: so many of its lines stand on the picture at least (link-card.mjs goingOn).
const LINES = 5
const begins = (n, frame) => n.alignY === 'top' && n.x >= frame.x - 1 && n.x + n.w <= frame.x + frame.w + 1 && n.y >= frame.y - 1 && frame.y + frame.h - n.y >= LINES * 1.3 * (n.fontSize || 16) && n.lines >= LINES
const STRIPS = 12
/** How much of a frame no whole note stands on, 0 to 1: the mean of its empty strips across and down. */
const emptyShare = (frame, notes) => {
  const across = new Set(), down = new Set()
  for (const n of notes) {
    if (!inside(n, frame)) continue
    const mark = (set, from, to, start, size) => { for (let i = Math.max(0, Math.floor(((from - start) / size) * STRIPS)); i < Math.min(STRIPS, Math.ceil(((to - start) / size) * STRIPS)); i += 1) set.add(i) }
    mark(across, n.y, n.y + n.h, frame.y, frame.h); mark(down, n.x, n.x + n.w, frame.x, frame.w)
  }
  return 1 - (across.size + down.size) / (2 * STRIPS)
}
const firsts = (values) => [...new Set(values.map((v) => Math.round(v)))].sort((a, b) => a - b).slice(0, CORNERS)

// A part with fewer whole notes with words than this says less than the whole slate does, however small its words are there.
const FEWEST = 3
/** Whether a line (its points, one after the other) only passes: it comes in on one side of the frame and leaves on another. */
const passes = (points, { x, y, w, h }) => {
  const within = points.map((p) => p.x > x && p.x < x + w && p.y > y && p.y < y + h), first = within.indexOf(true)
  return first > 0 && !within.at(-1)
}

/**
 * → { x, y, width, height } in the slate's points, or null when nothing on it can be seen. lines: its lines, each as points along it.
 * The whole slate, in even margins, also when the part would begin with little more than a frame, a lone shape or a line on its way
 * elsewhere: its title stands under the picture all the same.
 */
export function linkFrame(notes, lines = []) {
  const seen = notes.filter((n) => n.w > 0 && n.h > 0)
  if (!seen.length) return null
  const x0 = Math.min(...seen.map((n) => n.x)), y0 = Math.min(...seen.map((n) => n.y))
  const width = Math.max(...seen.map((n) => n.x + n.w)) - x0, height = Math.max(...seen.map((n) => n.y + n.h)) - y0
  const speaking = seen.filter((n) => n.text?.trim())
  const share = LINK_PICTURE.width / (LINK_PICTURE.width - 2 * ROOM), tall = LINK_PICTURE.height / (LINK_PICTURE.height - 2 * ROOM)
  const whole = Math.max(width * share, height * tall * SHAPE)
  const usual = speaking.length ? median(speaking.map((n) => n.fontSize || 16)) : 16
  const most = speaking.length ? (LINK_PICTURE.width * usual) / READABLE : whole
  const around = (w) => ({ x: x0 + width / 2 - w / 2, y: y0 + height / 2 - w / SHAPE / 2, width: w, height: w / SHAPE })
  // (one a little larger than that is shown whole all the same: all of it says more than most of it, cut)
  if (whole <= most * NEARLY) return around(whole)

  const headline = headlineOf(speaking, usual, y0, height)
  const needs = headline ? Math.max(headline.w * share, headline.h * tall * SHAPE) : 0
  const widths = needs > most && needs <= most * WIDER ? [needs, ...WIDTHS.map((part) => most * part)] : WIDTHS.map((part) => most * part)
  const words = speaking.map((n) => ({ ...(n === headline?.note ? { x: headline.x, y: headline.y, w: headline.w, h: headline.h } : wordsBox(n, seen)), alignY: n.alignY, fontSize: n.fontSize, lines: n.text.trim().split('\n').length, worth: Math.min(n.text.trim().length, 90) + 10 + (n.fontSize || 16) }))
  const all = words.reduce((sum, w) => sum + w.worth, 0)
  // An icon says nothing, and one cut in two still looks broken. (Pictures and backgrounds the size of a board aren't icons.)
  const icons = seen.filter((n) => !n.text?.trim() && n.w < width / 8 && n.h < height / 4)
  let best = null
  const look = (w) => {
    const h = w / SHAPE, room = (ROOM * w) / LINK_PICTURE.width
    // A slate that fits one way stands in the middle that way: no empty half beside a narrow one.
    const lefts = width + 2 * room <= w ? [x0 + width / 2 - w / 2] : firsts([x0, ...words.map((n) => n.x)]).map((x) => x - room)
    const tops = height + 2 * room <= h ? [y0 + height / 2 - h / 2] : firsts(words.map((n) => n.y)).map((y) => y - room)
    for (const x of lefts) for (const y of tops) {
      const frame = { x, y, w, h }
      let score = -all * (0.12 * (Math.max(0, x - x0) / Math.max(1, width)) + 0.45 * (Math.max(0, y - y0) / Math.max(1, height)))
      for (const n of words) {
        if (inside(n, frame)) score += n.worth
        // cut at its beginning it cannot be read at all
        else if (meets(n, frame)) score -= n.worth * (n.x < frame.x || n.y < frame.y ? 2.2 : CUT)
      }
      // nor does a slate begin in the middle of a banner or a box (a ground as high as the picture is no box)
      if (seen.some((n) => meets(n, frame) && n.x < frame.x - 1 && n.h < h * 0.9)) score -= all * 0.2
      for (const n of icons) if (meets(n, frame) && !inside(n, frame)) score -= 15
      // a picture that breaks the headline says less than one with fewer words under it
      if (headline) score += all * (inside(headline, frame) ? 0.5 : meets(headline, frame) ? -0.5 : 0)
      // Two frames that hold as many words: the one with less empty paper, taken in strips across and down.
      score -= all * 0.25 * emptyShare(frame, words)
      // how much of what it should hold it does: the headline with none cut at its beginning, then the whole notes under it
      const clean = (mind) => !words.some((n) => mind(n) && meets(n, frame) && (n.x < frame.x || n.y < frame.y))
      const under = () => Math.min(UNDER, words.filter((n) => n.y >= headline.y + headline.h && (inside(n, frame) || begins(n, frame))).length)
      // (a headline alone over empty boxes says less than the notes under it: the strip below the picture names the slate all the same)
      const full = !headline ? 1 + Math.min(UNDER, words.filter((n) => !n.holds && inside(n, frame)).length) : inside(headline, frame) ? (clean(() => true) ? 1 + under() : 0) : !meets(headline, frame) && under() === UNDER && clean((n) => !n.holds) ? 1.5 : 0
      if (!best || full > best.full || (full === best.full && score > best.score)) best = { score, frame, full }
    }
  }
  widths.forEach(look)
  for (const part of BACK) if (best.full <= UNDER) look(most * part)
  const { x, y, w, h } = best.frame
  if (speaking.filter((n) => inside(n, best.frame)).length < FEWEST || lines.some((points) => passes(points, best.frame))) return around(whole)
  return { x, y, width: w, height: h }
}
