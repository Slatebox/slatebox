// The education plan's settings (metering.education), read by the meter's settings (policy.mjs
// resolveMetering) and education.mjs. No imports, so policy.mjs and education.mjs both read it. Pure.
export const DEFAULT_EDUCATION = Object.freeze({
  on: true,
  creditCostMicrosPerMonth: null,
  perPersonMicrosPerDay: null,
  renewDays: 365,
  graceDays: 14,
  reminderDays: 30,
  perDomainPerDay: 20,
  perDayGlobal: 500,
})

const RANGES = Object.freeze({
  creditCostMicrosPerMonth: [0, 1_000_000_000],
  perPersonMicrosPerDay: [0, 1_000_000_000],
  renewDays: [30, 730],
  graceDays: [0, 90],
  reminderDays: [0, 120],
  perDomainPerDay: [1, 100_000],
  perDayGlobal: [1, 1_000_000],
})
const NULLABLE = new Set(['creditCostMicrosPerMonth', 'perPersonMicrosPerDay'])

function checked(raw, where, strict) {
  const out = {}
  if (raw === undefined || raw === null) return out
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    if (strict) throw new Error(`settings metering ${where}education is an object.`)
    return out
  }
  for (const [name, value] of Object.entries(raw)) {
    if (name === 'on') {
      if (typeof value === 'boolean') out.on = value
      else if (strict) throw new Error(`settings metering ${where}education.on is true or false.`)
      continue
    }
    if (!Object.hasOwn(RANGES, name)) {
      if (strict) throw new Error(`settings metering ${where}education has no ${name}.`)
      continue
    }
    if (value === null && NULLABLE.has(name)) { out[name] = null; continue }
    const [min, max] = RANGES[name]
    if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) out[name] = value
    else if (strict) throw new Error(`settings metering ${where}education.${name} is a whole number from ${min} to ${max}${NULLABLE.has(name) ? ', or null for Pro\'s' : ''}.`)
  }
  return out
}

/** The education settings: the defaults, the deploy value (a wrong one stops the start), then the stored one (a wrong one is left out). */
export function resolveEducation({ deploy, stored } = {}) {
  return Object.freeze({ ...DEFAULT_EDUCATION, ...checked(deploy, '', true), ...checked(stored, 'stored ', false) })
}
