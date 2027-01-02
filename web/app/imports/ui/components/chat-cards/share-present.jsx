// Ask Slatebox's share, present, room, Live and huddle cards (conversational parity, unit 4). Each card draws a state
// from share-present-cards.mjs and presses its buttons through press(): a registry action through chatActions.run (the
// same action MCP, exec and the API run), or a step only this screen takes (present here, join the call, open Listen
// to a call, copy). Nothing outward happens without the person's click: an email goes on Send, the call joins on
// Join call, listening starts on Start in Listen to a call; making a slate public, withdrawing its link and ending
// a room ask once more first.
// The components take their host as props (run, client, slots), so they render outside the chat too (a review preview).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { createCardSession, openCard, pendingInviteCard, press, ROLE_LABELS, ROOM_ASK_KINDS, runOpening, waitWords } from '../../../api/common/chat-intents/share-present-cards.mjs'
import { qrSvg } from '../../../api/common/qr-svg.mjs'
import { reportLive } from '../../../api/client/live-growth'
import { secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

const CARD_SX = { p: 1.5, mt: 1, borderRadius: 2, display: 'grid', gap: 1, maxWidth: 420 }

// row: the buttons of one row of the card's list; without it, the card's own
function Buttons({ card, busy, onPress, row = undefined }) {
  const buttons = (card.buttons || []).filter((button) => button.row === row)
  if (!buttons.length) return null
  return <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
    {buttons.map((button) => <Button key={button.id} size="small" disabled={busy}
      variant={button.primary ? 'contained' : button.danger ? 'outlined' : 'text'} color={button.danger ? 'error' : 'primary'}
      data-chat-card-button={button.id} {...(button.href ? { href: button.href, target: '_blank', rel: 'noopener' } : { onClick: () => onPress(button.id) })}>{button.label}</Button>)}
  </Box>
}

// The slate's links (or every slate's: "what have I shared"), one row each: what it is, its address, and its buttons.
function LinkRows({ card, busy, onPress }) {
  return <Box component="ul" aria-label="Links" data-chat-card-links="" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
    {card.data.rows.map((row) => <Box component="li" key={row.id} data-chat-card-link={row.id}
      sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, borderRadius: 1.5, bgcolor: 'action.hover', flexWrap: 'wrap' }}>
      <Box sx={{ flex: '1 1 140px', minWidth: 0 }}>
        <Link href={row.url} target="_blank" rel="noopener" variant="body2" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{row.name}</Link>
        {row.note && <Typography variant="caption" color="text.secondary" component="p">{row.note}</Typography>}
      </Box>
      <Box sx={{ flex: 'none' }}><Buttons card={card} busy={busy} onPress={onPress} row={row.id} /></Box>
    </Box>)}
  </Box>
}

function RolePicker({ value, onChange, disabled }) {
  return <ToggleButtonGroup size="small" exclusive value={value} disabled={disabled} aria-label="What people with the link can do"
    onChange={(_e, next) => next && onChange(next)}>
    {Object.entries(ROLE_LABELS).map(([role, label]) => <ToggleButton key={role} value={role} data-chat-card-role={role}>{label}</ToggleButton>)}
  </ToggleButtonGroup>
}

function RoomCode({ code, link }) {
  const qr = useMemo(() => (link ? qrSvg(link) : null), [link])
  if (!code && !qr) return null
  return <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }} data-chat-card-room-code="">
    {qr && <Box component="svg" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code to join from a phone"
      sx={{ width: 112, height: 112, background: '#fff', borderRadius: 1, border: '1px solid', borderColor: 'divider', shapeRendering: 'crispEdges', flex: 'none' }}>
      <path d={qr.path} fill="#000" />
    </Box>}
    {code && <Box>
      <Typography variant="caption" color="text.secondary">Or type the code</Typography>
      <Typography sx={{ fontSize: 26, fontWeight: 700, letterSpacing: 2, fontFamily: 'monospace' }}>{code}</Typography>
    </Box>}
  </Box>
}

// The quality bar's coaching on a presentation (presentation-quality.mjs): each idea a question with Keep and Discard.
// The deck is saved either way; Keep composes it again with the change (presentations.coach.keep).
function Coaching({ items, busy, onPress }) {
  return <Box component="ul" aria-label="Ideas to make it more striking" data-chat-card-coaching=""
    sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 0.75 }}>
    {items.map((item) => <Box component="li" key={item.id} data-chat-card-coach={item.id}
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75, p: 1, borderRadius: 1.5, bgcolor: 'action.hover' }}>
      <Typography variant="body2" sx={{ flex: '1 1 160px', minWidth: 0 }}>{item.ask}</Typography>
      <Box sx={{ display: 'flex', gap: 0.5, flex: 'none' }}>
        <Button size="small" variant="contained" disabled={busy} data-chat-card-button={`coach:keep:${item.id}`} onClick={() => onPress(`coach:keep:${item.id}`)}>Keep</Button>
        <Button size="small" variant="text" disabled={busy} data-chat-card-button={`coach:discard:${item.id}`} onClick={() => onPress(`coach:discard:${item.id}`)}>Discard</Button>
      </Box>
    </Box>)}
  </Box>
}

/** One card: its title, words, fields for its kind, and its buttons. */
export function ChatActionCardView({ card, values, setValues, busy, waits = '', onPress, slots = {} }) {
  const kind = card.kind
  const set = (patch) => setValues({ ...values, ...patch })
  return <Paper variant="outlined" sx={CARD_SX} data-chat-card={kind} data-chat-card-intent={card.intent} data-chat-card-done={card.done ? '' : undefined}>
    <Typography variant="subtitle2" component="h3">{card.title}</Typography>
    {card.words && !waits && <Typography variant="body2" color={card.confirming ? 'text.primary' : 'text.secondary'} sx={{ wordBreak: 'break-word' }}>{card.words}</Typography>}
    {waits && <Typography variant="body2" color="text.secondary" role="status" data-chat-card-waits="">{waits}</Typography>}
    {!card.done && !card.confirming && kind === 'share' && card.fields?.email !== undefined && <TextField size="small" label="Email" value={values.email ?? ''}
      onChange={(e) => set({ email: e.target.value })} disabled={busy} inputProps={{ 'data-chat-card-email': '' }} />}
    {!card.done && !card.confirming && kind === 'share' && card.fields?.role && !card.data?.link && <RolePicker value={values.role} onChange={(role) => set({ role })} disabled={busy} />}
    {!card.done && !card.confirming && kind === 'share' && card.data?.protect && <>
      <TextField size="small" type="password" label="Password (8 or more characters)" value={values.password ?? ''} onChange={(e) => set({ password: e.target.value })} disabled={busy}
        slotProps={{ htmlInput: secretInputAttrs('link guard') }} />
      <TextField size="small" type="date" label="Stops working on" InputLabelProps={{ shrink: true }} value={values.expiresAt ?? ''} onChange={(e) => set({ expiresAt: e.target.value })} disabled={busy} />
    </>}
    {kind === 'present' && card.data?.steps?.length > 0 && <Box component="ol" sx={{ m: 0, pl: 2.5, typography: 'body2' }} aria-label="Steps" data-chat-card-steps="">
      {card.data.steps.map((caption, i) => <li key={i}>{caption}</li>)}
    </Box>}
    {kind === 'present' && card.data?.coaching?.length > 0 && <Coaching items={card.data.coaching} busy={busy} onPress={onPress} />}
    {kind === 'room' && !card.done && <RoomCode code={card.data?.code} link={card.data?.link} />}
    {kind === 'roomAsk' && card.fields && !card.data?.askId && !card.done && <>
      <TextField size="small" label="Question" value={values.question ?? ''} onChange={(e) => set({ question: e.target.value })} disabled={busy} inputProps={{ 'data-chat-card-question': '' }} />
      <ToggleButtonGroup size="small" exclusive value={values.kind} disabled={busy} aria-label="Kind of question" onChange={(_e, next) => next && set({ kind: next })}>
        {Object.entries(ROOM_ASK_KINDS).map(([id, label]) => <ToggleButton key={id} value={id}>{label}</ToggleButton>)}
      </ToggleButtonGroup>
      {values.kind === 'poll' && <Typography variant="caption" color="text.secondary">Choices: {(values.options || []).join(', ')}</Typography>}
    </>}
    {kind === 'links' && !card.done && !card.confirming && card.data?.rows?.length > 0 && <LinkRows card={card} busy={busy} onPress={onPress} />}
    {kind === 'place' && !card.done && (slots.place || <Typography variant="body2" color="text.secondary">Connect Gamma or Google on Integrations to make one from here.</Typography>)}
    {card.error && !waits && <Typography variant="body2" color="error" role="alert">{card.error}</Typography>}
    <Buttons card={card} busy={busy} onPress={onPress} />
  </Paper>
}

/**
 * A card in the conversation, from a matched row: it opens (running its autoRun, if any) and answers each press.
 * host: { shareId, session, run(actionId, input), client(step, args), slots }
 */
export function SharePresentTurn({ match, host, initial = null }) {
  const [card, setCard] = useState(() => initial || openCard(match, { shareId: host.shareId, session: host.session, typed: match?.typed !== false, guest: host.guest?.() === true }))
  const [values, setValues] = useState(() => ({ ...(card?.fields || {}) }))
  const [busy, setBusy] = useState(false)
  const [waits, setWaits] = useState('')
  const ran = useRef(false)
  // Ask Slatebox's Live card on screen: a way in to Slatebox Live seen (growth funnel live-seen, entry chat)
  useEffect(() => { if (card?.kind === 'live') reportLive('seen', 'chat') }, [card?.kind])
  useEffect(() => {
    if (!card?.autoRun || ran.current) return
    ran.current = true
    setBusy(true)
    runOpening(card, { run: host.run, client: host.client, session: host.session })
      .then(setCard)
      .finally(() => setBusy(false))
  }, [])
  if (!card) return null
  const onPress = async (id) => {
    setBusy(true); setWaits(waitWords(card, id))
    try {
      setCard(await press(card, id, { run: host.run, client: host.client, values, session: host.session }))
    } finally {
      setBusy(false); setWaits('')
    }
  }
  return <ChatActionCardView card={card} values={values} setValues={setValues} busy={busy} waits={waits} onPress={onPress}
    slots={{ place: card.kind === 'place' ? host.slots?.place?.(card) : null }} />
}

/** The email invites agents asked for on this slate, each waiting for the owner's Send. */
export function PendingInviteCards({ invites, host }) {
  if (!invites?.length) return null
  return <Box aria-label="Invites waiting for you" data-chat-pending-invites="">
    {invites.map((invite) => <SharePresentTurn key={invite.inviteId} host={host} initial={pendingInviteCard(invite)} />)}
  </Box>
}

export { createCardSession }

// The cards by the row's `card` (chat-intents/share-present.mjs), for the chat's card registry: one renderer, as
// each card is a state of share-present-cards.mjs.
export const ShareCard = SharePresentTurn
export const PresentCard = SharePresentTurn
export const PlaceCardTurn = SharePresentTurn
export const RoomCard = SharePresentTurn
export const RoomAskCard = SharePresentTurn
export const LiveCard = SharePresentTurn
export const HuddleCard = SharePresentTurn
export const LinksCard = SharePresentTurn
export const SHARE_PRESENT_CARDS = Object.freeze({ share: ShareCard, present: PresentCard, place: PlaceCardTurn, room: RoomCard, roomAsk: RoomAskCard, live: LiveCard, huddle: HuddleCard, links: LinksCard })
