// Ask Slatebox's Google card ("import from Google Drive", "bring in a Google Doc"): "Choose in Google
// Picker" opens Google's own Picker from the person's click (the enterprise client's google.picker hook,
// handed in as Picker); the file they choose goes to google.importFile (MCP import_google_file) on this slate
// as one suggestion to keep or discard. Agents cannot open the Picker (it runs in the browser): their way
// is google.importFile for files already shared with Slatebox. Prop-driven (no Meteor).
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { importGoogleFile } from '../../../api/common/chat-intents/import-flow.mjs'

export const GOOGLE_UNAVAILABLE = 'Importing from Google Drive is not available on this server.'

/** Picker: ({ onChosen(file|null), disabled }) => the button (enterprise). call(method, input), shareId, onDone(outcome). */
export default function GoogleImportCard({ Picker = null, call, shareId = null, onDone = () => {} }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  if (!Picker) return (
    <Typography variant="body2" data-google-import-card="unavailable" sx={{
      color: "text.secondary"
    }}>{GOOGLE_UNAVAILABLE}</Typography>
  );
  const chosen = async (file) => {
    if (!file) return
    setBusy(true)
    setNote(`Bringing in ${file.name || 'the file'}…`)
    const outcome = await importGoogleFile(file, call, { shareId })
    setBusy(false)
    setNote(outcome.kind === 'suggestion' ? '' : outcome.reply)
    if (outcome.kind === 'suggestion' || outcome.kind === 'added') onDone(outcome)
  }
  return (
    <Box data-google-import-card="ready" sx={{ mt: 0.5 }}>
      <Picker onChosen={chosen} disabled={busy} label="Choose in Google Picker" />
      {note && <Typography role="status" variant="body2" data-google-import-note="">{note}</Typography>}
    </Box>
  )
}
