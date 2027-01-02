import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../../jotai/atoms'
import { callKept, watchLeave } from '../../../api/client/leaveSave'
import { WAITS_PREFIX, mayKeepWords } from '../../../api/common/clear-browser-storage.mjs'
import { panelFor, toggled } from '../../../api/common/security/panel.mjs'
import { securityDesk } from '../../../api/common/security/panel-words.mjs'

const SEVERITY = { high: 'Fix first', medium: 'Check', low: 'To fill in' }

// What waits to be saved, per person and slate: it outlives the panel (panel-words.mjs).
const desks = new Map()
function deskOf(shareId, tell) {
  const userId = Meteor.userId()
  const name = `${WAITS_PREFIX}${userId}:${shareId}:security`
  let held = desks.get(name)
  if (!held) {
    held = { tell }
    desks.set(name, held)
    held.desk = securityDesk({
      get: () => Meteor.callAsync('security.get', { shareId }),
      set: (input, idempotencyKey) => callKept('security.set', { shareId, ...input }, { idempotencyKey }),
      say: (text, severity) => held.tell({ visible: true, text, severity, autoHide: severity === 'error' ? 8000 : 15000 }),
      newKey: () => Random.id(24),
      keep: (list) => {
        try { if (list && mayKeepWords(userId)) sessionStorage.setItem(name, JSON.stringify(list)); else sessionStorage.removeItem(name) } catch { /* storage is blocked: the leave door is all there is */ }
      },
      kept: () => { try { const list = JSON.parse(sessionStorage.getItem(name)); return Array.isArray(list) ? list : null } catch { return null } },
    })
    const unwatch = watchLeave(name, () => {
      const going = held.desk.leaving()
      return going && { method: 'security.set', input: { shareId, ...going.input }, options: { idempotencyKey: going.key, after: going.after } }
    })
    held.done = () => { if (held.desk.idle() && desks.get(name) === held) { unwatch(); desks.delete(name) } }
  }
  held.tell = tell
  return held
}

/**
 * Security properties of one note or line: what it is, the data it carries, encryption and
 * sign-in. Read with security.get and saved, one item at a time, with security.set (the same
 * actions the agent and the API call). A line can also show its properties as its label.
 */
export default function SecurityPanel({ slate, kind, id }) {
  const shareId = slate?.shareId ?? slate?.options?.shareId
  const setMessage = useSetAtom(globalMessage)
  const [read, setRead] = React.useState(null) // { desk } | { error }
  const [, again] = React.useReducer((n) => n + 1, 0)

  React.useEffect(() => {
    let live = true
    setRead(null)
    if (!shareId) { setRead({ error: 'Save the slate first.' }); return undefined }
    const held = deskOf(shareId, setMessage)
    const close = held.desk.open(kind, id, () => { if (live) again() })
    held.desk.refresh().then(
      () => { if (live) setRead({ desk: held.desk }) },
      (err) => { if (live) setRead({ error: err?.reason || err?.message || 'The security properties could not be read.' }) }
    )
    return () => { live = false; close().then(held.done) }
  }, [shareId, kind, id, setMessage])

  if (read?.error) return <p className="sb-value" role="status">{read.error}</p>
  if (!read) return <p className="sb-value" role="status">Reading security properties…</p>
  const { desk } = read
  const report = desk.report()
  const saving = desk.busy()
  const panel = panelFor(report, kind, id)
  const save = (field, value) => desk.choose(kind, id, field, value)
  const copyTables = () => {
    navigator.clipboard.writeText(report.markdown).then(
      () => setMessage({ visible: true, text: 'The parts and connections were copied as Markdown tables.', severity: 'info', autoHide: 5000 }),
      (err) => setMessage({ visible: true, text: `Could not copy: ${err?.message ?? err}`, severity: 'error', autoHide: 8000 })
    )
  }
  const { zoneName } = panel

  return (
    <div className="sb-security" style={{ display: 'grid', gap: 8, width: 280 }} aria-busy={saving}>
      {panel.fields.map((field) => {
        const f = { ...field, value: desk.words(kind, id, field.field) ?? field.value }
        if (f.type === 'choice') {
          return (
            <label key={f.field} className="sb-field" style={{ display: 'grid', gap: 4 }}>
              <span className="sb-label">{f.label}</span>
              <select value={f.value} onChange={(e) => save(f.field, e.target.value)}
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
                    <input type="checkbox" checked={f.value.includes(o.key)} onChange={() => save(f.field, toggled(f.value, o.key))} />
                    {o.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        }
        const theirs = desk.theirs(kind, id, f.field)
        return (
          <div key={f.field} style={{ display: 'grid', gap: 4 }}>
            <label className="sb-field" style={{ display: 'grid', gap: 4 }}>
              <span className="sb-label">{f.label}</span>
              <input type="text" maxLength={f.max} value={f.value}
                onChange={(e) => desk.type(kind, id, f.field, e.target.value)} onBlur={() => desk.leave(kind, id, f.field)} />
            </label>
            {theirs !== undefined && (
              <div role="alert" className="sb-value">
                {theirs ? `Somebody else wrote here meanwhile: “${theirs}”` : 'Somebody else emptied this meanwhile.'}
                <div className="sb-actions">
                  <button type="button" className="sb-quiet" onClick={() => desk.settle(kind, id, f.field, false)}>Use theirs</button>
                  <button type="button" className="sb-quiet" onClick={() => desk.settle(kind, id, f.field, true)}>Keep mine</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
      {zoneName && <p className="sb-value" style={{ margin: 0 }}>Inside the trust boundary {zoneName}.</p>}
      {[['Checks', panel.findings], ['Checks on the whole slate', panel.slateFindings]].map(([label, findings]) => findings.length > 0 && (
        <div key={label} role="list" aria-label={label}>
          <div className="sb-label">{label}</div>
          {findings.map((x) => (
            <p key={x.key} role="listitem" className="sb-value" style={{ margin: '0 0 4px' }}><strong>{SEVERITY[x.severity]}:</strong> {x.text}</p>
          ))}
        </div>
      ))}
      {panel.stride.length > 0 && (
        <details>
          <summary className="sb-label" style={{ cursor: 'pointer' }}>STRIDE questions</summary>
          {panel.stride.map((q) => <p key={q.letter} className="sb-value" style={{ margin: '4px 0' }}><strong>{q.category}:</strong> {q.question}</p>)}
        </details>
      )}
      <div className="sb-actions" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="sb-quiet" onClick={copyTables}>Copy tables</button>
        {panel.label && (
          <button type="button" className="sb-primary"
            onClick={() => desk.label(id)}>Show on the line</button>
        )}
      </div>
    </div>
  )
}
