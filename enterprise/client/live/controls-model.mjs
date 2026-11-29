// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Team settings › Listening to calls, the profile's switch and Admin › Listening to calls show,
// as plain data, so the pages and the tests run the same code. Pure.
import { SETTINGS_WORDS } from '../../common/live/words.mjs'

// the same rule as the server's domainOf (enterprise/server/live/team-settings.mjs)
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
function domainOf(text) {
  const name = String(text).trim().toLowerCase().replace(/^\*\./, '').replace(/^@/, '').replace(/\.$/, '')
  if (!name || name.length > 253) return null
  const labels = name.split('.')
  return labels.length >= 2 && labels.every((l) => LABEL.test(l)) && /[a-z]/.test(labels.at(-1)) ? name : null
}

/** The blocked-domains box (one per line, or commas) → { domains, error } (error: the first that is not a domain). */
export function parseDomains(text) {
  const parts = String(text || '').split(/[\n,]+/).map((p) => p.trim()).filter(Boolean)
  const domains = []
  for (const part of parts) {
    const name = domainOf(part)
    if (!name) return { domains: [], error: SETTINGS_WORDS.blockedDomainsBad(part.slice(0, 80)) }
    if (!domains.includes(name)) domains.push(name)
  }
  return { domains, error: null }
}

/** The retention choices up to max (the server's most): 0, 1, 7, 14, 30 and the current one. */
export function retentionChoices(max = 30, current = null) {
  const list = [0, 1, 7, 14, 30].filter((d) => d <= max)
  if (Number.isInteger(current) && current <= max && !list.includes(current)) list.push(current)
  return list.sort((a, b) => a - b).map((days) => ({ value: days, label: SETTINGS_WORDS.retentionDays(days) }))
}

/** The allowed-provider ticks: every offered service, ticked when the team allows it (none named: all). */
export function providerTicks(offered = [], allowed = []) {
  return offered.map((protocol) => ({ protocol, label: SETTINGS_WORDS.providerNames[protocol] || protocol, on: !allowed.length || allowed.includes(protocol) }))
}

/**
 * A Zoom piece's line on the admin page. cloud: Slatebox Cloud's own Zoom app waits on Zoom's review;
 * a self-hosted server's administrator registers their own (Set up Zoom), and the after-call import
 * needs no review anywhere.
 */
export function zoomLine(name, piece, { cloud = false } = {}) {
  const label = { rtms: SETTINGS_WORDS.zoomRtms, panel: SETTINGS_WORDS.zoomPanel, import: SETTINGS_WORDS.zoomImport }[name] || name
  if (piece?.status === 'on') return { label, text: SETTINGS_WORDS.zoomOn, switchable: true, on: true }
  if (piece?.status === 'off-here') return { label, text: SETTINGS_WORDS.zoomOffHere, switchable: true, on: false }
  // the settings file has it off: no switch that does nothing, only the reason
  const text = name === 'import' ? SETTINGS_WORDS.zoomFileOff : cloud ? SETTINGS_WORDS.zoomWaiting : SETTINGS_WORDS.zoomFileOffSetup
  return { label, text, switchable: false, on: false }
}

/** Micro-dollars as dollars with cents ('12.50'). */
export const dollars = (micros) => (Math.max(0, Number(micros) || 0) / 1_000_000).toFixed(2)
/** Dollars typed into the budget box → micro-dollars, or null when it is not an amount. */
export function microsOf(text) {
  const value = Number(String(text).replace(/[$,\s]/g, ''))
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 1_000_000) : null
}

/** The fields Admin shows: self-host never has money fields or plan allowances. */
export function adminFields(view) {
  const base = ['on', 'hold', 'sessionMinutes', 'perPod', 'retentionDays', 'zoom', 'provider', 'today']
  return view?.cloud ? [...base, 'allowances', 'dailyBudgetMicros', 'spend'] : base
}
