// Ask Slatebox's file card ("import this file", "import this drawio"): the chat's attachment, or a file the
// person chooses here, goes to slates.importDiagram (MCP import_diagram) on this slate as suggestions to keep
// or discard. A whiteboard photo, a PDF or a Word document is read by the agent, as Import a diagram does.
// Prop-driven (no Meteor), so the tests render it directly.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { IMPORT_ACCEPT, IMPORT_PHOTO_EXTENSIONS, IMPORT_TAKES } from '../../../api/common/diagram-formats.mjs'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { importFile } from '../../../api/common/chat-intents/import-flow.mjs'

/** A chosen File as the import takes it: { name, send(input) }, made smaller where that is needed, or an error sentence. */
async function readChosenFile(file, call, onProgress) {
  try {
    const { prepareImportFile, sendImport } = await import('../../../api/client/importUpload.js')
    const ready = await prepareImportFile(file)
    return { name: file.name, send: (input) => sendImport(ready, input, { call, onProgress }) }
  } catch (error) {
    return { error: error?.message || 'The file could not be read.' }
  }
}

/**
 * attachment: { name, data | text } that came with the message (runs at once), else a Choose a file button.
 * call(method, input), shareId, onDone(outcome).
 */
export default function FileImportCard({ attachment = null, call, shareId = null, onDone = () => {} }) {
  const picker = useRef(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useReleaseHold(busy) // (from the choice of the file until its notes are there: a reload would lose it)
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
    if (!chosen) return
    setBusy(true)
    setNote(`Getting ${chosen.name} ready…`)
    const file = await readChosenFile(chosen, call, ({ words }) => setNote(`${chosen.name}: ${words}`))
    setBusy(false)
    if (file.error) setNote(file.error)
    else await run(file)
  }
  return (
    <Box data-file-import-card={attachment ? 'attachment' : 'choose'} sx={{ mt: 0.5 }}>
      {!attachment && (
        <>
          <input ref={picker} type="file" hidden accept={[...IMPORT_ACCEPT, ...IMPORT_PHOTO_EXTENSIONS].join(',')} data-file-import-input="" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          <Button size="small" variant="contained" disabled={busy} data-file-import-choose="" onClick={() => picker.current?.click()}>Choose a file</Button>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>draw.io, Visio, Lucidchart, PowerPoint, Excalidraw, Mermaid, a whiteboard photo or a PDF. {IMPORT_TAKES} It comes in as notes to keep or discard.</Typography>
        </>
      )}
      {note && <Typography role="status" variant="body2" data-file-import-note="">{note}</Typography>}
    </Box>
  )
}
