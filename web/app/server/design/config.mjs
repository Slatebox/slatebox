// How a design is made, step by step (README.md here): the settings an operator may set, and their bounds.
// settings.design.steps, then the administrator's stored value in AI control (state.design), which wins. OFF unless one
// of them says otherwise. Nothing here names a model: each step's model is its binding in AI control (design.idea,
// design.draw, design.look). Pure.

/** Who gets it: nobody, people of this install's own staff (steps.staff), or everyone who may draft. */
export const SWITCHES = Object.freeze(['off', 'staff', 'everyone'])

export const DEFAULTS = Object.freeze({
  on: 'off',
  ideas: 3, // how many different ideas are drafted, the one of type alone among them
  rounds: 2, // how many times the chosen one is looked at and repaired
  looks: true, // whether the model looks at the pictures (off: code's own measures choose)
  ownLine: true, // whether one line without a fact may be written for them, marked as ours
  freshStart: true, // begin once more when no idea is understood
  seconds: 170, // the longest a run goes on; what it has by then is what they get
  callSeconds: 75, // the longest one call may take
  ceilingMicros: 40_000, // the most one design may cost, at the bound models' prices ($0.04)
  calls: 40, // the most calls one design may make, whoever pays
  tokens: 400_000, // the most tokens one design may use, whoever pays (an own key and a self-hosted server have no meter)
  freeMisses: 5, // how many changes a day to a presentation that changed nothing cost a person nothing (meteor.js freeTries)
  // The most each answer may take. A thinking model's cap holds its thinking and its answer together, so each is the answer's
  // own length (ANSWERS) and room to think: at 5,000 a rough was cut off with nothing written, at 700 a look (TEST, 2026-12-25)
  ideaTokens: 7000,
  roughTokens: 9000,
  mainTokens: 16_000,
  restTokens: 8000,
  lookTokens: 1600,
  repairTokens: 2500,
})

/** How long an answer of each step is at the most, in tokens, thinking left out. */
export const ANSWERS = Object.freeze({ ideaTokens: 3000, roughTokens: 3500, mainTokens: 9000, restTokens: 3500, lookTokens: 300, repairTokens: 500 })

const BOUNDS = Object.freeze({
  ideas: [1, 3], rounds: [0, 3], seconds: [30, 300], callSeconds: [10, 170], ceilingMicros: [1000, 500_000], calls: [3, 80], tokens: [10_000, 2_000_000], freeMisses: [0, 100],
  ideaTokens: [1000, 16_000], roughTokens: [1000, 16_000], mainTokens: [2000, 32_000], restTokens: [1000, 16_000], lookTokens: [200, 4000], repairTokens: [300, 8000],
})
const FLAGS = ['looks', 'ownLine', 'freshStart']

function pick(layer, out, from, warn) {
  if (!layer || typeof layer !== 'object') return
  if (layer.on !== undefined) {
    const said = layer.on === true ? 'everyone' : layer.on === false ? 'off' : layer.on
    if (SWITCHES.includes(said)) out.on = said
    else warn(`design: ${from}.on is one of ${SWITCHES.join(', ')}; ${JSON.stringify(layer.on)} is ignored`)
  }
  for (const key of FLAGS) if (typeof layer[key] === 'boolean') out[key] = layer[key]
  for (const [key, [min, max]] of Object.entries(BOUNDS)) {
    const value = layer[key]
    if (value === undefined || value === null) continue
    if (Number.isInteger(value) && value >= min && value <= max) out[key] = value
    else warn(`design: ${from}.${key} is a whole number from ${min} to ${max}; ${JSON.stringify(value)} is ignored`)
  }
  if (Array.isArray(layer.staff)) out.staff = layer.staff.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim().toLowerCase())
}

/** settings: Meteor.settings, stored: AI control's design values or null. → the values in use. */
export function designConfig(settings = {}, stored = null, warn = console.warn) {
  const out = { ...DEFAULTS, staff: [] }
  pick(settings?.design?.steps, out, 'settings.design.steps', warn)
  pick(stored, out, 'AI control', warn)
  return Object.freeze(out)
}

/**
 * Whether this person's designs are made step by step. emails: their verified addresses, lower case. `staff` lists
 * whole addresses or "@domain".
 */
export function stepsFor(config, { emails = [] } = {}) {
  if (config.on === 'everyone') return true
  if (config.on !== 'staff') return false
  return emails.some((email) => config.staff.some((item) => (item.startsWith('@') ? email.toLowerCase().endsWith(item) : email.toLowerCase() === item)))
}

/** Whether designs.lab (lab.js) answers here: only a dev or test site whose settings open it. Anything unknown is no. */
export const labOpen = (settings) => ['dev', 'test'].includes(settings?.public?.env) && settings?.design?.lab === true
