// A board that is presented stands on the background of its presentation's style (BasePresent.jsx), not on the slate's or the app's:
// every word of every board of the library is measured there, against the pixels that are really behind it, in light mode and in dark.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/board-words-presented.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { catalog } from 'slateboxjs/catalog'
import { builtinContent } from '../web/app/server/library/builtins.mjs'
import { slateOfContent } from '../web/app/server/library/slate-og.mjs'
import { boardDress } from '../web/app/imports/ui/components/presentations/presentationPlan.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { darkBackground } from '../web/app/imports/api/common/svg-values.mjs'
import { missing, openExportPage } from './lib/export-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const skip = browserSkip(missing), read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const boards = catalog.map((entry) => ({ id: entry.id, slate: slateOfContent(builtinContent(entry)) })).filter(({ slate }) => slate?.creative?.model?.workshop)
  .map(({ id, slate }) => ({ id, slate: { ...slate, options: { ...slate.options, name: id, workshopOrigin: { x: 40, y: 40 } } } }))
const grounds = STYLE_IDS.map((style) => ({ style, ground: boardDress(style)?.ground })).filter(({ ground }) => ground)
const LIGHT = grounds.filter(({ ground }) => !darkBackground(ground))

// The page: a board drawn and taken for a presentation (prepareSlateSurface.js), laid on a stage as BasePresent lays it; and the whole
// of what a follower has, frame and all.
const MORE = (UI) => `
import { drawStill } from '${UI}/components/workshop/boardRender.js'
import prepareSlateSurface from '${UI}/components/presentations/prepareSlateSurface.js'
import PresenterFrame from '${UI}/components/presentations/PresenterFrame.jsx'
import useCanvasTheme from '${UI}/common/useCanvasTheme.js'
let shown = null
const Stage = ({ ground }) => {
  const [el, setEl] = React.useState(null)
  useCanvasTheme(() => el, () => '#ffffff', [el])
  return React.createElement('div', { ref: setEl, style: { width: 1400 } }, React.createElement('div', { style: { background: ground }, 'data-board-ground': ground, dangerouslySetInnerHTML: { __html: window.drawn } }))
}
const settle = async () => { for (let i = 0; i < 3; i += 1) await new Promise((done) => requestAnimationFrame(done)) }
window.drawBoard = async (slate) => {
  const host = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:absolute;left:-9000px;width:1400px;height:1000px' }))
  await Promise.all(['18px Manrope', 'bold 18px Manrope'].map((face) => document.fonts.load(face)))
  const still = await drawStill(host, slate, {})
  await Promise.all((still.boards ?? []).map((board) => board.whenDrawn?.()))
  window.drawn = (await prepareSlateSurface(still.slate, { workshop: slate.creative.model.workshop })).svg.replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, '$1').replace(/^(<svg[^>]*style=")[^"]*"/, '$1width:100%;display:block"')
  still.destroy?.(); host.remove()
}
window.standOn = async (ground, mode) => {
  localStorage.setItem('mui-mode', mode)
  shown?.unmount(); const at = document.getElementById('dialog'); at.replaceChildren()
  shown = createRoot(at.appendChild(document.createElement('div')))
  shown.render(React.createElement(Stage, { ground })); await settle()
}
window.followBoard = async (slate, mode) => {
  localStorage.setItem('mui-mode', mode); shown?.unmount(); shown = null
  const host = document.getElementById('slate'), still = await drawStill(host, slate, {}); await Promise.all((still.boards ?? []).map((board) => board.whenDrawn?.()))
  const engine = still.slate; engine.shareId = 's'; const { workshop } = slate.creative.model
  shown = createRoot(document.getElementById('stage'))
  shown.render(React.createElement(PresenterFrame, { open: true, keepOutOfFullScreen: true, title: 'Board', background: '#ffffff', onExit: () => {} },
    React.createElement(FollowPresentation, { slate: engine, step: 0, workshop, deck: { viewpoints: [{ nodeIds: engine.nodes.allNodes.map((node) => node.options.id), narrative: '' }] } })))
  for (let i = 0; i < 100 && !document.querySelector('.sb-presentation-camera svg text'); i += 1) await new Promise((done) => setTimeout(done, 50))
  await new Promise((done) => setTimeout(done, 1200))
}
window.wordsShown = (within) => [...document.querySelectorAll(within + ' svg text')].filter((text) => text.textContent.trim()).map((text) => {
  const { left, top, width, height } = text.getBoundingClientRect(), css = getComputedStyle(text)
  return { words: text.textContent.trim().slice(0, 40), fill: css.fill, box: [left + scrollX, top + scrollY, width, height].map(Math.round) }
})
window.wordsAway = (away) => { document.getElementById('away')?.remove(); if (away) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'away', textContent: 'svg text{visibility:hidden!important}' })) }
`

let harness = null, tab = null, sharp = null
before(async () => {
  if (skip) return
  sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
  harness = await openExportPage({ more: MORE }); tab = await harness.page()
  await tab.addStyleTag({ content: read('imports/ui/common/main.css') })
}, { timeout: 120000 })
after(() => harness?.close())

const light = (r, g, b) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
/** Each word with its contrast: its color against the pixels behind it (the median: a line may cross under it). */
async function measured(within) {
  const words = await tab.evaluate((at) => window.wordsShown(at), within)
  await tab.evaluate(() => window.wordsAway(true))
  const { data, info } = await sharp(await tab.screenshot({ fullPage: true })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  await tab.evaluate(() => window.wordsAway(false))
  return words.flatMap(({ words: said, fill, box: [left, top, width, height] }) => {
    const [r, g, b, a = 1] = fill.match(/[\d.]+/g)?.map(Number) ?? [], all = []
    for (let y = Math.max(0, top); y < Math.min(info.height, top + height); y += 1) {
      for (let x = Math.max(0, left); x < Math.min(info.width, left + width); x += 2) {
        const at = (y * info.width + x) * 3, under = [data[at], data[at + 1], data[at + 2]], ink = [r, g, b].map((v, i) => v * a + under[i] * (1 - a)), [low, high] = [light(...under), light(...ink)].sort((m, n) => m - n)
        all.push((high + 0.05) / (low + 0.05))
      }
    }
    return all.length ? [{ said, contrast: all.sort((m, n) => m - n)[all.length >> 1] }] : []
  })
}

test('every word of every board of the library reads on each style, in dark mode as in light', { skip, timeout: 170000 }, async () => {
  assert.ok(boards.length > 20 && grounds.length === 8 && LIGHT.length === 4, `${boards.length} boards, ${grounds.length} styles`)
  const low = new Map(); let count = 0
  for (const { id, slate } of boards) {
    await tab.evaluate((one) => window.drawBoard(one), slate)
    for (const { style, ground } of grounds) {
      for (const mode of ['light', 'dark']) {
        await tab.evaluate(([one, two]) => window.standOn(one, two), [ground, mode])
        const words = await measured('#dialog'); count += words.length
        assert.ok(words.length, `${id} has no words`)
        for (const { said, contrast } of words) if (contrast < 4.5) low.set(`${id}, ${said}`, [...(low.get(`${id}, ${said}`) ?? []), `${style} ${mode} ${contrast.toFixed(1)}`])
      }
    }
  }
  console.log(`${count} words measured on ${boards.length} boards`)
  assert.deepEqual([...low].map(([word, where]) => `${word}: ${where.join(', ')}`), [])
  assert.deepEqual(harness.errors, [])
})

test('on a dark style a board reads in dark mode, also where its slate was made white again', { skip, timeout: 60000 }, async () => {
  const { slate } = boards.find(({ id }) => id === 'launch-plan'), dark = grounds.filter((one) => !LIGHT.includes(one))
  assert.equal(dark.length, 4)
  for (const { style } of dark) {
    await tab.evaluate(([one, two]) => window.followBoard(one, two), [{ ...slate, options: { ...slate.options, style, containerStyle: { backgroundColor: '#ffffff' } } }, 'dark'])
    assert.equal(await tab.evaluate(() => document.querySelector('[data-presentation-style]').dataset.presentationStyle), style)
    assert.deepEqual((await measured('.sb-presentation-camera')).filter(({ contrast }) => contrast < 4.5), [], style)
  }
})

test('who follows a presented board in dark mode sees it as in light mode, in the frame it is shown in', { skip, timeout: 60000 }, async () => {
  const { slate } = boards.find(({ id }) => id === 'launch-plan'), seen = {}
  for (const mode of ['light', 'dark']) {
    await tab.evaluate(([one, two]) => window.followBoard(one, two), [slate, mode])
    assert.equal(await tab.evaluate(() => document.querySelector('.sb-presentation-camera').closest('[data-sb-canvas]')), null, mode)
    seen[mode] = await measured('.sb-presentation-camera')
  }
  assert.ok(seen.dark.length > 10)
  assert.deepEqual(seen.dark, seen.light)
})

test('a step that shows a board whole shows its name too, below the bar, on a wide and low screen as well', { skip, timeout: 60000 }, async () => {
  // (a page of its own, which stays a window: one that fills the screen keeps its size)
  const page = await harness.page()
  await page.addStyleTag({ content: read('imports/ui/common/main.css') })
  await page.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('stays a window')) })
  try {
    for (const id of ['retro', 'launch-plan', 'budget']) for (const [width, height] of [[1280, 720], [1440, 600], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(([one, two]) => window.followBoard(one, two), [boards.find((one) => one.id === id).slate, 'light'])
      const { stage, words } = await page.evaluate(() => { const box = (el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return [left, top, right, bottom].map(Math.round) }
        return { stage: box(document.querySelector('[data-presentation-style]')), words: [...document.querySelectorAll('.sb-presentation-camera svg text')].filter((one) => one.textContent.trim()).map((one) => [one.textContent.trim(), ...box(one)]) } })
      const out = words.filter(([, left, top, right, bottom]) => left < stage[0] || top < stage[1] || right > stage[2] || bottom > stage[3])
      assert.ok(words.length > 8, id)
      assert.deepEqual(out, [], `${id} at ${width} by ${height}, stage ${stage}`)
    }
  } finally { await page.context().close() }
})
