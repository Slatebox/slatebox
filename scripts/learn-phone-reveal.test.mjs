// The explanation after an answer in a course, on a phone: whole in its frame, and between the check's strip and Back and
// Next. The compiler can't size it (the words are the server's until the learner has answered), so longer ones ended under
// Back and Next. Every explanation of the library's courses is played by the app's own presenter and the engine's boards in
// Chromium (scripts/lib/phone-page.mjs), with the boards as a learner's page gets them, at 390 and 320 px, with ordinary and
// with doubled text. One too long to stand under its
// question has a view of its own, one press of Next away. The arithmetic and the wide screen: course-explanation-fits.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES, seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseAsGiven } from './lib/as-given.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, phonePage } from './lib/phone-page.mjs'

const SHOTS = process.env.PHONE_SHOTS || ''
const COURSES = [...new Map([...seededLibraryCourses('test'), ...LIBRARY_COURSES].map((entry) => [entry.slug, entry])).values()].map((entry) => ({ slug: entry.slug, c: compiledCourse(entry), given: courseAsGiven(entry) }))
/** Every slate that holds a reveal, with its reveals: { stop, note, words, kind, family }. */
const SLATES = COURSES.flatMap(({ slug, c, given }) => c.slates.map((slate) => ({
  slug, given, slate: given.slates.find((one) => one.key === slate.key),
  reveals: slate.boards.filter((board) => board.reveal && c.releases[board.id]?.reveal).map((board) => {
    return { stop: c.tour.steps.find((step) => step.gate?.component === board.id || step.boards?.includes(board.id)).id, note: board.reveal.note, words: c.releases[board.id].reveal, kind: board.kind, family: board.reveal.look.family }
  }),
})).filter(({ reveals }) => reveals.length))
const ALL = SLATES.flatMap((one) => one.reveals.map((reveal) => ({ ...one, reveal })))

const SIZES = [
  ['390', { width: 390, height: 844 }, { bar: 52, strip: 62, grown: 112, controls: 15 }],
  ['320', { width: 320, height: 640 }, { bar: 52, strip: 62, grown: 130, controls: 15 }],
  ['390 doubled', { width: 390, height: 844 }, { bar: 88, strip: 120, grown: 230, controls: 30 }],
  ['320 doubled', { width: 320, height: 640 }, { bar: 88, strip: 120, grown: 230, controls: 30 }],
]
test('played on a phone, each is whole in its frame, under the strip and over Back and Next', { skip: browserSkip(missing), timeout: 600000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('course.jsx')
  const wrong = []
  const sizes = {}, views = {}
  const queue = [...SLATES]
  const one = async ({ slug, slate: { key, json, boards }, given: { tour }, reveals }) => {
    const { page, errors, close } = await app.open({ world: { json, boards, tour: { ...tour, steps: tour.steps.filter((step) => step.slate === key) } } })
    await page.waitForFunction(() => window.ready)
    await page.evaluate(() => window.ready)
    for (const [size, viewport, bands] of SIZES) {
      await page.setViewportSize(viewport)
      for (const reveal of reveals) {
        const got = await page.evaluate((input) => window.answer(input), { stop: reveal.stop, note: reveal.note, words: reveal.words, ...bands })
        const { text, frame, controls, strip } = got
        const at = `${slug} ${reveal.stop} at ${size}`
        if (got.pressed) views[size] = (views[size] || 0) + 1
        if (!got.here) wrong.push(`${at}: Next went on to another stop`)
        if (text.top < frame.top || text.bottom > frame.bottom || text.left < frame.left || text.right > frame.right) wrong.push(`${at}: out of its frame ${JSON.stringify({ text, frame })}`)
        if (Math.max(frame.bottom, text.bottom) > controls.top) wrong.push(`${at}: under Back and Next ${JSON.stringify({ text, frame, controls })}`)
        if (frame.top < strip.bottom || frame.left < 0 || frame.right > viewport.width) wrong.push(`${at}: under the strip or off the side ${JSON.stringify({ frame, strip })}`)
        sizes[size] = Math.min(sizes[size] ?? 99, got.size)
        if (SHOTS && (reveal === reveals[0]) && ['incident-response', 'ai-2010-2026'].includes(slug)) await page.screenshot({ path: `${SHOTS}/course-${slug}-${reveal.stop}-${size.replace(' ', '-')}.png` })
      }
    }
    if (errors.length) wrong.push(`${slug}: ${errors.join('; ')}`)
    await close()
  }
  try {
    await Promise.all([0, 1, 2].map(async () => { while (queue.length) await one(queue.shift()) }))
  } finally { await app.close() }
  console.log(`# ${ALL.length} reveals; the smallest words, px: ${JSON.stringify(sizes)}; in a view of their own: ${JSON.stringify(views)}`)
  assert.deepEqual(wrong, [], `${wrong.length} of ${ALL.length * SIZES.length}`)
  assert.ok(sizes['390'] >= 10.8 && sizes['320'] >= 10.8, `the words read: ${JSON.stringify(sizes)}`)
})
