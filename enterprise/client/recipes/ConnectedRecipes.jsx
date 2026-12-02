// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// On /integrations, where recipes run: for each integration the person has connected, the recipes it
// powers, each with Set up (the recipe install wizard, which then skips Connect).
import React from 'react'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useCatalog } from './availability'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { INTEGRATION_WORDS, groupCatalog } from './recipesModel.mjs'
import { wizardPath } from '../../common/recipes/install-plan.mjs'

export default function ConnectedRecipes() {
  const { state, recipes } = useCatalog()
  if (state !== 'on') return null
  const groups = groupCatalog(recipes.filter((r) => r.integration && r.connected))
  if (!groups.length) return null
  return (
    <Box component="section" aria-labelledby="connected-recipes" sx={{ display: 'grid', gap: 1.5, border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }} data-connected-recipes="">
      <Typography id="connected-recipes" variant="h6" component="h2" fontWeight={700}>Recipes your connections power</Typography>
      {groups.map((g) => (
        <Box key={g.integration} sx={{ display: 'grid', gap: 0.5 }}>
          <Typography fontWeight={650} data-recipe-vendor={g.integration}><VendorName vendor={g.integration}>{INTEGRATION_WORDS[g.integration]}</VendorName></Typography>
          {g.recipes.map((m) => (
            <Box key={m.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="body2" sx={{ flex: '1 1 260px' }}><b>{m.label}.</b> {m.summary}</Typography>
              <Button component={Link} to={wizardPath(m.id)} size="small" variant="outlined" data-recipe-set-up={m.id}>Set up</Button>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )
}
