// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A compliance tool on the Integrations page (enterprise/server/evidence): each tool a signed-off
// version can be sent to (Drata, Sprinto, Strike Graph, Oneleet and the rest) is a tile on the
// Compliance tab, and its side sheet holds ComplianceTool: connected with the key the person makes in
// that tool (sealed on the server, never shown again) or in one click where the tool offers it, and
// Disconnect. Sending happens beside each signed-off version (SendToCompliance). Free for everyone;
// renders nothing until signed-off versions can be sent.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import VendorLogo from '/imports/ui/components/VendorLogo.jsx'
import VendorLinks from '/imports/ui/components/VendorLinks.jsx'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { followSignIn, openSignInWindow } from './signin'
import { useSheet } from './sheet'
import { plainInputAttrs, secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

export const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/** The tools and this person's connections; refresh() asks again. */
export function useComplianceTools() {
  const [state, setState] = useState(null)
  // answered once (status or refusal): the Integrations page waits for it before picking its tab
  const [ready, setReady] = useState(false)
  const refresh = () => Meteor.callAsync('evidence.destinations', {}).then(setState).catch((e) => {
    enterpriseSlots.lockIfRefused(e)
    setState(null)
  }).finally(() => setReady(true))
  useEffect(() => { refresh() }, [])
  return { state, refresh, ready }
}

/** One-click tools: the window opens inside the click, then follows the tool's sign-in. */
async function connectOAuth(destination) {
  const win = openSignInWindow()
  try {
    const started = await Meteor.callAsync('evidence.connect', { destination })
    const outcome = await followSignIn(win, started).promise
    try { if (win && !win.closed) win.close() } catch {}
    return outcome
  } catch (error) {
    try { win?.close() } catch {}
    throw error
  }
}

function ConnectForm({ tool, onDone, onCancel }) {
  const [values, setValues] = useState(() => Object.fromEntries(tool.fields.map((f) => [f.id, f.options?.[0]?.id || ''])))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const missing = tool.fields.some((f) => f.required && !String(values[f.id] || '').trim())
  const submit = (e) => {
    e.preventDefault()
    setBusy(true)
    setNote('')
    Meteor.callAsync('evidence.connect', { destination: tool.id, fields: values })
      .then((r) => onDone(r.checked === false
        ? `${tool.name} is connected. ${tool.name} has no way to check a key ahead of time, so your first send checks it.`
        : r.account ? `${tool.name} is connected (${r.account}).` : `${tool.name} is connected.`))
      .catch((err) => setNote(errorText(err)))
      .finally(() => setBusy(false))
  }
  return (
    <Box component="form" onSubmit={submit} data-compliance-connect-form={tool.id} sx={{ display: 'grid', gap: 1.25, mt: 1.25 }}>
      {tool.fields.map((f) => (f.options ? (
        <TextField key={f.id} select size="small" label={f.label} value={values[f.id]} helperText={f.help} onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}>
          {f.options.map((o) => <MenuItem key={o.id} value={o.id}>{o.name}</MenuItem>)}
        </TextField>
      ) : (
        <TextField key={f.id} size="small" label={f.label} required={f.required} type={f.mask ? 'password' : 'text'} placeholder={f.placeholder}
          value={values[f.id]} helperText={f.help} onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
          slotProps={{
            htmlInput: { spellCheck: false, ...(f.mask ? secretInputAttrs(`compliance ${f.id}`) : plainInputAttrs(`compliance ${f.id}`)), 'data-compliance-field': f.id }
          }} />
      )))}
      <VendorLinks links={tool.links} vendor={tool.id} />
      <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>
        {tool.checks ? `Slatebox checks it with ${tool.name}, then keeps it sealed on the server.` : `Slatebox keeps it sealed on the server; ${tool.name} has no way to check it ahead of time, so your first send does.`} It is never shown again.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button type="submit" variant="contained" disabled={busy || missing} data-compliance-connect-save="">{busy ? 'Checking…' : `Connect ${tool.name}`}</Button>
        <Button onClick={onCancel} disabled={busy}>Cancel</Button>
      </Box>
      {note && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  );
}

// "an evidence item", "a control"
const withArticle = (noun) => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`

function ToolRow({ tool, onChanged, bare = false }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const needsReconnect = tool.status === 'needs_reconnect' || tool.status === 'needs_sign_in'
  const connect = () => {
    setNote('')
    if (tool.auth === 'delegate') {
      setNote(tool.setup || `Connect ${tool.name} on its own card.`)
      return
    }
    if (tool.auth !== 'oauth') {
      setOpen(true)
      return
    }
    setBusy(true)
    connectOAuth(tool.id).then((outcome) => {
      if (!outcome.ok) setNote(outcome.message || `${tool.name} didn't finish connecting. Try again.`)
      return onChanged()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const disconnect = () => Meteor.callAsync('evidence.disconnect', { destination: tool.id })
    .then((r) => {
      const where = tool.auth === 'oauth'
        ? (r?.revoked ? ` Its access at ${tool.name} is ended too.` : ` End Slatebox's access in ${tool.name} too.`)
        : ` Delete the key in ${tool.name} too.`
      setNote(`${tool.name} is disconnected.${where} Files already sent stay in ${tool.name}.`)
      onChanged()
    })
    .catch((e) => setNote(errorText(e)))
  let state = 'none'
  if (tool.connected) state = 'connected'
  else if (needsReconnect) state = 'needs_reconnect'
  return (
    <Box data-compliance-tool={tool.id} data-state={state} sx={bare ? {} : { borderTop: '1px solid', borderColor: 'divider', pt: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {!bare && (
          <Box sx={{ flex: 1, minWidth: 140, display: 'flex', alignItems: 'center', gap: 1 }}>
            <VendorLogo vendor={tool.id} size={30} mark={18} radius="8px" decorative />
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>{tool.name}</Typography>
          </Box>
        )}
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            flex: '2 1 200px'
          }}>
          {tool.connected && (tool.account ? `Connected (${tool.account}).` : 'Connected.')}
          {tool.connected && tool.checked === false && ' Not checked yet: your first send checks the key.'}
          {needsReconnect && `${tool.name} needs you to connect again.`}
          {!tool.connected && !needsReconnect && `Sends to ${withArticle(tool.target.label.toLowerCase())}, as ${tool.formats.map((f) => f.toUpperCase()).join(' or ')}.`}
        </Typography>
        {(!tool.connected || needsReconnect) && !open && <Button size="small" variant="outlined" disabled={busy} data-compliance-connect={tool.id} onClick={connect}>{needsReconnect ? 'Connect again' : 'Connect'}</Button>}
        {tool.connected && tool.auth !== 'delegate' && !confirming && <Button size="small" color="error" data-compliance-disconnect={tool.id} onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      {open && <ConnectForm tool={tool} onCancel={() => setOpen(false)} onDone={(text) => { setOpen(false); setNote(text); onChanged() }} />}
      {confirming && (
        <Box role="alertdialog" aria-label={`Disconnect ${tool.name}?`} sx={{ mt: 1 }}>
          <Typography variant="body2">Disconnect {tool.name}? Slatebox forgets your key. Files already sent stay in {tool.name}.</Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 0.75 }}>{note}</Typography>}
      {note && (tool.auth === 'delegate' || tool.auth === 'oauth') && !tool.connected && <VendorLinks links={tool.links} vendor={tool.id} sx={{ mt: 0.5 }} />}
    </Box>
  );
}

/** One compliance tool (its id), in its side sheet on the Integrations page. */
export default function ComplianceTool({ id }) {
  const { state, refresh } = useComplianceTools()
  const sheet = useSheet()
  const tool = state?.enabled && state.ready ? (state.destinations || []).find((d) => d.id === id) : null
  if (!tool) return null
  return (
    <Box data-compliance-tools="" sx={{ display: 'grid', gap: 1.25 }}>
      <Typography variant="body2">
        Send a signed-off version of a diagram (who reviewed it, when, and its content hash) to the control it is evidence for, from Versions › Signed off on any slate.
      </Typography>
      {!state.vault && <Typography variant="body2">Connecting needs the server&apos;s key-encryption key, which is not set.</Typography>}
      <ToolRow tool={tool} bare={Boolean(sheet?.bare)} onChanged={() => { sheet?.onChanged?.(); return refresh() }} />
    </Box>
  )
}
