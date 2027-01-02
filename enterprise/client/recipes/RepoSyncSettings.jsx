// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub, on every recipe (enterprise/common/recipes/repo-sync.mjs): its fields, shared by the
// install wizard's step (install/steps/Sync.jsx) and the recipe's Settings (this file's default export).
// One switch, "Keep these slates in a GitHub repo", off by default; when on: the repository (from the
// Slatebox GitHub App's installations, or "Each repository it reads" for a recipe that reads
// repositories), the folder, how it writes (a pull request by default; commits to a branch; commits to
// the default branch, warned), the branch, what goes there (repoSyncPlan, a file per slate kind), the
// repository's own facts as fix rows (recipes.checkRepoSync: not installed, cannot write, protected,
// folder taken) with Connect inline, the public-repository confirm, and the permission sentence the
// grant uses. Settings adds the last sync (its pull request or commit, files changed, held, waiting),
// Save to repo now, Turn off (the files stay) and the recipes it shares its pull request with.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { EACH_READ_REPO, normalizeRepoSync, repoSyncBlock, repoSyncPlan } from '../../common/recipes/repo-sync.mjs'
import { replacedStraight } from '/imports/api/common/pr-ready-words.mjs'
import recipesApi from './recipesApi'
import { adminSetupLink } from './install/wizardModel.mjs'
import {
  PUBLIC_CONFIRM_LABEL, REPO_SYNC_HELP, checkOfEach, REPO_SYNC_OFF_NOTE, REPO_SYNC_SWITCH, defaultBranchWarning, needsPublicConfirm, publicConfirmWords, recipeErrorWords,
  repoCheckRows, repoChoices, repoSyncBlocked, repoSyncFix, repoSyncLastLine, repoSyncModeChoices, repoSyncPermission, repoSyncStateWords, sharesWithLine,
} from './recipesModel.mjs'

// The repositories the Slatebox GitHub App is installed on that the person sees (any recipe's repos picker answers the same).
function useRepoOptions(on) {
  const [options, setOptions] = useState(null)
  useEffect(() => {
    if (!on) return undefined
    let live = true
    Meteor.callAsync('recipes.pickerOptions', { recipeId: 'github-mermaid-sync', picker: 'repos' })
      .then((a) => { if (live) setOptions(Array.isArray(a?.options) ? a.options : []) }, () => { if (live) setOptions([]) })
    return () => { live = false }
  }, [on])
  return options
}

// The repository's own facts for what is filled in (recipes.checkRepoSync), asked again as they change.
// "Each repository it reads" is checked too: in the setup one by one, those picked there (reads: the picks as they
// are now); in Settings by the recipe itself. installId: the wizard's setup, so Connect GitHub comes back to the wizard.
export function useRepoCheck(value, { instanceId = null, projectId = null, installId = null, reads = null, again = 0 } = {}) {
  const [check, setCheck] = useState(null)
  const timer = useRef(null)
  const picked = value?.repo === EACH_READ_REPO ? [...new Set((reads || []).filter((r) => typeof r === 'string'))].join(' ') : ''
  const repo = value?.on && value.repo && (value.repo !== EACH_READ_REPO || instanceId || picked) ? value.repo : null
  useEffect(() => {
    clearTimeout(timer.current)
    if (!repo) { setCheck(null); return undefined }
    let live = true
    timer.current = setTimeout(() => {
      const ask = (repo) => recipesApi.checkRepoSync({ repo, writeMode: value.mode || 'pull_request', ...(value.branch && { branch: value.branch }), ...(value.folder && { folder: value.folder }), ...(instanceId && { instanceId }), ...(projectId && { projectId }), ...(installId && { installId }) })
      ;(picked ? Promise.all(picked.split(' ').map(ask)).then(checkOfEach) : ask(repo))
        .then((c) => { if (live) setCheck(c || null) }, (e) => { if (live) setCheck({ repo, fix: repoSyncFix(e) || { code: 'check_failed', words: recipeErrorWords(e) } }) })
    }, 400)
    return () => { live = false; clearTimeout(timer.current) }
  }, [repo, picked, value?.mode, value?.branch, value?.folder, instanceId, projectId, installId, again])
  return check
}

/** A fix row: its words and the one thing to do (a link to GitHub, Connect, or back to a pull request). */
function FixRow({ row, connectUrl, onSwitchToPr, projectId = null }) {
  // the wizard's own Connect link first (it comes back to the wizard), else the check's
  const url = (row.code === 'github_not_installed' && connectUrl) || row.url || null
  const here = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/'
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }} data-repo-sync-fix={row.code}>
      <Typography variant="body2" color="warning.main" sx={{ flex: '1 1 240px', minWidth: 0 }}>{row.words}</Typography>
      {row.code === 'github_not_installed' && url && <Button size="small" variant="contained" disableElevation href={url} data-repo-sync-connect="">Connect GitHub</Button>}
      {row.code === 'connect_to_write' && (connectUrl || projectId) && <Button size="small" variant="contained" disableElevation {...(connectUrl ? { href: connectUrl } : { onClick: () => recipesApi.connectGithub({ projectId }).catch(() => {}) })} data-repo-sync-connect-again="">Connect GitHub again</Button>}
      {row.code === 'github_app_missing' && <Button size="small" variant="outlined" href={adminSetupLink(here)} data-repo-sync-admin-setup="">Set up GitHub (admin)</Button>}
      {row.code !== 'github_not_installed' && row.code !== 'github_app_missing' && row.fix === 'link' && url && <Button size="small" variant="outlined" href={url} target="_blank" rel="noopener">Fix it on GitHub</Button>}
      {row.fix === 'switchToPr' && onSwitchToPr && <Button size="small" variant="outlined" onClick={onSwitchToPr} data-repo-sync-use-pr="">Use a pull request instead</Button>}
    </Box>
  )
}

/**
 * The fields. value: the repoSync input (normalizeRepoSync's shape); onChange(next). manifest: the recipe's;
 * name: the recipe's name (its folder and branch). check: the repository's facts (useRepoCheck), null while
 * asking. confirmed / onConfirm: the public-repository tick; confirmedDefault / onConfirmDefault: the
 * default-branch tick. Whether its step may go on is repoSyncBlocked (recipesModel.mjs), the same rule.
 */
export function RepoSyncFields({ manifest, name, value, onChange, check = null, options: given = null, connectUrl = null, projectId = null, confirmed = false, onConfirm = () => {}, confirmedDefault = false, onConfirmDefault = () => {}, disabled = false }) {
  const block = repoSyncBlock(manifest)
  const on = Boolean(value?.on)
  const asked = useRepoOptions(on && !given)
  const options = given || asked
  const normal = useMemo(() => normalizeRepoSync(value, manifest, { name }), [value, manifest, name])
  const choices = repoChoices(options || [], { perRepo: block.perRepo })
  const modes = repoSyncModeChoices(check?.defaultBranch || null)
  // a recipe with files of its own (Living architecture) names them itself: the ordinary list would be wrong for it
  const plan = useMemo(() => (on && block.layout === 'generic' ? repoSyncPlan({ manifest, outputs: null, repoSync: normal.value }) : []), [on, block.layout, manifest, normal.value])
  const fixes = repoCheckRows(check)
  const needsConfirm = needsPublicConfirm(value, check)
  // Living architecture: code writes where its pull request always went: nothing here to pick
  const fixed = block.layout === 'c4'
  // a yes is for the repository and way it was given for: another choice asks again
  const set = (patch) => {
    if ('repo' in patch && patch.repo !== value?.repo) onConfirm(false)
    if (('mode' in patch && patch.mode !== value?.mode) || ('repo' in patch && patch.repo !== value?.repo)) onConfirmDefault(false)
    onChange({ ...value, ...patch })
  }
  const picked = choices.find((o) => o.value === value?.repo) || (value?.repo ? { value: value.repo, label: value.repo } : null)
  return (
    <Box sx={{ display: 'grid', gap: 1.5, minWidth: 0 }} data-repo-sync-fields={on ? 'on' : 'off'}>
      <Box>
        <FormControlLabel control={<Switch checked={on} disabled={disabled} onChange={(e) => set({ on: e.target.checked, ...(fixed && e.target.checked && { repo: EACH_READ_REPO }) })} inputProps={{ 'data-repo-sync-switch': '' }} />} label={REPO_SYNC_SWITCH} />
        <Typography variant="caption" color="text.secondary" component="div">{REPO_SYNC_HELP}</Typography>
      </Box>
      {on && fixed && (
        <Typography variant="body2" data-repo-sync-fixed="">Each repository it reads keeps its diagrams in {block.folder}, through one pull request from {block.branch} that you merge.</Typography>
      )}
      {on && (
        <>
          {!fixed && <Autocomplete freeSolo size="small" options={choices} loading={options === null} disabled={disabled}
            value={picked} getOptionLabel={(o) => (typeof o === 'string' ? o : o.label)} isOptionEqualToValue={(a, b) => a.value === b.value}
            onChange={(e, next) => set({ repo: typeof next === 'string' ? next.trim() : next?.value ?? null })}
            onInputChange={(e, text, reason) => { if (reason === 'input' && /^[\w.-]+\/[\w.-]+$/.test(text.trim())) set({ repo: text.trim() }) }}
            renderInput={(params) => <TextField {...params} label="Repository" placeholder="acme/web" inputProps={{ ...params.inputProps, 'data-repo-sync-repo': '' }} />} />}
          {!fixed && <TextField size="small" label="Folder" value={value?.folder || ''} disabled={disabled} onChange={(e) => set({ folder: e.target.value })}
            helperText="Slatebox writes only in this folder." inputProps={{ maxLength: 200, 'data-repo-sync-folder': '' }} />}
          {!fixed && <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
            <Typography component="legend" variant="body2" fontWeight={650}>How it writes</Typography>
            <RadioGroup value={value?.mode || 'pull_request'} onChange={(e) => set({ mode: e.target.value, branch: e.target.value === 'pull_request' ? null : (e.target.value === 'branch' ? '' : null) })}>
              {modes.map((m) => (
                <Box key={m.value}>
                  <FormControlLabel value={m.value} control={<Radio size="small" disabled={disabled} />} label={m.label} data-repo-sync-mode={m.value} />
                  {(value?.mode || 'pull_request') === m.value && <Typography variant="caption" color={m.value === 'default_branch' ? 'warning.main' : 'text.secondary'} component="div" sx={{ pl: 4 }} data-repo-sync-mode-help={m.value}>{m.help}</Typography>}
                </Box>
              ))}
            </RadioGroup>
          </Box>}
          {!fixed && (value?.mode || 'pull_request') !== 'default_branch' && (
            <TextField size="small" label="Branch" value={value?.mode === 'branch' ? (value?.branch || '') : (value?.branch || normal.value.branch || '')} disabled={disabled}
              onChange={(e) => set({ branch: e.target.value })} helperText={value?.mode === 'branch' ? 'Any branch but the default one. Slatebox makes it if it is missing.' : 'A pull request comes from a branch named slatebox/<name>.'}
              inputProps={{ maxLength: 120, 'data-repo-sync-branch': '' }} />
          )}
          {value?.mode === 'default_branch' && (
            <Box data-repo-sync-default-warning="">
              <Typography variant="body2" color="warning.main" role="note">{defaultBranchWarning(check?.defaultBranch || null)}</Typography>
              <FormControlLabel control={<Checkbox checked={confirmedDefault} disabled={disabled} onChange={(e) => onConfirmDefault(e.target.checked)} inputProps={{ 'data-repo-sync-confirm-default': '' }} />} label={`Commit straight to ${check?.defaultBranch || 'the default branch'}`} />
            </Box>
          )}
          {!check && value?.repo && value.repo !== EACH_READ_REPO && <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}><CircularProgress size={14} /> Checking {value.repo}…</Typography>}
          {fixes.map((row) => <FixRow key={row.code} row={row} connectUrl={connectUrl} projectId={projectId} onSwitchToPr={() => set({ mode: 'pull_request', branch: null })} />)}
          {check?.sharesWith?.length > 0 && <Typography variant="body2" color="text.secondary" data-repo-sync-shares="">{sharesWithLine(check.sharesWith)}.</Typography>}
          {normal.problems.map((p) => <Typography key={p} variant="body2" color="warning.main" data-repo-sync-problem="">{p}</Typography>)}
          {plan.length > 0 && (
            <Box sx={{ minWidth: 0 }} data-repo-sync-plan="">
              <Typography variant="body2" fontWeight={650}>What goes there</Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2', overflowWrap: 'anywhere' }}>
                {plan.map((p) => <li key={`${p.role}-${p.key || ''}`}>{p.files.join(', ')}</li>)}
              </Box>
            </Box>
          )}
          {needsConfirm && (
            <Box data-repo-sync-public="">
              <Typography variant="body2" color="warning.main">{publicConfirmWords(check.publicWarning.repos?.length ? check.publicWarning.repos.join(', ') : value.repo, check.publicWarning.privateSlates, manifest?.id, { onlyClouds: Boolean(check.publicWarning.clouds && !check.publicWarning.fresh && !check.publicWarning.privateSlates) })}</Typography>
              <FormControlLabel control={<Checkbox checked={confirmed} disabled={disabled} onChange={(e) => onConfirm(e.target.checked)} inputProps={{ 'data-repo-sync-confirm-public': '' }} />} label={PUBLIC_CONFIRM_LABEL} />
            </Box>
          )}
          {repoSyncPermission(normal.value) && <Typography variant="body2" fontWeight={600} data-repo-sync-permission="">Turning it on lets Slatebox: {repoSyncPermission(normal.value)}</Typography>}
        </>
      )}
    </Box>
  )
}

/** The input part of a RepoSyncView (what the fields edit): no server-kept fields. */
export function repoSyncInput(view) {
  if (!view) return null
  const { on, repo, folder, mode, branch, include, diagramFormat, pages, reviewers } = view
  return { on: Boolean(on), repo: repo ?? null, ...(folder && { folder }), mode: mode || 'pull_request', branch: branch ?? null, ...(include && { include }), ...(diagramFormat && { diagramFormat }), ...(pages !== undefined && { pages }), ...(Array.isArray(reviewers) && { reviewers }) }
}

/** What a sync is doing now: its state, the last sync (its pull request or commit), what is held or waits, and who it shares with. */
export function RepoSyncStatus({ view, projectId = null, onSwitchToPr = null, onSyncAnyway = null, busy = false }) {
  if (!view?.on) return null
  const last = view.last || null
  const error = last?.error ? repoSyncFix(last.error) : null
  return (
    <Box sx={{ display: 'grid', gap: 0.5, minWidth: 0, overflowWrap: 'anywhere' }} data-repo-sync-status={view.state || 'waiting'}>
      <Typography variant="body2" fontWeight={650}>{repoSyncStateWords(view)}</Typography>
      <Typography variant="body2" data-repo-sync-last="">{repoSyncLastLine(last)}</Typography>
      {last?.pr?.url && <Box><Button size="small" href={last.pr.url} target="_blank" rel="noopener" data-repo-sync-pr={last.pr.number}>Open pull request #{last.pr.number}</Button></Box>}
      {!last?.pr && last?.commit?.url && <Box><Button size="small" href={last.commit.url} target="_blank" rel="noopener" data-repo-sync-commit="">Open commit {String(last.commit.sha || '').slice(0, 7)}</Button></Box>}
      {(last?.held || []).map((h) => (
        <Box key={h.path} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }} data-repo-sync-held="">
          <Typography variant="caption" color="warning.main" component="div" sx={{ flex: '1 1 200px', minWidth: 0 }}>Held: {h.path}{h.why === 'secret' ? ' (it looks like it contains a secret)' : h.why === 'person' ? '. A person changed it on GitHub, so Slatebox leaves it as it is.' : h.why ? ` (${h.why})` : ''}</Typography>
          {h.why === 'secret' && onSyncAnyway && <Button size="small" variant="outlined" disabled={busy} onClick={() => onSyncAnyway(h.path)} data-repo-sync-anyway={h.path}>Sync it anyway</Button>}
        </Box>
      ))}
      {last?.replaced?.length > 0 && <Typography variant="caption" color="warning.main" component="div" data-repo-sync-replaced="">{replacedStraight(last)}</Typography>}
      {(last?.waiting || []).length > 0 && <Typography variant="caption" color="text.secondary" component="div" data-repo-sync-waiting="">Waiting for permission: {last.waiting.join(', ')}</Typography>}
      {(last?.warnings || []).length > 0 && <Typography variant="caption" color="text.secondary" component="div">Not carried over: {last.warnings.join('; ')}</Typography>}
      {error && <FixRow row={error} projectId={projectId} onSwitchToPr={onSwitchToPr} />}
      {view.sharesWith?.length > 0 && <Typography variant="body2" color="text.secondary" data-repo-sync-shares-with="">{sharesWithLine(view.sharesWith, last?.pr)}.</Typography>}
    </Box>
  )
}

/** A recipe's Settings section: what it syncs now, the fields, Save, Save to repo now and Turn off (the files stay). */
export default function RepoSyncSettings({ instance, manifest, canEdit = true, editor = canEdit, userId = null }) {
  // its settings are its owner's (the server refuses anyone else while sync is on); a manager may only turn it off
  const owner = canEdit && (!userId || !instance.ownerId || instance.ownerId === userId)
  const [view, setView] = useState(null)
  const [value, setValue] = useState(null)
  const [agreed, setAgreed] = useState(null)
  const [again, setAgain] = useState(0)
  const [confirmedDefault, setConfirmedDefault] = useState(false)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [fix, setFix] = useState(null)
  const check = useRepoCheck(value, { instanceId: instance._id, projectId: instance.projectId, again })
  // the tick is for what the check said then (publicWarning.said, with a cloud connected): another answer takes it away
  const shown = check?.publicWarning?.said || ''
  const confirmed = agreed === shown
  const setConfirmed = (yes) => setAgreed(yes ? shown : null)
  const load = () => recipesApi.repoSyncStatus({ instanceId: instance._id }).then((v) => { setView(v); setValue(repoSyncInput(v)) }, (e) => { setView({ on: false, state: 'off' }); setValue({ on: false }); setNote(recipeErrorWords(e)) })
  useEffect(() => { load() }, [instance._id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!repoSyncBlock(manifest || { id: instance.recipeId }).offered) return null
  async function save(next = value) {
    setBusy('save'); setNote(''); setFix(null)
    try {
      const out = await recipesApi.setRepoSync({ instanceId: instance._id, repoSync: next, ...(next?.on && confirmed && { confirmPublic: true, ...(shown && { confirmSaid: shown }) }), ...(next?.on && next.mode === 'default_branch' && confirmedDefault && { confirmDefaultBranch: true }) })
      if (out?.repoSync) { setView(out.repoSync); setValue(repoSyncInput(out.repoSync)) }
      setNote(next?.on ? 'Saved. Its next sync uses these settings.' : `Turned off. ${REPO_SYNC_OFF_NOTE}`)
    } catch (e) {
      const row = repoSyncFix(e)
      if (row?.code === 'confirm_public') { setAgreed(null); setAgain((n) => n + 1) }
      setFix(row)
      if (!row) setNote(recipeErrorWords(e))
    } finally { setBusy('') }
  }
  async function saveNow() {
    setBusy('now'); setNote('')
    try { await recipesApi.saveNow({ instanceId: instance._id }); setNote('Saving to the repository now. It shows in Runs.') } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy('') }
  }
  const toPr = owner ? () => save({ ...value, mode: 'pull_request', branch: null }) : null
  async function syncAnyway(path) {
    setBusy('anyway'); setNote('')
    try {
      const out = await recipesApi.setRepoSync({ instanceId: instance._id, repoSync: repoSyncInput(view), allowHeld: [path] })
      if (out?.repoSync) setView(out.repoSync)
      setNote(`${path} goes with the next sync.`)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy('') }
  }
  const blocked = repoSyncBlocked({ value, manifest, name: instance.name, check, confirmed, confirmedDefault })
  return (
    <Box component="section" aria-labelledby={`repo-sync-${instance._id}`} sx={{ display: 'grid', gap: 1.5, border: 1, borderColor: 'divider', borderRadius: 1, p: 2, minWidth: 0 }} data-repo-sync-settings={view?.state || 'loading'}>
      <Typography id={`repo-sync-${instance._id}`} component="h3" variant="subtitle1" fontWeight={700}>Sync to GitHub</Typography>
      {!view && <CircularProgress size={20} aria-label="Reading its sync" />}
      <RepoSyncStatus view={view} projectId={owner ? instance.projectId : null} onSwitchToPr={toPr} onSyncAnyway={owner ? syncAnyway : null} busy={Boolean(busy)} />
      {value && owner && (
        <RepoSyncFields manifest={manifest} name={instance.name} value={value} onChange={setValue} check={check} projectId={instance.projectId}
          confirmed={confirmed} onConfirm={setConfirmed} confirmedDefault={confirmedDefault} onConfirmDefault={setConfirmedDefault} disabled={Boolean(busy)} />
      )}
      {fix && <FixRow row={fix} projectId={instance.projectId} onSwitchToPr={toPr} />}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {owner && value && (value.on || view?.on) && <Button variant="contained" disableElevation disabled={Boolean(busy) || (value.on && blocked)} onClick={() => save()} data-repo-sync-save="">Save sync settings</Button>}
        {editor && view?.on && <Button variant="outlined" disabled={Boolean(busy)} onClick={saveNow} data-repo-sync-save-now="">Save to repo now</Button>}
        {canEdit && view?.on && <Button disabled={Boolean(busy)} onClick={() => save({ on: false })} data-repo-sync-turn-off="">Turn off</Button>}
      </Box>
      {view?.on && canEdit && <Typography variant="caption" color="text.secondary">{REPO_SYNC_OFF_NOTE}</Typography>}
      {note && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  )
}
