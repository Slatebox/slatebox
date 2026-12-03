// Stand-in styles (owner AppA) the compiler uses for a style id AppB's themes.mjs does not define
// yet, so the runtime, its tests and the render checks work before A2 lands. Each follows
// THEME_SCHEMA. themes.mjs wins whenever it has the id (compile.mjs styleFor).
const type = (family, size, weight, extra = {}) => ({ family, size, weight, ...extra })

const scale = (display, body, { serif = null, sans = 'Inter' } = {}) => ({
  display: type(display.family, display.size, display.weight, { tracking: display.tracking ?? -0.02, lineHeight: 0.98 }),
  h2: type(serif || sans, 26, 700, { tracking: -0.01, lineHeight: 1.15 }),
  kicker: type(sans, 13, 700, { tracking: 0.18, case: 'uppercase', lineHeight: 1.2 }),
  item: type(sans, 17, 600, { lineHeight: 1.25 }),
  body: type(body, 15, 500, { lineHeight: 1.35 }),
  caption: type(sans, 13, 500, { lineHeight: 1.3 }),
  stat: type(display.family, 72, display.statWeight ?? 800, { tracking: -0.04, lineHeight: 1, numeric: 'tabular' }),
})

export const FALLBACK_STYLES = Object.freeze({
  editorial: {
    id: 'editorial',
    name: 'Editorial',
    blurb: 'Warm paper, deep ink, three calm accents.',
    type: scale({ family: 'Space Grotesk', size: 76, weight: 700 }, 'Inter'),
    colors: {
      paper: '#F6F1E9', ink: '#1B2340', inkMuted: '#4F5872', anchor: '#1B2340', onAnchor: '#FFFFFF',
      accents: ['#E2674A', '#1F9E8F', '#5B63E0'],
      neutrals: ['#FFFFFF', '#EFE8DC', '#E2D8C8'],
      series: ['#5B63E0', '#1F9E8F', '#E2674A', '#E3A23A', '#9AA3C7'],
    },
    card: { radius: 26, elevation: 'e2', fill: '#FFFFFF' },
    background: {
      color: '#F4EEE5',
      gradient: { type: 'linear', angle: 160, stops: [{ offset: 0, color: '#F7F1E8' }, { offset: 1, color: '#EFE6DA' }] },
      glows: [{ x: 0.92, y: 0.04, radius: 0.55, color: '#F9D3BC', opacity: 0.8 }, { x: 0.05, y: 0.95, radius: 0.5, color: '#D7EAE4', opacity: 0.7 }],
      grain: { opacity: 0.06, frequency: 0.9, seed: 7 },
    },
    icon: { style: 'line-in-tint', badge: 'circle', tint: 0.16 },
    divider: { color: '#D9CFBF', width: 1, dash: 'solid' },
    leader: { color: '#1B2340', width: 1.5, dash: 'dotted', dot: true },
    artTokens: { sky: '#3B3F7A', ground: '#6F5A8C', accent1: '#E2674A', accent2: '#1F9E8F', accent3: '#F2B45A', ink: '#1B2340' },
    presentStyle: 'editorial',
  },
  'bold-navy': {
    id: 'bold-navy',
    name: 'Bold Navy',
    blurb: 'Deep navy, gold and coral, big numbers.',
    type: scale({ family: 'Manrope', size: 78, weight: 800 }, 'Manrope', { sans: 'Manrope' }),
    colors: {
      paper: '#14213D', ink: '#FFFFFF', inkMuted: '#C9D3E8', anchor: '#F2C46F', onAnchor: '#14213D',
      accents: ['#F2C46F', '#F08A7E', '#7FD1C3'],
      neutrals: ['#1D2D52', '#24365F', '#33477A'],
      series: ['#F2C46F', '#7FD1C3', '#F08A7E', '#9DB4F0', '#C9D3E8'],
    },
    card: { radius: 22, elevation: 'e3', fill: '#1D2D52', border: { color: '#2C406D', width: 1 } },
    background: {
      color: '#14213D',
      gradient: { type: 'linear', angle: 170, stops: [{ offset: 0, color: '#1A2A4D' }, { offset: 1, color: '#101A31' }] },
      glows: [{ x: 0.85, y: 0.08, radius: 0.6, color: '#2E4A86', opacity: 0.8 }],
      grain: { opacity: 0.05, frequency: 0.9, seed: 3 },
    },
    icon: { style: 'line-in-tint', badge: 'circle', tint: 0.2 },
    divider: { color: '#2C406D', width: 1, dash: 'solid' },
    leader: { color: '#F2C46F', width: 1.5, dash: 'dotted', dot: true },
    artTokens: { sky: '#22345E', ground: '#33477A', accent1: '#F2C46F', accent2: '#F08A7E', accent3: '#7FD1C3', ink: '#FFFFFF' },
    presentStyle: 'stage',
  },
  friendly: {
    id: 'friendly',
    name: 'Friendly',
    blurb: 'Soft peach and mint, rounded cards.',
    type: scale({ family: 'Manrope', size: 72, weight: 800 }, 'Manrope', { sans: 'Manrope' }),
    colors: {
      paper: '#FFF7F0', ink: '#2A2340', inkMuted: '#5D5672', anchor: '#6C4CE0', onAnchor: '#FFFFFF',
      accents: ['#6C4CE0', '#F2825C', '#2BAE8E'],
      neutrals: ['#FFFFFF', '#F6ECFF', '#FFE9DC'],
      series: ['#6C4CE0', '#2BAE8E', '#F2825C', '#F5B83D', '#A99BE8'],
    },
    card: { radius: 32, elevation: 'e2', fill: '#FFFFFF' },
    background: {
      color: '#FFF4EA',
      gradient: { type: 'linear', angle: 150, stops: [{ offset: 0, color: '#FFF1E6' }, { offset: 1, color: '#F3EEFF' }] },
      glows: [{ x: 0.1, y: 0.1, radius: 0.5, color: '#FFD9C4', opacity: 0.7 }, { x: 0.9, y: 0.7, radius: 0.5, color: '#DCD2FF', opacity: 0.6 }],
      grain: { opacity: 0.04, frequency: 0.9, seed: 11 },
    },
    icon: { style: 'line-in-tint', badge: 'rounded', tint: 0.16 },
    divider: { color: '#EADFF5', width: 1, dash: 'solid' },
    leader: { color: '#6C4CE0', width: 1.5, dash: 'dotted', dot: true },
    artTokens: { sky: '#BFAEF5', ground: '#F7C8A8', accent1: '#6C4CE0', accent2: '#F2825C', accent3: '#2BAE8E', ink: '#2A2340' },
    presentStyle: 'sketch',
  },
  'civic-serif': {
    id: 'civic-serif',
    name: 'Civic Serif',
    blurb: 'Cream paper, serif headlines, navy and gold.',
    type: scale({ family: 'Fraunces', size: 76, weight: 800, tracking: -0.01 }, 'Inter', { serif: 'Fraunces' }),
    colors: {
      paper: '#F4EFE4', ink: '#14213D', inkMuted: '#4F5872', anchor: '#14213D', onAnchor: '#FFFFFF',
      accents: ['#2F5DA8', '#B8862B', '#B23A2F'],
      neutrals: ['#FFFFFF', '#E3EAF6', '#F8ECD2'],
      series: ['#2F5DA8', '#B8862B', '#B23A2F', '#4E8F6A', '#8C96AD'],
    },
    card: { radius: 20, elevation: 'e2', fill: '#FFFFFF' },
    background: {
      color: '#F4EFE4',
      glows: [{ x: 0.8, y: 0.1, radius: 0.6, color: '#FBE7C3', opacity: 0.9 }],
      grain: { opacity: 0.08, frequency: 0.85, seed: 5 },
    },
    icon: { style: 'filled', badge: 'circle', tint: 1 },
    divider: { color: '#D8D0BF', width: 1, dash: 'solid' },
    leader: { color: '#14213D', width: 1.5, dash: 'dashed', dot: false },
    artTokens: { sky: '#E3EAF6', ground: '#E4DCCD', accent1: '#2F5DA8', accent2: '#B8862B', accent3: '#B23A2F', ink: '#14213D' },
    presentStyle: 'editorial',
  },
})
