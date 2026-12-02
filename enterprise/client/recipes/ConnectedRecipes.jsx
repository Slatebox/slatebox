// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On /integrations, the recipes each integration powers, each with Set up (the recipe install
// wizard, which connects the integration inline when it is not connected yet, then skips Connect).
// - vendor: one integration's recipes, in its side sheet ("Recipes it powers"); `locked` greys them
//   with what to connect first, `limit` shows that many and links to the Recipes tab for the rest.
// - no vendor: the Recipes tab, every recipe by integration, each heading saying whether it is
//   connected already.
import React from 'react'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useCatalog } from './availability'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { INTEGRATION_WORDS, groupCatalog } from './recipesModel.mjs'
import { wizardPath } from '../../common/recipes/install-plan.mjs'
import { hrefFor } from '../../common/integrations-overview.mjs'

export default function ConnectedRecipes({ vendor, locked = false, limit = 0 }) {
  const { state, recipes } = useCatalog()
  if (state !== 'on') return null
  const one = vendor !== undefined
  const groups = groupCatalog(one ? recipes.filter((r) => (r.integration ?? null) === vendor) : recipes)
  if (!groups.length) return null
  return (
    <Box sx={{ display: 'grid', gap: 2 }} data-connected-recipes={one ? String(vendor) : 'all'}>
      {groups.map((g) => {
        const shown = limit ? g.recipes.slice(0, limit) : g.recipes
        const more = g.recipes.length - shown.length
        return (
          <Box key={g.integration} sx={{ display: 'grid', gap: 0.75 }}>
            {!one && (
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
                <Typography component="h3" fontWeight={700} data-recipe-vendor={g.integration}><VendorName vendor={g.integration}>{INTEGRATION_WORDS[g.integration]}</VendorName></Typography>
                {g.integration && (
                  <Typography variant="caption" color="text.secondary" data-recipe-vendor-state={g.recipes.some((r) => r.connected) ? 'connected' : 'not-connected'}>
                    {g.recipes.some((r) => r.connected) ? 'Connected' : 'Connects when you set one up'}
                  </Typography>
                )}
              </Box>
            )}
            {locked && <Typography variant="body2" color="text.secondary" data-recipes-locked="">Connect {INTEGRATION_WORDS[g.integration]} to set these up.</Typography>}
            {shown.map((m) => (
              <Box key={m.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', ...(locked && { opacity: 0.6 }) }}>
                <Typography variant="body2" sx={{ flex: '1 1 260px' }}><b>{m.label}.</b> {m.summary}</Typography>
                {locked
                  ? <Button size="small" variant="outlined" disabled data-recipe-set-up={m.id}>Set up</Button>
                  : <Button component={Link} to={wizardPath(m.id)} size="small" variant="outlined" data-recipe-set-up={m.id}>Set up</Button>}
              </Box>
            ))}
            {more > 0 && <Button component={Link} to={hrefFor({ tab: 'recipes' })} size="small" sx={{ justifySelf: 'start' }}>{more} more on the Recipes tab</Button>}
          </Box>
        )
      })}
    </Box>
  )
}
