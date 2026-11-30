// The free agent allowance's admin form (AgentAllowance.jsx): its fields, the form's text from the
// settings in force, and the method's input from the form (only what changed). Plain data, tested in
// scripts/meter-agent-allowance.test.mjs. Amounts are micro-dollars on the server and dollars here.

export const AGENT_ALLOWANCE_FIELDS = Object.freeze([
  { key: 'guestPerDay', label: 'Requests a day: a guest', help: 'No saved account yet.' },
  { key: 'unconfirmedPerDay', label: 'Requests a day: saved, email not confirmed', help: 'Saving gives the difference at once.' },
  { key: 'memberPerDay', label: 'Requests a day: confirmed member', help: 'Confirming gives the difference at once.' },
  { key: 'guestPerAddressPerDay', label: 'Requests a day: guests and unconfirmed, per network address', help: 'Shared by all of them in one place.' },
  { key: 'memberPerAddressPerDay', label: 'Requests a day: confirmed members, per network address', help: 'Shared by all of them in one place.' },
  { key: 'guestMicrosPerAddressPerDay', label: 'Most guests and unconfirmed may cost a day, per network address ($)', help: 'Provider cost of all their free requests in one place.', dollars: true },
  { key: 'personMicrosPerDay', label: 'Most one person may cost a day ($)', help: 'A backstop: each request sets aside only its share.', dollars: true },
  { key: 'guestCloudMicrosPerDay', label: 'Most guests and unconfirmed may cost a day, all of Cloud ($)', help: 'Inside the Cloud cap, so confirmed members always keep the rest.', dollars: true },
  { key: 'cloudMicrosPerDay', label: 'Most all of Cloud may cost a day ($)', help: 'The safety valve: free requests pause until midnight UTC.', dollars: true },
])

const dollarsText = (micros) => String(Math.round(micros / 10_000) / 100)

/** The form's text from the settings in force. */
export function agentAllowanceForm(allowance = {}) {
  return Object.fromEntries(AGENT_ALLOWANCE_FIELDS.map((f) => [f.key, allowance[f.key] === undefined ? '' : f.dollars ? dollarsText(allowance[f.key]) : String(allowance[f.key])]))
}

/**
 * The method's input: the fields that changed, as whole numbers (dollars to micro-dollars). Throws an
 * Error with words for a field that is not a number.
 */
export function agentAllowanceInput(form = {}, current = {}) {
  const out = {}
  for (const f of AGENT_ALLOWANCE_FIELDS) {
    const text = String(form[f.key] ?? '').trim()
    if (text === '') continue
    const n = Number(text)
    if (!Number.isFinite(n) || n < 0) throw new Error(`${f.label}: enter a number, 0 or more.`)
    const value = f.dollars ? Math.round(n * 1_000_000) : Math.round(n)
    if (!f.dollars && !Number.isInteger(n)) throw new Error(`${f.label}: enter a whole number.`)
    if (value !== current[f.key]) out[f.key] = value
  }
  return out
}
