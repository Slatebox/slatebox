// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// /recipes/new (slot recipes.new): which project the recipe keeps up to date (the last one you used,
// or a new one), then Add a recipe opens describe-first with the words from the link filled in.
// from names a library item to start from instead: its page opens with Use this recipe.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { Navigate, useNavigate } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import { useCatalog } from './availability'
import AddRecipeDialog from './AddRecipeDialog'
import { RecipesOffSwitch } from './RecipesAdmin'
import { RECIPES_OFF_COPY, recipeErrorWords } from './recipesModel.mjs'

const LAST_PROJECT = 'slatebox.recipes.lastProject'
const NEW = '__new__'

export default function NewRecipePanel({ words = '', from = '' }) {
  const { state } = useCatalog()
  const navigate = useNavigate()
  const [projects, setProjects] = useState(null)
  const [projectId, setProjectId] = useState('')
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    Meteor.callAsync('projects.list', {}).then((out) => {
      const mine = (out?.projects || []).filter((p) => ['editor', 'manager', 'owner'].includes(p.role))
      setProjects(mine)
      let last = null
      try { last = window.localStorage.getItem(LAST_PROJECT) } catch { last = null }
      const chosen = mine.find((p) => p.projectId === last)?.projectId || mine[0]?.projectId || NEW
      setProjectId(chosen)
      // the link's words with only one project they can go in: drafted at once (no Continue, no Build it)
      if (words.trim() && mine.length === 1 && chosen !== NEW) setOpen(true)
    }, () => { setProjects([]); setProjectId(NEW) })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (from) return <Navigate to={`/library/${encodeURIComponent(from)}?use=1`} replace />
  if (state === 'loading') return <CircularProgress aria-label="Finding recipes" />
  if (state === 'off-admin') return <RecipesOffSwitch />
  if (state !== 'on') return <Typography>Recipes are off here. {RECIPES_OFF_COPY}</Typography>
  async function go() {
    setError('')
    try {
      let target = projectId
      if (target === NEW) target = (await Meteor.callAsync('projects.create', { name: (name.trim() || 'Recipes').slice(0, 80) }))?.projectId
      try { window.localStorage.setItem(LAST_PROJECT, target) } catch { /* private mode */ }
      setProjectId(target)
      setOpen(true)
    } catch (e) { setError(recipeErrorWords(e)) }
  }
  return (
    <Box sx={{ display: 'grid', gap: 2, maxWidth: 560 }} data-recipe-new="">
      {words && <Typography sx={{ fontStyle: 'italic' }}>“{words}”</Typography>}
      {projects === null
        ? <CircularProgress size={20} aria-label="Finding your projects" />
        : (
          <TextField select label="Project it keeps up to date" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {projects.map((p) => <MenuItem key={p.projectId} value={p.projectId}>{p.name}</MenuItem>)}
            <MenuItem value={NEW}>New project</MenuItem>
          </TextField>
        )}
      {projectId === NEW && <TextField label="Name of the new project" value={name} placeholder="Recipes" onChange={(e) => setName(e.target.value)} />}
      <Button variant="contained" disableElevation sx={{ justifySelf: 'start' }} onClick={go} disabled={!projectId}>Continue</Button>
      {error && <Typography role="alert" color="error" variant="body2">{error}</Typography>}
      {open && projectId !== NEW && (
        <AddRecipeDialog open projectId={projectId} words={words} autoDraft onClose={() => setOpen(false)} onDone={() => navigate(`/projects/${projectId}?tab=recipes`)} />
      )}
    </Box>
  )
}

NewRecipePanel.propTypes = { words: PropTypes.string, from: PropTypes.string }
