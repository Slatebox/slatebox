// Infographic themes (A2, owner AppB): the four MVP themes are valid THEME_SCHEMA rows, pass the
// theme check (WCAG AA for every pair the compiler draws, 2 to 4 accents, served OFL fonts), and
// the check itself catches each way a theme could go wrong. FONT_FACES is kept equal to the faces
// public/fonts/fonts.css serves, so no theme names a weight the canvas would fake.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { THEME_FONTS, THEME_IDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { THEME_SCHEMA } from '../web/app/imports/api/common/infographics/schema.mjs'
import { THEMES, artTokensFor, checkTheme, themeById, themeColor, themeList, textOnFill } from '../web/app/imports/api/common/infographics/themes.mjs'
import { FONT_FACES, TEXT_PAIRS, contrastRatio, isLargeText, minimumContrast, textSurfaces } from '../web/app/imports/api/common/infographics/theme-check.mjs'
import { KIT_TOKEN_NAMES } from '../web/app/imports/api/common/infographics/kit/tokens.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'

const fontsCss = readFileSync(new URL('../web/app/public/fonts/fonts.css', import.meta.url), 'utf8')
const clone = (value) => JSON.parse(JSON.stringify(value))

test('there is one theme per THEME_IDS entry, in picker order, and each is a valid THEME_SCHEMA row', () => {
  assert.deepEqual(Object.keys(THEMES), [...THEME_IDS])
  assert.deepEqual(themeList().map((t) => t.id), [...THEME_IDS])
  for (const id of THEME_IDS) {
    const theme = themeById(id)
    assert.equal(theme.id, id)
    assert.equal(validate(THEME_SCHEMA, theme), null, id)
    assert.ok(Object.isFrozen(theme) && Object.isFrozen(theme.colors.accents), `${id} is frozen`)
  }
  assert.equal(themeById('constructor'), null)
  assert.equal(themeById('nope'), null)
})

test('every theme passes the theme check', () => {
  for (const theme of themeList()) assert.deepEqual(checkTheme(theme), [], theme.id)
})

test('each theme plays in a real presentation style', () => {
  for (const theme of themeList()) assert.ok(STYLE_IDS.includes(theme.presentStyle), `${theme.id}: ${theme.presentStyle}`)
})

test('the four themes look different: headline family, page color and anchor are not shared by all', () => {
  const themes = themeList()
  assert.equal(new Set(themes.map((t) => t.colors.paper)).size, themes.length)
  assert.ok(new Set(themes.map((t) => t.type.display.family)).size >= 3)
  assert.ok(themes.some((t) => contrastRatio(t.colors.paper, '#000000') < 3), 'one dark theme')
})

test('FONT_FACES is exactly what public/fonts/fonts.css serves for the theme fonts', () => {
  const served = {}
  for (const rule of fontsCss.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const family = /font-family:\s*'([^']+)'/.exec(rule[1])?.[1]
    const style = /font-style:\s*(\w+)/.exec(rule[1])?.[1]
    const weight = /font-weight:\s*(\d+)(?:\s+(\d+))?/.exec(rule[1])
    if (!family || style !== 'normal' || !weight) continue
    const lo = Number(weight[1])
    const hi = Number(weight[2] || weight[1])
    served[family] ||= new Set()
    for (let w = lo; w <= hi; w += 100) served[family].add(w)
  }
  assert.deepEqual(Object.keys(FONT_FACES).sort(), Object.keys(THEME_FONTS).sort())
  for (const [family, weights] of Object.entries(FONT_FACES)) {
    assert.deepEqual([...weights].sort((a, b) => a - b), [...(served[family] || [])].sort((a, b) => a - b), family)
  }
})

test('every face a theme names is a served THEME_FONTS face', () => {
  for (const theme of themeList()) {
    for (const [key, style] of Object.entries(theme.type)) {
      assert.ok(Object.hasOwn(THEME_FONTS, style.family), `${theme.id} ${key}`)
      assert.ok(FONT_FACES[style.family].includes(style.weight), `${theme.id} ${key} ${style.family} ${style.weight}`)
    }
  }
})

test('contrast math matches WCAG reference values', () => {
  assert.equal(Number(contrastRatio('#000000', '#FFFFFF').toFixed(2)), 21)
  assert.equal(Number(contrastRatio('#777777', '#FFFFFF').toFixed(2)), 4.48)
  assert.equal(contrastRatio('#FFF', '#000000'), null)
  assert.equal(isLargeText({ size: 24, weight: 400 }), true)
  assert.equal(isLargeText({ size: 19, weight: 700 }), true)
  assert.equal(isLargeText({ size: 19, weight: 600 }), false)
  assert.equal(minimumContrast({ size: 15, weight: 700 }), 4.5)
})

test('the check catches low contrast, on the page and in a glow', () => {
  const theme = clone(THEMES.editorial)
  theme.colors.inkMuted = '#9A9A9A'
  const problems = checkTheme(theme)
  assert.ok(problems.some((p) => p.path === 'colors.inkMuted on card.fill'), JSON.stringify(problems))
  assert.ok(problems.some((p) => p.path === 'colors.inkMuted on colors.paper'))

  const glow = clone(THEMES.editorial)
  glow.background.glows.push({ x: 0.5, y: 0.5, radius: 0.3, color: '#1B2540', opacity: 0.9 })
  assert.ok(checkTheme(glow).some((p) => p.path.startsWith('colors.ink on background.glows.2')))
  assert.ok(textSurfaces(glow).length >= 6)
})

test('the check catches an accent too light for a kicker, and a badge digit that has no readable color', () => {
  const theme = clone(THEMES.friendly)
  theme.colors.accents[0] = '#FFB23E'
  const problems = checkTheme(theme)
  assert.ok(problems.some((p) => p.path === 'colors.accents.0 on card.fill'))
  const flat = clone(THEMES.editorial)
  flat.colors.ink = '#555B66'
  flat.colors.accents[2] = '#9A9FAA'
  assert.ok(checkTheme(flat).some((p) => p.path === 'text on the fill on colors.accents.2'))
})

test('the check enforces 2 to 4 accents and 3 to 8 series colors', () => {
  const one = clone(THEMES.editorial)
  one.colors.accents = ['#AD3B20']
  assert.ok(checkTheme(one).some((p) => p.path === 'colors.accents'))
  const five = clone(THEMES.editorial)
  five.colors.accents.push('#0E675E')
  assert.ok(checkTheme(five).some((p) => p.path === 'colors.accents'))
  const series = clone(THEMES.editorial)
  series.colors.series = ['#F2734E', '#1E9E8F']
  assert.ok(checkTheme(series).some((p) => p.path === 'colors.series'))
})

test('the check refuses a font outside THEME_FONTS, and a weight that is not served', () => {
  const font = clone(THEMES.editorial)
  font.type.body.family = 'Comic Sans MS'
  assert.ok(checkTheme(font).some((p) => p.path === 'type.body.family'))
  const weight = clone(THEMES['civic-serif'])
  weight.type.display.weight = 900
  assert.ok(checkTheme(weight).some((p) => p.path === 'type.display.weight' && /600, 700, 800/.test(p.message)))
  assert.ok(checkTheme(null).length === 1)
})

test('the compiler pairs cover every type style', () => {
  const styles = new Set(TEXT_PAIRS.map(([style]) => style))
  for (const key of ['display', 'h2', 'kicker', 'item', 'body', 'caption', 'stat']) assert.ok(styles.has(key), key)
})

test('textOnFill picks the readable text color on each accent and on the anchor', () => {
  for (const theme of themeList()) {
    for (const fill of [...theme.colors.accents, theme.colors.anchor]) {
      assert.ok(contrastRatio(textOnFill(theme, fill), fill) >= 4.5, `${theme.id} on ${fill}`)
    }
  }
})

test('art tokens resolve to a color for every kit token, in every theme', () => {
  for (const theme of themeList()) {
    for (const [name, ref] of Object.entries(theme.artTokens)) {
      assert.ok(KIT_TOKEN_NAMES.includes(name), `${theme.id}: ${name} is a kit token`)
      assert.ok(themeColor(theme, ref), `${theme.id}: ${name} → ${ref} names a color`)
    }
    const tokens = artTokensFor(theme)
    assert.deepEqual(Object.keys(tokens).sort(), [...KIT_TOKEN_NAMES].sort())
    for (const [name, color] of Object.entries(tokens)) assert.match(color, /^#[0-9a-fA-F]{6}$/, `${theme.id} ${name}`)
  }
  assert.equal(themeColor(THEMES.editorial, 'accents.9'), null)
  assert.equal(themeColor(THEMES.editorial, 'card.fill'), '#FFFFFF')
})

test('theme copy: no "AI", US spelling, no all-caps placeholder words', () => {
  for (const theme of themeList()) {
    for (const text of [theme.name, theme.blurb]) {
      assert.doesNotMatch(text, /\bAI\b/)
      assert.doesNotMatch(text, /colour|grey\b/i)
      assert.doesNotMatch(text, /\b[A-Z]{4,}\b/)
    }
  }
})
