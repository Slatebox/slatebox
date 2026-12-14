// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Pick a recipe (a project's "Add a recipe": key pick, ?project=): a card per built-in, and Describe your own.
import React from 'react'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useCatalog } from '../../availability'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { INTEGRATION_WORDS, groupCatalog } from '../../recipesModel.mjs'
import { wizardPath } from '../../../../common/recipes/install-plan.mjs'

export default function PickRecipe({ view, busy, set }) {
  const { recipes } = useCatalog()
  const projectId = view.where?.projectId || null
  return (
    <Box sx={{ display: 'grid', gap: 2 }} data-install-pick="">
      {groupCatalog(recipes).map((g) => (
        <Box key={g.integration ?? 'none'} component="section" sx={{ display: 'grid', gap: 1 }}>
          <Typography component="h3" variant="subtitle1" data-recipe-vendor={g.integration ?? 'none'} sx={{
            fontWeight: 700
          }}>{g.integration ? <VendorName vendor={g.integration}>{INTEGRATION_WORDS[g.integration]}</VendorName> : INTEGRATION_WORDS[g.integration]}</Typography>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {g.recipes.map((m) => (
              <Box key={m.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1, alignContent: 'space-between' }}>
                <Box><Typography sx={{
                  fontWeight: 700
                }}>{m.label}</Typography><Typography variant="body2" sx={{
                  color: "text.secondary"
                }}>{m.summary}</Typography></Box>
                <Button variant="outlined" size="small" sx={{ justifySelf: 'start' }} disabled={Boolean(busy)} onClick={() => set({ recipe: m.id })} data-install-recipe={m.id}>Set up</Button>
              </Box>
            ))}
          </Box>
        </Box>
      ))}
      <Box sx={{ border: 1, borderStyle: 'dashed', borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1 }}>
        <Typography sx={{
          fontWeight: 700
        }}>Describe your own</Typography>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>Say in plain words what should stay up to date. Its agent drafts the recipe; you check it before anything runs.</Typography>
        <Button component={Link} to={wizardPath('new', { project: projectId })} variant="outlined" size="small" sx={{ justifySelf: 'start' }}>Describe your own</Button>
      </Box>
    </Box>
  );
}
