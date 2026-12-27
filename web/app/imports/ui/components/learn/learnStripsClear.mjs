// The canvas's facilitation bars (dot voting and its timer, a private round of ideas: Canvas.jsx
// [data-facilitation-bars], centered at the top) and a course's strips (the course bar, a group
// exercise's strip, a knowledge check's strips: LearnBar, ExerciseBar, CheckBar, QuestionStrip, at the top left) share
// the top of the canvas. On a wide screen they sit side by side; on a phone (catalog walk 2026-12-05,
// 390 px, a tabletop exercise with its private round open) the centered bars lay over the exercise
// strip, so its Join, Next and Reveal could not be pressed. The bars now go down under any course
// strip they would cover, and stay at their own place otherwise.
import { useLayoutEffect, useState } from 'react'

/** The course's strips the bars must clear (their own data attributes). */
export const LEARN_STRIPS = '[data-learn-bar],[data-exercise-bar],[data-check-bar],[data-question-strip]'
const GAP = 8

/**
 * Where the bars' top goes, in the canvas's own px: `base` unless a strip lies across the bars' columns,
 * then under the lowest such strip and a gap.
 * @param {{ left: number, top: number, width: number, height: number }[]} strips   each strip's box in the canvas
 * @param {number} areaWidth   the canvas area's width
 * @param {number} barsWidth   the widest bar's width (they are centered in the area)
 * @param {number} [base]
 */
export function barsTopClear(strips, areaWidth, barsWidth, base = 12) {
  if (!barsWidth || !areaWidth) return base
  const from = Math.max(0, (areaWidth - barsWidth) / 2)
  const to = from + barsWidth
  return (strips || [])
    .filter((s) => s && s.width && s.height && s.left < to && s.left + s.width > from)
    .reduce((top, s) => Math.max(top, Math.ceil(s.top + s.height + GAP)), base)
}

/**
 * The question as a check's strip asks it (CheckBar): it names the board on the canvas for a screen reader, whose own
 * heading is not drawn then (useWorkshopOnCanvas, boardChromeStyles.js).
 */
export const checkQuestionId = (boardId = 'main') => (boardId === 'main' ? 'check-question' : `check-question-${boardId}`)

/**
 * Tells `onSize` when a check's strip over the canvas (`element`) comes, goes or changes height: a question with more
 * lines, a result's sentence. → a function that ends it.
 */
export function watchCheckStrip(element, onSize) {
  const area = element?.parentElement
  if (!area || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return () => {}
  let strip = null
  let height = 0
  const measure = () => {
    const now = strip?.offsetHeight ?? 0
    if (now === height) return
    height = now
    onSize()
  }
  const sizes = new ResizeObserver(measure)
  const look = () => {
    const found = area.querySelector('[data-check-bar]')
    if (found === strip) return
    if (strip) sizes.unobserve(strip)
    strip = found
    if (strip) sizes.observe(strip)
    else measure()
  }
  look()
  const watch = new MutationObserver(look)
  watch.observe(area, { childList: true })
  return () => { watch.disconnect(); sizes.disconnect() }
}

/** The bars' top kept current as strips come and go, change size, and as the window resizes. `bars`: the bars' element
 * (a callback ref's, so the watch starts when it mounts). */
export function useBarsClearOfLearnStrips(bars, base = 12) {
  const [top, setTop] = useState(base)
  useLayoutEffect(() => {
    if (!bars || typeof window === 'undefined') return undefined
    const area = bars.parentElement
    if (!area) return undefined
    let frame = 0
    let measure = () => {}
    const soon = () => { if (!frame) frame = window.requestAnimationFrame(measure) }
    // only the strips and the bars are watched (their own sizes, and strips coming and going as children of the
    // canvas area), never the slate's drawing, which changes on every pan
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => soon())
    const watched = new WeakSet()
    const stripsOf = () => [...area.querySelectorAll(LEARN_STRIPS)].filter((el) => el.parentElement === area || el.offsetParent === area)
    measure = () => {
      frame = 0
      const found = stripsOf()
      // a new element is watched once (observing again would answer at once, a measure every frame)
      if (sizes) [...found, ...bars.children].filter((el) => !watched.has(el)).forEach((el) => { watched.add(el); sizes.observe(el) })
      const strips = found.map((el) => ({ left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }))
      const barsWidth = Math.max(0, ...[...bars.children].map((child) => child.offsetWidth || 0))
      setTop(barsTopClear(strips, area.clientWidth, barsWidth, base))
    }
    measure()
    const watch = new MutationObserver(soon)
    watch.observe(area, { childList: true })
    watch.observe(bars, { childList: true, subtree: true })
    window.addEventListener('resize', soon)
    return () => {
      watch.disconnect()
      sizes?.disconnect()
      window.removeEventListener('resize', soon)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [bars, base])
  return top
}
