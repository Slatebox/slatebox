// Infographic themes as data (owner AppB, A2; docs/infographics-contract.md §4). Each row follows
// THEME_SCHEMA (schema.mjs) and passes checkTheme (theme-check.mjs): WCAG AA for every text and
// background pair the compiler draws, 2 to 4 accents, and only self-hosted OFL fonts at weights
// public/fonts serves.
//
// The looks come from the bake-off (2026-12-02): Editorial is the warm-paper report with a dusk
// hero, Civic Serif the cream civics explainer with a gold accent, Bold Navy the dark side-by-side
// with teal and periwinkle, Friendly the bright, rounded daytime one.
//
// Color roles:
//   accents   text-safe colors (section kickers, icon badges, rings): each passes 4.5:1 on the card
//             and the page, so a kicker in an accent is always readable.
//   series    chart marks, brighter than the accents: marks are not text.
//   neutrals  tracks, dividers and quiet card tints.
// The type scale is sized for the portrait frame (1080 wide); the compiler scales by frame width.
//
// Kept apart from presentationStyles.mjs: a theme only names the style Present plays it in.
import { THEME_IDS } from './contract.mjs'
import { checkTheme, textOnFill } from './theme-check.mjs'
import { KIT_DEFAULTS } from './kit/tokens.mjs'

export { checkTheme, textOnFill }

const style = (family, size, weight, extra = {}) => Object.freeze({ family, size, weight, ...extra })
const freezeDeep = (value) => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDeep(child)
    Object.freeze(value)
  }
  return value
}

const editorial = {
  id: 'editorial',
  name: 'Editorial',
  blurb: 'Warm paper, a heavy grotesk headline and soft white cards',
  type: {
    display: style('Inter', 88, 800, { tracking: -0.035, lineHeight: 0.98, case: 'none' }),
    h2: style('Inter', 30, 800, { tracking: -0.015, lineHeight: 1.12 }),
    kicker: style('Inter', 15, 700, { tracking: 0.22, lineHeight: 1.2, case: 'uppercase' }),
    item: style('Inter', 20, 700, { tracking: -0.005, lineHeight: 1.25 }),
    body: style('Inter', 17, 500, { tracking: 0, lineHeight: 1.4 }),
    caption: style('Inter', 14, 500, { tracking: 0.005, lineHeight: 1.35 }),
    stat: style('Inter', 84, 800, { tracking: -0.04, lineHeight: 0.95, numeric: 'tabular' }),
  },
  colors: {
    paper: '#F5EFE6',
    ink: '#1B2540',
    inkMuted: '#4F566B',
    anchor: '#1B2540',
    onAnchor: '#FFFFFF',
    accents: ['#AD3B20', '#0E675E', '#4A56C8', '#86500A'],
    neutrals: ['#EFE7DC', '#E4DCD0', '#D6CCBD'],
    series: ['#F2734E', '#1E9E8F', '#5B6CE0', '#E3A33B', '#C9CBF0', '#9BD6CC'],
  },
  card: { radius: 22, elevation: 'e2', fill: '#FFFFFF' },
  background: {
    color: '#F5EFE6',
    gradient: { type: 'linear', angle: 160, stops: [{ offset: 0, color: '#F7F1E8' }, { offset: 1, color: '#F1EADF' }] },
    glows: [
      { x: 0.85, y: 0.08, radius: 0.55, color: '#FFD9C2', opacity: 0.9 },
      { x: 0.05, y: 0.75, radius: 0.5, color: '#CFE9E5', opacity: 0.8 },
    ],
    grain: { opacity: 0.05, frequency: 0.9, seed: 7 },
  },
  icon: { style: 'line-in-tint', badge: 'circle', tint: 0.16 },
  divider: { color: '#DED5C8', width: 1, dash: 'solid' },
  leader: { color: '#FFFFFF', width: 2, dash: 'dotted', dot: true },
  artTokens: {
    'sky-1': '#2B3A67', 'sky-2': '#8B6FB0', 'sky-3': '#F7A98A',
    sun: '#FFD27A', glow: '#FFC98A',
    far: '#6E5A9C', 'far-deep': '#4E4680', near: '#3D3C6E', 'near-deep': '#2A2C55',
    ground: '#C98B5E', 'ground-deep': '#8E5634',
    'accent-1': 'series.0', 'accent-2': 'series.1', 'accent-3': 'series.2',
    leaf: '#3FBF9F', 'leaf-deep': '#16806F',
    metal: '#E9ECF3', 'metal-deep': '#B9C0D0', screen: '#1E2A4A',
    paper: '#FBF7F0', shadow: 'ink', ink: 'ink',
  },
  presentStyle: 'calm',
}

const boldNavy = {
  id: 'bold-navy',
  name: 'Bold Navy',
  blurb: 'Deep navy night, a bright teal headline and glowing marks',
  type: {
    display: style('Space Grotesk', 92, 700, { tracking: -0.04, lineHeight: 0.98, case: 'none' }),
    h2: style('Space Grotesk', 30, 700, { tracking: -0.02, lineHeight: 1.12 }),
    kicker: style('Inter', 14, 700, { tracking: 0.24, lineHeight: 1.2, case: 'uppercase' }),
    item: style('Inter', 20, 700, { tracking: -0.005, lineHeight: 1.25 }),
    body: style('Inter', 16, 500, { tracking: 0, lineHeight: 1.4 }),
    caption: style('Inter', 14, 500, { tracking: 0.005, lineHeight: 1.35 }),
    stat: style('Space Grotesk', 84, 700, { tracking: -0.04, lineHeight: 0.95, numeric: 'tabular' }),
  },
  colors: {
    paper: '#141A3C',
    ink: '#F4F6FF',
    inkMuted: '#AEB6DA',
    anchor: '#3DD6B0',
    onAnchor: '#0B1030',
    accents: ['#3DD6B0', '#9AA6FF', '#F5C044', '#FF8A93'],
    neutrals: ['#232B5A', '#2E3768', '#3A4478'],
    series: ['#3DD6B0', '#7C8CFF', '#F5C044', '#FF7A85', '#5CC8FF', '#C59BFF'],
  },
  card: { radius: 16, elevation: 'e1', fill: '#1D2450', border: { color: '#2F3A74', width: 1 } },
  background: {
    color: '#121836',
    gradient: { type: 'linear', angle: 170, stops: [{ offset: 0, color: '#1A1F4D' }, { offset: 0.55, color: '#11173A' }, { offset: 1, color: '#0F2A35' }] },
    glows: [
      { x: 0.9, y: 0.05, radius: 0.6, color: '#3B4BC8', opacity: 0.45 },
      { x: 0.05, y: 0.95, radius: 0.55, color: '#14806F', opacity: 0.3 },
    ],
    grain: { opacity: 0.06, frequency: 0.85, seed: 11 },
  },
  icon: { style: 'line-in-tint', badge: 'circle', tint: 0.22 },
  divider: { color: '#2C3570', width: 1, dash: 'solid' },
  leader: { color: '#9AA6FF', width: 2, dash: 'dotted', dot: true },
  artTokens: {
    'sky-1': '#0E1433', 'sky-2': '#28307A', 'sky-3': '#3E8FA6',
    sun: '#F5E6A8', glow: '#7C8CFF',
    far: '#2B3577', 'far-deep': '#1D2457', near: '#18204A', 'near-deep': '#0E1433',
    ground: '#2E3768', 'ground-deep': '#1B2150',
    'accent-1': 'series.0', 'accent-2': 'series.1', 'accent-3': 'series.3',
    leaf: '#3DD6B0', 'leaf-deep': '#14806F',
    metal: '#C9D0EE', 'metal-deep': '#7F89B8', screen: '#0B1030',
    paper: '#E8ECFB', shadow: '#05081A', ink: '#0B1030',
  },
  presentStyle: 'voyage',
}

const friendly = {
  id: 'friendly',
  name: 'Friendly',
  blurb: 'Bright daytime colors, round cards and a soft geometric headline',
  type: {
    display: style('Manrope', 84, 800, { tracking: -0.03, lineHeight: 1.0, case: 'none' }),
    h2: style('Manrope', 30, 800, { tracking: -0.01, lineHeight: 1.15 }),
    kicker: style('Manrope', 15, 800, { tracking: 0.16, lineHeight: 1.2, case: 'uppercase' }),
    item: style('Manrope', 20, 700, { tracking: 0, lineHeight: 1.25 }),
    body: style('Manrope', 17, 500, { tracking: 0, lineHeight: 1.45 }),
    caption: style('Manrope', 14, 600, { tracking: 0, lineHeight: 1.35 }),
    stat: style('Manrope', 84, 800, { tracking: -0.04, lineHeight: 0.95, numeric: 'tabular' }),
  },
  colors: {
    paper: '#F4F8FD',
    ink: '#1F2B45',
    inkMuted: '#4E5A72',
    anchor: '#4453C9',
    onAnchor: '#FFFFFF',
    accents: ['#4453C9', '#AC2F4E', '#0D675D', '#8A4F00'],
    neutrals: ['#E7EEF8', '#DCE5F2', '#C9D5E8'],
    series: ['#5B6CF0', '#FF6B8B', '#2EC4A6', '#FFB23E', '#9C7BFF', '#5CC8FF'],
  },
  card: { radius: 28, elevation: 'e1', fill: '#FFFFFF' },
  background: {
    color: '#F4F8FD',
    gradient: { type: 'linear', angle: 180, stops: [{ offset: 0, color: '#EEF5FF' }, { offset: 1, color: '#FFF4EC' }] },
    glows: [
      { x: 0.92, y: 0.1, radius: 0.5, color: '#FFD6E2', opacity: 0.7 },
      { x: 0.08, y: 0.6, radius: 0.5, color: '#D2F2EA', opacity: 0.7 },
    ],
    grain: { opacity: 0.03, frequency: 0.9, seed: 3 },
  },
  icon: { style: 'filled', badge: 'rounded', tint: 0.18 },
  divider: { color: '#D6E0EE', width: 2, dash: 'dotted' },
  leader: { color: '#4453C9', width: 2.5, dash: 'dashed', dot: true },
  artTokens: {
    'sky-1': '#7CB8FF', 'sky-2': '#B5D8FF', 'sky-3': '#FFE3C7',
    sun: '#FFD25E', glow: '#FFE9A8',
    far: '#9FD8C4', 'far-deep': '#7CC4AE', near: '#5DB894', 'near-deep': '#3E9C7A',
    ground: '#F3C99B', 'ground-deep': '#D9A271',
    'accent-1': 'series.0', 'accent-2': 'series.1', 'accent-3': 'series.3',
    leaf: '#4CCB8F', 'leaf-deep': '#1F9A68',
    metal: '#F2F5FB', 'metal-deep': '#C3CCDE', screen: '#2A3560',
    paper: '#FFFFFF', shadow: '#1F2B45', ink: 'ink',
  },
  presentStyle: 'journey',
}

const civicSerif = {
  id: 'civic-serif',
  name: 'Civic Serif',
  blurb: 'Cream paper, a confident serif and a navy and gold civic palette',
  type: {
    display: style('Fraunces', 86, 800, { tracking: -0.02, lineHeight: 1.0, case: 'none' }),
    h2: style('Fraunces', 30, 700, { tracking: -0.005, lineHeight: 1.15 }),
    kicker: style('Inter', 14, 700, { tracking: 0.24, lineHeight: 1.2, case: 'uppercase' }),
    item: style('Inter', 19, 700, { tracking: 0, lineHeight: 1.3 }),
    body: style('Inter', 16, 400, { tracking: 0, lineHeight: 1.45 }),
    caption: style('Inter', 14, 500, { tracking: 0, lineHeight: 1.35 }),
    stat: style('Fraunces', 80, 800, { tracking: -0.02, lineHeight: 0.95, numeric: 'tabular' }),
  },
  colors: {
    paper: '#F7F1E4',
    ink: '#172447',
    inkMuted: '#4B536B',
    anchor: '#1C2B57',
    onAnchor: '#FFFFFF',
    accents: ['#2C58A0', '#8A5D0B', '#AE3A26', '#2B7149'],
    neutrals: ['#EFE6D3', '#E4D8C0', '#E1E7F2'],
    series: ['#2F5DA8', '#C9902E', '#C2412D', '#3C8C5C', '#8FA9D6', '#E8C98A'],
  },
  card: { radius: 18, elevation: 'e2', fill: '#FFFFFF' },
  background: {
    color: '#F7F1E4',
    gradient: { type: 'linear', angle: 180, stops: [{ offset: 0, color: '#F8F2E6' }, { offset: 1, color: '#F3EBDA' }] },
    glows: [
      { x: 0.8, y: 0.12, radius: 0.45, color: '#F6D58E', opacity: 0.55 },
    ],
    grain: { opacity: 0.05, frequency: 0.9, seed: 5 },
  },
  icon: { style: 'filled', badge: 'circle', tint: 1 },
  divider: { color: '#DCCFB6', width: 1, dash: 'solid' },
  leader: { color: '#D8CBB0', width: 3, dash: 'dashed', dot: false },
  artTokens: {
    'sky-1': '#F6E2B4', 'sky-2': '#F8EBCB', 'sky-3': '#FBF4E4',
    sun: '#F6D58E', glow: '#F6C860',
    far: '#E7DCC6', 'far-deep': '#D8C8A8', near: '#B9C7A2', 'near-deep': '#93A57C',
    ground: '#E4D8C0', 'ground-deep': '#C9B796',
    'accent-1': 'series.0', 'accent-2': 'series.1', 'accent-3': 'series.2',
    leaf: '#3C9A64', 'leaf-deep': '#1F6B43',
    metal: '#F4F1EA', 'metal-deep': '#CFC7B6', screen: '#1C2B57',
    paper: '#FFFDF8', shadow: 'ink', ink: 'ink',
  },
  presentStyle: 'editorial',
}

/** id → theme (THEME_SCHEMA), in THEME_IDS order. */
export const THEMES = freezeDeep(Object.fromEntries([editorial, boldNavy, friendly, civicSerif].map((t) => [t.id, t])))

export const themeById = (id) => (Object.hasOwn(THEMES, id) ? THEMES[id] : null)

/** The themes in picker order (THEME_IDS). */
export const themeList = () => THEME_IDS.map((id) => THEMES[id]).filter(Boolean)

const HEX = /^#[0-9a-fA-F]{6}$/

/**
 * A theme color by key: 'ink', 'anchor', 'accents.1', 'series.0', 'neutrals.2', 'card.fill',
 * or a #rrggbb color as is. null when it names nothing.
 */
export function themeColor(theme, ref) {
  if (HEX.test(String(ref || ''))) return ref
  const [key, index] = String(ref || '').split('.')
  if (key === 'card' && index === 'fill') return theme?.card?.fill || null
  const value = theme?.colors?.[key]
  if (index === undefined) return HEX.test(String(value || '')) ? value : null
  const item = Array.isArray(value) ? value[Number(index)] : null
  return HEX.test(String(item || '')) ? item : null
}

/**
 * The kit tokens for a theme, every one a #rrggbb color (the artwork key's `tokens`): the theme's
 * artTokens resolved through themeColor, and the kit default for any it leaves out.
 */
export function artTokensFor(theme) {
  const out = { ...KIT_DEFAULTS }
  for (const [name, ref] of Object.entries(theme?.artTokens || {})) {
    if (!Object.hasOwn(out, name)) continue
    const color = themeColor(theme, ref)
    if (color) out[name] = color
  }
  return out
}
