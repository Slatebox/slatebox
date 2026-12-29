// The payment for the self-hosted server's one-click upgrade and its paid move (owner, 2026-12-16),
// drawn in place: in the Do more sheet (kind 'server') and in the move panel (kind 'move').
//   1. not paired yet: this server is approved on Slatebox Cloud once (Cloud Connect's pairing: a code
//      and a link, opened for the person); the payment opens right after;
//   2. the number of people (counted on the server), monthly or yearly, Stripe's amount per person,
//      and Stripe's payment fields (StripeCheckout.jsx), from a checkout Slatebox Cloud made;
//   3. once the fields say done, the server asks Cloud whether it is paid (never the browser's word)
//      and onPaid runs: the license is on (server), or the move starts (move).
// A decline stays here with Stripe's words; Cancel closes it, and nothing moved. A payment without an answer says so.
// The words: imports/api/common/selfhost-upgrade.mjs.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { pageTeam } from '../../common/page-team'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Link from '@mui/material/Link'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import CircularProgress from '@mui/material/CircularProgress'
import useMediaQuery from '@mui/material/useMediaQuery'
import StripeCheckout from '../billing/pay/StripeCheckout'
import { confirmOutcome } from '../billing/pay/sheet-machine.mjs'
import { INTERVALS, UPGRADE_WORDS, moneyText, quantityLine } from '../../../api/common/selfhost-upgrade.mjs'
import { refreshSelfhostStatus } from './useSelfhostStatus'

const reasonOf = (error) => error?.reason || error?.message || 'Something went wrong. Try again.'
// The attempt's UUID v4 (a plain-http server on a private network has no crypto.randomUUID).
function newAttempt() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Approving this server on Slatebox Cloud (Cloud Connect's pairing), followed every two seconds.
function usePairing(needed) {
  const [pairing, setPairing] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  const start = React.useCallback(async () => {
    setProblem('')
    const win = (() => { try { return window.open('', 'slatebox-cloud', 'width=520,height=720') } catch { return null } })()
    try {
      const next = await Meteor.callAsync('cloudConnect.start')
      setPairing(next)
      const link = next?.signIn?.verificationUriComplete || next?.signIn?.verificationUri
      if (link && win && !win.closed) win.location.href = link
      else win?.close()
    } catch (error) {
      win?.close()
      // already paired (another tab): go on
      if (error?.error === 'already_paired') setPairing({ state: 'paired' })
      else setProblem(reasonOf(error))
    }
  }, [])
  React.useEffect(() => {
    if (!needed || pairing?.state !== 'signing_in') return undefined
    let live = true
    const timer = setInterval(() => {
      Meteor.callAsync('cloudConnect.follow').then((next) => { if (live && next) setPairing(next) }, () => {})
    }, 2000)
    return () => { live = false; clearInterval(timer) }
  }, [needed, pairing?.state])
  return { pairing, start, problem: problem || (pairing?.state === 'failed' ? pairing.error?.message : '') }
}

/**
 * @param {{ kind: 'server'|'move', paired: boolean, seats: number, notCharged?: { count: number, names: string[] }, onPaid: (answer: object) => void, onCancel: (unsure: boolean) => void }} props
 */
export default function UpgradeCheckout({ kind, paired, seats, notCharged = null, onPaid, onCancel }) {
  const phone = useMediaQuery('(max-width:600px)')
  const { pairing, start: pair, problem: pairProblem } = usePairing(!paired)
  const ready = paired || pairing?.state === 'paired'
  const [interval, setInterval_] = React.useState('month')
  const [prices, setPrices] = React.useState(null)
  const [session, setSession] = React.useState(null)
  const [stage, setStage] = React.useState('ready') // ready | confirming | done
  const [error, setError] = React.useState(null)
  const [problem, setProblem] = React.useState('')
  const attempt = React.useRef(newAttempt())
  // a new checkout without a new interval (one that timed out)
  const [round, setRound] = React.useState(0)
  // a payment tried here has no answer: whoever closes this is told
  const unsure = React.useRef(false)
  const noAnswer = (said = '') => {
    unsure.current = true
    return [said, UPGRADE_WORDS.unsure].filter(Boolean).join(' ')
  }
  const again = () => {
    attempt.current = newAttempt()
    setRound((n) => n + 1)
  }
  const [announced, setAnnounced] = React.useState('')

  React.useEffect(() => {
    if (!paired && !pairing) pair()
  }, [])

  // Stripe's amounts once this server is paired.
  React.useEffect(() => {
    if (!ready) return undefined
    let live = true
    Meteor.callAsync('selfhost.upgradePrices').then((answer) => { if (live) setPrices(answer?.prices || []) }, (e) => { if (live) setProblem(reasonOf(e)) })
    return () => { live = false }
  }, [ready])

  // One checkout per attempt and interval (a new interval is a new attempt).
  React.useEffect(() => {
    if (!ready) return undefined
    let live = true
    setSession(null)
    setError(unsure.current ? { message: UPGRADE_WORDS.earlier } : null)
    Meteor.callAsync('selfhost.upgradeCheckout', { kind, ...(kind === 'move' && { teamId: pageTeam() }), interval, attemptId: attempt.current }).then(async (answer) => {
      if (!live) return
      // the Cloud team already has Business: nothing to pay, the move may start
      if (answer?.covered) {
        setStage('done')
        onPaid({ covered: true })
        return
      }
      setSession(answer)
      // counted again just now: the page around this shows the same people
      if (kind === 'move' && answer.seats !== seats) refreshSelfhostStatus()
    }, (e) => { if (live) setProblem(reasonOf(e)) })
    return () => { live = false }
  }, [ready, interval, round])

  const pickInterval = (_event, next) => {
    if (!next || next === interval || stage !== 'ready') return
    attempt.current = newAttempt()
    setInterval_(next)
  }

  // The fields said done: ask Cloud until it agrees (a webhook may be a moment behind).
  const settle = async (sessionId) => {
    setStage('confirming')
    for (let tries = 0; tries < 10; tries += 1) {
      try {
        const answer = await Meteor.callAsync('selfhost.upgradeConfirm', { kind, sessionId })
        if (answer?.paid) {
          setStage('done')
          onPaid(answer)
          return
        }
      } catch (e) {
        setStage('ready')
        setProblem(noAnswer())
        return
      }
      await sleep(1500)
    }
    setStage('ready')
    setProblem(noAnswer())
  }

  const offer = session?.offer || prices?.find((p) => p.interval === interval) || null
  const count = session?.seats || seats
  const free = kind === 'move' ? UPGRADE_WORDS.notCharged(session?.notCharged || notCharged || undefined) : ''
  const pay = {
    publishableKey: session?.publishableKey,
    onPay: () => { setError(null) },
    onResult: (result) => {
      const out = confirmOutcome(result, { action: 'server', earlier: unsure.current && UPGRADE_WORDS.earlier })
      if (out.kind === 'paid' || out.kind === 'processing') return settle(out.sessionId || session.sessionId)
      if (out.kind === 'expired') {
        again()
        return undefined
      }
      if (out.kind === 'unknown') {
        setError({ message: noAnswer(out.said) })
        return undefined
      }
      setError({ message: kind === 'move' && out.kind === 'declined' && !unsure.current ? `${out.message} ${UPGRADE_WORDS.declinedNothingMoved}` : out.message })
      return undefined
    },
    onThrew: () => setError({ message: noAnswer() }),
    onExpired: again,
    announce: setAnnounced,
  }

  const before = (
    <Box sx={{ display: 'grid', gap: 1.25, mb: 1.5 }}>
      <Typography variant="body2" data-testid="upgrade-people" data-seats={count}>
        <b>{kind === 'server' ? UPGRADE_WORDS.seats(count) : UPGRADE_WORDS.moveSeats(count)}</b>
      </Typography>
      {free && <Typography variant="body2" data-testid="upgrade-not-charged" sx={{ color: 'text.secondary' }}>{free}</Typography>}
      <ToggleButtonGroup exclusive size="small" value={interval} onChange={pickInterval} aria-label="Billing" data-testid="upgrade-interval">
        {INTERVALS.map((option) => {
          const price = prices?.find((p) => p.interval === option.id)
          return (
            <ToggleButton key={option.id} value={option.id} data-testid={`upgrade-${option.id}`} sx={{ textTransform: 'none', fontWeight: 700, px: 2 }}>
              {option.label}{price ? ` · ${moneyText(price.unitAmount, price.currency)} per person` : ''}
            </ToggleButton>
          )
        })}
      </ToggleButtonGroup>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>{UPGRADE_WORDS.paying}</Typography>
    </Box>
  )

  if (!ready) {
    const signIn = pairing?.signIn
    return (
      <Box data-testid="upgrade-pair" sx={{ display: 'grid', gap: 1, borderRadius: 2, border: '1px solid', borderColor: 'shell.border', p: 1.5 }}>
        <Typography variant="body2">{UPGRADE_WORDS.pair}</Typography>
        {signIn ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography data-testid="upgrade-pair-code" sx={{ fontFamily: 'ui-monospace, monospace', fontSize: 22, fontWeight: 800, letterSpacing: '.12em' }}>{signIn.userCode}</Typography>
            <Link href={signIn.verificationUriComplete || signIn.verificationUri} target="_blank" rel="noopener" data-testid="upgrade-pair-link">Open Slatebox Cloud</Link>
          </Box>
        ) : !pairProblem && <CircularProgress size={20} />}
        {pairProblem && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={pair}>Try again</Button>}>{pairProblem}</Alert>}
        <Button size="small" onClick={() => onCancel(false)} data-testid="upgrade-cancel" sx={{ justifySelf: 'start', textTransform: 'none' }}>Cancel</Button>
      </Box>
    )
  }

  return (
    <Box data-testid="upgrade-checkout" data-kind={kind} data-stage={stage} sx={{ display: 'grid', borderRadius: 2, border: '1px solid', borderColor: 'shell.border', bgcolor: 'background.paper', overflow: 'hidden' }}>
      <span role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{announced}</span>
      {problem && <Alert severity="warning" data-testid="upgrade-problem" sx={{ m: 1.5, mb: 0 }}>{problem}</Alert>}
      {stage === 'confirming' ? (
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', p: 2 }} data-testid="upgrade-confirming"><CircularProgress size={18} /><Typography variant="body2">{UPGRADE_WORDS.confirming}</Typography></Box>
      ) : (
        <StripeCheckout
          mode="payment"
          publishableKey={pay.publishableKey}
          clientSecret={session?.clientSecret || null}
          before={before}
          lines={() => (offer ? { rows: [{ label: quantityLine({ seats: count, unitAmount: offer.unitAmount, currency: offer.currency, interval }), value: moneyText(offer.unitAmount * count, offer.currency) }] } : null)}
          payLabel={(checkout) => (checkout?.total?.total?.amount ? `Pay ${checkout.total.total.amount}` : 'Pay')}
          fine={UPGRADE_WORDS.fine}
          confirming={false}
          error={error}
          onPay={pay.onPay}
          onResult={pay.onResult}
          onThrew={pay.onThrew}
          onExpired={pay.onExpired}
          announce={pay.announce}
          phone={phone}
        />
      )}
      <Button size="small" onClick={() => onCancel(unsure.current)} disabled={stage === 'confirming'} data-testid="upgrade-cancel" sx={{ justifySelf: 'start', textTransform: 'none', m: 1 }}>Cancel</Button>
    </Box>
  )
}
