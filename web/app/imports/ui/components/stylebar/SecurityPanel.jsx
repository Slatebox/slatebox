import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../../jotai/atoms'
import { changeFor, panelFor, toggled } from '../../../api/common/security/panel.mjs'

const SEVERITY = { high: 'Fix first', medium: 'Check', low: 'To fill in' }

/**
 * Security properties of one note or line: what it is, the data it carries, encryption and
 * sign-in. Read with security.get and saved, one field at a time, with security.set (the same
 * actions the agent and the API call). A line can also show its properties as its label.
 */
export default function SecurityPanel({ slate, kind, id }) {
  const shareId = slate?.shareId ?? slate?.options?.shareId
  const setMessage = useSetAtom(globalMessage)
  const [report, setReport] = React.useState(null)
  const [error, setError] = React.useState(null)
  const [saving, setSaving] = React.useState(false)
  const [draft, setDraft] = React.useState({})
  const timer = React.useRef(null)

  React.useEffect(() => {
    let live = true
    setReport(null)
    setError(null)
    if (!shareId) { setError('Save the slate first.'); return undefined }
    Meteor.callAsync('security.get', { shareId })
      .then((r) => { if (live) setReport(r) })
      .catch((err) => { if (live) setError(err?.reason || err?.message || 'The security properties could not be read.') })
    return () => { live = false; clearTimeout(timer.current) }
  }, [shareId, kind, id])

  const save = async (change, { labelLines = false } = {}) => {
    setSaving(true)
    try {
      const r = await Meteor.callAsync('security.set', { shareId, ...change, ...(labelLines && { labelLines: true }) })
      setReport(r)
      setError(null)
      return r
    } catch (err) {
      setMessage({ visible: true, text: `Not saved: ${err?.reason || err?.message}`, severity: 'error', autoHide: 8000 })
      return null
    } finally {
      setSaving(false)
    }
  }

  if (error) return <p className="sb-value" role="status">{error}</p>
  if (!report) return <p className="sb-value" role="status">Reading security properties…</p>
  const panel = panelFor(report, kind, id)
  const onText = (field, value) => {
    setDraft((d) => ({ ...d, [field]: value }))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(changeFor(kind, id, field, value.trim())), 600)
  }
  const copyTables = () => {
    navigator.clipboard.writeText(report.markdown).then(
      () => setMessage({ visible: true, text: 'The parts and connections were copied as Markdown tables.', severity: 'info', autoHide: 5000 }),
      (err) => setMessage({ visible: true, text: `Could not copy: ${err?.message ?? err}`, severity: 'error', autoHide: 8000 })
    )
  }
  const { zoneName } = panel

  return (
    <div className="sb-security" style={{ display: 'grid', gap: 8, width: 280 }} aria-busy={saving}>
      {panel.fields.map((f) => {
        if (f.type === 'choice') {
          return (
            <label key={f.field} className="sb-field" style={{ display: 'grid', gap: 4 }}>
              <span className="sb-label">{f.label}</span>
              <select value={f.value} onChange={(e) => save(changeFor(kind, id, f.field, e.target.value))}
                style={{ font: "500 13px 'Manrope', system-ui, sans-serif", padding: '7px 8px', borderRadius: 8 }}>
                <option value="">Not set</option>
                {f.options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
              </select>
            </label>
          )
        }
        if (f.type === 'many') {
          return (
            <fieldset key={f.field} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="sb-label">{f.label}</legend>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {f.options.map((o) => (
                  <label key={o.key} className="sb-value" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input type="checkbox" checked={f.value.includes(o.key)} onChange={() => save(changeFor(kind, id, f.field, toggled(f.value, o.key)))} />
                    {o.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        }
        return (
          <label key={f.field} className="sb-field" style={{ display: 'grid', gap: 4 }}>
            <span className="sb-label">{f.label}</span>
            <input type="text" maxLength={f.max} value={draft[f.field] ?? f.value} onChange={(e) => onText(f.field, e.target.value)} />
          </label>
        )
      })}
      {zoneName && <p className="sb-value" style={{ margin: 0 }}>Inside the trust boundary {zoneName}.</p>}
      {panel.findings.length > 0 && (
        <div role="list" aria-label="Checks">
          <div className="sb-label">Checks</div>
          {panel.findings.map((x) => (
            <p key={x.key} role="listitem" className="sb-value" style={{ margin: '0 0 4px' }}><strong>{SEVERITY[x.severity]}:</strong> {x.text}</p>
          ))}
        </div>
      )}
      {panel.stride.length > 0 && (
        <details>
          <summary className="sb-label" style={{ cursor: 'pointer' }}>STRIDE questions</summary>
          {panel.stride.map((q) => <p key={q.letter} className="sb-value" style={{ margin: '4px 0' }}><strong>{q.category}:</strong> {q.question}</p>)}
        </details>
      )}
      <div className="sb-actions" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="sb-quiet" onClick={copyTables}>Copy tables</button>
        {kind === 'line' && Object.keys(panel.props).length > 0 && (
          <button type="button" className="sb-primary" disabled={saving}
            onClick={() => save({ lines: { [id]: panel.props } }, { labelLines: true })}>Show on the line</button>
        )}
      </div>
    </div>
  )
}
