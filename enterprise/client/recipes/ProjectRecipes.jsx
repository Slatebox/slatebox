// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A project's Recipes tab (slot project.recipes) and its two small pieces: the tab itself
// (project.recipesTab) and "Add a recipe" on an empty project (project.addRecipe). Each instance card
// says which agent runs it and for whom, its state, its last and next run, where it syncs ("Syncs to …"),
// and offers Run now (and, for a recipe that keeps slates in a repository, Save to repo now), Pause or Resume, and a menu
// with Settings (its Sync to GitHub section too), Runs, Webhooks, Changes outside Slatebox, Save to library, Share with my team, Make a
// copy in my project and Delete. A recipe built from words shows its card (When, Reads, Keeps, Posts)
// and, when the library item it came from has a newer version, "Update available · Review" (never
// applied on its own). Changes outside Slatebox lists
// the changes waiting for approval: approve or decline, and a pull request's files to download.
// Managers pause every recipe in the project at once; a manager takes over a recipe whose owner
// lost access. Where recipes are off, a server admin sees the one switch and everyone else nothing.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link, useLocation, useNavigate } from '/imports/ui/router'
import { useProjectsChanged } from '/imports/ui/components/projects/useProjects'
import { useTheme } from '@mui/material/styles'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'
import Checkbox from '@mui/material/Checkbox'
import Typography from '@mui/material/Typography'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import CircularProgress from '@mui/material/CircularProgress'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import AddIcon from '@mui/icons-material/Add'
import confirmService from '/imports/ui/common/confirm'
import usePhoneView from '/imports/ui/common/usePhoneView'
import { ProjectTab } from '/imports/ui/components/projects/ProjectHeader'
import { ROLE_RANK } from '/imports/ui/components/projects/projectsModel.mjs'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { RecipeInstances, RecipeRuns } from '../collections'
import { useCatalog } from './availability'
import recipesApi from './recipesApi'
import { wizardPath } from '../../common/recipes/install-plan.mjs'
import RecipeRunsTable from './RecipeRuns'
import RecipeHooks from './RecipeHooks'
import RecipePermissions from './RecipePermissions'
import RepoSyncSettings from './RepoSyncSettings'
import PullRequestCall from './PullRequestCall'
import { repoSyncBlock } from '../../common/recipes/repo-sync.mjs'
import ConfigForm, { CronField } from './ConfigForm'
import SaveToLibrary from './SaveToLibrary'
import { libraryUpdate } from '/imports/api/common/library-model.mjs'
import { describeSpec as describeLines, specChanges } from '/imports/api/common/recipe-spec.mjs'
import { RecipesOffSwitch } from './RecipesAdmin'
import { AutoApplySwitch, RecipeCardFrame, RecipeCardLines, RECIPE_GRID_SX } from './RecipeCardParts'
import {
  PUBLIC_CONFIRM_LABEL, INTEGRATION_WORDS, CREDITS_ACTION, boardCall, CREDITS_PAUSED_LINE, canPause, canTakeOver, connectGithub, canResume, creditsPaused, customManifestOf, downloadName, grantsOf, instanceChip, formatTokens, groupCatalog, nextRunLine, githubReady, offersSchedule, outputsLine, recipeErrorWords, runStatusLine, runsFor, waitsOnRun, withLatestRun, scheduleOf, scheduleZoneWords, updateLine, validateConfig, validateCron, withSchedule, withoutEmptyMaps,
  studentSavesLine, syncsToLine, waitingWords, writePermissionText, recipePullRequest,
} from './recipesModel.mjs'
import { nestUnderParents, parentIdOf, recipeListName } from '../../common/recipes/sync-naming.mjs'

// Living architecture's Sync to GitHub keeper (companions.mjs), listed right after it as "GitHub architect · Sync to GitHub: <repo>".
const COMPANION_LINE = 'Sync to GitHub for Living architecture: it follows the Service map, Modules, API surface and module slates. Turn it off in Living architecture\'s Settings.'
const COMPANION_WAITS = 'Starts once you keep Living architecture\'s first diagrams.'
// what Slatebox keeps for a companion: its permission names that folder and branch
const COMPANION_KEEPS = ['repo', 'folder', 'branch']

/** A recipe that keeps slates in step with files (a sync map, or Sync to GitHub on): it offers Save to repo now. */
const syncsSlates = (manifest, instance = null) => Boolean(instance?.repoSync?.on) || (manifest?.triggers || []).some((t) => t.kind === 'slate_saved')

function download(path, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = downloadName(path)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// (a card that waits for a yes to a public repository: said marks what it shows)
const asksYes = (why) => Boolean(why?.said)

// Changes waiting for the owner's approval: what each is, approve or decline, its files to download.
function WaitingChanges({ instance, waiting, onChanged }) {
  const mine = instance.ownerId === Meteor.userId()
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  const [agreed, setAgreed] = useState(null) // what was just said yes to: a card as it was shown (why.said)
  // what came of the last one stays to be read when nothing waits any more
  if (!waiting?.length) return note ? <Typography role="status" variant="body2" sx={{ mb: 2 }}>{note}</Typography> : null
  async function decide({ cardId, why }, decision) {
    setBusy(cardId); setNote('')
    try {
      // the yes to a public repository: for this card, as it is shown here (repo-sync.mjs confirmOnCard)
      if (decision === 'approve' && asksYes(why)) await recipesApi.setRepoSync({ instanceId: instance._id, repoSync: {}, confirmPublic: true, confirmCard: cardId, confirmSaid: why.said })
      const done = await recipesApi.decideWrite({ cardId, decision })
      setNote(decision === 'approve' ? (done?.state === 'done' ? 'Done: the change was made.' : 'It could not be made. See Runs.') : 'Declined.')
      await onChanged()
    } catch (e) { setAgreed(null); setNote(recipeErrorWords(e)); await onChanged() } finally { setBusy(null) }
  }
  return (
    <Box component="section" sx={{ display: 'grid', gap: 1.5, mb: 2 }} data-recipe-waiting="">
      <Typography fontWeight={650}>Waiting for approval</Typography>
      {waiting.map((c) => (
        <Box key={c.cardId} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5, display: 'grid', gap: 1 }}>
          <Typography variant="body2">{writePermissionText(c.kind, { repos: c.target?.repo ? [c.target.repo] : [], paths: (c.files || []).map((f) => f.path) })}</Typography>
          {c.line && c.line !== 'outside Slatebox' && <Typography variant="body2" fontWeight={600} data-recipe-waiting-line="">{c.line}</Typography>}
          {(c.files || []).length > 0 && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {c.files.map((f) => <Button key={f.path} size="small" onClick={() => download(f.path, f.content)}>Download {downloadName(f.path)}</Button>)}
            </Box>
          )}
          {c.why && <Alert severity="warning" data-recipe-waiting-why="">{waitingWords(c.why, mine)}</Alert>}
          {asksYes(c.why) && mine && <FormControlLabel control={<Checkbox checked={agreed === c.why.said} disabled={busy !== null} onChange={(e) => setAgreed(e.target.checked ? c.why.said : null)} inputProps={{ 'data-recipe-waiting-confirm': '' }} />} label={PUBLIC_CONFIRM_LABEL} />}
          {mine
            ? (
              <Box sx={{ display: 'flex', gap: 1 }}>
                {c.target && <Button size="small" variant="contained" disableElevation disabled={busy !== null || (asksYes(c.why) && agreed !== c.why.said)} onClick={() => decide(c, 'approve')}>Approve</Button>}
                <Button size="small" disabled={busy !== null} onClick={() => decide(c, 'decline')}>Decline</Button>
              </Box>
            )
            : <Typography variant="caption" color="text.secondary">The person this recipe runs for approves it.</Typography>}
        </Box>
      ))}
      {/* (a reason its card gives already is not said twice) */}
      {note && !waiting.some((c) => c.why?.words === note) && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  )
}

const atLeast = (role, wanted) => (ROLE_RANK[role] ?? 0) >= ROLE_RANK[wanted]

/** project.recipesTab: the Recipes tab, only where recipes are on (or, for a server admin, switchable). */
export function RecipesTab({ selected, onSelect, Tab = ProjectTab }) {
  const { state } = useCatalog()
  if (state !== 'on' && state !== 'off-admin') return null
  return <Tab id="recipes" selected={selected} onSelect={onSelect}>Recipes</Tab>
}

/** project.addRecipe: "Add a recipe" on an empty project, for editors where recipes are on: the install wizard, for this project. */
export function AddRecipeButton({ projectId, role }) {
  const { state } = useCatalog()
  if (state !== 'on' || !atLeast(role, 'editor')) return null
  return <Button component={Link} to={wizardPath('pick', { project: projectId })} variant="outlined" size="large" sx={{ borderRadius: 6, px: 3 }} data-add-recipe={projectId}>Add a recipe</Button>
}

// The empty Recipes tab: each built-in as a card that opens its install wizard for this project.
function RecipeCards({ recipes, projectId, editor }) {
  return (
    <Box sx={{ display: 'grid', gap: 2 }} data-recipes-empty="">
      {groupCatalog(recipes).map((g) => (
        <Box key={g.integration ?? 'none'} component="section" sx={{ display: 'grid', gap: 1 }}>
          <Typography component="h2" variant="subtitle1" fontWeight={700} data-recipe-vendor={g.integration ?? 'none'}>{g.integration ? <VendorName vendor={g.integration}>{INTEGRATION_WORDS[g.integration]}</VendorName> : INTEGRATION_WORDS[g.integration]}</Typography>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {g.recipes.map((m) => (
              <Box key={m.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1, alignContent: 'space-between' }}>
                <Box><Typography fontWeight={700}>{m.label}</Typography><Typography variant="body2" color="text.secondary">{m.summary || outputsLine(m)}</Typography></Box>
                {editor && <Button component={Link} to={wizardPath(m.id, { project: projectId })} size="small" variant="outlined" sx={{ justifySelf: 'start' }} data-recipe-set-up={m.id}>Set up</Button>}
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

const DETAIL_TABS = [['runs', 'Runs'], ['settings', 'Settings'], ['hooks', 'Webhooks'], ['outside', 'Changes outside Slatebox']]

const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

// live: the recipe as the project's list has it now (instance is as it was when this opened)
function RecipeDetails({ instance, live = instance, title = null, manifest, canEdit, elsewhere = false, initial, onClose }) {
  const [tab, setTab] = useState(initial || 'runs')
  const [got, setGot] = useState(null)
  const [config, setConfig] = useState(instance.config || {})
  // a built-in's schedule is its own to change (Living architecture runs at 03:00 unless you pick another time)
  const scheduled = scheduleOf(instance.triggers)
  const [cron, setCron] = useState(scheduled?.cron || null)
  // a schedule saved in another zone (made before the setup asked for yours) moves to yours on request
  const [useMine, setUseMine] = useState(false)
  const canSchedule = offersSchedule(manifest) && !instance.spec
  const [errors, setErrors] = useState({})
  const [note, setNote] = useState('')
  const call = boardCall(live, { canRun: canEdit, elsewhere })
  const [asked, setAsked] = useState(false)
  const [runNote, setRunNote] = useState('')
  async function runAgain() {
    setAsked(true); setRunNote('')
    try { await recipesApi.run({ instanceId: instance._id, reason: 'Run now' }); setRunNote('Started. It shows below.') } catch (e) { setRunNote(recipeErrorWords(e)) } finally { setAsked(false) }
  }
  const load = () => recipesApi.get({ instanceId: instance._id }).then(setGot, () => setGot({}))
  React.useEffect(() => { load() }, [instance._id]) // eslint-disable-line react-hooks/exhaustive-deps
  // The live list carries no settings: they come with recipes.get.
  React.useEffect(() => { if (got?.recipe?.config && !Object.keys(config || {}).length) setConfig(got.recipe.config) }, [got]) // eslint-disable-line react-hooks/exhaustive-deps
  // a recipe built from words: the settings its slots make come with recipes.get
  const schema = got?.recipe?.configSchema || manifest?.configSchema
  async function saveSettings() {
    const sent = withoutEmptyMaps(config)
    const check = validateConfig(schema, sent)
    setErrors(check.errors)
    if (!check.ok) return
    if (canSchedule && cron && !validateCron(cron).ok) { setNote(validateCron(cron).error); return }
    const scheduleChanged = canSchedule && ((cron || null) !== (scheduled?.cron || null) || (useMine && Boolean(cron)))
    // a schedule picked here is in this person's time zone
    const triggers = scheduleChanged ? withSchedule(instance.triggers, cron, browserZone()) : undefined
    try { await recipesApi.update({ instanceId: instance._id, config: sent, ...(triggers && { triggers }) }); setNote('Saved. The next run uses these settings.') } catch (e) { setNote(recipeErrorWords(e)) }
  }
  // Changes outside Slatebox: the recipe's own writes, and Sync to GitHub's permissions (held by its keeper, via repoSync)
  const syncGrants = (got?.grants || []).some((g) => g?.via === 'repoSync') || Boolean(instance.repoSync?.on || got?.recipe?.repoSync?.on)
  const tabs = DETAIL_TABS.filter(([id]) => (id !== 'outside' || (manifest?.writes || []).length || syncGrants) && (id === 'runs' || canEdit))
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth={tab === 'settings' ? 'sm' : 'lg'} aria-labelledby="recipe-details-title">
      <DialogTitle id="recipe-details-title">{title || instance.name}</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, alignContent: 'start', minHeight: 360 }}>
        {connectGithub(instance) && <Typography variant="body2" color="warning.main">{connectGithub(instance)}</Typography>}
        {call && (
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }} data-recipe-board-call={instance._id}>
            <Typography variant="body2" color="warning.main">{call.text}</Typography>
            {call.action && <Button size="small" variant="contained" disableElevation disabled={asked} onClick={runAgain}>{call.action}</Button>}
          </Box>
        )}
        {runNote && <Typography role="status" variant="body2">{runNote}</Typography>}
        <Box role="tablist" aria-label="Recipe" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, borderBottom: 1, borderColor: 'divider' }}>
          {tabs.map(([id, label]) => <ProjectTab key={id} id={`recipe-${id}`} selected={tab === id} onSelect={() => setTab(id)}>{label}</ProjectTab>)}
        </Box>
        <Box role="tabpanel" aria-labelledby={`project-tab-recipe-${tab}`}>
          {tab === 'runs' && <RecipeRunsTable instance={instance} canEdit={canEdit} />}
          {tab === 'settings' && (
            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
              <ConfigForm schema={schema} recipeId={instance.recipeId} projectId={instance.projectId} value={config} onChange={setConfig} errors={errors} githubReady={githubReady(manifest)} hidden={instance.companionOf ? COMPANION_KEEPS : []} fileNames={got?.recipe?.fileNames} />
              {canSchedule && (
                <Box sx={{ display: 'grid', gap: 1 }} data-recipe-schedule="">
                  <FormControlLabel control={<Switch checked={Boolean(cron)} onChange={(e) => setCron(e.target.checked ? (scheduled?.cron || manifest.triggers.find((t) => t.kind === 'schedule').cron) : null)} />} label="On a schedule" />
                  {/* a time picked here, or a schedule moved to your zone, is saved in your zone; one left as it is keeps its own */}
                  {cron && <CronField field={{ label: 'When', required: true, help: scheduleZoneWords(useMine || cron !== scheduled?.cron ? { tz: browserZone() } : scheduled, browserZone()) }} value={cron} onChange={setCron} />}
                  {cron && cron === scheduled?.cron && !useMine && (scheduled?.tz || 'UTC') !== browserZone() && (
                    <Button size="small" sx={{ justifySelf: 'start' }} onClick={() => setUseMine(true)} data-recipe-use-my-zone="">Use my time zone ({browserZone()})</Button>
                  )}
                </Box>
              )}
              <Button variant="contained" disableElevation sx={{ justifySelf: 'start' }} onClick={saveSettings}>Save settings</Button>
              {note && <Typography role="status" variant="body2">{note}</Typography>}
              {/* Sync to GitHub: every recipe but the keeper itself (a companion's sync is set on the recipe it keeps) */}
              {!instance.companionOf && repoSyncBlock(manifest || { id: instance.recipeId }).offered && <RepoSyncSettings instance={instance} manifest={manifest} canEdit={canEdit} userId={Meteor.userId()} />}
            </Box>
          )}
          {tab === 'hooks' && <RecipeHooks instance={instance} manifest={manifest} />}
          {tab === 'outside' && (got
            ? (
              <>
                <WaitingChanges instance={instance} waiting={got.waiting} onChanged={load} />
                <RecipePermissions instanceId={instance._id} manifest={manifest} config={got.recipe?.config || instance.config} grants={grantsOf(got)} onChanged={load} />
              </>
            )
            : <CircularProgress size={20} aria-label="Finding permissions" />)}
        </Box>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  )
}

// Make a copy in my project: one of the projects the person edits, then the copy waits for their own picks there.
function CopyToProject({ instance, onClose }) {
  const [projects, setProjects] = useState(null)
  const [note, setNote] = useState('')
  React.useEffect(() => {
    Meteor.callAsync('projects.list', {}).then((out) => setProjects((out?.projects || []).filter((p) => p.projectId !== instance.projectId && ['editor', 'manager', 'owner'].includes(p.role))), () => setProjects([]))
  }, [instance.projectId])
  async function copy(projectId) {
    setNote('')
    try {
      const made = await recipesApi.copyTo({ instanceId: instance._id, projectId })
      setNote(made.slots?.length ? 'Copied. Open that project and finish setting it up with your own picks.' : 'Copied. Open that project to turn it on.')
    } catch (e) { setNote(recipeErrorWords(e)) }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="recipe-copy-title">
      <DialogTitle id="recipe-copy-title">Make a copy in my project</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2" color="text.secondary">The copy runs for you. Its picks, permissions and webhooks stay here: you pick and connect your own.</Typography>
        {projects === null && <CircularProgress size={20} aria-label="Finding your projects" />}
        {projects?.length === 0 && <Typography variant="body2">You edit no other project yet.</Typography>}
        {(projects || []).map((p) => <Button key={p.projectId} onClick={() => copy(p.projectId)} sx={{ justifyContent: 'flex-start' }}>{p.name}</Button>)}
        {note && <Typography role="status" variant="body2">{note}</Typography>}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  )
}

// Save to library, or straight to the team: who sees it (Just me, My team, Everyone reviewed).
function SaveRecipe({ instance, onClose }) {
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="recipe-save-title">
      <DialogTitle id="recipe-save-title">Save “{instance.name}” to the library</DialogTitle>
      <DialogContent dividers><SaveToLibrary instanceId={instance._id} /></DialogContent>
      <DialogActions><Button onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  )
}

// A newer version of the library item this recipe came from: what changed, line by line, and Update.
function UpdateRecipe({ instance, newer, onClose }) {
  const [item, setItem] = useState(null)
  const [note, setNote] = useState('')
  React.useEffect(() => { Meteor.callAsync('library.get', { itemId: instance.libraryItemId, version: newer }).then(setItem, (e) => setNote(recipeErrorWords(e))) }, [instance.libraryItemId, newer])
  const next = item?.version?.content?.spec
  const changes = next && instance.spec ? specChanges(instance.spec, next) : []
  async function update() {
    try { await recipesApi.update({ instanceId: instance._id, spec: next, libraryVersion: item.version.n }); setNote('Updated. Its next run uses the new version.') } catch (e) { setNote(recipeErrorWords(e)) }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="recipe-update-title">
      <DialogTitle id="recipe-update-title">What changed in “{item?.item?.title || instance.name}”</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 1 }}>
        {!item && !note && <CircularProgress size={20} aria-label="Reading the new version" />}
        {item && !changes.length && <Typography variant="body2">Nothing it does changed: only its words.</Typography>}
        {changes.map((c) => (
          <Box key={c.key}>
            <Typography variant="body2" fontWeight={700}>{c.label}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ textDecoration: 'line-through' }}>{c.before}</Typography>
            <Typography variant="body2">{c.after}</Typography>
          </Box>
        ))}
        <Typography variant="caption" color="text.secondary">Your picks and permissions stay. If it now reads or posts somewhere new, it asks you again.</Typography>
        {note && <Typography role="status" variant="body2">{note}</Typography>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Not now</Button>
        <Button variant="contained" disableElevation onClick={update} disabled={!next}>Update</Button>
      </DialogActions>
    </Dialog>
  )
}

/** The newest version of the library item a recipe came from, when it is newer than the recipe's. */
function useLibraryUpdate(instance) {
  const [newer, setNewer] = useState(null)
  React.useEffect(() => {
    // a recipe built from words keeps its own spec, so a newer one is offered; a built-in updates with Slatebox
    if (!instance.spec || !instance.libraryItemId || !Number.isInteger(instance.libraryVersion)) return undefined
    let live = true
    Meteor.callAsync('library.get', { itemId: instance.libraryItemId }).then((got) => {
      // only a reviewed version, or the one shared with the person's team: never one still waiting for review (its author reads that one too)
      const n = got?.version?.n
      const unreviewed = Boolean(got?.item?.pendingVersion && n === got.item.pendingVersion)
      if (live) setNewer(libraryUpdate({ publishedVersion: got?.item?.publishedVersion, team: n && !unreviewed ? { version: n } : null }, instance.libraryVersion))
    }, () => {})
    return () => { live = false }
  }, [instance.spec, instance.libraryItemId, instance.libraryVersion])
  return newer
}

function InstanceCard({ instance: listed, shownName = null, manifest, role, onSetUp, onOpen }) {
  const theme = useTheme()
  // while a run is under way (or the first one is due), the card watches that run too: its end shows at once
  const waiting = waitsOnRun(listed)
  const latest = useTracker(() => {
    if (!waiting) return null
    Meteor.subscribe('recipes.runsFor', listed._id, 1).ready() // read, so that one the server ends is asked for again
    return RecipeRuns.findOne({ instanceId: listed._id, mode: { $ne: 'preview' } }, { sort: { created: -1 } }) || null
  }, [listed._id, waiting])
  const instance = withLatestRun(listed, latest)
  const userId = Meteor.userId()
  const mine = instance.ownerId === userId
  const manager = atLeast(role, 'manager')
  // On a phone a recipe is watched, not changed: Pause stays (a stop is a safety switch), the rest
  // waits for a computer or tablet.
  const phone = usePhoneView()
  const canEdit = !phone && (mine || manager)
  const editor = !phone && atLeast(role, 'editor')
  const canStop = mine || manager
  const [menu, setMenu] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [sheet, setSheet] = useState(null)
  const call = boardCall(instance, { canRun: canEdit, elsewhere: phone && (mine || manager) })
  const newer = useLibraryUpdate(instance)
  const chip = instanceChip(instance)
  async function act(fn, done = '') {
    setBusy(true); setNote('')
    try { await fn(); if (done) setNote(done) } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(false) }
  }
  async function remove() {
    setMenu(null)
    const ok = await confirmService.show({ theme, title: `Delete “${shownName || instance.name}”?`, message: 'It stops running. The slates it made stay in the project, and become ordinary slates.' })
    if (ok) act(() => recipesApi.remove({ instanceId: instance._id }))
  }
  return (
    <RecipeCardFrame id={instance._id} name={shownName || instance.name} subtitle={runsFor(manifest?.agentName || 'Agent', instance.ownerName)}
      chip={<Chip size="small" label={chip.label} color={chip.color} title={chip.help} />}
      actions={canEdit && <IconButton size="small" aria-label={`Options for ${shownName || instance.name}`} onClick={(e) => setMenu(e.currentTarget)}><MoreVertIcon /></IconButton>}>
      <RecipeCardLines lines={instance.card} />
      {newer && mine && <Button size="small" sx={{ justifySelf: 'start' }} onClick={() => setSheet('update')} data-recipe-update={instance._id}>{updateLine(newer)}</Button>}
      <Typography variant="body2" data-recipe-run-status={instance.running ? 'running' : instance.state}>{runStatusLine(instance)}</Typography>
      <Typography variant="body2" color="text.secondary">{instance.state === 'draft' ? (instance.companionOf ? COMPANION_WAITS : outputsLine(manifest)) : nextRunLine(instance)}</Typography>
      {studentSavesLine(instance) && <Typography variant="caption" color="text.secondary" data-recipe-student-saves={instance._id}>{studentSavesLine(instance)}</Typography>}
      {instance.companionOf && <Typography variant="caption" color="text.secondary" data-recipe-companion={instance.companionOf}>{COMPANION_LINE}</Typography>}
      {syncsToLine(instance.repoSync) && <Typography variant="caption" color="text.secondary" sx={{ minWidth: 0, overflowWrap: 'anywhere' }} data-recipe-syncs-to={instance._id}>{syncsToLine(instance.repoSync)}</Typography>}
      {/* its Sync to GitHub pull request: waiting for this person to review and merge it, or merged */}
      <PullRequestCall call={recipePullRequest(instance)} id={instance._id} />
      {call && <Typography variant="body2" color="warning.main" data-recipe-board-call={instance._id}>{call.text}</Typography>}
      {creditsPaused(instance) && <Typography variant="body2" color="warning.main" data-recipe-credits-paused={instance._id}>{CREDITS_PAUSED_LINE}</Typography>}
      {/* paused, the line above says it already */}
      {instance.state === 'active' && connectGithub(instance) && <Typography variant="body2" color="warning.main" data-recipe-connect-github={instance._id}>{connectGithub(instance)}</Typography>}
      {Number.isFinite(instance.tokensThisMonth) && instance.tokensThisMonth > 0 && (
        <Typography variant="caption" color="text.secondary">{formatTokens(instance.tokensThisMonth)} agent tokens this month</Typography>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        {instance.state === 'draft' && canEdit && !instance.companionOf && <Button size="small" variant="contained" disableElevation onClick={() => onSetUp(instance)}>Finish setting up</Button>}
        {instance.state === 'active' && canEdit && <Button size="small" variant={call ? 'contained' : 'outlined'} disableElevation disabled={busy} onClick={() => act(() => recipesApi.run({ instanceId: instance._id, reason: 'Run now' }), 'Started. It shows in Runs.')}>{call?.action || 'Run now'}</Button>}
        {instance.state === 'active' && editor && syncsSlates(manifest, instance) && (
          <Button size="small" variant="outlined" disabled={busy} data-recipe-save-now={instance._id}
            onClick={() => act(() => recipesApi.saveNow({ instanceId: instance._id }), 'Saving to the repository now. It shows in Runs.')}>Save to repo now</Button>
        )}
        {canPause(instance.state) && canStop && <Button size="small" disabled={busy} onClick={() => act(() => recipesApi.pause({ instanceId: instance._id }))}>Pause</Button>}
        {connectGithub(instance) && mine && <Button size="small" variant="outlined" disabled={busy} data-recipe-connect-github-again={instance._id} onClick={() => act(() => recipesApi.connectGithub({ projectId: instance.projectId }))}>Connect GitHub again</Button>}
        {canResume(instance.state) && instance.pausedReason !== 'connect_github' && canEdit && <Button size="small" disabled={busy} onClick={() => act(() => recipesApi.resume({ instanceId: instance._id }))}>Resume</Button>}
        {/* Signed in again (the catalog says its integration is connected): Resume starts it; until then, Sign in again. */}
        {instance.state === 'needs_sign_in' && mine && (manifest?.connected
          ? <Button size="small" disabled={busy} data-recipe-resume-signed-in={instance._id} onClick={() => act(() => recipesApi.resume({ instanceId: instance._id }))}>Resume</Button>
          : <Button size="small" component={Link} to="/integrations">Sign in again</Button>)}
        {/* Out of agent credits: the way to add them (Profile › Credits: top up, Pro or an own key); it resumes on its own after. */}
        {creditsPaused(instance) && mine && <Button size="small" variant="outlined" component={Link} to={CREDITS_ACTION.to} data-recipe-add-credits={instance._id}>{CREDITS_ACTION.label}</Button>}
        {canTakeOver(instance) && manager && !mine && <Button size="small" disabled={busy} onClick={() => act(() => recipesApi.transfer({ instanceId: instance._id }), 'It now runs for you. Turn on its changes outside Slatebox again if you want them.')}>Take it over</Button>}
        {instance.state !== 'draft' && <Button size="small" onClick={() => onOpen(instance, 'runs')}>Runs</Button>}
      </Box>
      {instance.firstRunKept && mine && instance.state !== 'draft' && (
        <AutoApplySwitch checked={instance.applyMode === 'auto'} disabled={busy}
          onChange={(e) => act(() => recipesApi.update({ instanceId: instance._id, applyMode: e.target.checked ? 'auto' : 'suggest' }))} />
      )}
      {note && <Typography role="status" variant="body2">{note}</Typography>}
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setMenu(null); onOpen(instance, 'settings') }}>Settings</MenuItem>
        <MenuItem onClick={() => { setMenu(null); onOpen(instance, 'hooks') }}>Webhooks</MenuItem>
        {((manifest?.writes || []).length > 0 || instance.repoSync?.on) && <MenuItem onClick={() => { setMenu(null); onOpen(instance, 'outside') }}>Changes outside Slatebox</MenuItem>}
        {mine && <MenuItem onClick={() => { setMenu(null); setSheet('save') }}>Save to library</MenuItem>}
        {mine && <MenuItem onClick={() => { setMenu(null); setSheet('save') }}>Share with my team</MenuItem>}
        <MenuItem onClick={() => { setMenu(null); setSheet('copy') }}>Make a copy in my project</MenuItem>
        <MenuItem onClick={remove} sx={{ color: 'error.main' }}>Delete</MenuItem>
      </Menu>
      {sheet === 'copy' && <CopyToProject instance={instance} onClose={() => setSheet(null)} />}
      {sheet === 'save' && <SaveRecipe instance={instance} onClose={() => setSheet(null)} />}
      {sheet === 'update' && <UpdateRecipe instance={instance} newer={newer} onClose={() => setSheet(null)} />}
    </RecipeCardFrame>
  )
}

/** project.recipes: the Recipes tab's panel. */
export default function ProjectRecipes({ projectId, project, role }) {
  const { state, recipes } = useCatalog()
  const navigate = useNavigate()
  const [open, setOpen] = useState(null)
  const [paused, setPaused] = useState(Boolean(project?.recipesPaused))
  const [note, setNote] = useState('')
  // the project list (sidebar, /projects) holds recipesPaused too: asked again, so the live dot follows the switch
  const projectsChanged = useProjectsChanged()
  const phone = usePhoneView()
  const { instances, ready } = useTracker(() => {
    const sub = Meteor.subscribe('recipes.forProject', projectId)
    return { ready: sub.ready(), instances: RecipeInstances.find({ projectId }, { sort: { created: 1 } }).fetch() }
  }, [projectId])
  // ?recipe=<instanceId> (Open recipe on a slate's "Kept up to date" panel): that recipe's details, once.
  const wanted = new URLSearchParams(useLocation().search).get('recipe')
  const openedFromLink = React.useRef(null)
  React.useEffect(() => {
    if (!ready || !wanted || openedFromLink.current === wanted) return
    const instance = instances.find((i) => i._id === wanted)
    if (!instance) return
    openedFromLink.current = wanted
    setOpen({ instance, tab: 'runs' })
  }, [ready, wanted, instances])
  if (state === 'loading') return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress aria-label="Finding recipes" /></Box>
  if (state === 'off-admin') return <RecipesOffSwitch />
  if (state !== 'on') return null
  const byId = new Map(recipes.map((r) => [r.id, r]))
  // Sync to GitHub (a keeper) is listed right after the recipe it belongs to, named for it:
  // "GitHub architect · Sync to GitHub: acme/api" (sync-naming.mjs)
  const shownName = (i) => {
    const parentId = parentIdOf(i)
    const parent = parentId ? instances.find((x) => x._id === parentId) : null
    return recipeListName(i, parent ? byId.get(parent.recipeId)?.agentName || parent.name : null)
  }
  // Adding a recipe is the install wizard, which works on a phone too
  const adder = atLeast(role, 'editor')
  async function setProjectPaused(next) {
    setNote('')
    try { await recipesApi.pauseProject({ projectId, paused: next }); setPaused(next); projectsChanged() } catch (e) { setNote(recipeErrorWords(e)) }
  }
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2, pt: 2 }} data-project-recipes={projectId}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography color="text.secondary" sx={{ flex: '1 1 320px' }}>
          Recipes are agents that keep this project’s slates up to date from your tools, on a schedule or as things change. Their changes show as suggestions until you trust them.
        </Typography>
        {atLeast(role, 'manager') && instances.length > 0 && (
          <FormControlLabel control={<Switch checked={paused} onChange={(e) => setProjectPaused(e.target.checked)} />} label="Pause recipes in this project" />
        )}
        {adder && <Button component={Link} to={wizardPath('pick', { project: projectId })} variant="contained" disableElevation startIcon={<AddIcon />} data-add-recipe={projectId}>Add a recipe</Button>}
      </Box>
      {paused && <Typography role="status" color="warning.main">Every recipe in this project is paused. Nothing runs until a manager turns this off.</Typography>}
      {note && <Typography role="alert" color="error" variant="body2">{note}</Typography>}
      {!ready && <CircularProgress size={20} aria-label="Finding this project’s recipes" />}
      {ready && instances.length > 0 && (
        <Box sx={RECIPE_GRID_SX}>
          {nestUnderParents(instances, (i) => i._id, parentIdOf).map((i) => (
            <InstanceCard key={i._id} instance={i.spec ? { ...i, card: describeLines(i.spec) } : i} shownName={shownName(i)} manifest={i.spec ? customManifestOf(i) : byId.get(i.recipeId)} role={role}
              onSetUp={(d) => recipesApi.install.start({ instanceId: d._id }).then((v) => recipesApi.install.set({ installId: v.installId, patch: { tz: browserZone() } })).then((v) => navigate(v.path), (e) => setNote(recipeErrorWords(e)))} onOpen={(inst, tab) => setOpen({ instance: inst, tab })} />
          ))}
        </Box>
      )}
      {ready && instances.length === 0 && <RecipeCards recipes={recipes} projectId={projectId} editor={adder} />}
      {open && <RecipeDetails instance={open.instance} live={instances.find((i) => i._id === open.instance._id)} elsewhere={phone && (open.instance.ownerId === Meteor.userId() || atLeast(role, 'manager'))} title={shownName(open.instance)} manifest={open.instance.spec ? customManifestOf(open.instance) : byId.get(open.instance.recipeId)} initial={open.tab}
        canEdit={!phone && (open.instance.ownerId === Meteor.userId() || atLeast(role, 'manager'))} onClose={() => setOpen(null)} />}
    </Box>
  )
}
