// A presentation's words, read off the page's picture, in Chromium and in Firefox (2026-12-23: in Firefox every public
// presentation played as an empty ground with a few thin lines; the document held every word, the picture none).
// Three styles from the library, two steps each. Reads public pages, writes nothing and signs nobody in.
//
// Each test launches its own browser (chromium or firefox), so it runs under scripts/playwright.config.mjs as-is
// (one worker, no projects) — browserName can't be set per-describe there, it forces a new worker.
//
// Against a running app (a finished build, or a deployed one):
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs present-words.spec.mjs
// SLATEBOX_PRESENTATIONS names other library items (slugs, with commas); SLATEBOX_SHOTS a folder for the pictures.
import { chromium, firefox, expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const ITEMS = (process.env.SLATEBOX_PRESENTATIONS || 'launch-war-room,checkout-postmortem,investor-update').split(',')
const LAUNCHERS = { chromium, firefox }

/** In the page: the words lit on this step, and where they are inside the stage. */
function litWords() {
  const stage = document.querySelector('.sb-live-stage')
  const frame = stage.getBoundingClientRect()
  return [...stage.querySelectorAll('.sbp-canvas svg text')].filter((text) => text.textContent.trim()).flatMap((text) => {
    let shown = 1
    for (let el = text; el !== stage; el = el.parentElement) {
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return []
      shown *= Number(style.opacity)
    }
    const box = text.getBoundingClientRect()
    // whole words, large enough to read, above the player's own bar
    if (shown < 0.9 || box.height < 9 || box.left < frame.left || box.right > frame.right || box.top < frame.top + 70 || box.bottom > frame.bottom - 80) return []
    return [{ says: text.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), x: box.x - frame.x, y: box.y - frame.y, width: box.width, height: box.height }]
  })
}

/**
 * In the page: resolves once the player says step `number` and nothing on the stage (its size, where each note's words
 * are, how far each is lit) has changed for a second. What is on it then is what the audience keeps looking at.
 */
function settled(number) {
  const stage = document.querySelector('.sb-live-stage')
  const looks = () => {
    const parts = [`${stage.clientWidth}x${stage.clientHeight}`]
    for (const text of stage.querySelectorAll('.sbp-canvas svg text')) {
      const box = text.getBoundingClientRect()
      let shown = 1
      for (let el = text; el !== stage; el = el.parentElement) shown *= Number(getComputedStyle(el).opacity)
      parts.push([box.x, box.y, box.height, shown * 100].map(Math.round).join(','))
    }
    return parts.join(' ')
  }
  return new Promise((resolve, reject) => {
    const started = performance.now()
    let last = '', since = started
    const timer = setInterval(() => {
      const now = performance.now(), next = looks()
      // the player's own counter ("2 / 7"), never a fraction in a note
      const says = [...document.querySelectorAll('div, span, h6, button')].filter((el) => !el.closest('.sb-live-stage')).map((el) => el.textContent.trim().match(/^(\d+) *\/ *\d+$/)?.[1]).find(Boolean)
      if (next !== last || says !== String(number)) { last = next; since = now }
      if (now - since > 1000) { clearInterval(timer); resolve() }
      else if (now - started > 30000) { clearInterval(timer); reject(new Error(`the player says step ${says}, not ${number}, or its stage never came to rest`)) }
    }, 50)
  })
}

/** In the page: how much of each word's box differs from the box's most common color in the picture (letters do). */
async function inkOf({ picture, words }) {
  const bytes = Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
  const draw = canvas.getContext('2d')
  draw.drawImage(image, 0, 0)
  return words.map((word) => {
    const { data } = draw.getImageData(Math.floor(word.x), Math.floor(word.y), Math.ceil(word.width), Math.ceil(word.height))
    const seen = new Map()
    for (let i = 0; i < data.length; i += 4) {
      const color = (data[i] << 16) + (data[i + 1] << 8) + data[i + 2]
      seen.set(color, (seen.get(color) || 0) + 1)
    }
    const ground = [...seen].sort((a, b) => b[1] - a[1])[0][0]
    let ink = 0
    for (let i = 0; i < data.length; i += 4) {
      if (Math.abs(data[i] - (ground >> 16)) + Math.abs(data[i + 1] - ((ground >> 8) & 255)) + Math.abs(data[i + 2] - (ground & 255)) > 90) ink += 1
    }
    return { says: word.says, ink: (ink * 4) / data.length }
  })
}

/** The step the player has come to rest on: at least two lit words, each of them in the picture. Read once. */
async function readStep(page, stage, number, name, file) {
  await page.evaluate(settled, number)
  const words = await page.evaluate(litWords)
  const picture = await stage.screenshot(SHOTS ? { path: join(SHOTS, `${file}.png`) } : {})
  expect(words.length, `${name}: lit words on the stage`).toBeGreaterThanOrEqual(2)
  const read = await page.evaluate(inkOf, { picture: picture.toString('base64'), words })
  expect(read.filter((word) => word.ink <= 0.03).map((word) => word.says), `${name}: lit words missing from the picture`).toEqual([])
  console.log(`${name}: ${read.length} lit words in the picture ("${read[0].says}")`)
}

for (const browserName of ['chromium', 'firefox']) {
  test(`${browserName}: a window that changes size while the camera flies still comes to a lit step`, async () => {
    test.setTimeout(180000)
    const browser = await LAUNCHERS[browserName].launch()
    try {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
      await page.goto(`${ORIGIN}/library/${ITEMS[0]}/play`)
      const stage = page.locator('.sb-live-stage')
      await expect(stage.locator('.sbp-canvas svg g[data-node-id]').first()).toBeAttached({ timeout: 90000 })
      await page.evaluate(settled, 0)
      for (const [step, height] of [[1, 880], [2, 900]]) {
        await page.keyboard.press('ArrowRight')
        await page.waitForTimeout(300)
        await page.setViewportSize({ width: 1440, height })
        await readStep(page, stage, step, `${browserName} ${ITEMS[0]}, resized on the way to ${step}`, `${browserName}-resized-${step}`)
      }
    } finally { await browser.close() }
  })
  for (const item of ITEMS) {
    test(`${browserName}: ${item} shows its words`, async () => {
      test.setTimeout(180000)
      const browser = await LAUNCHERS[browserName].launch()
      try {
        const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
        await page.goto(`${ORIGIN}/library/${item}/play`)
        const stage = page.locator('.sb-live-stage')
        await expect(stage.locator('.sbp-canvas svg g[data-node-id]').first()).toBeAttached({ timeout: 90000 })
        // the first press comes as soon as the notes are there, while the player is still opening, as a presenter's may
        for (const step of [1, 2]) {
          await page.keyboard.press('ArrowRight')
          await readStep(page, stage, step, `${browserName} ${item}, press ${step}`, `${browserName}-${item}-${step}`)
        }
      } finally { await browser.close() }
    })
  }
}
