// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Send to compliance tool, beside a signed-off (attested) version: the app renders
// <EnterpriseSlot name="attestation.sendEvidence" attestationId={id} /> and this fills it. One
// button; it opens a picker of the connected tools only, then the control (document, test, task)
// in that tool: a list where the tool has one (a pasted id or link works there too: lists are
// capped), else paste its id or link. Sends the version's PDF
// report (or the full bundle as a ZIP where the tool takes it) and lists where it already went.
// With no tool connected it links to Integrations; with none offered here it renders nothing. Also
// beside a training report or after-action report (Compliance evidence), sent with learn.evidence.send.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { errorText, useComplianceTools } from './ComplianceTools'

// A training report (trn_…) or after-action report (aar_…) from Compliance evidence (TrainingEvidence.jsx).
const REPORT_ID = /^(trn|aar)_[A-Za-z0-9]{16,40}$/

const when = (iso) => {
  try {
    return new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
  } catch {
    return iso
  }
}

export default function SendToCompliance({ attestationId }) {
  const { state } = useComplianceTools()
  const [open, setOpen] = useState(false)
  const [destination, setDestination] = useState('')
  const [targets, setTargets] = useState(null)
  // The control: one picked from the list (choice), or what the person typed or pasted (typed).
  const [choice, setChoice] = useState(null)
  const [typed, setTyped] = useState('')
  const target = choice && typed === choice.label ? choice.id : typed
  const clearTarget = () => {
    setChoice(null)
    setTyped('')
  }
  const [format, setFormat] = useState('pdf')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [sent, setSent] = useState([])
  const connected = (state?.destinations || []).filter((d) => d.connected)
  const tool = connected.find((d) => d.id === destination) || null

  useEffect(() => {
    if (!attestationId || !connected.length) return
    Meteor.callAsync('evidence.sent', { attestationId }).then((r) => setSent(r.deliveries || [])).catch(() => setSent([]))
  }, [attestationId, connected.length])

  useEffect(() => {
    setTargets(null)
    clearTarget()
    setFormat('pdf')
    if (!tool?.target.list) return
    Meteor.callAsync('evidence.targets', { destination: tool.id }).then((r) => setTargets(r.list ? r.targets : null)).catch((e) => setNote(errorText(e)))
  }, [tool?.id])

  if (!attestationId || !state?.enabled || !state.ready || !state.destinations?.length) return null
  if (!connected.length) {
    return (
      <Typography variant="body2" data-send-evidence="none">
        <Link href="/integrations?tab=compliance">Connect a compliance tool</Link> to send this version to Drata, Sprinto, Vanta and others.
      </Typography>
    )
  }
  const pick = () => {
    setOpen(true)
    setNote('')
    if (!destination && connected.length === 1) setDestination(connected[0].id)
  }
  const send = () => {
    setBusy(true)
    setNote('')
    const fields = { destination: tool.id, target: target.trim(), ...(tool.formats.length > 1 && { format }) }
    // a training report or after-action report goes through learn.evidence.send (its activity log entry keeps the hash)
    const call = REPORT_ID.test(String(attestationId)) ? Meteor.callAsync('learn.evidence.send', { reportId: attestationId, ...fields }) : Meteor.callAsync('evidence.send', { attestationId, ...fields })
    call.then((r) => {
      setNote(`Sent to ${r.destinationName}. Check it there.`)
      setSent((rows) => [{ destination: r.destination, destinationName: r.destinationName, target: r.target, url: r.url, fileName: r.fileName, format: r.format, sentAt: r.sentAt }, ...rows])
      clearTarget()
    }).catch((e) => setNote(errorText(e))).finally(() => setBusy(false))
  }
  const targetLabel = tool ? tool.target.label : 'Control'
  return (
    <Box data-send-evidence="connected" sx={{ display: 'grid', gap: 1 }}>
      {!open && <Box><Button size="small" variant="outlined" data-send-evidence-open="" onClick={pick}>Send to compliance tool</Button></Box>}
      {open && (
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <TextField select size="small" label="Compliance tool" value={destination} onChange={(e) => setDestination(e.target.value)} sx={{ minWidth: 180 }} slotProps={{
              htmlInput: { 'data-send-evidence-tool': '' }
            }}>
              {connected.map((d) => <MenuItem key={d.id} value={d.id}><VendorName vendor={d.id} size={22} mark={14}>{d.name}</VendorName></MenuItem>)}
            </TextField>
            {tool && tool.formats.length > 1 && (
              <TextField select size="small" label="File" value={format} onChange={(e) => setFormat(e.target.value)} sx={{ minWidth: 160 }}>
                <MenuItem value="pdf">PDF report</MenuItem>
                <MenuItem value="zip">Full bundle (ZIP)</MenuItem>
              </TextField>
            )}
          </Box>
          {tool && (targets ? (
            <Autocomplete size="small" freeSolo options={targets} value={choice} inputValue={typed}
              getOptionLabel={(o) => (typeof o === 'string' ? o : o.label)} isOptionEqualToValue={(o, v) => o.id === v.id}
              onChange={(_e, value) => setChoice(value && typeof value === 'object' ? value : null)}
              onInputChange={(_e, value) => setTyped(value || '')}
              renderInput={(params) => <TextField {...params} label={targetLabel} helperText={tool.target.hint} slotProps={{
                ...params.slotProps,
                htmlInput: { ...params.slotProps.htmlInput, spellCheck: false }
              }} />}
              data-send-evidence-target="" />
          ) : (
            <TextField size="small" label={targetLabel} value={typed} onChange={(e) => setTyped(e.target.value)} helperText={tool.target.hint}
              slotProps={{
                htmlInput: { spellCheck: false, 'data-send-evidence-target': '' }
              }} />
          ))}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="contained" size="small" data-send-evidence-send="" disabled={busy || !tool || !target.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</Button>
            <Button size="small" onClick={() => setOpen(false)} disabled={busy}>Close</Button>
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2">{note}</Typography>}
      {sent.length > 0 && (
        <Box component="ul" sx={{ m: 0, pl: 2.5 }} data-send-evidence-sent="">
          {sent.map((d) => (
            <Typography component="li" variant="body2" key={`${d.destination}-${d.target}-${d.sentAt}`}>
              <VendorName vendor={d.destination} size={20} mark={12} sx={{ verticalAlign: 'middle' }}>{d.destinationName}</VendorName>: {d.url ? <Link href={d.url} target="_blank" rel="noopener noreferrer">{d.target}</Link> : d.target} ({d.format.toUpperCase()}) · {when(d.sentAt)}
            </Typography>
          ))}
        </Box>
      )}
    </Box>
  );
}
