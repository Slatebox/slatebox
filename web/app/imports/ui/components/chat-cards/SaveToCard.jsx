// Ask Slatebox's Save to card ("export to Canva", "save as a Google Doc", "send to Gamma"). The card itself is
// enterprise code (slot chat.saveTo: enterprise/client/places/ChatSaveTo.jsx), which shows the Export dialog's
// own card for that entry (PlaceCard): what is sent, where it lands, and the button the person clicks.
// Where enterprise code does not run there is no Save to anywhere in Slatebox, so this says so and offers
// the built-in downloads instead (never a dead control).
import React, { useState, useSyncExternalStore } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import { enterpriseSlots } from '../../../api/client/enterprise-slots.mjs'
import { EXPORT_WORDS } from '../../../api/common/chat-intents/export.mjs'
import DownloadCard from './DownloadCard.jsx'

export default function SaveToCard({ shareId, to, format = null }) {
  const filled = useSyncExternalStore(enterpriseSlots.subscribe, () => Boolean(enterpriseSlots.get('chat.saveTo')))
  const [download, setDownload] = useState(false)
  if (filled) return <EnterpriseSlot name="chat.saveTo" shareId={shareId} to={to} format={format} />
  if (download) return <DownloadCard shareId={shareId} format={format} />
  return (
    <Box data-chat-card="saveTo" data-state="none" sx={{ display: 'grid', gap: 1 }}>
      <Typography variant="body2">{EXPORT_WORDS.noSaveTo}</Typography>
      <Box><Button size="small" variant="outlined" onClick={() => setDownload(true)}>Download instead</Button></Box>
    </Box>
  )
}
