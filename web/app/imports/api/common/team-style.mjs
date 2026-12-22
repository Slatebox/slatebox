// What one item of a team's brand kit may hold (organizationSettings: the shapes are listed in
// ui/components/brand/brandKit.mjs). The server keeps an item only as this gives it back: a color is one color, a font a
// name, a size a number, and a key that is not listed is left out. MIT, no Meteor (scripts/team-style.test.mjs).
import { plainColor, plainFont } from './svg-values.mjs'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const words = (value, max = 200) => (typeof value === 'string' ? value.slice(0, max) : '')
const oneOf = (value, list, otherwise = null) => (list.includes(value) ? value : otherwise)
const color = (value) => plainColor(typeof value === 'string' ? value.trim() : value)
const size = (value) => {
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(n) && n > 0 ? Math.min(1000, n) : null
}
// A family, or the first of a list of them ("'Lora', serif").
const font = (value) => (typeof value === 'string' ? plainFont(value.split(',')[0].trim().replace(/^(["'])(.*)\1$/, '$2').trim(), null) : null)
const pairs = (list) => (Array.isArray(list) ? list.slice(0, 50) : [])
  .filter(isObject)
  .map((pair) => ({ backgroundColor: color(pair.backgroundColor), foregroundColor: color(pair.foregroundColor) }))
  .filter((pair) => pair.backgroundColor)

function background(value) {
  if (!isObject(value)) return null
  const shades = value.gradientConfig
  return {
    activeType: oneOf(value.activeType, ['color', 'gradient'], 'color'),
    colorValue: color(value.colorValue),
    gradientConfig: isObject(shades) ? {
      baseColorValue: color(shades.baseColorValue),
      gradientColorCount: size(shades.gradientColorCount),
      gradientType: oneOf(shades.gradientType, ['radial', 'linear'], 'radial'),
      gradientStrategy: /^[\w -]{1,40}$/.test(words(shades.gradientStrategy)) ? shades.gradientStrategy : 'shades',
      gradientColors: (Array.isArray(shades.gradientColors) ? shades.gradientColors : []).slice(0, 20).map(color).filter(Boolean),
    } : null,
  }
}

export const LOGO_KINDS = Object.freeze(['squareLogo', 'primaryLogo'])

const SHAPES = {
  logo: (v) => (LOGO_KINDS.includes(v.logoType) ? { logoType: v.logoType, name: words(v.name), url: words(v.url, 2000) || null } : null),
  color: (v) => ({ name: words(v.name, 120), value: color(v.value), role: oneOf(v.role, ['primary', 'accent', 'neutral']) }),
  typography: (v) => ({ name: words(v.name, 120), value: font(v.value) }),
  preset: (v) => {
    const ground = background(v.background)
    return {
      ...(ground && { background: ground }),
      categoryStyles: pairs(v.categoryStyles),
      noteStyles: pairs(v.noteStyles),
      categoryFont: font(v.categoryFont),
      categoryFontSize: size(v.categoryFontSize),
      noteFont: font(v.noteFont),
      noteFontSize: size(v.noteFontSize),
      ...barColors(v),
    }
  },
}

export const SETTING_TYPES = Object.freeze(Object.keys(SHAPES))

/** The colors of the presentation bar in a preset's value, each a color or null. */
export function barColors(preset) {
  return {
    presentationMenuBgColorKey: color(preset?.presentationMenuBgColorKey),
    presentationControlsColorKey: color(preset?.presentationControlsColorKey),
  }
}

/** An item's value as it is kept, or null when it is no value of that type. */
export const plainSetting = (type, value) => (Object.hasOwn(SHAPES, type) && isObject(value) ? SHAPES[type](value) : null)
