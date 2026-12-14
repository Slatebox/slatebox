// Ask Slatebox's file card ("import this file", "import this drawio"): the chat's attachment, or a file the
// person chooses here, goes to slates.importDiagram (MCP import_diagram) on this slate as suggestions to keep
// or discard. A whiteboard photo, a PDF or a Word document is read by the agent, as Import a diagram does.
// Prop-driven (no Meteor), so the tests render it directly.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { IMPORT_ACCEPT, IMPORT_MAX_BYTES } from '../../../api/common/diagram-formats.mjs'
import { importFile } from '../../../api/common/chat-intents/import-flow.mjs'

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** A browser File as the import takes it: { name, data } (base64), or an error sentence. */
export async function readChosenFile(file) {
  if (!file) return null
  if (file.size > IMPORT_MAX_BYTES) return { error: 'The file is larger than 5 MB.' }
  return { name: file.name, data: base64(await file.arrayBuffer()) }
}

/**
 * attachment: { name, data | text } that came with the message (runs at once), else a Choose a file button.
 * call(method, input), shareId, onDone(outcome).
 */
export default function FileImportCard({ attachment = null, call, shareId = null, onDone = () => {} }) {
  const picker = useRef(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (file) => {
    setBusy(true)
    setNote(`Bringing in ${file.name}…`)
    const outcome = await importFile(file, call, { shareId })
    setBusy(false)
    setNote(outcome.kind === 'error' ? outcome.reply : '')
    if (outcome.kind !== 'error') onDone(outcome)
  }
  useEffect(() => { if (attachment) run(attachment) }, [])
  const choose = async (chosen) => {
    const file = await readChosenFile(chosen)
    if (file?.error) setNote(file.error)
    else if (file) await run(file)
  }
  return (
    <Box data-file-import-card={attachment ? 'attachment' : 'choose'} sx={{ mt: 0.5 }}>
      {!attachment && (
        <>
          <input ref={picker} type="file" hidden accept={IMPORT_ACCEPT.join(',')} data-file-import-input="" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          <Button size="small" variant="contained" disabled={busy} data-file-import-choose="" onClick={() => picker.current?.click()}>Choose a file</Button>
          <Typography
            variant="caption"
            component="p"
            sx={{
              color: "text.secondary",
              mt: 0.5
            }}>draw.io, Visio, Lucidchart, PowerPoint, Excalidraw, Mermaid, a whiteboard photo or a PDF, up to 5 MB. It comes in as notes to keep or discard.</Typography>
        </>
      )}
      {note && <Typography role="status" variant="body2" data-file-import-note="">{note}</Typography>}
    </Box>
  );
}
