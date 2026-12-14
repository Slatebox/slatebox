import React from 'react'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import Typography from '@mui/material/Typography'
import Shelf from './Shelf'
import { badgeLine } from './catalogCopy.mjs'
import AddToLinkedIn from '../AddToLinkedIn'

/**
 * Badges earned: each of your badges opens its public page (/verify/<id>), where anyone can check it and you can share
 * it, with Add to LinkedIn under it (and the fields to copy if LinkedIn's form opens empty).
 */
export default function BadgesEarned({ badges = [] }) {
  if (!badges.length) return null
  return (
    <Shelf id="badges" title="Badges earned" line="Each badge is a signed credential. Open one to share it or check it.">
      {badges.map((badge) => (
        <Box role="listitem" key={badge.certificateId}>
          <Card variant="outlined" component="article" data-course-badge-earned={badge.certificateId} sx={{ width: 220, flexShrink: 0, borderRadius: 2 }}>
            <CardActionArea component="a" href={badge.verifyUrl} target="_blank" rel="noopener" sx={{ p: 1.5, display: 'flex', gap: 1.5, alignItems: 'center', justifyContent: 'flex-start' }}>
              <Box component="img" src={badge.imageUrl} alt="" aria-hidden="true" loading="lazy" sx={{ width: 56, height: 56, flexShrink: 0, opacity: badge.expired ? 0.55 : 1 }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.25 }}>{badge.name}</Typography>
                <Typography variant="caption" sx={{
                  color: "text.secondary"
                }}>{badge.expired ? 'Lapsed' : badgeLine(badge)}</Typography>
              </Box>
            </CardActionArea>
            {badge.linkedInUrl && <AddToLinkedIn linkedInUrl={badge.linkedInUrl} issuer={badge.issuer} sx={{ px: 1.5, pb: 1.5 }} />}
          </Card>
        </Box>
      ))}
    </Shelf>
  );
}
