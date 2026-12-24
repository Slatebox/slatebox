// The bar on a Living architecture slate that anyone with its link opens (a public repository's, from
// "Open in Slatebox ›" on its GitHub page): whose architecture it is, "Make one for your repo (free)"
// (the recipe's install wizard, which signs a visitor up on its first step) and, for someone signed in outside the team, "Request to join <team>".
// Someone signed out sees neither the team's name nor a join offer, only "Make one" and "Try Slatebox free"
// (review 2026-12-06). Small, at the bottom (over the canvas's corner row: ARCH_BAR_BOTTOM), and it closes. Nothing on
// any other slate (architecturePublic.view answers null).
// The server paints the signed-out bar in the page itself (server/first-load/arch-bar-shell.mjs, app-drawn LCP
// 2026-12-14): this bar takes that one over and draws nothing of its own while it says the right words
// (imports/api/client/arch-bar-hand-off.mjs), so its words are never a late, larger paint.
// One row with its X inline (owner 2026-12-17: the X wrapped onto a line of its own), a BalancedCard bar; on a phone a
// compact one (the repository's name, Make yours free, the X: about 64 px tall at most), clear of the zoom column. It
// takes its turn at the foot of the screen (bottom-popups.mjs: the cookie notice first, then a Pro offer or a guest's save
// card; the Made with mark after).
// No standing join message: a viewer who never pressed "Request to join" sees no word about joining (owner 2026-12-17:
// "You are in another team. Leave it first to join this one." showed to a signed-in member who only opened the slate).
// After a press, a refusal says what it means and what to do next, in plain words (joinRefusalWords).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link as RouterLink, useNavigate } from '../router'
import CONSTANTS from '../../api/common/constants'
import { ARCH_BAR_LIFT, ARCH_BAR_LIFT_WIDE, ARCH_BAR_PHONE_LEFT, ARCH_BAR_PHONE_RIGHT, ARCH_BAR_TABLET_QUERY, archBarBottom, archBarEditorBottom, joinRefusalWords, viewerBarWords } from '../../api/common/architecture-public.mjs'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'
import BalancedCard from './cards/BalancedCard'
import { CARD } from '../../api/common/card-tokens.mjs'
import { readRemembered } from '../../api/common/growth.mjs'
import { recipeInstallPath } from '../../api/common/login-return.mjs'
import { dropServerArchBar, serverBarHolds, takeServerArchBar, wireServerArchBar } from '../../api/client/arch-bar-hand-off.mjs'
import { useCornerReserve } from '../../api/client/corner-reserve.mjs'

function tell(step, shareId) {
  const kept = readRemembered()
  Meteor.callAsync(CONSTANTS.methods.architecturePublic.event, {
    step, shareId, source: kept?.s ?? null, campaign: kept?.c ?? null, probe: kept?.p === 1,
  }).catch(() => {})
}

export default function ArchitectureViewerBar({ shareId }) {
  const reserve = useCornerReserve()
  const userId = useTracker(() => Meteor.userId())
  const guest = useTracker(() => Boolean(Meteor.user()?.isAnonymous))
  // whether the account is known yet (signed in, its record not here yet: a guest or not is not known)
  const accountKnown = useTracker(() => !Meteor.userId() || Boolean(Meteor.user()))
  // undefined until architecturePublic.view answers; null for a slate that does not open this way
  const [view, setView] = useState(undefined)
  const [closed, setClosed] = useState(false)
  const navigate = useNavigate()
  // the server's bar, painted from the HTML for a visitor not signed in: kept on screen as this bar
  const [server, setServer] = useState(() => takeServerArchBar(shareId))
  // what pressing Request to join came to: { text, next?: { label, to } }
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.architecturePublic.view, shareId).then((found) => {
      if (!live) return
      setView(found || null)
      if (!found) return
      const seen = `sb-arch-view:${shareId}`
      try {
        if (!sessionStorage.getItem(seen)) { sessionStorage.setItem(seen, '1'); tell('view', shareId) }
      } catch { tell('view', shareId) }
    }).catch(() => live && setView(null))
    return () => { live = false }
  }, [shareId, userId])

  useEffect(() => {
    if (!server) {
      // a hidden one (someone signed in, an embed) or another slate's: this bar is drawn by the app
      dropServerArchBar()
      return undefined
    }
    const unwire = wireServerArchBar(server, {
      go: (to) => navigate(to),
      tell: (step) => tell(step, shareId),
      close: () => { server.remove(); setClosed(true) },
    })
    return () => { unwire(); server.remove() }
  }, [server])

  const signedOut = !userId || guest || view?.join === 'sign-in'
  const serverHolds = Boolean(server) && serverBarHolds(accountKnown ? view : undefined, { signedOut })
  // the answer says other words (signed in: the team, the join) or no bar at all, or the canvas moved to another
  // slate: the server's goes
  useEffect(() => {
    if (server && (!serverHolds || server.getAttribute('data-share') !== shareId)) setServer(null)
  }, [server, serverHolds, shareId])

  async function requestJoin() {
    if (!view?.team || busy) return
    tell('join', shareId)
    setBusy(true)
    try {
      await Meteor.callAsync(CONSTANTS.methods.joinRequests.request, view.team.id, { shareId })
      setView((v) => ({ ...v, join: 'pending' }))
      setNote(joinRefusalWords('sent'))
    } catch (error) {
      setNote(joinRefusalWords(error?.error, view.team?.name))
    } finally {
      setBusy(false)
    }
  }

  // Back from signing in to ask (/login?arch=<share id> returns to /canvas/<share id>?join=1): the bar
  // says so and waits for the person's own click. A link never sends a request by itself (anyone could
  // send someone a ?join=1 address).
  const [backToAsk] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('join') === '1' } catch { return false }
  })

  // the foot of the screen's turn (bottom-popups.mjs): wanted while this bar, the server's or the app's, is up
  const up = !closed && (serverHolds || Boolean(view && !view.member))
  const turn = useBottomTurn('archBar', up)
  // the server's bar waits, unseen, while a popup above it has the foot (its script already keeps it unseen behind a
  // cookie notice not yet answered: arch-bar-shell.mjs)
  useEffect(() => {
    if (!server) return
    server.classList.toggle('sb-wait-turn', !turn)
  }, [server, turn])

  if (serverHolds || !view || closed || view.member || !turn) return null
  // signed out (or a guest): the server names no team; the bar offers only to make one's own
  const words = viewerBarWords({ repo: view.repo, teamName: view.team?.name, signedOut })
  const make = recipeInstallPath('github-architecture')
  const offerJoin = Boolean(words.join && view.join === 'open' && !note)
  // on a phone the bar is one compact row (architecture-public.mjs), unless it has more to say: back from signing in
  // to ask, or what came of a request
  const asking = Boolean(note || (!signedOut && backToAsk && offerJoin))
  const PHONE = '@media (max-width:599.95px)'
  // one row from 600 px up: the name on one line (a long one ends in an ellipsis), the buttons whole but Request to join,
  // whose team name may be long: it ends in an ellipsis too (the whole of it in its title), so the row never runs past
  // the bar's edge or under the X, and the name never goes (2026-12-18)
  const oneRow = {
    '& [data-sb-card-row]': { flexWrap: 'nowrap' },
    '& [data-arch-lead]': { flex: '0 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
    '& [data-sb-card-row] > a, & [data-sb-card-row] > button': { flexShrink: 0, whiteSpace: 'nowrap' },
    '& [data-sb-card-row] > [data-arch-join]': { flexShrink: 1, minWidth: 0 },
    '& [data-arch-join-words]': { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  }
  const compact = asking ? {} : {
    [PHONE]: {
      '& [data-sb-card-row]': { flexWrap: 'nowrap' },
      '& [data-arch-lead]': { flex: '0 1 auto', minWidth: 0, fontSize: 13, lineHeight: '18px', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere' },
      '& [data-sb-card-row] > a, & [data-sb-card-row] > button': { flexShrink: 0, whiteSpace: 'nowrap' },
      '& [data-arch-tail], & [data-arch-long], & [data-arch-try], & [data-arch-join]': { display: 'none' },
      '& [data-arch-short]': { display: 'inline' },
    },
    // a tablet: one row too (architecture-public.mjs ARCH_BAR_TABLET_QUERY), as the server's bar
    [`@media ${ARCH_BAR_TABLET_QUERY}`]: { ...oneRow, '& [data-arch-tail]': { display: 'none' } },
    // wider, the whole bar fits one row, but Request to join a team with a long name did not (two rows at 1280 and 1550)
    ...(offerJoin && { '@media (min-width:960px)': oneRow }),
  }
  return (
    <BalancedCard variant="bar" kind="arch-bar" role="region" aria-label="About this architecture" data-arch-viewer-bar="" style={reserve}
      onClose={() => setClosed(true)}
      sx={{
        position: 'fixed', zIndex: 5, width: 'max-content',
        // where the server paints it (arch-bar-shell.mjs): from 600 px up centered over the corner row; on a phone from
        // the row's left edge, clear of the zoom column. Someone signed in (the app's bar alone) above the dock too.
        left: { xs: ARCH_BAR_PHONE_LEFT, sm: '50%' }, transform: { xs: 'none', sm: 'translateX(-50%)' },
        bottom: signedOut
          ? { xs: archBarBottom(ARCH_BAR_LIFT), sm: archBarBottom(ARCH_BAR_LIFT_WIDE) }
          : { xs: archBarEditorBottom(archBarBottom(ARCH_BAR_LIFT)), sm: archBarEditorBottom(archBarBottom(ARCH_BAR_LIFT_WIDE)) },
        maxWidth: { xs: `calc(100vw - ${ARCH_BAR_PHONE_LEFT + ARCH_BAR_PHONE_RIGHT}px)`, sm: `min(${CARD.barMaxWidth}px, calc(100vw - 24px))` },
        '& [data-arch-short]': { display: 'none' },
        ...compact,
      }}
      title={<Typography variant="body2" sx={{ fontWeight: 600 }} data-arch-lead="">{words.head}<span data-arch-tail="">{words.tail}</span></Typography>}
      actions={<>
        <Button size="small" variant="contained" disableElevation component={RouterLink}
          to={make} onClick={() => tell('make', shareId)} data-arch-make="">
          <span data-arch-long="">{words.make}</span><span data-arch-short="">{words.makeShort}</span>
        </Button>
        {offerJoin && (
          <Button size="small" variant="outlined" disabled={busy} onClick={() => requestJoin()} data-arch-join=""
            title={words.join}><span data-arch-join-words="">{words.join}</span></Button>
        )}
        {words.try && (
          <Button size="small" variant="outlined" component={RouterLink} to="/signup"
            onClick={() => tell('make', shareId)} data-arch-try="">{words.try}</Button>
        )}
      </>}>
      {!note && !signedOut && backToAsk && offerJoin && view.team && (
        <Typography variant="body2" color="text.secondary" role="status" data-arch-join-confirm="">You are signed in. Send your request to {view.team.name}?</Typography>
      )}
      {/* only after this person pressed Request to join: what came of it, and the next step */}
      {!signedOut && note && (
        <Typography variant="body2" color="text.secondary" role="status" data-arch-join-state={note.kind}>
          {note.text}{note.next && <> <RouterLink to={note.next.to} data-arch-join-next="">{note.next.label}</RouterLink></>}
        </Typography>
      )}
    </BalancedCard>
  )
}
