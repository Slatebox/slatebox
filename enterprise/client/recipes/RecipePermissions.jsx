// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Standing permissions: the changes outside Slatebox a recipe may make without asking each time
// (a check on pushes, a pull request on slatebox/… branches, a Slack post). Each row says exactly
// what and where, is off until the person turns it on, and is recorded in the activity log. Without
// one, the recipe puts an approval card on its status slate instead. The person grants here; their
// agent may too, through a token or connection that holds recipes:grant (recipes.grant, service.mjs).
// Sync to GitHub's permissions (held by the keeper that writes the files, via: repoSync in recipes.get) are
// listed here too, in the grant's own words, with Revoke: revoking one turns Sync to GitHub off for this
// recipe (the files already in the repository stay).
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import recipesApi from './recipesApi'
import { permissionRows, recipeErrorWords, repoSyncGrantRows } from './recipesModel.mjs'

export default function RecipePermissions({ instanceId, manifest, config, grants, onChanged, disabled = false }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const rows = permissionRows(manifest, config, (grants || []).filter((g) => g?.via !== 'repoSync'))
  const synced = repoSyncGrantRows(grants)
  if (!rows.length && !synced.length) return null
  async function toggle(row, on) {
    setBusy(row.grantId || row.kind)
    setError('')
    try {
      if (on) await recipesApi.grant({ instanceId, kind: row.kind, scope: row.scope })
      else await recipesApi.revoke({ grantId: row.grantId })
      await onChanged()
    } catch (e) { setError(recipeErrorWords(e)) } finally { setBusy(null) }
  }
  return (
    <Box component="fieldset" data-recipe-permissions="" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2, m: 0, display: 'grid', gap: 1 }}>
      <Typography
        component="legend"
        sx={{
          fontWeight: 650,
          px: 0.5
        }}>Changes outside Slatebox</Typography>
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>
        Off unless you turn them on. Without permission, each change waits for your approval on the recipe’s status slate. You can turn them off at any time.
      </Typography>
      {rows.map((row) => (
        <FormControlLabel key={row.kind} disabled={disabled || busy !== null}
          control={<Checkbox checked={row.granted} onChange={(e) => toggle(row, e.target.checked)} />}
          label={<Typography variant="body2">{row.text}</Typography>} />
      ))}
      {synced.map((row) => (
        <Box key={row.grantId || row.text} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }} data-recipe-permission-via="repoSync">
          <Typography variant="body2" sx={{ flex: '1 1 260px', minWidth: 0, overflowWrap: 'anywhere' }}>{row.text}</Typography>
          <Button size="small" disabled={disabled || busy !== null || !row.grantId} onClick={() => toggle(row, false)} data-recipe-revoke-sync={row.grantId}>Revoke</Button>
        </Box>
      ))}
      {synced.length > 0 && <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>From Sync to GitHub. Revoking it turns the sync off; the files already in the repository stay.</Typography>}
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
    </Box>
  );
}
