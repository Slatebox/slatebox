import React, { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../../../jotai/atoms'
import { leftOutNotice } from '../../../../api/common/left-out.mjs'
import libraryApi from '../../../../api/client/library'
import { tellOfCopy } from '../gallery/galleryCopy.mjs'
import { importErrorText, readPackageFile } from './packageCopy.mjs'

/**
 * Upload a package (My library): a .slatebox.json someone downloaded from a Slatebox server, brought in as the person's
 * own draft and copied at once (a course: a project of theirs). It is checked in full here, signed or not.
 */
export default function ImportPackageDialog({ open, onClose, onDone }) {
  const [read, setRead] = useState(null)
  const notify = useSetAtom(globalMessage)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const reset = () => { setRead(null); setProblem(''); setBusy(false) }
  async function pick(event) {
    const file = event.target.files?.[0]
    setProblem('')
    setRead(null)
    if (!file) return
    if (file.size > 8 * 1024 * 1024) { setProblem('A library package is at most 8 MB.'); return }
    const answer = readPackageFile(await file.text())
    if (answer.problem) setProblem(answer.problem)
    else setRead(answer)
  }
  async function bringIn() {
    setBusy(true)
    setProblem('')
    try {
      const made = await libraryApi.importPackage({ package: read.pkg, copy: true })
      reset()
      const left = leftOutNotice(made)
      if (left) notify({ ...left, text: made.warnings.join(' ') })
      else tellOfCopy(made, notify)
      onDone(made)
    } catch (error) {
      setProblem(importErrorText(error))
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={() => { reset(); onClose() }} aria-labelledby="import-package-title" fullWidth maxWidth="sm">
      <DialogTitle id="import-package-title">Upload a library package</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          A .slatebox.json file from any Slatebox server&apos;s Download package. It becomes your own copy here, with its author and license kept on it.
        </Typography>
        <input type="file" accept=".json,application/json" onChange={pick} aria-label="Choose a library package" data-import-package-file="" />
        {read && (
          <Alert severity="info" sx={{ mt: 2 }} data-import-package-summary="">
            <strong>{read.title}</strong> ({read.kind}){read.author ? ` by ${read.author}` : ''}{read.origin ? `, from ${read.origin}` : ''}. {read.license}.
          </Alert>
        )}
        {problem && <Alert severity="warning" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => { reset(); onClose() }}>Cancel</Button>
        <Button variant="contained" disabled={!read || busy} onClick={bringIn} data-import-package-go="">{busy ? 'Bringing it in…' : 'Bring it in and copy'}</Button>
      </DialogActions>
    </Dialog>
  )
}
