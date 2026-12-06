// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The words of a generated architecture label (a part's, a group's, an outside system's name and its
// purpose), as every Slatebox label is written (review of the public living-architecture slates,
// 2026-12-06): American spelling (organisation → organization, colours → colors: us-spelling.mjs), "agent"
// or "agents" where a name said "AI" (an "AI services" group of model APIs is "Model providers", as the
// vendor catalog names it), and a name in sentence case with its list commas ("Accounts Teams and
// Billing" → "Accounts, teams and billing"). Proper names keep their capitals: a word with a capital
// inside it (GitHub, SlateboxJS, MongoDB), an acronym (API, MCP, SSO), a vendor the catalog knows
// (Stripe, Linear, Zoom) and the words given in keep (the product's own name). A name a person typed on
// a slate is theirs and never passes through here (run.mjs tidySpec keep). Pure.
import { usSpelling } from './spelling.mjs'
import { VENDORS } from './vendor-catalog.mjs'

const PROPER = new Set([
  ...VENDORS.flatMap((v) => String(v.name).split(/\s+/)),
  'Slatebox', 'Meteor', 'Node', 'React', 'Mongo', 'Keycloak', 'Caddy', 'Docker', 'Kubernetes', 'Google', 'Microsoft',
  'Linear', 'Slack', 'Zoom', 'Stripe', 'Daily', 'Canva', 'Notion', 'Figma', 'Mermaid', 'Excalidraw', 'Vanta', 'Drata',
  'Sprinto', 'Secureframe', 'Apple', 'Android', 'Chrome', 'Claude', 'ChatGPT', 'Anthropic', 'OpenAI', 'Gemini', 'Deepgram',
  'Hetzner', 'Linode', 'Scaleway', 'Azure', 'Terraform', 'Helm', 'Redis', 'Postgres', 'PostgreSQL', 'Raphael', 'Markdown',
  'English', 'Puerto', 'Rico',
].filter((w) => /^[A-Z]/.test(w)))

const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text)
// a word that is plain title case (Teams, Billing), as against a name (GitHub), an acronym (API, APIs) or a number
const plainTitle = (word) => /^[A-Z][a-z]+$/.test(word)

/** "AI" in a label said as agents: "AI services" → "Model providers", "AI agents" → "Agents", "AI settings" → "Agent settings". */
export function agentWords(text) {
  if (typeof text !== 'string' || !/\bAI\b/.test(text)) return text
  const out = text
    // a group of model APIs (OpenAI, Anthropic): the catalog's own name for it
    .replace(/\bAI (services|providers|APIs|vendors|platforms)\b/g, 'model providers')
    .replace(/\bAI (service|provider|API|vendor|platform)\b/g, 'model provider')
    .replace(/\b(?:AI and agents|agents and AI|AI agents and agents)\b/gi, 'agents')
    .replace(/\bAI ([Aa]gent)(s?)\b/g, (_m, a, s) => `${a.toLowerCase()}${s}`)
    // an adjective ("AI settings", "AI usage"): the agent's
    .replace(/\bAI(?= [A-Za-z])/g, 'agent')
    .replace(/\bAI\b/g, 'agents')
  // a sentence or name that started with the word starts with a capital still
  return /^[A-Z]/.test(text) ? capital(out) : out
}

/** "Accounts Teams and Billing" → "Accounts, Teams and Billing": a run of plural title-case words before "and" is a list. */
export function listCommas(name) {
  return String(name).replace(/\b((?:[A-Z][a-z]+s )+)([A-Z][a-z]+s?) and (?=\S)/g, (match, run, last) => {
    const items = [...run.trim().split(' '), last]
    if (items.length < 2 || !items.slice(0, -1).every((w) => /s$/.test(w))) return match
    return `${items.join(', ')} and `
  })
}

/** A name in sentence case: its first word capitalized, a plain title-case word after it lower case unless it is a proper name. */
export function sentenceCase(name, { keep = [] } = {}) {
  const kept = new Set([...PROPER, ...keep.flatMap((k) => String(k || '').split(/[\s/,.:()-]+/)).filter(Boolean)])
  const parts = String(name).split(/(\s+)/)
  let first = true
  return parts.map((part) => {
    if (!part.trim()) return part
    const lead = part.match(/^[^A-Za-z0-9]*/)[0]
    const core = part.slice(lead.length).replace(/[^A-Za-z0-9]+$/, '')
    const tail = part.slice(lead.length + core.length)
    let word = core
    if (first) word = capital(core)
    else if (plainTitle(core) && !kept.has(core)) word = core.toLowerCase()
    if (core) first = false
    return `${lead}${word}${tail}`
  }).join('')
}

/** A generated name: US spelling, agents for AI, its list commas, sentence case. */
export function labelName(name, { keep = [] } = {}) {
  if (typeof name !== 'string' || !name.trim()) return name
  return sentenceCase(listCommas(agentWords(usSpelling(name))), { keep })
}

/** A generated sentence (a purpose, a summary): US spelling and agents for AI; its case is the writer's. */
export function labelWords(text) {
  if (typeof text !== 'string' || !text) return text
  return agentWords(usSpelling(text))
}

/**
 * A spec (architecture/spec.mjs) with its generated names and purposes tidied: every element's except
 * those named in fixed (keys whose names a person typed: overrides:<repo>), and the spec's legend lines.
 * keep: words that stay capitalized (the product's and repository's names).
 */
export function tidySpec(spec, { fixed = [], keep = [] } = {}) {
  if (!spec?.elements) return spec
  const mine = new Set(fixed)
  const words = [...keep, spec.repo, ...String(spec.repo || '').split('/')]
  return {
    ...spec,
    elements: spec.elements.map((e) => (mine.has(e.key) ? e : {
      ...e,
      ...(typeof e.name === 'string' && { name: labelName(e.name, { keep: words }) }),
      ...(typeof e.purpose === 'string' && { purpose: labelWords(e.purpose) }),
    })),
    ...(Array.isArray(spec.legend) && { legend: spec.legend.map((line) => labelWords(line)) }),
  }
}

/** The agent's concept names of each deeper part ({ [part]: { [id]: { name, summary } } }), tidied. */
export function tidyConcepts(names, { keep = [] } = {}) {
  const out = {}
  for (const [part, byId] of Object.entries(names || {})) {
    out[part] = Object.fromEntries(Object.entries(byId || {}).map(([id, c]) => [id, c && typeof c === 'object' ? { ...c, ...(typeof c.name === 'string' && { name: labelName(c.name, { keep }) }), ...(typeof c.summary === 'string' && { summary: labelWords(c.summary) }) } : c]))
  }
  return out
}
