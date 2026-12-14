// The repo-sync card Ask Slatebox answers "sync the roadmap recipe to acme/web docs/roadmap", "stop syncing it to
// GitHub" and "where does it sync to" with (chat-intents/facilitation.mjs rows recipes.repoSync*). It draws the
// form (a recipe to pick when the words named none, the repository, the folder and how it writes), the confirm
// for turning it off, or what it says now (the pull request, the last sync, what waits). What a press does is
// decided in chat-intents/facilitation-run.mjs pressCard: Turn on sync calls recipes.setRepoSync with exactly
// what the card shows, a public repository or the default branch asks for the person's tick first, and nothing
// is written until they press it. "Do I need to merge anything?" (recipes.pullRequestsWaiting) shows mode
// 'waiting': each pull request waiting for the person, with the same call to action as the recipe card
// ("Waiting for you: pull request #86 · Review and merge on GitHub ↗", pr-ready-words.mjs); a status card
// says it too, or "Merged ✓ <date>" once merged.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import Link from '@mui/material/Link'
import { pullRequestCall } from '../../../api/common/pr-ready-words.mjs'
import { repoSyncWhere, syncedWhere } from '../../../api/common/chat-intents/facilitation-run.mjs'

const frame = { border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1, mt: 0.5, minWidth: 0, overflowWrap: 'anywhere' }
const row = { display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }

export const REPO_SYNC_MODE_WORDS = Object.freeze({
  pull_request: 'Pull request (you merge it)',
  branch: 'Commit to a branch',
  default_branch: 'Commit to the default branch (no review)',
})
export const STATE_LINE = Object.freeze({
  off: 'Not synced', waiting: 'Waiting for its first sync', syncing: 'Syncing now', ok: 'Up to date',
  held: 'Some files are held', failing: 'Syncing failed', paused: 'Sync paused',
})

/** What the card says a sync is doing now: its state, its pull request or commit, what waits. */
export function repoSyncStatusLines(view) {
  if (!view?.on) return ['Not synced to a repository.']
  const lines = [`Syncs to ${repoSyncWhere(view)}.`, STATE_LINE[view.state] || '']
  const last = view.last
  if (last?.pr?.number) lines.push(`Pull request #${last.pr.number}${last.pr.state ? ` (${last.pr.state})` : ''}`)
  else if (last?.commit?.sha) lines.push(`Last commit ${String(last.commit.sha).slice(0, 7)}`)
  if (last?.held?.length) lines.push(`${last.held.length} held: ${last.held.slice(0, 3).map((h) => h.path).join(', ')}`)
  if (last?.waiting?.length) lines.push(`${last.waiting.length} waiting for permission`)
  if (last?.error?.words) lines.push(last.error.words)
  if (view.sharesWith?.length) lines.push(`Shares its pull request with ${view.sharesWith.map((s) => s.name).join(', ')}`)
  return lines.filter(Boolean)
}

/**
 * The status lines for a card: its Sync to GitHub, or, for a recipe that keeps this slate in step with a file
 * without it (Diagrams as code, card.synced from recipes.syncedOn), that file.
 */
export function repoSyncCardLines(card) {
  if (!card?.view?.on && card?.synced) return [`Keeps this slate in step with ${syncedWhere(card.synced)}.`]
  return repoSyncStatusLines(card?.view)
}

/** Save to repo now: on a status card for a recipe that syncs, for people who can edit its project (canSave from recipes.syncedOn). */
export const repoSyncCanSave = (card) => card?.mode === 'status' && Boolean(card.instanceId) && Boolean(card.view?.on || card.synced) && card.canSave !== false

/** The call to action for a pull request (or its merged line): a link to GitHub while it waits. */
export function PullRequestLine({ pullRequest, name = null }) {
  const call = pullRequestCall(pullRequest)
  if (!call) return null
  if (call.kind === 'merged') return (
    <Typography variant="body2" data-repo-sync-pr-merged={call.number} sx={{
      color: "success.main"
    }}>{call.text}</Typography>
  );
  return (
    <Box sx={{ display: 'grid', gap: 0.25 }}>
      {name && <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>{name}</Typography>}
      <Link href={call.url} target="_blank" rel="noopener noreferrer" variant="body2" underline="always" data-repo-sync-pr-waiting={call.number} data-card-link=""
        sx={{ fontWeight: 700, color: 'warning.dark' }} aria-label={`${call.text.replace(' ↗', '')} (opens GitHub in a new tab)`}>{call.text}</Link>
    </Box>
  );
}

export default function RepoSyncCard({ card, busy, onPress }) {
  const sync = card.repoSync || {}
  const [repo, setRepo] = useState(sync.repo || '')
  const [folder, setFolder] = useState(sync.folder || '')
  const [mode, setMode] = useState(sync.mode || 'pull_request')
  const [branch, setBranch] = useState(mode === 'pull_request' ? '' : (sync.branch || ''))
  const [confirmed, setConfirmed] = useState(false)
  const title = card.mode === 'waiting' ? 'Waiting for you on GitHub' : card.mode === 'off' ? 'Stop syncing to GitHub' : card.mode === 'status' ? 'Sync to GitHub' : 'Keep these slates in a GitHub repo'
  const values = () => ({ repo: repo.trim(), folder: folder.trim() || null, mode, branch: mode === 'pull_request' ? null : (branch.trim() || null),
    ...(card.confirm?.kind === 'public' && { confirmPublic: confirmed }), ...(card.confirm?.kind === 'default_branch' && { confirmDefaultBranch: confirmed }) })
  return (
    <Box data-chat-card="repo-sync" data-repo-sync-mode={card.mode} sx={frame}>
      <Typography variant="body2" sx={{ fontWeight: 700 }}>{title}{card.name ? `: ${card.name}` : ''}</Typography>
      {!card.instanceId && (card.recipes || []).length > 0 && <Box sx={row} data-repo-sync-pick="">
        {card.recipes.map((r) => <Button key={r.instanceId} size="small" variant="outlined" disabled={busy} onClick={() => onPress('pick', { instanceId: r.instanceId })} data-card-press="pick">{r.name}</Button>)}
      </Box>}
      {card.instanceId && card.mode === 'status' && repoSyncCardLines(card).map((line) => <Typography key={line} variant="body2" data-repo-sync-line="">{line}</Typography>)}
      {card.mode === 'waiting' && (card.waiting || []).map((w) => <PullRequestLine key={w.pullRequest.url} pullRequest={w.pullRequest} name={w.name} />)}
      {card.instanceId && card.mode === 'status' && pullRequestCall(card.view?.pullRequest) && <PullRequestLine pullRequest={card.view.pullRequest} />}
      {card.instanceId && card.mode === 'status' && !pullRequestCall(card.view?.pullRequest) && card.view?.last?.pr?.url && <Box sx={row}><Button size="small" href={card.view.last.pr.url} target="_blank" rel="noopener" data-card-link="">Open pull request #{card.view.last.pr.number}</Button></Box>}
      {card.instanceId && card.mode === 'form' && <>
        <TextField size="small" label="Repository" placeholder="acme/web" value={repo} onChange={(e) => setRepo(e.target.value)} slotProps={{
          htmlInput: { maxLength: 140, 'data-repo-sync-repo': '' }
        }} />
        <TextField size="small" label="Folder" placeholder="docs/roadmap/" value={folder} onChange={(e) => setFolder(e.target.value)} helperText="Slatebox writes only in this folder." slotProps={{
          htmlInput: { maxLength: 200, 'data-repo-sync-folder': '' }
        }} />
        <TextField select size="small" label="How it writes" value={mode} onChange={(e) => setMode(e.target.value)} slotProps={{
          htmlInput: { 'data-repo-sync-how': '' }
        }}>
          {Object.entries(REPO_SYNC_MODE_WORDS).map(([id, words]) => <MenuItem key={id} value={id}>{words}</MenuItem>)}
        </TextField>
        {mode === 'branch' && <TextField size="small" label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)} slotProps={{
          htmlInput: { maxLength: 120 }
        }} />}
        {mode === 'default_branch' && <Typography variant="body2" data-repo-sync-default-warning="" sx={{
          color: "warning.main"
        }}>Changes go straight to the default branch with no review. Anyone watching it sees each update.</Typography>}
        {card.check?.fix?.words && <Typography variant="body2" data-repo-sync-fix={card.check.fix.code} sx={{
          color: "warning.main"
        }}>{card.check.fix.words}{card.check.fix.url ? ' ' : ''}{card.check.fix.url && <a href={card.check.fix.url} target="_blank" rel="noopener">Fix it on GitHub</a>}</Typography>}
        {card.check?.sharesWith?.length > 0 && <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>Shares its pull request with {card.check.sharesWith.map((s) => s.name).join(', ')}.</Typography>}
        {card.confirm && <FormControlLabel data-repo-sync-confirm={card.confirm.kind} control={<Checkbox size="small" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />}
          label={<Typography variant="body2">{card.confirm.kind === 'public' ? `I understand anyone can read these slates in ${repo}` : 'Commit straight to the default branch'}</Typography>} />}
      </>}
      {(card.problems || []).map((p) => <Typography key={p} variant="body2" sx={{
        color: "warning.main"
      }}>{p}</Typography>)}
      {card.error?.words && <Typography variant="body2" data-repo-sync-error={card.error.code} sx={{
        color: "warning.main"
      }}>{card.error.words}{card.error.url ? ' ' : ''}{card.error.url && <a href={card.error.url} target="_blank" rel="noopener">Open GitHub</a>}</Typography>}
      {card.instanceId && <Box sx={row}>
        {card.mode === 'form' && <Button size="small" variant="contained" disableElevation disabled={busy || !repo.trim() || (Boolean(card.confirm) && !confirmed)} onClick={() => onPress('turnOn', values())} data-card-press="turnOn">Turn on sync</Button>}
        {card.mode === 'form' && <Button size="small" disabled={busy || !repo.trim()} onClick={() => onPress('check', values())} data-card-press="check">Check access</Button>}
        {card.mode === 'off' && <Button size="small" variant="contained" disableElevation disabled={busy} onClick={() => onPress('turnOff')} data-card-press="turnOff">Stop syncing</Button>}
        {repoSyncCanSave(card) && <Button size="small" variant="outlined" disabled={busy} onClick={() => onPress('saveNow')} data-card-press="saveNow">Save to repo now</Button>}
        {card.mode !== 'status' && <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>}
      </Box>}
      {card.mode === 'off' && <Typography variant="caption" sx={{
        color: "text.secondary"
      }}>The files already in the repository stay.</Typography>}
    </Box>
  );
}
