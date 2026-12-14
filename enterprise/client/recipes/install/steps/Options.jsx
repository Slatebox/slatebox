// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Options: only the few settings the recipe names (manifest install.options), already set to its
// defaults (Living architecture: name modules with the agent, on), and the updates switch ("Update on
// every push and nightly": its triggers), each with what it does in its own words. Keeping the slates in
// a repository is its own step for every recipe now (Sync to GitHub: steps/Sync.jsx). Shown
// once, before anything is made: Show what it makes saves them and runs the preview. Everything else is
// the recipe's full settings form, folded away under More settings.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import ConfigForm, { RETIRED_SETTINGS } from '../../ConfigForm'
import { switchOn, validateConfig } from '../../recipesModel.mjs'
import StepActions from './StepActions'

export default function Options({ view, busy, set }) {
  const recipe = view.recipe
  const { options: listed, picks, updates: updatesLabel } = recipe.install
  // a setting that lives elsewhere now (keeping the slates in the repo: its own Sync to GitHub step) is never asked here
  const named = listed.filter((k) => !RETIRED_SETTINGS.includes(k))
  const props = recipe.configSchema.properties
  const [value, setValue] = useState(view.options || {})
  const [updates, setUpdates] = useState(view.updates !== false)
  const [more, setMore] = useState(false)
  const [errors, setErrors] = useState({})
  // the rest of the settings: neither picked nor named here, nor what Slatebox keeps for itself
  const rest = Object.keys(props).filter((k) => !picks.includes(k) && !named.includes(k) && k !== 'followed')
  const restSchema = { ...recipe.configSchema, required: (recipe.configSchema.required || []).filter((k) => rest.includes(k)), properties: Object.fromEntries(rest.map((k) => [k, props[k]])) }
  function next() {
    const check = validateConfig(restSchema, Object.fromEntries(Object.entries(value).filter(([k]) => rest.includes(k))))
    setErrors(check.errors)
    if (!check.ok) { setMore(true); return }
    set({ options: value, updates })
  }
  return (
    <Box sx={{ display: 'grid', gap: 1.5 }} data-install-options="">
      {named.map((key) => (
        <Box key={key}>
          <FormControlLabel control={<Switch checked={switchOn(value[key], props[key].default)} onChange={(e) => setValue({ ...value, [key]: e.target.checked })} />} label={props[key].title || key} />
          {props[key].description && <Typography variant="caption" component="div" sx={{
            color: "text.secondary"
          }}>{props[key].description}</Typography>}
        </Box>
      ))}
      {updatesLabel && (
        <FormControlLabel control={<Switch checked={updates} onChange={(e) => setUpdates(e.target.checked)} />} label={updatesLabel} data-install-updates="" />
      )}
      {rest.length > 0 && (
        <Box>
          <Button size="small" aria-expanded={more} onClick={() => setMore(!more)} data-install-more="">{more ? 'Fewer settings' : 'More settings'}</Button>
          {more && <Box sx={{ pt: 1 }}><ConfigForm schema={recipe.configSchema} recipeId={recipe.id} projectId={view.where?.projectId || null} value={value} onChange={setValue} errors={errors} hidden={[...picks, ...named, 'followed']} /></Box>}
        </Box>
      )}
      <StepActions>
        <Button variant="contained" disableElevation onClick={next} disabled={Boolean(busy)} data-install-options-next="">{view.previewed ? 'Continue' : 'Show what it makes'}</Button>
      </StepActions>
    </Box>
  );
}
