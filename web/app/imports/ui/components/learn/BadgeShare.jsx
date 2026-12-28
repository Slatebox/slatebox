// An earned badge's sharing, for its holder (My courses): the certificate as a PDF, Add to LinkedIn (with the fields to copy), Share on LinkedIn
// (the post's preview is the badge's share card), Copy a suggested post, Copy Markdown for a README badge, and the one
// choice: their name on the share card and the README badge, off unless they turn it on (learn.setCertificateSharing).
// The words and addresses are badge-share.mjs, the same /verify uses. Nothing here posts anywhere.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import AddToLinkedIn, { copyText } from './AddToLinkedIn'
import learnApi from '../../../api/client/learn'
import { linkedInShareUrl, readmeMarkdown, suggestedPost } from '../../../api/common/learn/badge-share.mjs'

/** cert: a My courses certificate (my-courses.mjs certificateOf); title: the course's title. */
export default function BadgeShare({ cert, title }) {
  const [showName, setShowName] = useState(cert?.sharing?.showName === true)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  if (!cert?.verifyUrl) return null
  const record = { course: { title }, badge: cert.badge, issuer: cert.issuer, verifyUrl: cert.verifyUrl }
  const toggle = async (next) => {
    setBusy(true)
    setSaid('')
    try {
      const out = await learnApi.setCertificateSharing({ certificateId: cert.certificateId, showName: next })
      setShowName(out?.sharing?.showName === true)
      setSaid(next ? 'Your name is on the share picture and README badge.' : 'Your name is off the share picture and README badge.')
    } catch (error) {
      setSaid(error?.reason || 'That could not be changed just now. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box data-badge-share={cert.certificateId} sx={{ display: 'grid', gap: 0.75 }}>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {cert.linkedInUrl && <AddToLinkedIn linkedInUrl={cert.linkedInUrl} issuer={cert.issuer || 'Slatebox'} />}
        <Button size="small" component="a" href={`${cert.verifyUrl}/certificate.pdf`} download data-certificate-pdf="">Download PDF</Button>
        <Button size="small" component="a" href={linkedInShareUrl(cert.verifyUrl)} target="_blank" rel="noopener noreferrer" data-badge-share-linkedin="">Share on LinkedIn</Button>
        <Button size="small" onClick={() => copyText(suggestedPost(record), setSaid, 'Suggested post copied. Paste it into your LinkedIn post.')} data-badge-share-post="">Copy a suggested post</Button>
        <Button size="small" onClick={() => copyText(readmeMarkdown(record), setSaid, 'Markdown copied. Paste it into your README.')} data-badge-share-markdown="">Copy Markdown</Button>
      </Box>
      <FormControlLabel
        control={<Switch size="small" checked={showName} disabled={busy} onChange={(e) => toggle(e.target.checked)} inputProps={{ 'data-badge-share-name': '' }} />}
        label={<Typography variant="body2">Show my name on the share picture and README badge</Typography>}
      />
      <Typography role="status" aria-live="polite" variant="caption" color="text.secondary" sx={{ minHeight: '1.2em', overflowWrap: 'anywhere' }}>{said}</Typography>
    </Box>
  )
}
