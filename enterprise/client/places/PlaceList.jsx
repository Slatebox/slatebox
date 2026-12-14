// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A place's rows as a short list, for the hosts that draw one (agent places slice 3): Import a diagram's "From
// your connected tools" (import.from entries no picker there draws yet) and Library > Recipes' "For tools you
// connected" (library.recipe). One row per entry: its logo, its words, one button. Connect rows say so, each with
// Hide; Show hidden brings hidden ones back. Props only, no Meteor: a test renders it. The words come from the
// entries' own data and PLACE_LIST_WORDS, never a vendor's name in code.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import IntegrationLogo from '../IntegrationLogo'
import { PLACE_LIST_WORDS, rowHint, rowLabel, showHiddenLabel, unsetRow } from './place-model.mjs'

const logo = (icon) => (
  <IntegrationLogo card={icon} decorative size={24} mark={15} radius="6px"
    fallback={<Box component="span" sx={{ width: 24, height: 24, borderRadius: '6px', bgcolor: 'action.selected', flex: '0 0 auto' }} />} />
)

export default function PlaceList({ place, entries = [], hidden = 0, busy = false, onPick, onHide, onShowHidden }) {
  if (!entries.length && !hidden) return null
  const words = PLACE_LIST_WORDS[place] || { title: 'From your connected tools', about: '', open: 'Open' }
  return (
    <Box component="section" data-place-list={place} aria-label={words.title} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2, mb: 1 }}>
      <Typography variant="subtitle2" component="h3">{words.title}</Typography>
      {words.about && <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 1
        }}>{words.about}</Typography>}
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {entries.map((entry) => {
          const offering = entry.state === 'connect' || unsetRow(entry)
          const hint = rowHint(entry)
          return (
            <Box component="li" key={entry.id} data-place-row={entry.id} data-place-state={entry.state}
              sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 0.75, borderTop: 1, borderColor: 'divider', '&:first-of-type': { borderTop: 0 }, minWidth: 0 }}>
              {logo(entry.icon)}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rowLabel(entry)}</Typography>
                {hint && <Typography
                  variant="caption"
                  component="p"
                  sx={{
                    color: "text.secondary",
                    m: 0
                  }}>{hint}</Typography>}
              </Box>
              {!unsetRow(entry) && (
                <Button variant="outlined" color="secondary" size="small" disabled={busy} data-place-pick=""
                  aria-label={entry.state === 'connect' ? rowLabel(entry) : `${words.open}: ${entry.label}`}
                  onClick={(e) => onPick(entry, e.currentTarget)} sx={{ minWidth: 84 }}>
                  {entry.state === 'connect' ? 'Connect' : words.open}
                </Button>
              )}
              {offering && (
                <IconButton size="small" aria-label={`Hide ${rowLabel(entry)}`} title="Hide" data-place-dismiss="" onClick={() => onHide(entry)}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              )}
            </Box>
          );
        })}
      </Box>
      {hidden > 0 && (
        <Button size="small" color="secondary" startIcon={<VisibilityOutlined fontSize="small" />} onClick={onShowHidden} data-place-show-hidden="">{showHiddenLabel(hidden)}</Button>
      )}
    </Box>
  );
}
