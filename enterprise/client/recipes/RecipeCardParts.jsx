// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The layout of a recipe card on a project's Recipes tab (ProjectRecipes.jsx), kept apart from its data
// so a test lays it out in a real browser (scripts/recipe-card-overflow.test.mjs). Everything in a card
// stays inside it at every width: the name and the "runs for" line wrap to two lines, then end in "…"
// (the whole name in its tooltip); repositories, folders and links break anywhere; the auto-apply switch's
// words wrap beside the switch, with "each run stays one undo" as a line of help under them.
import React, { useId } from 'react'
import Box from '@mui/material/Box'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'

/** The cards' grid: as many 300px-or-wider columns as fit, one on a phone. */
export const RECIPE_GRID_SX = { display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))' }

// A grid's implicit column is as wide as its widest content (a long name on one line made every line of the
// card that wide, cut off at the card's edge): one column that never grows past the card.
const CARD_SX = { border: 1, borderColor: 'divider', borderRadius: 2, p: 2, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, minWidth: 0, overflowWrap: 'anywhere' }

// Two lines, then "…"
const clamp = (lines) => ({ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' })

/** A recipe card: its name, who it runs for, its state chip and menu button, then the rest. */
export function RecipeCardFrame({ id, name, subtitle, chip, actions, children }) {
  return (
    <Box component="article" data-recipe-instance={id} aria-label={name} sx={CARD_SX}>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', minWidth: 0 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            title={name}
            data-recipe-card-title=""
            sx={[{
              fontWeight: 700
            }, clamp(2)]}>{name}</Typography>
          {subtitle && <Typography
            variant="body2"
            title={subtitle}
            sx={[{
              color: "text.secondary"
            }, clamp(2)]}>{subtitle}</Typography>}
        </Box>
        {chip && <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.5 }}>{chip}{actions}</Box>}
      </Box>
      {children}
    </Box>
  );
}

/** A recipe built from words: When, Reads, Keeps, Posts. */
export function RecipeCardLines({ lines }) {
  if (!(lines || []).length) return null
  return (
    <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 1, rowGap: 0.25 }} data-recipe-card-lines="">
      {lines.map((l) => (
        <React.Fragment key={l.key}>
          <Typography component="dt" variant="caption" sx={{
            fontWeight: 700
          }}>{l.label}</Typography>
          <Typography component="dd" variant="caption" sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{l.text}</Typography>
        </React.Fragment>
      ))}
    </Box>
  );
}

export const AUTO_APPLY_LABEL = 'Apply future updates automatically'
export const AUTO_APPLY_HELP = 'Each run stays one undo.'

/** "Apply future updates automatically", for the person a recipe runs for once they kept its first run. */
export function AutoApplySwitch({ checked, disabled, onChange }) {
  const help = useId()
  return (
    <FormControlLabel sx={{ alignItems: 'flex-start', mr: 0, minWidth: 0 }} data-recipe-auto-apply=""
      control={<Switch size="small" checked={checked} disabled={disabled} onChange={onChange} sx={{ flexShrink: 0 }} slotProps={{
        input: { 'aria-describedby': help }
      }} />}
      label={(
        <Box sx={{ minWidth: 0, pt: '2px' }}>
          <Typography variant="body2">{AUTO_APPLY_LABEL}</Typography>
          <Typography
            id={help}
            variant="caption"
            component="span"
            sx={{
              color: "text.secondary",
              display: 'block'
            }}>{AUTO_APPLY_HELP}</Typography>
        </Box>
      )} />
  );
}
