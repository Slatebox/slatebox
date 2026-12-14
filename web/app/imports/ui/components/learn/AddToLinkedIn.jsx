// Add to LinkedIn, wherever an earned badge shows (the certificate toast, Claim your badge, My courses, Badges earned;
// /verify draws its own): LinkedIn's Add to profile address, filled in, and beside it "If LinkedIn didn't fill these
// in", the same fields to copy one by one (LinkedIn's form may open empty: LinkedIn help a528030). A plain link: nothing
// is sent to LinkedIn by Slatebox. The fields come from the address itself (badge-share.mjs linkedInFields).
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Typography from '@mui/material/Typography'
import ContentCopy from '@mui/icons-material/ContentCopy'
import { linkedInFields } from '../../../api/common/learn/badge-share.mjs'

/** Copies text, saying so in `said` (the text itself when the clipboard is not there to copy to). */
export async function copyText(text, setSaid, done = 'Copied.') {
  try {
    await navigator.clipboard.writeText(text)
    setSaid(done)
  } catch {
    setSaid(text)
  }
}

export default function AddToLinkedIn({ linkedInUrl, issuer = 'Slatebox', size = 'small', color, sx, buttonSx }) {
  const [anchor, setAnchor] = useState(null)
  const [said, setSaid] = useState('')
  const fields = linkedInFields(linkedInUrl, { issuer })
  if (!fields.length) return null
  return (
    <Box data-add-to-linkedin="" sx={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5, ...sx }}>
      <Button size={size} variant="outlined" color={color} component="a" href={linkedInUrl} target="_blank" rel="noopener noreferrer" data-linkedin-add="" sx={{ whiteSpace: 'nowrap', ...buttonSx }}>
        Add to LinkedIn
      </Button>
      <Button size={size} color={color} onClick={(e) => { setSaid(''); setAnchor(e.currentTarget) }} aria-haspopup="dialog" data-linkedin-fields-open="" sx={{ textTransform: 'none', whiteSpace: 'nowrap', ...buttonSx }}>
        If LinkedIn didn&apos;t fill these in
      </Button>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': 'LinkedIn fields to copy', sx: { p: 2, maxWidth: 420 } } }}>
        <Typography variant="subtitle2" component="h2" sx={{ mb: 0.5 }}>If LinkedIn didn&apos;t fill these in</Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mb: 1.5
          }}>Paste each one into LinkedIn&apos;s Add license or certification form.</Typography>
        <Box component="dl" data-linkedin-fields="" sx={{ m: 0, display: 'grid', gap: 1 }}>
          {fields.map((field) => (
            <Box key={field.key} data-linkedin-field={field.key}>
              <Typography component="dt" variant="caption" sx={{
                color: "text.secondary"
              }}>{field.label}</Typography>
              <Box component="dd" sx={{ m: 0, display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere', flex: 1 }}>{field.value}</Typography>
                <IconButton size="small" aria-label={`Copy ${field.label}`} onClick={() => copyText(field.value, setSaid, `${field.label} copied.`)}><ContentCopy fontSize="inherit" /></IconButton>
              </Box>
              {field.hint && <Typography variant="caption" sx={{
                color: "text.secondary"
              }}>{field.hint}</Typography>}
            </Box>
          ))}
        </Box>
        <Typography role="status" aria-live="polite" variant="caption" sx={{ display: 'block', mt: 1, minHeight: '1.2em', overflowWrap: 'anywhere' }}>{said}</Typography>
      </Popover>
    </Box>
  );
}
