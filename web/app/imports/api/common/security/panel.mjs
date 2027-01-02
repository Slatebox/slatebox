// What the Security panel shows for one note or line (ui/components/stylebar/SecurityPanel.jsx):
// its fields with their choices and values, the checks about it and about the slate as a whole, and its STRIDE questions. Pure,
// so it is tested without a browser.
import { AT_REST, AUTH, CARRIES, DATA_CLASSES, ELEMENTS, IN_TRANSIT, PROTOCOLS, SECURITY_LIMITS, lineSummary } from './model.mjs'

const NOTE_FORM = [
  { field: 'element', label: 'What it is', type: 'choice', options: ELEMENTS },
  { field: 'data', label: 'Data it holds', type: 'many', options: DATA_CLASSES },
  { field: 'atRest', label: 'Encrypted at rest', type: 'choice', options: AT_REST },
  { field: 'auth', label: 'How callers sign in', type: 'choice', options: AUTH },
  { field: 'notes', label: 'Notes for a reviewer', type: 'text', max: SECURITY_LIMITS.text },
]
const BOUNDARY_FORM = [
  { field: 'element', label: 'What it is', type: 'choice', options: ELEMENTS },
  { field: 'notes', label: 'Who is trusted inside', type: 'text', max: SECURITY_LIMITS.text },
]
const LINE_FORM = [
  { field: 'protocol', label: 'Protocol', type: 'choice', options: PROTOCOLS },
  { field: 'ports', label: 'Ports', type: 'text', max: SECURITY_LIMITS.ports },
  { field: 'carries', label: 'It moves', type: 'many', options: CARRIES },
  { field: 'data', label: 'Data it carries', type: 'many', options: DATA_CLASSES },
  { field: 'inTransit', label: 'Encrypted in transit', type: 'choice', options: IN_TRANSIT },
  { field: 'auth', label: 'How the caller signs in', type: 'choice', options: AUTH },
  { field: 'notes', label: 'Notes for a reviewer', type: 'text', max: SECURITY_LIMITS.text },
]

/**
 * The panel for one item. report: what security.get answers. → { fields, label, findings, slateFindings, stride, zone }.
 * label: what Show on the line writes, '' when the properties make none (ports and notes alone do not).
 * slateFindings are about no one item (no trust boundary yet), so every item's panel has them.
 * A note typed as a trust boundary shows only what a boundary takes.
 */
export function panelFor(report, kind, id) {
  const props = (kind === 'line' ? report?.security?.lines?.[id] : report?.security?.notes?.[id]) || {}
  const form = kind === 'line' ? LINE_FORM : props.element === 'boundary' ? BOUNDARY_FORM : NOTE_FORM
  const fields = form.map((f) => ({ ...f, value: props[f.field] ?? (f.type === 'many' ? [] : '') }))
  const findings = (report?.findings || []).filter((x) => x.target?.type === kind && x.target.id === id)
  const slateFindings = (report?.findings || []).filter((x) => x.target?.type === 'slate')
  const stride = (report?.stride || []).find((x) => x.target?.type === kind && x.target.id === id)?.prompts ?? []
  const zone = kind === 'note' ? report?.zones?.[id] ?? null : null
  return { props, fields, label: kind === 'line' ? lineSummary(props) : '', findings, slateFindings, stride, zone, zoneName: zone ? report?.boundaries?.[zone] ?? 'a trust boundary' : null }
}

/** The change one control makes: { notes|lines: { id: { field: value | null } } }. */
export function changeFor(kind, id, field, value) {
  const clear = value === '' || value === undefined || (Array.isArray(value) && !value.length)
  return { [kind === 'line' ? 'lines' : 'notes']: { [id]: { [field]: clear ? null : value } } }
}

/** A list field with one choice turned on or off. */
export function toggled(list = [], key) {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
}
