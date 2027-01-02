// Agents are drawn in colours people's cursors never use (the engine's AGENT_PALETTE; a test
// keeps the two lists the same). People get a random colour that is not close to any of them.
export const AGENT_COLORS = Object.freeze(['#6d28d9', '#0f766e', '#a16207', '#be185d', '#1d4ed8', '#4d7c0f'])

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]))

/** Whether a #rrggbb colour is too close to an agent's to tell apart. */
export const nearAgentColor = (hex) => typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) && AGENT_COLORS.some((agent) => distance(hex.toLowerCase(), agent) < 80)

/** A person's cursor colour: random, never an agent's. `random` answers #rrggbb. */
export function personColor(random) {
  for (let tries = 0; tries < 50; tries++) {
    const color = random()
    if (!nearAgentColor(color)) return color
  }
  // Nothing usable rolled: a dark slate that reads on white and is not near any agent's colour.
  return '#1f2937'
}

// ---- an agent's name written in its colour
const light = (parts) => parts.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
/** The contrast of two #rrggbb colours, 1 to 21 (WCAG). */
export const contrast = (a, b) => {
  const [high, low] = [light(rgb(a)), light(rgb(b))].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}
// The deepest ground a name stands on in light, and the palest in dark: a chat bubble over the panel.
export const NAME_GROUND = Object.freeze({ light: '#efeee7', dark: '#3a4c42' })

/**
 * The colour an agent's name is written in: its own, a little darker on light or lighter on dark, only as far as it
 * must go to read as small text does (4.5 to 1). null for anything that is not #rrggbb.
 */
export function agentInk(color, dark = false) {
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null
  const ground = NAME_GROUND[dark ? 'dark' : 'light']
  const to = dark ? 255 : 0
  let ink = color.toLowerCase()
  for (let step = 1; step <= 20 && contrast(ink, ground) < 4.5; step++) ink = `#${rgb(color).map((v) => Math.round(v + (to - v) * step / 20).toString(16).padStart(2, '0')).join('')}`
  return ink
}
