// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Choose: the recipe's pickers only (repositories, channels, teams, files, slates), with search
// (ConfigForm's pickers), already ticked where the recipe's rules allow (every repository up to its
// limit, the one channel or team: install-plan.mjs defaultPicks). A list that is empty says how to fill
// it right here: "Add repos on GitHub" (GitHub's screen, back to this step), or for Slack the
// /invite @Slatebox line to copy and "Check again".
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import ConfigForm from '../../ConfigForm'
import { validateConfig, withoutEmptyMaps } from '../../recipesModel.mjs'
import { SLACK_INVITE } from '../wizardModel.mjs'
import StepActions from './StepActions'

export default function Choose({ view, busy, set, refresh }) {
  const recipe = view.recipe
  const picks = recipe.install.picks
  const [value, setValue] = useState(view.picks || {})
  const [errors, setErrors] = useState({})
  const [copied, setCopied] = useState(false)
  const schema = { ...recipe.configSchema, required: (recipe.configSchema.required || []).filter((k) => picks.includes(k)), properties: Object.fromEntries(Object.entries(recipe.configSchema.properties).filter(([k]) => picks.includes(k))) }
  const hidden = Object.keys(recipe.configSchema.properties).filter((k) => !picks.includes(k))
  const github = (view.connect || []).find((c) => c.vendor === 'github')
  const slack = (view.connect || []).some((c) => c.vendor === 'slack')
  function next() {
    const sent = withoutEmptyMaps(value)
    const check = validateConfig(schema, sent)
    setErrors(check.errors)
    if (check.ok) set({ picks: sent })
  }
  return (
    <Box sx={{ display: 'grid', gap: 2 }} data-install-choose="">
      <ConfigForm schema={recipe.configSchema} recipeId={recipe.id} projectId={view.where?.projectId || null} value={value} onChange={setValue} errors={errors} hidden={hidden} githubReady={Boolean(github?.url)} />
      {github?.url && (
        <Typography variant="body2">Not listed? <Button size="small" onClick={() => window.location.assign(github.url)} data-install-add-repos="">Add repos on GitHub</Button></Typography>
      )}
      {slack && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }} data-install-slack-invite="">
          <Typography variant="body2">Not listed? In the channel, send <code>{SLACK_INVITE}</code></Typography>
          <Button size="small" onClick={() => navigator.clipboard?.writeText(SLACK_INVITE).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</Button>
          <Button size="small" onClick={refresh}>Check again</Button>
        </Box>
      )}
      <StepActions>
        <Button variant="contained" disableElevation onClick={next} disabled={Boolean(busy)}>Continue</Button>
      </StepActions>
    </Box>
  )
}
Choose.propTypes = { view: PropTypes.object.isRequired, busy: PropTypes.string, set: PropTypes.func.isRequired, refresh: PropTypes.func.isRequired }
