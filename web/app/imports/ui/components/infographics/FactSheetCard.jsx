// The fact-sheet card: "Here's what I'll use". Every number the infographic will print, exactly as
// it is printed, with its source; a number with no source is flagged and lands only once the
// person chooses Use it (onApprove: infographics.create's approve list). docs/infographics-contract.md §2.1.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { factRows, factSheetWords } from './picker-model.mjs'

export default function FactSheetCard({ content, onApprove = null, busy = false }) {
  const rows = factRows(content)
  const words = factSheetWords(rows, content)
  return (
    <Box component="section" aria-labelledby="ig-facts-heading" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }}>
      <Typography id="ig-facts-heading" variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>{words.heading}</Typography>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 1
        }}>{words.note}</Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
        {rows.map((row) => (
          <Box component="li" key={row.id} data-fact={row.id} sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography component="span" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 64 }}>{row.display}</Typography>
            <Typography component="span" variant="body2" sx={{ flex: '1 1 200px' }}>{row.text}</Typography>
            <Typography component="span" variant="caption" sx={{
              color: "text.secondary"
            }}>
              {row.href ? <Link href={row.href} target="_blank" rel="noopener noreferrer">{row.source}</Link> : row.source}
            </Typography>
            {row.flagged && <Chip size="small" color="warning" label="No source" />}
            {row.approved && <Chip size="small" variant="outlined" label="You said yes" />}
            {row.flagged && onApprove && (
              <Button size="small" variant="outlined" disabled={busy} onClick={() => onApprove(row.id)}>Use it</Button>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
