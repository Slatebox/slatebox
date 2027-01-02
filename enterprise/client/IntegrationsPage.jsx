// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Integrations page (/integrations, the integrations.page slot): every outside agent, account and
// tool a person connected once (owner, 2026-11-24), organized so the whole picture fits on one screen
// (owner, 2026-12-02: "could these be tabs? or something? hard to have a higher order view here").
// - The overview strip, on every tab: how many are connected, what needs attention (each chip runs its
//   fix inside the click: Connect again, Sign in again, Review tools, Resume), how many recipes run
//   for the person and how many agents they have.
// - Tabs: Connected, Agents, Recipes (where recipes are on), Compliance (where signed-off versions
//   can be sent), Browse all (search with "/", ?q=). With no ?tab= the page opens on the tab this
//   person picked last, else Connected once something is connected, else Browse all (owner,
//   2026-12-02: Ctrl-F "Gamma" on /integrations as opened must find it). Connected always lists
//   "More to connect" under its tiles (Browse all's tiles and search), and Agents lists the gallery's
//   agents not connected yet, so every agent's name is on whichever tab the page opens on.
// - One tile per vendor (enterprise/common/integrations-overview.mjs): a vendor's connection for
//   recipes and its agent are one tile (Linear, GitHub, Slack, Google). A tile opens its side sheet
//   (IntegrationSheet) with everything the page always offered for it: the Google, Linear, Vanta and
//   compliance tool sections, the agent's controls (IntegrationRow: joins slates, act without asking,
//   Review tools, let it make changes, Sign in again, Suggest for the library, Disconnect) and the
//   recipes it powers. "Connect an agent" is the invite walkthrough without a slate.
// Integrations are free for everyone, on Slatebox Cloud and on every self-hosted install (owner,
// 2026-11-26); the page names no plan, and a self-hosted install shows no cost line.
// The address: ?tab=, ?open=<tile or integration id> (Back closes the sheet), ?q=, and the older
// #integration-<id>, #google, #linear, #vanta, #agents, #recipes, #compliance. ?connect=<card id> (a
// gallery card with an MCP address: /integrations/zoom/installed's "Choose what Zoom may read") opens
// the walkthrough on that card's next step: consent where its sign-in is done.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link, useLocation, useNavigate, useSearchParams } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import Switch from '@mui/material/Switch'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import AddIcon from '@mui/icons-material/Add'
import SearchIcon from '@mui/icons-material/Search'
import Hexagon from '/imports/ui/components/AgentMark.jsx'
import VendorLogo from '/imports/ui/components/VendorLogo.jsx'
import IntegrationLogo from './IntegrationLogo'
import { agentColor } from '/imports/ui/components/agentPresenceAtoms.mjs'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { isCloudEdition } from '/imports/api/common/edition.mjs'
import useServerAdmin from '/imports/ui/common/useServerAdmin'
import { useSocialProviders } from '/imports/ui/social/SocialSignIn.jsx'
import InviteWalkthrough, { fallbackGallery } from './InviteWalkthrough'
import { changesOffer, moneyOffLine, reviewHeadline, stillAsks, toolSummary } from '../common/integration-words.mjs'
import { GALLERY, NATIVE_CARDS, settingsLinkOf } from '../common/gallery.mjs'
import { nativeConnectAddress } from '../common/connect-targets.mjs'
import {
  GOOGLE_SIBLINGS, NOT_SET_UP_HERE, buildTiles, defaultTab, findTile, hrefFor, moreTiles, ownerTab, parseLocation, rememberedTab, tabMemoryKey,
  tabOr, tabTiles, visibleTabs,
} from '../common/integrations-overview.mjs'
import GoogleIntegration, { googleStatus } from './GoogleIntegration'
import LinearIntegration, { useLinearStatus } from './LinearIntegration'
import CanvaIntegration, { useCanvaStatus } from './CanvaIntegration'
import ConnectedRecipes from './recipes/ConnectedRecipes'
import { refreshCatalog, useCatalog } from './recipes/availability'
import recipesApi from './recipes/recipesApi'
import { recipeErrorWords } from './recipes/recipesModel.mjs'
import VantaIntegration, { useVanta } from './VantaIntegration'
import ComplianceTool, { useComplianceTools } from './ComplianceTools'
import { connectSlack } from './slack'
import { connectLinear } from './linear'
import { connectCanva } from './canva'
import { connectVanta } from './vanta'
import { connectGoogle, preloadGoogle } from './google'
import SuggestIntegration from './SuggestIntegration'
import { SheetContext } from './sheet'
import { placesApi } from './places/places-api'
import { IntegrationPlaces } from './places/CustomPlaces'
import { resumeTokenOf, slateResumeHref } from './places/place-model.mjs'
import IntegrationSheet, { SheetSection } from './IntegrationSheet'
import { IntegrationTile, OverviewStrip, TileGrid, TileSkeletons } from './IntegrationsOverview'
import { AppPageHeader } from '/imports/ui/common/AppPage.jsx'

export const INTEGRATION_STATUS = {
  active: 'Connected',
  paused: 'Tools changed: review them',
  needs_sign_in: 'Needs sign-in',
}
export const RULE_WORDS = { ask: 'When I invite it', my_slates: 'On every slate I own' }

// Every refusal, and every failure of the server, carries its own words in reason (each integration
// action names what did not happen); only a call that never reached it falls back to this.
const errorText = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

// What the page says once an integration is disconnected (its row is gone by then).
export const disconnectedText = (name, answer) =>
  [`${answer?.name || name} is disconnected.`, answer?.removedFrom ? `It left ${answer.removedFrom === 1 ? 'the slate it was on' : `the ${answer.removedFrom} slates it was on`}.` : '', answer?.say || '', answer?.note || '']
    .filter(Boolean).join(' ')

const card = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 1.75, sm: 2 },
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})

// The page's tabs, styled like the Connect an integration walkthrough's.
const tabsSx = (t) => ({
  minHeight: 44,
  '& .MuiTab-root': { minHeight: 44, textTransform: 'none', fontSize: 15, fontWeight: 700, color: '#4a5d52' },
  '& .MuiTab-root.Mui-selected': { color: '#254b3b' },
  '& .MuiTabs-indicator': { height: 3, borderRadius: 3, bgcolor: '#3f7d58' },
  '& .MuiTab-root.Mui-focusVisible': { outline: '2px solid #254b3b', outlineOffset: -2 },
  ...t.applyStyles('dark', { '& .MuiTab-root': { color: '#b9cdb6' }, '& .MuiTab-root.Mui-selected': { color: '#e6f0e1' }, '& .MuiTabs-indicator': { bgcolor: '#a5c99a' }, '& .MuiTab-root.Mui-focusVisible': { outline: '2px solid #f2ce8b' } }),
})

// A tile's mark: the vendor's logo, its initials, or the agent hexagon for a pasted address.
function TileLogo({ tile, size = 34 }) {
  if (tile.logoVendor) return <VendorLogo vendor={tile.logoVendor} size={size} mark={Math.round(size * 0.6)} radius="10px" decorative />
  const integration = tile.logoCard
  return <IntegrationLogo card={integration} size={size} mark={Math.round(size * 0.6)} radius="10px" decorative fallback={<Hexagon color={agentColor(integration?.colorIndex ?? 1)} size={Math.round(size * 0.76)} style={{ flexShrink: 0 }} />} />
}

// How a gallery card signs in, in a line.
const signInLine = (card, name) => {
  if (card.signIn === 'key') return card.keyHint || `Signs in with a key you make in ${name}.`
  if (card.signIn) return `Signs in with your ${name} account. No new sign-in on each slate.`
  return 'No sign-in needed.'
}

/** Review an integration's tools as its server lists them now, and consent again (resumes every slate). */
function ReviewDialog({ integration, onClose, onDone, onUpgrade }) {
  const [review, setReview] = useState(null)
  const [allowed, setAllowed] = useState({})
  const [error, setError] = useState('')
  // The refusing server's settings page, when it named one on its own domain (settingsLinkOf).
  const [errorLink, setErrorLink] = useState(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    let live = true
    Meteor.callAsync('integrations.review', { integrationId: integration.integrationId }).then((answer) => {
      if (!live) return
      setReview({ ...answer, moneyOff: integration.moneyOff })
      setAllowed(Object.fromEntries((answer.tools || []).map((tool) => [tool.name, tool.policy === 'allow'])))
    }).catch((e) => {
      if (!live) return
      setError(errorText(e))
      setErrorLink(settingsLinkOf(e))
    })
    return () => { live = false }
  }, [integration.integrationId])
  const lookups = (review?.tools || []).filter((tool) => tool.group === 'lookup')
  const changes = (review?.tools || []).filter((tool) => tool.group === 'change')
  // Changes its server offers that are off, not destructive and not able to spend money: one click ticks them (Save keeps it).
  const offChanges = changes.filter((tool) => !tool.destructive && !tool.money && !allowed[tool.name])
  const offer = changesOffer(integration)
  const toolRow = (tool) => (
    <FormControlLabel key={tool.name} data-review-tool={tool.name}
      control={<Checkbox checked={Boolean(allowed[tool.name])} onChange={(e) => setAllowed({ ...allowed, [tool.name]: e.target.checked })} />}
      label={<span><b>{tool.title || tool.name}</b>{tool.changed ? ' (changed)' : tool.added ? ' (new)' : ''}{tool.money ? ' · can spend or move money: each use waits for you alone' : tool.destructive ? ' · deletes, closes or merges: each one still waits for your approval' : ''}<br /><Typography component="span" variant="caption" color="text.secondary">{tool.description || '(no description)'}</Typography></span>} />
  )
  const save = async () => {
    setSaving(true)
    setError('')
    setErrorLink(null)
    try {
      await Meteor.callAsync('integrations.connect', { address: review.address, name: integration.name, tools: review.tools.map(({ name, hash }) => ({ name, hash, policy: allowed[name] ? 'allow' : 'off' })) })
      onDone()
    } catch (e) {
      setError(errorText(e))
      setSaving(false)
    }
  }
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="review-title" data-integration-review={integration.name}>
      <DialogTitle id="review-title">Review {integration.name}&apos;s tools</DialogTitle>
      <DialogContent>
        {!review && !error && <LinearProgress aria-label="Asking its server" />}
        {review?.needsSignIn && <Typography variant="body2">{integration.name} needs you to sign in again first.</Typography>}
        {review && !review.needsSignIn && (
          <Box sx={{ display: 'grid', gap: 0.5 }}>
            <Typography variant="body2" sx={{ mb: 1 }}>
              {reviewHeadline(review)}
            </Typography>
            {lookups.length > 0 && <Typography variant="overline" sx={{ lineHeight: 1.6 }}>Look things up</Typography>}
            {lookups.map(toolRow)}
            {changes.length > 0 && <Typography variant="overline" sx={{ mt: 1, lineHeight: 1.6 }}>Change things outside Slatebox (each waits on a card you approve)</Typography>}
            {offChanges.length > 0 && (
              <Box><Button size="small" variant="outlined" data-review-allow-changes="" onClick={() => setAllowed({ ...allowed, ...Object.fromEntries(offChanges.map((tool) => [tool.name, true])) })}>
                Let {integration.name} make changes too (you approve each one)
              </Button></Box>
            )}
            {changes.map(toolRow)}
            {offer?.kind === 'address' && (
              <Box sx={{ mt: 1 }} data-review-upgrade="">
                <Typography variant="body2">{integration.name} is connected at its read-only address, so it can only look things up.</Typography>
                <Button size="small" variant="outlined" sx={{ mt: 0.5 }} data-review-upgrade-go="" onClick={() => onUpgrade(integration)}>Let {integration.name} make changes too (you approve each one)</Button>
              </Box>
            )}
            <Typography variant="caption" color="text.secondary">Saving resumes {integration.name} on every slate it is on. A tool you turned off on one slate stays off there.</Typography>
          </Box>
        )}
        {error && (
          <Typography role="alert" color="error" variant="body2" sx={{ mt: 1 }}>
            {error}
            {errorLink && <> <a href={errorLink} target="_blank" rel="noopener noreferrer" data-review-problem-settings="">Open settings</a></>}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" data-review-save="" disabled={!review || review.needsSignIn || saving || !(review.tools || []).some((tool) => allowed[tool.name])} onClick={save}>Save</Button>
      </DialogActions>
    </Dialog>
  )
}

/** An agent's controls in its side sheet (On slates): every control the page always had for it. */
function IntegrationRow({ integration, onChanged, onDisconnected, onReview, onSignIn, onUpgrade, onSuggest }) {
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('')
  const [allowing, setAllowing] = useState(false)
  const offer = changesOffer(integration)
  // One click, the person's own: turns on the changes its server offers (never destructive ones).
  const allowChanges = () => {
    if (offer?.kind === 'address') return onUpgrade(integration)
    setAllowing(true)
    return Meteor.callAsync('integrations.allowChanges', { integrationId: integration.integrationId })
      .then((answer) => { setNote(`${integration.name} can make changes now. Each one waits on a card you approve.`); onChanged(answer) })
      .catch((e) => (e?.error === 'tools_changed' ? (setNote(errorText(e)), onReview(integration)) : setNote(errorText(e))))
      .finally(() => setAllowing(false))
  }
  const setRule = (rule) => Meteor.callAsync('integrations.setRule', { integrationId: integration.integrationId, rule }).then(onChanged).catch((e) => setNote(errorText(e)))
  const writes = integration.tools.filter((tool) => tool.group === 'change' && tool.policy === 'allow')
  const setActing = (actWithoutAsking) => Meteor.callAsync('integrations.setActing', { integrationId: integration.integrationId, actWithoutAsking }).then(onChanged).catch((e) => setNote(errorText(e)))
  const disconnect = () => Meteor.callAsync('integrations.disconnect', { integrationId: integration.integrationId })
    .then((answer) => { setNote(''); onDisconnected(disconnectedText(integration.name, answer)) }).catch((e) => setNote(errorText(e)))
  return (
    <Box data-integration-row={integration.name} data-integration-status={integration.status}>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
            {integration.kind === 'google' ? 'Google' : integration.kind === 'slack' ? `Slack${integration.workspace ? ` · ${integration.workspace}` : ''}` : integration.galleryId ? 'Agent from the gallery' : 'Agent (MCP address)'} · {integration.host} · Personal
          </Typography>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mt: 0.75 }}>
            <Chip size="small" label={INTEGRATION_STATUS[integration.status] || integration.status} color={integration.status === 'active' ? 'success' : 'warning'} variant="outlined" />
            {integration.kind === 'slack' && <Chip size="small" variant="outlined" label="Every change waits for your approval" data-integration-always-asks="" />}
            {integration.signedIn && <Chip size="small" variant="outlined" label={integration.auth?.kind === 'key' ? 'Signed in with your key' : 'Signed in as you'} />}
          </Box>
          {moneyOffLine(integration) && <Typography variant="body2" sx={{ mt: 0.75 }} data-integration-money-off="">{moneyOffLine(integration)}</Typography>}
          {integration.statusNote && <Typography variant="body2" sx={{ mt: 0.75 }} data-integration-status-note="">{integration.statusNote}</Typography>}
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }} data-integration-tools="">
            {toolSummary(integration)}
            {offer?.kind === 'address' ? ' · Makes no changes at this address' : ''}
            {integration.kind === 'google' && integration.scopes?.length ? ` · Google access: ${integration.scopes.join(', ')}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div" data-integration-slates={integration.slateCount}>
            {integration.slateCount ? (
              <>On {integration.slateCount} {integration.slateCount === 1 ? 'slate' : 'slates'}: {integration.slates.map((slate, i) => (
                <React.Fragment key={slate.slateId}>{i ? ', ' : ''}<Link to={`/canvas/${slate.shareId}`}>{slate.name}</Link></React.Fragment>
              ))}</>
            ) : 'On no slate yet. Invite it from any slate\'s + Invite agent.'}
            {integration.lastUsedAt ? ` · Last asked ${new Date(integration.lastUsedAt).toLocaleDateString()}` : ''}
          </Typography>
        </Box>
        <TextField select size="small" label="Joins slates" value={integration.rule} onChange={(e) => setRule(e.target.value)} sx={{ minWidth: 210 }}
          inputProps={{ 'data-integration-rule': integration.name }}>
          {Object.entries(RULE_WORDS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </TextField>
      </Box>
      {integration.kind === 'mcp' && writes.length > 0 && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75, flexWrap: 'wrap' }} data-integration-acting={integration.name}>
          <FormControlLabel sx={{ m: 0 }} control={<Switch size="small" checked={Boolean(integration.actWithoutAsking)} onChange={(e) => setActing(e.target.checked)} inputProps={{ 'data-integration-acting-switch': '' }} />}
            label={<Typography variant="body2">Act without asking</Typography>} />
          <Typography variant="caption" color="text.secondary">
            {integration.actWithoutAsking
              ? `Its changes outside Slatebox are made at once on its slates (a slate can turn this off). ${stillAsks({ start: true })} still waits for you.`
              : 'Each change outside Slatebox waits on a card you approve on the slate.'}
          </Typography>
        </Box>
      )}
      {integration.rule === 'my_slates' && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }} data-integration-rule-note="">
          It shows on those slates to everyone who can open them. Slates anyone with the link can view get it only when you invite it.
        </Typography>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
      {/* An agent added by its address: where its tools may show in Slatebox, kept or not by this person. */}
      {integration.kind === 'mcp' && !integration.galleryId && integration.status === 'active' && <IntegrationPlaces integrationId={integration.integrationId} />}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.25 }}>
        {integration.kind === 'mcp' && <Button size="small" variant={integration.status === 'paused' ? 'contained' : 'outlined'} data-integration-review-open="" onClick={() => onReview(integration)}>Review tools</Button>}
        {offer && integration.status === 'active' && (
          <Button size="small" variant="contained" data-integration-allow-changes={offer.kind} disabled={allowing} onClick={allowChanges}>
            {allowing ? 'Turning on…' : `Let ${integration.name} make changes too (you approve each one)`}
          </Button>
        )}
        {integration.status === 'needs_sign_in' && <Button size="small" variant="contained" data-integration-sign-in="" onClick={() => onSignIn(integration)}>Sign in again</Button>}
        {integration.kind === 'mcp' && !integration.galleryId && integration.status === 'active' && (
          <Button size="small" variant="outlined" data-integration-suggest="" onClick={() => onSuggest(integration)}>Suggest for the library</Button>
        )}
        {!confirming && <Button size="small" color="error" data-integration-disconnect="" onClick={() => setConfirming(true)}>Disconnect</Button>}
      </Box>
      {confirming && (
        <Box role="alertdialog" aria-label={`Disconnect ${integration.name}?`} sx={{ mt: 1 }} data-integration-disconnect-confirm="">
          <Typography variant="body2">
            Disconnect {integration.name}? It leaves {integration.slateCount ? `the ${integration.slateCount} ${integration.slateCount === 1 ? 'slate' : 'slates'} it is on` : 'Slatebox'}, its waiting suggestions are discarded, and its sign-in is revoked. Notes people kept stay.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
            <Button size="small" variant="contained" color="error" data-integration-disconnect-yes="" onClick={() => { setConfirming(false); disconnect() }}>Disconnect</Button>
            <Button size="small" onClick={() => setConfirming(false)}>Cancel</Button>
          </Box>
        </Box>
      )}
    </Box>
  )
}

// The last tab this person picked, kept in this browser (one key per person; storage may be off).
const readTab = () => {
  try {
    const key = tabMemoryKey(Meteor.userId())
    return key ? rememberedTab(window.localStorage.getItem(key)) : null
  } catch {
    return null
  }
}
const keepTab = (tab) => {
  try {
    const key = tabMemoryKey(Meteor.userId())
    if (key && rememberedTab(tab)) window.localStorage.setItem(key, tab)
  } catch { /* storage off: the page still opens on its default */ }
}

// One column, as wide as the page and never wider: a grid's own column grows to its longest line that does not wrap (a
// tile's name, the tabs), which made the page 614 px wide on a 390 px phone.
const column = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }

export default function IntegrationsPage() {
  const [state, setState] = useState({ integrations: null })
  const [google, setGoogle] = useState(null)
  const [googleReady, setGoogleReady] = useState(false)
  const [mine, setMine] = useState(null)
  const [gallery, setGallery] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [reconnect, setReconnect] = useState(null)
  const [reviewing, setReviewing] = useState(null)
  const [upgrade, setUpgrade] = useState(null)
  const [suggesting, setSuggesting] = useState(null)
  const [query, setQuery] = useSearchParams()
  const [start, setStart] = useState(null)
  const [remembered, setRemembered] = useState(readTab)
  const linear = useLinearStatus()
  const canva = useCanvaStatus()
  const vanta = useVanta()
  const compliance = useComplianceTools()
  const catalog = useCatalog()
  const admin = useServerAdmin()
  const location = useLocation()
  const navigate = useNavigate()
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  const search = useRef(null)
  const pushed = useRef(false)
  const live = useRef(true)
  useEffect(() => () => { live.current = false }, [])

  const refresh = () => Meteor.callAsync('integrations.list', {}).then((answer) => {
    if (live.current) setState({ integrations: answer.integrations || [] })
  }).catch((e) => {
    if (!live.current) return
    setError(errorText(e))
    setState((was) => ({ integrations: was.integrations || [] }))
  })
  const loadGoogle = (fresh) => googleStatus({ fresh }).then((answer) => live.current && setGoogle(answer))
  const loadGallery = () => Meteor.callAsync('connectors.gallery', {}).then((answer) => {
    if (live.current) setGallery(Array.isArray(answer?.cards) ? { cards: answer.cards, notSetUp: Array.isArray(answer.notSetUp) ? answer.notSetUp : [] } : fallbackGallery())
  }).catch(() => live.current && setGallery(fallbackGallery()))
  const loadMine = () => recipesApi.mine().then((answer) => live.current && setMine(answer), () => live.current && setMine(null))
  // After any change anywhere on the page (a sheet's section, a fix, a disconnect): every status again.
  const refreshAll = () => {
    refresh()
    loadGoogle(true)
    linear.refresh()
    canva.refresh()
    vanta.refresh()
    compliance.refresh()
    loadGallery()
    if (catalog.state === 'on') { refreshCatalog(); loadMine() }
  }
  useEffect(() => { refresh(); loadGoogle(false).finally(() => live.current && setGoogleReady(true)); loadGallery() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (catalog.state === 'on') loadMine() }, [catalog.state]) // eslint-disable-line react-hooks/exhaustive-deps
  // Google's window must open inside the click: its script is loaded ahead.
  useEffect(() => { if (google?.enabled && google?.configured) preloadGoogle().catch(() => {}) }, [google?.enabled, google?.configured])

  // ?connect=<card id>: the walkthrough, opened on that card (once; the address keeps only the Agents tab)
  useEffect(() => {
    const wanted = GALLERY.find((item) => item.id === query.get('connect') && /^https:\/\//.test(item.url || ''))
    // A built-in integration (Canva, Google Drive, Slack, Vanta: Ask Slatebox's connect link): its own tile, or its search.
    const native = !wanted && query.get('connect') ? nativeConnectAddress(query.get('connect'), NATIVE_CARDS.find((card) => card.id === query.get('connect'))?.name) : null
    if (native) {
      navigate(hrefFor(native.open ? { open: native.open } : { tab: native.tab, q: native.q }), { replace: true })
      return
    }
    if (!wanted) return
    setStart({ address: wanted.url })
    setConnecting(true)
    setQuery({ tab: 'agents' }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selfHost = !isCloudEdition(Meteor.settings)
  // Education's sign-in tiles: only the providers set up here (none under SSO only)
  const signInServices = useSocialProviders().map((p) => p.service).join(',')
  // Google Classroom's tile: only where it is set up here and offered to this person (server/classroom)
  const [classroomOn, setClassroomOn] = useState(false)
  useEffect(() => {
    Meteor.callAsync('classroom.status', {}).then((answer) => live.current && setClassroomOn(answer?.available === true), () => {})
  }, [])
  const model = useMemo(() => buildTiles({
    integrations: state.integrations || [], google, linear: linear.status, canva: canva.status, vanta: vanta.status, compliance: compliance.state,
    catalog, mine, gallery, education: { signIn: signInServices ? signInServices.split(',') : [], classroom: classroomOn }, selfHost, isAdmin: admin === true,
  }), [state.integrations, google, linear.status, canva.status, vanta.status, compliance.state, catalog, mine, gallery, signInServices, classroomOn, selfHost, admin])
  const loading = state.integrations === null || gallery === null
  const complianceOn = Boolean((compliance.state?.enabled && compliance.state.ready && compliance.state.destinations?.length) || (vanta.status?.enabled && vanta.status.configured && vanta.status.sendable))
  const tabs = visibleTabs({ recipesOn: catalog.state === 'on', complianceOn })

  // The address says the tab, the open sheet and the search; with no tab, the page picks
  // (defaultTab: the last one picked, else Connected once something is, else Browse all).
  const asked = parseLocation({ search: location.search, hash: location.hash })
  const sheetTile = asked.open && !loading ? findTile(model.tiles, asked.open) : null
  // A Connect row's way back (Agent places): opened from a slate's menu with ?resume=, once this agent is
  // connected the page hands the token back and returns to that slate, straight into the entry's card.
  // A token that expired or was used says so here; the person stays on Integrations.
  const backToken = resumeTokenOf(location.search)
  const [backProblem, setBackProblem] = useState('')
  const goingBack = useRef(false)
  useEffect(() => {
    if (!backToken || goingBack.current || sheetTile?.status !== 'connected') return
    goingBack.current = true
    placesApi.resumeTake(backToken)
      .then((back) => window.location.assign(slateResumeHref(back)))
      .catch((e) => setBackProblem(e?.reason || e?.message || 'That way back to your slate has expired. Open the slate again.'))
  }, [backToken, sheetTile?.status]) // eslint-disable-line react-hooks/exhaustive-deps
  // Until the page knows everything that counts as connected (agents, Google, Linear, GitHub through
  // recipes, compliance tools) and which tabs show, no tab is picked for it: no flash of one tab
  // before another. Once picked, the opening tab holds while the person stays (connecting a first
  // agent from Browse all does not move them to Connected).
  // (a status that never answers holds it at most a few seconds)
  const [waited, setWaited] = useState(false)
  useEffect(() => { const timer = setTimeout(() => setWaited(true), 4000); return () => clearTimeout(timer) }, [])
  const settling = loading || (!waited && (!googleReady || !linear.ready || !canva.ready || !vanta.ready || !compliance.ready || catalog.state === 'loading'))
  const [opened, setOpened] = useState(null)
  const fallback = opened || defaultTab({ connected: model.counts.connected, remembered, visible: tabs })
  useEffect(() => { if (!settling && !opened) setOpened(fallback) }, [settling]) // eslint-disable-line react-hooks/exhaustive-deps
  const tab = tabOr(asked.tab || (sheetTile ? ownerTab(sheetTile) : fallback), tabs, fallback)
  const choosing = !asked.tab && !sheetTile && settling
  const waiting = loading || choosing
  // The older #fragments become their ?open= / ?tab= address.
  useEffect(() => {
    if (location.hash) navigate(hrefFor({ tab: asked.tab, open: asked.open }), { replace: true })
  }, [location.hash]) // eslint-disable-line react-hooks/exhaustive-deps
  // A sheet that closes (its own close, Esc, Back): every status again.
  const wasOpen = useRef(null)
  useEffect(() => {
    if (wasOpen.current && !asked.open) refreshAll()
    wasOpen.current = asked.open
  }, [asked.open]) // eslint-disable-line react-hooks/exhaustive-deps

  // A tab the person picks is the one the page opens on next time.
  const goTab = (next) => {
    keepTab(next)
    setRemembered(rememberedTab(next))
    return navigate(hrefFor({ tab: next, q: next === 'browse' ? asked.q : '' }), { replace: true })
  }
  const openSheet = (tile) => {
    if (tile.action) return act(tile)
    if (tile.link) return goTab(tile.link.tab)
    pushed.current = true
    return navigate(hrefFor({ tab, open: tile.id, q: asked.q }))
  }
  const closeSheet = () => {
    if (pushed.current) {
      pushed.current = false
      navigate(-1)
    } else navigate(hrefFor({ tab, q: asked.q }), { replace: true })
  }
  // Browse all's search, and the same search over Connected's "More to connect"
  // The box keeps the words as typed; the address follows a moment later (and without a space at the end), so it is
  // never read back into the box while someone types. Anything else that changes the address (a tab, Back, a link) is.
  const [words, setWords] = useState(asked.q)
  useEffect(() => {
    if (!location.state?.typed) setWords(asked.q)
  }, [location.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const setSearch = (q) => {
    setWords(q)
    navigate(hrefFor({ tab: tab === 'connected' ? 'connected' : 'browse', q }), { replace: true, state: { typed: true } })
  }
  // "/" anywhere on the page (not while typing): the search box (Browse all's, or Connected's "More to
  // connect"), focused.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) return
      e.preventDefault()
      wantSearch.current = true
      if (tab !== 'browse' && tab !== 'connected') goTab('browse')
      else search.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  // once Browse all (and its search box) is drawn
  const wantSearch = useRef(false)
  useEffect(() => {
    if (!wantSearch.current || !search.current) return
    wantSearch.current = false
    search.current.focus()
  })

  const connect = (from = null) => { setStart(from); setConnecting(true) }
  const said = (outcome, name) => {
    if (!live.current) return
    if (outcome && outcome.ok === false) setNotice(outcome.message || `${name} didn't finish connecting. Try again.`)
    refreshAll()
  }
  const failed = (e) => live.current && setError(errorText(e))
  // Slack signs in again in one click, inside it (its window opens at once), with no walkthrough.
  const signInAgain = (row) => {
    if (row.galleryId !== 'slack') return setReconnect({ address: row.address, name: row.name })
    setNotice('')
    return connectSlack().then((outcome) => {
      if (!live.current) return
      setNotice(outcome.ok ? 'Slack is connected again.' : outcome.message)
      refreshAll()
    }).catch(failed)
  }
  const mcp = (state.integrations || []).filter((row) => row.kind !== 'google')
  const rowOf = (integrationId) => (state.integrations || []).find((row) => row.integrationId === integrationId)
  // Its card in the gallery said ✓ Connected · Manage: close the gallery and open its sheet.
  const manage = (integrationId) => {
    setConnecting(false)
    pushed.current = true
    navigate(hrefFor({ tab, open: integrationId }))
  }
  const startUpgrade = (row) => { setReviewing(null); setUpgrade({ address: row.writesAt, replaces: row.integrationId, name: row.name }) }
  // A gallery card's agent: Slack in one click, an own-address card (n8n) on Custom, the rest by its address.
  const connectCard = (card) => {
    if (card.signIn === 'slack') return connectSlack().then((outcome) => said(outcome, 'Slack')).catch(failed)
    if (card.ownAddress) return connect({ ownCard: card })
    return connect({ address: card.url })
  }

  // A fix runs inside the click (each sign-in window opens at once).
  const runFix = (fix, tile) => {
    setError('')
    setNotice('')
    if (fix.kind === 'linear') return connectLinear({}).then((outcome) => said(outcome, 'Linear')).catch(failed)
    if (fix.kind === 'canva') return connectCanva().then((outcome) => said(outcome, 'Canva')).catch(failed)
    if (fix.kind === 'google') return connectGoogle(google?.clientId).then(() => said(null, 'Google')).catch(failed)
    if (fix.kind === 'vanta') return connectVanta({ region: vanta.status?.region || 'us' }).then((outcome) => said(outcome, 'Vanta')).catch(failed)
    if (fix.kind === 'signIn' && rowOf(fix.integrationId)) return signInAgain(rowOf(fix.integrationId))
    if (fix.kind === 'review' && rowOf(fix.integrationId)) return setReviewing(rowOf(fix.integrationId))
    if (fix.kind === 'resume') {
      return recipesApi.pauseMine({ paused: false }).then(() => { if (live.current) setNotice('Your recipes run again.'); refreshAll() }).catch((e) => live.current && setError(recipeErrorWords(e)))
    }
    return tile && openSheet(tile)
  }
  const act = (tile) => {
    const action = tile.primaryAction
    if (!action) return null
    if (action.fix) return runFix(action.fix, tile)
    if (action.kind === 'tab') return goTab(action.tab)
    // Education: the /schools page, or another tile's sheet (Google Drive, Docs and Slides)
    if (action.kind === 'href') return navigate(action.href)
    if (action.kind === 'tile') {
      const target = findTile(model.tiles, action.tile)
      return target ? openSheet(target) : null
    }
    if (action.kind === 'agent') return connectCard(action.card)
    if (action.kind === 'linear') return connectLinear({}).then((outcome) => said(outcome, 'Linear')).catch(failed)
    if (action.kind === 'canva') return connectCanva().then((outcome) => said(outcome, 'Canva')).catch(failed)
    if (action.kind === 'google') return connectGoogle(google?.clientId).then(() => said(null, 'Google')).catch(failed)
    return openSheet(tile)
  }

  const tileOf = (tile) => (
    <IntegrationTile key={tile.id} tile={tile} phone={phone} logo={<TileLogo tile={tile} size={phone ? 32 : 36} />} onOpen={openSheet} onAction={act} />
  )
  const shown = tabTiles(model.tiles, tab, { q: asked.q })
  const more = moreTiles(model.tiles, tab, { q: tab === 'connected' ? asked.q : '' })
  const connectedCount = model.counts.connected
  const searchBox = (
    <TextField size="small" type="search" placeholder="Search integrations" value={words} onChange={(e) => setSearch(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Escape' && words) { e.preventDefault(); e.stopPropagation(); setSearch('') } }}
      inputRef={search} sx={{ maxWidth: { sm: 420 } }}
      inputProps={{ 'aria-label': 'Search integrations', 'data-integrations-search': '', maxLength: 80, 'aria-keyshortcuts': '/' }}
      InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
  )
  const searchNone = asked.q
    ? <>Nothing called &ldquo;{asked.q}&rdquo; yet. Paste its MCP address under <Button size="small" onClick={() => connect({ custom: true })} data-integrations-search-custom="" sx={{ p: 0, minWidth: 0, verticalAlign: 'baseline', textTransform: 'none', fontSize: 'inherit' }}>Connect an agent › Custom</Button>.</>
    : 'You connected everything listed here.'
  // Tiles by category, as Browse all lists them (headings one level down under "More to connect").
  const groupsOf = (groups, heading = 'h2') => groups.map((group) => (
    <Box key={group.category} component="section" aria-labelledby={`integrations-category-${group.category}`} sx={{ ...column, gap: 1 }} data-integrations-category={group.category}>
      <Typography id={`integrations-category-${group.category}`} variant="subtitle1" component={heading} sx={{ fontWeight: 700 }}>{group.label}</Typography>
      <TileGrid phone={phone}>{group.tiles.map(tileOf)}</TileGrid>
    </Box>
  ))

  // The sheet: one vendor's sections, each only where it has that part.
  const part = (kind) => sheetTile?.parts.find((p) => p.kind === kind) || null
  const nativePart = part('native')
  const agentPart = part('agent')
  const recipesPart = part('recipes')
  const sheetContext = useMemo(() => ({ bare: true, onChanged: refreshAll }), [state.integrations, google, catalog.state]) // eslint-disable-line react-hooks/exhaustive-deps
  const siblings = sheetTile?.id === 'google' ? GOOGLE_SIBLINGS.map((id) => findTile(model.tiles, id)).filter(Boolean) : []

  return (
    <Box data-integrations-page="" sx={{ ...column, gap: 2 }}>
      <AppPageHeader sx={{ mb: 1 }} title="Integrations"
        subtitle="Connect an agent or your Google account once. Then invite it onto any slate, or let it join every slate you own, with no new sign-in."
        actions={phone
          ? <IconButton color="primary" aria-label="Connect an agent" data-integrations-connect="" onClick={() => connect()} sx={{ width: 44, height: 44, border: '1px solid', borderColor: 'divider' }}><AddIcon /></IconButton>
          : <Button variant="contained" data-integrations-connect="" onClick={() => connect()}>Connect an agent</Button>} />
      <OverviewStrip counts={model.counts} attention={model.attention} onFix={(item) => runFix(item.fix, item.tileId ? findTile(model.tiles, item.tileId) : null)} onMore={() => goTab('connected')} />
      {error && <Typography role="alert" color="error">{error}</Typography>}
      {notice && <Box sx={card} role="status" data-integrations-notice=""><Typography variant="body2">{notice}</Typography></Box>}
      {/* Tools turned off once because they can spend money: said here, in the open, until the person looks at them. */}
      {(state.integrations || []).filter(moneyOffLine).map((integration) => (
        <Box key={integration.integrationId} role="status" data-integrations-money-off={integration.name} sx={(t) => ({ ...card(t), display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' })}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 220 }}><b>{integration.name}</b>: {moneyOffLine(integration)}</Typography>
          <Button size="small" variant="outlined" data-integrations-money-review="" onClick={() => setReviewing(integration)}>Review tools</Button>
        </Box>
      ))}
      {backProblem && <Box sx={card} role="status" data-integrations-way-back=""><Typography variant="body2">{backProblem}</Typography></Box>}
      <Box sx={(t) => ({ borderBottom: '1px solid #e1e3d6', ...t.applyStyles('dark', { borderBottomColor: '#3a5244' }) })}>
        <Tabs value={choosing ? false : tab} onChange={(_event, next) => goTab(next)} aria-label="Integrations" variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={tabsSx}>
          {tabs.map((t) => (
            <Tab key={t.id} value={t.id} id={`integrations-tab-${t.id}`} aria-controls="integrations-panel" data-integrations-tab={t.id}
              label={t.id === 'connected' && !loading ? `Connected (${connectedCount})` : t.id === 'agents' && !loading ? `Agents (${model.counts.agents})` : t.label} />
          ))}
        </Tabs>
      </Box>
      {waiting && <LinearProgress aria-label="Loading your integrations" />}
      <Box role="tabpanel" id="integrations-panel" aria-labelledby={choosing ? undefined : `integrations-tab-${tab}`} data-integrations-panel={choosing ? '' : tab} sx={{ ...column, gap: 2 }}>
        {waiting && <TileSkeletons phone={phone} />}
        {!waiting && tab === 'connected' && (
          <>
            {shown.length ? <TileGrid phone={phone} data-integrations-connected-list="">{shown.map(tileOf)}</TileGrid> : (
              <Box sx={card} data-integrations-empty="connected">
                <Typography variant="body2">Nothing connected yet. Connect your Google account, Linear, or an agent once, then invite it onto any slate. Everything you can connect is below.</Typography>
              </Box>
            )}
            <Box component="section" aria-labelledby="integrations-more" sx={{ ...column, gap: 1.5, mt: 1 }} data-integrations-more="connected">
              <Typography id="integrations-more" variant="h6" component="h2" sx={{ fontWeight: 700, fontSize: 18 }}>More to connect</Typography>
              {searchBox}
              {!more.length && <Typography variant="body2" color="text.secondary" data-integrations-search-none="">{searchNone}</Typography>}
              {groupsOf(more, 'h3')}
            </Box>
          </>
        )}
        {!waiting && tab === 'agents' && (
          <>
            {!shown.length && (
              <Box sx={card}><Typography variant="body2" color="text.secondary">No agents connected yet. Connect one below, or paste any MCP server&apos;s address under Connect an agent › Custom.</Typography></Box>
            )}
            <TileGrid phone={phone} data-integrations-connected-list="">
              {shown.map(tileOf)}
              <Button variant="outlined" onClick={() => connect()} data-integrations-connect-tile="" startIcon={<AddIcon />}
                sx={{ minHeight: phone ? 64 : 88, borderRadius: '14px', borderStyle: 'dashed', textTransform: 'none', fontWeight: 700 }}>
                Connect an agent
              </Button>
            </TileGrid>
            {more.length > 0 && (
              <Box component="section" aria-labelledby="integrations-more" sx={{ ...column, gap: 1.5, mt: 1 }} data-integrations-more="agents">
                <Typography id="integrations-more" variant="h6" component="h2" sx={{ fontWeight: 700, fontSize: 18 }}>Agents to connect</Typography>
                {groupsOf(more, 'h3')}
              </Box>
            )}
          </>
        )}
        {!waiting && tab === 'recipes' && (
          <>
            <Typography variant="body2" data-integrations-recipes-line="">
              {model.counts.recipes === 1 ? '1 recipe runs for you.' : `${model.counts.recipes} recipes run for you.`} Each Set up connects what it needs as part of it.
            </Typography>
            {mine?.paused && (
              <Box role="status" data-integrations-recipes-paused="" sx={(t) => ({ ...card(t), display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', borderColor: '#f0cf85', bgcolor: '#fff4d6', ...t.applyStyles('dark', { bgcolor: 'rgba(242,206,139,0.14)', borderColor: 'rgba(242,206,139,0.4)' }) })}>
                <Typography variant="body2" sx={{ flex: 1, fontWeight: 650 }}>All your recipes are paused.</Typography>
                <Button size="small" variant="contained" color="warning" data-integrations-recipes-resume="" onClick={() => runFix({ kind: 'resume' })}>Resume</Button>
              </Box>
            )}
            <ConnectedRecipes />
            <Typography variant="caption" color="text.secondary">Running recipes live in their project.</Typography>
          </>
        )}
        {!waiting && tab === 'compliance' && (
          <>
            <Typography variant="body2">Send signed-off versions to the tools your auditors use.</Typography>
            {shown.length ? <TileGrid phone={phone}>{shown.map(tileOf)}</TileGrid> : (
              <Box sx={card}><Typography variant="body2" color="text.secondary">Send signed-off versions to Vanta, Drata, Sprinto and the rest. Connect the tools your auditors use.</Typography></Box>
            )}
          </>
        )}
        {!waiting && tab === 'browse' && (
          <>
            {searchBox}
            {!shown.length && <Typography variant="body2" color="text.secondary" data-integrations-search-none="">{searchNone}</Typography>}
            {groupsOf(shown)}
            <Typography variant="caption" color="text.secondary">Zapier, Make and other automation apps connect under Profile › Developer › Connected apps.</Typography>
          </>
        )}
      </Box>

      <IntegrationSheet tile={sheetTile} open={Boolean(sheetTile)} phone={phone} logo={sheetTile && <TileLogo tile={sheetTile} size={32} />} onClose={closeSheet}>
        {sheetTile && (
          <SheetContext.Provider value={sheetContext}>
            {sheetTile.id === 'google' && <GoogleIntegration integrations={state.integrations || []} onChanged={refreshAll} />}
            {sheetTile.id === 'linear' && nativePart && <LinearIntegration />}
            {sheetTile.id === 'canva' && nativePart && <CanvaIntegration />}
            {sheetTile.id === 'github' && nativePart && (
              <SheetSection title="For recipes" data-integration-sheet-github="">
                <Typography variant="body2">
                  {nativePart.state === 'connected'
                    ? 'Connected. Recipes read the repos you pick when you set one up, and keep diagrams of them up to date.'
                    : nativePart.state === 'unset' ? 'GitHub is not set up on this server yet.' : 'GitHub connects when you set up a recipe below: you pick the repos it may read.'}
                </Typography>
              </SheetSection>
            )}
            {sheetTile.id === 'vanta' && <VantaIntegration />}
            {sheetTile.destination && (
              <SheetSection title="For signed-off versions">
                <ComplianceTool id={sheetTile.destination} />
              </SheetSection>
            )}
            {agentPart?.row && (
              <SheetSection title="On slates">
                <IntegrationRow integration={agentPart.row} onChanged={refreshAll}
                  onDisconnected={(text) => { setNotice(text); closeSheet() }} onReview={setReviewing} onSignIn={signInAgain}
                  onUpgrade={startUpgrade} onSuggest={setSuggesting} />
              </SheetSection>
            )}
            {agentPart && !agentPart.row && agentPart.state === 'available' && (
              <SheetSection title="On slates" data-integration-sheet-agent-connect="">
                <Typography variant="body2">{agentPart.card.lands}</Typography>
                {agentPart.card.try && <Typography variant="body2" color="text.secondary">Try: &ldquo;{agentPart.card.try}&rdquo;</Typography>}
                <Typography variant="caption" color="text.secondary">{signInLine(agentPart.card, sheetTile.name)}</Typography>
                <Box><Button variant="contained" size="small" data-integration-connect-agent="" onClick={() => connectCard(agentPart.card)}>Connect to slates</Button></Box>
              </SheetSection>
            )}
            {sheetTile.parts.some((p) => p.state === 'unset' && !p.everyone) && (
              <SheetSection title={sheetTile.parts.every((p) => p.state === 'unset') ? '' : 'Not set up here'} data-integration-sheet-unset="">
                <Typography variant="body2">{NOT_SET_UP_HERE}.</Typography>
                <Box><Button size="small" variant="outlined" component={Link} to="/admin/ai?tab=integration-apps">Open Integration apps</Button></Box>
              </SheetSection>
            )}
            {recipesPart && recipesPart.vendor && (
              <SheetSection title="Recipes it powers">
                <ConnectedRecipes vendor={recipesPart.vendor} limit={5} />
              </SheetSection>
            )}
            {siblings.length > 0 && (
              <SheetSection title="Also from your Google account">
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {siblings.map((sibling) => (
                    <Chip key={sibling.id} label={sibling.name} clickable data-integration-sibling={sibling.id}
                      onClick={() => navigate(hrefFor({ tab, open: sibling.id }), { replace: true })} />
                  ))}
                </Box>
              </SheetSection>
            )}
            {['gmail', 'googlecalendar', 'googledocs', 'googlesheets', 'googlechat'].includes(sheetTile.id) && <Typography variant="caption" color="text.secondary">Uses your Google account.</Typography>}
            {!selfHost && sheetTile.cost && <Typography variant="caption" color="text.secondary" data-integration-sheet-cost="">{sheetTile.cost}</Typography>}
          </SheetContext.Provider>
        )}
      </IntegrationSheet>

      <InviteWalkthrough open={connecting || Boolean(reconnect) || Boolean(upgrade)} reconnect={reconnect} upgrade={upgrade} start={start} integrations={mcp} onManageIntegration={manage}
        onClose={() => { setConnecting(false); setReconnect(null); setUpgrade(null); setStart(null); refreshAll() }} onConnected={refreshAll} />
      {suggesting && <SuggestIntegration open integration={suggesting} onClose={() => setSuggesting(null)} />}
      {reviewing && <ReviewDialog integration={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); refreshAll() }} onUpgrade={startUpgrade} />}
    </Box>
  )
}
