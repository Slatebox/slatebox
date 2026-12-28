// Whoever picks a picture from the web reads first whose it is, on a phone too, and where to read more (Google's results carry no license).
// The museums' own pictures say what they always said.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { OPEN_PICTURES_LINE, WEB_PICTURES_LINE, WEB_PICTURES_MORE } from '../web/app/imports/api/common/picture-words.mjs'
import { inSight, missing, phonePage } from './lib/phone-page.mjs'

const css = readFileSync(new URL('../web/app/imports/ui/components/stylebar/bar.css', import.meta.url), 'utf8')
const small = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="${color}"/></svg>`)}`
const items = ['#c0392b', '#2471a3', '#1e8449', '#b7950b', '#6c3483', '#117864', '#a04000', '#1b4f72', '#7b7d7d'].map((color, k) => ({ link: `https://example.org/${k}.jpg`, title: `Lighthouse ${k}`, thumbnail: small(color), image: { width: 900, height: 600 } }))
const museum = items.map((item, k) => ({ ...item, id: `aic:${k}`, credit: { source: 'Art Institute of Chicago', license: 'CC0 1.0' } }))

test('the page the sentence links to speaks of these pictures', () => {
  assert.equal(WEB_PICTURES_MORE.href, 'https://github.com/Slatebox/slatebox/blob/main/docs/design-rights.md')
  assert.match(readFileSync(new URL('../docs/design-rights.md', import.meta.url), 'utf8'), /\| Pictures from Google,[^\n]*Use one only when you know its owner allows it/)
})

test('beside pictures from the web stands whose they are, in sight before one is picked', { skip: missing }, async (t) => {
  const pages = await phonePage('web-pictures.jsx')
  t.after(() => pages.close())
  for (const place of ['note', 'background']) for (const width of [390, 320]) {
    const { page, errors, close } = await pages.open({ width, height: 700, world: { place, found: { items, more: false } } })
    await page.addStyleTag({ content: css })
    const box = page.locator('input[type="search"]')
    await box.fill('lighthouse')
    await box.press('Enter')
    const line = page.locator('[data-pictures-line], [data-slate-pictures-line]')
    await line.waitFor()
    const where = `${place} at ${width}`
    assert.equal(await line.count(), 1, where)
    assert.equal(await line.innerText(), `${WEB_PICTURES_LINE} ${WEB_PICTURES_MORE.label}`, where)
    assert.equal(await line.locator('a').getAttribute('href'), WEB_PICTURES_MORE.href, where)
    assert.ok(await inSight(page, '[data-pictures-line], [data-slate-pictures-line]'), `${where}: in sight`)
    const first = page.getByRole('button', { name: 'Use picture: Lighthouse 0' })
    const [said, shown] = [await line.boundingBox(), await first.boundingBox()]
    assert.ok(said.y + said.height <= shown.y && said.x >= 0 && said.x + said.width <= width, `${where}: above the pictures, inside the screen`)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/web-${place}-${width}.png` })
    await first.click()
    assert.deepEqual(await page.evaluate(() => window.picked), ['https://example.org/0.jpg'], `${where}: it is there to pick, as before`)
    assert.deepEqual(errors, [])
    await close()
  }
})

test('the museums\' pictures keep their own words', { skip: missing }, async (t) => {
  const pages = await phonePage('web-pictures.jsx')
  t.after(() => pages.close())
  for (const place of ['note', 'background']) {
    const { page, close } = await pages.open({ height: 700, world: { place, found: { items: museum, more: false } } })
    await page.addStyleTag({ content: css })
    await page.locator('input[type="search"]').fill('lighthouse')
    await page.locator('input[type="search"]').press('Enter')
    const line = page.locator('[data-pictures-line], [data-slate-pictures-line]')
    await line.waitFor()
    assert.equal(await line.count(), 1)
    const words = await line.innerText()
    assert.ok(words.startsWith(OPEN_PICTURES_LINE) && !words.includes(WEB_PICTURES_LINE), words)
    await close()
  }
})
