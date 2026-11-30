// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where it lives: by default a new project named after the recipe (made at Preview, not before), or the
// project it was started from. Compact, it is one line with "Put it in another project"; the picker lists
// the projects where the person is an editor or above, or names the new one. A recipe about a project's
// own slates (install.where existing: Project index) asks which project first, with no new one offered.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { whereLine } from '../wizardModel.mjs'
import StepActions from './StepActions'

const NEW = '__new__'

export default function Where({ view, busy, set, compact = false }) {
  const existing = view.recipe?.install?.where === 'existing'
  const [open, setOpen] = useState(!compact)
  const [projects, setProjects] = useState(null)
  const [choice, setChoice] = useState(view.where?.projectId || (existing ? '' : NEW))
  const [name, setName] = useState(view.where?.projectId ? '' : view.where?.newName || '')
  useEffect(() => {
    if (!open || projects) return
    Meteor.callAsync('projects.list', {}).then((out) => setProjects((out?.projects || []).filter((p) => ['editor', 'manager', 'owner'].includes(p.role))), () => setProjects([]))
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) {
    return (
      <Typography variant="body2" data-install-where="">
        {whereLine(view.where)}{' '}
        {!view.where?.locked && <Link component="button" type="button" onClick={() => setOpen(true)} data-install-where-change="">Put it in another project</Link>}
      </Typography>
    )
  }
  const save = () => set({ where: choice === NEW ? { newName: name.trim() || null } : { projectId: choice } }).then((got) => { if (got && compact) setOpen(false) })
  return (
    <Box sx={{ display: 'grid', gap: 1.5, maxWidth: 520 }} data-install-where="">
      {view.where?.locked
        ? <Typography>{whereLine(view.where)} It was made when you saw the preview.</Typography>
        : (
          <>
            <TextField select label="Project it keeps up to date" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={projects === null}
              helperText="It runs for you there. People in the project see what it keeps.">
              {!existing && <MenuItem value={NEW}>A new project</MenuItem>}
              {(projects || []).map((p) => <MenuItem key={p.projectId} value={p.projectId}>{p.name}</MenuItem>)}
            </TextField>
            {existing && projects !== null && !projects.length && <Typography variant="body2" color="text.secondary">It lists a project&apos;s slates, and you edit no project yet. Make a project first, then come back.</Typography>}
            {choice === NEW && <TextField label="Name of the new project" value={name} placeholder={view.recipe?.install?.projectName || ''} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} />}
            <StepActions>
              {compact && <Button onClick={() => setOpen(false)} disabled={Boolean(busy)}>Keep it as it was</Button>}
              <Button variant="contained" disableElevation onClick={save} disabled={Boolean(busy) || !choice}>Continue</Button>
            </StepActions>
          </>
        )}
    </Box>
  )
}
Where.propTypes = { view: PropTypes.object.isRequired, busy: PropTypes.string, set: PropTypes.func.isRequired, compact: PropTypes.bool }
