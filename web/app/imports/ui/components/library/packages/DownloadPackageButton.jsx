import React, { useState } from 'react'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import DownloadIcon from '@mui/icons-material/Download'
import libraryApi from '../../../../api/client/library'
import { packageDownloadName } from './packageCopy.mjs'

/**
 * Download package: the item as a portable .slatebox.json any Slatebox server can bring in (Upload a package), with its
 * license and author kept on it.
 */
export default function DownloadPackageButton({ item, size = 'medium', variant = 'outlined' }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function download() {
    setBusy(true)
    setProblem('')
    try {
      const pkg = await libraryApi.package({ itemId: item.id })
      const blob = new Blob([JSON.stringify(pkg)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = packageDownloadName(pkg)
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setProblem(error?.reason || 'The package could not be made just now.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button size={size} variant={variant} startIcon={<DownloadIcon aria-hidden />} onClick={download} disabled={busy} data-library-download-package="">
        {busy ? 'Preparing…' : 'Download package'}
      </Button>
      {problem && <Typography role="alert" variant="caption" color="error">{problem}</Typography>}
    </>
  )
}
