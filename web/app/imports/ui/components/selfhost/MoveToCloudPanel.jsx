// The panel the header's Move to Cloud opens on a self-hosted install (owner, 2026-11-25), for this
// server's administrator: what the team gets on Cloud, what moves and what changes, then one click. Move signs this server in to
// Slatebox Cloud (a code and link, opened for the person, and printed for any other device; Cancel
// at any time), sends the team there with progress, compares the counts, and goes live only on
// Make it live. This server keeps its copy; a banner pointing everyone at Cloud can be switched on
// after. Staying is fine too: integrations and everything else are free here (owner, 2026-11-26).
// Payment first (owner, 2026-12-16): where the upgrade is offered (status.upgrade), Move your team opens
// the payment for everyone moving in place (UpgradeCheckout.jsx); only once Slatebox Cloud says it is
// paid does the move start, and the server refuses a move before that (service.mjs payment_required).
// A payment that fails or is canceled moves nothing.
// The server does the work (server/selfhost-options).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { pageTeam } from '../../common/page-team'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Alert from '@mui/material/Alert'
import LinearProgress from '@mui/material/LinearProgress'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import useMediaQuery from '@mui/material/useMediaQuery'
import CloseIcon from '@mui/icons-material/Close'
import CheckIcon from '@mui/icons-material/Check'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { COMPARE_LABEL, COMPARE_URL, FLOW_WORDS, FREE_HERE, MOVE_LABEL, MOVE_WHAT_CHANGES, MOVE_WHAT_MOVES, MOVE_WHAT_YOU_GET } from '../../../api/common/selfhost-options.mjs'
import { importLeftOut, leftOutLine, toFinish } from '../../../api/common/import-left-out.mjs'
import { STAYS_BEHIND, resultsHere, resultsMoved } from '../../../api/common/team-move-words.mjs'
import LeftOut, { ToFinish } from '../../common/LeftOut'
import { refreshSelfhostStatus } from './useSelfhostStatus'
import { ACTIVE, cloudWindow, GOLD, INK, megabytes, plural, primarySx, reasonOf, SignInBox, Steps, useFlow } from './moveParts'
import SendSlates from './SendSlates'
import { MOVE_ACTION, UPGRADE_WORDS } from '../../../api/common/selfhost-upgrade.mjs'

const UpgradeCheckout = React.lazy(() => import('./UpgradeCheckout'))

const SKIPPED = ['was skipped', 'were skipped']
const STOPPED = ['failed', 'needs_sign_in']
// a stopped move that is not this person's to go on with here: of another team of theirs, or another administrator's
const notOurs = (flow) => Boolean(flow && STOPPED.includes(flow.state) && (flow.otherTeam || flow.other))
const startsNew = (flow) => !flow || flow.state === 'cancelled' || notOurs(flow)

function Bullets({ items, icon = true }) {
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.75 }}>
      {items.map((item) => (
        <Box component="li" key={typeof item === 'string' ? item : item.id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
          {icon && <CheckIcon sx={{ fontSize: 18, mt: '2px', color: '#2f7a4f', flex: 'none' }} />}
          {typeof item === 'string' ? <Typography variant="body2">{item}</Typography> : (
            <Typography variant="body2"><b>{item.title}.</b> {item.text}</Typography>
          )}
        </Box>
      ))}
    </Box>
  )
}

function Card({ testid, icon, title, lead, children }) {
  return (
    <Box data-testid={testid} component="section" aria-label={title}
      sx={{ minWidth: 0, borderRadius: 3, border: '1px solid', borderColor: 'shell.border', bgcolor: 'background.paper', p: 2.5, display: 'grid', gap: 1.5, alignContent: 'start' }}>
      <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center' }}>
        <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: INK, color: GOLD, display: 'grid', placeItems: 'center', flex: 'none' }}>{icon}</Box>
        <Typography variant="h6" component="h3" sx={{ fontWeight: 800, lineHeight: 1.2 }}>{title}</Typography>
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>{lead}</Typography>
      {children}
    </Box>
  )
}

function Verified({ flow, all }) {
  const v = flow.verify || {}
  const rows = [
    ['Slates', v.slates?.sent ?? flow.slates, v.slates?.arrived],
    ['People', flow.members, v.people],
    ['Files', v.sections?.files?.sent ?? 0, v.files ?? 0],
  ]
  return (
    <Box data-testid="move-verify" data-ok={all ? 'true' : 'false'} sx={{ display: 'grid', gridTemplateColumns: 'auto auto auto', columnGap: 2, rowGap: 0.25, fontSize: 14 }}>
      <Typography variant="caption" sx={{ fontWeight: 700 }} />
      <Typography variant="caption" sx={{ fontWeight: 700 }}>Here</Typography>
      <Typography variant="caption" sx={{ fontWeight: 700 }}>On Cloud</Typography>
      {rows.map(([name, here, there]) => (
        <React.Fragment key={name}>
          <Typography variant="body2">{name}</Typography>
          <Typography variant="body2">{here ?? '-'}</Typography>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>{there ?? '-'}</Typography>
        </React.Fragment>
      ))}
    </Box>
  )
}

// Who still waits for their slates there, why, and how to invite each: the move is live, their places are not theirs yet.
function Waits({ flow }) {
  // (nobody waits, and there is something to know: who had which role, or whose slates came to the mover)
  if (!flow.waits?.waiting?.length) return flow.waits?.note ? <Alert severity="info" data-testid="move-note">{flow.waits.note}</Alert> : null
  return (
    <Alert severity="info" data-testid="move-waits">
      <b>Not everyone has their slates yet.</b> {flow.waits.note}
      <Box component="ul" tabIndex={0} aria-label="Who waits" sx={{ m: 0, my: 1, pl: 2.5, maxHeight: 200, overflowY: 'auto', overflowWrap: 'anywhere' }}>
        {flow.waits.waiting.map((one) => <li key={one}>{one}</li>)}
      </Box>
      To invite one of them, run this in a terminal, signed in with the account you moved the team with:
      <Box component="code" data-testid="move-invite-command" sx={{ display: 'block', mt: 0.5, fontSize: 13, overflowWrap: 'anywhere', userSelect: 'all' }}>npx slatebox migrate invite {flow.importId} --email &lt;address&gt; --to cloud</Box>
    </Alert>
  )
}

function MoveCard({ status, pay = false }) {
  const [flow, setFlow] = useFlow(status?.move)
  const upgrade = status?.upgrade || null
  const [paidNow, setPaidNow] = React.useState(false)
  const needsPay = Boolean(upgrade) && !upgrade.movePaid && !paidNow
  const [paying, setPaying] = React.useState(Boolean(pay && needsPay && status?.teamAdmin && startsNew(status?.move)))
  const [problem, setProblem] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [invite, setInvite] = React.useState(true)
  const [banner, setBanner] = React.useState(Boolean(status?.movedSaved?.banner))
  const [popupBlocked, setPopupBlocked] = React.useState(false)
  const team = status?.team
  const openCloud = (signIn) => setPopupBlocked(!cloudWindow().go(signIn.verificationUriComplete))
  const call = async (fn, { signsIn = true } = {}) => {
    setProblem('')
    setBusy(true)
    const win = signsIn ? cloudWindow() : null
    try {
      const next = await fn()
      if (next) setFlow(next)
      if (next?.state === 'signing_in' && next.signIn) setPopupBlocked(!win?.go(next.signIn.verificationUriComplete))
      else win?.close()
    } catch (error) {
      win?.close()
      setProblem(reasonOf(error))
    } finally {
      setBusy(false)
    }
  }
  const start = (options = {}) => call(() => (flow?._id && STOPPED.includes(flow.state) && !notOurs(flow)
    ? Meteor.callAsync('selfhost.resumeMove', flow._id, { ...options, teamId: pageTeam() })
    : Meteor.callAsync('selfhost.startMove', { ...options, teamId: pageTeam() })))
  // Make it live usually needs no new sign-in; when it does (an hour passed), Open Slatebox Cloud opens it.
  const confirm = () => call(() => Meteor.callAsync('selfhost.confirmMove', flow._id, { invite }), { signsIn: false })
  const cancel = () => call(() => Meteor.callAsync('selfhost.cancel', flow._id), { signsIn: false })
  const toggleBanner = (on) => {
    setBanner(on)
    Meteor.callAsync('selfhost.movedBanner', on).then(refreshSelfhostStatus, (error) => { setBanner(!on); setProblem(reasonOf(error)) })
  }
  const state = flow?.state
  const running = flow && ACTIVE.includes(state)
  const left = importLeftOut(flow?.verify)
  // (under the result once there is one: what was skipped is read first)
  const stays = (
    <Box data-testid="move-stays" sx={{ gridColumn: '1 / -1' }}>
      <Typography variant="overline" sx={{ fontWeight: 800 }}>What stays on this server for now</Typography>
      <Typography variant="body2">{STAYS_BEHIND.join('. ')}.</Typography>
    </Box>
  )
  const finish = toFinish(flow?.verify, 'on Slatebox Cloud')
  const scores = resultsMoved(flow?.verify)
  const sentReport = { team: flow?.report?.team, importId: flow?.importId, ...flow?.verify }
  const movedTeam = flow?.report?.team || team?.name || 'Your team'
  return (
    <Card testid="card-move" icon={<CloudUploadOutlinedIcon />} title="Move your team to Slatebox Cloud"
      lead="Your team on Slatebox Cloud, in one click.">
      <Box data-testid="move-what-you-get"><Typography variant="overline" sx={{ fontWeight: 800 }}>What you get on Cloud</Typography><Bullets items={MOVE_WHAT_YOU_GET} /></Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
        <Box><Typography variant="overline" sx={{ fontWeight: 800 }}>What moves</Typography><Bullets items={MOVE_WHAT_MOVES} /></Box>
        <Box><Typography variant="overline" sx={{ fontWeight: 800 }}>What changes</Typography><Bullets items={MOVE_WHAT_CHANGES} icon={false} /></Box>
        {!['review', 'moved'].includes(state) && stays}
      </Box>
      {resultsHere(team?.staysBehind) && <Typography variant="body2" data-testid="move-results">{resultsHere(team.staysBehind)}</Typography>}
      {team?.name && (
        <Typography variant="body2" data-testid="move-team">
          <b>{team.name}</b>{Number.isInteger(team.slates) ? `: ${plural(team.members, 'person', 'people')}, ${plural(team.slates, 'slate')}` : ''}
        </Typography>
      )}
      {needsPay && !paying && team?.notCharged?.count > 0 && <Typography variant="body2" data-testid="move-not-charged" sx={{ color: 'text.secondary' }}>{UPGRADE_WORDS.notCharged(team.notCharged)}</Typography>}
      {!needsPay && Number.isInteger(team?.slates) && team.notCharged?.count > 0 && <Typography variant="body2" data-testid="move-not-counted" sx={{ color: 'text.secondary' }}>{UPGRADE_WORDS.notCounted(team.notCharged)}</Typography>}
      {!status?.teamAdmin ? (
        <Alert severity="info">Only a team admin can move a team. You administer this server; ask your team admin, or move from an account that runs the team.</Alert>
      ) : (
        <Box sx={{ display: 'grid', gap: 1 }} data-testid="move-flow" data-state={state || 'idle'}>
          {state === 'signing_in' && <SignInBox signIn={flow.signIn} popupBlocked={popupBlocked} onOpen={() => openCloud(flow.signIn)} onCancel={cancel} busy={busy} />}
          {state === 'signing_in' && flow.other && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-testid="move-other">
              <Typography variant="body2" sx={{ flex: 1 }}>Another administrator is signing in to Slatebox Cloud to move a team.</Typography>
              <Button size="small" disabled={busy} onClick={cancel} sx={{ textTransform: 'none' }}>Cancel the move</Button>
            </Box>
          )}
          {running && state !== 'signing_in' && (
            <>
              <Steps order={['exporting', 'uploading', 'review', 'confirming', 'moved']} state={state} />
              <LinearProgress data-testid="move-progress" />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {flow.progress?.bytes > 0 && <Typography variant="caption" sx={{ flex: 1 }}>{megabytes(flow.progress.bytes)} sent</Typography>}
                {['exporting', 'uploading'].includes(state) && (
                  <Button size="small" disabled={busy} onClick={cancel} data-testid="move-cancel" sx={{ textTransform: 'none', ml: 'auto' }}>Cancel the move</Button>
                )}
              </Box>
            </>
          )}
          {state === 'review' && (
            <Box sx={{ display: 'grid', gap: 1 }} data-testid="move-review">
              {left ? (
                <LeftOut left={left} report={sentReport} todo="Cancel, update this server and move again.">
                  <b>{leftOutLine(left, SKIPPED)}</b> Nobody sees {movedTeam} on Slatebox Cloud until you make it live.
                </LeftOut>
              ) : <Alert severity={finish?.quizzes ? 'info' : 'success'}>{finish?.quizzes ? '' : 'Everything arrived. '}{movedTeam} is on Slatebox Cloud, waiting: nobody sees it until you make it live.</Alert>}
              <ToFinish finish={finish} />
              {scores && <Typography variant="body2" data-testid="move-scores">{scores}</Typography>}
              <Verified flow={flow} all={!left && !finish?.quizzes} />
              {stays}
              {flow.yourPlace?.says && <Typography variant="body2" data-testid="move-your-place" data-place={flow.yourPlace.place}>{flow.yourPlace.says}</Typography>}
              {flow.report?.note && <Typography variant="body2" data-testid="move-note" sx={{ overflowWrap: 'anywhere' }}>{flow.report.note}</Typography>}
              {flow.others > 0 && (
                <FormControlLabel control={<Checkbox checked={invite} onChange={(e) => setInvite(e.target.checked)} />} label={`Invite the ${plural(flow.others, 'other member')} to sign in on Cloud now`} />
              )}
              {/* the platform's order (review 2026-12-17): right-aligned, Cancel first, the main action last */}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1 }}>
                <Button disabled={busy} onClick={cancel} sx={{ textTransform: 'none' }}>Cancel</Button>
                <Button variant="contained" disabled={busy} onClick={confirm} data-testid="move-confirm" sx={{ bgcolor: INK, '&:hover': { bgcolor: '#2c5444' }, textTransform: 'none', fontWeight: 800 }}>Make it live on Slatebox Cloud</Button>
              </Box>
            </Box>
          )}
          {state === 'moved' && (
            <Box sx={{ display: 'grid', gap: 1 }} data-testid="move-done">
              {left ? (
                <LeftOut left={left} report={sentReport}>
                  <b>{FLOW_WORDS.moved}. {leftOutLine(left, SKIPPED)}</b> This server keeps its copy, untouched, until you remove it.
                </LeftOut>
              ) : <Alert severity={finish?.quizzes ? 'info' : 'success'}><b>{FLOW_WORDS.moved}.</b> This server keeps its copy, untouched, until you remove it.</Alert>}
              <ToFinish finish={finish} />
              <Waits flow={flow} />
              {flow.scoresWait && <Typography variant="body2" data-testid="move-scores-wait">{flow.scoresWait}</Typography>}
              {scores && <Typography variant="body2" data-testid="move-scores">{scores}</Typography>}
              <SendSlates left={status.left} />
              {stays}
              <Button variant="contained" href={flow.cloudUrl} target="_blank" rel="noopener" endIcon={<OpenInNewIcon />} data-testid="open-cloud-team" sx={{ bgcolor: INK, textTransform: 'none', fontWeight: 800 }}>Open your team on Slatebox Cloud</Button>
              <FormControlLabel control={<Switch checked={banner} onChange={(e) => toggleBanner(e.target.checked)} inputProps={{ 'data-testid': 'moved-banner-toggle' }} />} label="Show everyone here a banner pointing to Slatebox Cloud" />
            </Box>
          )}
          {notOurs(flow) && (
            <Alert severity="info" data-testid="move-problem-elsewhere">
              {flow.team?.name ? <>The move of <bdi>{flow.team.name}</bdi> stopped.</> : 'The move of another team stopped.'} {flow.failure?.message}
            </Alert>
          )}
          {flow && STOPPED.includes(state) && !notOurs(flow) && (
            <Alert severity="warning" data-testid="move-problem"
              action={flow.failure?.code === 'move_pending'
                ? <Button color="inherit" size="small" onClick={() => start({ replaceWaiting: true })}>Replace it</Button>
                : <Button color="inherit" size="small" onClick={() => start()}>{state === 'needs_sign_in' ? 'Sign in again' : 'Try again'}</Button>}>
              {flow.failure?.message}
            </Alert>
          )}
          {problem && <Alert severity="warning">{problem}</Alert>}
          {startsNew(flow) && paying && (
            <React.Suspense fallback={null}>
              <UpgradeCheckout kind="move" paired={Boolean(upgrade?.paired)} seats={team?.members || 1} notCharged={team?.notCharged}
                onPaid={() => { setPaidNow(true); setPaying(false); refreshSelfhostStatus(); start() }}
                onCancel={(unsure) => { setPaying(false); setProblem(unsure ? `${UPGRADE_WORDS.canceled} ${UPGRADE_WORDS.unsure}` : UPGRADE_WORDS.canceled) }} />
            </React.Suspense>
          )}
          {startsNew(flow) && !paying && (
            <Button variant="contained" size="large" disabled={busy} onClick={() => (needsPay ? (setProblem(''), setPaying(true)) : start())} data-testid="start-move" data-pay-first={needsPay ? 'true' : 'false'} sx={primarySx}>
              {needsPay ? MOVE_ACTION : 'Move to Slatebox Cloud'}
            </Button>
          )}
          {state !== 'moved' && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="move-fine">
              {needsPay ? `${UPGRADE_WORDS.moveFirst} ` : upgrade ? '' : 'Free to move. '}Signs this server in to Slatebox Cloud for an hour, for this move only.
            </Typography>
          )}
        </Box>
      )}
    </Card>
  )
}

export default function MoveToCloudPanel({ open, onClose, status, pay = false }) {
  const narrow = useMediaQuery('(max-width:820px)')
  return (
    <Dialog open={open} onClose={onClose} fullScreen={narrow} maxWidth="md" fullWidth aria-labelledby="selfhost-move-title" data-testid="move-to-cloud-panel">
      <DialogContent sx={{ p: { xs: 2, sm: 3.5 }, bgcolor: 'shell.background' }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 2 }}>
          <Box sx={{ flex: 1 }}>
            <Typography id="selfhost-move-title" variant="h5" component="h2" sx={{ fontWeight: 850, letterSpacing: '-.02em' }}>{MOVE_LABEL}</Typography>
          </Box>
          <IconButton aria-label="Close" onClick={onClose}><CloseIcon /></IconButton>
        </Box>
        <Box sx={{ display: 'grid', gap: 2 }}>
          <MoveCard status={status} pay={pay} />
          <Typography variant="body2" data-testid="free-here" sx={{ color: 'text.secondary', px: 1 }}>
            {FREE_HERE}{' '}
            <Link href={COMPARE_URL} target="_blank" rel="noopener" data-testid="compare-link">{COMPARE_LABEL}</Link>
          </Typography>
        </Box>
      </DialogContent>
    </Dialog>
  )
}
